import * as React from 'react'
import { createPortal } from 'react-dom'
import { Editor, Point, Path, Range } from 'slate'
import { ReactEditor, useSlateSelection, useSlateStatic } from 'slate-react'
import { isDomElement } from '../dom-guards'
import { isPointerSelecting } from '../blocks/pointer-selection'
import { useEditorFocused } from '../wysimark/entry/use-editor-focused'
import { getTableAxisSelection, subscribeTableAxisSelection, tableCellSelection } from '../wysimark/table-plugin/cell-selection'
import { ui } from '../wysimark/utils/translations'
import { DRAFT_COMMENT_ID } from './anchor'
import { getEditorCommentState, getResolvedComments, subscribeEditorComments } from './store'

const BADGE_SIZE = 22
const HOVER_HIDE_DELAY_MS = 320
const BADGE_LEAVE_DELAY_MS = 160

type BadgePosition = { left: number; top: number }

function findCommentIdAtPoint(editor: Editor, point: Point): string | null {
  const rootNode = editor.children[point.path[0]]
  if (!rootNode) return null
  const resolved = getResolvedComments(editor)
  const ranges = resolved.byBlock.get(rootNode)
  if (ranges) {
    for (const range of ranges) {
      if (!range.bloCommentId || range.bloCommentId === DRAFT_COMMENT_ID) continue
      const [start, end] = Range.edges(range)
      if (Point.compare(point, start) >= 0 && Point.compare(point, end) <= 0) {
        return range.bloCommentId
      }
    }
  }
  for (const [mathNode, info] of resolved.byMath) {
    if (info.commentId === DRAFT_COMMENT_ID) continue
    try {
      const mathPath = ReactEditor.findPath(editor, mathNode)
      if (Path.isAncestor(mathPath, point.path)) return info.commentId
    } catch {
      // Ignore detached math nodes during transient edits.
    }
  }
  return null
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value)
  return value.replace(/["\\]/g, '\\$&')
}

function computeBadgePosition(host: HTMLElement, commentId: string): BadgePosition | null {
  const win = host.ownerDocument.defaultView
  if (!win || !host.isConnected || host.closest('.blo-presentation')) return null

  const marks = host.querySelectorAll<HTMLElement>(`[data-blo-comment-id="${escapeAttrValue(commentId)}"]`)
  if (!marks.length) return null

  let endRect: DOMRect | null = null
  for (let i = marks.length - 1; i >= 0; i--) {
    const rects = marks[i].getClientRects()
    for (let j = rects.length - 1; j >= 0; j--) {
      if (rects[j].width > 0 || rects[j].height > 0) {
        endRect = rects[j]
        break
      }
    }
    if (endRect) break
    const fallback = marks[i].getBoundingClientRect()
    if (fallback.width > 0 || fallback.height > 0) {
      endRect = fallback
      break
    }
  }
  if (!endRect) return null

  const scroller = host.closest<HTMLElement>('.wysimark-editor-container')
  const clip = scroller
    ? scroller.getBoundingClientRect()
    : { left: 0, right: win.innerWidth, top: 0, bottom: win.innerHeight }

  if (endRect.bottom < clip.top || endRect.top > clip.bottom) return null

  const container = host.closest<HTMLElement>('.wysimark-container')
  const toolbar = container?.querySelector<HTMLElement>('[data-wysimark-toolbar]')
  const toolbarBottom = toolbar ? toolbar.getBoundingClientRect().bottom : clip.top
  const safeTop = Math.max(clip.top + 4, toolbarBottom + 4)

  const rawLeft = endRect.right - 2
  const aboveTop = endRect.top - BADGE_SIZE - 2
  const belowTop = endRect.bottom + 2
  const rawTop = aboveTop >= safeTop ? aboveTop : belowTop
  const left = Math.max(clip.left + 4, Math.min(rawLeft, clip.right - BADGE_SIZE - 4))
  const top = Math.max(safeTop, Math.min(rawTop, clip.bottom - BADGE_SIZE - 4))
  return { left, top }
}

/**
 * Floating top-right comment badge anchored to the end of an underlined passage.
 * Appears on mouse hover (with a generous grace timer so moving to the icon never
 * fights the user) and when a collapsed edit caret rests inside/at the end of the
 * underlined span, while keeping direct text clicks completely free of side effects.
 */
export function CommentMarkBadge({ readOnly }: { readOnly: boolean }) {
  const editor = useSlateStatic()
  const enabled = React.useSyncExternalStore(
    React.useCallback(listener => subscribeEditorComments(editor, listener), [editor]),
    React.useCallback(() => !editor.wysimark.linkPreview && getEditorCommentState(editor).comments.length > 0, [editor]),
    React.useCallback(() => false, []),
  )
  if (!enabled) return null
  return <CommentMarkBadgeInner readOnly={readOnly} />
}

function CommentMarkBadgeInner({ readOnly }: { readOnly: boolean }) {
  const editor = useSlateStatic()
  const selection = useSlateSelection()
  const focused = useEditorFocused(editor)

  const commentVersion = React.useSyncExternalStore(
    React.useCallback(listener => subscribeEditorComments(editor, listener), [editor]),
    React.useCallback(() => getEditorCommentState(editor).decorationVersion, [editor]),
    React.useCallback(() => 0, []),
  )
  const tableAxis = React.useSyncExternalStore(
    React.useCallback(listener => subscribeTableAxisSelection(editor, listener), [editor]),
    React.useCallback(() => getTableAxisSelection(editor), [editor]),
    React.useCallback(() => undefined, []),
  )
  const enabled = true

  const [hoverId, setHoverId] = React.useState<string | null>(null)
  const [position, setPosition] = React.useState<BadgePosition | null>(null)
  const badgeRef = React.useRef<HTMLButtonElement | null>(null)
  const hideTimerRef = React.useRef<number | null>(null)
  const prevChildrenRef = React.useRef(editor.children)
  const suppressedByEditRef = React.useRef(false)

  // Suppress caret-triggered badge while the user is actively typing text;
  // restore as soon as selection moves without mutating document content.
  if (editor.children !== prevChildrenRef.current) {
    prevChildrenRef.current = editor.children
    suppressedByEditRef.current = true
  } else {
    suppressedByEditRef.current = false
  }

  const selectionExpanded = !!selection && !Range.isCollapsed(selection)
  const suppressForTextSelection = selectionExpanded && !tableAxis && !tableCellSelection(editor)
  const caretId = React.useMemo(() => {
    if (!enabled || readOnly || !focused || !selection || !Range.isCollapsed(selection) || suppressedByEditRef.current) return null
    return findCommentIdAtPoint(editor, selection.anchor)
  }, [enabled, readOnly, focused, editor, selection, commentVersion])

  const shownId = enabled && !suppressForTextSelection ? (hoverId ?? caretId) : null
  const shownKind = shownId
    ? (getEditorCommentState(editor).comments.find(c => c.id === shownId)?.kind ?? 'question')
    : 'question'

  const clearHideTimer = React.useCallback((win?: Window | null) => {
    if (hideTimerRef.current !== null) {
      ;(win ?? window).clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  React.useEffect(() => {
    if (!enabled) {
      setHoverId(null)
      setPosition(null)
      return
    }
    let host: HTMLElement | null = null
    try {
      host = ReactEditor.toDOMNode(editor, editor)
    } catch {
      return
    }
    const win = host.ownerDocument.defaultView ?? window

    const scheduleHide = (delay: number) => {
      clearHideTimer(win)
      hideTimerRef.current = win.setTimeout(() => {
        hideTimerRef.current = null
        setHoverId(null)
      }, delay)
    }

    const onMouseOver = (event: MouseEvent) => {
      if (event.buttons !== 0 || isPointerSelecting(editor)) return
      const target = isDomElement(event.target) ? event.target : null
      const mark = target?.closest<HTMLElement>('[data-blo-comment-id]')
      const id = mark && host!.contains(mark) ? mark.dataset.bloCommentId : undefined
      if (!id || id === DRAFT_COMMENT_ID) return
      clearHideTimer(win)
      setHoverId(prev => (prev === id ? prev : id))
    }

    const onMouseOut = (event: MouseEvent) => {
      const target = isDomElement(event.target) ? event.target : null
      const fromMark = target?.closest<HTMLElement>('[data-blo-comment-id]')
      if (!fromMark || !host!.contains(fromMark)) return
      const related = isDomElement(event.relatedTarget) ? event.relatedTarget : null
      if (related && badgeRef.current?.contains(related)) return
      const toMark = related?.closest<HTMLElement>('[data-blo-comment-id]')
      if (toMark && host!.contains(toMark) && toMark.dataset.bloCommentId === fromMark.dataset.bloCommentId) return
      scheduleHide(HOVER_HIDE_DELAY_MS)
    }

    const onMouseDown = (event: MouseEvent) => {
      const target = isDomElement(event.target) ? event.target : null
      if (target && badgeRef.current?.contains(target)) return
      if (
        event.button === 0 &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        !host!.closest('.blo-presentation') &&
        !target?.closest('a[href]')
      ) {
        const mark = target?.closest<HTMLElement>('[data-blo-comment-id]')
        const id = mark && host!.contains(mark) ? mark.dataset.bloCommentId : undefined
        if (id && id !== DRAFT_COMMENT_ID) {
          event.preventDefault()
          event.stopPropagation()
          clearHideTimer(win)
          setHoverId(null)
          editor.wysimark.onCommentMarkClick?.(id)
          return
        }
      }
      clearHideTimer(win)
      setHoverId(null)
    }

    host.addEventListener('mouseover', onMouseOver)
    host.addEventListener('mouseout', onMouseOut)
    host.addEventListener('mousedown', onMouseDown, true)
    return () => {
      clearHideTimer(win)
      host?.removeEventListener('mouseover', onMouseOver)
      host?.removeEventListener('mouseout', onMouseOut)
      host?.removeEventListener('mousedown', onMouseDown, true)
    }
  }, [editor, enabled, clearHideTimer])

  React.useLayoutEffect(() => {
    if (!shownId) {
      setPosition(null)
      return
    }
    let host: HTMLElement | null = null
    try {
      host = ReactEditor.toDOMNode(editor, editor)
    } catch {
      setPosition(null)
      return
    }
    const win = host.ownerDocument.defaultView ?? window
    const scroller = host.closest<HTMLElement>('.wysimark-editor-container')

    let frame: number | null = null
    const update = () => {
      frame = null
      if (!host || !host.isConnected) { setPosition(null); return }
      setPosition(computeBadgePosition(host, shownId))
    }
    const scheduleUpdate = () => {
      if (frame !== null) return
      frame = win.requestAnimationFrame(update)
    }

    update()
    scroller?.addEventListener('scroll', scheduleUpdate, { passive: true })
    win.addEventListener('resize', scheduleUpdate, { passive: true })
    return () => {
      if (frame !== null) win.cancelAnimationFrame(frame)
      scroller?.removeEventListener('scroll', scheduleUpdate)
      win.removeEventListener('resize', scheduleUpdate)
    }
  }, [editor, shownId, commentVersion])

  if (!shownId || !position) return null

  let portalTarget: HTMLElement | null = null
  try {
    portalTarget = ReactEditor.toDOMNode(editor, editor).ownerDocument.body
  } catch {
    return null
  }
  if (!portalTarget) return null

  return createPortal(
    <div className="wysimark-overlay blo-comment-float-layer">
      <button
        ref={badgeRef}
        type="button"
        className="blo-comment-float-badge"
        data-blo-comment-kind={shownKind}
        style={{ left: `${position.left}px`, top: `${position.top}px` }}
        aria-label={ui('查看评论')}
        data-tooltip-position="top"
        onMouseEnter={() => {
          const win = badgeRef.current?.ownerDocument.defaultView
          clearHideTimer(win)
        }}
        onMouseLeave={event => {
          const win = badgeRef.current?.ownerDocument.defaultView ?? window
          const related = isDomElement(event.relatedTarget) ? event.relatedTarget : null
          const mark = related?.closest<HTMLElement>('[data-blo-comment-id]')
          if (mark?.dataset.bloCommentId === shownId) return
          clearHideTimer(win)
          hideTimerRef.current = win.setTimeout(() => {
            hideTimerRef.current = null
            setHoverId(null)
          }, BADGE_LEAVE_DELAY_MS)
        }}
        onMouseDown={event => {
          event.preventDefault()
          event.stopPropagation()
        }}
        onClick={event => {
          event.preventDefault()
          event.stopPropagation()
          editor.wysimark.onCommentMarkClick?.(shownId)
        }}
      >
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      </button>
    </div>,
    portalTarget,
  )
}
