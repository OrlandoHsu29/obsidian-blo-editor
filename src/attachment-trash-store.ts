import { App, normalizePath } from 'obsidian'

export type PersistedRemoval = {
  path: string
  sourcePath: string
  removedAt: number
  closedAt: number | null
}

const directories = new WeakMap<App, string>()

/** The store lives beside the plugin's data.json, so it follows the vault. */
export function configureAttachmentTrashStore(app: App, directory: string | undefined): void {
  if (directory) directories.set(app, directory)
  else directories.delete(app)
}

function storePath(app: App): string | undefined {
  const directory = directories.get(app)
  return directory ? normalizePath(`${directory}/attachment-trash.json`) : undefined
}

function normalizeRecord(value: unknown): PersistedRemoval | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.path !== 'string' || !record.path || typeof record.sourcePath !== 'string') return null
  if (typeof record.removedAt === 'number' && Number.isFinite(record.removedAt)) {
    const closedAt = record.closedAt === null ? null
      : typeof record.closedAt === 'number' && Number.isFinite(record.closedAt) ? record.closedAt : null
    return { path: record.path, sourcePath: record.sourcePath, removedAt: record.removedAt, closedAt }
  }
  // Migrate v1 records that stored expiresAt only.
  if (typeof record.expiresAt === 'number' && Number.isFinite(record.expiresAt)) {
    return { path: record.path, sourcePath: record.sourcePath, removedAt: record.expiresAt, closedAt: record.expiresAt }
  }
  return null
}

export async function loadAttachmentTrashStore(app: App): Promise<PersistedRemoval[]> {
  const path = storePath(app)
  if (!path) return []
  try {
    const adapter = app.vault.adapter
    if (!await adapter.exists(path)) return []
    const parsed = JSON.parse(await adapter.read(path)) as { records?: unknown }
    if (!Array.isArray(parsed?.records)) return []
    return parsed.records.map(normalizeRecord).filter((item): item is PersistedRemoval => item !== null)
  } catch (error) {
    console.error('Blo Editor: could not read pending attachment deletions', error)
    return []
  }
}

export function saveAttachmentTrashStore(app: App, records: PersistedRemoval[]): Promise<void> {
  const path = storePath(app)
  if (!path) return Promise.resolve()
  return app.vault.adapter.write(path, JSON.stringify({ version: 2, records }))
    .catch(error => console.error('Blo Editor: could not save pending attachment deletions', error))
}
