import { Element } from 'slate'
import type { Editor, Node } from 'slate'
import { customAlphabet } from 'nanoid'
import { buildResolvedCommentMap } from './anchor'
import type { ResolvedCommentMap } from './anchor'
import type { CommentDraft, NoteComment } from './types'

const randomId = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 8)
export const nextCommentId = () => `c-${randomId()}`
export const nextReplyId = () => `r-${randomId()}`

export type CommentState = {
  comments: NoteComment[]
  activeId: string | null
  draft: CommentDraft | null
  version: number
  /** Increments only when editor-body comment decorations (anchors or activeId) change. */
  decorationVersion: number
}

type StoreEntry = {
  state: CommentState
  listeners: Set<() => void>
  onPersist?: () => void
  cache?: {
    children: Editor['children']
    comments: NoteComment[]
    activeId: string | null
    map: ResolvedCommentMap
  }
}

const stores = new WeakMap<Editor, StoreEntry>()
const lastQaPresence = new WeakMap<Editor, string>()

function computeQaPresenceSignature(editor: Editor, comments: readonly NoteComment[]): string | null {
  const tracked: string[] = []
  for (const c of comments) {
    if (c.qaBlock) tracked.push(c.qaBlock)
  }
  if (!tracked.length) return null
  const present = new Set<string>()
  for (const node of editor.children) {
    if (Element.isElement(node) && node.__blockId) present.add(node.__blockId)
  }
  return tracked.map(id => (present.has(id) ? '1' : '0')).join('')
}

function recordQaPresence(editor: Editor, comments: readonly NoteComment[]): void {
  const sig = computeQaPresenceSignature(editor, comments)
  if (sig === null) lastQaPresence.delete(editor)
  else lastQaPresence.set(editor, sig)
}

function getEntry(editor: Editor): StoreEntry {
  let entry = stores.get(editor)
  if (!entry) {
    entry = {
      state: { comments: [], activeId: null, draft: null, version: 0, decorationVersion: 0 },
      listeners: new Set(),
    }
    stores.set(editor, entry)
  }
  return entry
}

function emit(entry: StoreEntry, persist = false, affectsDecorations = false) {
  entry.state = {
    ...entry.state,
    version: entry.state.version + 1,
    ...(affectsDecorations ? { decorationVersion: entry.state.decorationVersion + 1 } : {}),
  }
  entry.cache = undefined
  for (const listener of entry.listeners) listener()
  if (persist) entry.onPersist?.()
}

export function subscribeEditorComments(editor: Editor, listener: () => void): () => void {
  const entry = getEntry(editor)
  entry.listeners.add(listener)
  return () => { entry.listeners.delete(listener) }
}

export function setEditorCommentsPersistHandler(editor: Editor, handler: (() => void) | undefined): void {
  getEntry(editor).onPersist = handler
}

export function getEditorCommentState(editor: Editor): CommentState {
  return getEntry(editor).state
}

export function getEditorComments(editor: Editor): NoteComment[] {
  return getEntry(editor).state.comments
}

/** Replace all comments on load / external reload without triggering a save loop. */
export function setEditorComments(editor: Editor, comments: NoteComment[]): void {
  const entry = getEntry(editor)
  entry.state = {
    comments,
    activeId: entry.state.activeId && comments.some(c => c.id === entry.state.activeId) ? entry.state.activeId : null,
    draft: null,
    version: entry.state.version + 1,
    decorationVersion: entry.state.decorationVersion + 1,
  }
  entry.cache = undefined
  recordQaPresence(editor, comments)
  for (const listener of entry.listeners) listener()
}

export function setActiveCommentId(editor: Editor, activeId: string | null): void {
  const entry = getEntry(editor)
  if (entry.state.activeId === activeId) return
  entry.state = {
    ...entry.state,
    activeId,
    version: entry.state.version + 1,
    decorationVersion: entry.state.decorationVersion + 1,
  }
  entry.cache = undefined
  for (const listener of entry.listeners) listener()
}

export function setCommentDraft(editor: Editor, draft: CommentDraft | null): void {
  const entry = getEntry(editor)
  entry.state = { ...entry.state, draft, version: entry.state.version + 1 }
  for (const listener of entry.listeners) listener()
}

export function addEditorComment(editor: Editor, draft: CommentDraft, body: string): NoteComment {
  const entry = getEntry(editor)
  const item: NoteComment = {
    id: nextCommentId(),
    ...(draft.block ? { block: draft.block } : {}),
    ...(draft.cell ? { cell: draft.cell } : {}),
    quote: draft.quote,
    ...(draft.pre ? { pre: draft.pre } : {}),
    ...(draft.suf ? { suf: draft.suf } : {}),
    body: body.trim(),
    resolved: false,
  }
  entry.state = {
    ...entry.state,
    comments: [...entry.state.comments, item],
    activeId: item.id,
    draft: null,
  }
  emit(entry, true, true)
  return item
}

