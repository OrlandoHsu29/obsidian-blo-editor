import type React from 'react'

type TextMeasurer = (slice: string) => number

let sharedContext: CanvasRenderingContext2D | null | undefined

function canvasContext(doc: Document): CanvasRenderingContext2D | null {
  if (sharedContext !== undefined) return sharedContext
  try {
    const canvas = doc.createElement('canvas')
    sharedContext = canvas.getContext?.('2d') ?? null
  } catch {
    sharedContext = null
  }
  return sharedContext
}

function buildTextMeasurer(input: HTMLInputElement): TextMeasurer {
  const doc = input.ownerDocument
  const win = doc.defaultView
  const style = win?.getComputedStyle(input)
  const ctx = canvasContext(doc)
  const letterSpacing = style ? parseFloat(style.letterSpacing) || 0 : 0
  if (ctx && style) {
    const font = style.font && style.font.trim()
      ? style.font
      : `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} ${style.fontSize || '14px'} ${style.fontFamily || 'monospace'}`
    ctx.font = font
    return (slice: string) => ctx.measureText(slice).width + (letterSpacing ? slice.length * letterSpacing : 0)
  }
  const fontSize = style ? parseFloat(style.fontSize) || 14 : 14
  const charWidth = fontSize * 0.6 + letterSpacing
  return (slice: string) => slice.length * charWidth
}

/** Find the character boundary in `text` closest to `localX` pixels from the start. */
export function offsetAtTextX(text: string, localX: number, measure: TextMeasurer): number {
  const length = text.length
  if (!length || localX <= 0) return 0
  const total = measure(text)
  if (localX >= total) return length
  let low = 0, high = length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (measure(text.slice(0, mid)) < localX) low = mid + 1
    else high = mid
  }
  if (low === 0) return 0
  const left = measure(text.slice(0, low - 1))
  const right = measure(text.slice(0, low))
  return localX - left <= right - localX ? low - 1 : low
}

/**
 * Map a pointer's horizontal `clientX` to a character index inside a single-line
 * `<input>`, intentionally ignoring `clientY` so dragging above/below tracks X
 * while dragging past the left/right edges clamps to 0 / `value.length`.
 */
export function inputOffsetAtPointerX(input: HTMLInputElement, clientX: number, measure?: TextMeasurer): number {
  const rect = input.getBoundingClientRect()
  if (clientX <= rect.left) return 0
  if (clientX >= rect.right) return input.value.length
  const style = input.ownerDocument.defaultView?.getComputedStyle(input)
  const borderLeft = style ? parseFloat(style.borderLeftWidth) || 0 : 0
  const paddingLeft = style ? parseFloat(style.paddingLeft) || 0 : 0
  const localX = clientX - (rect.left + borderLeft + paddingLeft) + input.scrollLeft
  return offsetAtTextX(input.value, localX, measure ?? buildTextMeasurer(input))
}

function applyInputSelection(input: HTMLInputElement, anchor: number, focus: number): void {
  const start = Math.min(anchor, focus)
  const end = Math.max(anchor, focus)
  input.setSelectionRange(start, end, focus < anchor ? 'backward' : 'forward')
}

const WORD_CHAR = /[\p{L}\p{N}_]/u
const SPACE_CHAR = /\s/u

function wordRangeAt(text: string, offset: number): [number, number] {
  if (!text.length) return [0, 0]
  let index = Math.min(text.length - 1, Math.max(0, offset))
  if (offset > 0 && (offset >= text.length || !WORD_CHAR.test(text[index])) && WORD_CHAR.test(text[offset - 1])) {
    index = offset - 1
  }
  const ch = text[index]
  const pattern = WORD_CHAR.test(ch) ? WORD_CHAR : SPACE_CHAR.test(ch) ? SPACE_CHAR : null
  if (!pattern) return [index, index + 1]
  let start = index
  let end = index + 1
  while (start > 0 && pattern.test(text[start - 1])) start -= 1
  while (end < text.length && pattern.test(text[end])) end += 1
  return [start, end]
}

const DRAGGING_CLASS = 'blo-math-input-dragging'

function suppressFollowingClick(doc: Document, win: Window): void {
  let done = false
  const clear = () => {
    if (done) return
    done = true
    doc.removeEventListener('click', swallow, true)
  }
  const swallow = (clickEvent: MouseEvent) => {
    clickEvent.preventDefault()
    clickEvent.stopPropagation()
    clickEvent.stopImmediatePropagation()
    clear()
  }
  doc.addEventListener('click', swallow, true)
  win.setTimeout(clear, 0)
}

/**
 * Keep mouse drag-selection confined inside the math formula editor instead of
 * letting Chromium or editor capture handlers escape into the enclosing Slate
 * `contenteditable="true"`.
 */
