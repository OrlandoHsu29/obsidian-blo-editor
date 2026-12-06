/**
 * Shared document-level observer and global listener registries.
 *
 * Keeps long notes with many tables, formulas, or selected blocks from
 * creating redundant ResizeObservers, IntersectionObservers, or window/document
 * listeners per component instance.
 */

type ResizeCallback = (entry: ResizeObserverEntry) => void
type IntersectionCallback = (entry: IntersectionObserverEntry) => void
type VoidCallback = () => void

type DocResizeState = {
  observer: ResizeObserver
  targets: Map<Element, Set<ResizeCallback>>
}

const resizeRegistries = new WeakMap<Document, DocResizeState>()

export function observeElementResize(element: Element, callback: ResizeCallback, ownerDoc?: Document): () => void {
  const doc = ownerDoc ?? element.ownerDocument
  const win = doc?.defaultView
  if (!doc || !win?.ResizeObserver) return () => {}
  let state = resizeRegistries.get(doc)
  if (!state) {
    const targets = new Map<Element, Set<ResizeCallback>>()
    const observer = new win.ResizeObserver(entries => {
      if (!entries || typeof entries[Symbol.iterator] !== 'function') {
        for (const listeners of targets.values()) for (const fn of Array.from(listeners)) fn(undefined as unknown as ResizeObserverEntry)
        return
      }
      for (const entry of entries) {
        if (entry?.target) {
          const listeners = targets.get(entry.target)
          if (listeners) for (const fn of Array.from(listeners)) fn(entry)
        } else {
          for (const listeners of targets.values()) for (const fn of Array.from(listeners)) fn(entry)
        }
      }
    })
    state = { observer, targets }
    resizeRegistries.set(doc, state)
  }
  let listeners = state.targets.get(element)
  if (!listeners) {
    listeners = new Set()
    state.targets.set(element, listeners)
    state.observer.observe(element)
  }
  listeners.add(callback)
  return () => {
    const current = resizeRegistries.get(doc)
    const set = current?.targets.get(element)
    if (!current || !set) return
    set.delete(callback)
    if (!set.size) {
      current.observer.unobserve?.(element)
      current.targets.delete(element)
      if (!current.targets.size) {
        current.observer.disconnect()
        resizeRegistries.delete(doc)
      }
    }
  }
}

type IntersectionState = {
  observer: IntersectionObserver
  targets: Map<Element, Set<IntersectionCallback>>
}

const intersectionRegistries = new WeakMap<Document, Map<string, Map<Element | null, IntersectionState>>>()

export function observeElementIntersection(
  element: Element,
  root: Element | null,
  rootMargin: string,
  callback: IntersectionCallback,
): () => void {
  const doc = element.ownerDocument
  const win = doc.defaultView
  if (!win?.IntersectionObserver) return () => {}
  let byMargin = intersectionRegistries.get(doc)
  if (!byMargin) { byMargin = new Map(); intersectionRegistries.set(doc, byMargin) }
  let byRoot = byMargin.get(rootMargin)
  if (!byRoot) { byRoot = new Map(); byMargin.set(rootMargin, byRoot) }
  let state = byRoot.get(root)
  if (!state) {
    const targets = new Map<Element, Set<IntersectionCallback>>()
    const observer = new win.IntersectionObserver(entries => {
      for (const entry of entries ?? []) {
        if (entry?.target) {
          const listeners = targets.get(entry.target)
          if (listeners) for (const fn of Array.from(listeners)) fn(entry)
        } else {
          for (const listeners of targets.values()) for (const fn of Array.from(listeners)) fn(entry)
        }
      }
    }, { root, rootMargin })
    state = { observer, targets }
    byRoot.set(root, state)
  }
  let listeners = state.targets.get(element)
  if (!listeners) {
    listeners = new Set()
    state.targets.set(element, listeners)
    state.observer.observe(element)
  }
  listeners.add(callback)
  return () => {
    const set = state!.targets.get(element)
    if (!set) return
    set.delete(callback)
    if (!set.size) {
      state!.observer.unobserve?.(element)
      state!.targets.delete(element)
      if (!state!.targets.size) {
        state!.observer.disconnect()
        byRoot!.delete(root)
        if (!byRoot!.size) byMargin!.delete(rootMargin)
        if (!byMargin!.size) intersectionRegistries.delete(doc)
      }
    }
  }
}

function createSharedEventRegistry(
  attach: (doc: Document, fire: () => void) => (() => void) | undefined,
) {
  const registries = new WeakMap<Document, { listeners: Set<VoidCallback>; detach: () => void }>()
  return (doc: Document, callback: VoidCallback): () => void => {
    let state = registries.get(doc)
    if (!state) {
      const listeners = new Set<VoidCallback>()
      const fire = () => { for (const fn of Array.from(listeners)) fn() }
      const detach = attach(doc, fire)
      if (!detach) return () => {}
      state = { listeners, detach }
      registries.set(doc, state)
    }
    state.listeners.add(callback)
    return () => {
      const current = registries.get(doc)
      if (!current) return
      current.listeners.delete(callback)
      if (!current.listeners.size) {
        current.detach()
        registries.delete(doc)
      }
    }
  }
}

