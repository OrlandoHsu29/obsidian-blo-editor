import type { MouseEvent } from 'react'
import { Editor, Element, Point, Range, Transforms } from 'slate'
import { ReactEditor } from 'slate-react'
import { mediaContentSelector } from './structured-block'
import { rangeToMediaBlock } from './boundary'
import { isDomElement } from '../dom-guards'

type Session = { cleanup?: () => void; suppressClickUntil: number }
const sessions = new WeakMap<Editor, Session>()

export function isPointerSelecting(editor: Editor): boolean {
  return !!sessions.get(editor)?.cleanup
}

export function resetPointerSelection(editor: Editor) {
  sessions.get(editor)?.cleanup?.()
  sessions.delete(editor)
}

export function consumePointerSelectionClick(editor: Editor): boolean {
  const session = sessions.get(editor)
  if (!session || Date.now() > session.suppressClickUntil) return false
  session.suppressClickUntil = 0
  return true
}

export function preservePointerSelectionClick(editor: Editor) {
  const session = sessions.get(editor) ?? { suppressClickUntil: 0 }
  session.suppressClickUntil = Date.now() + 500
  sessions.set(editor, session)
}

/** Keep the browser and Slate pointed at the same real document range. */
export function setPointerSelection(editor: Editor, range: Range, doc: Document) {
  if (!editor.selection || !Range.equals(editor.selection, range)) {
    Transforms.select(editor, range)
  }
  range = editor.selection ?? range
  const [a, offset] = ReactEditor.toDOMPoint(editor, range.anchor)
  const [f, end] = ReactEditor.toDOMPoint(editor, range.focus)
  const native=doc.getSelection()
  if(native&&(native.anchorNode!==a||native.anchorOffset!==offset||native.focusNode!==f||native.focusOffset!==end))native.setBaseAndExtent(a, offset, f, end)
}

/** Hit-test only the pointed media; never scan the document during a drag. */
export function mediaRangeFromPointer(editor: Editor, host: HTMLElement, x: number, y: number, anchor: Point, hit?: globalThis.Element | null): Range | undefined {
  const pointed = hit === undefined ? host.ownerDocument.elementFromPoint(x, y) : hit
  const media = pointed?.closest<HTMLElement>(mediaContentSelector)
  if(!media||!host.contains(media))return
  try {
    const node=ReactEditor.toSlateNode(editor,media.closest('[data-slate-node="element"]')??media),path=ReactEditor.findPath(editor,node)
    return rangeToMediaBlock(editor,path[0],anchor)
  } catch { return }
}

export function tableCellFromPointer(target: EventTarget | null, x: number, y: number): HTMLElement | undefined {
  const cell = isDomElement(target) ? target.closest<HTMLElement>('td,th') : null
  if (!cell) return
  const bounds = cell.getBoundingClientRect()
  if (x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom) return cell
}

/** Project an outgoing cell drag onto the visible edge of its starting table. */
export function tableCellFromDragPoint(table: HTMLTableElement, frame: HTMLElement,
  event: Pick<globalThis.MouseEvent, 'target' | 'clientX' | 'clientY'>): HTMLElement | undefined {
  const { clientX: x, clientY: y } = event
  const cell = tableCellFromPointer(event.target, x, y)
  if (cell?.closest('table') === table) return cell

  const bounds = table.getBoundingClientRect(), clip = frame.getBoundingClientRect()
  const left = Math.max(bounds.left, clip.left), right = Math.min(bounds.right, clip.right)
  if (right <= left || bounds.bottom <= bounds.top) return
  const project = (value: number, min: number, max: number) => {
    const inset = Math.min(1, (max - min) / 2)
    return Math.max(min + inset, Math.min(value, max - inset))
  }
  const cx = project(x, left, right), cy = project(y, bounds.top, bounds.bottom)
  const edge = tableCellFromPointer(table.ownerDocument.elementFromPoint(cx, cy), cx, cy)
  if (edge?.closest('table') === table) return edge
}

