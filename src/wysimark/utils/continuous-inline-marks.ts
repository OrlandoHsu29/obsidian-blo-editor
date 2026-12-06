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
    const measure = () => {
      if (!node.isConnected) return
      const rects = node.getClientRects()
      // Only paint continuous pseudo-element spans on single-line chips;
      // multi-line inline code gracefully falls back to per-fragment styling.
      if (rects.length !== 1) {
        clearMetrics(node)
        return
      }
      const box = rects[0]
      if (!box.width || !box.height) return
      const doc = node.ownerDocument
      const win = doc.defaultView
      if (!win) return
      const nodeStyle = win.getComputedStyle(node)
      const parentStyle = node.parentElement ? win.getComputedStyle(node.parentElement) : null
      const borderTop = parseFloat(nodeStyle.borderTopWidth) || 0
      const borderBottom = parseFloat(nodeStyle.borderBottomWidth) || 0
      const borderLeft = parseFloat(nodeStyle.borderLeftWidth) || 0
      const borderRight = parseFloat(nodeStyle.borderRightWidth) || 0
      const marginLeft = parseFloat(nodeStyle.marginLeft) || 0
      const marginRight = parseFloat(nodeStyle.marginRight) || 0
      const padTop = box.top + borderTop
      const padBottom = box.bottom - borderBottom

      // A zero-size inline block rests on the text baseline; a zero-width glyph
      // in the surrounding text font spans the exact text highlight band.
      const host = probeHostRef?.current ?? node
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
      for (const probe of [baseline, band]) probe.setAttribute('aria-hidden', 'true')
      host.append(baseline, band)
      const baselineY = baseline.getBoundingClientRect().bottom
      const bandBox = band.getBoundingClientRect()
      baseline.remove()
      band.remove()
      if (!bandBox.height || baselineY < box.top - 2 || baselineY > box.bottom + 4) {
        clearMetrics(node)
        return
      }

      const parentEm = parseFloat(parentStyle?.fontSize ?? nodeStyle.fontSize) || 16
      const px = (value: number) => `${Math.round(value * 10) / 10}px`
      node.style.setProperty('--blo-inline-baseline', px(baselineY - padTop))
      node.style.setProperty('--blo-inline-text-top', px(bandBox.top - padTop))
      node.style.setProperty('--blo-inline-text-bottom', px(padBottom - bandBox.bottom))
      node.style.setProperty('--blo-inline-em', px(parentEm))
      node.style.setProperty('--blo-inline-extend-left', px(marginLeft + borderLeft))
      node.style.setProperty('--blo-inline-extend-right', px(marginRight + borderRight))
      node.setAttribute('data-blo-continuous', 'true')
    }
    measure()
    const doc = node.ownerDocument
    const win = doc.defaultView
    let dirty = false
    let frame = win ? win.requestAnimationFrame(measure) : 0
    const scheduleMeasure = () => {
      if (isViewportResizing(doc)) {
        dirty = true
        return
      }
      if (!win) { measure(); return }
      if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; measure() })
    }
    const stopResize = observeElementResize(node, scheduleMeasure)
    const stopResizeSettled = observeResizeSettled(doc, () => {
      if (!dirty) return
      dirty = false
      measure()
    })
    const stopFonts = observeDocumentFonts(doc, scheduleMeasure)
    return () => {
      if (win && frame) win.cancelAnimationFrame(frame)
      stopResize()
      stopResizeSettled()
      stopFonts()
    }
  }, [enabled, nodeRef, probeHostRef, ...extraDeps])
}
