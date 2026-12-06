import type { MouseEvent } from 'react'
import { Editor, Element as SlateElement, Node, Path, Point, Range, Text } from 'slate'
import { ReactEditor } from 'slate-react'
import { caretRangeFromPointer, isPointerSelecting, mediaRangeFromPointer, pointerRangeFromPoint, preservePointerSelectionClick, tableEdgeRangeFromPointer, setPointerSelection, startPointerSelection } from '../../blocks/pointer-selection'
import { mediaContentSelector } from '../../blocks/structured-block'
import { prepareLinkBoundaryInput } from './link-input'
import { isIconOnlyLink, pointAfterLink, pointBeforeLink, selectLink } from './link-keyboard'

/** Shared geometry for starting a gesture and extending one across the icon. */
export function linkIconHit(editor: Editor, link: HTMLAnchorElement, x: number, y: number) {
  const doc = link.ownerDocument, win = doc.defaultView!
  const box = link.querySelector('.wysimark-link-icon')?.getBoundingClientRect(), line = link.getClientRects()[0]
  if (!box || !line) return
  const style = win.getComputedStyle(link), font = parseFloat(style.fontSize) || box.height
  const leading = Math.max(0, (parseFloat(style.lineHeight) || line.height) - line.height) / 2
  const padding = leading + font * .4
  if (y < Math.min(line.top, box.top) - padding || y > Math.max(line.bottom, box.bottom) + padding) return
  const pointedLine = doc.caretRangeFromPoint(x, y)?.getBoundingClientRect()
  if (pointedLine?.height && pointedLine.bottom <= line.top && y <= pointedLine.bottom) return
  if (pointedLine?.height && pointedLine.top >= line.bottom && y >= pointedLine.top) return
  const anchor = ReactEditor.toSlateNode(editor, link)
  const iconOnly = isIconOnlyLink(anchor)
  const label = iconOnly ? undefined : link.querySelector('.wysimark-link-label')?.getClientRects()[0]
  if (x > box.right && x <= (label?.left ?? line.right)) {
    const path = ReactEditor.findPath(editor, anchor)
    const gap = iconOnly ? pointAfterLink(editor, path) : Editor.start(editor, path)
    return { path, gap, before: false, overLabel: false }
  }
  if (x > Math.max(box.right, label?.right ?? box.right)) return
  const path = ReactEditor.findPath(editor, anchor)
  const before = pointBeforeLink(editor, path)
  // A preceding whitespace run is visually part of the gap, but Chromium can
  // map a press there to the label rather than the real leading text boundary.
  const leaf = Node.leaf(editor, before.path)
  const whitespace = leaf.text.slice(0, before.offset).match(/[\t \u00a0]+$/u)?.[0].length ?? 0
  const [node, offset] = ReactEditor.toDOMPoint(editor, { ...before, offset: before.offset - whitespace })
  const caret = doc.createRange(); caret.setStart(node, offset); caret.collapse(true)
  const edge = caret.getBoundingClientRect()
  const left = edge.height && edge.top < box.bottom && edge.bottom > box.top ? Math.min(line.left, edge.left) : line.left
  if (x < left - 1) return
  return { path, gap: undefined, before: x <= box.left + box.width * 2 / 3,
    overLabel: x > Math.max(box.right, label?.left ?? box.right) }
}

/** The icon occupies the interval between the preceding text and label start. */
export function linkIconSelectionRange(editor: Editor, path: number[], anchor: Point, beforeIcon?: boolean): Range {
  const start = Editor.start(editor, path)
  const before = beforeIcon ?? Point.compare(anchor, start) >= 0
  return { anchor, focus: before ? pointBeforeLink(editor, path) : start }
}

