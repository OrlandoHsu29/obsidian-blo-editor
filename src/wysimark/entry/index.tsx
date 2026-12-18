import { useCallback, useEffect, useRef, useSyncExternalStore } from "react"
import { BaseRange, Descendant, Editor, NodeEntry, Range } from "slate"
import { HistoryEditor } from "slate-history"
import { defaultScrollSelectionIntoView, ReactEditor, RenderLeafProps, Slate } from "slate-react"
import { isPointerSelecting } from '../../blocks/pointer-selection'
import { clearTextDrag, dropTextDrag, startTextDrag, textDragOver } from '../../blocks/text-drag'
import { takeBoundaryInputScroll } from '../../blocks/boundary'
import { tableCellSelection } from '../table-plugin/cell-selection'
import { isDomElement } from '../../dom-guards'

import { parse } from "../convert"
import { throttle } from "../utils/throttle"
import { SinkEditable } from "./SinkEditable"
import { replaceDocument } from "./replace-document"
import { useEditor } from "./useEditor"
import { MarkdownChangeTracker } from "./markdown-change-tracker"
import type { GetVaultFilePathsHandler, GetVaultImagePathsHandler } from "./types"
import { SlashPopover } from '../../SlashPopover'
import { CommentMarkBadge } from '../../comments/CommentMarkBadge'
import { notifyEditorFocusChange } from "./use-editor-focused"
import { getEditorCommentState, getResolvedComments, subscribeEditorComments, syncQaBlockPresence } from '../../comments/store'
import { trackLinkIconSelection } from '../anchor-plugin/pointer-selection'
import { prepareLinkBoundaryInput } from '../anchor-plugin/link-input'
import { renderLinkInputText } from '../anchor-plugin/render-element/link-input-text'

export type { Element, Text } from "./plugins"

export { useEditor }

const EMPTY_DECORATIONS: BaseRange[] = []

function renderLeaf({ children, attributes, leaf }: RenderLeafProps) {
  const decorated = leaf as typeof leaf & {
    bloComment?: true
    bloCommentActive?: true
    bloCommentId?: string
    bloCommentKind?: 'question' | 'note'
  }
  if (decorated.bloComment) {
    return (
      <span
        {...attributes}
        className={decorated.bloCommentActive ? 'blo-comment-mark is-active' : 'blo-comment-mark'}
        data-blo-comment-id={decorated.bloCommentId}
        data-blo-comment-kind={decorated.bloCommentKind ?? 'question'}
      >
        {children}
      </span>
    )
  }
  return <span {...attributes}>{children}</span>
}

/**
 * slate-react's defaultScrollSelectionIntoView skips zero-dimension focus rects
 * only when `leafEl` still has dimensions; hidden leaves (e.g. `display: none`
 * Mermaid source or folded blocks) report 0x0 for both and fall through to
 * scroll-into-view-if-needed at (0, 0), jumping the viewport upward.
 */
function hasVisibleSelectionFocus(editor: Editor, range: globalThis.Range): boolean {
  if (typeof range.cloneRange !== 'function' || typeof range.getBoundingClientRect !== 'function') return true
  const focus = range.cloneRange()
  focus.collapse(!!editor.selection && Range.isBackward(editor.selection))
  const rect = focus.getBoundingClientRect()
  return !(rect.width === 0 && rect.height === 0 && rect.x === 0 && rect.y === 0)
}

/**
 * Handler for saving image files to vault
 * @param file - The file to save
 * @param path - The path within the vault to save the file
 * @returns The final path/reference to use in markdown
 */
export type OnImageSaveHandler = (file: File, path: string) => Promise<string>

export type EditableProps = {
  // editor: BaseEditor & ReactEditor & HistoryEditor & SinkEditor & WysimarkEditor
  editor: Editor
  value: string
  onChange: (markdown: string) => void
  throttleInMs?: number
  placeholder?: string
  className?: string
  style?: React.CSSProperties
  onImageSave?: OnImageSaveHandler
  getVaultImagePaths?: GetVaultImagePathsHandler
  getVaultFilePaths?: GetVaultFilePathsHandler
  readOnly?: boolean
} // & Omit<React.TextareaHTMLAttributes<HTMLDivElement>, "onChange">