export const observeWindowResize = createSharedEventRegistry((doc, fire) => {
  const win = doc.defaultView
  if (!win) return undefined
  win.addEventListener('resize', fire)
  return () => win.removeEventListener('resize', fire)
})

export const observeDocumentFonts = createSharedEventRegistry((doc, fire) => {
  const fonts = doc.fonts
  if (!fonts?.addEventListener) return undefined
  fonts.addEventListener('loadingdone', fire)
  return () => fonts.removeEventListener('loadingdone', fire)
})

export const observeDocumentPointerUp = createSharedEventRegistry((doc, fire) => {
  doc.addEventListener('pointerup', fire, true)
  return () => doc.removeEventListener('pointerup', fire, true)
})

export const RESIZE_SETTLE_MS = 200

type ResizeGateState = {
  active: boolean
  deadline: number
  timer: number
  settled: Set<VoidCallback>
  stopPointerUp?: () => void
}

const resizeGates = new WeakMap<Document, ResizeGateState>()

function getResizeGate(doc: Document): ResizeGateState {
  let state = resizeGates.get(doc)
  if (!state) {
    state = { active: false, deadline: 0, timer: 0, settled: new Set() }
    resizeGates.set(doc, state)
  }
  return state
}

function finishResizeGate(doc: Document, state: ResizeGateState) {
  const win = doc.defaultView
  if (win && state.timer) {
    win.clearTimeout(state.timer)
    state.timer = 0
  }
  state.stopPointerUp?.()
  state.stopPointerUp = undefined
  if (!state.active) return
  state.active = false
  state.deadline = 0
  doc.documentElement?.classList?.remove('blo-resizing')
  for (const fn of Array.from(state.settled)) fn()
}

/** True while this document's window or an editor pane is actively changing width. */
export function isViewportResizing(doc: Document | null | undefined): boolean {
  return !!doc && !!resizeGates.get(doc)?.active
}

/**
 * Enter or extend the document-wide resize gate. While active, non-essential
 * layout observers defer DOM writes until width stabilizes.
 */
export function markViewportResizing(doc: Document, settleMs = RESIZE_SETTLE_MS): void {
  const win = doc.defaultView
  if (!win) return
  const state = getResizeGate(doc)
  const now = win.performance?.now?.() ?? Date.now()
  state.deadline = Math.max(state.deadline, now + settleMs)
  if (!state.active) {
    state.active = true
    doc.documentElement?.classList?.add('blo-resizing')
    state.stopPointerUp = observeDocumentPointerUp(doc, () => {
      if (!state.active) return
      const releaseNow = win.performance?.now?.() ?? Date.now()
      state.deadline = Math.min(state.deadline, releaseNow + 32)
      if (state.timer) win.clearTimeout(state.timer)
      state.timer = win.setTimeout(() => checkSettle(), 32)
    })
  }
  const checkSettle = () => {
    state.timer = 0
    const currentNow = win.performance?.now?.() ?? Date.now()
    const remaining = state.deadline - currentNow
    if (remaining > 4) {
      state.timer = win.setTimeout(checkSettle, remaining)
      return
    }
    finishResizeGate(doc, state)
  }
  if (state.timer) win.clearTimeout(state.timer)
  state.timer = win.setTimeout(checkSettle, Math.max(16, state.deadline - now))
}

/** Run a callback once active viewport/pane resizing settles. */
export function observeResizeSettled(doc: Document, callback: VoidCallback): () => void {
  const state = getResizeGate(doc)
  state.settled.add(callback)
  return () => {
    state.settled.delete(callback)
  }
}

/**
 * Watch an editor view container for horizontal width changes (window resize,
 * sidebar toggle, split drag) and drive the shared document resize gate.
 */
export function trackEditorResize(container: HTMLElement): () => void {
  const doc = container.ownerDocument
  const win = doc?.defaultView
  if (!doc || !win) return () => {}
  let lastContainerWidth = Math.round(container.clientWidth)
  let lastWindowWidth = win.innerWidth
  const stopContainer = observeElementResize(container, entry => {
    const width = Math.round(entry?.contentRect?.width ?? container.clientWidth)
    if (width <= 0) return
    if (lastContainerWidth === 0) { lastContainerWidth = width; return }
    if (width !== lastContainerWidth) {
      lastContainerWidth = width
      markViewportResizing(doc)
    }
  }, doc)
  const stopWindow = observeWindowResize(doc, () => {
    if (win.innerWidth === lastWindowWidth) return
    lastWindowWidth = win.innerWidth
    markViewportResizing(doc)
  })
  return () => {
    stopContainer()
    stopWindow()
  }
}