/** The browser can return a cell caret even when the pointer is outside the grid. */
export function tableGapFromPointer(editor: Editor, host: HTMLElement, x: number, y: number, pointed?: globalThis.Element | null): { outside?: Point; edge: Point } | undefined {
  const doc=host.ownerDocument
  const hit = pointed === undefined ? doc.elementFromPoint(x, y) : pointed
  if (hit?.closest('[data-table-axis],button') || tableCellFromPointer(hit, x, y)) return
  let frame = hit?.closest<HTMLElement>('.blo-table-frame')
  if(!frame){
    // A pointer inside a non-table block cannot lie in a table's gap; avoid
    // calling caretRangeFromPoint on every mousemove over ordinary text.
    const block = hit?.closest<HTMLElement>('[data-wysimark-block]')
    if (block && block.dataset.blockType !== 'table') return
    const caret=doc.caretRangeFromPoint(x,y),node=caret?.startContainer
    frame=(node?.nodeType===1?node as HTMLElement:node?.parentElement)?.closest<HTMLElement>('.blo-table-frame')
  }
  const table=frame?.querySelector('table')
  if(!frame||!table||!host.contains(frame))return
  const bounds=frame.getBoundingClientRect(),content=table.getBoundingClientRect()
  if (x < bounds.left || x > bounds.right || y >= content.top && y <= content.bottom && !frame.contains(hit)) return
  const scroll = frame.querySelector<HTMLElement>('.blo-table-scroll')
  if (scroll && frame.dataset.overflow === 'true' && scroll.offsetHeight > scroll.clientHeight) {
    const box = scroll.getBoundingClientRect()
    const trackTop = box.top + box.height * scroll.clientHeight / scroll.offsetHeight
    if (y >= trackTop && y <= box.bottom) return
  }
  try {
    const path=ReactEditor.findPath(editor,ReactEditor.toSlateNode(editor,table))
    const above = y < content.top
    const adjacent = above ? Editor.before : Editor.after
    let outside = adjacent(editor, path)
    while (outside) {
      const neighbor = Editor.above(editor, { at: outside, match: node => 'type' in node && node.type === 'table' })
      if (!neighbor) break
      outside = adjacent(editor, neighbor[1])
    }
    return { outside, edge: above ? Editor.start(editor, path) : Editor.end(editor, path) }
  } catch { return }
}

export function tableEdgeRangeFromPointer(editor: Editor, host: HTMLElement, x: number, y: number, anchor: Point, hit?: globalThis.Element | null): Range | undefined {
  const gap = tableGapFromPointer(editor, host, x, y, hit)
  if (gap) return { anchor, focus: gap.outside ?? gap.edge }
}

export function caretRangeFromPointer(host: HTMLElement, x: number, y: number, pointed?: globalThis.Element | null): globalThis.Range | null {
  const doc = host.ownerDocument
  const hitElement = pointed === undefined ? doc.elementFromPoint(x, y) : pointed
  const code = hitElement?.closest<HTMLElement>('[data-inline-code]')
  if (code && host.contains(code)) {
    // A code chip adds padding, borders and zero-width non-editable guards.
    // Hit-test directly inside its text rects so clicks on the chip or its
    // padding land on the exact character inside the code, never outside.
    const textRects: DOMRect[] = []
    if (typeof code.querySelectorAll === 'function') {
      for (const string of code.querySelectorAll('[data-slate-string]')) {
        const node = string.firstChild
        if (!node || node.nodeType !== 3) continue
        const range = doc.createRange()
        range.selectNodeContents(node)
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width > 0 && rect.height > 0) textRects.push(rect)
        }
      }
    }
    if (textRects.length) {
      const targetRect = textRects.find(rect => y >= rect.top && y <= rect.bottom && x >= rect.left && x <= rect.right)
        ?? textRects.reduce((best, rect) => {
          const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
          const bestDy = y < best.top ? best.top - y : y > best.bottom ? y - best.bottom : 0
          if (dy !== bestDy) return dy < bestDy ? rect : best
          const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0
          const bestDx = x < best.left ? best.left - x : x > best.right ? x - best.right : 0
          return dx < bestDx ? rect : best
        })
      const clampedX = Math.min(Math.max(x, targetRect.left + 0.25), Math.max(targetRect.left + 0.25, targetRect.right - 0.25))
      const clampedY = (targetRect.top + targetRect.bottom) / 2
      return doc.caretRangeFromPoint(clampedX, clampedY)
    }
    const line = Array.from(code.getClientRects()).find(rect =>
      x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom)
    if (line) return doc.caretRangeFromPoint(x, (line.top + line.bottom) / 2)
  }
  return doc.caretRangeFromPoint(x, y)
}

/** Once a drag crosses non-editable media, resolve its endpoint from the
 * pointer, rather than reading back the DOM selection we just corrected. */
export function pointerRangeFromPoint(editor: Editor, host: HTMLElement, x: number, y: number, anchor: Point, pointed?: globalThis.Element | null): Range | undefined {
  const hitElement = pointed === undefined ? host.ownerDocument.elementFromPoint(x, y) : pointed
  const media = mediaRangeFromPointer(editor, host, x, y, anchor, hitElement)
  if (media) return media
  const tableEdge=tableEdgeRangeFromPointer(editor,host,x,y,anchor,hitElement)
  if(tableEdge)return tableEdge
  const hit = caretRangeFromPointer(host, x, y, hitElement)
  if (!hit || !host.contains(hit.startContainer)) return
  const focus = ReactEditor.toSlatePoint(editor, [hit.startContainer, hit.startOffset], { exactMatch: false, suppressThrow: true })
  if (!focus) return
  // Chromium can map a frame's border to the void's hidden text leaf.
  // That leaf still represents the complete media, not an empty text range.
  return rangeToMediaBlock(editor, focus.path[0], anchor) ?? { anchor, focus }
}

