export type CommentKind = 'question' | 'note'

export type NoteComment = {
  id: string
  /** Root block ID (`^blo-...`) assigned on the anchored top-level block. */
  block?: string
  /** Table cell `[row, col]` coordinates when anchored inside a table cell. */
  cell?: [number, number]
  /** 1-based line number in the saved Markdown file (refreshed on save for AI random access). */
  line?: number
  /** Quoted readable text (includes inline code and inline math LaTeX). */
  quote: string
  /** Up to 12 chars immediately preceding the quote inside the container for disambiguation. */
  pre?: string
  /** Up to 12 chars immediately following the quote inside the container for disambiguation. */
  suf?: string
  /** User's question or annotation body. */
  body: string
  /** `question` (疑问, eligible for AI batch quotes) or `note` (注释, margin explanation). */
  kind: CommentKind
  /** Root block ID (`^blo-qa-...`) when this comment has been organized into the note's Q&A section. */
  qaBlock?: string
}

export type CommentDraft = {
  block?: string
  cell?: [number, number]
  quote: string
  pre?: string
  suf?: string
  /** Temporary fallback path if block ID was not yet assigned. */
  blockIndex?: number
  /** Preview tag while composing (`question` by default). */
  kind?: CommentKind
}

export type CommentExportMode = 'standard' | 'minimal'
