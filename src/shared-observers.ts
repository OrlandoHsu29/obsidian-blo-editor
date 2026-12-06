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
