import { Editor, Element, Node } from 'slate'
import { aiQuoteMarkdown } from '../ai-quote-markdown'
import { ui } from '../wysimark/utils/translations'
import { headingBreadcrumbForBlock } from './anchor'
import { resolveCommentLinesInMarkdown } from './codec'
import { findOrganizedQaBlock } from './qa-builder'
import { getResolvedComments } from './store'
import type { CommentExportMode, NoteComment } from './types'

const MAX_CONTEXT_CHARS = 600

function codeSpan(value: string): string {
  const delimiter = '`'.repeat(1 + Math.max(0, ...Array.from(value.matchAll(/`+/g), ([run]) => run.length)))
  const pad = value.startsWith('`') || value.endsWith('`') ? ' ' : ''
  return `${delimiter}${pad}${value}${pad}${delimiter}`
}

function compactContext(text: string, quote: string): string {
  const trimmed = text.trim()
  if (trimmed.length <= MAX_CONTEXT_CHARS) return trimmed
  const idx = trimmed.indexOf(quote)
  if (idx < 0) return `${trimmed.slice(0, MAX_CONTEXT_CHARS).trimEnd()}…`
  const half = Math.floor((MAX_CONTEXT_CHARS - quote.length) / 2)
  const start = Math.max(0, idx - Math.max(80, half))
  const end = Math.min(trimmed.length, idx + quote.length + Math.max(80, half))
  return `${start > 0 ? '…' : ''}${trimmed.slice(start, end).trim()}${end < trimmed.length ? '…' : ''}`
}

function extractLocalContext(
  editor: Editor,
  blockIndex: number,
  comment: NoteComment,
  htmlToMarkdown: (html: string) => string,
): string {
  const node = editor.children[blockIndex]
  if (!Element.isElement(node)) return ''
  // For tables, extract only the header row (when enabled) plus the anchored row
  // so a long table never floods the AI prompt with unrelated rows.
  if (node.type === 'table' && comment.cell) {
    const [rowIdx] = comment.cell
    const rows = node.children
    const keep: typeof rows = []
    if (node.headerRow !== false && rows[0] && rowIdx !== 0) keep.push(rows[0])
    if (rows[rowIdx]) keep.push(rows[rowIdx])
    if (keep.length) {
      const sliced = { ...node, children: keep } as Element
      return compactContext(aiQuoteMarkdown([sliced], htmlToMarkdown), comment.quote)
    }
  }
  const md = aiQuoteMarkdown([node], htmlToMarkdown)
  return compactContext(md || Node.string(node), comment.quote)
}

export function buildCommentsAiPrompt({
  editor,
  notePath,
  comments,
  mode = 'standard',
  includeNotes = false,
  htmlToMarkdown = html => html,
  markdown,
}: {
  editor: Editor
  notePath: string
  comments: readonly NoteComment[]
  mode?: CommentExportMode
  includeNotes?: boolean
  htmlToMarkdown?: (html: string) => string
  markdown?: string
}): string | null {
  const resolvedMap = getResolvedComments(editor)
  const isEligible = (c: NoteComment) =>
    c.kind === 'note' ? includeNotes : !findOrganizedQaBlock(editor, c)
  const eligibleIds = new Set(comments.filter(isEligible).map(c => c.id))
  const ordered = resolvedMap.ordered.filter(c => eligibleIds.has(c.id))
  const targets = ordered.length ? ordered : comments.filter(isEligible)
  if (!targets.length) return null

  const bodyMd = markdown ?? editor.getMarkdown()
  const lineMap = resolveCommentLinesInMarkdown(bodyMd, targets)
  const allNotes = targets.every(c => c.kind === 'note')
  const isSingle = targets.length === 1

  const intro = allNotes
    ? (mode === 'minimal'
        ? ui('请参考以下笔记划线与批注处理我的请求（如修改或补充对应文段）。优先查看本机笔记对应行号附近上下文，需要更多背景时再按需展开阅读。')
        : ui('请参考以下笔记划线与批注处理我的请求（如修改或补充对应文段）。已附局部上下文，需要更多背景时可按本机路径与行号渐进读取。'))
    : isSingle
      ? (mode === 'minimal'
          ? ui('请回答以下笔记疑问。优先结合本机笔记对应行号附近上下文作答，需要更完整背景时再按需展开阅读。')
          : ui('请回答以下笔记疑问。已附局部上下文，需要更多背景时可按本机路径与行号渐进读取。'))
      : (mode === 'minimal'
          ? ui('请按 #1、#2 编号逐条回答以下笔记疑问。优先结合本机笔记对应行号附近上下文作答，需要更完整背景时再按需展开阅读。')
          : ui('请按 #1、#2 编号逐条回答以下笔记疑问。已附局部上下文，需要更多背景时可按本机路径与行号渐进读取。'))

  const lines: string[] = [
    intro,
    '',
    `- **${ui('本机笔记路径')}**：${codeSpan(notePath)}`,
  ]

  let lastSection = ''
  targets.forEach((comment, idx) => {
    const num = idx + 1
    const res = resolvedMap.resolved.get(comment.id)
    const line = lineMap.get(comment.id) ?? comment.line
    const breadcrumb = res ? headingBreadcrumbForBlock(editor, res.blockIndex) : []
    const section = breadcrumb.join(' > ')

    if (section && section !== lastSection) {
      lines.push('', `### ${section}`)
      lastSection = section
    }

    if (isSingle) {
      lines.push('')
      if (line) lines.push(`> ${ui('位置')}：${ui('约 L{line}', { line })}`)
    } else {
      const lineTag = line ? ` (${ui('约 L{line}', { line })})` : ''
      lines.push('', `#### #${num}${lineTag}`)
    }
    lines.push(`> ${ui('划线原文')}：${codeSpan(comment.quote)}`)

    if (mode === 'standard' && res) {
      const ctx = extractLocalContext(editor, res.blockIndex, comment, htmlToMarkdown)
      if (ctx && ctx !== comment.quote) {
        const quotedCtx = ctx.split('\n').map(l => `> ${l}`).join('\n')
        lines.push(`> ${ui('局部上下文')}：\n${quotedCtx}`)
      }
    }

    const label = comment.kind === 'note' ? ui('批注／修改意见') : ui('疑问')
    lines.push(`**${label}**：${comment.body.trim()}`)
  })

  lines.push('')
  return lines.join('\n')
}
