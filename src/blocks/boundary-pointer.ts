import type { MouseEvent } from 'react'
import { Editor, Element } from 'slate'
import { ReactEditor } from 'slate-react'
import { rootCache } from './model'
import { selectStructuredBoundary } from './boundary'
import { clearBlockSelection } from './selection'
import { structuredBlockBounds, structuredBlockContent, structuredBlockSelector } from './structured-block'
import { startPointerSelection, tableGapFromPointer } from './pointer-selection'

/** Chromium can map a press on the marker or its gap to the end of the line. */
function listMarkerStart(editor: Editor, target: HTMLElement, x: number, y: number) {
  const item = target.closest('li[data-slate-node="element"]')
  const marker = item?.querySelector(':scope > :is([data-list-marker],.wysimark-list-number)')
  const content = item?.querySelector(':scope > .wysimark-list-content')
  if (!item || !marker || !content) return
  const bounds = marker.getBoundingClientRect()
  if (x < bounds.left || x >= content.getBoundingClientRect().left ||
    y < bounds.top || y >= bounds.bottom) return
  const node = ReactEditor.toSlateNode(editor, item)
  if (!Element.isElement(node) ||
    (node.type !== 'unordered-list-item' && node.type !== 'ordered-list-item' && node.type !== 'task-list-item')) return
  return Editor.start(editor, ReactEditor.findPath(editor, node))
}

/** Resolve list and structured-block gaps before the browser places its caret. */
export function selectBoundaryFromPointer(editor: Editor, event: MouseEvent<HTMLElement>): boolean {
  if (editor.wysimark.readOnly || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false
  const target = event.target as HTMLElement
  const interactiveMarker = target.closest('button.wysimark-list-number:not(:disabled), li[data-task-checked] > [data-list-marker] svg')
  // Only intercept the press on an interactive marker; a click still opens its menu or toggles its task.
  if (interactiveMarker ? event.type !== 'mousedown' :
    target.closest('button,input,textarea,select,[role="menu"],[data-wysimark-toolbar],[data-wysimark-image-resize],.wysimark-overlay')) return false
  const listStart = event.detail <= 1 && listMarkerStart(editor, target, event.clientX, event.clientY)
  if (listStart) {
    event.preventDefault()
    event.stopPropagation()
    if (event.type === 'mousedown') {
      const selection = interactiveMarker ? editor.selection ?? undefined : undefined
      if (!interactiveMarker) clearBlockSelection(editor)
      startPointerSelection(editor, listStart, event, !interactiveMarker, selection)
    }
    return true
  }
  const tableGap = tableGapFromPointer(editor, event.currentTarget, event.clientX, event.clientY)
  if (tableGap) {
    event.preventDefault()
    event.stopPropagation()
    if (event.type === 'mousedown') {
      clearBlockSelection(editor)
      startPointerSelection(editor, tableGap.outside ?? tableGap.edge, event, !!tableGap.outside)
    }
    return true
  }
  const direct = target.closest<HTMLElement>('[data-wysimark-block]')
  const candidates: HTMLElement[] = []
  if (direct) candidates.push(direct)
  else {
    const document = event.currentTarget.ownerDocument
    const probe = document.elementFromPoint(Math.max(0, event.clientX - 64), event.clientY)
    const block = probe?.closest<HTMLElement>('[data-wysimark-block]')
    if (block) candidates.push(block)
    const local = target.closest('.ks-editor-chunk-leaf')
    const chunks = local ? [local] : Array.from(event.currentTarget.querySelectorAll('.ks-editor-chunk-leaf'))
    for (const chunk of chunks) {
      const bounds = chunk.getBoundingClientRect()
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) continue
      candidates.push(...chunk.querySelectorAll<HTMLElement>(structuredBlockSelector))
    }
  }
  for (const block of candidates) {
    if (!event.currentTarget.contains(block)) continue
    const content = structuredBlockContent(block)
    if (!content) continue
    const bounds = structuredBlockBounds(content)
    if (event.clientX < bounds.right - 1 || event.clientY < bounds.top || event.clientY > bounds.bottom) continue
    const node = ReactEditor.toSlateNode(editor, content.closest('[data-slate-node="element"]') || content)
    const index = rootCache(editor).indices.get(node)
    if (index === undefined) continue
    event.preventDefault(); event.stopPropagation()
    clearBlockSelection(editor)
    if (selectStructuredBoundary(editor, index)) {
      if (event.type === 'mousedown' && editor.selection) startPointerSelection(editor, editor.selection.anchor, event)
      else ReactEditor.focus(editor)
    }
    return true
  }
  return false
}
