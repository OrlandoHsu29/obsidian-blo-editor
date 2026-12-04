/** Speed in px/s for a pointer near a vertical edge. The top ramps to its cap
 * at the visible edge and stops above it; the bottom permits a small overshoot
 * beyond the scroller, where it reaches its cap. */
export const AUTO_SCROLL_OUTSIDE = 24
export function edgeScrollSpeed(y: number, top: number, bottom: number, edge: number, max = 640,
  topOvershoot = 0, bottomOvershoot = AUTO_SCROLL_OUTSIDE): number {
  if (!(edge > 0) || y < top - topOvershoot || y > bottom + bottomOvershoot) return 0
  if (y < top + edge) {
    const amount = Math.max(0, Math.min(1, (top + edge - y) / (edge + topOvershoot)))
    return -Math.round(max * amount * amount)
  }
  if (y > bottom - edge) {
    const amount = Math.max(0, Math.min(1, (y - bottom + edge) / (edge + bottomOvershoot)))
    return Math.round(max * amount * amount)
  }
  return 0
}

/** Scroll only this editor's nearest vertical scroller during a block drag. */
export function startBlockDragAutoScroll(editable: HTMLElement, onScroll: (x: number, y: number) => void): () => void {
  const doc = editable.ownerDocument, win = doc.defaultView!
  let scroller: HTMLElement | null = editable
  while (scroller) {
    if (/(auto|scroll|overlay)/.test(win.getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight) break
    scroller = scroller.parentElement
  }
  if (!scroller) return () => {}
  const container = scroller
  // The sticky toolbar covers the top of the scrollport. Scrolling starts at
  // its lower edge, so moving into the toolbar no longer accelerates upward.
  const toolbar = editable.closest('.wysimark-container')?.querySelector<HTMLElement>('[data-wysimark-toolbar]')
  // Lazy chunks change their measured height while entering the viewport.
  // Native scroll anchoring must not move the page against the drag direction.
  const overflowAnchor = container.style.overflowAnchor
  const scrollBehavior = container.style.scrollBehavior
  container.style.overflowAnchor = 'none'
  container.style.scrollBehavior = 'auto'
  container.scrollTo({ top: container.scrollTop, behavior: 'auto' })
  let pointer: { x: number; y: number } | null = null, frame = 0, previousTime = 0, edgeSince = 0, direction = 0, disposed = false
  const stop = () => {
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0; previousTime = 0; edgeSince = 0; direction = 0; pointer = null
  }
  const velocity = () => {
    if (!pointer || !editable.isConnected || !container.isConnected) return 0
    const bounds = container.getBoundingClientRect()
    const rawTop = Math.max(0, bounds.top), bottom = Math.min(win.innerHeight, bounds.bottom)
    const toolbarBottom = toolbar?.isConnected ? toolbar.getBoundingClientRect().bottom : 0
    const top = Math.min(bottom, Math.max(rawTop, toolbarBottom))
    if (bottom - top <= 0) return 0
    if (pointer.x < Math.max(0, bounds.left) - AUTO_SCROLL_OUTSIDE || pointer.x > Math.min(win.innerWidth, bounds.right) + AUTO_SCROLL_OUTSIDE) return 0
    const upward = pointer.y < (top + bottom) / 2
    const edge = Math.min(40, (bottom - top) / 3)
    // The top stops above the toolbar; the bottom allows a short overshoot.
    // Both directions share the same 420px/s cap and 40px band.
    const speed = edgeScrollSpeed(pointer.y, top, bottom, edge, 420, 0, upward ? 0 : AUTO_SCROLL_OUTSIDE)
    if (speed < 0 && container.scrollTop <= 0) return 0
    if (speed > 0 && container.scrollTop >= container.scrollHeight - container.clientHeight) return 0
    return speed
  }
  const tick = (time: number) => {
    frame = 0
    const speed = velocity()
    if (!speed || disposed) { previousTime = 0; edgeSince = 0; direction = 0; return }
    const sign = Math.sign(speed)
    if (sign !== direction) {
      direction = sign
      previousTime = 0
      edgeSince = time
    }
    // A brief edge crossing should not start a large scroll.
    if (time - edgeSince < 120) {
      frame = win.requestAnimationFrame(tick)
      return
    }
    const elapsed = previousTime ? Math.min(32, time - previousTime) : 1000 / 60
    previousTime = time
    const before = container.scrollTop
    container.scrollTop += speed * elapsed / 1000
    if (container.scrollTop === before) { previousTime = 0; return }
    if (pointer) onScroll(pointer.x, pointer.y)
    if (!disposed && pointer) frame = win.requestAnimationFrame(tick)
  }
  const over = (event: DragEvent) => {
    pointer = { x: event.clientX, y: event.clientY }
    if (!velocity()) { stop(); return }
    if (!frame) frame = win.requestAnimationFrame(tick)
  }
  const leave = (event: DragEvent) => {
    if (!event.relatedTarget && (event.clientX <= 0 || event.clientY <= 0 || event.clientX >= win.innerWidth || event.clientY >= win.innerHeight)) stop()
  }
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') stop() }
  const visibility = () => { if (doc.hidden) stop() }
  const dispose = () => {
    if (disposed) return
    disposed = true; stop()
    container.style.overflowAnchor = overflowAnchor
    container.style.scrollBehavior = scrollBehavior
    doc.removeEventListener('dragover', over, true)
    doc.removeEventListener('dragleave', leave, true)
    doc.removeEventListener('drop', dispose, true)
    doc.removeEventListener('dragend', dispose, true)
    doc.removeEventListener('keydown', key, true)
    doc.removeEventListener('visibilitychange', visibility)
    win.removeEventListener('blur', stop)
  }
  doc.addEventListener('dragover', over, true)
  doc.addEventListener('dragleave', leave, true)
  doc.addEventListener('drop', dispose, true)
  doc.addEventListener('dragend', dispose, true)
  doc.addEventListener('keydown', key, true)
  doc.addEventListener('visibilitychange', visibility)
  win.addEventListener('blur', stop)
  return dispose
}