function clampToStartingCell(editor: Editor, point: Point, doc: Document, x: number, y: number) {
  if (!tableCellFromPointer(doc.elementFromPoint(x, y), x, y)) return
  const cell = Editor.above(editor, { at: point, match: node => Element.isElement(node) && node.type === 'table-cell' })
  if (!cell) return
  const start = Editor.start(editor, cell[1]), end = Editor.end(editor, cell[1])
  return (point: Point) => Point.isBefore(point, start) ? start : Point.isAfter(point, end) ? end : point
}

/** Preserve the real Slate anchor when a boundary click replaces native mousedown. */
export function startPointerSelection(editor: Editor, point: Point,
  event: Pick<MouseEvent<HTMLElement>, 'clientX' | 'clientY' | 'currentTarget' | 'preventDefault'>, placeCaret = true, initial?: Range,
  clampPoint?: (point: Point) => Point): () => void {
  resetPointerSelection(editor)
  const anchor = Editor.pointRef(editor, point)
  const host = event.currentTarget, doc = host.ownerDocument, win = doc.defaultView!
  const startX = event.clientX, startY = event.clientY
  const clamp = clampPoint ?? clampToStartingCell(editor, point, doc, startX, startY) ?? ((value: Point) => value)
  const session: Session = { suppressClickUntil: 0 }
  sessions.set(editor, session)
  event.preventDefault()
  ReactEditor.focus(editor)
  // A clicked void keeps its own selection until the drag actually extends it.
  if (initial) Transforms.select(editor, initial)
  else if (placeCaret) Transforms.select(editor, point)
  else Transforms.deselect(editor)
  let active = true, moved = false, frame = 0, pending = false
  let pendingX = startX, pendingY = startY
  const passthroughOverlays: HTMLElement[] = []
  const disableOverlays = () => {
    if (passthroughOverlays.length || typeof doc.querySelectorAll !== 'function') return
    for (const overlay of doc.querySelectorAll<HTMLElement>('.wysimark-overlay, .wysimark-image-toolbar')) {
      overlay.classList.add('blo-pointer-passthrough')
      passthroughOverlays.push(overlay)
    }
  }
  const restoreOverlays = () => {
    for (const overlay of passthroughOverlays.splice(0)) {
      overlay.classList.remove('blo-pointer-passthrough')
    }
  }
  const applyMove = (x: number, y: number) => {
    if (!active || !anchor.current) return
    const range = pointerRangeFromPoint(editor, host, x, y, anchor.current)
    if (!range) return
    setPointerSelection(editor, { anchor: clamp(range.anchor), focus: clamp(range.focus) }, doc)
  }
  const cleanup = () => {
    if (!active) return
    active = false
    if (frame) { win.cancelAnimationFrame?.(frame); frame = 0 }
    pending = false
    anchor.unref()
    doc.removeEventListener('mousemove', move, true)
    doc.removeEventListener('mouseup', up, true)
    doc.removeEventListener('dragstart', preventDrag, true)
    win.removeEventListener('blur', cleanup)
    restoreOverlays()
    session.cleanup = undefined
  }
  const up = (event: globalThis.MouseEvent) => {
    if (event.button) return
    if (frame) { win.cancelAnimationFrame?.(frame); frame = 0 }
    pending = false
    if (anchor.current && moved) {
      const range = pointerRangeFromPoint(editor, host, event.clientX, event.clientY, anchor.current)
      if (range) {
        moved = true
        event.preventDefault()
        setPointerSelection(editor, { anchor: clamp(range.anchor), focus: clamp(range.focus) }, doc)
      }
    }
    // A drag can still produce a click. Void blocks and gutter clicks would
    // otherwise collapse the selection that was just extended.
    if (moved) preservePointerSelectionClick(editor)
    cleanup()
  }
  const preventDrag = (event: DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  const move = (event: globalThis.MouseEvent) => {
    if (!(event.buttons & 1) || !anchor.current) { cleanup(); return }
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < 3) return
    // Floating controls must not intercept the text under a selection drag.
    // Toggle directly on the few active overlays rather than documentElement so
    // starting a drag from inline code never forces a full-window style recalc.
    if (!moved) disableOverlays()
    moved = true
    event.preventDefault()
    pendingX = event.clientX; pendingY = event.clientY
    if (typeof win.requestAnimationFrame !== 'function') {
      applyMove(pendingX, pendingY)
      return
    }
    if (!frame) {
      // Leading-edge update avoids input lag; extra events in the same frame
      // coalesce into one trailing paint update.
      applyMove(pendingX, pendingY)
      pending = false
      frame = win.requestAnimationFrame(() => {
        frame = 0
        if (pending) { pending = false; applyMove(pendingX, pendingY) }
      })
    } else {
      pending = true
    }
  }
  session.cleanup = cleanup
  doc.addEventListener('mousemove', move, true)
  doc.addEventListener('mouseup', up, true)
  doc.addEventListener('dragstart', preventDrag, true)
  win.addEventListener('blur', cleanup)
  return cleanup
}
