import { Descendant, Editor, Element, Node, Text, Transforms } from 'slate'
import { HistoryEditor } from 'slate-history'
import { canReferenceBlock, ensureBlockId } from '../blocks/block-reference'
import { blockDepth, groupEnd, isEditorSpacer, isListBlock } from '../blocks/model'
import { parse } from '../wysimark/convert'
import { wikiLinkHref } from '../wysimark/convert/obsidian-links'
import type { Element as BloElement } from '../wysimark/convert/types'
import { normalizePastedLatex } from '../wysimark/paste-markdown-plugin/latex-delimiters'
import { separatePastedDisplayMath } from '../wysimark/paste-markdown-plugin/separate-display-math'
import { ui } from '../wysimark/utils/translations'
import { resolveCommentInEditor } from './anchor'
import { getResolvedComments, setCommentQaBlocks } from './store'
import type { NoteComment } from './types'

const MAX_BLOCK_DEPTH = 32
const MAX_QA_PREVIEW_CHARS = 140
const QA_HEADING_PATTERN = /^q\s*&?\s*a$/i

type HeadingInfo = { level: number; text: string; isSubtitle: boolean }

const blockIdIndexCache = new WeakMap<readonly Descendant[], Map<string, number>>()

function getBlockIdIndex(nodes: readonly Descendant[]): Map<string, number> {
  let map = blockIdIndexCache.get(nodes)
  if (!map) {
    map = new Map<string, number>()
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (Element.isElement(node) && node.__blockId) map.set(node.__blockId, i)
    }
    blockIdIndexCache.set(nodes, map)
  }
  return map
}

function anyHeadingInfo(node: Descendant): HeadingInfo | null {
  if (!Element.isElement(node)) return null
  if (node.type === 'heading') {
    return { level: node.level, text: Node.string(node).trim(), isSubtitle: !!node.__subtitle }
  }
  if (isListBlock(node) && Element.isElement(node.children[0]) && node.children[0].type === 'heading') {
    const heading = node.children[0]
    return { level: heading.level, text: Node.string(heading).trim(), isSubtitle: !!heading.__subtitle }
  }
  return null
}

/** Outline headings (H1..H4, non-subtitle) define section hierarchy. */
function sectionHeadingLevel(node: Descendant): number | null {
  const info = anyHeadingInfo(node)
  if (!info || info.isSubtitle || info.level < 1 || info.level > 4) return null
  return info.level
}

function headingAncestorsAt(nodes: readonly Descendant[], blockIndex: number): Array<{ index: number; level: number }> {
  const stack: Array<{ index: number; level: number }> = []
  const limit = Math.min(blockIndex, nodes.length - 1)
  for (let i = 0; i <= limit; i++) {
    const level = sectionHeadingLevel(nodes[i])
    if (level === null) continue
    while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop()
    stack.push({ index: i, level })
  }
  return stack
}

function isBlankOrSpacer(node: Descendant): boolean {
  if (isEditorSpacer(node)) return true
  if (!Element.isElement(node) || node.type !== 'paragraph') return false
  return node.children.every(child => Text.isText(child) && child.text.trim() === '')
}

function isHorizontalRule(node: Descendant): boolean {
  return Element.isElement(node) && node.type === 'horizontal-rule'
}

function stripBlockIds<T extends Descendant>(node: T): T {
  if (Text.isText(node)) return { ...node }
  const copy = { ...node, children: node.children.map(stripBlockIds) } as Record<string, unknown>
  delete copy.__blockId
  return copy as T
}

function boldInline(children: Descendant[]): Descendant[] {
  return children.map(child => {
    if (Text.isText(child)) return { ...child, bold: true }
    if (Element.isElement(child)) {
      if (child.type === 'math-inline' || child.type === 'image-inline') return stripBlockIds(child)
      return { ...stripBlockIds(child), children: boldInline(child.children) } as typeof child
    }
    return child
  })
}

function withDepth(node: BloElement, depth: number): BloElement {
  const clamped = Math.max(0, Math.min(MAX_BLOCK_DEPTH, depth))
  const clean = stripBlockIds(node)
  if (isListBlock(clean)) {
    return { ...clean, depth: clamped, __blockDepth: clamped } as BloElement
  }
  return { ...clean, __blockDepth: clamped } as BloElement
}

function makeQaHeading(level: number): BloElement {
  if (level >= 5) {
    return {
      type: 'heading',
      level: 5,
      __subtitle: true,
      children: [{ text: 'Q&A' }],
    } as BloElement
  }
  return {
    type: 'heading',
    level: Math.max(1, Math.min(4, level)) as 1 | 2 | 3 | 4,
    children: [{ text: 'Q&A' }],
  } as BloElement
}

