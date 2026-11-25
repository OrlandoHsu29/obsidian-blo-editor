import { App, Component, Notice, Plugin, TFile, ItemView, WorkspaceLeaf, setIcon, addIcon, removeIcon } from 'obsidian'
import type { Hotkey } from 'obsidian'
import { ui } from './wysimark/utils/translations'
import { DrawingSaveAsModal, DRAWING_SAVE_AS_ICON, DRAWING_SAVE_AS_SVG, DrawingReference, copyDrawingReference } from './drawing-save-as'
import { matchesHotkey } from './editor-hotkeys'

type DrawingCanvas = {
  getAppState(): { width: number; height: number; isLoading?: boolean; scrollX: number; scrollY: number; zoom: { value: number } }
  getSceneElements(): readonly unknown[]
  zoomToFit?: (elements: readonly unknown[], maxZoom: number | undefined, padding: number) => void
}
type DrawingView = ItemView & {
  file?: TFile
  forceSave?: () => Promise<void>
  excalidrawAPI?: DrawingCanvas
  plugin?: { settings?: { zoomToFitMaxLevel?: number } }
  gotoFullscreen?: () => void
  exitFullscreen?: () => void
  isFullscreen?: () => boolean
}
type ReturnSession = {
  leaf: WorkspaceLeaf; view: DrawingView; file: TFile
  source: WorkspaceLeaf; sourceFile: TFile; sourceType: string; sourceState: Record<string, unknown>
  bar: HTMLElement; button: HTMLButtonElement; returning: boolean; dispose: () => void
  requestFullscreen: (pane: Element | null) => void
  reference?: DrawingReference
}
const navigations = new WeakMap<App, DrawingNavigation>()
const fullscreenCommand = 'obsidian-excalidraw-plugin:fullscreen'
const fullscreenPending = 'blo-drawing-fullscreen-pending'
const fullscreenMask = 'blo-drawing-fullscreen-mask'
const fullscreenSettleMs = 150

class DrawingNavigation extends Component {
  private sessions = new Map<WorkspaceLeaf, ReturnSession>()
  private disposed = false
  constructor(private app: App) { super() }

