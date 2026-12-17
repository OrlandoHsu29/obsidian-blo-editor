import { Editor, Element, Node, Path, Point, Range, Text } from 'slate'
import type { BaseRange, Descendant } from 'slate'
import { canReferenceBlock, ensureBlockId } from '../blocks/block-reference'
import { isEditorSpacer, isListBlock } from '../blocks/model'
import type { CommentDraft, CommentKind, NoteComment } from './types'

const CONTEXT_CHARS = 12

type FlatSegment =
  | { kind: 'text'; path: Path; start: number; end: number; text: string }
  | { kind: 'math'; path: Path; start: number; end: number; text: string }

export type ContainerIndex = {
  text: string
  segments: FlatSegment[]
}

/**
 * Build a flat readable text view of a root block or table cell, traversing
 * ordinary text leaves, inline code text leaves, and inline math voids (`latex`).
 */
export function indexContainerText(node: Node, basePath: Path): ContainerIndex {
  const segments: FlatSegment[] = []
  let offset = 0
  const walk = (current: Descendant, path: Path) => {
    if (Text.isText(current)) {
      if (current.text.length > 0) {
        segments.push({ kind: 'text', path, start: offset, end: offset + current.text.length, text: current.text })
        offset += current.text.length
      }
      return
    }
    if (!Element.isElement(current)) return
    if (current.type === 'math-inline') {
      const text = current.latex || ''
      if (text.length > 0) {
        segments.push({ kind: 'math', path, start: offset, end: offset + text.length, text })
        offset += text.length
      }
      return
    }
    if (current.type === 'image-inline' || current.type === 'image-block' || current.type === 'image-row-caret') {
      return
    }
    for (let i = 0; i < current.children.length; i++) {
      walk(current.children[i], [...path, i])
    }
  }
  if (Element.isElement(node)) {
    for (let i = 0; i < node.children.length; i++) {
      walk(node.children[i], [...basePath, i])
    }
  }
  return { text: segments.map(s => s.text).join(''), segments }
}

function slatePointToFlatOffset(index: ContainerIndex, point: Point, edge: 'start' | 'end'): number | null {
  for (const seg of index.segments) {
    if (seg.kind === 'text' && Path.equals(seg.path, point.path)) {
      return seg.start + Math.max(0, Math.min(seg.text.length, point.offset))
    }
    if (seg.kind === 'math' && Path.isAncestor(seg.path, point.path)) {
      return edge === 'start' ? seg.start : seg.end
    }
  }
  // If point sits on a sibling empty text node before/after segments, snap to nearest segment boundary.
  for (const seg of index.segments) {
    const cmp = Path.compare(point.path, seg.path)
    if (cmp < 0) return seg.start
  }
  return index.segments.length ? index.text.length : null
}

function flatSpanToSlateRange(index: ContainerIndex, start: number, end: number): { range: Range; mathPaths: Path[] } | null {
  if (start >= end || !index.segments.length) return null
  let anchor: Point | null = null
  let focus: Point | null = null
  const mathPaths: Path[] = []

  for (const seg of index.segments) {
    if (seg.end <= start || seg.start >= end) continue
    if (seg.kind === 'math') {
      mathPaths.push(seg.path)
      if (!anchor) anchor = { path: [...seg.path, 0], offset: 0 }
      focus = { path: [...seg.path, 0], offset: 0 }
      continue
    }
    const localStart = Math.max(0, start - seg.start)
    const localEnd = Math.min(seg.text.length, end - seg.start)
    if (!anchor) anchor = { path: seg.path, offset: localStart }
    focus = { path: seg.path, offset: localEnd }
  }
  if (!anchor || !focus) return null
  return { range: { anchor, focus }, mathPaths }
}

/**
 * Capture a comment anchor from the current Slate selection.
 * Works across plain text, inline code, inline math, lists, blockquotes, and table cells.
 */