function buildSourceLinkAnchor(blockId?: string, noteBasename?: string): BloElement | null {
  if (!blockId) return null
  const target = noteBasename ? `${noteBasename}#^${blockId}` : `#^${blockId}`
  return {
    type: 'anchor',
    href: wikiLinkHref(`${target}| `),
    children: [{ text: ' ' }],
  }
}

function isLegacyQuoteReferenceBlock(node: Descendant): boolean {
  if (!Element.isElement(node) || node.type !== 'block-quote' || node.children.length !== 1) return false
  const para = node.children[0]
  if (!Element.isElement(para) || para.type !== 'paragraph') return false
  return para.children.some(child => Element.isElement(child) && child.type === 'anchor')
}

function readableSnippet(node: Node): string {
  if (Text.isText(node)) return node.text
  if (!Element.isElement(node)) return ''
  if (node.type === 'math-inline') return node.latex
  if (node.type === 'math-block') return node.latex
  if (node.type === 'image-block' || node.type === 'image-inline' || node.type === 'image-row-caret') return ''
  return node.children.map(readableSnippet).join('')
}

function extractQaPreview(nodes: readonly Descendant[], questionIndex: number): string {
  const end = groupEnd(nodes as Node[], questionIndex)
  const parts: string[] = []
  let total = 0
  for (let i = questionIndex + 1; i < end && total < MAX_QA_PREVIEW_CHARS; i++) {
    const node = nodes[i]
    if (isEditorSpacer(node)) continue
    // Keep backward compatibility with legacy Q&A items that start with a quote-link block.
    if (i === questionIndex + 1 && isLegacyQuoteReferenceBlock(node)) continue
    if (isHorizontalRule(node)) continue
    const text = readableSnippet(node).replace(/\s+/g, ' ').trim()
    if (!text) continue
    parts.push(text)
    total += text.length
  }
  const joined = parts.join(' ')
  if (joined.length <= MAX_QA_PREVIEW_CHARS) return joined
  return `${joined.slice(0, MAX_QA_PREVIEW_CHARS).trimEnd()}…`
}

export type OrganizedQaInfo = {
  blockId: string
  index: number
  preview: string
}

/**
 * O(1) check whether a comment has already been organized into a live Q&A block
 * in `editor.children`, returning its target block ID and a live short preview.
 */
export function findOrganizedQaBlock(editor: Editor, comment: Pick<NoteComment, 'qaBlock'>): OrganizedQaInfo | null {
  if (!comment.qaBlock) return null
  const index = getBlockIdIndex(editor.children).get(comment.qaBlock)
  if (index === undefined) return null
  return {
    blockId: comment.qaBlock,
    index,
    preview: extractQaPreview(editor.children, index),
  }
}

function allocateQaBlockId(commentId: string, usedIds: Set<string>): string {
  const stem = commentId.replace(/^c-/, '').replace(/[^A-Za-z0-9-]/g, '') || 'item'
  let candidate = `blo-qa-${stem}`
  let suffix = 2
  while (usedIds.has(candidate)) {
    candidate = `blo-qa-${stem}-${suffix++}`
  }
  usedIds.add(candidate)
  return candidate
}

/**
 * Convert a single reply's Markdown into indented Slate blocks suitable for placing
 * underneath a Q&A subtitle question item (default `baseDepth = 1`).
 *
 * Rules:
 * - Horizontal rules (`---`) inside a single reply are stripped.
 * - Headings inside the reply are converted into multi-level list items indented
 *   according to their relative heading hierarchy (preserving original heading text).
 * - Content under a heading is indented one level deeper than that heading's list item.
 * - Non-heading blocks preserve their original format (unordered lists stay unordered,
 *   ordered lists stay ordered, paragraphs/code/tables/quotes stay as-is with proper depth).
 */
