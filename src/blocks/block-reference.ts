import { Editor, Element, Node, Transforms } from 'slate'
import type { Descendant } from 'slate'
import { customAlphabet } from 'nanoid'
import { isEditorSpacer, isListBlock, rootCache } from './model'
import { withHistoryBatch } from '../wysimark/utils/with-history-batch'
import { isWikiEmbedUrl, wikiEmbedSpecFromUrl, wikiLinkTarget } from '../wysimark/convert/obsidian-links'

const MAX_BLOCK_LINK_TEXT = 12

const randomId = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 10)
export const validBlockId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9-]+$/.test(value)

export function canReferenceBlock(node: Node): node is Element {
  return Element.isElement(node) && !isEditorSpacer(node) && node.type !== 'link-definition' &&
    !(node.type === 'paragraph' && !Node.string(node).trim() && !(node.children as Descendant[]).some(child => Element.isElement(child)))
}

export function ensureBlockId(editor: Editor, element: Element): string {
  const index = rootCache(editor).indices.get(element)
  if (editor.wysimark.readOnly || index === undefined || !canReferenceBlock(element)) throw new Error('Block is not available')
  const existing = Array.from(Node.elements(editor), ([node]) => node.__blockId)
  if (validBlockId(element.__blockId) && existing.filter(id => id === element.__blockId).length === 1) return element.__blockId
  const ids = new Set(existing)
  let id: string
  do { id = `blo-${randomId()}` } while (ids.has(id))
  withHistoryBatch(editor, () => Transforms.setNodes(editor, { __blockId: id }, { at: [index] }))
  return id
}

/** IDs use native Obsidian syntax so references also work in native views. */
export function serializeBlockId(element: Element, markdown: string): string {
  if (!validBlockId(element.__blockId)) return markdown
  if (!canReferenceBlock(element)) return markdown
  const id = `^${element.__blockId}`
  if (element.type === 'paragraph' || element.type === 'heading' || isListBlock(element)) {
    // A list item's ID belongs on its first content line, before any nested
    // list/body blocks. A standalone ID would refer to the entire native list.
    if (isListBlock(element)) return markdown.replace(/\n|$/, match => ` ${id}${match}`)
    return markdown.replace(/\n*$/, suffix => ` ${id}${suffix}`)
  }
  return `${markdown.trimEnd()}\n\n${id}\n\n`
}

/** Pasting a copy must not introduce duplicate IDs; cut/paste may retain them. */
export function uniquePastedBlockIds(editor: Editor, fragment: Descendant[]): Descendant[] {
  const hasId = (node: Descendant): boolean => Element.isElement(node) &&
    (validBlockId(node.__blockId) || (node.children as Descendant[]).some(hasId))
  if (!fragment.some(hasId)) return fragment
  const used = new Set(Array.from(Node.elements(editor), ([node]) => node.__blockId).filter(validBlockId))
  const visit = (node: Descendant): Descendant => {
    if (!Element.isElement(node)) return node
    const copy = { ...node, children: node.children.map(visit) } as Element
    if (validBlockId(copy.__blockId)) {
      if (used.has(copy.__blockId)) delete copy.__blockId
      else used.add(copy.__blockId)
    }
    return copy
  }
  return fragment.map(visit)
}

function cleanAliasSegment(value: string): string {
  return value.replace(/[|\]]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function imageBlockName(node: Element): string | undefined {
  if (node.type === 'image-block' || node.type === 'image-inline') {
    const rawAlt = typeof node.alt === 'string' ? node.alt.trim() : ''
    let name = rawAlt.includes('/') ? rawAlt.split('/').pop() ?? rawAlt : rawAlt
    if (!name && typeof node.url === 'string' && node.url && !node.url.startsWith('data:')) {
      const target = isWikiEmbedUrl(node.url) ? wikiLinkTarget(wikiEmbedSpecFromUrl(node.url)) : node.url
      name = target.split('#')[0].split('/').pop() ?? ''
      try { name = decodeURIComponent(name) } catch { /* Keep literal filename. */ }
    }
    name = cleanAliasSegment(name.replace(/^[0-9a-f]{20}-/i, ''))
    return name || undefined
  }
  for (const child of node.children) {
    if (Element.isElement(child)) {
      const found = imageBlockName(child)
      if (found) return found
    }
  }
  return undefined
}

function readableBlockText(node: Node): string {
  if (!Element.isElement(node)) return 'text' in node ? node.text : ''
  if (node.type === 'math-inline') return node.latex
  if (node.type === 'image-block' || node.type === 'image-inline' || node.type === 'image-row-caret') return ''
  return node.children.map(readableBlockText).join('')
}

/**
 * Build a readable display alias (`Note > preview…` or `Note > image.png`) for
 * copied block links instead of exposing raw `^blo-...` IDs. Unnamed structural
 * components (tables, code blocks, etc.) return `undefined` to keep default.
 */
export function blockLinkAlias(noteTitle: string, element: Element): string | undefined {
  const title = cleanAliasSegment(noteTitle)
  if (!title) return undefined
  if (element.type === 'table' || element.type === 'code-block' || element.type === 'math-block' ||
    element.type === 'html-block' || element.type === 'horizontal-rule') {
    return undefined
  }
  if (element.type === 'image-block' || element.type === 'image-row') {
    const name = imageBlockName(element)
    return name ? `${title} > ${name}` : undefined
  }
  const text = cleanAliasSegment(readableBlockText(element))
  if (text) {
    const chars = Array.from(text)
    const preview = chars.length > MAX_BLOCK_LINK_TEXT ? `${chars.slice(0, MAX_BLOCK_LINK_TEXT).join('')}…` : text
    return `${title} > ${preview}`
  }
  const imageName = imageBlockName(element)
  return imageName ? `${title} > ${imageName}` : undefined
}
