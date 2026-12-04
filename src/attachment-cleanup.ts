import { App, Notice, TFile } from 'obsidian'
import { Descendant, Editor, Element, Node } from 'slate'
import { isDrawingFile } from './drawings'
import { ui } from './wysimark/utils/translations'
import type { EditorSettings } from './settings'
import { isNativeAttachmentPath, resolveAttachment } from './attachments'
import { loadAttachmentTrashStore, saveAttachmentTrashStore } from './attachment-trash-store'
import type { PersistedRemoval } from './attachment-trash-store'

const BLO_VIEW_TYPE = 'blo-view'
const MEDIA_EXTENSIONS = new Set([
  'avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp',
  'mp3', 'wav', 'm4a', 'ogg', 'oga', 'opus', 'flac', 'aac',
  'mp4', 'webm', 'ogv', 'mov', 'mkv', '3gp', 'pdf',
])

/** Cut-and-paste grace period after the source note closes (undo history is gone). */
export const CUT_GRACE_MS = 10 * 60 * 1000
/** Low-frequency periodic sweep; no-op when there are no candidates. */
const GC_INTERVAL_MS = 5 * 60 * 1000
/** Delay on startup so Obsidian's metadataCache finishes indexing. */
const GC_START_DELAY_MS = 15_000
/** Wait briefly after any Blo note save so metadataCache.resolvedLinks settles. */
export const METADATA_COOLDOWN_MS = 3_000
const PERSIST_DEBOUNCE_MS = 400

type Candidate = {
  path: string
  sourcePath: string
  removedAt: number
  closedAt: number | null
  /** Restored from a prior Obsidian session whose in-memory undo stack is gone. */
  fromPreviousSession: boolean
}

function imageUrls(nodes: Descendant[]): string[] {
  const urls: string[] = []
  for (const root of nodes) for (const [node] of Node.elements(root)) {
    if ((node.type === 'image-block' || node.type === 'image-inline') && typeof node.url === 'string') {
      urls.push(node.url)
    }
  }
  return urls
}

function removable(app: App, file: TFile, sourcePath: string): boolean {
  return (isDrawingFile(app, file) || MEDIA_EXTENSIONS.has(file.extension.toLowerCase())) &&
    isNativeAttachmentPath(app, file.path, sourcePath)
}

/**
 * Deferred, undo-safe attachment garbage collector.
 *
 * - Never deletes or moves a file while the user is editing or the source note
 *   remains open (so Ctrl+Z always works with zero I/O).
 * - Starts a 10-minute cut/paste grace window once the source note closes.
 * - Persists candidates across Obsidian restarts and initializes on plugin load.
 * - Re-verifies all 4 safety gates synchronously right before trashing each file.
 */
class AttachmentGarbageCollector {
  private readonly candidates = new Map<string, Candidate>()
  private collecting: Promise<void> | null = null
  private writes: Promise<void> = Promise.resolve()
  private interval: number | null = null
  private startTimer: number | null = null
  private persistTimer: number | null = null
  private lastSaveAt = 0
  private disposed = false

  constructor(private readonly app: App, private readonly settings: () => EditorSettings) {
    void this.restore()
    this.interval = window.setInterval(() => void this.collect(), GC_INTERVAL_MS)
  }

  get busy(): boolean {
    return this.candidates.size > 0
  }

  managesAttachments(): boolean {
    return this.settings().attachmentMode !== 'native'
  }

  /** Record files whose reference disappeared; never delete on edit. */
  removed(urls: string[], sourcePath: string): void {
    if (this.disposed || !this.managesAttachments()) return
    const now = Date.now()
    let changed = false
    for (const url of new Set(urls)) {
      const file = resolveAttachment(this.app, url, sourcePath)
      if (!file || !removable(this.app, file, sourcePath)) continue
      const existing = this.candidates.get(file.path)
      if (existing) {
        existing.sourcePath = sourcePath
        existing.removedAt = now
        existing.closedAt = null
        existing.fromPreviousSession = false
      } else {
        this.candidates.set(file.path, {
          path: file.path,
          sourcePath,
          removedAt: now,
          closedAt: null,
          fromPreviousSession: false,
        })
      }
      changed = true
    }
    if (changed) this.schedulePersist()
  }

