import { isExternalFile, isPathInEditingScope } from './editing-scope';
import { installImageViewerIntegration } from './image-viewer-integration';
import { ui } from "./wysimark/utils/translations"
import { createEditorStyleCache } from './style-cache';
import { installOutlineFilter } from './outline';
import { Plugin, WorkspaceLeaf, TFile, MarkdownView, Notice, setTooltip } from 'obsidian';
import { applyHighlightColor, HIGHLIGHT_COLORS } from './wysimark/marks-plugin/methods/highlight-color';
import { DEFAULT_SETTINGS, BloSettingsTab } from './settings';
import { installEditorHotkeys } from './editor-hotkeys';
import type { EditorSettings } from './settings';
import { BloView, VIEW_TYPE_BLO } from "./BloView";
import { CommentsView, VIEW_TYPE_BLO_COMMENTS } from "./comments/CommentsView";
import type { Editor } from 'slate';
import { ReactEditor } from 'slate-react';
import { canOpenSlashMenu } from './slash-menu';
import { applyTextColor, toggleCurrentTextColor } from './wysimark/marks-plugin/methods/text-color';
import { isDrawingFile, openDrawing } from './drawings';
import { disposeAttachmentCleanup, startAttachmentCleanup } from './attachment-cleanup';
import { disposeNativeNavigationBridge, installNativeNavigationBridge, takeNativeNavigation } from './native-navigation';
import { configureAttachmentTrashStore } from './attachment-trash-store';
import { installDrawingNavigation } from './drawing-navigation';
import { mountPresentationOverlay } from './presentation/navigation';
import { NoteExportModal } from './note-export/modal';
import { parseBlockDocument } from './blocks/persistence';
import { IntegrationPreferences } from './integration-preferences';
import { ensureOptionalPlugin, optionalPluginManager, OPTIONAL_PLUGINS } from './optional-integrations';
import { isMemoPanelLeaf, isMemoPanelDocument, memoPanelEnabled, memoPanelStatus, popoutDocument, toggleMemoPanel } from './memo-panel';
import { MemoPanelSetupModal, setupMemoPanel } from './memo-panel-setup';
import { writeAiSkill } from './ai-skill';
import { writeDirectoryRules } from './ai-directory-rules';
import { COPY_AS_AI_QUOTE_COMMAND } from './ai-quote';

const INTEGRATION_SETTINGS = {
  imageViewer: { key: 'enableImageViewer', name: 'Image Toolkit' },
  drawings: { key: 'enableDrawings', name: 'Excalidraw' },
  memoPanel: { key: 'enableMemoPanel', name: 'Glimmer Memo' },
} as const;
type IntegrationFeature = keyof typeof INTEGRATION_SETTINGS;