  onload() {
    this.registerEvent(this.app.workspace.on('layout-change', () => this.refresh()))
    this.registerEvent(this.app.workspace.on('file-open', () => this.refresh()))
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.refresh()))
  }
  onunload() {
    this.disposed = true
    for (const session of this.sessions.values()) session.dispose()
    this.sessions.clear()
    navigations.delete(this.app)
  }
  private refresh() {
    const leaves = this.app.workspace.getLeavesOfType('excalidraw')
    for (const [leaf, session] of this.sessions) {
      if (!leaves.includes(leaf) || leaf.view !== session.view || session.view.file !== session.file) {
        session.dispose(); this.sessions.delete(leaf)
      } else {
        session.view.contentEl.addClass('blo-drawing-return-layout')
        if (!session.view.contentEl.contains(session.bar)) session.view.contentEl.prepend(session.bar)
      }
    }
  }
  async open(file: TFile, source: WorkspaceLeaf, sourceFile: TFile, reference?: DrawingReference, fullscreen = false): Promise<void> {
    this.refresh()
    const previous = Array.from(this.sessions.values()).find(session => session.file === file && session.source === source && session.sourceFile === sourceFile)
    const sourceType = source.view.getViewType(), sourceState = source.view.getState()
    // Own a dedicated tab; returning must never close an independently opened drawing.
    if (!previous) this.app.workspace.setActiveLeaf(source, { focus: false })
    const leaf = previous?.leaf ?? this.app.workspace.getLeaf('tab')
    const pending = fullscreen ? leaf.view.containerEl.closest('.workspace-leaf') : null
    pending?.classList.add(fullscreenMask, fullscreenPending)
    let scheduled = false
    try {
      if (!previous) await leaf.setViewState({ type: 'excalidraw', state: { file: file.path }, active: true })
      await this.app.workspace.revealLeaf(leaf)
      if (this.disposed) return
      const view = leaf.view as DrawingView
      if (view.getViewType() !== 'excalidraw' || view.file !== file) return
      const session = previous ?? this.attach(leaf, view, file, source, sourceFile, sourceType, sourceState)
      session.reference?.path.unref()
      session.reference = copyDrawingReference(reference)
      this.app.workspace.setActiveLeaf(leaf, { focus: true })
      if (fullscreen) {
        session.requestFullscreen(pending)
        scheduled = true
      }
    } finally {
      if (!scheduled) pending?.classList.remove(fullscreenMask, fullscreenPending)
    }
  }
  private attach(leaf: WorkspaceLeaf, view: DrawingView, file: TFile, source: WorkspaceLeaf, sourceFile: TFile,
    sourceType: string, sourceState: Record<string, unknown>): ReturnSession {
    const bar = view.contentEl.ownerDocument.createElement('div')
    bar.className = 'blo-drawing-return-bar'
    const button = bar.createEl('button', { attr: { type: 'button', 'aria-label': ui('返回笔记') } })
    setIcon(button.createSpan(), 'arrow-left')
    button.createSpan({ text: ui('返回笔记') })
    const click = () => { void this.returnToSource(session) }
    const saveAs = view.addAction(DRAWING_SAVE_AS_ICON, ui('画板另存为'), () => new DrawingSaveAsModal(this.app, file, session.reference).open())
    const positionSaveAs = () => {
      const save = view.containerEl.querySelector('.view-actions .lucide-save')?.closest<HTMLElement>('.view-action')
      if (save && save.previousElementSibling !== saveAs) save.before(saveAs)
    }
    // Excalidraw adds its header actions asynchronously after opening the view.
    const actionObserver = new MutationObserver(positionSaveAs)
    const header = saveAs.closest('.view-header') || saveAs.parentElement
    if (header) actionObserver.observe(header, { childList: true, subtree: true })
    positionSaveAs()
    // Excalidraw rebuilds its content after the view first opens.
    const observer = new MutationObserver(() => {
      if (this.disposed || leaf.view !== view || view.file !== file) return
      view.contentEl.addClass('blo-drawing-return-layout')
      if (!view.contentEl.contains(bar)) view.contentEl.prepend(bar)
    })
    const win = view.contentEl.ownerDocument.defaultView
    const drawingPane = view.containerEl.closest('.workspace-leaf')
    let fullscreenFrame = 0
    let pendingPane: Element | null = null
    const finishFullscreen = () => {
      win?.cancelAnimationFrame(fullscreenFrame)
      pendingPane?.classList.remove(fullscreenPending)
      pendingPane = null
    }
    const isCurrentDrawing = () => !this.disposed && leaf.view === view && view.file === file && this.app.workspace.activeLeaf === leaf
    const requestFullscreen = (pane: Element | null) => {
      finishFullscreen()
      pendingPane = pane
      if (!win || !view.gotoFullscreen || view.isFullscreen?.()) { finishFullscreen(); return }
      pendingPane?.classList.add(fullscreenPending)
      const deadline = win.performance.now() + 5000
      const waitForFrame = (callback: () => void) => {
        if (win.performance.now() < deadline) fullscreenFrame = win.requestAnimationFrame(callback)
        else finishFullscreen()
      }
      const fullscreenError = (error: unknown) => {
        finishFullscreen()
        console.warn('Blo Editor: could not prepare drawing fullscreen', error)
      }
      let previousViewport: ReturnType<DrawingCanvas['getAppState']> | undefined
      let settledSince = 0
      const fitWhenReady = () => {
        if (!isCurrentDrawing() || !view.isFullscreen?.()) { finishFullscreen(); return }
        const canvas = view.excalidrawAPI
        if (!canvas?.zoomToFit) { finishFullscreen(); return }
        try {
          const viewport = canvas.getAppState()
          const { width, height, isLoading } = viewport
          const bounds = view.contentEl.getBoundingClientRect()
          // Wait for the canvas to measure the expanded pane before fitting the scene.
          if (isLoading || !width || !height || Math.abs(width - bounds.width) > 4 || Math.abs(height - bounds.height) > 4) {
            previousViewport = undefined
            waitForFrame(fitWhenReady)
            return
          }
          const elements = canvas.getSceneElements()
          if (!elements.length) { finishFullscreen(); return }
          const now = win.performance.now()
          // Excalidraw can refit after its deferred text and container measurements.
          if (previousViewport?.width !== width || previousViewport.height !== height ||
              previousViewport.zoom.value !== viewport.zoom.value || previousViewport.scrollX !== viewport.scrollX ||
              previousViewport.scrollY !== viewport.scrollY) {
            previousViewport = viewport
            settledSince = now
          }
          if (now - settledSince < fullscreenSettleMs && now < deadline) {
            waitForFrame(fitWhenReady)
            return
          }
          // Excalidraw's padding fraction is split across opposite edges.
          const padding = Math.min(.45, Math.max(.24, 176 / Math.min(width, height)))
          canvas.zoomToFit(elements, view.plugin?.settings?.zoomToFitMaxLevel, padding)
          // The zoom updates React state. Leave a frame for the canvas to repaint before revealing it.
          fullscreenFrame = win.requestAnimationFrame(() => {
            fullscreenFrame = win.requestAnimationFrame(finishFullscreen)
          })
        } catch (error) { fullscreenError(error) }
      }
      const enterWhenReady = () => {
        if (!isCurrentDrawing() || view.isFullscreen?.()) { finishFullscreen(); return }
        if (view.excalidrawAPI) {
          try {
            view.gotoFullscreen?.()
            fullscreenFrame = win.requestAnimationFrame(fitWhenReady)
          }
          catch (error) { fullscreenError(error) }
        } else {
          // The view and its DOM can exist before Excalidraw initializes the canvas API.
          waitForFrame(enterWhenReady)
        }
      }
      enterWhenReady()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || this.app.workspace.activeLeaf !== leaf || !view.isFullscreen?.()) return
      if ((event.target as HTMLElement | null)?.closest?.('.modal-container')) return
      const manager = (this.app as App & { hotkeyManager?: {
        getHotkeys(id: string): Hotkey[] | undefined
        getDefaultHotkeys(id: string): Hotkey[] | undefined
      } }).hotkeyManager
      const escape = event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
      const hotkeys = manager?.getHotkeys(fullscreenCommand) ?? manager?.getDefaultHotkeys(fullscreenCommand)
      if (!escape && !hotkeys?.some(key => matchesHotkey(event, key))) return
      event.preventDefault()
      event.stopImmediatePropagation()
      click()
    }
    const session: ReturnSession = { leaf, view, file, source, sourceFile, sourceType, sourceState, bar, button, returning: false,
      requestFullscreen,
      dispose: () => { session.reference?.path.unref(); finishFullscreen(); drawingPane?.classList.remove(fullscreenMask); win?.removeEventListener('keydown', keydown, true); observer.disconnect(); actionObserver.disconnect(); button.removeEventListener('click', click); saveAs.remove(); bar.remove(); view.contentEl.removeClass('blo-drawing-return-layout') } }
    button.addEventListener('click', click)
    win?.addEventListener('keydown', keydown, true)
    view.contentEl.addClass('blo-drawing-return-layout')
    view.contentEl.prepend(bar)
    observer.observe(view.contentEl, { childList: true })
    this.sessions.set(leaf, session)
    return session
  }
  private async returnToSource(session: ReturnSession): Promise<void> {
    if (session.returning || this.disposed) return
    session.returning = true; session.button.disabled = true
    try {
      if (session.leaf.view !== session.view || session.view.file !== session.file || !session.view.forceSave) throw new Error('Drawing view changed')
      await session.view.forceSave()
      if (this.disposed) return
      if (this.app.vault.getAbstractFileByPath(session.sourceFile.path) !== session.sourceFile) throw new Error('Source note no longer exists')
      if (this.app.workspace.activeLeaf === session.leaf && session.view.isFullscreen?.()) session.view.exitFullscreen?.()
      let source = session.source
      const candidates = this.app.workspace.getLeavesOfType(session.sourceType)
      if (!candidates.includes(source) || source.getViewState().state?.file !== session.sourceFile.path) {
        source = candidates.find(leaf => leaf.getViewState().state?.file === session.sourceFile.path) ?? this.app.workspace.getLeaf('tab')
        if (source.getViewState().state?.file !== session.sourceFile.path) await source.setViewState({
          type: session.sourceType, state: { ...session.sourceState, file: session.sourceFile.path }, active: true,
        })
      }
      await this.app.workspace.revealLeaf(source)
      this.app.workspace.setActiveLeaf(source, { focus: true })
      session.dispose(); this.sessions.delete(session.leaf)
      // Do not close the tab if the user repurposed it while saving.
      if (session.leaf.view === session.view && session.view.file === session.file) session.leaf.detach()
    } catch (error) {
      console.error('Blo Editor: could not return from drawing', error)
      new Notice(ui('无法返回笔记，画板仍保留打开'))
    } finally { session.returning = false; session.button.disabled = false }
  }
}

export function installDrawingNavigation(plugin: Plugin): void {
  addIcon(DRAWING_SAVE_AS_ICON, DRAWING_SAVE_AS_SVG)
  plugin.register(() => removeIcon(DRAWING_SAVE_AS_ICON))
  const navigation = new DrawingNavigation(plugin.app)
  navigations.set(plugin.app, navigation)
  plugin.addChild(navigation)
}

export async function openEmbeddedDrawing(app: App, file: TFile, source: WorkspaceLeaf, sourceFile: TFile, reference?: DrawingReference, fullscreen = false): Promise<boolean> {
  const navigation = navigations.get(app)
  if (!navigation) return false
  await navigation.open(file, source, sourceFile, reference, fullscreen)
  return true
}