  /** A returning reference (undo or paste) immediately cancels its GC candidate. */
  inserted(urls: string[], sourcePath: string): void {
    if (this.disposed || !this.candidates.size) return
    let changed = false
    for (const url of new Set(urls)) {
      const file = resolveAttachment(this.app, url, sourcePath)
      if (file && this.candidates.delete(file.path)) changed = true
    }
    if (changed) this.schedulePersist()
  }

  /** Direct path cancellation used by cross-note paste rebasing. */
  cancelPath(path: string): void {
    if (this.disposed || !path) return
    if (this.candidates.delete(path)) this.schedulePersist()
  }

  /** Note saved; hold off trusting metadataCache until it settles. */
  noteSaved(): void {
    this.lastSaveAt = Date.now()
  }

  /** Start the cut/paste grace window when the source note closes. */
  noteClosed(sourcePath: string): void {
    this.lastSaveAt = Date.now()
    if (this.disposed || !this.candidates.size || this.sourceOpen(sourcePath)) return
    const now = Date.now()
    let changed = false
    for (const candidate of this.candidates.values()) {
      if (candidate.sourcePath === sourcePath && candidate.closedAt === null) {
        candidate.closedAt = now
        changed = true
      }
    }
    if (changed) this.flushPersist()
  }

  /** Single-flight GC sweep; safe to call from timers, startup, or tests. */
  collect(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (this.collecting) return this.collecting
    this.collecting = this.runCollect().finally(() => { this.collecting = null })
    return this.collecting
  }

  private async runCollect(): Promise<void> {
    if (this.disposed || !this.managesAttachments() || !this.candidates.size) return
    if (Date.now() - this.lastSaveAt < METADATA_COOLDOWN_MS) return

    let changed = false
    for (const [path, candidate] of [...this.candidates]) {
      if (this.disposed || !this.managesAttachments()) break
      if (Date.now() - this.lastSaveAt < METADATA_COOLDOWN_MS) break

      // Gate 1: file still exists and belongs to the managed attachment folder.
      const file = this.app.vault.getAbstractFileByPath(path)
      if (!(file instanceof TFile) || !removable(this.app, file, candidate.sourcePath)) {
        this.candidates.delete(path)
        changed = true
        continue
      }

      // Gate 2: never delete while the source note from this session is still open.
      const now = Date.now()
      if (!candidate.fromPreviousSession) {
        if (this.sourceOpen(candidate.sourcePath)) {
          if (candidate.closedAt !== null) {
            candidate.closedAt = null
            changed = true
          }
          continue
        }
        if (candidate.closedAt === null) {
          candidate.closedAt = now
          changed = true
          continue
        }
      }

      const graceStart = candidate.closedAt ?? candidate.removedAt
      if (now - graceStart < CUT_GRACE_MS) continue

      // Gate 3 & 4: check all live Blo editors AND Obsidian's vault metadataCache.
      if (this.referenced(file)) {
        this.candidates.delete(path)
        changed = true
        continue
      }

      try {
        const trashFile = this.app.fileManager?.trashFile
        if (trashFile) await trashFile.call(this.app.fileManager, file)
        else await this.app.vault.trash(file, false)
        this.candidates.delete(path)
        changed = true
        this.flushPersist()
      } catch (error) {
        console.error('Blo Editor: attachment cleanup failed', error)
        new Notice(ui('无法删除附件，请检查文件是否被占用'))
      }
    }

    if (changed) this.flushPersist()
  }

  dispose(): void {
    if (this.disposed) return
    if (this.interval !== null) window.clearInterval(this.interval)
    if (this.startTimer !== null) window.clearTimeout(this.startTimer)
    if (this.persistTimer !== null) window.clearTimeout(this.persistTimer)
    this.interval = null
    this.startTimer = null
    this.persistTimer = null
    // Flush final candidate snapshot BEFORE marking disposed.
    this.writeSnapshot(this.snapshot())
    this.disposed = true
    this.candidates.clear()
  }

  private sourceOpen(sourcePath: string): boolean {
    let open = false
    this.app.workspace.iterateAllLeaves(leaf => {
      if (open || leaf.view.getViewType() !== BLO_VIEW_TYPE) return
      const view = leaf.view as unknown as { currentFile?: TFile | null }
      if (view.currentFile?.path === sourcePath) open = true
    })
    return open
  }

  private referenced(file: TFile): boolean {
    let referenced = false
    this.app.workspace.iterateAllLeaves(leaf => {
      if (referenced || leaf.view.getViewType() !== BLO_VIEW_TYPE) return
      const view = leaf.view as unknown as { editor?: Editor | null; currentFile?: TFile | null }
      if (!view.editor || !view.currentFile) return
      if (this.present(file, view.editor, view.currentFile.path)) referenced = true
    })
    if (referenced) return true
    const links = this.app.metadataCache.resolvedLinks
    for (const path in links) if (links[path][file.path]) return true
    return false
  }

