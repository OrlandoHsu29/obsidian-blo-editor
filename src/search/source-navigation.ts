import { Editor, Element, Node, Range } from 'slate'
import { isEditorSpacer } from '../blocks/model'
import { findText } from './model'

const FRONTMATTER_PREFIX = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/
const BLOCK_META_COMMENT = /^<!--\s*wysimark-[a-z0-9-]+:v\d+\s+[\s\S]*?-->\s*$/i

export type SearchMatchTarget = {
  blockIndex: number
  range?: Range
}

export function lineNumberAt(text: string, offset: number): number {
  const limit = Math.max(0, Math.min(offset, text.length))
  let count = 0
  for (let index = 0; index < limit; index++) if (text.charCodeAt(index) === 10) count++
  return count
}

/** Strip common inline Markdown tokens so raw search snippets match rendered Slate text. */
export function stripInlineMarkdown(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[*_~`]+/g, '')
}

function stripBlockPrefix(line: string): string {
  return line
    .replace(/^\s*(?:>\s*)+/, '')
    .replace(/^\s{0,3}(?:#{1,6}\s+|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/, '')
}

function normalizeForMatch(value: string): string {
  return stripInlineMarkdown(stripBlockPrefix(value)).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Compute non-comment body text length and character offset of `bodyOffset`, ignoring Blo metadata lines. */
function cleanBodyRatio(body: string, bodyOffset: number): number {
  const lines = body.split('\n')
  let cleanTotal = 0, cleanBefore = 0, rawCursor = 0
  for (const line of lines) {
    const lineEnd = rawCursor + line.length
    const isMeta = BLOCK_META_COMMENT.test(line.trim())
    if (!isMeta) {
      const stripped = normalizeForMatch(line)
      if (bodyOffset <= rawCursor) {
        // already passed target
      } else if (bodyOffset >= lineEnd) {
        cleanBefore += stripped.length + 1
      } else {
        const fraction = line.length > 0 ? (bodyOffset - rawCursor) / line.length : 0
        cleanBefore += Math.round(stripped.length * fraction)
      }
      cleanTotal += stripped.length + 1
    }
    rawCursor = lineEnd + 1
  }
  return cleanTotal > 0 ? Math.max(0, Math.min(1, cleanBefore / cleanTotal)) : 0
}

/**
 * Locate the exact rendered Range and top-level block for an Obsidian sidebar
 * search hit without serializing the editor document.
 *
 * Uses raw line context + position ratio to disambiguate repeated matches even
 * when disk Markdown differs from canonical Blo serialization.
 */
export function locateSearchMatch(editor: Editor, rawContent: string, hit: [number, number]): SearchMatchTarget | undefined {
  if (!rawContent || hit[0] < 0 || hit[1] <= hit[0] || hit[1] > rawContent.length) return undefined

  const fmMatch = FRONTMATTER_PREFIX.exec(rawContent)
  const fmLength = fmMatch ? fmMatch[0].length : 0
  // Match is inside YAML frontmatter (not rendered in the body editor).
  if (hit[1] <= fmLength) return undefined

  const body = rawContent.slice(fmLength).replace(/\r\n/g, '\n')
  // Adjust offset after CRLF normalization inside the body.
  const rawBodyBefore = rawContent.slice(fmLength, hit[0])
  const bodyStart = rawBodyBefore.replace(/\r\n/g, '\n').length
  const rawNeedle = rawContent.slice(hit[0], hit[1]).replace(/\r\n/g, '\n')
  const plainNeedle = stripInlineMarkdown(rawNeedle).trim()
  const needle = rawNeedle.trim() ? rawNeedle : plainNeedle

  // Extract the raw source line containing the hit for context matching.
  const lineStart = body.lastIndexOf('\n', Math.max(0, bodyStart - 1)) + 1
  const nextNewline = body.indexOf('\n', bodyStart)
  const lineEnd = nextNewline < 0 ? body.length : nextNewline
  const rawLine = body.slice(lineStart, lineEnd)
  const lineBeforeHit = body.slice(lineStart, bodyStart)
  const normLine = normalizeForMatch(rawLine)
  const normBefore = normalizeForMatch(lineBeforeHit)
  const normAfter = normalizeForMatch(body.slice(bodyStart + rawNeedle.length, lineEnd))

  const targetRatio = cleanBodyRatio(body, bodyStart)

  // Compute cumulative character positions of each top-level editor block.
  const blockTexts: string[] = []
  const blockOffsets: number[] = []
  let totalChars = 0
  for (let i = 0; i < editor.children.length; i++) {
    const child = editor.children[i]
    blockOffsets.push(totalChars)
    if (!Element.isElement(child) || isEditorSpacer(child)) {
      blockTexts.push('')
      continue
    }
    const text = Node.string(child)
    blockTexts.push(text)
    totalChars += text.length + 1
  }

  // Search rendered editor text: try raw needle first (case-insensitive), then stripped Markdown needle.
  let hits = needle.trim() ? findText(editor, needle, false) : []
  if (!hits.length && plainNeedle && plainNeedle !== needle) {
    hits = findText(editor, plainNeedle, false)
  }

  if (hits.length) {
    // Prefer exact-case hits when choosing among equally good candidates.
    const needleLower = (hits.length && needle.trim() ? needle : plainNeedle).toLowerCase()
    const beforeSlice = normBefore.slice(-24)
    const afterSlice = normAfter.slice(0, 24)

    // Group hits by block so we can score blocks by context + position ratio,
    // then pick the right occurrence within the winning block.
    const byBlock = new Map<number, Range[]>()
    for (const range of hits) {
      const idx = range.focus.path[0]
      let list = byBlock.get(idx)
      if (!list) byBlock.set(idx, list = [])
      list.push(range)
    }

    let bestBlock = hits[0].focus.path[0]
    let bestScore = -Infinity
    for (const [blockIndex] of byBlock) {
      const rendered = blockTexts[blockIndex].replace(/\s+/g, ' ').trim().toLowerCase()
      const blockRatio = totalChars > 0 ? blockOffsets[blockIndex] / totalChars : 0
      let score = -Math.abs(blockRatio - targetRatio) * 10
      if (normLine && rendered === normLine) score += 20
      else if (normLine && normLine.length >= 4 && (rendered.includes(normLine) || normLine.includes(rendered))) score += 12
      if (beforeSlice.length >= 3 && rendered.includes(beforeSlice)) score += 6
      if (afterSlice.length >= 3 && rendered.includes(afterSlice)) score += 6
      if (score > bestScore) {
        bestScore = score
        bestBlock = blockIndex
      }
    }

    const blockHits = byBlock.get(bestBlock)!
    if (blockHits.length === 1) {
      return { blockIndex: bestBlock, range: blockHits[0] }
    }

    // Multiple occurrences in the same block: count case-insensitive occurrences
    // in the stripped text before the hit on the same line (or pick closest context).
    let occurrence = 0
    if (needleLower) {
      let cursor = 0
      while (cursor < normBefore.length) {
        const at = normBefore.indexOf(needleLower, cursor)
        if (at < 0) break
        occurrence++
        cursor = at + needleLower.length
      }
    }
    const chosen = blockHits[Math.min(occurrence, blockHits.length - 1)]
    return { blockIndex: bestBlock, range: chosen }
  }

  // Fallback when the matched text is non-rendered Markdown syntax: jump to
  // the block closest to the normalized document position.
  let bestIndex = -1
  let bestDiff = Infinity
  for (let i = 0; i < editor.children.length; i++) {
    const child = editor.children[i]
    if (!Element.isElement(child) || isEditorSpacer(child)) continue
    const ratio = totalChars > 0 ? blockOffsets[i] / totalChars : i / Math.max(1, editor.children.length)
    const diff = Math.abs(ratio - targetRatio)
    if (diff < bestDiff) {
      bestDiff = diff
      bestIndex = i
    }
  }
  return bestIndex >= 0 ? { blockIndex: bestIndex } : undefined
}