export function convertReplyMarkdownToQaChildren(markdownText: string, baseDepth = 1, fromHtml = false): BloElement[] {
  const trimmed = markdownText.trim()
  if (!trimmed) return []
  const parsed = parse(normalizePastedLatex(trimmed), { enableInternalLinks: true, collapseListGaps: fromHtml })
  const rawBlocks = separatePastedDisplayMath(parsed).filter(node => !isEditorSpacer(node)) as BloElement[]
  if (!rawBlocks.length) return []

  const result: BloElement[] = []
  const headingStack: number[] = []

  for (const node of rawBlocks) {
    if (node.type === 'horizontal-rule') continue

    if (node.type === 'heading') {
      const level = node.level
      while (headingStack.length > 0 && headingStack[headingStack.length - 1] >= level) {
        headingStack.pop()
      }
      const relLevel = headingStack.length
      headingStack.push(level)
      const depth = Math.min(MAX_BLOCK_DEPTH, baseDepth + relLevel)
      result.push({
        type: 'unordered-list-item',
        depth,
        __blockDepth: depth,
        children: boldInline(node.children),
      } as BloElement)
      continue
    }

    if (isListBlock(node) && Element.isElement(node.children[0]) && node.children[0].type === 'heading') {
      const heading = node.children[0]
      const level = heading.level
      while (headingStack.length > 0 && headingStack[headingStack.length - 1] >= level) {
        headingStack.pop()
      }
      const relLevel = headingStack.length
      headingStack.push(level)
      const depth = Math.min(MAX_BLOCK_DEPTH, baseDepth + relLevel)
      const listType = node.type === 'ordered-list-item' ? 'ordered-list-item' : 'unordered-list-item'
      result.push({
        type: listType,
        depth,
        __blockDepth: depth,
        children: boldInline(heading.children),
      } as BloElement)
      continue
    }

    const contentBase = baseDepth + headingStack.length
    const targetDepth = contentBase + blockDepth(node)
    result.push(withDepth(node, targetDepth))
  }

  return result
}

export type BuildCommentQaOptions = {
  blockId?: string
  noteBasename?: string
  qaBlockId?: string
  /** Whether reply Markdown was converted from clipboard HTML (collapses loose list gaps). */
  fromHtml?: boolean
  /**
   * Fallback child paragraph when a question has no replies yet:
   * - `'empty'`: insert a depth-1 empty paragraph ready for live editing in the main editor.
   * - non-empty string: insert a depth-1 placeholder text paragraph (used for note export).
   */
  emptyAnswer?: 'empty' | string
}

/**
 * Build a single comment's Q&A entry:
 * - For `question`: the question body becomes a depth-0 ordered-list H5 subtitle (`a.`, `b.`...)
 *   followed by an icon-only source block link, and replies (or an empty/placeholder paragraph) sit at depth 1.
 * - For `note`: the H5 subtitle becomes `关于“<quote>”` (`About "<quote>"`) + source block link,
 *   and the note's own Markdown body becomes the indented child content at depth 1.
 */
export function buildCommentQaNodes(
  comment: Pick<NoteComment, 'body' | 'quote' | 'block'> & Partial<Pick<NoteComment, 'kind'>>,
  replyTexts: readonly string[],
  options: BuildCommentQaOptions = {},
): BloElement[] {
  const isNote = comment.kind === 'note'
  const bodyTrimmed = comment.body.trim()
  let questionChildren: Descendant[]
  let extraBodyNodes: BloElement[] = []

  if (isNote) {
    const cleanQuote = comment.quote.replace(/\s+/g, ' ').trim()
    questionChildren = [{ text: ui('关于“{quote}”', { quote: cleanQuote || '...' }) }]
  } else {
    const parsedBody = bodyTrimmed
      ? (parse(bodyTrimmed).filter(node => !isEditorSpacer(node)) as BloElement[])
      : []
    const first = parsedBody[0]
    if (first && (first.type === 'paragraph' || first.type === 'heading' || isListBlock(first))) {
      questionChildren = stripBlockIds(first).children
    } else {
      questionChildren = [{ text: bodyTrimmed || '...' }]
    }
    if (parsedBody.length > 1) {
      extraBodyNodes = parsedBody.slice(1)
    }
  }

  const sourceLink = buildSourceLinkAnchor(options.blockId ?? comment.block, options.noteBasename)
  if (sourceLink) {
    const last = questionChildren[questionChildren.length - 1]
    if (last && Text.isText(last)) {
      const separator = last.text.endsWith(' ') ? '' : ' '
      questionChildren = [
        ...questionChildren.slice(0, -1),
        { ...last, text: `${last.text}${separator}` },
        sourceLink,
        { text: '' },
      ]
    } else {
      questionChildren = [...questionChildren, { text: ' ' }, sourceLink, { text: '' }]
    }
  }

  const questionNode: BloElement = {
    type: 'ordered-list-item',
    depth: 0,
    __blockDepth: 0,
    ...(options.qaBlockId ? { __blockId: options.qaBlockId } : {}),
    blockChildren: true,
    children: [
      {
        type: 'heading',
        level: 5,
        children: questionChildren,
      },
    ],
  } as BloElement

  const nodes: BloElement[] = [questionNode]

  if (isNote) {
    const childNodes = bodyTrimmed ? convertReplyMarkdownToQaChildren(bodyTrimmed, 1) : []
    if (childNodes.length) {
      nodes.push(...childNodes)
    } else if (options.emptyAnswer === 'empty') {
      nodes.push({
        type: 'paragraph',
        __blockDepth: 1,
        children: [{ text: '' }],
      } as BloElement)
    }
    return nodes
  }

  for (const extra of extraBodyNodes) {
    if (extra.type === 'horizontal-rule') continue
    nodes.push(withDepth(extra, 1 + blockDepth(extra)))
  }

  const replyNodes = replyTexts.flatMap(text => convertReplyMarkdownToQaChildren(text, 1, !!options.fromHtml))
  if (replyNodes.length > 0) {
    nodes.push(...replyNodes)
  } else if (options.emptyAnswer === 'empty') {
    nodes.push({
      type: 'paragraph',
      __blockDepth: 1,
      children: [{ text: '' }],
    } as BloElement)
  } else if (typeof options.emptyAnswer === 'string' && options.emptyAnswer.trim()) {
    nodes.push({
      type: 'paragraph',
      __blockDepth: 1,
      children: [{ text: options.emptyAnswer.trim() }],
    } as BloElement)
  }

  return nodes
}

