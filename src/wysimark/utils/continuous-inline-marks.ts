import { type RefObject, useLayoutEffect } from 'react'
import { isViewportResizing, observeDocumentFonts, observeElementResize, observeResizeSettled } from '../../shared-observers'

const MEASURED_VARS = [
  '--blo-inline-baseline',
  '--blo-inline-text-top',
  '--blo-inline-text-bottom',
  '--blo-inline-em',
  '--blo-inline-extend-left',
  '--blo-inline-extend-right',
] as const

function clearMetrics(node: HTMLElement) {
  node.removeAttribute('data-blo-continuous')
  for (const name of MEASURED_VARS) node.style.removeProperty(name)
}

type MeasureTask = {
  node: HTMLElement
  probeHostRef?: RefObject<HTMLElement | null>
  lastKey?: string
}

type DocBatchState = {
  pending: Set<MeasureTask>
  frame: number
}

const docBatches = new WeakMap<Document, DocBatchState>()

const px = (value: number) => `${Math.round(value * 10) / 10}px`

/**
 * Flush all queued inline-mark measurements for a document in 4 strict phases
 * (geometry read -> probe mount -> probe read -> style write & cleanup) so
 * scrolling a chunk or resizing a window triggers at most ONE layout pass
 * instead of N interleaved forced synchronous reflows.
 */
function flushDocumentBatch(doc: Document) {
  const state = docBatches.get(doc)
  if (!state) return
  state.frame = 0
  if (!state.pending.size) return
  const win = doc.defaultView
  if (!win) { state.pending.clear(); return }

  const tasks = Array.from(state.pending)
  state.pending.clear()

  type ActiveTask = {
    task: MeasureTask
    key: string
    box: DOMRect
    padTop: number
    padBottom: number
    marginLeft: number
    marginRight: number
    borderLeft: number
    borderRight: number
    parentEm: number
    host: HTMLElement
    baseline: HTMLSpanElement
    band: HTMLSpanElement
  }

  const active: ActiveTask[] = []
  const toClear: MeasureTask[] = []

  // Phase 1: Read chip rects & computed styles; skip chips whose layout is unchanged.
  for (const task of tasks) {
    const { node } = task
    if (!node.isConnected) {
      task.lastKey = undefined
      continue
    }
    const rects = node.getClientRects()
    if (rects.length === 0) {
      // Skipped by content-visibility:auto or detached from layout: keep cached metrics.
      continue
    }
    if (rects.length !== 1) {
      toClear.push(task)
      continue
    }
    const box = rects[0]
    if (!box.width || !box.height) {
      continue
    }
    const nodeStyle = win.getComputedStyle(node)
    const parentStyle = node.parentElement ? win.getComputedStyle(node.parentElement) : null
    const borderTop = parseFloat(nodeStyle.borderTopWidth) || 0
    const borderBottom = parseFloat(nodeStyle.borderBottomWidth) || 0
    const borderLeft = parseFloat(nodeStyle.borderLeftWidth) || 0
    const borderRight = parseFloat(nodeStyle.borderRightWidth) || 0
    const marginLeft = parseFloat(nodeStyle.marginLeft) || 0
    const marginRight = parseFloat(nodeStyle.marginRight) || 0
    const fontKey = parentStyle
      ? `${parentStyle.fontFamily}|${parentStyle.fontSize}|${parentStyle.fontWeight}`
      : `${nodeStyle.fontFamily}|${nodeStyle.fontSize}|${nodeStyle.fontWeight}`
    const key = `${Math.round(box.width * 2)}:${Math.round(box.height * 2)}:${borderLeft}:${borderRight}:${marginLeft}:${marginRight}:${fontKey}`
    if (task.lastKey === key && node.getAttribute('data-blo-continuous') === 'true') {
      continue
    }

    const host = task.probeHostRef?.current ?? node
    const baseline = doc.createElement('span')
    baseline.style.cssText = 'display:inline-block;width:0;height:0;line-height:0;vertical-align:baseline;pointer-events:none'
    const band = doc.createElement('span')
    band.style.cssText = 'display:inline;line-height:0;vertical-align:baseline;visibility:hidden;pointer-events:none'
    if (parentStyle) {
      band.style.fontFamily = parentStyle.fontFamily
      band.style.fontSize = parentStyle.fontSize
      band.style.fontWeight = parentStyle.fontWeight
    }
    band.textContent = '\u200b'
    baseline.setAttribute('aria-hidden', 'true')
    band.setAttribute('aria-hidden', 'true')

    active.push({
      task,
      key,
      box,
      padTop: box.top + borderTop,
      padBottom: box.bottom - borderBottom,
      marginLeft,
      marginRight,
      borderLeft,
      borderRight,
      parentEm: parseFloat(parentStyle?.fontSize ?? nodeStyle.fontSize) || 16,
      host,
      baseline,
      band,
    })
  }

  // Phase 2: Mount all probes together (pure DOM writes).
  for (const item of active) {
    item.host.append(item.baseline, item.band)
  }

  // Phase 3: Read all probe metrics together (single shared layout pass).
  const results = active.map(item => ({
    item,
    baselineY: item.baseline.getBoundingClientRect().bottom,
    bandBox: item.band.getBoundingClientRect(),
  }))

  // Phase 4: Remove probes & write CSS custom properties together (pure DOM writes).
  for (const task of toClear) {
    task.lastKey = undefined
    clearMetrics(task.node)
  }
  for (const { item, baselineY, bandBox } of results) {
    item.baseline.remove()
    item.band.remove()
    const { node } = item.task
    if (!bandBox.height || baselineY < item.box.top - 2 || baselineY > item.box.bottom + 4) {
      item.task.lastKey = undefined
      clearMetrics(node)
      continue
    }
    node.style.setProperty('--blo-inline-baseline', px(baselineY - item.padTop))
    node.style.setProperty('--blo-inline-text-top', px(bandBox.top - item.padTop))
    node.style.setProperty('--blo-inline-text-bottom', px(item.padBottom - bandBox.bottom))
    node.style.setProperty('--blo-inline-em', px(item.parentEm))
    node.style.setProperty('--blo-inline-extend-left', px(item.marginLeft + item.borderLeft))
    node.style.setProperty('--blo-inline-extend-right', px(item.marginRight + item.borderRight))
    node.setAttribute('data-blo-continuous', 'true')
    item.task.lastKey = item.key
  }
}

