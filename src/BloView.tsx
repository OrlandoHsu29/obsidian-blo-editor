import type BloEditorPlugin from './main';
import { ui } from "./wysimark/utils/translations"
import { FileSystemAdapter, FileView, WorkspaceLeaf, TFile, normalizePath, Plugin, App, MarkdownRenderer, Component, Scope, setIcon, Menu, Notice, MarkdownView, resolveSubpath, htmlToMarkdown } from 'obsidian';
import { NoteSync, NoteSyncConflict, NoteSyncView, validateWrite, lockElement } from './note-sync';
import { getLanguage } from './wysimark/utils/translations';
import { Editor, Node, Range, Transforms, Element as SlateElement } from 'slate';
import { ReactEditor } from 'slate-react';
import * as React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Editable, useEditor, OnImageSaveHandler } from './wysimark/entry';
import { isWikiEmbedUrl, wikiEmbedSpecFromUrl, wikiLinkTarget } from './wysimark/convert/obsidian-links';
import { getLineEnding, withLineEnding, LineEnding } from './wysimark/convert/line-endings';
import { handleScopedHotkey } from './wysimark/entry/scoped-hotkeys';
import { selectBoundaryFromPointer } from './blocks/boundary-pointer';
import { revealFoldedSelection } from './blocks/folding';
import { consumePointerSelectionClick, resetPointerSelection } from './blocks/pointer-selection';
import { selectDocumentEndFromPointer } from './blocks/document-end-pointer';
import { insertDocumentStartParagraph } from './blocks/document-start';
import { rootCache } from './blocks/model';
import { FindBar } from './search/FindBar';
import { locateSearchMatch } from './search/source-navigation';
import { DocumentTitle } from './DocumentTitle';
import { isMemoPanelDocument, popoutDocument } from './memo-panel';
import { DrawingEmbed, drawingViewType, insertDrawing, isDrawingFile } from './drawings';
import { VideoEmbed, VIDEO_FILE_PATTERN } from './VideoEmbed';
import { PdfEmbed } from './PdfEmbed';
import { isNativeAttachmentPath, nativeAttachmentPath, targetAttachmentPath } from './attachments';
import type { EditorSettings } from './settings';
import { notifyAttachmentNoteClosed, notifyAttachmentNoteSaved, watchAttachments } from './attachment-cleanup';
import { annotateCopiedAttachments, rebasePastedAttachmentFragment } from './attachment-repair';
import { handleMediaTransfer, handleVaultMediaTransfer } from './media-paste';
import { normalizeVaultLinkInput, resolveVaultReference, vaultMediaUrl, vaultTransferReferences } from './vault-media';
import { watchRemoteImages } from './remote-images';
import { downloadAttachment } from './remote-attachments';
import { NoteExportModal } from './note-export/modal';
import { CacheProvider } from '@emotion/react';
import { MermaidPreview } from './MermaidPreview';
import { blockLinkAlias, ensureBlockId } from './blocks/block-reference';
import { PresentationMode } from './presentation/presentation-mode';
import { capturePresentationScroll, restorePresentationScroll } from './presentation/restore-scroll';
import { WikiImageWithControls } from './wysimark/image-plugin/render-element/image-with-controls';
import { copyImageFragment } from './image-clipboard';
import { isDomElement } from './dom-guards';
import { imageRowTargetFromEvent } from './blocks/image-row';
import { isRowImage } from './wysimark/image-plugin/row-model';
import { startImageDrag } from './blocks/RootBlock';
import { clearTableCellTextDrag, tableTextDropAllowed } from './wysimark/table-plugin/cell-selection';
import { clearTextDrag } from './blocks/text-drag';
import { COPY_AS_AI_QUOTE_COMMAND, prepareAiQuote } from './ai-quote';
import { addSelectionContextAction } from './selection-context-menu';
import type { SelectionContextAction } from './selection-context-menu';
import { trackEditorResize } from './shared-observers';
import { refreshOutlineForFile } from './outline';
import { appendCommentsToMarkdown, extractCommentsFromMarkdown } from './comments/codec';
import { captureCommentDraft, resolveCommentInEditor } from './comments/anchor';
import { getEditorComments, notifyCommentDocumentChanged, setActiveCommentId, setCommentDraft, setEditorComments, setEditorCommentsPersistHandler } from './comments/store';
import { buildCommentsAiPrompt } from './comments/ai-export';
import { findOrganizedQaBlock } from './comments/qa-builder';
import type { CommentExportMode, NoteComment } from './comments/types';

export const VIEW_TYPE_BLO = 'blo-view';
const noteSync = new NoteSync();

// Frontmatter regex: matches YAML frontmatter at the start of the file
const FRONTMATTER_REGEX = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
const IMAGE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']);
/** CSS Custom Highlight name used by the brief search-result flash. */
const SEARCH_BLOCK_FLASH = 'blo-search-block-flash';

/**
 * Extract frontmatter from markdown content
 * Returns the frontmatter (including delimiters) and the body separately
 */
function extractFrontmatter(content: string): { frontmatter: string; body: string } {
  const match = content.match(FRONTMATTER_REGEX);
  if (match) {
    return {
      frontmatter: match[0],
      body: content.slice(match[0].length),
    };
  }
  return {
    frontmatter: '',
    body: content,
  };
}

/**
 * Combine frontmatter and body back into full content
 */
function combineFrontmatter(frontmatter: string, body: string): string {
  if (!frontmatter) {
    return body;
  }
  return frontmatter + body;
}

// Empty state component when no file is selected
function EmptyState({loading=false,fileName}:{loading?:boolean;fileName?:string}) {
  const icon=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{if(icon.current)setIcon(icon.current,'file-text');},[]);
  return (
    <div className="wysimark-empty-state" role={loading?'status':undefined} aria-live={loading?'polite':undefined}>
      <div ref={icon} className="wysimark-empty-state-icon" aria-hidden="true" />
      <div className="wysimark-empty-state-text">{loading
        ?fileName?ui('正在打开「{name}」…',{name:fileName}):ui('正在打开笔记…')
        :ui("Open a Markdown file to edit")}</div>
      {!loading&&<div className="wysimark-empty-state-hint">{ui("Select a .md file from the file explorer")}</div>}
    </div>
  );
}

function linkPathFromInternalTarget(target: string): string {
  const hashIndex = target.indexOf('#');
  return (hashIndex >= 0 ? target.slice(0, hashIndex) : target).trim();
}

const ignorePreviewChange = () => {};
const connectPreviewEditor = () => ignorePreviewChange;

function InternalLinkPreview({ plugin, sourcePath, target }: { plugin: BloEditorPlugin; sourcePath: string; target: string }) {
  const app = plugin.app;
  const [content, setContent] = React.useState<
    { kind: 'note'; file: TFile; markdown: string } | { kind: 'image'; src: string; alt: string } | { kind: 'message'; text: string } | null
  >(null);
  React.useEffect(() => {
    let cancelled = false;
    setContent(null);
    const show = (value: NonNullable<typeof content>) => { if (!cancelled) setContent(value); };
    const render = async () => {
      const path = linkPathFromInternalTarget(target);
      const file = path ? app.metadataCache.getFirstLinkpathDest(path, sourcePath) : app.vault.getAbstractFileByPath(sourcePath);
      if (!(file instanceof TFile)) { show({ kind: 'message', text: ui('未找到：{target}', { target }) }); return; }
      if (IMAGE_EXTENSIONS.has(file.extension.toLowerCase())) { show({ kind: 'image', src: app.vault.getResourcePath(file), alt: file.basename }); return; }
      if (file.extension.toLowerCase() !== 'md') { show({ kind: 'message', text: ui('无法预览：{target}', { target: file.path }) }); return; }
      let markdown = await app.vault.cachedRead(file);
      const hash = target.indexOf('#');
      if (hash >= 0 && target.slice(hash).startsWith('#^')) {
        const cache = app.metadataCache.getFileCache(file), resolved = cache && resolveSubpath(cache, target.slice(hash));
        if (!resolved || resolved.type !== 'block') { show({ kind: 'message', text: ui('未找到：{target}', { target }) }); return; }
        markdown = markdown.slice(resolved.start.offset, resolved.end?.offset ?? markdown.length);
      }
      show(markdown.trim() ? { kind: 'note', file, markdown: extractFrontmatter(markdown).body } : { kind: 'message', text: ui('Empty note') });
    };
    void render().catch(() => show({ kind: 'message', text: ui('无法预览：{target}', { target }) }));
    return () => { cancelled = true; };
  }, [app, sourcePath, target]);
  if (!content) return null;
  if (content.kind === 'image') return <img src={content.src} alt={content.alt} style={{ display: 'block', maxWidth: '100%', height: 'auto' }} />;
  if (content.kind === 'message') return <div>{content.text}</div>;
  return <div className="blo-link-preview wysimark-container wysimark-reading" onClickCapture={event => {
    // Native note embeds can render their own interactive task checkboxes.
    if (isDomElement(event.target) && event.target.matches('input.task-list-item-checkbox')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }}>
    <KnowledgeSpaceEditorComponent key={content.file.path + target} initialValue={content.markdown} onChange={ignorePreviewChange}
      plugin={plugin} file={content.file} connectEditor={connectPreviewEditor} readOnly memoPanel={false} preview />
  </div>;
}

function InternalEmbedView({
  app,
  sourcePath,
  spec,
}: {
  app: App;
  sourcePath: string;
  spec: string;
}) {
  const target = wikiLinkTarget(spec);
  const normalizedTarget = normalizePath(target);
  const exactTarget = app.vault.getAbstractFileByPath(normalizedTarget);
  const targetFile = exactTarget instanceof TFile
    ? exactTarget
    : app.metadataCache.getFirstLinkpathDest(target, sourcePath);
  const targetExtension = normalizedTarget.includes('.')
    ? normalizedTarget.slice(normalizedTarget.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const targetsImage = IMAGE_EXTENSIONS.has(targetExtension);
  const imageFile = targetFile instanceof TFile && IMAGE_EXTENSIONS.has(targetFile.extension.toLowerCase())
    ? targetFile
    : null;
  const embedRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (imageFile || targetsImage || targetFile instanceof TFile && (isDrawingFile(app, targetFile) || VIDEO_FILE_PATTERN.test(targetFile.path) || targetFile.extension.toLowerCase() === 'pdf')) return;
    let cancelled = false;
    const embedEl = embedRef.current;
    if (!embedEl) return;

    // Use a short-lived Component as the render lifecycle owner so the
    // embedded note's children are cleaned up when this embed unmounts.
    const component = new Component();
    component.load();

    embedEl.empty();

    // Render the literal `![[spec]]` so Obsidian resolves the embed itself
    // (note transclusion, image, PDF, etc.) using the source file's context.
    void MarkdownRenderer.render(
      app,
      `![[${spec}]]`,
      embedEl,
      sourcePath,
      component
    ).then(() => {
      if (cancelled) embedEl.empty();
    });

    return () => {
      cancelled = true;
      component.unload();
      embedEl.empty();
    };
  }, [app, imageFile, targetFile, sourcePath, spec, targetsImage]);

  if (imageFile) {
    return <WikiImageWithControls />;
  }

  if (targetsImage) {
    return <span className="wysimark-internal-embed-missing">Image not found: {target}</span>;
  }

  if (targetFile instanceof TFile && isDrawingFile(app, targetFile)) {
    return <DrawingEmbed app={app} file={targetFile} spec={spec} sourcePath={sourcePath} />;
  }
  if (targetFile instanceof TFile && VIDEO_FILE_PATTERN.test(targetFile.path)) {
    return <VideoEmbed app={app} file={targetFile} />;
  }
  if (targetFile instanceof TFile && targetFile.extension.toLowerCase() === 'pdf') {
    return <PdfEmbed app={app} file={targetFile} spec={spec} sourcePath={sourcePath} />;
  }
  return <div ref={embedRef} className="wysimark-internal-embed" />;
}

