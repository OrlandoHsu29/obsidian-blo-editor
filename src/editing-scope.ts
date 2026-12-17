/** Vault-relative scope shared by file opening, restored views and settings. */
export function normalizeEditingFolder(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '')
}
export function isPathInEditingScope(path: string, folder: string): boolean {
  const scope = normalizeEditingFolder(folder)
  return !scope || path.replace(/\\/g, '/').startsWith(scope + '/')
}
/** Detect files opened from outside the vault via Obsidian's external file manager. */
export function isExternalFile(
  file: { path: string; parent?: unknown; getRealPath?: unknown },
  app?: { vault?: { externalFileManager?: { getLoadedFile?: (path: string) => unknown } } },
): boolean {
  if (typeof file.getRealPath === 'function') return true
  const externalManager = app?.vault?.externalFileManager
  if (externalManager && typeof externalManager.getLoadedFile === 'function') {
    return externalManager.getLoadedFile(file.path) === file
  }
  return file.parent === null && file.path.startsWith('file:')
}