export function startMathInputDrag(
  element: HTMLInputElement | HTMLTextAreaElement,
  event: Pick<React.MouseEvent, 'button' | 'detail' | 'shiftKey' | 'clientX' | 'preventDefault' | 'stopPropagation'>,
): () => void {
  event.stopPropagation()
  if (event.button !== 0) return () => {}

  const doc = element.ownerDocument
  const win = doc.defaultView
  if (!doc || !win) return () => {}

  const blockOuterSelect = (selectEvent: Event) => {
    if (selectEvent.target === element) return
    selectEvent.preventDefault()
    selectEvent.stopImmediatePropagation()
  }
  const blockDrag = (dragEvent: Event) => {
    dragEvent.preventDefault()
    dragEvent.stopImmediatePropagation()
  }

  // Single-line inline <input>: own selection directly for single/double/triple
  // click drags so dragging outside the box never escapes into outer editor
  // content, dragging right/left clamps to end/start, and dragging above/below
  // tracks the exact horizontal character position.
  if (element.tagName === 'INPUT') {
    const input = element as HTMLInputElement
    event.preventDefault()
    if (doc.activeElement !== input) input.focus({ preventScroll: true })
    const measure = buildTextMeasurer(input)
    const clicked = inputOffsetAtPointerX(input, event.clientX, measure)
    const detail = event.detail || 1
    let baseStart = clicked
    let baseEnd = clicked
    if (detail >= 3) {
      baseStart = 0
      baseEnd = input.value.length
      applyInputSelection(input, baseStart, baseEnd)
    } else if (detail === 2) {
      ;[baseStart, baseEnd] = wordRangeAt(input.value, clicked)
      applyInputSelection(input, baseStart, baseEnd)
    } else {
      const existingAnchor = event.shiftKey && input.selectionStart !== null && input.selectionEnd !== null
        ? (input.selectionDirection === 'backward' ? input.selectionEnd : input.selectionStart)
        : clicked
      baseStart = existingAnchor
      baseEnd = existingAnchor
      applyInputSelection(input, existingAnchor, clicked)
    }

    let active = true
    let moved = false
    doc.documentElement?.classList?.add(DRAGGING_CLASS)
    const cleanup = () => {
      if (!active) return
      active = false
      doc.documentElement?.classList?.remove(DRAGGING_CLASS)
      doc.removeEventListener('mousemove', move, true)
      doc.removeEventListener('mouseup', up, true)
      doc.removeEventListener('selectstart', blockOuterSelect, true)
      doc.removeEventListener('dragstart', blockDrag, true)
      win.removeEventListener('blur', cleanup)
    }
    const move = (moveEvent: MouseEvent) => {
      if (!active || !input.isConnected || !(moveEvent.buttons & 1)) { cleanup(); return }
      moved = true
      moveEvent.preventDefault()
      moveEvent.stopPropagation()
      moveEvent.stopImmediatePropagation()
      if (detail >= 3) {
        applyInputSelection(input, 0, input.value.length)
        return
      }
      const rect = input.getBoundingClientRect()
      if (moveEvent.clientX >= rect.right) input.scrollLeft = input.scrollWidth
      else if (moveEvent.clientX <= rect.left) input.scrollLeft = 0
      const focus = inputOffsetAtPointerX(input, moveEvent.clientX, measure)
      if (detail === 2) {
        if (focus < baseStart) applyInputSelection(input, baseEnd, focus)
        else if (focus > baseEnd) applyInputSelection(input, baseStart, focus)
        else applyInputSelection(input, baseStart, baseEnd)
      } else {
        applyInputSelection(input, baseStart, focus)
      }
    }
    const up = (upEvent: MouseEvent) => {
      if (moved || upEvent.target !== input) suppressFollowingClick(doc, win)
      cleanup()
    }
    doc.addEventListener('mousemove', move, true)
    doc.addEventListener('mouseup', up, true)
    doc.addEventListener('selectstart', blockOuterSelect, true)
    doc.addEventListener('dragstart', blockDrag, true)
    win.addEventListener('blur', cleanup)
    return cleanup
  }

  // For <textarea> (display math), keep native selection inside the control and
  // prevent outer contenteditable selection when the pointer leaves.
  let active = true
  let leftControl = false
  doc.documentElement?.classList?.add(DRAGGING_CLASS)
  const cleanup = () => {
    if (!active) return
    active = false
    doc.documentElement?.classList?.remove(DRAGGING_CLASS)
    doc.removeEventListener('mousemove', guard, true)
    doc.removeEventListener('mouseup', up, true)
    doc.removeEventListener('selectstart', blockOuterSelect, true)
    doc.removeEventListener('dragstart', blockDrag, true)
    win.removeEventListener('blur', cleanup)
  }
  const guard = (moveEvent: MouseEvent) => {
    if (!active || !element.isConnected || !(moveEvent.buttons & 1)) { cleanup(); return }
    const rect = element.getBoundingClientRect()
    const outside = moveEvent.clientX < rect.left || moveEvent.clientX > rect.right ||
      moveEvent.clientY < rect.top || moveEvent.clientY > rect.bottom
    if (outside) {
      leftControl = true
      moveEvent.preventDefault()
      moveEvent.stopPropagation()
      moveEvent.stopImmediatePropagation()
    }
  }
  const up = (upEvent: MouseEvent) => {
    if (leftControl || upEvent.target !== element) suppressFollowingClick(doc, win)
    cleanup()
  }
  doc.addEventListener('mousemove', guard, true)
  doc.addEventListener('mouseup', up, true)
  doc.addEventListener('selectstart', blockOuterSelect, true)
  doc.addEventListener('dragstart', blockDrag, true)
  win.addEventListener('blur', cleanup)
  return cleanup
}
