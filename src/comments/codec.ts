import { getLineEnding } from '../wysimark/convert/line-endings'
import { validBlockId } from '../blocks/block-reference'
import type { CommentReply, NoteComment } from './types'

const COMMENT_HEADER = '<!-- blo-comments:v1'
const COMMENT_FOOTER = '-->'

function sanitizeReply(raw: unknown): CommentReply | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.body !== 'string') return null
  return { id: r.id, body: r.body }
}

function sanitizeComment(raw: unknown): NoteComment | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as Record<string, unknown>
  if (typeof c.id !== 'string' || !c.id.trim()) return null
  if (typeof c.quote !== 'string' || !c.quote) return null
  if (typeof c.body !== 'string') return null
  const item: NoteComment = {
    id: c.id,
    quote: c.quote,
    body: c.body,
    resolved: c.resolved === true,
  }
  if (validBlockId(c.block)) item.block = c.block
  if (Array.isArray(c.cell) && c.cell.length === 2 &&
    Number.isInteger(c.cell[0]) && c.cell[0] >= 0 &&
    Number.isInteger(c.cell[1]) && c.cell[1] >= 0) {
    item.cell = [c.cell[0], c.cell[1]]
  }
  if (typeof c.line === 'number' && Number.isInteger(c.line) && c.line >= 1) item.line = c.line
  if (typeof c.pre === 'string' && c.pre) item.pre = c.pre
  if (typeof c.suf === 'string' && c.suf) item.suf = c.suf
  if (Array.isArray(c.replies)) {
    const replies = c.replies.map(sanitizeReply).filter((r): r is CommentReply => r !== null)
    if (replies.length) item.replies = replies
  }
  if (validBlockId(c.qaBlock)) item.qaBlock = c.qaBlock
  return item
}

/**
 * Extract the trailing `<!-- blo-comments:v1 ... -->` footer block from a note's
 * Markdown, leaving the editable document body completely free of comment tags.
 */
export function extractCommentsFromMarkdown(markdown: string): { body: string; comments: NoteComment[] } {
  if (!markdown.includes(COMMENT_HEADER)) return { body: markdown, comments: [] }
  const normalized = markdown.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')

  // Track fenced code blocks so literal examples inside code fences are ignored.
  let fence = ''
  let blockStart = -1
  let blockEnd = -1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const code = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (code) {
      if (!fence) {
        if (code[1][0] !== '`' || !code[2].includes('`')) fence = code[1]
      } else if (code[1][0] === fence[0] && code[1].length >= fence.length && !code[2].trim()) {
        fence = ''
      }
      continue
    }
    if (fence) continue
    if (line.trim() === COMMENT_HEADER) {
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() === COMMENT_FOOTER) {
          // Only treat as our footer when nothing non-whitespace follows it.
          const trailing = lines.slice(j + 1).every(l => !l.trim())
          if (trailing) {
            blockStart = i
            blockEnd = j
          }
          break
        }
      }
    }
  }
  if (blockStart < 0 || blockEnd < 0) return { body: markdown, comments: [] }

  const payload = lines.slice(blockStart + 1, blockEnd).join('\n').trim()
  let comments: NoteComment[] = []
  try {
    const parsed = JSON.parse(payload) as { v?: number; items?: unknown[] }
    if (parsed && Array.isArray(parsed.items)) {
      const seen = new Set<string>()
      for (const raw of parsed.items) {
        const item = sanitizeComment(raw)
        if (item && !seen.has(item.id)) {
          seen.add(item.id)
          comments.push(item)
        }
      }
    }
  } catch {
    // Preserve raw markdown untouched if the footer JSON is corrupted.
    return { body: markdown, comments: [] }
  }

  let cutEnd = blockStart
  while (cutEnd > 0 && !lines[cutEnd - 1].trim()) cutEnd--
  const eol = getLineEnding(markdown)
  const hadTrailingNewline = /\r?\n$/.test(markdown)
  const stripped = lines.slice(0, cutEnd).join(eol) + (cutEnd > 0 && hadTrailingNewline ? eol : '')
  return { body: stripped, comments }
}

/**
 * Locate each comment's 1-based line number in `body` so AI agents can jump
 * directly to the exact passage via partial line reads without scanning the whole file.
 */
