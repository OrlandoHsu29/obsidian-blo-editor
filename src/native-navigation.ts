import { MarkdownView, WorkspaceLeaf } from 'obsidian'

type PendingNavigation = {
  path?: string
  state: unknown
  time: number
}

/** Obsidian applies a navigation eState to the native Markdown view, then this
 * plugin replaces that view with Blo. Remember the state briefly so the
 * replacement can perform the same jump instead of starting at the top. */
const pending = new WeakMap<WorkspaceLeaf, PendingNavigation>()
const MAX_AGE = 30000

let installed: { original: WorkspaceLeaf['setEphemeralState']; wrapped: WorkspaceLeaf['setEphemeralState'] } | null = null

function navigates(state: unknown): boolean {
  if (!state || typeof state !== 'object') return false
  const value = state as { match?: unknown; propertyMatches?: unknown; subpath?: unknown; line?: unknown }
  return !!value.match || !!value.propertyMatches || typeof value.subpath === 'string' || typeof value.line === 'number'
}

export function installNativeNavigationBridge(): void {
  if (installed) return
  const prototype = WorkspaceLeaf.prototype
  const original = prototype.setEphemeralState
  const wrapped = function (this: WorkspaceLeaf, state: unknown) {
    if (this.view instanceof MarkdownView && navigates(state)) {
      pending.set(this, { path: this.view.file?.path, state, time: Date.now() })
    }
    return original.call(this, state)
  } as WorkspaceLeaf['setEphemeralState']
  try {
    prototype.setEphemeralState = wrapped
    installed = { original, wrapped }
  } catch (error) {
    console.error('Blo Editor: could not observe native view navigation', error)
  }
}

export function disposeNativeNavigationBridge(): void {
  if (!installed) return
  const prototype = WorkspaceLeaf.prototype
  if (prototype.setEphemeralState === installed.wrapped) prototype.setEphemeralState = installed.original
  installed = null
}

/** Consume the state only when it belongs to the note the replacement opens. */
export function takeNativeNavigation(leaf: WorkspaceLeaf, path: string): unknown {
  const entry = pending.get(leaf)
  if (!entry) return undefined
  if (entry.path !== path || Date.now() - entry.time > MAX_AGE) {
    pending.delete(leaf)
    return undefined
  }
  pending.delete(leaf)
  return entry.state
}
