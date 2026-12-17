import { blockToolbarPosition } from './block-toolbar-position'
import type { BlockToolbarOptions } from './block-toolbar-position'
import { getFixedViewport } from './get-methods/get-fixed-viewport'
import type { Rect } from './types'

export type AnchoredOverlayOptions = BlockToolbarOptions & {
  getAnchorRect?: (viewport: Rect) => Rect
  /** Optional positioned ancestor inside the scroll container so the overlay scrolls on the GPU compositor with zero lag. */
  offsetParent?: HTMLElement | null
}
export type AnchoredOverlayPosition = ReturnType<typeof blockToolbarPosition>

function borderBoxSize(style: CSSStyleDeclaration, axis: 'width' | 'height'): number {
  const sides = axis === 'width' ? ['Left', 'Right'] : ['Top', 'Bottom']
  return parseFloat(style[axis]) + (style.boxSizing === 'border-box' ? 0 : sides.reduce((total, side) =>
    total + (parseFloat(style[`padding${side}`]) || 0) + (parseFloat(style[`border${side}Width`]) || 0), 0))
}

/** The editor's visible client area, excluding its own toolbar. */
export function editorOverlayViewport(anchor: HTMLElement, avoidChrome = true): Rect {
  const viewport = getFixedViewport(anchor), win = anchor.ownerDocument.defaultView!
  const scroller = anchor.closest<HTMLElement>('.wysimark-editor-container')
  if (scroller) {
    const clip = scroller.getBoundingClientRect()
    const x = scroller.offsetWidth ? clip.width / scroller.offsetWidth : 1
    const y = scroller.offsetHeight ? clip.height / scroller.offsetHeight : 1
    viewport.left = Math.max(viewport.left, clip.left + scroller.clientLeft * x)
    viewport.right = Math.min(viewport.right, clip.left + (scroller.clientLeft + scroller.clientWidth) * x)
    viewport.top = Math.max(viewport.top, clip.top + scroller.clientTop * y)
    viewport.bottom = Math.min(viewport.bottom, clip.top + (scroller.clientTop + scroller.clientHeight) * y)
  }
  const tableScroll = anchor.closest<HTMLElement>('.blo-table-frame[data-overflow="true"] .blo-table-scroll')
  if (tableScroll) {
    const clip = tableScroll.getBoundingClientRect()
    const frame = tableScroll.parentElement!
    const left = frame.dataset.moreLeft === 'true' ? frame.getBoundingClientRect().left : clip.left
    viewport.left = Math.max(viewport.left, left)
    viewport.right = Math.min(viewport.right, clip.right)
  }
  if (avoidChrome) {
    const root = anchor.closest('.wysimark-container')
    const toolbar = root?.querySelector<HTMLElement>('[data-wysimark-toolbar]:not([data-wysimark-toolbar="image"])')
    if (toolbar && toolbar.getClientRects().length && win.getComputedStyle(toolbar).visibility !== 'hidden') viewport.top = Math.max(viewport.top, toolbar.getBoundingClientRect().bottom)
  }
  viewport.width = Math.max(0, viewport.right - viewport.left)
  viewport.height = Math.max(0, viewport.bottom - viewport.top)
  return viewport
}

