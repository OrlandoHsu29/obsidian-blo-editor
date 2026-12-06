import { useLayoutEffect, useRef } from 'react'
import type { TableElement } from '../types'
import { createTableMeasure, fitTableWidth, runTableFit } from './table-fit'
import { observeViewportScroll, VIEWPORT_IDLE_MS } from '../../../viewport-work'
import { isViewportResizing, observeDocumentFonts, observeDocumentPointerUp, observeElementIntersection, observeElementResize, observeResizeSettled, observeWindowResize, RESIZE_SETTLE_MS } from '../../../shared-observers'

const RESIZE_IDLE_MS = RESIZE_SETTLE_MS

/** Keep Slate's table mounted; only the temporary measurement copy is resized. */
export function useTableOverflow(element: TableElement, controlsActive = false) {
  const frame = useRef<HTMLDivElement>(null)
  const refresh = useRef<() => void>(() => {})
  const syncSticky = useRef<() => void>(() => {})
  const syncRowHandles = useRef<() => void>(() => {})
  const previous = useRef(element)
  useLayoutEffect(() => {
    const host = frame.current!, scroll = host.querySelector<HTMLElement>('.blo-table-scroll')!
    const table = scroll.querySelector('table')!, doc = host.ownerDocument, win = doc.defaultView!
    const blockRoot = host.closest<HTMLElement>('[data-wysimark-block]')
    const scroller = host.closest<HTMLElement>('.wysimark-editor-container')
    const setTableLayout = (value?: string) => {
      if (value) { host.dataset.tableLayout = value; blockRoot?.setAttribute?.('data-table-layout', value) }
      else { delete host.dataset.tableLayout; blockRoot?.removeAttribute?.('data-table-layout') }
    }
    const setTableOverflow = (overflow: boolean) => {
      host.dataset.overflow = String(overflow)
      if (overflow) blockRoot?.setAttribute?.('data-table-overflow', 'true')
      else blockRoot?.removeAttribute?.('data-table-overflow')
    }
    const viewportScroll = scroller && observeViewportScroll(scroller)
    let near = false, dirty = true, ready = false, disposed = false
    let lastWidth = 0, lastHeight = 0, lastTableWidth = 0, lastFrameHeight = 0, observedWidth = 0
    let timer = 0, settling = 0, cancelFit: (() => void) | undefined
    let horizontalUntil = 0, resizeUntil = 0, priority = 0
    const scrollDeadline = () => Math.max(horizontalUntil, viewportScroll?.deadline() ?? 0)
    let windowWidth = win.innerWidth
    let fittedWidth: number | undefined
    let measurement: ReturnType<typeof createTableMeasure> | undefined
    const pending = () => host.dataset.tableLayout === 'pending'
    const resized = () => host.clientWidth !== lastWidth || !pending() && (table.offsetHeight !== lastHeight || table.offsetWidth !== lastTableWidth)
    const syncStickyHeader = () => {
      if (host.dataset.overflow !== 'true' || host.dataset.headerColumn !== 'true') {
        delete host.dataset.stickyHeaderDisabled
        host.style.removeProperty('--blo-table-sticky-width')
        return
      }
      const firstCell = (table.rows?.[0] as { cells?: ArrayLike<{ offsetWidth?: number }> } | undefined)?.cells?.[0]
      const colWidth = firstCell?.offsetWidth ?? 0
      const available = host.clientWidth
      if (colWidth > 0 && available - colWidth < 120) {
        host.dataset.stickyHeaderDisabled = 'true'
        host.style.removeProperty('--blo-table-sticky-width')
      } else {
        delete host.dataset.stickyHeaderDisabled
        if (colWidth > 0) host.style.setProperty('--blo-table-sticky-width', `${colWidth}px`)
        else host.style.removeProperty('--blo-table-sticky-width')
      }
    }
    const applyRowHandleOffset = () => {
      const stickyActive = host.dataset.headerColumn === 'true' && host.dataset.stickyHeaderDisabled !== 'true'
      const needsOffset = host.dataset.overflow === 'true' && host.dataset.controlsActive === 'true' && !stickyActive && scroll.scrollLeft > 2
      const transform = needsOffset ? `translateX(${scroll.scrollLeft}px)` : ''
      const handles = table.querySelectorAll?.<HTMLElement>('[data-table-axis="row"]')
      if (!handles) return
      for (const handle of handles) {
        if (handle.style.transform !== transform) handle.style.transform = transform
      }
    }
    const hint = () => {
      if (pending()) return
      const left = String(scroll.scrollLeft > 2), right = String(scroll.scrollWidth - scroll.clientWidth - scroll.scrollLeft > 2)
      if (host.dataset.moreLeft !== left) host.dataset.moreLeft = left
      if (host.dataset.moreRight !== right) host.dataset.moreRight = right
      // Never write an inherited CSS variable on host during scroll (it invalidates
      // every cell & SVG inside the table). Only move the few row handles when needed.
      if (host.dataset.controlsActive === 'true' && (host.dataset.headerColumn !== 'true' || host.dataset.stickyHeaderDisabled === 'true')) {
        applyRowHandleOffset()
      }
    }
    const hoverScrollbar = (event: PointerEvent) => {
      if (pending()) return
      const bounds = scroll.getBoundingClientRect()
      const hovering = String(host.dataset.overflow === 'true' &&
        event.clientY >= bounds.top + scroll.clientTop + scroll.clientHeight &&
        event.clientY < bounds.bottom && event.clientX >= host.getBoundingClientRect().left)
      if (scroll.dataset.scrollbarHover !== hovering) scroll.dataset.scrollbarHover = hovering
    }
    const leaveScrollbar = () => { delete scroll.dataset.scrollbarHover }
    const stopFit = () => { cancelFit?.(); cancelFit = undefined; measurement?.dispose(); measurement = undefined }
    const finish = () => {
      win.clearTimeout(settling); settling = 0
      setTableLayout(undefined); delete host.dataset.tablePlaceholder
      host.style.removeProperty('--blo-table-hold-height')
      host.removeAttribute('aria-busy')
    }
    const mask = () => {
      if (pending()) return
      const height = lastFrameHeight || Math.max(48, table.rows.length * 3.25 * (parseFloat(win.getComputedStyle(host).fontSize) || 16))
      win.clearTimeout(settling); settling = 0
      host.style.setProperty('--blo-table-hold-height', `${height}px`)
      // Keep wrapping stable while the surrounding viewport is being resized.
      if (ready) host.style.setProperty('--blo-table-width', `${lastTableWidth}px`)
      host.dataset.tablePlaceholder = 'true'; setTableLayout('pending')
      host.setAttribute('aria-busy', 'true')
    }
    const publish = (width: number | undefined) => {
        const horizontal = scroll.scrollLeft
        const height = pending() ? parseFloat(host.style.getPropertyValue('--blo-table-hold-height')) : host.offsetHeight
        host.style.setProperty('--blo-table-hold-height', `${height}px`)
        setTableLayout('settling')
        // Establish the old height before publishing the final width and height.
        void host.offsetHeight
        setTableOverflow(width !== undefined)
        if (width === undefined) host.style.removeProperty('--blo-table-width')
        else host.style.setProperty('--blo-table-width', `${width}px`)
        lastFrameHeight = scroll.offsetHeight
        host.style.setProperty('--blo-table-hold-height', `${lastFrameHeight}px`)
        scroll.scrollLeft = horizontal
        lastWidth = observedWidth = host.clientWidth; lastHeight = table.offsetHeight; lastTableWidth = table.offsetWidth
        fittedWidth = width; dirty = false; ready = true; syncStickyHeader(); hint()
        if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) finish()
        else settling = win.setTimeout(finish, 180)
    }
    const start = () => {
      timer = 0
      if (disposed || !near || !host.isConnected) return
      if (isViewportResizing(doc)) { schedule(RESIZE_IDLE_MS); return }
      const idle = Math.max(resizeUntil, scrollDeadline() + (priority > 0 ? VIEWPORT_IDLE_MS : 0))
      const wait = idle - win.performance.now()
      if (wait > 0) { schedule(wait); return }
      if (host.clientWidth < 1) return
      if (!dirty && !resized()) { if (pending()) publish(fittedWidth); return }
      stopFit()
      const width = host.clientWidth
      measurement = createTableMeasure(host, width)
      const iterator = fitTableWidth(measurement.host)
      cancelFit = runTableFit(win, iterator, result => {
        stopFit()
        if (disposed) return
        if (host.clientWidth !== width) { dirty = true; mask(); schedule(120); return }
        // Editing that leaves the fit unchanged must not touch the live layout:
        // re-entering the settling state made every keystroke shift the table.
        const overflow = String(result.width !== undefined)
        if (ready && !pending() && result.width === fittedWidth && host.dataset.overflow === overflow) {
          dirty = false
          lastWidth = observedWidth = host.clientWidth
          lastHeight = table.offsetHeight; lastTableWidth = table.offsetWidth; lastFrameHeight = scroll.offsetHeight
          syncStickyHeader(); hint()
          return
        }
        publish(result.width)
      }, error => {
        stopFit(); finish(); dirty = true
        console.error('Blo Editor: table layout failed', error)
      }, () => priority, () => Math.max(scrollDeadline(), resizeUntil))
    }
    const schedule = (delay: number) => {
      win.clearTimeout(timer); timer = 0
      // Event handlers only schedule work. Read geometry once in start(), after
      // the resize/scroll deadline, rather than forcing layout on every event.
      if (!disposed && near) timer = win.setTimeout(start, delay)
    }
    refresh.current = () => { dirty = true; stopFit(); schedule(120) }
    syncSticky.current = () => { syncStickyHeader(); applyRowHandleOffset() }
    syncRowHandles.current = applyRowHandleOffset
    // Reserve a simple box before the first paint; pre-fit before it is on screen.
    mask()
    const onResize = (entry?: ResizeObserverEntry) => {
      // Read the ResizeObserver entry's width when available to avoid forcing
      // synchronous reflows across every table during a shared observer pass.
      const width = entry?.target === host && entry.contentRect
        ? Math.round(entry.contentRect.width)
        : host.clientWidth
      // A skipped ancestor can report zero while the cached table is unchanged.
      if (width <= 0) return
      if (width !== observedWidth) {
        const initial = observedWidth === 0 && !ready
        observedWidth = width
        if (initial) schedule(0)
        else if (!near) { dirty = true; stopFit() }
        else { resizeUntil = win.performance.now() + RESIZE_IDLE_MS; stopFit(); mask(); schedule(RESIZE_IDLE_MS) }
      } else if (ready && near && !pending()) {
        if (table.offsetWidth !== lastTableWidth) schedule(120)
        else {
          // Image loads can change row heights without invalidating column fit.
          const height = table.offsetHeight, frameHeight = scroll.offsetHeight
          if (height !== lastHeight || frameHeight !== lastFrameHeight) {
            lastHeight = height; lastFrameHeight = frameHeight
            if (settling) {
              host.style.setProperty('--blo-table-hold-height', `${frameHeight}px`)
              win.clearTimeout(settling); settling = win.setTimeout(finish, 180)
            }
          }
        }
      }
    }
    const stopHostResize = observeElementResize(host, onResize, doc)
    const stopTableResize = observeElementResize(table, onResize, doc)
    const stopIntersection = observeElementIntersection(host, scroller, '1000px', entry => {
      near = entry.isIntersecting
      if (entry.rootBounds) {
        // rootBounds includes our 1000px prefetch margin; rank against the
        // actual viewport so a jump cannot queue the upper buffer first.
        const top = entry.rootBounds.top + 1000, bottom = entry.rootBounds.bottom - 1000
        priority = Math.max(top - entry.boundingClientRect.bottom, entry.boundingClientRect.top - bottom, 0)
      }
      if (near) schedule(0)
      else { win.clearTimeout(timer); timer = 0; stopFit() }
    })
    const windowResized = () => {
      // Height-only changes do not invalidate column widths. The host observer
      // still catches width changes caused by sidebars or scrollbars.
      if (windowWidth === win.innerWidth) return
      windowWidth = win.innerWidth
      // Also gate viewport re-entry and content/font refreshes while resizing.
      // They must not bypass the observer's trailing debounce.
      resizeUntil = win.performance.now() + RESIZE_IDLE_MS
      stopFit()
      if (near) mask()
      schedule(RESIZE_IDLE_MS)
    }
    const release = () => { if (timer && pending()) { resizeUntil = 0; win.clearTimeout(timer); start() } }
    const horizontalScroll = () => {
      horizontalUntil = win.performance.now() + VIEWPORT_IDLE_MS
      hint()
    }
    scroll.addEventListener('scroll', horizontalScroll, { passive: true })
    scroll.addEventListener('pointermove', hoverScrollbar, { passive: true })
    scroll.addEventListener('pointerleave', leaveScrollbar)
    const stopPointerUp = observeDocumentPointerUp(doc, release)
    const stopWindowResize = observeWindowResize(doc, windowResized)
    const stopResizeSettled = observeResizeSettled(doc, () => {
      if (near && pending()) { resizeUntil = 0; schedule(0) }
    })
    const stopFonts = observeDocumentFonts(doc, refresh.current)
    return () => {
      disposed = true; refresh.current = () => {}; syncSticky.current = () => {}; syncRowHandles.current = () => {}
      win.clearTimeout(timer); win.clearTimeout(settling); stopFit()
      stopHostResize(); stopTableResize(); stopIntersection(); viewportScroll?.dispose()
      scroll.removeEventListener('scroll', horizontalScroll)
      scroll.removeEventListener('pointermove', hoverScrollbar); scroll.removeEventListener('pointerleave', leaveScrollbar)
      stopPointerUp(); stopFonts(); stopWindowResize(); stopResizeSettled()
      delete host.dataset.stickyHeaderDisabled
      host.style.removeProperty('--blo-table-sticky-width')
      finish()
    }
  }, [])
  useLayoutEffect(() => {
    syncRowHandles.current()
  }, [controlsActive])
  useLayoutEffect(() => {
    const old = previous.current; previous.current = element
    if (old.headerColumn !== element.headerColumn) syncSticky.current()
    if (old.children !== element.children || old.columns !== element.columns || old.headerRow !== element.headerRow || old.headerColumn !== element.headerColumn) refresh.current()
  }, [element])
  return frame
}
