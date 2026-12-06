type Chunk = { height?: number; skipped: boolean }
const registries = new WeakMap<Document, ReturnType<typeof createChunkVisibilityRegistry>>()

/** Preserve real geometry while Chromium skips offscreen layout and painting.
 * No scroll handler, reveal queue, or Slate node unmounting.
 */
export function createChunkVisibilityRegistry(doc: Document) {
  const chunks = new Map<HTMLElement, Chunk>()
  const deferred = new Set<HTMLElement>()
  const writeHeight = (root: HTMLElement, height: number) => {
    root.style.setProperty('--blo-chunk-height', height + 'px')
    root.dataset.bloChunkMeasured = 'true'
  }
  const flushDeferred = () => {
    if (!deferred.size) return
    for (const root of deferred) {
      const chunk = chunks.get(root)
      if (chunk && !chunk.skipped && chunk.height !== undefined) writeHeight(root, chunk.height)
    }
    deferred.clear()
  }
  const foldTransitioning = () => !!doc.documentElement?.classList?.contains('blo-fold-transitioning')
  const observer = new doc.defaultView!.ResizeObserver(entries => {
    const deferring = foldTransitioning()
    for (const { target, contentRect } of entries) {
      const root = target as HTMLElement, chunk = chunks.get(root)
      if (!chunk || chunk.skipped || contentRect.width <= 0 || chunk.height === contentRect.height) continue
      chunk.height = contentRect.height
      if (deferring) deferred.add(root)
      else writeHeight(root, chunk.height)
    }
  })
  const visibility = (event: Event) => {
    const root = event.currentTarget as HTMLElement, chunk = chunks.get(root)
    if (chunk) chunk.skipped = (event as Event & { skipped: boolean }).skipped
  }
  let listeningFoldEnd = false
  return {
    add(root: HTMLElement) {
      if (!listeningFoldEnd && typeof doc.addEventListener === 'function') {
        listeningFoldEnd = true
        doc.addEventListener('blo-fold-transition-end', flushDeferred)
      }
      chunks.set(root, { skipped: false })
      observer.observe(root)
      root.addEventListener('contentvisibilityautostatechange', visibility)
      return () => {
        observer.unobserve(root)
        root.removeEventListener('contentvisibilityautostatechange', visibility)
        chunks.delete(root)
        deferred.delete(root)
        if (!chunks.size) {
          observer.disconnect()
          if (listeningFoldEnd) {
            listeningFoldEnd = false
            doc.removeEventListener('blo-fold-transition-end', flushDeferred)
          }
        }
      }
    },
  }
}
export function observeChunkVisibility(root: HTMLElement) {
  const doc = root.ownerDocument
  let registry = registries.get(doc)
  if (!registry) { registry = createChunkVisibilityRegistry(doc); registries.set(doc, registry) }
  return registry.add(root)
}