  private present(file: TFile, editor: Editor, sourcePath: string): boolean {
    return imageUrls(editor.children).some(url => resolveAttachment(this.app, url, sourcePath)?.path === file.path)
  }

  private schedulePersist(): void {
    if (this.disposed) return
    if (this.persistTimer !== null) window.clearTimeout(this.persistTimer)
    this.persistTimer = window.setTimeout(() => {
      this.persistTimer = null
      this.flushPersist()
    }, PERSIST_DEBOUNCE_MS)
  }

  private flushPersist(): void {
    if (this.disposed) return
    if (this.persistTimer !== null) {
      window.clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    this.writeSnapshot(this.snapshot())
  }

  private writeSnapshot(records: PersistedRemoval[]): void {
    this.writes = this.writes.then(() => saveAttachmentTrashStore(this.app, records))
  }

  private snapshot(): PersistedRemoval[] {
    return [...this.candidates.values()].map(candidate => ({
      path: candidate.path,
      sourcePath: candidate.sourcePath,
      removedAt: candidate.removedAt,
      closedAt: candidate.closedAt,
    }))
  }

  private async restore(): Promise<void> {
    const records = await loadAttachmentTrashStore(this.app)
    if (this.disposed || !records.length) return
    let pruned = false
    for (const record of records) {
      const file = this.app.vault.getAbstractFileByPath(record.path)
      if (!(file instanceof TFile)) {
        pruned = true
        continue
      }
      if (this.candidates.has(record.path)) continue
      this.candidates.set(record.path, {
        path: record.path,
        sourcePath: record.sourcePath,
        removedAt: record.removedAt,
        // After an Obsidian restart, prior undo history is gone; count grace from closedAt or removedAt.
        closedAt: record.closedAt ?? record.removedAt,
        fromPreviousSession: true,
      })
    }
    if (pruned) this.flushPersist()
    if (this.candidates.size) {
      this.startTimer = window.setTimeout(() => {
        this.startTimer = null
        void this.collect()
      }, GC_START_DELAY_MS)
    }
  }
}

const collectors = new WeakMap<App, AttachmentGarbageCollector>()

function collector(app: App, settings: () => EditorSettings): AttachmentGarbageCollector {
  let current = collectors.get(app)
  if (!current) collectors.set(app, current = new AttachmentGarbageCollector(app, settings))
  return current
}

/** Initialize the background collector on plugin startup (after layout is ready). */
export function startAttachmentCleanup(app: App, settings: () => EditorSettings): void {
  collector(app, settings)
}

export function notifyAttachmentNoteSaved(app: App): void {
  collectors.get(app)?.noteSaved()
}

export function notifyAttachmentNoteClosed(app: App, sourcePath: string): void {
  collectors.get(app)?.noteClosed(sourcePath)
}

export function cancelAttachmentCleanup(app: App, path: string): void {
  collectors.get(app)?.cancelPath(path)
}

export async function collectAttachmentGarbage(app: App): Promise<void> {
  await collectors.get(app)?.collect()
}

export function disposeAttachmentCleanup(app: App): void {
  collectors.get(app)?.dispose()
  collectors.delete(app)
}

/** Observe reference removals and returns; never delete files on edit. */
export function watchAttachments(app: App, source: TFile, editor: Editor, settings: () => EditorSettings): () => void {
  const gc = collector(app, settings)
  const apply = editor.apply
  const wrapped: Editor['apply'] = operation => {
    if (editor.wysimark.readOnly || (operation.type !== 'remove_node' && operation.type !== 'insert_node') ||
      !Element.isElement(operation.node) || (!gc.busy && !gc.managesAttachments())) {
      apply(operation)
      return
    }
    const node = operation.type === 'remove_node' && Node.has(editor, operation.path)
      ? Node.get(editor, operation.path)
      : operation.node
    const urls = imageUrls([node as Descendant])
    apply(operation)
    if (!urls.length) return
    if (operation.type === 'remove_node') gc.removed(urls, source.path)
    else gc.inserted(urls, source.path)
  }
  editor.apply = wrapped
  return () => {
    if (editor.apply === wrapped) editor.apply = apply
  }
}