export type SectionQaTarget = {
  /** Owning parent container heading index (`-1` when before any heading). */
  headingIndex: number
  /** Owning parent container heading level (`0` when no enclosing heading exists). */
  parentLevel: number
  /** Target heading level for the Q&A section (`2..5`). */
  qaLevel: number
  /** Index of an existing Q&A heading inside this container, or `-1`. */
  existingQaIndex: number
  /** Exact index in `nodes` where new Q&A nodes should be inserted. */
  insertAt: number
}

function trimTrailingSlot(nodes: readonly Descendant[], start: number, boundary: number): number {
  let slot = boundary
  while (slot > start && isBlankOrSpacer(nodes[slot - 1])) slot--
  if (slot > start && isHorizontalRule(nodes[slot - 1]) && blockDepth(nodes[slot - 1]) === 0) {
    slot--
    while (slot > start && isBlankOrSpacer(nodes[slot - 1])) slot--
  }
  return slot
}

/**
 * Locate the Q&A container heading for `blockIndex`:
 * - When the block sits inside a child heading (e.g. `H2 -> H3 -> paragraph`),
 *   the Q&A is placed at the end of the parent heading (`H2`) at the sibling
 *   level (`H3`), so comments across multiple sibling `H3`s under the same `H2`
 *   all collect cleanly into one shared `### Q&A` section.
 * - When the block sits directly under a top-level heading with no parent above
 *   it (e.g. root `H2 -> paragraph`), the Q&A is placed at the end of that heading
 *   at `level + 1` (`### Q&A`), matching sibling `H3` comments under that `H2`.
 * - Respects any root-level separating horizontal rule (`---`) before the next heading.
 */
export function findSectionQaInsertTarget(nodes: readonly Descendant[], blockIndex: number): SectionQaTarget {
  const safeIndex = Math.max(0, Math.min(blockIndex, Math.max(0, nodes.length - 1)))
  const ancestors = headingAncestorsAt(nodes, safeIndex)

  let headingIndex = -1
  let parentLevel = 0
  let qaLevel = 2

  if (ancestors.length >= 2) {
    const parent = ancestors[ancestors.length - 2]
    const immediate = ancestors[ancestors.length - 1]
    headingIndex = parent.index
    parentLevel = parent.level
    qaLevel = immediate.level
  } else if (ancestors.length === 1) {
    const only = ancestors[0]
    headingIndex = only.index
    parentLevel = only.level
    qaLevel = Math.min(5, only.level + 1)
  }

  const sectionStart = headingIndex + 1
  let boundary = nodes.length
  for (let i = Math.max(sectionStart, safeIndex + 1); i < nodes.length; i++) {
    const level = sectionHeadingLevel(nodes[i])
    if (level !== null && (parentLevel === 0 || level <= parentLevel)) {
      boundary = i
      break
    }
  }

  const sectionInsertAt = trimTrailingSlot(nodes, sectionStart, boundary)

  let existingQaIndex = -1
  for (let i = sectionStart; i < sectionInsertAt; i++) {
    const info = anyHeadingInfo(nodes[i])
    if (!info) continue
    if (info.level === qaLevel && QA_HEADING_PATTERN.test(info.text)) {
      existingQaIndex = i
      break
    }
  }

  if (existingQaIndex >= 0) {
    let qaBoundary = sectionInsertAt
    for (let i = existingQaIndex + 1; i < sectionInsertAt; i++) {
      const info = anyHeadingInfo(nodes[i])
      if (info && info.level <= qaLevel && !(isListBlock(nodes[i]) && info.level === 5)) {
        qaBoundary = i
        break
      }
    }
    const qaInsertAt = trimTrailingSlot(nodes, existingQaIndex + 1, qaBoundary)
    return { headingIndex, parentLevel, qaLevel, existingQaIndex, insertAt: qaInsertAt }
  }

  return { headingIndex, parentLevel, qaLevel, existingQaIndex: -1, insertAt: sectionInsertAt }
}