// React component for the editor
function KnowledgeSpaceEditorComponent({
  initialValue,
  onChange,
  plugin,
  file,
  onImageSave,
  connectEditor,
  readOnly,
  memoPanel,
  preview = false,
}: {
  initialValue: string;
  onChange: (markdown: string) => void;
  plugin: BloEditorPlugin;
  file: TFile;
  onImageSave?: OnImageSaveHandler;
  connectEditor: (editor: Editor) => () => void;
  readOnly: boolean;
  memoPanel: boolean;
  preview?: boolean;
}) {
  const openInternalLink = React.useCallback(async (target: string, newLeaf = false) => {
    const normalized = normalizeVaultLinkInput(plugin.app, target).target;
    if (/^obsidian:\/\//i.test(normalized)) { window.open(normalized); return; }
    await plugin.app.workspace.openLinkText(normalized, file.path, newLeaf, {
      active: true,
    });
  }, [file.path, plugin.app.workspace]);

  const renderInternalLinkPreview = React.useCallback((target: string) => {
    return (
      <InternalLinkPreview
        plugin={plugin}
        sourcePath={file.path}
        target={target}
      />
    );
  }, [file.path, plugin.app]);

  const renderInternalEmbed = React.useCallback((spec: string) => {
    return (
      <InternalEmbedView
        app={plugin.app}
        sourcePath={file.path}
        spec={spec}
      />
    );
  }, [file.path, plugin.app]);

  const renderMermaidPreview = React.useCallback((code: string) => {
    return <MermaidPreview app={plugin.app} sourcePath={file.path} code={code} />;
  }, [file.path, plugin.app]);

  const getVaultImagePaths = React.useCallback(() => {
    return plugin.app.vault
      .getFiles()
      .filter((vaultFile) => IMAGE_EXTENSIONS.has(vaultFile.extension.toLowerCase()))
      .map((vaultFile) => vaultFile.path)
      .sort((a, b) => a.localeCompare(b));
  }, [plugin.app.vault]);

  const getVaultFilePaths = React.useCallback(() => {
    return plugin.app.vault
      .getFiles()
      .map((vaultFile) => vaultFile.path)
      .sort((a, b) => a.localeCompare(b));
  }, [plugin.app.vault]);

  const editor = useEditor({
    openInternalLink,
    renderInternalLinkPreview: preview ? undefined : renderInternalLinkPreview,
    renderInternalEmbed,
    renderMermaidPreview,
  });
  editor.wysimark.readOnly = readOnly;
  editor.wysimark.linkPreview = preview;
  editor.wysimark.memoPanel = memoPanel;
  editor.wysimark.integrationPreferences = plugin.integrationPreferences;
  editor.wysimark.normalizeInternalLink = value => normalizeVaultLinkInput(plugin.app, value);
  editor.wysimark.downloadAttachment = downloadAttachment;
  editor.wysimark.resolveInternalMedia = target => {
    const reference = resolveVaultReference(plugin.app, file.path, target);
    return reference ? vaultMediaUrl(plugin.app, file.path, reference) : undefined;
  };
  editor.wysimark.getReferencedMedia = url => {
    const target = isWikiEmbedUrl(url) ? wikiLinkTarget(wikiEmbedSpecFromUrl(url)) : url;
    const reference = resolveVaultReference(plugin.app, file.path, target);
    if (!reference || isNativeAttachmentPath(plugin.app, reference.file.path, file.path)) return;
    return { target: reference.file.path, name: reference.file.name, path: reference.file.path };
  };
  editor.wysimark.isDrawingEmbed = (url: string) => {
    if (!isWikiEmbedUrl(url)) return false;
    const target = wikiLinkTarget(wikiEmbedSpecFromUrl(url)).split('#')[0];
    const exact = plugin.app.vault.getAbstractFileByPath(normalizePath(target));
    const drawing = exact instanceof TFile ? exact : plugin.app.metadataCache.getFirstLinkpathDest(target, file.path);
    return drawing instanceof TFile && isDrawingFile(plugin.app, drawing);
  };
  // Glimmer Memo's popout already shows the file name and owns renaming there.
  editor.wysimark.documentTitle = memoPanel || preview ? undefined : <DocumentTitle app={plugin.app} file={file} save={async()=>{await editor.wysimark.save?.()}}
    onEnterEnd={readOnly ? undefined : () => insertDocumentStartParagraph(editor)} />;
  editor.wysimark.resolveImageUrl = (url: string) => {
    if (isWikiEmbedUrl(url)) {
      const target = wikiLinkTarget(wikiEmbedSpecFromUrl(url));
      const image = plugin.app.vault.getAbstractFileByPath(normalizePath(target)) || plugin.app.metadataCache.getFirstLinkpathDest(target, file.path);
      return image instanceof TFile ? plugin.app.vault.getResourcePath(image) : url;
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return url;
    let decoded = url;
    try { decoded = decodeURIComponent(url); } catch { /* Preserve literal filename. */ }
    const image = plugin.app.metadataCache.getFirstLinkpathDest(decoded, file.path);
    return image instanceof TFile ? plugin.app.vault.getResourcePath(image) : url;
  };
  editor.wysimark.annotateCopiedAttachments = fragment =>
    annotateCopiedAttachments(plugin.app, fragment, file.path);
  editor.wysimark.rebasePastedAttachments = fragment =>
    rebasePastedAttachmentFragment(plugin.app, fragment, file.path);
  editor.wysimark.formatImageLabel = name => name ? ui('[图片: {name}]', { name }) : ui('[图片]');
  React.useEffect(() => connectEditor(editor), [connectEditor, editor]);
  React.useEffect(() => () => resetPointerSelection(editor), [editor]);
  // Keep the controlled Markdown value current when the view rerenders.
  const value = initialValue;

  const handleChange = React.useCallback((markdown: string) => {
    onChange(markdown);
  }, [onChange]);
  const dropLine = React.useRef<HTMLSpanElement | undefined>(undefined);
  const clearDropLine = React.useCallback(() => {
    const line = dropLine.current;
    if (!line) return;
    line.ownerDocument.removeEventListener('drop', clearDropLine, true);
    line.remove();
    dropLine.current = undefined;
  }, []);
  React.useEffect(() => clearDropLine, [clearDropLine]);

  return (
    <div className="wysimark-editor-wrapper"
      onDragStartCapture={event => {
        if (readOnly || !isDomElement(event.target) || !event.target.matches('[data-blo-image] > img')) return;
        const item = event.target.closest('[data-blo-image-item]');
        if (!item) return;
        const node = ReactEditor.toSlateNode(editor, item);
        if (!isRowImage(node) || !startImageDrag(editor,node)) return;
        event.stopPropagation();
        event.dataTransfer.setData('application/x-blo-image-move', '1');
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOverCapture={event => {
        if (readOnly || !event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes('application/x-blo-image-move')) return;
        const files = Array.from(event.dataTransfer.items).filter(item => item.kind === 'file');
        if (files.some(item => item.type && !item.type.startsWith('image/'))) { clearDropLine(); return; }
        const hit = imageRowTargetFromEvent(editor, event.nativeEvent);
        if (!hit) { clearDropLine(); return; }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        const {root, placement} = hit;
        const rect = root.getBoundingClientRect(), scale = rect.width / root.offsetWidth || 1;
        if (!dropLine.current) {
          const line = root.ownerDocument.createElement('span');
          line.className = 'blo-image-drop-line blo-image-drop-line-fixed';
          line.setAttribute('aria-hidden', 'true');
          root.ownerDocument.body.append(line);
          dropLine.current = line;
          root.ownerDocument.addEventListener('drop', clearDropLine, true);
        }
        Object.assign(dropLine.current.style, {left:`${rect.left + placement.left * scale}px`, top:`${rect.top + placement.top * scale}px`, height:`${placement.height * scale}px`});
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) clearDropLine(); }}
      onDragEnd={clearDropLine}
      onDropCapture={clearDropLine}
      onMouseDownCapture={event => {
        resetPointerSelection(editor);
        if (!readOnly) selectBoundaryFromPointer(editor, event);
      }}
      // Slate's later click handler selects void image blocks even when the
      // preceding mousedown was handled in the right gutter.
      onClickCapture={event => {
        if (consumePointerSelectionClick(editor)) { event.preventDefault(); event.stopPropagation(); return; }
        if (!readOnly) selectBoundaryFromPointer(editor, event);
      }}>
      <div className="wysimark-editor-container">
        <Editable
          editor={editor}
          readOnly={readOnly}
          value={value}
          onChange={handleChange}
          placeholder={ui("开始输入…")}
          className="wysimark-editor"
          style={{}}
          onImageSave={onImageSave}
          getVaultImagePaths={getVaultImagePaths}
          getVaultFilePaths={getVaultFilePaths}
        />
      </div>
    </div>
  );
}

// Main container component
function KnowledgeSpaceContainer({
  file,
  loading,
  openingFileName,
  content,
  onChange,
  onImageSave,
  reloadKey,
  plugin,
  connectEditor,
  readOnly,
  memoPanel,
}: {
  file: TFile | null;
  loading: boolean;
  openingFileName?: string;
  content: string;
  onChange: (markdown: string) => void;
  onImageSave?: OnImageSaveHandler;
  reloadKey: number;
  plugin: BloEditorPlugin;
  connectEditor: (editor: Editor) => () => void;
  readOnly: boolean;
  memoPanel: boolean;
}) {
  const fileKey = file ? `${file.path}-${reloadKey}` : null;
  const [mountedKey, setMountedKey] = React.useState<string | null>(null);
  const [revealedKey, setRevealedKey] = React.useState<string | null>(null);
  const maskHostRef = React.useRef<HTMLDivElement | null>(null);

  // Paint the loading overlay first, then mount Slate on the next frame so heavy
  // Markdown parsing and initial DOM creation happen behind a visible transition.
  React.useEffect(() => {
    if (!fileKey || loading) return;
    if (mountedKey === fileKey) return;
    const win = maskHostRef.current?.ownerDocument.defaultView ?? window;
    const frame = win.requestAnimationFrame(() => setMountedKey(fileKey));
    return () => win.cancelAnimationFrame(frame);
  }, [fileKey, loading, mountedKey]);

  React.useEffect(() => {
    if (!fileKey || loading || mountedKey !== fileKey) return;
    if (revealedKey === fileKey) return;
    const win = maskHostRef.current?.ownerDocument.defaultView ?? window;
    const frame = win.requestAnimationFrame(() => setRevealedKey(fileKey));
    return () => win.cancelAnimationFrame(frame);
  }, [fileKey, loading, mountedKey, revealedKey]);

  const showLoadingMask = loading || (!!fileKey && revealedKey !== fileKey);
  const shouldMountEditor = !!file && !!fileKey && mountedKey === fileKey;

  if (!file && !loading) {
    return <EmptyState loading={false} fileName={openingFileName} />;
  }

  return (
    <>
      {shouldMountEditor && (
        <KnowledgeSpaceEditorComponent
          key={fileKey!}
          initialValue={content}
          onChange={onChange}
          plugin={plugin}
          connectEditor={connectEditor}
          file={file!}
          onImageSave={onImageSave}
          readOnly={readOnly}
          memoPanel={memoPanel}
        />
      )}
      <div ref={maskHostRef} className={`blo-loading-mask${showLoadingMask ? ' is-visible' : ''}`} aria-hidden="true">
        <span className="blo-loading-spinner" />
      </div>
    </>
  );
}

export class BloView extends FileView {
  plugin: BloEditorPlugin;
  root: Root | null = null;
  currentFile: TFile | null = null;
  private editorFile: TFile | null = null;
  private blockNavigationTimer: number | null = null;
  private searchFlashTimer: number | null = null;
  private searchFlashBlock: HTMLElement | null = null;
  private searchCloseRef: { off: () => void } | null = null;
  private openingFile: TFile | null = null;
  private stateReady = false;
  fileContent: string = '';
  private frontmatter: string = '';  // Store frontmatter separately
  private bodyContent: string = '';  // Store body content (without frontmatter)
  private loadedComments: NoteComment[] = [];
  private lineEnding: LineEnding = '\n';
  private saveTimeout: number | null = null;
  private viewRedirect: number | null = null;
  private isDirty: boolean = false;
  private savedContent = '';
  private saveQueue: Promise<void> = Promise.resolve();
  private focusSync: Promise<void> | null = null;
  private focusSyncTarget: BloView | MarkdownView | null = null;
  private nextSyncTarget: BloView | MarkdownView | null = null;
  private restoreSyncFocus = false;
  private conflictNoticeShown = false;
  private conflictCopy: { source: TFile; copy: TFile; content: string } | null = null;
  private reactContainer: HTMLElement | null = null;
  private reloadKey: number = 0;  // Used to force React component remount on reload
  editor: Editor | null = null;
  readOnly = false;
  /** True while this view lives in Glimmer Memo's quick memo popout. */
  memoPanel = false;
  private memoPanelObserver: MutationObserver | null = null;
  private stopResizeTracking: (() => void) | null = null;
  private windowFocusHandler: (() => void) | null = null;
  private windowFocusFrame: number | null = null;
  private lastEditorMarkdown = '';
  private modeAction: HTMLElement;
  private presentation: PresentationMode | null = null;
  private presentationPreviousMode: boolean | undefined;
  private presentationScrollCleanup: (() => void) | null = null;
  private presentationTransitionToken = 0;
  private presentationTransitionFrame: number | null = null;
  private presentationTransitionTimer: number | null = null;
  private findBar: FindBar | null = null;
  showSearch(replace = false) {
    if (replace) this.findBar?.open(true);
    else this.findBar?.toggle();
  }

  private connectEditor = (editor: Editor) => {
    this.editor = editor;
    this.editorFile = this.currentFile;
    setEditorComments(editor, this.loadedComments);
    setEditorCommentsPersistHandler(editor, () => this.handleCommentsChange(editor));
    // The outline pane often renders while BloView is still loading/mounting;
    // trigger a refresh now that editor headings (including numbered list headings) are ready.
    refreshOutlineForFile(this.app, this.currentFile);
    this.plugin.notifyCommentsHostChange();
    const stopWatchingAttachments = this.currentFile ? watchAttachments(this.app, this.currentFile, editor,
      () => (this.plugin as Plugin & { settings: EditorSettings }).settings) : () => {};
    this.findBar?.attach();
    this.findBar?.refresh();
    this.lastEditorMarkdown = editor.getMarkdown();
    if (this.restoreSyncFocus) {
      this.restoreSyncFocus = false;
      const doc = this.contentEl.ownerDocument;
      doc.defaultView?.requestAnimationFrame(() => {
        if (!doc.hasFocus() || this.app.workspace.activeLeaf !== this.leaf || this.editor !== editor) return;
        const active = doc.activeElement;
        if (!active || active === doc.body || active.closest('[data-slate-editor="true"]')) this.focusEditor();
      });
    }
    editor.wysimark.save = () => this.saveFile();
    const clipboardSource = this.currentFile;
    if (clipboardSource) editor.wysimark.copyImageFragment = (fragment, encoded, current) => copyImageFragment(this, clipboardSource, fragment, encoded, current);
    editor.wysimark.copyBlockLink = async element => {
      const file = this.currentFile;
      if (!file || this.readOnly || this.editor !== editor) throw new Error('Source document changed');
      const id = ensureBlockId(editor, element);
      await this.saveFile();
      if (this.currentFile !== file || this.editor !== editor ||
        !Array.from(Node.elements(editor)).some(([node]) => node.__blockId === id)) throw new Error('Source block changed');
      const alias = blockLinkAlias(file.basename, element);
      const link = this.app.fileManager.generateMarkdownLink(file, '', `#^${id}`, alias);
      await this.contentEl.ownerDocument.defaultView!.navigator.clipboard.writeText(link);
    };
    editor.wysimark.openSearch = replace => this.showSearch(replace);
    editor.wysimark.startComment = () => { void this.startCommentFromSelection(); };
    editor.wysimark.onCommentMarkClick = id => { this.handleCommentMarkClick(id); };
    editor.wysimark.getBlockSelectShortcut = () => this.plugin.settings.blockSelectShortcut;
    editor.wysimark.handleCommandHotkey = event => this.plugin.editorHotkeys?.handle(editor, event) ?? false;
    editor.wysimark.getHotkeyLabel = (title, fallback) => this.plugin.editorHotkeys?.label(title, fallback);
    editor.wysimark.toggleReading = () => this.toggleReading();
    editor.wysimark.openTextColor = () => (this.plugin as any).openTextColor(editor);
    editor.wysimark.insertDrawing = async () => {
      if (!this.plugin.settings.enableDrawings) { new Notice(ui('请先在设置中启用画板')); return; }
      const file = this.currentFile;
      if (file) await insertDrawing(this.app, file, editor, () => this.editor === editor && this.currentFile === file);
    };
    editor.wysimark.getTextColor = () => (this.plugin as any).settings.defaultTextColor;
    editor.wysimark.getHighlightColor = () => this.plugin.settings.defaultHighlightColor;
    editor.wysimark.setHighlightColor = color => this.plugin.setHighlightColor(editor, color);
    editor.wysimark.setTextColor = color => (this.plugin as any).setTextColor(editor, color);
    editor.wysimark.getTableDefaults = () => (this.plugin as any).settings.tableDefaults;
    editor.wysimark.setTableDefaults = defaults => {
      (this.plugin as any).settings.tableDefaults = defaults;
      void this.plugin.saveData((this.plugin as any).settings);
    };
    // A popout such as the quick memo panel focuses its window, not the editor,
    // so the caret must be placed here for typing to start right away.
    this.queuePanelFocus();
    const source = this.currentFile;
    editor.wysimark.isCurrentDocument = () => this.editor === editor && this.currentFile === source && !this.readOnly;
    const stopRemoteImages = source ? watchRemoteImages(this.app, source.path, editor, () => {
      return file => this.saveAttachmentFile(file, source.path);
    }, () => this.editor === editor && this.currentFile === source && !this.readOnly && this.app.workspace.activeLeaf === this.leaf) : () => {};
    return () => {
      stopRemoteImages();
      stopWatchingAttachments();
      setEditorCommentsPersistHandler(editor, undefined);
      if (this.editor === editor) { this.editor = null; this.editorFile = null; }
      this.plugin.notifyCommentsHostChange();
    };
  };

  constructor(leaf: WorkspaceLeaf, plugin: BloEditorPlugin) {
    super(leaf);
    this.allowNoFile = true;
    this.plugin = plugin;
    this.modeAction = this.addAction('book-open', ui('切换富文本编辑与阅读'), () => { void this.toggleReading(); });
    this.addAction('refresh-cw', ui("从文件重新载入"), () => { void this.reloadFromDisk().catch(error => this.reportSyncError(error)); });
    const exportAction = this.addAction('file-output', ui('导出笔记'), () => {
      if (this.currentFile && this.editor) new NoteExportModal(this).open();
    });
    this.modeAction.after(exportAction);
    this.modeAction.after(this.addAction('presentation', ui('演示模式'), () => { void this.togglePresentation(); }));
    this.scope = new Scope(this.app.scope);
    this.scope.register(null, null, (event) => {
      const target = event.target as HTMLElement | null;
      if (!this.editor || !target?.closest?.('[data-slate-editor="true"]') ||
        !this.reactContainer?.contains(target)) return;
      if (handleScopedHotkey(this.editor, event)) return false;
    });
  }

  getViewType(): string {
    return VIEW_TYPE_BLO;
  }

  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    if (source === 'more-options' && this.currentFile) {
      menu.addItem(item => item
        .setSection('pane')
        .setTitle(ui('用原生编辑器打开'))
        .setIcon('file-code')
        .onClick(() => { void this.plugin.openInNativeEditor(this.leaf); }));
    }
  }

  /** Obsidian focuses a view through this hook; keep the editor usable. */
  focus(): void {
    if (popoutDocument(this.leaf)) this.queuePanelFocus();
    else this.focusEditor();
  }

  private queuePanelFocus() {
    const win = popoutDocument(this.leaf)?.defaultView;
    if (!win || this.windowFocusFrame !== null) return;
    this.windowFocusFrame = win.requestAnimationFrame(() => {
      this.windowFocusFrame = null;
      this.focusPanelEditor();
    });
  }

  /** Put the caret back into the note when its popout window becomes active. */
  private focusPanelEditor() {
    const doc = popoutDocument(this.leaf);
    if (!doc?.hasFocus()) return;
    if (this.app.workspace.activeLeaf !== this.leaf) return;
    const active = doc.activeElement;
    if (active?.closest('input, textarea, select, .wysimark-overlay, .modal-container') &&
      !active.closest('[data-slate-editor="true"]')) return;
    this.focusEditor();
  }

  private focusEditor() {
    const editor = this.editor;
    if (!editor || this.readOnly) return;
    try {
      if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
      ReactEditor.focus(editor);
    } catch { /* The editable may still be mounting. */ }
  }

  getDisplayText(): string {
    return this.currentFile ? this.currentFile.basename : this.plugin.manifest.name;
  }

  getIcon(): string {
    return 'pencil';
  }

  prepareAiQuoteCopy(host = this.contentEl.querySelector<HTMLElement>('[data-slate-editor="true"]')) {
    const adapter = this.app.vault.adapter;
    if (!host || !this.editor || !this.currentFile || !(adapter instanceof FileSystemAdapter)) return;
    return prepareAiQuote(this.editor, host, adapter, this.currentFile.path);
  }

  private resolveSelectionRange(host = this.contentEl.querySelector<HTMLElement>('[data-slate-editor="true"]')): Range | null {
    if (!this.editor) return null;
    if (host) {
      const domSel = host.ownerDocument.getSelection();
      if (domSel?.anchorNode && domSel.focusNode && host.contains(domSel.anchorNode) && host.contains(domSel.focusNode)) {
        const range = ReactEditor.toSlateRange(this.editor, domSel, { exactMatch: false, suppressThrow: true });
        if (range && !Range.isCollapsed(range)) return range;
      }
    }
    if (this.editor.selection && !Range.isCollapsed(this.editor.selection)) return this.editor.selection;
    return null;
  }

  prepareCommentAction(host = this.contentEl.querySelector<HTMLElement>('[data-slate-editor="true"]')) {
    if (this.readOnly || !this.editor || !this.currentFile) return;
    const range = this.resolveSelectionRange(host);
    if (!range) return;
    return () => { void this.startCommentFromSelection(range); };
  }

  async startCommentFromSelection(explicitRange?: Range) {
    if (this.readOnly || !this.editor || !this.currentFile) return;
    const range = explicitRange ?? this.resolveSelectionRange();
    if (!range || Range.isCollapsed(range)) {
      new Notice(ui('请先划选要评论的正文文字'));
      return;
    }
    const draft = captureCommentDraft(this.editor, range);
    if (!draft) {
      new Notice(ui('所选区域暂无可评论的文字'));
      return;
    }
    setCommentDraft(this.editor, draft);
    await this.plugin.activateCommentsView(this);
  }

  private handleCommentMarkClick(commentId: string) {
    if (!this.editor) return;
    setActiveCommentId(this.editor, commentId);
    void this.plugin.activateCommentsView(this, commentId);
  }

  navigateToComment(commentId: string) {
    const editor = this.editor;
    if (!editor) return;
    const targetComment = getEditorComments(editor).find(c => c.id === commentId);
    if (!targetComment) return;
    setActiveCommentId(editor, commentId);
    void this.app.workspace.revealLeaf(this.leaf);
    const resolved = resolveCommentInEditor(editor, targetComment);
    if (!resolved) {
      new Notice(ui('未找到该评论对应的正文位置'));
      return;
    }
    const revealed = revealFoldedSelection(editor, resolved.range ?? Editor.range(editor, resolved.blockPath));
    const scrollToTarget = () => {
      if (this.editor !== editor) return;
      const mark = this.contentEl.querySelector<HTMLElement>(`[data-blo-comment-id="${commentId}"]`);
      let target: HTMLElement | null = mark;
      if (!target) {
        try {
          target = ReactEditor.toDOMNode(editor, editor.children[resolved.blockIndex]);
        } catch { target = null; }
      }
      if (!target || !target.isConnected) return;
      const toolbar = this.containerEl.querySelector<HTMLElement>('[data-wysimark-toolbar]');
      target.style.scrollMarginTop = `${toolbar ? toolbar.getBoundingClientRect().height + 24 : 24}px`;
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      this.flashSearchBlock(target.closest<HTMLElement>('[data-wysimark-block]') ?? target);
    };
    const win = this.contentEl.ownerDocument.defaultView;
    if (revealed && win) win.requestAnimationFrame(() => win.requestAnimationFrame(scrollToTarget));
    else if (win) win.requestAnimationFrame(scrollToTarget);
    else scrollToTarget();
  }

  navigateToQaBlock(blockId: string, focusChild = false) {
    const editor = this.editor;
    if (!editor) return;
    void this.app.workspace.revealLeaf(this.leaf);
    const win = this.contentEl.ownerDocument.defaultView;
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(blockId)
      : blockId.replace(/["\\]/g, '\\$&');
    const focusAndFlash = () => {
      if (this.editor !== editor) return;
      const idx = editor.children.findIndex(n => SlateElement.isElement(n) && n.__blockId === blockId);
      if (idx < 0) {
        this.navigateToBlock(blockId);
        return;
      }
      const qaNode = editor.children[idx] as import('slate').Element;
      this.revealNavigationTarget(qaNode, [idx]);
      if (focusChild && !this.readOnly && idx + 1 < editor.children.length) {
        const childPath = [idx + 1];
        if (Editor.hasPath(editor, childPath)) {
          try {
            Transforms.select(editor, Editor.start(editor, childPath));
            ReactEditor.focus(editor);
          } catch { /* ignore transient path mismatch */ }
        }
      }
      const el = this.contentEl.querySelector<HTMLElement>(`[data-block-id="${escaped}"]`);
      if (el) this.flashSearchBlock(el);
    };
    if (win) win.requestAnimationFrame(() => win.requestAnimationFrame(focusAndFlash));
    else focusAndFlash();
  }

  copyCommentsForAi(mode: CommentExportMode = 'minimal', target?: string | readonly string[]) {
    if (!this.editor || !this.currentFile) return;
    const editor = this.editor;
    const all = getEditorComments(editor);
    const idSet = Array.isArray(target) ? new Set(target) : null;
    const isSingleTarget = typeof target === 'string';
    const isPendingQuestion = (c: NoteComment) => c.kind === 'question' && !findOrganizedQaBlock(editor, c);
    const subset = isSingleTarget
      ? all.filter(c => c.id === target && (c.kind === 'note' || isPendingQuestion(c)))
      : idSet
        ? all.filter(c => isPendingQuestion(c) && idSet.has(c.id))
        : all.filter(isPendingQuestion);
    if (!subset.length) {
      new Notice(ui('当前笔记没有待解答的疑问'));
      return;
    }
    const adapter = this.app.vault.adapter;
    const fullPath = adapter instanceof FileSystemAdapter ? adapter.getFullPath(this.currentFile.path) : this.currentFile.path;
    const prompt = buildCommentsAiPrompt({
      editor: this.editor,
      notePath: fullPath,
      comments: subset,
      mode,
      includeNotes: isSingleTarget,
      htmlToMarkdown,
    });
    if (!prompt) {
      new Notice(ui('当前笔记没有待解答的疑问'));
      return;
    }
    try {
      const { clipboard } = require('electron');
      clipboard.writeText(prompt);
    } catch {
      void this.contentEl.ownerDocument.defaultView?.navigator.clipboard?.writeText(prompt);
    }
    new Notice(isSingleTarget
      ? (subset[0].kind === 'note' ? ui('已复制该条注释为 AI 引用') : ui('已复制该条疑问给 AI'))
      : idSet
        ? ui('已复制本页 {count} 条疑问给 AI', { count: subset.length })
        : ui('已复制 {count} 条疑问给 AI', { count: subset.length }));
  }

  private composeFileContent(body: string, comments: readonly NoteComment[]): string {
    const normalizedBody = withLineEnding(body, this.lineEnding);
    const withComments = appendCommentsToMarkdown(normalizedBody, comments);
    return combineFrontmatter(this.frontmatter, withComments);
  }

  private handleCommentsChange(editor: Editor) {
    if (this.editor !== editor || this.readOnly) return;
    // Synchronize Editable's prevValue / lastEmittedValueRef first so subsequent
    // React renders never mistake a comment-triggered body update for an external
    // reload and jump the viewport back to the top of the document.
    editor.wysimark.flushMarkdownChange?.();
    this.loadedComments = getEditorComments(editor);
    const body = withLineEnding(editor.getMarkdown(), this.lineEnding);
    this.bodyContent = body;
    this.lastEditorMarkdown = editor.getMarkdown();
    this.fileContent = this.composeFileContent(body, this.loadedComments);
    this.isDirty = true;
    if (this.saveTimeout) window.clearTimeout(this.saveTimeout);
    this.saveTimeout = window.setTimeout(() => {
      this.saveTimeout = null;
      void this.saveFile().catch(error => this.reportSyncError(error));
    }, 300);
  }

  async onOpen(): Promise<void> {
    await super.onOpen();
    // Get the content container
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('wysimark-container');
    contentEl.toggleClass('blo-hide-list-guides', this.plugin.settings.showListGuides === false);
    const routeTableDrag = (event: DragEvent): boolean => {
      const editor = this.editor, target = event.target, data = event.dataTransfer;
      if (!editor || this.readOnly || !data || !isDomElement(target) || !target.closest('[data-slate-editor="true"]')) return false;
      const allowed = tableTextDropAllowed(editor, data, target);
      if (allowed === undefined) return false;
      if (!allowed || event.type === 'dragover') event.preventDefault();
      data.dropEffect = allowed ? 'move' : 'none';
      if (!allowed) event.stopPropagation();
      return true;
    };
    const transfer = (event: ClipboardEvent | DragEvent) => {
      if ('dataTransfer' in event && routeTableDrag(event)) return;
      const editor = this.editor, file = this.currentFile;
      if (!editor || !file || this.readOnly || !(event.target as HTMLElement).closest('[data-slate-editor="true"]')) return;
      if ('dataTransfer' in event && event.dataTransfer?.types.includes('application/x-blo-image-move')) return;
      const side = 'dataTransfer' in event ? imageRowTargetFromEvent(editor, event)?.placement : undefined;
      if (handleVaultMediaTransfer(this.app, file.path, editor, event,
        () => this.editor === editor && this.currentFile === file && !this.readOnly, side)) return;
      handleMediaTransfer(editor, event, this.handleImageSave,
        () => this.editor === editor && this.currentFile === file && !this.readOnly, side);
    };
    this.registerDomEvent(contentEl, 'paste', transfer, true);
    this.registerDomEvent(contentEl, 'drop', transfer, true);
    this.registerDomEvent(contentEl, 'dragover', event => {
      if (routeTableDrag(event)) return;
      if (!this.readOnly && event.dataTransfer && (event.dataTransfer.types.includes('Files') ||
        this.currentFile && vaultTransferReferences(this.app, this.currentFile.path, event.dataTransfer, true).length > 0) &&
        (event.target as HTMLElement).closest('[data-slate-editor="true"]')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    }, true);
    this.registerDomEvent(contentEl, 'dragend', () => {
      if (!this.editor) return;
      clearTableCellTextDrag(this.editor);
      clearTextDrag(this.editor);
    }, true);
    this.registerDomEvent(contentEl, 'contextmenu', event => {
      if (event.defaultPrevented) return;
      const target = event.target;
      const host = isDomElement(target) && target.closest<HTMLElement>('[data-slate-editor="true"]');
      if (!host || target.closest('button,input,textarea,[contenteditable="false"]')) return;
      const actions: SelectionContextAction[] = [];
      const comment = this.prepareCommentAction(host);
      if (comment) {
        actions.push({
          label: ui('添加评论'),
          hotkeys: this.plugin.editorHotkeys?.commandHotkeys('add-comment'),
          run: comment,
        });
      }
      const copy = this.prepareAiQuoteCopy(host);
      if (copy) {
        actions.push({
          label: ui('复制为 AI 引用'),
          hotkeys: this.plugin.editorHotkeys?.commandHotkeys(COPY_AS_AI_QUOTE_COMMAND),
          run: copy,
        });
      }
      if (!actions.length) return;
      addSelectionContextAction(event, host, !this.readOnly, actions);
    });
    let bottomClick = false;
    this.registerDomEvent(contentEl, 'mousedown', event => {
      bottomClick = !!this.editor && !this.readOnly && selectDocumentEndFromPointer(this.editor, event, contentEl);
    }, true);
    this.registerDomEvent(contentEl, 'click', event => {
      if (bottomClick) { event.preventDefault(); event.stopPropagation(); bottomClick = false; }
    }, true);
    this.findBar = new FindBar(contentEl, () => this.editor, () => this.readOnly);

    // Create a div for React to render into
    this.reactContainer = contentEl.createDiv({ cls: 'wysimark-react-root' });

    // Create React root
    this.root = createRoot(this.reactContainer);
    this.stopResizeTracking = trackEditorResize(contentEl);
    this.watchMemoPanel();
    this.registerDomEvent(contentEl, 'focusin', () => this.syncOnFocus());
    this.registerEvent(this.app.workspace.on('active-leaf-change', leaf => this.handleActiveLeafChange(leaf)));
    const ownerWindow = contentEl.ownerDocument.defaultView;
    if (ownerWindow) this.registerDomEvent(ownerWindow, 'focus', () => {
      if (this.app.workspace.activeLeaf === this.leaf || popoutDocument(this.leaf)) this.syncOnFocus();
    });
    if (ownerWindow !== window) this.registerDomEvent(window, 'focus', () => {
      const active = this.app.workspace.activeLeaf?.view;
      if (active instanceof MarkdownView && active.file === this.currentFile) this.syncOnFocus(active);
    });
    const panelWindow = popoutDocument(this.leaf)?.defaultView;
    if (panelWindow) {
      this.windowFocusHandler = () => this.queuePanelFocus();
      panelWindow.addEventListener('focus', this.windowFocusHandler);
      this.registerEvent(this.app.workspace.on('active-leaf-change', leaf => {
        if (leaf === this.leaf) this.queuePanelFocus();
      }));
    }
    this.renderEditor();
  }

  private handleActiveLeafChange(leaf: WorkspaceLeaf | null) {
    // Active-leaf changes are workspace-wide, including independent popouts.
    // Only navigation inside this presentation's document hides its surface.
    if (leaf && leaf !== this.leaf && leaf.view.containerEl.ownerDocument === this.contentEl.ownerDocument) {
      void this.exitPresentation().catch(error => console.error('Blo Editor: could not exit presentation', error));
    }
    if (leaf === this.leaf) this.syncOnFocus();
    else if (leaf?.view instanceof MarkdownView && leaf.view.file === this.currentFile) this.syncOnFocus(leaf.view);
  }

  async onClose() {
    const source = this.currentFile;
    await this.presentation?.exit();
    this.presentationScrollCleanup?.(); this.presentationScrollCleanup = null;
    this.clearPresentationTransition();
    if (this.blockNavigationTimer !== null) window.clearTimeout(this.blockNavigationTimer);
    this.blockNavigationTimer = null;
    this.clearSearchFlash();
    if (this.viewRedirect !== null) {
      window.clearTimeout(this.viewRedirect);
      this.viewRedirect = null;
    }
    this.memoPanelObserver?.disconnect();
    this.memoPanelObserver = null;
    this.stopResizeTracking?.();
    this.stopResizeTracking = null;
    if (this.windowFocusFrame !== null) {
      popoutDocument(this.leaf)?.defaultView?.cancelAnimationFrame(this.windowFocusFrame);
      this.windowFocusFrame = null;
    }
    if (this.windowFocusHandler) {
      popoutDocument(this.leaf)?.defaultView?.removeEventListener('focus', this.windowFocusHandler);
      this.windowFocusHandler = null;
    }
    this.findBar?.destroy(); this.findBar = null;
    // Clear any pending save timeout
    if (this.saveTimeout) {
      window.clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }

    // Save before closing
    await this.saveFile();

    if (this.root) {
      this.root.unmount();
      this.root = null;
    }

    await super.onClose();
    this.currentFile = null;
    if (source) notifyAttachmentNoteClosed(this.app, source.path);
  }

  async onLoadFile(file: TFile) { await this.loadContent(file); }
  async onUnloadFile(_file: TFile) {
    await this.presentation?.exit(); this.presentationScrollCleanup?.(); this.presentationScrollCleanup = null;
    this.clearPresentationTransition();
    const source = this.currentFile;
    await this.saveFile(); this.currentFile = null; this.renderEditor();
    if (source) notifyAttachmentNoteClosed(this.app, source.path);
  }
  /** Glimmer Memo asks the hosted view to flush before it hides or closes the popout. */
  async save(): Promise<void> { await this.saveFile(); }
  canAcceptExtension(extension: string) { return extension === 'md'; }
  async loadNote(file: TFile) { await this.leaf.setViewState({ type: VIEW_TYPE_BLO, state: { file: file.path }, active: true }); }
  getMode() { return this.readOnly ? 'preview' : 'source'; }
  async setState(state: { file?: string; mode?: string }, result: { history: boolean }) {
    if (this.viewRedirect !== null) {
      window.clearTimeout(this.viewRedirect);
      this.viewRedirect = null;
    }
    // Obsidian reuses a FileView that accepts .md, bypassing the native
    // Markdown-to-Blo handler for drawings and files outside the editing scope.
    const file = state.file ? this.app.vault.getAbstractFileByPath(state.file) : null;
    this.stateReady = true;
    const manualBlo = file instanceof TFile && this.plugin.isManualBloOverride(this.leaf, file);
    const redirecting = file instanceof TFile && (
      isDrawingFile(this.app, file) ||
      (!manualBlo && this.plugin.isExternalMarkdownExcluded(file) && !this.plugin.isPdfExportLeaf(this.leaf)) ||
      (!manualBlo && this.plugin.settings.restrictExistingBloTabs && !this.plugin.isFileInEditingScope(file) && !this.plugin.isMemoPanelLeaf(this.leaf, file) && !this.plugin.isPdfExportLeaf(this.leaf))
    );
    this.openingFile = !redirecting && file instanceof TFile && file.path !== this.currentFile?.path ? file : null;
    if (this.openingFile || !this.currentFile) this.renderEditor();
    if (redirecting) {
      // Finish Obsidian's current view assignment first; a nested switch is
      // otherwise overwritten when the outer setViewState call completes.
      this.viewRedirect = window.setTimeout(() => {
        this.viewRedirect = null;
        if (this.leaf.view !== this) return;
        const type = isDrawingFile(this.app, file) ? drawingViewType(this.app) : 'markdown';
        void this.leaf.setViewState({ type, state, active: this.leaf === this.app.workspace.activeLeaf })
          .catch(error => console.error('Blo Editor: could not open scoped file view', error));
      }, 0);
      return;
    }
    this.readOnly = state.mode === 'preview';
    await super.setState(state, result);
    this.openingFile = null;
    this.updateModeUI(); this.renderEditor();
  }
  private updateModeUI() {
    this.findBar?.refresh();
    this.contentEl.toggleClass('wysimark-reading', this.readOnly);
    setIcon(this.modeAction, this.readOnly ? 'pencil' : 'book-open');
    const modeTitle = ui('切换富文本编辑与阅读'), hotkey = this.plugin.editorHotkeys?.label(modeTitle);
    this.modeAction.setAttribute('aria-label', hotkey ? `${modeTitle} (${hotkey})` : modeTitle);
  }
  async toggleReading() {
    if (this.presentation) return;
    await this.saveFile();
    this.readOnly = !this.readOnly; this.updateModeUI(); this.renderEditor();
    this.app.workspace.requestSaveLayout();
  }
  private beginPresentationTransition(): number {
    const token = ++this.presentationTransitionToken;
    this.cancelPresentationTransitionCallbacks();
    this.contentEl.addClass('blo-presentation-transitioning');
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    this.presentationTransitionTimer = win.setTimeout(() => {
      if (this.presentationTransitionToken !== token) return;
      this.presentationTransitionTimer = null;
      this.contentEl.removeClass('blo-presentation-transitioning');
    }, 1500);
    return token;
  }
  private schedulePresentationTransition(token: number, run: () => void) {
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    if (this.presentationTransitionFrame !== null) win.cancelAnimationFrame(this.presentationTransitionFrame);
    this.presentationTransitionFrame = win.requestAnimationFrame(() => {
      this.presentationTransitionFrame = null;
      if (this.presentationTransitionToken !== token) return;
      run();
    });
  }
  private finishPresentationTransition(token: number) {
    if (this.presentationTransitionToken !== token) return;
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    if (this.presentationTransitionFrame !== null) win.cancelAnimationFrame(this.presentationTransitionFrame);
    this.presentationTransitionFrame = win.requestAnimationFrame(() => {
      this.presentationTransitionFrame = null;
      if (this.presentationTransitionToken !== token) return;
      this.clearPresentationTransition();
    });
  }
  private cancelPresentationTransitionCallbacks() {
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    if (this.presentationTransitionFrame !== null) {
      win.cancelAnimationFrame(this.presentationTransitionFrame);
      this.presentationTransitionFrame = null;
    }
    if (this.presentationTransitionTimer !== null) {
      win.clearTimeout(this.presentationTransitionTimer);
      this.presentationTransitionTimer = null;
    }
  }
  private clearPresentationTransition() {
    this.presentationTransitionToken++;
    this.cancelPresentationTransitionCallbacks();
    this.contentEl.removeClass('blo-presentation-transitioning');
  }
  async togglePresentation() {
    if (this.presentation) { await this.presentation.exit(); return; }
    if (!this.currentFile || !this.editor) return;
    this.presentationScrollCleanup?.(); this.presentationScrollCleanup = null;
    const file = this.currentFile, previousMode = this.readOnly;
    const scroller = this.contentEl.querySelector<HTMLElement>('.wysimark-editor-container');
    const enteredAt = scroller ? capturePresentationScroll(scroller) : 0;
    let exitedAt = enteredAt;
    this.presentationPreviousMode = previousMode;
    const enterToken = this.beginPresentationTransition();
    const controller = new PresentationMode(this.contentEl, () => {
      if (this.presentation !== controller) return;
      this.presentation = null; this.presentationPreviousMode = undefined; this.readOnly = previousMode;
      this.updateModeUI();
      // Show the exit loading mask only after fullscreen has ended so it appears
      // directly inside the normal workspace pane instead of flashing fullscreen first.
      const token = this.beginPresentationTransition();
      this.schedulePresentationTransition(token, () => {
        if (this.currentFile !== file || this.presentation) return;
        this.renderEditor();
        if (scroller?.isConnected) {
          this.presentationScrollCleanup = restorePresentationScroll(scroller, exitedAt, () => this.finishPresentationTransition(token));
        } else {
          this.finishPresentationTransition(token);
        }
      });
    }, () => {
      this.presentationScrollCleanup?.(); this.presentationScrollCleanup = null;
      this.clearPresentationTransition();
      if (scroller?.isConnected) exitedAt = capturePresentationScroll(scroller);
    });
    this.presentation = controller;
    try {
      await Promise.all([this.saveFile(), controller.enter()]);
      if (this.presentation === controller && this.currentFile === file) {
        this.readOnly = true; this.updateModeUI();
        this.schedulePresentationTransition(enterToken, () => {
          if (this.presentation !== controller || this.currentFile !== file) return;
          this.renderEditor();
          if (scroller?.isConnected) {
            this.presentationScrollCleanup = restorePresentationScroll(scroller, enteredAt, () => this.finishPresentationTransition(enterToken));
          } else {
            this.finishPresentationTransition(enterToken);
          }
        });
      } else if (this.presentationTransitionToken === enterToken) {
        this.clearPresentationTransition();
      }
    } catch (error) {
      await controller.exit();
      this.clearPresentationTransition();
      this.renderEditor();
      new Notice(ui('无法进入演示模式') + ': ' + String(error).slice(0, 180));
    }
  }
  /** Leave element fullscreen before navigating to a tab outside this note. */
  async exitPresentation(): Promise<void> { await this.presentation?.exit(); }
  setEphemeralState(state: { subpath?: string; line?: number; match?: { content?: unknown; matches?: unknown } }) {
    if (this.blockNavigationTimer !== null) window.clearTimeout(this.blockNavigationTimer);
    this.blockNavigationTimer = null;
    this.clearSearchFlash();
    // The view is about to hand this file to the native editor; its own eState
    // must not be applied to the note that is currently displayed here.
    if (this.viewRedirect != null) return;
    super.setEphemeralState(state);
    // Obsidian's sidebar search opens the note with the matched file snapshot
    // and character ranges; native views scroll to and flash that exact text.
    if (state.match && this.navigateToSearchMatch(state.match)) {
      return;
    }
    if (!state.subpath?.startsWith('#')) {
      if (typeof state.line === 'number') this.navigateToHeading('', state.line);
      return;
    }
    if (state.subpath.startsWith('#^')) {
      this.navigateToBlock(state.subpath.slice(2));
      return;
    }
    const heading = decodeURIComponent(state.subpath.slice(1)).trim();
    this.navigateToHeading(heading, state.line);
  }
  private navigateToSearchMatch(match: { content?: unknown; matches?: unknown }): boolean {
    const content = typeof match.content === 'string' ? match.content : '';
    const matches = Array.isArray(match.matches) ? match.matches : [];
    const hit = matches.find((range): range is [number, number] => Array.isArray(range) && range.length >= 2 &&
      Number.isInteger(range[0]) && Number.isInteger(range[1]) && range[0] >= 0 && range[1] > range[0] && range[1] <= content.length);
    if (!content || !hit) return false;
    const file = this.currentFile;
    const reveal = (attempt = 0) => {
      this.blockNavigationTimer = null;
      const editor = this.editor;
      if (!editor || !file || this.currentFile !== file || this.editorFile !== file) {
        if (attempt < 50) this.blockNavigationTimer = window.setTimeout(() => reveal(attempt + 1), 20);
        return;
      }
      const target = locateSearchMatch(editor, content, hit);
      const node = target ? editor.children[target.blockIndex] : undefined;
      if (target && SlateElement.isElement(node)) {
        const blockElement = this.revealSearchBlock(editor, node, target.blockIndex);
        const view = this.contentEl.ownerDocument.defaultView;
        view?.requestAnimationFrame(() => {
          if (this.editor !== editor) return;
          if (target.range) this.findBar?.showMatch(target.range);
          else blockElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
          if (target.range || blockElement) this.watchSearchClose();
          this.flashSearchBlock(blockElement);
        });
      }
    };
    reveal();
    return true;
  }
  /** Search flashes the containing block but must not use the block-selection style. */
  private revealSearchBlock(editor: Editor, node: SlateElement, index: number): HTMLElement | null {
    revealFoldedSelection(editor, Editor.range(editor, [index]));
    try {
      const element = ReactEditor.toDOMNode(editor, node) as HTMLElement;
      return element.closest<HTMLElement>('.wysimark-block') ?? element;
    } catch { return null }
  }
  private flashSearchBlock(blockElement?: HTMLElement | null) {
    const view = this.contentEl.ownerDocument.defaultView;
    if (!view || !blockElement) return;
    if (this.searchFlashTimer !== null) view.clearTimeout(this.searchFlashTimer);
    this.searchFlashBlock?.classList.remove(SEARCH_BLOCK_FLASH);
    this.searchFlashBlock = blockElement;
    blockElement.classList.add(SEARCH_BLOCK_FLASH);
    this.searchFlashTimer = view.setTimeout(() => {
      this.searchFlashTimer = null;
      this.searchFlashBlock?.classList.remove(SEARCH_BLOCK_FLASH);
      this.searchFlashBlock = null;
    }, 1800);
  }
  private watchSearchClose() {
    if (this.searchCloseRef) return;
    const workspace = this.app.workspace;
    const refs: Array<ReturnType<typeof workspace.on>> = [];
    const clear = () => this.clearSearchFlash();
    refs.push(workspace.on('layout-change', () => {
      const visible = workspace.getLeavesOfType('search').some(leaf => {
        const element = leaf.view?.containerEl;
        return !!element?.isConnected && element.getClientRects().length > 0;
      });
      if (!visible) clear();
    }));
    refs.push(workspace.on('active-leaf-change', leaf => {
      if (leaf !== this.leaf) clear();
    }));
    this.contentEl.addEventListener('pointerdown', clear, true);
    this.contentEl.addEventListener('keydown', clear, true);
    this.searchCloseRef = {
      off: () => {
        for (const ref of refs) workspace.offref(ref);
        this.contentEl.removeEventListener('pointerdown', clear, true);
        this.contentEl.removeEventListener('keydown', clear, true);
      },
    };
  }
  private clearSearchFlash() {
    const view = this.contentEl.ownerDocument.defaultView;
    if (this.searchFlashTimer !== null) (view ?? window).clearTimeout(this.searchFlashTimer);
    this.searchFlashTimer = null;
    this.searchFlashBlock?.classList.remove(SEARCH_BLOCK_FLASH);
    this.searchFlashBlock = null;
    this.findBar?.clearMatch();
    this.searchCloseRef?.off();
    this.searchCloseRef = null;
  }
  navigateToBlock(id: string) {
    if (this.blockNavigationTimer !== null) window.clearTimeout(this.blockNavigationTimer);
    const file = this.currentFile;
    const scroll = (attempt = 0) => {
      this.blockNavigationTimer = null;
      if (this.currentFile !== file) return;
      if (!this.editor || this.editorFile !== file) {
        if (attempt < 20) this.blockNavigationTimer = window.setTimeout(() => scroll(attempt + 1), 20);
        return;
      }
      const match = Editor.nodes(this.editor, { at: [], match: node => SlateElement.isElement(node) && node.__blockId === id }).next().value;
      if (match) this.revealNavigationTarget(match[0] as import('slate').Element, match[1]);
    };
    scroll();
  }
  private revealNavigationTarget(node: import('slate').Element, path: number[]) {
    if (!this.editor) return;
    const revealed = revealFoldedSelection(this.editor, Editor.range(this.editor, path));
    const target = ReactEditor.toDOMNode(this.editor, node);
    const toolbar = this.containerEl.querySelector<HTMLElement>('[data-wysimark-toolbar]');
    target.style.scrollMarginTop = `${toolbar ? toolbar.getBoundingClientRect().height + 14 + 16 : 16}px`;
    if (!this.readOnly) {
      Transforms.select(this.editor, Editor.start(this.editor, path));
      ReactEditor.focus(this.editor);
    }
    if (revealed) target.ownerDocument.defaultView?.requestAnimationFrame(() => { if (target.isConnected) target.scrollIntoView({ block: 'start', behavior: 'auto' }); });
    else target.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
  navigateToHeading(heading: string, line?: number, headingIndex?: number) {
    const scroll = (attempt = 0) => {
      if (!this.editor) { if (attempt < 20) window.setTimeout(() => scroll(attempt + 1), 20); return; }
      const headings = rootCache(this.editor).headings;
      const cache = this.currentFile ? this.app.metadataCache.getFileCache(this.currentFile)?.headings : undefined;
      const index = typeof line === 'number' ? cache?.findIndex(entry => entry.position.start.line === line) ?? -1 : -1;
      const sourceHeadings=cache?.length===headings.length?headings:headings.filter(entry=>entry.listIndex===undefined);
      const target=typeof headingIndex==='number'?headings[headingIndex]:index>=0?sourceHeadings[index]:headings.find(entry=>Node.string(entry.node).trim()===heading);
      const match=target?[target.node,ReactEditor.findPath(this.editor,target.node)] as const:undefined;
      if (match) {
        this.revealNavigationTarget(match[0], match[1]);
      }
    };
    scroll();
  }

  getState() {
    return {
      ...super.getState(),
      file: this.currentFile?.path,
      mode: (this.presentationPreviousMode ?? this.readOnly) ? 'preview' : 'source',
    };
  }

  private async loadContent(file: TFile) {
    // Don't reload if same file
    if (this.currentFile?.path === file.path) {
      return;
    }
    this.openingFile = file;
    this.stateReady = true;
    this.renderEditor();

    // Save previous file before switching
    if (this.currentFile && this.isDirty) {
      await this.saveFile();
    }

    this.currentFile = file;
    const rawContent = await this.app.vault.cachedRead(file);

    // Extract frontmatter, editable body, and trailing comments block
    const { frontmatter, body: rawBody } = extractFrontmatter(rawContent);
    const { body, comments } = extractCommentsFromMarkdown(rawBody);
    this.frontmatter = frontmatter;
    this.bodyContent = body;
    this.loadedComments = comments;
    this.fileContent = rawContent;
    this.savedContent = rawContent;
    this.lineEnding = getLineEnding(rawContent);
    this.isDirty = false;

    this.openingFile = null;
    this.renderEditor();
  }

  // Reload the current file from Obsidian (discard any unsaved changes)
  async reloadFile() {
    if (!this.currentFile) return;
    if (this.hasUnsavedChanges()) throw new NoteSyncConflict();
    const file = this.currentFile;

    // Clear any pending save timeout
    if (this.saveTimeout) {
      window.clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
    }

    // Read fresh content from disk
    const rawContent = await this.app.vault.read(file);
    if (this.currentFile !== file) return;
    if (this.hasUnsavedChanges()) throw new NoteSyncConflict();

    // Extract frontmatter, editable body, and trailing comments block
    const { frontmatter, body: rawBody } = extractFrontmatter(rawContent);
    const { body, comments } = extractCommentsFromMarkdown(rawBody);
    this.frontmatter = frontmatter;
    this.bodyContent = body;
    this.loadedComments = comments;
    this.fileContent = rawContent;
    this.savedContent = rawContent;
    this.lineEnding = getLineEnding(rawContent);
    this.isDirty = false;

    // Increment reloadKey to force React component remount
    this.reloadKey++;

    this.renderEditor();
  }

  getFrontmatter(): string { return this.frontmatter; }

  private hasUnsavedChanges(): boolean {
    return this.isDirty || !!(this.editor && !this.readOnly && this.editor.getMarkdown() !== this.lastEditorMarkdown);
  }

  private reportSyncError(error: unknown) {
    if (error instanceof NoteSyncConflict) {
      if (this.conflictNoticeShown) return;
      this.conflictNoticeShown = true;
      new Notice(getLanguage() === 'zh'
        ? 'Blo Editor：同一笔记存在冲突的修改。已保留当前编辑，未覆盖文件；请先复制或另存内容，再处理冲突。'
        : 'Blo Editor: This note has conflicting changes. Your current edits were kept and the file was not overwritten. Copy or save your edits elsewhere before resolving the conflict.', 0);
    } else {
      console.error('Blo Editor note synchronization', error);
      new Notice(getLanguage() === 'zh' ? 'Blo Editor：笔记同步失败，当前编辑已保留。' : 'Blo Editor: Note synchronization failed. Current edits were kept.');
    }
  }

  private lockSync(): () => void {
    return lockElement(this.contentEl);
  }

  private syncOnFocus(target: BloView | MarkdownView = this) {
    if (this.focusSync) {
      if (this.focusSyncTarget !== target) this.nextSyncTarget = target;
      return;
    }
    if (!this.currentFile || !this.root) return;
    const file = this.currentFile;
    const adaptBlo = (view: BloView): NoteSyncView => ({
      isCurrent: () => view.currentFile === file,
      isDirty: () => view.hasUnsavedChanges(),
      save: () => view.saveFile(),
      savedContent: () => view.savedContent,
      reload: async () => {
        const doc = view.contentEl.ownerDocument;
        view.restoreSyncFocus = doc.hasFocus() && !!doc.activeElement?.closest('[data-slate-editor="true"]');
        try { await view.reloadFile(); }
        catch (error) { view.restoreSyncFocus = false; throw error; }
      },
      lock: () => view.lockSync(),
    });
    const adaptNative = (view: MarkdownView): NoteSyncView => ({
      isCurrent: () => view.file === file,
      isDirty: () => view.getViewData() !== view.data,
      save: async () => {
        const disk = await this.app.vault.read(file);
        validateWrite(view.data, disk, view.getViewData());
        await view.save();
      },
      savedContent: () => view.data,
      reload: async () => {
        if (view.getViewData() !== view.data) throw new NoteSyncConflict();
        await view.onLoadFile(file);
      },
      lock: () => lockElement(view.contentEl),
    });
    const peers: NoteSyncView[] = [];
    this.app.workspace.iterateAllLeaves(leaf => {
      const view = leaf.view;
      if (view === target || (view as FileView).file !== file) return;
      if (view instanceof BloView && view.currentFile === file) peers.push(adaptBlo(view));
      else if (view instanceof MarkdownView) peers.push(adaptNative(view));
    });
    if (!peers.length) return;
    const task = noteSync.handoff(target instanceof BloView ? adaptBlo(target) : adaptNative(target), peers, () => this.app.vault.read(file));
    this.focusSyncTarget = target;
    const complete = task.then(() => { this.conflictNoticeShown = false; }, error => { this.reportSyncError(error); throw error; })
      .finally(() => {
        if (this.focusSync !== complete) return;
        this.focusSync = null; this.focusSyncTarget = null;
        const next = this.nextSyncTarget; this.nextSyncTarget = null;
        if (next) this.syncOnFocus(next);
      });
    this.focusSync = complete;
    void complete.catch(() => {});
  }

  async saveFile(): Promise<void> {
    const task = this.saveQueue.catch(() => {}).then(() => this.saveCurrentFile());
    this.saveQueue = task;
    return task;
  }

  private async saveCurrentFile(): Promise<void> {
    if (this.editor && !this.readOnly) {
      const markdown = this.editor.getMarkdown();
      if (markdown !== this.lastEditorMarkdown) { this.lastEditorMarkdown = markdown; this.handleChange(markdown); }
    }
    if (this.currentFile && this.isDirty) {
      const file = this.currentFile, content = this.fileContent, base = this.savedContent, children = this.editor?.children;
      try {
        await this.app.vault.process(file, disk => validateWrite(base, disk, content));
        notifyAttachmentNoteSaved(this.app);
      } catch (error) {
        if (error instanceof NoteSyncConflict) await this.saveConflictCopy(file, content);
        throw error;
      }
      if (this.currentFile === file) {
        this.savedContent = content;
        this.isDirty = this.fileContent !== content || this.editor?.children !== children;
        this.conflictNoticeShown = false;
      }
    }
  }

  private async saveConflictCopy(file: TFile, content: string): Promise<void> {
    const previous = this.conflictCopy;
    if (previous?.source === file && this.app.vault.getFileByPath(previous.copy.path) === previous.copy) {
      if (previous.content === content) return;
      try {
        await this.app.vault.process(previous.copy, disk => validateWrite(previous.content, disk, content));
        previous.content = content;
        return;
      } catch (error) {
        if (!(error instanceof NoteSyncConflict)) throw error;
      }
    }
    const folder = file.parent?.path && file.parent.path !== '/' ? `${file.parent.path}/` : '';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (let index = 1; index <= 1000; index++) {
      const path = `${folder}${file.basename} (Blo conflict ${stamp}${index === 1 ? '' : ` ${index}`}).md`;
      if (this.app.vault.getAbstractFileByPath(path)) continue;
      try {
        const copy = await this.app.vault.create(path, content);
        this.conflictCopy = { source: file, copy, content };
        new Notice(getLanguage() === 'zh' ? `冲突内容已保存到：${path}` : `Conflicting edits saved to: ${path}`, 0);
        return;
      } catch (error) {
        if (!this.app.vault.getAbstractFileByPath(path)) throw error;
      }
    }
    throw new Error('Could not create a conflict copy');
  }

  private async reloadFromDisk(): Promise<void> {
    const unlock = this.lockSync();
    try {
      if (this.hasUnsavedChanges()) {
        try { await this.saveFile(); }
        catch (error) {
          const backup = this.conflictCopy;
          if (!(error instanceof NoteSyncConflict) || !backup || backup.source !== this.currentFile || backup.content !== this.fileContent) throw error;
          this.isDirty = false;
          if (this.editor) this.lastEditorMarkdown = this.editor.getMarkdown();
        }
      }
      await this.reloadFile();
      this.conflictNoticeShown = false;
    } finally { unlock(); }
  }

  handleChange = (markdown: string) => {
    this.findBar?.refresh();
    if (this.readOnly) return;
    markdown = withLineEnding(markdown, this.lineEnding);
    if (markdown === this.bodyContent) return;
    if (this.editor) notifyCommentDocumentChanged(this.editor);
    // Update body content and combine with frontmatter & comments for full file content
    this.bodyContent = markdown;
    const comments = this.editor ? getEditorComments(this.editor) : this.loadedComments;
    this.fileContent = this.composeFileContent(markdown, comments);
    this.isDirty = true;

    // Auto-save with debounce (1 second delay)
    if (this.saveTimeout) window.clearTimeout(this.saveTimeout);
    this.saveTimeout = window.setTimeout(() => {
      this.saveTimeout = null;
      void this.saveFile().catch(error => this.reportSyncError(error));
    }, 1000);
  }

  /**
   * Handle saving an image file to the vault
   * @param file - The image file to save
   * @returns The URL to use for displaying the image in the editor
   */
  handleImageSave: OnImageSaveHandler = (file: File) =>
    this.saveAttachmentFile(file, this.currentFile?.path);

  private saveAttachmentFile = async (file: File, sourcePath?: string): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    const hash = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
    const source = sourcePath ?? this.currentFile?.path ?? '';
    const cleanName = file.name.replace(/[\\/]+/g, '_') || 'attachment';
    const name = hash.slice(0, 20) + '-' + cleanName;
    // O(1) content-addressed deduplication scoped strictly to the target attachment folder.
    const expectedPath = targetAttachmentPath(this.app, name, source);
    const existing = this.app.vault.getAbstractFileByPath(expectedPath);
    let savedFile: TFile;
    if (existing instanceof TFile) {
      savedFile = existing;
    } else {
      const normalizedPath = await nativeAttachmentPath(this.app, name, source);
      const created = this.app.vault.getAbstractFileByPath(normalizedPath);
      savedFile = created instanceof TFile ? created : await this.app.vault.createBinary(normalizedPath, arrayBuffer);
    }

    // Return the Obsidian resource URL for displaying in the editor
    // This URL format works within Obsidian's app environment
    const sourceDir = sourcePath?.split('/').slice(0, -1) ?? [];
    const targetParts = savedFile.path.split('/');
    while (sourceDir.length && targetParts.length && sourceDir[0] === targetParts[0]) {
      sourceDir.shift(); targetParts.shift();
    }
    return encodeURI('../'.repeat(sourceDir.length) + targetParts.join('/'));
  }

  /**
   * Glimmer Memo marks its popout body when the window attaches, which can happen
   * after this view opens, so follow that class instead of sampling it once.
   * The plugin also watches new windows to adopt their initial Markdown view
   * after Glimmer Memo has attached its marker.
   */
  private watchMemoPanel() {
    const doc = this.containerEl.ownerDocument;
    if (this.memoPanelObserver || !doc.body) return;
    // Use the target window's constructor: a popout document is observed from
    // the main renderer, and that window may load its own globals.
    const Observer = doc.defaultView?.MutationObserver ?? (typeof MutationObserver === 'undefined' ? null : MutationObserver);
    if (!Observer) return;
    this.memoPanelObserver = new Observer(() => this.syncMemoPanel());
    this.memoPanelObserver.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  }

  private memoPanelState() {
    if (isMemoPanelDocument(this.containerEl.ownerDocument)) return true;
    return !!this.currentFile && this.plugin.isMemoPanelLeaf(this.leaf, this.currentFile);
  }

  private syncMemoPanel() {
    if (this.root && this.memoPanelState() !== this.memoPanel) this.renderEditor();
  }

  handleReload = () => {
    void this.reloadFromDisk().catch(error => this.reportSyncError(error));
  }

  renderEditor() {
    if (!this.root) return;
    const memoPanel = this.memoPanelState();
    if (memoPanel !== this.memoPanel) {
      this.memoPanel = memoPanel;
      this.contentEl.toggleClass('blo-memo-panel', memoPanel);
    }

    this.root.render(
      <CacheProvider value={this.plugin.styleCache.forDocument(this.containerEl.ownerDocument)}>
      <KnowledgeSpaceContainer
        readOnly={this.readOnly}
        memoPanel={this.memoPanel}
        file={this.currentFile}
        loading={!this.stateReady||!!this.openingFile}
        openingFileName={this.openingFile?.basename}
        content={this.bodyContent}  // Pass only body content (without frontmatter)
        onChange={this.handleChange}
        onImageSave={this.handleImageSave}
        reloadKey={this.reloadKey}
        plugin={this.plugin}
        connectEditor={this.connectEditor}
      />
      </CacheProvider>
    );
  }
}