export default class BloEditorPlugin extends Plugin {
  readonly styleCache=createEditorStyleCache();
  readonly integrationPreferences = new IntegrationPreferences();
  private disposed = false;
  private memoSetup: MemoPanelSetupModal | null = null;
  private memoWindows = new Map<Document, MutationObserver>();
  private commentsHostListeners = new Set<() => void>();
  settings: EditorSettings = { ...DEFAULT_SETTINGS };
  editorHotkeys?: ReturnType<typeof installEditorHotkeys>;
  private aiSkillWrite: Promise<void> | null = null;
  ensureAiSkill(): Promise<void> {
    if (!this.aiSkillWrite) this.aiSkillWrite = writeAiSkill(this.app, this.manifest).finally(() => { this.aiSkillWrite = null; });
    return this.aiSkillWrite;
  }
  async generateAiDirectoryRules(): Promise<string> {
    await this.ensureAiSkill();
    return writeDirectoryRules(this.app, this.manifest, this.settings.richEditingFolder);
  }
  onCommentsHostChange(listener: () => void): () => void {
    this.commentsHostListeners.add(listener);
    return () => { this.commentsHostListeners.delete(listener); };
  }
  notifyCommentsHostChange(): void {
    for (const listener of this.commentsHostListeners) listener();
  }
  resolveCommentsHost(previous: BloView | null): BloView | null {
    const active = this.app.workspace.getActiveViewOfType(BloView);
    if (active && active.currentFile) return active;
    if (previous && previous.currentFile &&
      this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO).some(leaf => leaf.view === previous)) {
      return previous;
    }
    const fallback = this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO)
      .map(leaf => leaf.view)
      .find((view): view is BloView => view instanceof BloView && !!view.currentFile);
    return fallback ?? null;
  }
  async activateCommentsView(host?: BloView, focusCommentId?: string): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO_COMMENTS)[0];
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf('split', 'vertical');
      await leaf.setViewState({ type: VIEW_TYPE_BLO_COMMENTS, active: true });
    }
    if (host && leaf.view instanceof CommentsView) leaf.view.setTargetHost(host);
    await this.app.workspace.revealLeaf(leaf);
    if (focusCommentId && leaf.view instanceof CommentsView) leaf.view.revealComment(focusCommentId);
  }
  private nativeLeaves = new WeakMap<WorkspaceLeaf, string>();
  private manualBloLeaves = new WeakMap<WorkspaceLeaf, string>();
  private openingLeaves = new WeakSet<WorkspaceLeaf>();
  private pdfExportLeaves = new WeakSet<WorkspaceLeaf>();
  private bloFormatCache = new WeakMap<TFile, { mtime: number; size: number; result: Promise<boolean> }>();
  async onload(): Promise<void> {
    await super.onload();
    installNativeNavigationBridge();
    this.register(() => disposeNativeNavigationBridge());
    this.register(()=>this.styleCache.cache.sheet.flush());
    installOutlineFilter(this,file=>{
      const active=this.app.workspace.getActiveViewOfType(BloView);
      if(active?.currentFile===file)return active.editor??undefined;
      for(const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO)) {
        const view=leaf.view;
        if(view instanceof BloView&&view.currentFile===file)return view.editor??undefined;
      }
    });
    // Set native tooltip options before Obsidian's delegated hover handler runs.
    this.registerDomEvent(document,'mouseover',event=>{
      const target = event.target as Element | null;
      const viewerTooltip = {delay:150,placement:'top' as const,gap:8,classes:['blo-image-viewer-tooltip']};
      const caption = target?.closest<HTMLElement>('.oit-normal .oit-img-title');
      if (caption) {
        const label = caption.querySelector<HTMLElement>('.oit-img-title-name') || caption;
        caption.removeAttribute('title');
        label.removeAttribute('title');
        const text = label.textContent?.trim();
        if (!caption.querySelector('input') && text) setTooltip(caption,text,viewerTooltip);
        else caption.removeAttribute('aria-label');
        return;
      }
      const control=target?.closest<HTMLElement>('[aria-label]');
      if(!control?.closest('.wysimark-container, .wysimark-overlay, .oit-img-toolbar'))return;
      const placement=control.dataset.tooltipPosition;
      const viewerToolbar = control.closest('.oit-img-toolbar');
      const toolbarControl = control.hasAttribute('data-toolbar-title') || !!control.closest('[data-wysimark-toolbar],.wysimark-image-toolbar');
      setTooltip(control,control.getAttribute('aria-label')!,{delay:control.classList.contains('wysimark-block-handle')?1000:toolbarControl?600:150,...(viewerToolbar
        ? viewerTooltip
        : control.classList.contains('wysimark-media-import-icon') ? {placement:'top' as const,gap:8,classes:['blo-media-import-tooltip']}
        : ['top','bottom','left','right'].includes(placement||'')?{placement:placement as 'top'|'bottom'|'left'|'right'}:{})});
    },true);
    const savedSettings = await this.loadData();
    this.settings = Object.assign(this.settings, savedSettings);
    // Attachment location is owned by Obsidian; do not silently mutate Obsidian's
    // global vault config on startup, just drop the legacy plugin-local field.
    delete (this.settings as EditorSettings & { attachmentFolder?: string }).attachmentFolder;
    configureAttachmentTrashStore(this.app, this.manifest.dir);
    this.app.workspace.onLayoutReady(() => {
      if (!this.disposed) startAttachmentCleanup(this.app, () => this.settings);
    });
    this.settings.showListGuides = this.settings.showListGuides !== false;
    this.settings.excludeExternalMarkdown = this.settings.excludeExternalMarkdown !== false;
    delete (this.settings as EditorSettings & { autoLinkTitle?: boolean }).autoLinkTitle;
    delete (this.settings as any).deleteEmbeddedAttachments;
    delete (this.settings as any).deleteImageAttachments;
    delete (this.settings as any).deleteDrawingAttachments;
    if (!Array.isArray(this.settings.integrationOptOut)) this.settings.integrationOptOut = [];
    this.syncIntegrations();
    this.addSettingTab(new BloSettingsTab(this));
    void this.ensureAiSkill().catch(error => console.error('Blo Editor: could not prepare AI skill', error));
    installDrawingNavigation(this);
    installImageViewerIntegration(this, () => {
      const editors: Editor[] = [];
      this.app.workspace.iterateAllLeaves(leaf => {
        if (leaf.view instanceof BloView && leaf.view.editor) editors.push(leaf.view.editor);
      });
      return editors;
    });

    // Reuse Image Toolkit's viewer without intercepting Slate's single-click selection.
    const previewImage = (event: MouseEvent) => {
      if (!this.settings.enableImageViewer) return;
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || !image.closest('.wysimark-container')) return;
      if (image.closest('.oit')) return;
      if (event.type === 'click' && !image.closest('.wysimark-reading')) return;
      const toolkit = (this.app as any).plugins.plugins['obsidian-image-toolkit'];
      toolkit?.clickImage?.(event);
      for (const view of toolkit?.getAllContainerViews?.() ?? []) {
        const overlay = view.imgInfo?.oitContainerEl as HTMLElement | undefined;
        if (overlay && overlay.style.display !== 'none') mountPresentationOverlay(overlay);
      }
    };
    this.registerDomEvent(document, 'dblclick', previewImage);
    this.registerDomEvent(document, 'click', previewImage);

    // Register the Wysimark view
    this.registerView(VIEW_TYPE_BLO, (leaf) => new BloView(leaf, this));
    this.registerView(VIEW_TYPE_BLO_COMMENTS, (leaf) => new CommentsView(leaf, this));
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file, source, leaf) => {
      if (!(file instanceof TFile) || file.extension !== 'md' || isDrawingFile(this.app, file)) return;
      if (source === 'more-options') {
        const targetLeaf = leaf ?? this.app.workspace.activeLeaf;
        if (targetLeaf?.view instanceof MarkdownView && targetLeaf.view.file?.path === file.path) {
          menu.addItem(item => item
            .setSection('pane')
            .setTitle(ui('用 Blo Editor 打开'))
            .setIcon('blocks')
            .onClick(() => { void this.openInBloEditor(targetLeaf); }));
        }
        return;
      }
      if (!source.includes('file-explorer')) return;
      menu.addItem(item => item.setTitle(ui('导出笔记')).setIcon('file-output').setSection('action').onClick(() => {
        void this.exportFile(file).catch(error => new Notice(ui('笔记导出失败：') + String(error).slice(0, 300)));
      }));
    }));
    // Retain the command ID so existing hotkeys open the upgraded export dialog.
    this.addCommand({ id: 'export-pdf', name: ui('导出笔记'), checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(BloView);
      if (!view?.editor || !view.currentFile) return false;
      if (!checking) new NoteExportModal(view).open();
      return true;
    }});
    this.addCommand({id: 'slash-menu', name: ui("打开简洁命令菜单"), checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(BloView);
      if (!view?.editor || !canOpenSlashMenu(view.editor)) return false;
      if (!checking) { view.editor.insertText('/'); ReactEditor.focus(view.editor); }
      return true;
    }});
    this.addCommand({ id: 'insert-drawing', name: ui('插入画板'), checkCallback: checking => {
      if (!this.settings.enableDrawings) return false;
      const view = this.app.workspace.getActiveViewOfType(BloView);
      if (!view?.editor || !view.currentFile || view.readOnly) return false;
      if (!checking) void view.editor.wysimark.insertDrawing?.();
      return true;
    }});
    this.addCommand({
      id: COPY_AS_AI_QUOTE_COMMAND,
      name: ui('复制为 AI 引用'),
      hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'C' }],
      checkCallback: checking => {
        const copy = this.app.workspace.getActiveViewOfType(BloView)?.prepareAiQuoteCopy();
        if (!copy) return false;
        if (!checking) copy();
        return true;
      },
    });
    this.addCommand({
      id: 'open-comments-panel',
      name: ui('打开评论面板'),
      callback: () => {
        const active = this.app.workspace.getActiveViewOfType(BloView) ?? undefined;
        void this.activateCommentsView(active);
      },
    });
    this.addCommand({
      id: 'copy-unresolved-comments',
      name: ui('复制疑问给 AI'),
      checkCallback: checking => {
        const view = this.resolveCommentsHost(null);
        if (!view?.editor || !view.currentFile) return false;
        if (!checking) view.copyCommentsForAi('minimal');
        return true;
      },
    });
    this.addCommand({ id: 'toggle-memo-panel', name: ui('打开/关闭速记面板'), checkCallback: checking => {
      if (!this.settings.enableMemoPanel || !memoPanelEnabled(this.app)) return false;
      if (!checking) void this.toggleMemoPanelWindow();
      return true;
    }});
    this.addCommand({ id: 'text-color', name: ui("应用上次字体颜色"), hotkeys: [{ modifiers: ['Mod', 'Alt'], key: 'C' }], checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(BloView);
      if (!(view instanceof BloView) || view.readOnly || !view.editor) return false;
      if (!checking) {
        toggleCurrentTextColor(view.editor);
      }
      return true;
    }});
    this.registerDomEvent(document, 'click', event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement;
      const item = target.closest?.('.tree-item-self');
      if (!item || target.closest('.collapse-icon')) return;
      const outline = this.app.workspace.getLeavesOfType('outline').find(leaf => leaf.view.containerEl.contains(item))?.view as any;
      const heading = outline?.cachedHeadingDom?.find((node: any) => node.selfEl === item)?.heading;
      if (!heading || !outline.file) return;
      const active = this.app.workspace.getActiveViewOfType(BloView);
      const view = active instanceof BloView && active.currentFile === outline.file ? active :
        this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO).map(leaf => leaf.view).find(view => view instanceof BloView && view.currentFile === outline.file) as BloView | undefined;
      if (!view) return;
      event.preventDefault(); event.stopImmediatePropagation();
      void this.app.workspace.revealLeaf(view.leaf);
      view.navigateToHeading(heading.__bloSourceHeading??heading.heading, heading.position.start.line,heading.__bloHeadingIndex);
    }, { capture: true });

    // Add command to toggle sidebar
    this.addCommand({
      id: 'toggle-sidebar',
      name: ui("打开富文本编辑器"),
      callback: () => {
        void this.activateBloView();
      },
    });
    this.addCommand({ id: 'open-native-editor', name: ui("在当前标签打开原生编辑器"), callback: async () => {
      const leaf = this.app.workspace.activeLeaf;
      if (leaf) await this.openInNativeEditor(leaf);
    }});
    this.editorHotkeys = installEditorHotkeys(this, () => this.app.workspace.getActiveViewOfType(BloView)?.editor ?? undefined);
    if (!this.settings.nativeShortcutMigrationVersion) {
      try {
        if (await this.editorHotkeys.migrateClearedNativeBindings()) {
          this.settings.nativeShortcutMigrationVersion = 1;
          await this.saveData(this.settings);
        }
      } catch (error) {
        console.error('Blo Editor: could not migrate native shortcuts', error);
      }
    }

    // Listen for active file changes
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', (leaf) => {
        if (leaf) {
          const view = leaf.view;
          if (view instanceof BloView) void this.enforceEditingScope(leaf);
          if (view instanceof MarkdownView) {
            const file = view.file;
            if (file && file.extension === 'md') {
              void this.openRichByDefault(leaf, file);
            }
          }
        }
      })
    );
    this.registerEvent(this.app.workspace.on('file-open', file => {
      const leaf = this.app.workspace.activeLeaf;
      if (leaf && file) {
        if (leaf.view instanceof BloView) void this.enforceEditingScope(leaf);
        else void this.openRichByDefault(leaf, file);
      }
    }));
    this.registerEvent(this.app.workspace.on('window-open', win => this.watchMemoWindow(win.doc)));
    this.registerEvent(this.app.workspace.on('window-close', win => {
      win.doc.body?.classList.remove('blo-memo-panel-managed');
      this.memoWindows.get(win.doc)?.disconnect();
      this.memoWindows.delete(win.doc);
    }));
    this.app.workspace.onLayoutReady(() => {
      if (this.disposed) return;
      for (const leaf of this.allLeaves()) {
        const doc = popoutDocument(leaf);
        if (doc) this.watchMemoWindow(doc);
      }
      // Dependencies load in any order, so detect them once the workspace is up.
      void this.enableDetectedIntegrations().then(() => {
        this.syncMemoWindowMasks();
        // A reload keeps the quick memo popout; put Blo back into it.
        if (this.settings.enableMemoPanel) void this.adoptMemoPanelViews();
      });
      void this.enforceEditingScope();
      const leaf = this.app.workspace.activeLeaf;
      if (leaf?.view instanceof MarkdownView && leaf.view.file) void this.openRichByDefault(leaf, leaf.view.file);
    });
  }
  private syncMemoWindowMasks(onlyDoc?: Document) {
    const active = !this.disposed && this.settings.enableMemoPanel && memoPanelEnabled(this.app);
    const docs = onlyDoc ? [onlyDoc] : Array.from(this.memoWindows.keys());
    for (const doc of docs) doc.body?.classList.toggle('blo-memo-panel-managed', active);
  }
  /** Glimmer Memo marks its window after the initial Markdown view opens. */
  private watchMemoWindow(doc: Document) {
    if (this.disposed || this.memoWindows.has(doc) || !doc.body) return;
    this.syncMemoWindowMasks(doc);
    const Observer = doc.defaultView?.MutationObserver;
    if (!Observer) return;
    let marked = isMemoPanelDocument(doc);
    const observer = new Observer(() => {
      const next = isMemoPanelDocument(doc);
      if (next === marked) return;
      marked = next;
      if (!marked || this.disposed) return;
      this.syncMemoWindowMasks(doc);
      void this.enableDetectedIntegrations().then(() => this.adoptMemoPanelViews()).catch(error => {
        console.error('Blo Editor: could not adopt the quick memo panel', error);
      });
    });
    observer.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    this.memoWindows.set(doc, observer);
  }
  isFileInEditingScope(file: TFile): boolean {
    return file.extension === 'md' && isPathInEditingScope(file.path, this.settings.richEditingFolder);
  }
  isExternalMarkdownExcluded(file: TFile): boolean {
    return this.settings.excludeExternalMarkdown && isExternalFile(file, this.app as unknown as { vault?: { externalFileManager?: { getLoadedFile?: (path: string) => unknown } } });
  }
  isManualBloOverride(leaf: WorkspaceLeaf, file: TFile): boolean {
    return this.manualBloLeaves.get(leaf) === file.path;
  }
  private isNativeOverride(leaf: WorkspaceLeaf, file: TFile): boolean {
    return this.nativeLeaves.get(leaf) === file.path;
  }
  async openInBloEditor(leaf: WorkspaceLeaf): Promise<void> {
    if (this.disposed || !(leaf.view instanceof MarkdownView) || !leaf.view.file || this.openingLeaves.has(leaf)) return;
    const view = leaf.view;
    const file = view.file;
    if (file.extension !== 'md' || isDrawingFile(this.app, file)) return;
    const mode = view.getMode();
    this.openingLeaves.add(leaf);
    try {
      await view.save();
      if (this.disposed || leaf.view !== view || view.file?.path !== file.path) return;
      this.nativeLeaves.delete(leaf);
      this.manualBloLeaves.set(leaf, file.path);
      const navigation = takeNativeNavigation(leaf, file.path);
      await leaf.setViewState({ type: VIEW_TYPE_BLO, state: { file: file.path, mode }, active: leaf === this.app.workspace.activeLeaf }, navigation);
    } finally {
      this.openingLeaves.delete(leaf);
    }
  }
  async openInNativeEditor(leaf: WorkspaceLeaf): Promise<void> {
    if (this.disposed || !(leaf.view instanceof BloView) || !leaf.view.currentFile || this.openingLeaves.has(leaf)) return;
    const view = leaf.view;
    const file = view.currentFile;
    const mode = view.getMode();
    this.openingLeaves.add(leaf);
    try {
      await view.saveFile();
      if (this.disposed || leaf.view !== view || view.currentFile !== file) return;
      this.manualBloLeaves.delete(leaf);
      this.nativeLeaves.set(leaf, file.path);
      await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode, source: false }, active: leaf === this.app.workspace.activeLeaf });
      if (this.isMemoPanelLeaf(leaf, file)) leaf.view.containerEl.addClass('blo-memo-native');
    } finally {
      this.openingLeaves.delete(leaf);
    }
  }
  /** The quick memo popout keeps its own single note; only Blo-owned tabs are scoped. */
  isMemoPanelLeaf(leaf: WorkspaceLeaf, file?: TFile | null): boolean {
    return isMemoPanelLeaf(this.app, leaf, file);
  }
  private async toggleMemoPanelWindow(): Promise<void> {
    try {
      if (!await toggleMemoPanel(this.app)) new Notice(ui('未检测到 Glimmer Memo，请先安装并启用速记面板插件'));
    } catch (error) {
      console.error('Blo Editor: could not toggle the quick memo panel', error);
      new Notice(ui('无法打开速记面板，请检查 Glimmer Memo 插件'));
    }
  }
  private syncIntegrations() {
    this.integrationPreferences.set({ imageViewer: this.settings.enableImageViewer, drawings: this.settings.enableDrawings });
  }
  private integrationDependencyEnabled(feature: IntegrationFeature): boolean {
    if (feature === 'memoPanel') return memoPanelEnabled(this.app);
    const manager = optionalPluginManager(this.app), id = OPTIONAL_PLUGINS[feature];
    return !!manager.plugins[id] || manager.enabledPlugins.has(id);
  }
  /**
   * An enabled dependency turns its integration on by itself, so a plugin the
   * user already runs needs no setup in Blo. Manually turning an integration off
   * records an opt-out that detection respects.
   */
  async enableDetectedIntegrations(): Promise<boolean> {
    if (this.disposed) return false;
    const optOut = new Set(this.settings.integrationOptOut);
    let changed = false;
    for (const feature of Object.keys(INTEGRATION_SETTINGS) as IntegrationFeature[]) {
      const { key } = INTEGRATION_SETTINGS[feature];
      if (this.settings[key] || optOut.has(feature) || !this.integrationDependencyEnabled(feature)) continue;
      this.settings[key] = true;
      changed = true;
    }
    if (!changed) return false;
    this.syncIntegrations();
    await this.saveData(this.settings);
    this.syncMemoWindowMasks();
    if (this.settings.enableMemoPanel) await this.adoptMemoPanelViews();
    return true;
  }
  private recordIntegrationChoice(feature: IntegrationFeature, enabled: boolean) {
    const choices = new Set(this.settings.integrationOptOut);
    if (enabled) choices.delete(feature); else choices.add(feature);
    this.settings.integrationOptOut = [...choices];
  }
  async setOptionalIntegration(feature: IntegrationFeature, enabled: boolean): Promise<boolean> {
    const { key, name } = INTEGRATION_SETTINGS[feature];
    const previous = this.settings[key];
    const previousChoices = [...this.settings.integrationOptOut];
    try {
      if (enabled && feature === 'memoPanel') {
        if (memoPanelStatus(this.app) === 'unsupported') {
          new Notice(ui('Glimmer Memo 仅支持桌面端'));
          return previous;
        }
        if (!memoPanelEnabled(this.app)) {
          if (this.memoSetup) return previous;
          const setup = setupMemoPanel(this.app);
          this.memoSetup = setup.modal;
          let ready: boolean;
          try { ready = await setup.result; }
          finally { this.memoSetup = null; }
          if (!ready) return previous;
        }
      }
      if (enabled && feature !== 'memoPanel') await ensureOptionalPlugin(this.app, feature);
      if (this.disposed) return previous;
      this.settings[key] = enabled;
      this.recordIntegrationChoice(feature, enabled);
      this.syncIntegrations();
      await this.saveData(this.settings);
    } catch (error) {
      this.settings[key] = previous;
      this.settings.integrationOptOut = previousChoices;
      this.syncIntegrations();
      console.error('Blo Editor: optional integration failed', error);
      new Notice(ui('无法启用 {name}，请检查网络或在第三方插件中手动安装并启用。', { name }));
    }
    if (feature === 'memoPanel' && this.settings[key] === enabled && !this.disposed) {
      this.syncMemoWindowMasks();
      try { await (enabled ? this.adoptMemoPanelViews() : this.releaseMemoPanelViews()); }
      catch (error) {
        console.error('Blo Editor: could not switch the quick memo editor', error);
        new Notice(ui('无法切换速记编辑器，请重新开关速记面板适配后重试。'));
      }
    }
    return this.settings[key];
  }
  private async adoptMemoPanelViews(): Promise<void> {
    if (this.disposed || !this.settings.enableMemoPanel || !memoPanelEnabled(this.app)) return;
    for (const leaf of this.allLeaves()) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file && this.isMemoPanelLeaf(leaf, view.file)) await this.openRichByDefault(leaf, view.file);
    }
  }
  setListGuidesVisible(visible: boolean) {
    this.settings.showListGuides = visible;
    for (const leaf of this.allLeaves()) {
      if (leaf.view instanceof BloView) leaf.view.contentEl.toggleClass('blo-hide-list-guides', !visible);
    }
  }
  private allLeaves(): WorkspaceLeaf[] {
    const leaves: WorkspaceLeaf[] = [];
    this.app.workspace.iterateAllLeaves(leaf => { leaves.push(leaf); });
    return leaves;
  }
  private async releaseMemoPanelViews(): Promise<void> {
    for (const leaf of this.allLeaves()) {
      const view = leaf.view;
      if (!(view instanceof BloView) || !view.currentFile || !this.isMemoPanelLeaf(leaf, view.currentFile)) continue;
      const file = view.currentFile, mode = view.getMode();
      await view.saveFile();
      if (this.disposed || this.settings.enableMemoPanel || leaf.view !== view || view.currentFile !== file) continue;
      await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode, source: false }, active: leaf === this.app.workspace.activeLeaf });
    }
  }
  isPdfExportLeaf(leaf: WorkspaceLeaf) { return this.pdfExportLeaves.has(leaf); }
  private async exportFile(file: TFile) {
    const workspace = this.app.workspace;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_BLO).map(leaf => leaf.view)
      .find((view): view is BloView => view instanceof BloView && view.currentFile === file && !!view.editor);
    if (existing) {
      await workspace.revealLeaf(existing.leaf);
      new NoteExportModal(existing).open();
      return;
    }
    for (const leaf of workspace.getLeavesOfType('markdown')) {
      if (leaf.view instanceof MarkdownView && leaf.view.file === file) await leaf.view.save();
    }
    // Explicit export also works outside the automatic editing folder. The
    // exception belongs only to this temporary read-only preview.
    const original = workspace.activeLeaf;
    const leaf = workspace.getLeaf('tab');
    this.pdfExportLeaves.add(leaf);
    const cleanup = () => {
      const restore = workspace.activeLeaf === leaf;
      this.pdfExportLeaves.delete(leaf);
      leaf.detach();
      if (restore && original && original.parent) void workspace.revealLeaf(original);
    };
    try {
      await leaf.setViewState({ type: VIEW_TYPE_BLO, state: { file: file.path, mode: 'preview' }, active: true });
      await workspace.revealLeaf(leaf);
      const deadline = Date.now() + 10000;
      while (leaf.view instanceof BloView && !leaf.view.editor && Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, 25));
      }
      const view = leaf.view;
      if (!(view instanceof BloView) || view.currentFile !== file || !view.editor) throw new Error(ui('编辑器尚未就绪，请稍后重试'));
      new NoteExportModal(view, cleanup).open();
    } catch (error) { cleanup(); throw error; }
  }
  async enforceEditingScope(onlyLeaf?: WorkspaceLeaf, ignoreManual = false): Promise<void> {
    if (!this.settings.restrictExistingBloTabs && !this.settings.excludeExternalMarkdown) return;
    for (const leaf of onlyLeaf ? [onlyLeaf] : this.app.workspace.getLeavesOfType(VIEW_TYPE_BLO)) {
      const view = leaf.view;
      if (!(view instanceof BloView) || !view.currentFile || isDrawingFile(this.app, view.currentFile) || this.openingLeaves.has(leaf) || this.pdfExportLeaves.has(leaf)) continue;
      if (!ignoreManual && this.isManualBloOverride(leaf, view.currentFile)) continue;
      const blockedByExternal = this.isExternalMarkdownExcluded(view.currentFile);
      const blockedByScope = this.settings.restrictExistingBloTabs && !this.isFileInEditingScope(view.currentFile) && !this.isMemoPanelLeaf(leaf, view.currentFile);
      if (!blockedByExternal && !blockedByScope) continue;
      const file = view.currentFile, mode = view.getMode();
      this.openingLeaves.add(leaf);
      try {
        await view.saveFile();
        if (!ignoreManual && this.isManualBloOverride(leaf, file)) continue;
        const stillBlockedByExternal = this.isExternalMarkdownExcluded(file);
        const stillBlockedByScope = this.settings.restrictExistingBloTabs && !this.isFileInEditingScope(file) && !this.isMemoPanelLeaf(leaf, file);
        if ((!stillBlockedByExternal && !stillBlockedByScope) || leaf.view !== view || view.currentFile !== file) continue;
        this.manualBloLeaves.delete(leaf);
        await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode }, active: leaf === this.app.workspace.activeLeaf });
      } finally { this.openingLeaves.delete(leaf); }
    }
  }
  private async openRichByDefault(leaf: WorkspaceLeaf, file: TFile) {
    const memoPanel = this.isMemoPanelLeaf(leaf, file);
    // Glimmer Memo owns its popout; use Blo there only while the integration is on.
    if (this.disposed || memoPanel && (!this.settings.enableMemoPanel || !memoPanelEnabled(this.app))) return;
    // The memo panel is an explicit choice, so it opens with Blo outside the editing scope.
    const outsideScope = !memoPanel && !this.isFileInEditingScope(file);
    if (file.extension !== 'md' || isDrawingFile(this.app, file) || this.isExternalMarkdownExcluded(file) || (!this.settings.preferRichEditing && !memoPanel) || this.isNativeOverride(leaf, file) || this.openingLeaves.has(leaf) ||
      (this.settings.restrictExistingBloTabs && outsideScope) ||
      !(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== file.path) return;
    const mode = leaf.view.getMode();
    const maskedContainer = !outsideScope ? leaf.view.containerEl : null;
    maskedContainer?.addClass('blo-note-switching');
    this.openingLeaves.add(leaf);
    try {
      await leaf.view.save();
      if (outsideScope) {
        if (this.settings.restrictExistingBloTabs) return;
        let cached = this.bloFormatCache.get(file);
        if (!cached || cached.mtime !== file.stat.mtime || cached.size !== file.stat.size) {
          cached = { mtime: file.stat.mtime, size: file.stat.size,
            result: this.app.vault.cachedRead(file).then(source => parseBlockDocument(source, () => []) !== null) };
          this.bloFormatCache.set(file, cached);
        }
        if (!await cached.result) return;
      }
      if (this.disposed || memoPanel !== this.isMemoPanelLeaf(leaf, file) || memoPanel && (!this.settings.enableMemoPanel || !memoPanelEnabled(this.app)) ||
        this.isExternalMarkdownExcluded(file) || (!this.settings.preferRichEditing && !memoPanel) || (this.settings.restrictExistingBloTabs && outsideScope) || this.isNativeOverride(leaf, file) || isDrawingFile(this.app, file) || !(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== file.path) return;
      leaf.view.containerEl.addClass('blo-note-switching');
      const navigation = takeNativeNavigation(leaf, file.path);
      await leaf.setViewState({ type: VIEW_TYPE_BLO, state: { file: file.path, mode }, active: leaf === this.app.workspace.activeLeaf }, navigation);
    } catch (error) {
      this.bloFormatCache.delete(file);
      if (memoPanel && leaf.view instanceof MarkdownView) leaf.view.containerEl.addClass('blo-memo-native');
      console.error('Blo Editor: could not restore rich editor', error);
    } finally {
      maskedContainer?.removeClass('blo-note-switching');
      if (leaf.view instanceof MarkdownView) leaf.view.containerEl.removeClass('blo-note-switching');
      this.openingLeaves.delete(leaf);
      // The host may attach its marker while the native save is in flight.
      if (!this.disposed && !memoPanel && this.isMemoPanelLeaf(leaf, file)) void this.openRichByDefault(leaf, file);
    }
  }

  onunload(): void {
    this.disposed = true;
    disposeAttachmentCleanup(this.app);
    this.memoSetup?.close();
    this.memoSetup = null;
    for (const [doc, observer] of this.memoWindows) {
      doc.body?.classList.remove('blo-memo-panel-managed');
      observer.disconnect();
    }
    this.memoWindows.clear();
    // Views, events, and commands registered via registerView/registerEvent/addCommand
    // are automatically cleaned up by Obsidian's plugin system.
    // Do NOT call detachLeavesOfType here to preserve user's layout during plugin updates.
  }

  // Activate/reveal the Wysimark view
  openTextColor(editor: Editor) {
    if (editor.wysimark.readOnly) return;
    const root = ReactEditor.toDOMNode(editor, editor).closest('.wysimark-container');
    root?.querySelector('[data-wysimark-text-color-icon]')?.closest<HTMLElement>('[data-item-type="button"]')?.click();
  }
  setTextColor(editor: Editor, color: string | null) {
    if (editor.wysimark.readOnly) return;
    color = color?.toUpperCase() || null;
    this.settings.defaultTextColor = color;
    void this.saveData(this.settings);
    applyTextColor(editor, color);
  }
  setHighlightColor(editor: Editor, color: string | null) {
    if (editor.wysimark.readOnly || color && !HIGHLIGHT_COLORS.includes(color)) return;
    if (color) { this.settings.defaultHighlightColor = color; void this.saveData(this.settings); }
    applyHighlightColor(editor, color);
  }
  async activateBloView(): Promise<void> {
    const { workspace } = this.app;
    const activeFile = this.app.workspace.getActiveFile();
    if (activeFile && isDrawingFile(this.app, activeFile)) {
      await openDrawing(this.app, activeFile);
      return;
    }
    if (activeFile && (this.isExternalMarkdownExcluded(activeFile) || (this.settings.restrictExistingBloTabs && !this.isFileInEditingScope(activeFile)))) {
      await this.enforceEditingScope(workspace.activeLeaf ?? undefined);
      return;
    }
    let leaf: WorkspaceLeaf | null = null;

    const existingLeaves = workspace.getLeavesOfType(VIEW_TYPE_BLO);
    if (existingLeaves.length > 0) {
      leaf = existingLeaves[0];
    } else {
      leaf = workspace.getLeaf('tab');
      if (leaf) {
        await leaf.setViewState({ type: VIEW_TYPE_BLO, active: true });
      }
    }

    if (leaf) {
      void workspace.revealLeaf(leaf);

      // Load the current active file
      if (activeFile && activeFile.extension === 'md') {
        const view = leaf.view as BloView;
        if (view && view.loadNote) {
          await view.loadNote(activeFile);
        }
      }
    }
  }

}