export type QaOrganizeResult = {
  added: number
  skipped: number
  /** First newly created Q&A block ID for immediate jump/focus in the editor. */
  firstQaBlockId?: string
  /** True when the first inserted Q&A item has an empty child paragraph ready for immediate editing. */
  focusChildParagraph?: boolean
}

function orderFreshComments(editor: Editor, comments: readonly NoteComment[]): NoteComment[] {
  const resolvedMap = getResolvedComments(editor)
  const wantedById = new Map(comments.map(c => [c.id, c]))
  const ordered: NoteComment[] = []
  const seen = new Set<string>()
  for (const item of resolvedMap.ordered) {
    const fresh = wantedById.get(item.id)
    if (fresh && !seen.has(fresh.id)) {
      ordered.push(fresh)
      seen.add(fresh.id)
    }
  }
  for (const comment of comments) {
    if (!seen.has(comment.id)) {
      ordered.push(comment)
      seen.add(comment.id)
    }
  }
  return ordered
}

/**
 * Organize un-archived comments into their parent heading's Q&A sections in ONE
 * undoable Slate history batch, binding each comment to its generated Q&A block ID
 * so editing moves cleanly to the note itself (single source of truth).
 * Comments whose Q&A block already exists in the note are skipped untouched.
 */
export type QaReplyInput = {
  markdown: string
  fromHtml?: boolean
}

export function insertCommentsIntoQa(
  editor: Editor,
  comments: readonly NoteComment[],
  noteBasename?: string,
  repliesByCommentId?: ReadonlyMap<string, QaReplyInput>,
): QaOrganizeResult {
  const result: QaOrganizeResult = { added: 0, skipped: 0 }
  if (editor.wysimark.readOnly || !comments.length) return result

  const ordered = orderFreshComments(editor, comments)
  const pending: NoteComment[] = []
  for (const comment of ordered) {
    if (findOrganizedQaBlock(editor, comment)) result.skipped++
    else pending.push(comment)
  }
  if (!pending.length) return result

  const createdQaBlocks = new Map<string, string>()

  const run = () => {
    const usedIds = new Set(getBlockIdIndex(editor.children).keys())

    type PreparedItem = {
      comment: NoteComment
      blockId?: string
      qaBlockId: string
      target: SectionQaTarget
    }

    const prepared: PreparedItem[] = []
    for (const comment of pending) {
      const res = resolveCommentInEditor(editor, comment)
      const anchorIndex = res ? res.blockIndex : Math.max(0, editor.children.length - 1)
      const anchorNode = res ? editor.children[res.blockIndex] : undefined
      let blockId = comment.block
      if (anchorNode && canReferenceBlock(anchorNode) && anchorNode.__blockId) {
        blockId = anchorNode.__blockId
      } else if (!blockId && anchorNode && canReferenceBlock(anchorNode)) {
        try { blockId = ensureBlockId(editor, anchorNode) } catch { /* fall back to plain quote */ }
      }
      if (blockId) usedIds.add(blockId)
      const qaBlockId = allocateQaBlockId(comment.id, usedIds)
      const target = findSectionQaInsertTarget(editor.children, anchorIndex)
      prepared.push({ comment, blockId, qaBlockId, target })
    }

    type Group = { target: SectionQaTarget; items: PreparedItem[] }
    const groups = new Map<string, Group>()
    for (const item of prepared) {
      const key = `${item.target.headingIndex}:${item.target.qaLevel}`
      let group = groups.get(key)
      if (!group) {
        group = { target: item.target, items: [] }
        groups.set(key, group)
      }
      group.items.push(item)
    }

    const sortedGroups = [...groups.values()].sort(
      (a, b) => (b.target.insertAt - a.target.insertAt) || (a.target.parentLevel - b.target.parentLevel),
    )

    Editor.withoutNormalizing(editor, () => {
      for (const { target, items } of sortedGroups) {
        const nodesToInsert: BloElement[] = []
        if (target.existingQaIndex < 0) nodesToInsert.push(makeQaHeading(target.qaLevel))
        for (const item of items) {
          const reply = repliesByCommentId?.get(item.comment.id)
          const replyText = reply?.markdown.trim() ?? ''
          const entryNodes = buildCommentQaNodes(item.comment, replyText ? [replyText] : [], {
            blockId: item.blockId,
            noteBasename,
            qaBlockId: item.qaBlockId,
            fromHtml: reply?.fromHtml,
            emptyAnswer: 'empty',
          })
          if (!entryNodes.length) continue
          nodesToInsert.push(...entryNodes)
          createdQaBlocks.set(item.comment.id, item.qaBlockId)
          if (!result.firstQaBlockId) {
            result.firstQaBlockId = item.qaBlockId
            result.focusChildParagraph = item.comment.kind !== 'note' && !replyText
          }
          result.added++
        }
        if (nodesToInsert.length > (target.existingQaIndex < 0 ? 1 : 0)) {
          Transforms.insertNodes(editor, nodesToInsert, { at: [target.insertAt] })
        }
      }
    })
  }

  if (HistoryEditor.isHistoryEditor(editor)) HistoryEditor.withNewBatch(editor, run)
  else run()

  if (createdQaBlocks.size > 0) {
    setCommentQaBlocks(editor, createdQaBlocks)
  }

  return result
}