export function resolveCommentLinesInMarkdown(body: string, comments: readonly NoteComment[]): Map<string, number> {
  const result = new Map<string, number>()
  if (!comments.length) return result
  const lines = body.replace(/\r\n/g, '\n').split('\n')

  // Map `^blockId` -> 1-based line index of the block (for standalone `^id` after tables/code blocks,
  // point to the block's first content line so AI reads the actual block rather than trailing blank lines).
  const blockLine = new Map<string, number>()
  const blockSpan = new Map<string, [number, number]>()
  let lastNonEmptyStart = 1
  let inBlock = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) {
      inBlock = false
      continue
    }
    if (trimmed.startsWith('<!-- wysimark-block:v1 ')) {
      inBlock = false
      continue
    }
    const standalone = trimmed.match(/^\^([A-Za-z0-9-]+)$/)
    if (standalone) {
      // Standalone block ID follows a table, code block, or math block.
      let end = i
      while (end > 0 && !lines[end - 1].trim()) end--
      let start = end
      while (start > 1 && lines[start - 2].trim() && !lines[start - 2].trim().startsWith('<!-- wysimark-block:v1 ')) {
        start--
      }
      blockLine.set(standalone[1], Math.max(1, start))
      blockSpan.set(standalone[1], [Math.max(1, start), Math.max(1, end)])
      inBlock = false
      continue
    }
    if (!inBlock) {
      lastNonEmptyStart = i + 1
      inBlock = true
    }
    const inline = line.match(/(?:^|\s)\^([A-Za-z0-9-]+)\s*$/)
    if (inline) {
      blockLine.set(inline[1], i + 1)
      blockSpan.set(inline[1], [lastNonEmptyStart, i + 1])
    }
  }

  for (const comment of comments) {
    if (comment.block) {
      const span = blockSpan.get(comment.block)
      if (span) {
        const [start, end] = span
        // Refine inside multi-line blocks (e.g. tables) by finding the quote substring.
        const probe = comment.quote.slice(0, 24).trim()
        let found = blockLine.get(comment.block) ?? start
        if (probe) {
          for (let lineNo = start; lineNo <= end; lineNo++) {
            if (lines[lineNo - 1]?.includes(probe)) {
              found = lineNo
              break
            }
          }
        }
        result.set(comment.id, found)
        continue
      }
    }
    // Fallback: search by quote substring when no block ID is available.
    const probe = comment.quote.slice(0, 24).trim()
    if (probe) {
      const idx = lines.findIndex(line => line.includes(probe))
      if (idx >= 0) result.set(comment.id, idx + 1)
    }
  }
  return result
}

/** Escape `--` inside JSON so it can never prematurely terminate an HTML comment. */
function serializeCommentPayload(comments: readonly NoteComment[]): string {
  const compact = comments.map(c => {
    const out: Record<string, unknown> = { id: c.id }
    if (c.block) out.block = c.block
    if (c.cell) out.cell = c.cell
    if (typeof c.line === 'number' && c.line >= 1) out.line = c.line
    out.quote = c.quote
    if (c.pre) out.pre = c.pre
    if (c.suf) out.suf = c.suf
    out.body = c.body
    out.resolved = !!c.resolved
    if (c.replies?.length) out.replies = c.replies.map(r => ({ id: r.id, body: r.body }))
    if (c.qaBlock) out.qaBlock = c.qaBlock
    return out
  })
  return JSON.stringify({ v: 1, items: compact }).replace(/--/g, '\\u002d\\u002d')
}

/**
 * Append the `<!-- blo-comments:v1 ... -->` footer block to `body`.
 * Returns `body` untouched when `comments` is empty so notes without comments carry zero metadata.
 */
export function appendCommentsToMarkdown(body: string, comments: readonly NoteComment[]): string {
  if (!comments.length) return body
  const eol = getLineEnding(body)
  const lineMap = resolveCommentLinesInMarkdown(body, comments)
  const updated = comments.map(c => {
    const line = lineMap.get(c.id) ?? c.line
    return line !== undefined ? { ...c, line } : c
  })
  const trimmedBody = body.replace(/(?:\r?\n)+$/, '')
  const footer = `${COMMENT_HEADER}${eol}${serializeCommentPayload(updated)}${eol}${COMMENT_FOOTER}${eol}`
  return trimmedBody ? `${trimmedBody}${eol}${eol}${footer}` : footer
}
