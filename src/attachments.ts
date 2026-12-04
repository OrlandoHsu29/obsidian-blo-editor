import { App, TFile, TFolder, normalizePath } from 'obsidian'
import { isWikiEmbedUrl, wikiEmbedSpecFromUrl, wikiLinkTarget } from './wysimark/convert/obsidian-links'

export function normalizeAttachmentFolder(value: string): string {
  const path = value.trim().replace(/\\/g, '/')
  if (/^[a-z]:/i.test(path) || path.startsWith('/') || path.split('/').includes('..')) {
    throw new Error('Attachment folder must be a relative path inside the vault.')
  }
  return path ? normalizePath(path).replace(/^\.\/?$|\/$/g, '') : ''
}

/** Advisory recommendation: a dedicated folder + system trash. */
export const RECOMMENDED_ATTACHMENT_FOLDER = '附件'
export const RECOMMENDED_TRASH_OPTION = 'system'

type VaultWithConfig = {
  getConfig?: (key: string) => unknown
  setConfig?: (key: string, value: unknown) => void
}

function vaultConfig(app: App): VaultWithConfig {
  return app.vault as unknown as VaultWithConfig
}

export function nativeAttachmentSettings(app: App): { folder: string; trash: string } {
  const rawFolder = String(vaultConfig(app).getConfig?.('attachmentFolderPath') ?? '/').trim().replace(/\\/g, '/')
  const folder = rawFolder === '/' ? '' : rawFolder.replace(/^\/+|\/+$/g, '')
  const rawTrash = vaultConfig(app).getConfig?.('trashOption')
  const trash = typeof rawTrash === 'string' && rawTrash.trim() ? rawTrash.trim() : RECOMMENDED_TRASH_OPTION
  return { folder, trash }
}

export function attachmentSettingsMatch(app: App): boolean {
  const { folder, trash } = nativeAttachmentSettings(app)
  return folder === RECOMMENDED_ATTACHMENT_FOLDER && trash === RECOMMENDED_TRASH_OPTION
}

export function applyRecommendedAttachmentSettings(app: App): void {
  vaultConfig(app).setConfig?.('attachmentFolderPath', RECOMMENDED_ATTACHMENT_FOLDER)
  vaultConfig(app).setConfig?.('trashOption', RECOMMENDED_TRASH_OPTION)
}

/** The folder Obsidian itself would use for a new attachment in this note. */
export function nativeAttachmentFolder(app: App, sourcePath: string): string {
  const config = String(vaultConfig(app).getConfig?.('attachmentFolderPath') ?? '/')
    .trim().replace(/\\/g, '/')
  const noteFolder = sourcePath.split('/').slice(0, -1).filter(Boolean).join('/')
  if (!config || config === '/') return ''
  if (config === '.' || config === './') return noteFolder
  if (config.startsWith('./')) {
    const sub = config.slice(2).replace(/^\/+|\/+$/g, '')
    return [noteFolder, sub].filter(Boolean).join('/')
  }
  return config.replace(/^\/+|\/+$/g, '')
}

/** Whether a file lives in the folder Obsidian's attachment setting owns for `sourcePath`. */
export function isNativeAttachmentPath(app: App, path: string, sourcePath: string): boolean {
  const folder = nativeAttachmentFolder(app, sourcePath)
  return folder ? path.startsWith(folder + '/') : !path.includes('/')
}

/** Deterministic target path inside the note's Obsidian attachment folder (for O(1) dedup). */
export function targetAttachmentPath(app: App, filename: string, sourcePath: string): string {
  const folder = nativeAttachmentFolder(app, sourcePath)
  return folder ? normalizePath(`${folder}/${filename}`) : normalizePath(filename)
}

/** Let Obsidian choose the folder and unique name for a new attachment. */
export async function nativeAttachmentPath(app: App, filename: string, sourcePath: string): Promise<string> {
  const path = await app.fileManager.getAvailablePathForAttachment(filename, sourcePath)
  const folder = path.split('/').slice(0, -1).join('/')
  if (folder && !app.vault.getAbstractFileByPath(folder)) {
    try { await app.vault.createFolder(folder) }
    catch (error) {
      if (!(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) throw error
    }
  }
  return path
}

/** Resolve the URL spellings Blo stores (plain paths and wiki embeds) to a vault file. */
export function resolveAttachment(app: App, url: string, sourcePath: string): TFile | null {
  let target = url
  if (isWikiEmbedUrl(url)) target = wikiLinkTarget(wikiEmbedSpecFromUrl(url))
  else {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return null
    try { target = decodeURIComponent(url) } catch { /* Keep literal filenames. */ }
  }
  return app.metadataCache.getFirstLinkpathDest(target.split('#')[0], sourcePath)
}

/** A local Markdown path is the only kind whose relative path changes across folders. */
export function isLocalAttachmentUrl(url: string): boolean {
  return !isWikiEmbedUrl(url) && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)
}

export function attachmentUrlFragment(url: string): string {
  const index = url.indexOf('#')
  return index < 0 ? '' : url.slice(index)
}

export function attachmentFileName(url: string): string {
  let path = url.split('#')[0]
  try { path = decodeURIComponent(path) } catch { /* Keep literal filenames. */ }
  return path.split('/').pop() ?? ''
}

/** A Markdown image URL relative to `sourcePath`, keeping its #srcSize fragment. */
export function relativeAttachmentUrl(sourcePath: string, targetPath: string, fragment = ''): string {
  const from = sourcePath.split('/').slice(0, -1).filter(Boolean)
  const to = targetPath.split('/').filter(Boolean)
  let common = 0
  while (common < from.length && common < to.length && from[common] === to[common]) common++
  const parts = [...Array(from.length - common).fill('..'), ...to.slice(common)]
  return parts.map(part => part === '..' ? part : encodeURIComponent(part)).join('/') + fragment
}

/** Explicit Save As target: create/collide inside the user-chosen folder. */
export async function uniqueAttachmentPath(app: App, folder: string, filename: string): Promise<string> {
  const directory = normalizeAttachmentFolder(folder)
  if (directory) {
    if (!app.vault.getAbstractFileByPath(directory)) {
      try { await app.vault.createFolder(directory) }
      catch (error) {
        if (!(app.vault.getAbstractFileByPath(directory) instanceof TFolder)) throw error
      }
    }
  }
  const stem = filename.replace(/(\.excalidraw\.md|\.[^.]+)$/i, ''), extension = filename.slice(stem.length)
  for (let suffix = 1; ; suffix++) {
    const candidate = `${stem}${suffix === 1 ? '' : ` ${suffix}`}${extension}`
    const path = directory ? normalizePath(`${directory}/${candidate}`) : normalizePath(candidate)
    if (!app.vault.getAbstractFileByPath(path)) return path
  }
}
