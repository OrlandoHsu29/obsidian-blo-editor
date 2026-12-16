export type CommentReply = {
  id: string
  body: string
}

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
  /** User's question or comment body. */
  body: string
  /** Whether the comment has been resolved; resolved comments hide body underlines by default. */
  resolved: boolean
  /** Saved replies (e.g., AI answers pasted by the user). */
  replies?: CommentReply[]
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
}

export type CommentExportMode = 'standard' | 'minimal'