export function captureCommentDraft(editor: Editor, range: Range): CommentDraft | null {
  if (Range.isCollapsed(range)) return null
  const [start, end] = Range.edges(range)
  const rootIndex = start.path[0]
  const rootNode = editor.children[rootIndex]
  if (!Element.isElement(rootNode) || isEditorSpacer(rootNode)) return null

  let containerNode: Element = rootNode
  let containerPath: Path = [rootIndex]
  let cell: [number, number] | undefined

  // If the selection starts inside a table cell, anchor within that cell.
  if (rootNode.type === 'table' && start.path.length >= 3) {
    const rowIdx = start.path[1]
    const colIdx = start.path[2]
    const cellPath = [rootIndex, rowIdx, colIdx]
    if (Node.has(editor, cellPath)) {
      const cellNode = Node.get(editor, cellPath)
      if (Element.isElement(cellNode) && cellNode.type === 'table-cell') {
        containerNode = cellNode
        containerPath = cellPath
        cell = [rowIdx, colIdx]
      }
    }
  }

  const index = indexContainerText(containerNode, containerPath)
  if (!index.text.trim()) return null

  const startOffset = slatePointToFlatOffset(index, start, 'start')
  const endInContainer = Path.isAncestor(containerPath, end.path)
    ? slatePointToFlatOffset(index, end, 'end')
    : index.text.length
  if (startOffset === null || endInContainer === null || endInContainer <= startOffset) return null

  // Trim leading/trailing whitespace so the anchor quote is clean.
  let s = startOffset
  let e = endInContainer
  while (s < e && /\s/.test(index.text[s])) s++
  while (e > s && /\s/.test(index.text[e - 1])) e--
  if (s >= e) return null

  const quote = index.text.slice(s, e)
  const pre = index.text.slice(Math.max(0, s - CONTEXT_CHARS), s) || undefined
  const suf = index.text.slice(e, Math.min(index.text.length, e + CONTEXT_CHARS)) || undefined

  let block: string | undefined
  if (canReferenceBlock(rootNode) && !editor.wysimark.readOnly) {
    try {
      block = ensureBlockId(editor, rootNode)
    } catch {
      block = rootNode.__blockId
    }
  } else {
    block = rootNode.__blockId
  }

  return { block, cell, quote, pre, suf, blockIndex: rootIndex }
}

/** Find the best occurrence of `comment.quote` inside `text` using `pre`/`suf` overlap. */
export function findQuoteOffset(text: string, quote: string, pre?: string, suf?: string): [number, number] | null {
  if (!quote || !text) return null
  const matches: number[] = []
  let from = 0
  while (from <= text.length - quote.length) {
    const idx = text.indexOf(quote, from)
    if (idx < 0) break
    matches.push(idx)
    from = idx + 1
  }
  if (!matches.length) return null
  if (matches.length === 1) return [matches[0], matches[0] + quote.length]

  let best = matches[0]
  let bestScore = -1
  for (const idx of matches) {
    let score = 0
    if (pre) {
      const before = text.slice(Math.max(0, idx - pre.length), idx)
      for (let k = 1; k <= Math.min(before.length, pre.length); k++) {
        if (before[before.length - k] === pre[pre.length - k]) score++
        else break
      }
    }
    if (suf) {
      const after = text.slice(idx + quote.length, idx + quote.length + suf.length)
      for (let k = 0; k < Math.min(after.length, suf.length); k++) {
        if (after[k] === suf[k]) score++
        else break
      }
    }
    if (score > bestScore) {
      bestScore = score
      best = idx
    }
  }
  return [best, best + quote.length]
}

export type ResolvedComment = {
  comment: NoteComment
  blockIndex: number
  blockPath: Path
  range: Range | null
  mathPaths: Path[]
  /** Offset within block/cell for stable document-order sorting. */
  offset: number
  /** True when the owning block exists, even if the exact quote text was edited away. */
  anchored: boolean
}

function findBlockById(editor: Editor, blockId: string): number {
  for (let i = 0; i < editor.children.length; i++) {
    const child = editor.children[i]
    if (Element.isElement(child) && child.__blockId === blockId) return i
  }
  return -1
}

/** Resolve a single comment to its live Slate block, range, and covered inline math elements. */
export function resolveCommentInEditor(editor: Editor, comment: NoteComment): ResolvedComment | null {
  let blockIndex = comment.block ? findBlockById(editor, comment.block) : -1
  let containerPath: Path | null = null
  let containerNode: Element | null = null

  if (blockIndex >= 0) {
    const rootNode = editor.children[blockIndex] as Element
    if (comment.cell && rootNode.type === 'table') {
      const [row, col] = comment.cell
      const cellPath = [blockIndex, row, col]
      if (Node.has(editor, cellPath)) {
        const cellNode = Node.get(editor, cellPath)
        if (Element.isElement(cellNode) && cellNode.type === 'table-cell') {
          containerPath = cellPath
          containerNode = cellNode
        }
      }
    }
    if (!containerNode) {
      containerPath = [blockIndex]
      containerNode = rootNode
    }
  }

  if (containerNode && containerPath) {
    const index = indexContainerText(containerNode, containerPath)
    const span = findQuoteOffset(index.text, comment.quote, comment.pre, comment.suf)
    if (span) {
      const mapped = flatSpanToSlateRange(index, span[0], span[1])
      if (mapped) {
        return {
          comment,
          blockIndex,
          blockPath: [blockIndex],
          range: mapped.range,
          mathPaths: mapped.mathPaths,
          offset: span[0],
          anchored: true,
        }
      }
    }
    // Block exists, but exact quote was edited away -> still jumpable to block.
    return {
      comment,
      blockIndex,
      blockPath: [blockIndex],
      range: null,
      mathPaths: [],
      offset: 0,
      anchored: false,
    }
  }

  // Fallback when block ID is missing or removed: scan top-level blocks for exact quote.
  for (let i = 0; i < editor.children.length; i++) {
    const child = editor.children[i]
    if (!Element.isElement(child) || isEditorSpacer(child)) continue
    const index = indexContainerText(child, [i])
    const span = findQuoteOffset(index.text, comment.quote, comment.pre, comment.suf)
    if (span) {
      const mapped = flatSpanToSlateRange(index, span[0], span[1])
      if (mapped) {
        return {
          comment,
          blockIndex: i,
          blockPath: [i],
          range: mapped.range,
          mathPaths: mapped.mathPaths,
          offset: span[0],
          anchored: true,
        }
      }
    }
  }

  return null
}