/** Convenience wrapper for organizing a single comment into its parent section's Q&A. */
export function insertCommentIntoQa(
  editor: Editor,
  comment: NoteComment,
  noteBasename?: string,
  reply?: QaReplyInput,
): QaOrganizeResult {
  const map = reply?.markdown.trim() ? new Map([[comment.id, reply]]) : undefined
  return insertCommentsIntoQa(editor, [comment], noteBasename, map)
}

/**
 * Return a detached copy of `editor.children` with un-organized comments merged
 * into their corresponding parent heading's Q&A sections as ordered-list H5 subtitles.
 * Comments already organized into live Q&A blocks are skipped to prevent duplicates.
 * Never mutates the live editor document or undo history.
 */
export function mergeCommentsIntoDocument(
  editor: Editor,
  comments: readonly NoteComment[],
  noteBasename?: string,
): Descendant[] {
  const baseNodes = editor.children.slice()
  if (!comments.length) return baseNodes

  const ordered = orderFreshComments(editor, comments).filter(c => !findOrganizedQaBlock(editor, c))
  if (!ordered.length) return baseNodes

  const resolvedMap = getResolvedComments(editor)

  type Group = { target: SectionQaTarget; items: NoteComment[] }
  const groups = new Map<string, Group>()

  for (const comment of ordered) {
    const res = resolvedMap.resolved.get(comment.id)
    const anchorIndex = res ? res.blockIndex : Math.max(0, baseNodes.length - 1)
    const target = findSectionQaInsertTarget(baseNodes, anchorIndex)
    const key = `${target.headingIndex}:${target.qaLevel}`
    let group = groups.get(key)
    if (!group) {
      group = { target, items: [] }
      groups.set(key, group)
    }
    group.items.push(comment)
  }

  const sortedGroups = [...groups.values()].sort(
    (a, b) => (b.target.insertAt - a.target.insertAt) || (a.target.parentLevel - b.target.parentLevel),
  )
  for (const { target, items } of sortedGroups) {
    const qaNodes: BloElement[] = []
    if (target.existingQaIndex < 0) {
      qaNodes.push(makeQaHeading(target.qaLevel))
    }
    for (const comment of items) {
      const res = resolvedMap.resolved.get(comment.id)
      const anchorNode = res ? baseNodes[res.blockIndex] : undefined
      const blockId = (anchorNode && Element.isElement(anchorNode) ? anchorNode.__blockId : undefined) ?? comment.block
      qaNodes.push(...buildCommentQaNodes(comment, [], {
        blockId,
        noteBasename,
        emptyAnswer: ui('暂未对该问题进行解答'),
      }))
    }
    baseNodes.splice(target.insertAt, 0, ...qaNodes)
  }

  return baseNodes
}