export function updateEditorComment(
  editor: Editor,
  id: string,
  patch: Partial<Pick<NoteComment, 'body' | 'resolved' | 'replies' | 'qaBlock'>>,
): void {
  const entry = getEntry(editor)
  let changed = false
  const next = entry.state.comments.map(c => {
    if (c.id !== id) return c
    changed = true
    return { ...c, ...patch }
  })
  if (!changed) return
  entry.state = { ...entry.state, comments: next }
  recordQaPresence(editor, next)
  emit(entry, true, false)
}

/**
 * Synchronous, zero-lag presence check called on Slate document mutations.
 * Returns immediately when no comment carries `qaBlock`, and only notifies sidebar
 * subscribers when an organized Q&A block actually appeared or disappeared (delete / undo / redo).
 */
export function syncQaBlockPresence(editor: Editor): void {
  const entry = stores.get(editor)
  if (!entry) return
  const sig = computeQaPresenceSignature(editor, entry.state.comments)
  if (sig === null) {
    lastQaPresence.delete(editor)
    return
  }
  const prev = lastQaPresence.get(editor)
  lastQaPresence.set(editor, sig)
  if (prev !== undefined && prev !== sig) {
    entry.state = { ...entry.state, version: entry.state.version + 1 }
    entry.cache = undefined
    for (const listener of entry.listeners) listener()
  }
}

export function setCommentQaBlocks(editor: Editor, mapping: ReadonlyMap<string, string>): void {
  if (!mapping.size) return
  const entry = getEntry(editor)
  let touched = false
  let changed = false
  const next = entry.state.comments.map(c => {
    const qaBlock = mapping.get(c.id)
    if (!qaBlock) return c
    touched = true
    if (c.qaBlock === qaBlock) return c
    changed = true
    return { ...c, qaBlock }
  })
  if (!touched) return
  if (changed) entry.state = { ...entry.state, comments: next }
  recordQaPresence(editor, changed ? next : entry.state.comments)
  emit(entry, true)
}

/** Notify sidebar subscribers when the note body changes (e.g., undo/delete of an organized Q&A block) without triggering a save. */
export function notifyCommentDocumentChanged(editor: Editor): void {
  const entry = stores.get(editor)
  if (!entry || !entry.state.comments.some(c => c.qaBlock)) return
  entry.state = { ...entry.state, version: entry.state.version + 1 }
  entry.cache = undefined
  recordQaPresence(editor, entry.state.comments)
  for (const listener of entry.listeners) listener()
}

export function deleteEditorComment(editor: Editor, id: string): void {
  const entry = getEntry(editor)
  const next = entry.state.comments.filter(c => c.id !== id)
  if (next.length === entry.state.comments.length) return
  entry.state = {
    ...entry.state,
    comments: next,
    activeId: entry.state.activeId === id ? null : entry.state.activeId,
  }
  recordQaPresence(editor, next)
  emit(entry, true, true)
}

export function addCommentReply(editor: Editor, commentId: string, body: string): void {
  const trimmed = body.trim()
  if (!trimmed) return
  const entry = getEntry(editor)
  const target = entry.state.comments.find(c => c.id === commentId)
  if (!target) return
  const replies = [...(target.replies ?? []), { id: nextReplyId(), body: trimmed }]
  updateEditorComment(editor, commentId, { replies })
}

export function updateCommentReply(editor: Editor, commentId: string, replyId: string, body: string): void {
  const trimmed = body.trim()
  if (!trimmed) return
  const entry = getEntry(editor)
  const target = entry.state.comments.find(c => c.id === commentId)
  if (!target?.replies) return
  const replies = target.replies.map(r => r.id === replyId ? { ...r, body: trimmed } : r)
  updateEditorComment(editor, commentId, { replies })
}

export function deleteCommentReply(editor: Editor, commentId: string, replyId: string): void {
  const entry = getEntry(editor)
  const target = entry.state.comments.find(c => c.id === commentId)
  if (!target?.replies) return
  const replies = target.replies.filter(r => r.id !== replyId)
  updateEditorComment(editor, commentId, { replies: replies.length ? replies : undefined })
}

/** Memoized per `(editor.children, comments, activeId)` for O(1) Slate decorate lookups. */
export function getResolvedComments(editor: Editor): ResolvedCommentMap {
  const entry = getEntry(editor)
  const { comments, activeId } = entry.state
  const cached = entry.cache
  if (cached && cached.children === editor.children && cached.comments === comments && cached.activeId === activeId) {
    return cached.map
  }
  const map = buildResolvedCommentMap(editor, comments, activeId)
  entry.cache = { children: editor.children, comments, activeId, map }
  return map
}

export function getMathCommentDecoration(editor: Editor, node: Node): { commentId: string; active: boolean } | undefined {
  const entry = stores.get(editor)
  if (!entry || !entry.state.comments.length) return undefined
  return getResolvedComments(editor).byMath.get(node)
}