/** Correct inline boundaries and recover drags where Chromium stops extending its range. */
export function trackLinkIconSelection(editor: Editor, event: MouseEvent<HTMLElement>): (() => void) | undefined {
  // A table or boundary handler may already own this gesture. Starting another
  // tracker would restore its text anchor over that handler's cell range.
  if (event.defaultPrevented || isPointerSelecting(editor) || editor.wysimark.readOnly || event.button !== 0 || event.detail > 1 ||
    event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
  const host = event.currentTarget, doc = host.ownerDocument, win = doc.defaultView!
  const target = event.target as HTMLElement | null
  if (target?.closest?.(`${mediaContentSelector},input,textarea,select,.blo-math.is-editing`)) return
  const x = event.clientX, y = event.clientY
  const initialSelection = doc.getSelection()
  // A press within the painted range can start a native text move.
  if (initialSelection?.rangeCount && !initialSelection.isCollapsed &&
    initialSelection.anchorNode && host.contains(initialSelection.anchorNode) &&
    initialSelection.focusNode && host.contains(initialSelection.focusNode) &&
    Array.from(initialSelection.getRangeAt(0).getClientRects()).some(
      rect => rect.width > 0 && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom,
    )) return
  // The native hit target can be the line container above/below the glyph.
  // Resolve the nearest caret as well, without scanning other document links.
  const hit = doc.elementFromPoint(x, y)?.closest<HTMLAnchorElement>('a[data-link-icon]')
  let startLink = hit
  let startPoint: Point | undefined
  if (!startLink) {
    const caret = caretRangeFromPointer(host, x, y)
    const point = caret && ReactEditor.toSlatePoint(editor, [caret.startContainer, caret.startOffset], { exactMatch: false, suppressThrow: true })
    startPoint=point??undefined
    if (point) {
      let entry = Editor.above(editor, { at: point, match: n => SlateElement.isElement(n) && n.type === 'anchor' })
      if (!entry && Text.isText(Node.get(editor, point.path))) {
        const next = Path.next(point.path)
        if (Node.has(editor, next)) {
          const node = Node.get(editor, next)
          if (SlateElement.isElement(node) && node.type === 'anchor') entry = [node, next]
        }
      }
      if (entry) startLink = ReactEditor.toDOMNode(editor, entry[0]) as HTMLAnchorElement
    }
  }
  if (startLink && host.contains(startLink)) {
    const hit = linkIconHit(editor, startLink, x, y)
    if (hit?.gap) {
      event.stopPropagation()
      const cleanup = startPointerSelection(editor, hit.gap, event)
      prepareLinkBoundaryInput(editor, doc)
      return cleanup
    }
    if (hit && !hit.overLabel) {
      event.stopPropagation()
      const cleanup = startPointerSelection(editor, pointBeforeLink(editor, hit.path), event)
      selectLink(editor, hit.path)
      return cleanup
    }
  }
  let anchor: ReturnType<typeof Editor.pointRef> | undefined, moved = false, frame = 0
  let pointer: globalThis.MouseEvent | undefined
  let lastLink: HTMLAnchorElement | undefined
  let active = true, correcting = false, managedDrag = false
  // Sample document feature presence once on mousedown so ordinary prose drags
  // skip irrelevant media/table/link DOM hit-tests on every mousemove.
  const canQuery = typeof host.querySelector === 'function'
  const hasLinks = !canQuery || !!host.querySelector('a[data-link-icon]')
  const hasMedia = !canQuery || !!host.querySelector(mediaContentSelector)
  const hasTables = !canQuery || !!host.querySelector('.blo-table-frame')
  const cleanup = () => {
    if (!active) return
    active = false
    anchor?.unref(); anchor = undefined
    lastLink = undefined; pointer = undefined
    doc.removeEventListener('mousemove', move, true)
    doc.removeEventListener('mouseup', up, true)
    doc.removeEventListener('dragstart', preventDrag, true)
    doc.removeEventListener('selectionchange', selectionChanged, true)
    win.cancelAnimationFrame(frame); frame = 0
    win.removeEventListener('blur', cleanup)
  }
  const correct = (event: globalThis.MouseEvent, blockRange?: Range, recoverStalled = false, prePointed?: globalThis.Element | null) => {
    if (!active || correcting || !anchor?.current) return
    if (isPointerSelecting(editor) || editor.wysimark.readOnly || host.isConnected === false) { cleanup(); return }
    const pointed = prePointed === undefined ? doc.elementFromPoint(event.clientX, event.clientY) : prePointed
    blockRange ??= hasMedia ? mediaRangeFromPointer(editor, host, event.clientX, event.clientY, anchor.current, pointed) : undefined
    const tableEdgeRange = hasTables ? tableEdgeRangeFromPointer(editor, host, event.clientX, event.clientY, anchor.current, pointed) : undefined
    if (blockRange || tableEdgeRange) managedDrag = true
    const native = doc.getSelection(), node = native?.focusNode
    const focusElement = node?.nodeType === 1 ? node as Element : node?.parentElement
    const hit = hasLinks ? pointed?.closest<HTMLAnchorElement>('a[data-link-icon]') : null
    const focused = hasLinks ? focusElement?.closest<HTMLAnchorElement>('a[data-link-icon]') : null
    let current: Range | null | undefined
    // The icon's margins and leading edge still belong to its selection boundary.
    // Hit testing the painted glyph alone drops the icon when moving farther left.
    let target: ReturnType<typeof linkIconHit>
    for (const link of new Set([hit, focused, lastLink])) {
      if (!link || !host.contains(link)) continue
      const hit = linkIconHit(editor, link, event.clientX, event.clientY)
      if (!hit) continue
      const { path } = hit
      const before = pointBeforeLink(editor, path)
      if (hit.overLabel) {
        current = native && ReactEditor.toSlateRange(editor, native, { exactMatch: false, suppressThrow: true })
        // At the label's first caret, Chromium may retain the equivalent point
        // outside an inline. Prefer the real text point once back over the label.
        if (!current || !Point.equals(current.focus, before) && !Point.equals(current.focus, Editor.start(editor, path))) continue
      }
      target = hit
      lastLink = link
      break
    }
    if (!target && !lastLink && !managedDrag && !tableEdgeRange) {
      // Give Chromium a frame to extend the selection first. Inside inline code
      // its range can also stall after selecting the first few characters.
      if (!recoverStalled) return
      const inCode = pointed?.closest('[data-inline-code]')
      current ??= native && ReactEditor.toSlateRange(editor, native, { exactMatch: false, suppressThrow: true })
      if (!inCode && current && Range.isExpanded(current)) return
      const recovered = pointerRangeFromPoint(editor, host, event.clientX, event.clientY, anchor.current, pointed)
      if (!recovered || Range.isCollapsed(recovered)) return
      managedDrag = true
      if (editor.selection && Range.equals(editor.selection, recovered) && current && Range.equals(current, recovered)) return
      correcting = true
      try { setPointerSelection(editor, recovered, doc) } finally { correcting = false }
      return
    }
    current ??= native && ReactEditor.toSlateRange(editor, native, { exactMatch: false, suppressThrow: true })
    // Chromium can restart its native drag anchor at the label's first text
    // point after crossing contentEditable=false. Keep the original anchor
    // throughout the gesture, including after the pointer leaves the icon.
    const linkRange = target?.gap ? { anchor: anchor.current, focus: target.gap } :
      target && linkIconSelectionRange(editor, target.path, anchor.current, target.before)
    const range = tableEdgeRange ?? blockRange ?? linkRange ?? (
      managedDrag ? pointerRangeFromPoint(editor, host, event.clientX, event.clientY, anchor.current, pointed) :
      current ? { anchor: anchor.current, focus: current.focus } : undefined)
    if (!range) return
    if (editor.selection && Range.equals(editor.selection, range) && current && Range.equals(current, range)) return
    correcting = true
    try { setPointerSelection(editor, range, doc) } finally { correcting = false }
  }
  const move = (event: globalThis.MouseEvent) => {
    // Another handler can take over after mousedown (e.g. leaving an edited
    // table cell). Retire pending corrections as soon as it claims the move.
    if (event.defaultPrevented || isPointerSelecting(editor) || editor.wysimark.readOnly || host.isConnected === false || !(event.buttons & 1)) { cleanup(); return }
    if (!moved && Math.hypot(event.clientX - x, event.clientY - y) < 3) return
    moved = true
    if (!anchor) {
      const selection = doc.getSelection()
      const point = startPoint ?? (selection?.anchorNode && host.contains(selection.anchorNode) && ReactEditor.toSlatePoint(editor,
        [selection.anchorNode, selection.anchorOffset], { exactMatch: false, suppressThrow: true }))
      if (!point) return
      anchor = Editor.pointRef(editor, point)
    }
    pointer = event
    if (managedDrag) {
      event.preventDefault()
      correct(event)
      return
    }
    // Fast-path over ordinary text: inspect event.target (zero layout cost)
    // before touching elementFromPoint / caretRangeFromPoint.
    const rawTarget = event.target as globalThis.Node | null
    const moveTarget = rawTarget?.nodeType === 1 ? rawTarget as Element : rawTarget?.parentElement
    const insideHost = !!moveTarget && host.contains(moveTarget)
    const block = insideHost ? moveTarget.closest<HTMLElement>('[data-wysimark-block]') : null
    const maybeMedia = hasMedia && (!insideHost || !!moveTarget.closest(mediaContentSelector))
    const maybeTableGap = hasTables && (!block || block.dataset.blockType === 'table')
    if (maybeMedia || maybeTableGap) {
      const pointed = insideHost ? moveTarget : doc.elementFromPoint(event.clientX, event.clientY)
      const blockRange = maybeMedia ? mediaRangeFromPointer(editor, host, event.clientX, event.clientY, anchor.current!, pointed) : undefined
      if (blockRange || (maybeTableGap && tableEdgeRangeFromPointer(editor, host, event.clientX, event.clientY, anchor.current!, pointed))) {
        event.preventDefault()
        correct(event, blockRange, false, pointed)
        return
      }
    }
    // Native selection is updated after mousemove. Normalize it once before
    // paint if the native caret stalled across a link icon or inline code.
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; if (pointer) correct(pointer, undefined, true) })
  }
  const selectionChanged = () => {
    if (!moved || !pointer) return
    if (!managedDrag && !lastLink && !hasLinks) return
    correct(pointer)
  }
  const preventDrag = (event: DragEvent) => {
    if (!managedDrag && moved && pointer) correct(pointer, undefined, true)
    if (!managedDrag && !(event.target as HTMLElement | null)?.closest?.('a[data-link-icon]')) return
    event.preventDefault(); event.stopPropagation()
  }
  const up = (event: globalThis.MouseEvent) => {
    if (event.button) return
    if (frame) { win.cancelAnimationFrame(frame); frame = 0 }
    if (moved) {
      correct(event)
      if (active && anchor?.current) {
        const selection = doc.getSelection()
        const native = selection && ReactEditor.toSlateRange(editor, selection, { exactMatch: false, suppressThrow: true })
        const range = native && Range.isExpanded(native) ? native :
          pointerRangeFromPoint(editor, host, event.clientX, event.clientY, anchor.current)
        if (range && Range.isExpanded(range)) {
          preservePointerSelectionClick(editor)
          event.preventDefault()
          setPointerSelection(editor, range, doc)
        }
      }
    }
    cleanup()
  }
  doc.addEventListener('mousemove', move, true)
  doc.addEventListener('mouseup', up, true)
  doc.addEventListener('dragstart', preventDrag, true)
  doc.addEventListener('selectionchange', selectionChanged, true)
  win.addEventListener('blur', cleanup)
  return cleanup
}
