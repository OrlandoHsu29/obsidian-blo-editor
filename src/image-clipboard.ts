import { Node } from 'slate'
import type { Descendant } from 'slate'
import type { TFile } from 'obsidian'
import type { BloView } from './BloView'
import { richContent } from './note-export/rich-content'
import { clipboardPlainText } from './wysimark/paste-markdown-plugin/clipboard-html'
import { resolveAttachment } from './attachments'
import { ui } from './wysimark/utils/translations'

const MAX_IMAGES = 4
const MAX_BYTES = 8 * 1024 * 1024

/** Standard HTML embeds image bytes; a lone image also gets the OS bitmap format. */
export async function copyImageFragment(view: BloView, source: TFile, fragment: Descendant[], encoded: string, current: () => boolean): Promise<void> {
  let localCount = 0, totalImages = 0, bytes = 0
  for (const node of fragment) for (const [element] of Node.elements(node)) {
    if (element.type !== 'image-inline' && element.type !== 'image-block') continue
    totalImages++
    const file = resolveAttachment(view.app, (element as typeof element & { url?: string }).url ?? '', source.path)
    if (!file) continue
    localCount++; bytes += file.stat.size
    if (localCount > MAX_IMAGES || bytes > MAX_BYTES) return
  }
  if (!totalImages) return
  const content = await richContent(view, source, fragment, false)
  if (!current()) return
  const doc = view.contentEl.ownerDocument.implementation.createHTMLDocument('')
  doc.body.innerHTML = content.html
  // Optional round-trip metadata is ignored by other apps; their image source
  // is a self-contained data URL rather than an Obsidian-only resource URL.
  doc.body.firstElementChild?.setAttribute('data-slate-fragment', encoded)
  const images = doc.querySelectorAll('img'), hasText = !!doc.body.textContent?.trim()
  const { clipboard, nativeImage } = require('electron')
  const image = images.length === 1 && !hasText ? nativeImage.createFromDataURL(images[0].src) : undefined
  const loneBitmap = !!image && !image.isEmpty()
  // Do not inject "[图片: ...]" plain text when copying a single pure image, so
  // external apps (and Obsidian native Markdown) receive the OS bitmap cleanly.
  const text = loneBitmap ? '' : clipboardPlainText(fragment, undefined, name => name ? ui('[图片: {name}]', { name }) : ui('[图片]'))
  await new Promise(resolve => view.contentEl.ownerDocument.defaultView!.setTimeout(resolve, 0))
  if (!current() || !clipboard.readHTML().includes(encoded)) return
  clipboard.write({
    html: doc.body.innerHTML,
    ...(text.trim() ? { text } : {}),
    ...(loneBitmap ? { image } : {}),
  })
}
