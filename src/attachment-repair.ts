import { App, TFile } from 'obsidian'
import { Descendant, Element } from 'slate'
import {
  attachmentUrlFragment, isLocalAttachmentUrl, relativeAttachmentUrl, resolveAttachment,
} from './attachments'
import { cancelAttachmentCleanup } from './attachment-cleanup'

type ImageWithVaultPath = Element & { url?: string; __vaultPath?: string }

/**
 * Attach each local image's exact vault path onto a clipboard-only copy of the
 * Slate fragment, so pasting into a note in another folder rebases cleanly
 * without guessing by filename.
 */
export function annotateCopiedAttachments(app: App, fragment: Descendant[], sourcePath: string): Descendant[] {
  if (!sourcePath) return fragment
  const visit = (node: Descendant): Descendant => {
    if (!Element.isElement(node)) return node
    const children = node.children.map(visit)
    const image = node as ImageWithVaultPath
    let vaultPath: string | undefined
    if (image.url && (node.type === 'image-block' || node.type === 'image-inline')) {
      const resolved = resolveAttachment(app, image.url, sourcePath)
      if (resolved instanceof TFile) vaultPath = resolved.path
    }
    if (!vaultPath && children.every((child, index) => child === node.children[index])) return node
    return { ...node, ...(vaultPath ? { __vaultPath: vaultPath } : {}), children } as Descendant
  }
  return fragment.map(visit)
}

/**
 * Rebase pasted local image URLs to `destination` using the exact vault path
 * captured on copy, cancel any pending GC candidate for that file, and strip
 * the transient `__vaultPath` metadata before insertion.
 */
export function rebasePastedAttachmentFragment(app: App, fragment: Descendant[], destination: string): Descendant[] {
  const visit = (node: Descendant): Descendant => {
    if (!Element.isElement(node)) return node
    const children = node.children.map(visit)
    const image = node as ImageWithVaultPath
    const hasTransient = '__vaultPath' in image
    const current = image.url
    let next = current

    if (current && (node.type === 'image-block' || node.type === 'image-inline')) {
      let file: TFile | null = null
      if (typeof image.__vaultPath === 'string' && image.__vaultPath) {
        const exact = app.vault.getAbstractFileByPath(image.__vaultPath)
        if (exact instanceof TFile) file = exact
      }
      if (!file && destination && isLocalAttachmentUrl(current)) {
        file = resolveAttachment(app, current, destination)
      }
      if (file) {
        cancelAttachmentCleanup(app, file.path)
        if (destination && isLocalAttachmentUrl(current)) {
          next = relativeAttachmentUrl(destination, file.path, attachmentUrlFragment(current))
        }
      }
    }

    if (!hasTransient && next === current && children.every((child, index) => child === node.children[index])) {
      return node
    }
    const copy: Record<string, unknown> = { ...node, children }
    delete copy.__vaultPath
    if (next !== current) copy.url = next
    return copy as Descendant
  }
  return fragment.map(visit)
}