/** One measurement and listener lifecycle for React overlays and Obsidian menus. */
export function observeAnchoredOverlay(anchor: HTMLElement, panel: HTMLElement, update: (position: AnchoredOverlayPosition) => void, options: AnchoredOverlayOptions = {}) {
  const doc = anchor.ownerDocument, win = doc.defaultView!
  const root = anchor.closest<HTMLElement>('.wysimark-container')
  const scroller = anchor.closest<HTMLElement>('.wysimark-editor-container')
  const toolbar = root?.querySelector<HTMLElement>('[data-wysimark-toolbar]:not([data-wysimark-toolbar="image"])')
  const offsetParent = options.offsetParent ?? null
  let frame = 0, disposed = false
  let cachedPanelMetrics: { width: number; height: number; scaleX: number; scaleY: number } | null = null
  const measurePanel = () => {
    const box = panel.getBoundingClientRect()
    const style = win.getComputedStyle(panel)
    // offset/client sizes are integer-rounded. Using their difference as a
    // border thickness makes max-height alternate by 1px, toggling scrollbars
    // and rewrapping preview text on every ResizeObserver notification.
    const cssWidth = borderBoxSize(style, 'width') || panel.offsetWidth
    const cssHeight = borderBoxSize(style, 'height') || panel.offsetHeight
    const scaleX = cssWidth ? box.width / cssWidth : 1
    const scaleY = cssHeight ? box.height / cssHeight : 1
    let height = box.height
    if (options.allowResize) {
      const borderHeight = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0)
      const horizontalScrollbar = panel.scrollWidth > panel.clientWidth + 1
        ? Math.max(0, panel.offsetHeight - panel.clientHeight - borderHeight) : 0
      // Round the intrinsic CSS height up so fractional borders/content cannot
      // create a spurious outer scrollbar when all content already fits.
      const naturalHeight = Math.ceil(panel.scrollHeight + borderHeight + horizontalScrollbar) * scaleY
      height = Math.max(box.height, naturalHeight)
    }
    const metrics = { width: box.width, height, scaleX: scaleX || 1, scaleY: scaleY || 1 }
    if (!options.allowResize && box.width > 0 && box.height > 0) cachedPanelMetrics = metrics
    return metrics
  }
  const place = () => {
    if (disposed) return
    if (!anchor.isConnected || !panel.isConnected) { dispose(); return }
    const viewport = editorOverlayViewport(anchor)
    let rect: Rect = anchor.getBoundingClientRect()
    if (anchor.isConnected && options.getAnchorRect) {
      try { rect = options.getAnchorRect(viewport) } catch { return /* Slate may still be committing its DOM selection. */ }
    }
    const { width, height, scaleX, scaleY } = cachedPanelMetrics ?? measurePanel()
    const visibleBounds = anchor.closest('[data-wysimark-toolbar]') ? editorOverlayViewport(anchor, false) : viewport
    const anchorVisible = anchor.isConnected && rect.bottom > visibleBounds.top && rect.top < visibleBounds.bottom && rect.right > visibleBounds.left && rect.left < visibleBounds.right
    const position = blockToolbarPosition(rect, { width, height }, viewport, { ...options, anchorVisible })
    let left = position.left
    let top = position.top
    if (offsetParent && offsetParent.isConnected) {
      const parentRect = offsetParent.getBoundingClientRect()
      const parentScaleX = offsetParent.offsetWidth ? parentRect.width / offsetParent.offsetWidth : 1
      const parentScaleY = offsetParent.offsetHeight ? parentRect.height / offsetParent.offsetHeight : 1
      left = (position.left - parentRect.left - offsetParent.clientLeft * parentScaleX) / (parentScaleX || 1)
      top = (position.top - parentRect.top - offsetParent.clientTop * parentScaleY) / (parentScaleY || 1)
    }
    update({ ...position, left, top, maxWidth: position.maxWidth / scaleX, maxHeight: position.maxHeight / scaleY })
  }
  const schedule = () => { if (!disposed && !frame) frame = win.requestAnimationFrame(() => { frame = 0; place() }) }
  const scroll = (event: Event) => {
    if (!anchor.isConnected || !panel.isConnected) { dispose(); return }
    // Other notes and preview panels share this document. Their scrolling
    // cannot move our anchor and must not force its hidden chunk to lay out.
    const target = event.target as Node | null
    if (target === doc || target?.contains(anchor)) schedule()
  }
  const resize = new win.ResizeObserver(entries => {
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (entry.target === panel) cachedPanelMetrics = null
      }
    } else {
      cachedPanelMetrics = null
    }
    schedule()
  })
  const onWindowResize = () => { cachedPanelMetrics = null; schedule() }
  for (const target of [anchor, panel, scroller, toolbar]) if (target) resize.observe(target)
  doc.addEventListener('scroll', scroll, true); win.addEventListener('resize', onWindowResize)
  function dispose() {
    if (disposed) return
    disposed = true; resize.disconnect(); win.cancelAnimationFrame(frame)
    doc.removeEventListener('scroll', scroll, true); win.removeEventListener('resize', onWindowResize)
  }
  return {
    refresh: schedule,
    place,
    dispose,
  }
}