function scheduleDocumentTask(doc: Document, task: MeasureTask) {
  let state = docBatches.get(doc)
  if (!state) {
    state = { pending: new Set(), frame: 0 }
    docBatches.set(doc, state)
  }
  state.pending.add(task)
  if (!state.frame) {
    const win = doc.defaultView
    if (win) state.frame = win.requestAnimationFrame(() => flushDocumentBatch(doc))
    else flushDocumentBatch(doc)
  }
}

function cancelDocumentTask(doc: Document, task: MeasureTask) {
  const state = docBatches.get(doc)
  if (!state) return
  state.pending.delete(task)
  if (!state.pending.size && state.frame) {
    doc.defaultView?.cancelAnimationFrame(state.frame)
    state.frame = 0
  }
}

/**
 * Align continuous highlight, underline, and strikethrough across inline chips
 * (inline math and inline code) with the surrounding text baseline and band.
 */
export function useContinuousInlineMarks(
  nodeRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  options?: {
    probeHostRef?: RefObject<HTMLElement | null>
    deps?: readonly unknown[]
  },
) {
  const probeHostRef = options?.probeHostRef
  const extraDeps = options?.deps ?? []

  useLayoutEffect(() => {
    const node = nodeRef.current
    if (!node) return
    if (!enabled) {
      clearMetrics(node)
      return
    }
    const doc = node.ownerDocument
    const task: MeasureTask = { node, probeHostRef }
    let dirty = false
    const scheduleMeasure = (invalidate = false) => {
      if (invalidate) task.lastKey = undefined
      if (isViewportResizing(doc)) {
        dirty = true
        return
      }
      scheduleDocumentTask(doc, task)
    }

    // Batch initial mount measurement into the document's single RAF pass.
    scheduleDocumentTask(doc, task)

    let lastHostWidth = 0
    const stopNodeResize = observeElementResize(node, entry => {
      if (entry?.contentRect && (entry.contentRect.width <= 0 || entry.contentRect.height <= 0)) return
      scheduleMeasure()
    })
    // ResizeObserver never fires on display:inline elements (e.g. inline <code>).
    // Observe the enclosing block container so pane resizes, presentation mode
    // width/zoom transitions, and first content-visibility layout re-measure,
    // while ignoring 0x0 offscreen skips and unchanged-width scroll re-entries.
    const blockHost = node.closest<HTMLElement>('[data-wysimark-block]') ?? node.parentElement
    const stopHostResize = blockHost && blockHost !== node
      ? observeElementResize(blockHost, entry => {
          const rect = entry?.contentRect
          if (rect && (rect.width <= 0 || rect.height <= 0)) return
          const nextWidth = rect ? Math.round(rect.width) : 0
          if (nextWidth > 0 && nextWidth === lastHostWidth && task.lastKey) return
          if (nextWidth > 0) lastHostWidth = nextWidth
          scheduleMeasure()
        })
      : () => {}
    const stopResizeSettled = observeResizeSettled(doc, () => {
      if (!dirty) return
      dirty = false
      scheduleDocumentTask(doc, task)
    })
    const stopFonts = observeDocumentFonts(doc, () => scheduleMeasure(true))
    return () => {
      cancelDocumentTask(doc, task)
      stopNodeResize()
      stopHostResize()
      stopResizeSettled()
      stopFonts()
    }
  }, [enabled, nodeRef, probeHostRef, ...extraDeps])
}