export function Editable({
  editor,
  value,
  onChange,
  throttleInMs = 1000,
  placeholder,
  className,
  style,
  onImageSave,
  getVaultImagePaths,
  getVaultFilePaths,
  readOnly = false,
}: EditableProps) {
  const changeTrackerRef = useRef<MarkdownChangeTracker | undefined>(undefined)
  const pointerTargetRef = useRef<HTMLElement | null>(null)
  const linkDragRef = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => linkDragRef.current?.(), [editor])
  useEffect(() => () => clearTextDrag(editor), [editor])
  useEffect(() => {
    if (!readOnly) return
    // Flipping contentEditable off can drop native focus without firing blur,
    // leaving Slate's focus flag stuck true in reading/presentation mode.
    try {
      if (ReactEditor.isFocused(editor)) ReactEditor.blur(editor)
    } catch { /* Editable may not be mounted yet. */ }
    notifyEditorFocusChange(editor)
  }, [editor, readOnly])
  const clearPointerTarget = useCallback(() => { pointerTargetRef.current = null }, [])
  const scrollSelectionIntoView = useCallback((editor: Editor, range: globalThis.Range) => {
    const boundaryInput = takeBoundaryInputScroll(editor)
    // A mouse click already identifies visible content, including image voids
    // and a Mermaid block switching from its diagram to source code.
    // Keep that target stationary until typing or keyboard navigation takes over.
    const target = pointerTargetRef.current
    if (target?.isConnected && target.contains(range.startContainer) && target.contains(range.endContainer)) return
    if (!isPointerSelecting(editor) && !tableCellSelection(editor)?.axis) {
      if (!hasVisibleSelectionFocus(editor, range)) return
      if (boundaryInput) range.startContainer.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      else defaultScrollSelectionIntoView(editor, range)
    }
  }, [])

  const commentDecorationKey = useSyncExternalStore(
    useCallback(listener => subscribeEditorComments(editor, listener), [editor]),
    useCallback(() => {
      const state = getEditorCommentState(editor)
      return state.comments.length || state.draft ? state.decorationVersion : -1
    }, [editor]),
    useCallback(() => -1, []),
  )
  const decorateComments = useCallback(([node, path]: NodeEntry): BaseRange[] => {
    if (path.length !== 1) return EMPTY_DECORATIONS
    return getResolvedComments(editor).byBlock.get(node) ?? EMPTY_DECORATIONS
  }, [editor, commentDecorationKey])

  /**
   * This is a temporary ref that is only used once to store the initial value
   * derived from the initial Markdown value.
   */
  const initialValueRef = useRef<Descendant[] | undefined>(undefined)

  /**
   * Track the previous value of the editor. This is used to determine if the
   * change from the editor resulted in a change in the contents of the editor
   * as opposed to just a cursor movement for example.
   */
  const prevValueRef = useRef<Descendant[] | undefined>(undefined)

  /**
   * Track the last `value` prop passed from the parent so internal re-renders
   * (e.g. comment store updates) never mistake a stale prop for an external
   * document replacement.
   */
  const lastValuePropRef = useRef<string | undefined>(undefined)

  /**
   * Track the last value emitted via onChange. This is used to prevent
   * unnecessary reparsing when the parent component sets value to what
   * we just emitted.
   */
  const lastEmittedValueRef = useRef<string | undefined>(undefined)

  /**
   * Throttled version of `onChange` for the `Slate` component. This method gets
   * called on every change to the editor except for:
   *
   * - Changes that serialize to the normalized document loaded initially.
   *   Initialization and cursor movement must not rewrite the source file.
   * - When the incoming value (markdown) to the editor is changed and we force
   *   the editor to update its value after doing a `parse` on the markdown.
   *   We don't want the `onChange` callback to be called for this because if
   *   the change came from an edit to a textarea, for example, it would
   *   serialize the editor and the value of the textarea would be updated with
   *   a slightly different value. This would cause the selection to jump. This
   *   is especially bad if the cursor is at the end of a line and the user
   *   presses the spacebar. This is because Markdown does not support spaces
   *   at the end of a line and the space would be removed and the cursor would
   *   have nowhere to be.
   */
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const onThrottledSlateChange = useCallback(
    throttle(
      () => {
        const markdown = editor.getMarkdown()
        const changed = changeTrackerRef.current?.next(markdown)
        if (changed === undefined) return
        editor.wysimark.prevValue = {
          markdown: changed,
          children: editor.children,
        }
        lastEmittedValueRef.current = changed
        onChangeRef.current(changed)
      },
      throttleInMs,
      { leading: false, trailing: true, debounceIdle: true, maxWait: Math.max(throttleInMs * 4, 5000) },
    ),
    [editor, throttleInMs]
  )
  useEffect(()=>()=>onThrottledSlateChange.cancel(),[onThrottledSlateChange])

  /**
   * This handles the initial `onChange` event from the `Slate` component and
   * makes sure to ignore any change events that don't change the content of
   * the editor. For example, if the user just moves the cursor around, we
   * don't want to call the `onChange` callback.
   *
   * If it's neither, then it passes the call to the throttled `onChange` method.
   */
  const onSlateChange = useCallback(
    (nextValue: Descendant[]) => {
      if (prevValueRef.current === nextValue) {
        return
      }
      prevValueRef.current = nextValue
      syncQaBlockPresence(editor)
      onThrottledSlateChange()
    },
    [editor, onThrottledSlateChange]
  )

  /**
   * Handle the initial mounting of the component. This is where we set the
   * initial value of the editor. We also set the `prevValue` on the editor
   * which is used to determine if a change in the editor resulted in a change
   * in the contents of the editor vs just changing the cursor position for
   * example.
   *
   * We add a check for `initialValueRef.current` not being null because the
   * ref can be lost on a hot reload. This then reinitializes the editor with
   * the initial value.
   *
   * Normalize before recording the baseline so initialization cannot count
   * as a user edit, even when Slate emits multiple mount notifications.
   */
  if (editor.wysimark.prevValue == null || initialValueRef.current == null) {
    const children = parse(value)
    editor.children = children
    HistoryEditor.withoutSaving(editor, () => Editor.normalize(editor, { force: true }))
    prevValueRef.current = initialValueRef.current = editor.children
    changeTrackerRef.current = new MarkdownChangeTracker(value, editor.getMarkdown())
    editor.wysimark.prevValue = {
      markdown: value, // Store the original unescaped value
      children: editor.children,
    }
    lastValuePropRef.current = value
    lastEmittedValueRef.current = value
  } else if (lastValuePropRef.current !== value) {
    lastValuePropRef.current = value
    /**
     * Handle the case where the `value` prop genuinely changed from the parent
     * and differs from the last `markdown` value emitted by the editor.
     */
    const normalizedValue = value.replace(/\r\n/g, '\n')
    const diffFromPrevValue = normalizedValue !== editor.wysimark.prevValue.markdown.replace(/\r\n/g, '\n')
    const diffFromLastEmitted = normalizedValue !== (lastEmittedValueRef.current ?? '').replace(/\r\n/g, '\n')
    if (diffFromPrevValue && diffFromLastEmitted) {
      onThrottledSlateChange.cancel()
      const documentValue = parse(value)
      replaceDocument(editor, documentValue)
      prevValueRef.current = editor.children
      changeTrackerRef.current = new MarkdownChangeTracker(value, editor.getMarkdown())
      editor.wysimark.prevValue = {
        markdown: value,
        children: editor.children,
      }
      lastEmittedValueRef.current = value
    }
  }

  /**
   * When the user exits the editor, we want to call the `onChange` callback
   * immediately.
   */
  const onBlur = useCallback(() => {
    onThrottledSlateChange.flush()
  }, [onThrottledSlateChange])

  // Set the onImageSave handler on the editor
  editor.wysimark.onImageSave = onImageSave;
  editor.wysimark.getVaultImagePaths = getVaultImagePaths;
  editor.wysimark.getVaultFilePaths = getVaultFilePaths;
  editor.wysimark.flushMarkdownChange = () => {
    onThrottledSlateChange.cancel()
    prevValueRef.current = editor.children
    const markdown = editor.getMarkdown()
    changeTrackerRef.current?.next(markdown)
    editor.wysimark.prevValue = {
      markdown,
      children: editor.children,
    }
    lastEmittedValueRef.current = markdown
  };

  return (
    <Slate
      editor={editor}
      initialValue={initialValueRef.current ?? editor.children}
      onChange={onSlateChange}
    >
      <SinkEditable
        decorate={commentDecorationKey >= 0 ? decorateComments : undefined}
        scrollSelectionIntoView={scrollSelectionIntoView}
        onMouseDownCapture={event => {
          clearTextDrag(editor)
          linkDragRef.current?.()
          linkDragRef.current = trackLinkIconSelection(editor, event)
          const target = isDomElement(event.target) ? event.target : null
          const anchor = target?.closest<HTMLElement>('td') ?? target?.closest<HTMLElement>('[data-slate-void="true"]') ??
            target?.closest('[data-wysimark-mermaid-scroller]')?.closest<HTMLElement>('[data-wysimark-code-block]')
          pointerTargetRef.current = anchor && event.currentTarget.contains(anchor) ? anchor : null
        }}
        onDragStart={event => !readOnly && startTextDrag(editor, event)}
        onDragOver={event => { if (!readOnly) textDragOver(editor, event) }}
        onDrop={event => dropTextDrag(editor, event)}
        onKeyDownCapture={event => {
          clearPointerTarget()
          if (!event.ctrlKey && !event.metaKey && !event.altKey &&
            (event.key.length === 1 || event.nativeEvent.keyCode === 229)) {
            prepareLinkBoundaryInput(editor, event.currentTarget.ownerDocument)
          }
        }}
        onBeforeInputCapture={clearPointerTarget}
        onCompositionStartCapture={clearPointerTarget}
        readOnly={readOnly}
        renderLeaf={renderLeaf}
        renderText={renderLinkInputText}
        onBlur={onBlur}
        placeholder={placeholder}
        className={className}
        style={style}
      />
      <SlashPopover readOnly={readOnly} />
      <CommentMarkBadge readOnly={readOnly} />
    </Slate>
  )
}