export type CommentDecorationRange = BaseRange & {
  bloComment?: true
  bloCommentActive?: true
  bloCommentId?: string
  bloCommentKind?: CommentKind
}

export type ResolvedCommentMap = {
  resolved: Map<string, ResolvedComment>
  ordered: NoteComment[]
  /** Per-root-block decoration ranges (for O(1) Slate `decorate` lookup). */
  byBlock: Map<Node, CommentDecorationRange[]>
  /** Set of covered inline-math element Nodes -> { active, commentId, kind }. */
  byMath: Map<Node, { commentId: string; active: boolean; kind: CommentKind }>
}

/**
 * Resolve all comments once per `(editor.children, comments, activeId)` snapshot
 * so Slate's per-node `decorate` stays O(1) and never scans the document on keystrokes.
 */
export function buildResolvedCommentMap(
  editor: Editor,
  comments: readonly NoteComment[],
  activeCommentId: string | null,
): ResolvedCommentMap {
  const resolved = new Map<string, ResolvedComment>()
  const byBlock = new Map<Node, CommentDecorationRange[]>()
  const byMath = new Map<Node, { commentId: string; active: boolean; kind: CommentKind }>()

  if (!comments.length) {
    return { resolved, ordered: [], byBlock, byMath }
  }

  for (const comment of comments) {
    const res = resolveCommentInEditor(editor, comment)
    if (!res) continue
    resolved.set(comment.id, res)
    const isActive = activeCommentId === comment.id
    if (!res.range) continue

    const rootNode = editor.children[res.blockIndex]
    if (!rootNode) continue
    let list = byBlock.get(rootNode)
    if (!list) {
      list = []
      byBlock.set(rootNode, list)
    }
    list.push({
      anchor: res.range.anchor,
      focus: res.range.focus,
      bloComment: true,
      ...(isActive ? { bloCommentActive: true } : {}),
      bloCommentId: comment.id,
      bloCommentKind: comment.kind,
    })

    for (const mathPath of res.mathPaths) {
      if (Node.has(editor, mathPath)) {
        const mathNode = Node.get(editor, mathPath)
        const existing = byMath.get(mathNode)
        if (!existing || isActive || (existing.kind === 'note' && comment.kind === 'question' && !existing.active)) {
          byMath.set(mathNode, { commentId: comment.id, active: isActive, kind: comment.kind })
        }
      }
    }
  }

  const ordered = [...comments].sort((a, b) => {
    const ra = resolved.get(a.id)
    const rb = resolved.get(b.id)
    if (ra && rb) {
      if (ra.blockIndex !== rb.blockIndex) return ra.blockIndex - rb.blockIndex
      const ca = a.cell ?? [-1, -1]
      const cb = b.cell ?? [-1, -1]
      if (ca[0] !== cb[0]) return ca[0] - cb[0]
      if (ca[1] !== cb[1]) return ca[1] - cb[1]
      return ra.offset - rb.offset
    }
    if (ra) return -1
    if (rb) return 1
    return (a.line ?? Infinity) - (b.line ?? Infinity)
  })

  return { resolved, ordered, byBlock, byMath }
}

/** Compute the H1..H5 heading breadcrumb above `blockIndex` for sidebar display and AI export. */
export function headingBreadcrumbForBlock(editor: Editor, blockIndex: number): string[] {
  const stack: Array<{ level: number; text: string }> = []
  const limit = Math.min(blockIndex, editor.children.length - 1)
  for (let i = 0; i <= limit; i++) {
    const node = editor.children[i]
    if (!Element.isElement(node)) continue
    let heading: (Element & { type: 'heading'; level: number }) | null = null
    if (node.type === 'heading') {
      heading = node as Element & { type: 'heading'; level: number }
    } else if (isListBlock(node) && Element.isElement(node.children[0]) && node.children[0].type === 'heading') {
      heading = node.children[0] as Element & { type: 'heading'; level: number }
    }
    if (!heading) continue
    const text = Node.string(heading).trim()
    if (!text) continue
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop()
    stack.push({ level: heading.level, text })
  }
  return stack.map(item => item.text)
}
