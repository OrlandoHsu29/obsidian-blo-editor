import * as React from 'react'
import { createRoot, Root } from 'react-dom/client'
import { App, Component, ItemView, Keymap, MarkdownRenderer, Notice, WorkspaceLeaf } from 'obsidian'
import type { Editor } from 'slate'
import { ui } from '../wysimark/utils/translations'
import type BloEditorPlugin from '../main'
import type { BloView } from '../BloView'
import { headingBreadcrumbForBlock } from './anchor'
import { resolveCommentLinesInMarkdown } from './codec'
import { findOrganizedQaBlock, insertCommentIntoQa, insertCommentsIntoQa } from './qa-builder'
import {
  addCommentReply,
  addEditorComment,
  deleteCommentReply,
  deleteEditorComment,
  getEditorCommentState,
  getResolvedComments,
  setActiveCommentId,
  setCommentDraft,
  subscribeEditorComments,
  syncQaBlockPresence,
  updateCommentReply,
  updateEditorComment,
} from './store'
import type { CommentExportMode, NoteComment } from './types'

export const VIEW_TYPE_BLO_COMMENTS = 'blo-comments-view'
export const COMMENTS_PER_PAGE = 5

type FilterTab = 'unresolved' | 'resolved'

export interface CommentsHostView {
  readonly currentFile: { path: string; basename: string } | null
  readonly editor: Editor | null
  readonly readOnly: boolean
  navigateToComment(commentId: string): void
  navigateToQaBlock(blockId: string): void
  copyCommentsForAi(mode: CommentExportMode, target?: string | readonly string[]): void
}

function handleCommentTextareaKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  setValue: (next: string) => void,
  onSubmit: () => void,
  onCancel: () => void,
) {
  if (e.nativeEvent.isComposing || e.keyCode === 229) return
  if (e.key === 'Escape') {
    e.preventDefault()
    onCancel()
    return
  }
  if (e.key !== 'Enter') return
  if (e.shiftKey) return
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault()
    const el = e.currentTarget
    const start = el.selectionStart ?? value.length
    const end = el.selectionEnd ?? value.length
    setValue(`${value.slice(0, start)}\n${value.slice(end)}`)
    const win = el.ownerDocument.defaultView ?? window
    win.requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1))
    return
  }
  if (e.altKey) return
  e.preventDefault()
  onSubmit()
}

const CollapsibleCommentMarkdown = React.memo(function CollapsibleCommentMarkdown({
  app,
  sourcePath,
  text,
  className,
}: {
  app: App
  sourcePath: string
  text: string
  className: string
}) {
  const [expanded, setExpanded] = React.useState(false)
  const [overflows, setOverflows] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const expandedRef = React.useRef(expanded)
  expandedRef.current = expanded

  const measureOverflow = React.useCallback(() => {
    const el = containerRef.current
    if (!el || expandedRef.current) return
    if (el.clientWidth === 0 && el.clientHeight === 0) return
    const next = el.scrollHeight > el.clientHeight + 2
    setOverflows(prev => (prev === next ? prev : next))
  }, [])

  React.useEffect(() => {
    const hostEl = contentRef.current
    if (!hostEl) return
    let cancelled = false
    const component = new Component()
    component.load()
    const target = hostEl.createDiv({ cls: 'blo-comment-md-content' })

    void MarkdownRenderer.render(app, text, target, sourcePath, component)
      .then(() => {
        if (cancelled) return
        const win = hostEl.ownerDocument.defaultView ?? window
        measureOverflow()
        win.requestAnimationFrame(measureOverflow)
      })
      .catch(() => {
        if (cancelled) return
        target.setText(text)
        measureOverflow()
      })

    return () => {
      cancelled = true
      component.unload()
      target.remove()
    }
  }, [app, sourcePath, text, measureOverflow])

  React.useLayoutEffect(() => {
    const container = containerRef.current
    const content = contentRef.current
    if (!container || !content) return
    measureOverflow()
    const Observer = container.ownerDocument.defaultView?.ResizeObserver
    if (!Observer) return
    const observer = new Observer(entries => {
      for (const entry of entries) {
        if (entry.contentRect.width === 0 && entry.contentRect.height === 0) return
      }
      measureOverflow()
    })
    observer.observe(container)
    observer.observe(content)
    return () => observer.disconnect()
  }, [measureOverflow])

  React.useLayoutEffect(() => {
    if (!expanded) measureOverflow()
  }, [expanded, measureOverflow])

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    const internalLink = target?.closest?.('a.internal-link') as HTMLAnchorElement | null
    if (internalLink) {
      e.preventDefault()
      e.stopPropagation()
      const href = internalLink.getAttribute('data-href') ?? internalLink.getAttribute('href')
      if (href) {
        void app.workspace.openLinkText(href, sourcePath, Keymap.isModEvent(e.nativeEvent))
      }
      return
    }
    if (target?.closest?.('a, button, input')) {
      e.stopPropagation()
    }
  }

  return (
    <div className="blo-comment-collapsible">
      <div
        ref={containerRef}
        className={`${className} blo-comment-md markdown-rendered${!expanded ? ' is-clamped' : ''}${!expanded && overflows ? ' has-overflow' : ''}`}
        onClick={handleClick}
      >
        <div ref={contentRef} className="blo-comment-md-inner" />
      </div>
      {(overflows || expanded) && (
        <button
          type="button"
          className="blo-comment-expand-btn"
          onClick={e => {
            e.stopPropagation()
            setExpanded(prev => !prev)
          }}
        >
          {expanded ? ui('收起') : ui('展开')}
        </button>
      )}
    </div>
  )
})

function CommentsPanel({
  app,
  host,
  revealRequest,
}: {
  app: App
  host: CommentsHostView | null
  revealRequest: { commentId: string; seq: number } | null
}) {
  const editor = host?.editor ?? null
  const [filter, setFilter] = React.useState<FilterTab>('unresolved')
  const [page, setPage] = React.useState(1)
  const [draftBody, setDraftBody] = React.useState('')
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editingBody, setEditingBody] = React.useState('')
  const [replyingToId, setReplyingToId] = React.useState<string | null>(null)
  const [replyBody, setReplyBody] = React.useState('')
  const [editingReply, setEditingReply] = React.useState<{ commentId: string; replyId: string; body: string } | null>(null)
  const [pendingDelete, setPendingDelete] = React.useState<
    | { kind: 'comment'; commentId: string }
    | { kind: 'reply'; commentId: string; replyId: string }
    | null
  >(null)
  const draftInputRef = React.useRef<HTMLTextAreaElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const pendingJumpIdRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!pendingDelete) return
    const doc = listRef.current?.ownerDocument ?? document
    const win = doc.defaultView ?? window
    const timer = win.setTimeout(() => setPendingDelete(null), 3000)
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest?.('[data-blo-delete-confirm="true"]')) return
      setPendingDelete(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingDelete(null)
    }
    doc.addEventListener('pointerdown', onPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
    return () => {
      win.clearTimeout(timer)
      doc.removeEventListener('pointerdown', onPointerDown, true)
      doc.removeEventListener('keydown', onKeyDown, true)
    }
  }, [pendingDelete])

  const state = React.useSyncExternalStore(
    React.useCallback(listener => (editor ? subscribeEditorComments(editor, listener) : () => {}), [editor]),
    React.useCallback(() => (editor ? getEditorCommentState(editor) : null), [editor]),
    React.useCallback(() => null, []),
  )

  const draft = state?.draft ?? null
  const activeId = state?.activeId ?? null

  React.useEffect(() => {
    if (!draft) return
    setDraftBody('')
    if (listRef.current) listRef.current.scrollTop = 0
    const timer = window.setTimeout(() => draftInputRef.current?.focus(), 20)
    return () => window.clearTimeout(timer)
  }, [draft])

  const lastRevealSeqRef = React.useRef(0)

  const resolvedMap = editor && state ? getResolvedComments(editor) : null
  const ordered = resolvedMap?.ordered ?? []

  // Reset pagination when switching notes or tabs.
  React.useEffect(() => {
    setPage(1)
  }, [editor])

  const switchFilter = (next: FilterTab) => {
    setFilter(next)
    setPage(1)
    if (listRef.current) listRef.current.scrollTop = 0
  }

  React.useEffect(() => {
    if (!revealRequest || !ordered.length) return
    const target = ordered.find(c => c.id === revealRequest.commentId)
    if (!target) return
    let nextFilter: FilterTab = target.resolved ? 'resolved' : 'unresolved'
    if (nextFilter !== filter) setFilter(nextFilter)
    const nextVisible = ordered.filter(c => (nextFilter === 'unresolved' ? !c.resolved : c.resolved))
    const targetIdx = nextVisible.findIndex(c => c.id === target.id)
    if (targetIdx >= 0) {
      setPage(Math.floor(targetIdx / COMMENTS_PER_PAGE) + 1)
    }
  }, [revealRequest?.seq])

  // After creating a comment, jump to the page containing it so it stays in view.
  React.useEffect(() => {
    const targetId = pendingJumpIdRef.current
    if (!targetId) return
    const list = ordered.filter(c => (filter === 'unresolved' ? !c.resolved : c.resolved))
    const idx = list.findIndex(c => c.id === targetId)
    if (idx < 0) return
    pendingJumpIdRef.current = null
    setPage(Math.floor(idx / COMMENTS_PER_PAGE) + 1)
  }, [ordered, filter])

  const visibleAll = ordered.filter(c => (filter === 'unresolved' ? !c.resolved : c.resolved))
  const totalPages = Math.max(1, Math.ceil(visibleAll.length / COMMENTS_PER_PAGE))
  const currentPage = Math.min(page, totalPages)

  React.useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  React.useEffect(() => {
    const isExplicitReveal = !!revealRequest && revealRequest.seq !== lastRevealSeqRef.current
    const targetId = isExplicitReveal ? revealRequest!.commentId : activeId
    if (!targetId || !listRef.current) return
    const win = listRef.current.ownerDocument.defaultView ?? window
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(targetId)
      : targetId.replace(/["\\]/g, '\\$&')
    let innerFrame: number | null = null
    const frame = win.requestAnimationFrame(() => {
      innerFrame = win.requestAnimationFrame(() => {
        const card = listRef.current?.querySelector<HTMLElement>(`[data-comment-card="${escaped}"]`)
        if (!card) return
        if (isExplicitReveal && revealRequest) lastRevealSeqRef.current = revealRequest.seq
        card.scrollIntoView({ block: isExplicitReveal ? 'center' : 'nearest', behavior: 'smooth' })
        if (isExplicitReveal) {
          card.classList.remove('is-reveal-pulse')
          void card.offsetWidth
          card.classList.add('is-reveal-pulse')
        }
      })
    })
    return () => {
      win.cancelAnimationFrame(frame)
      if (innerFrame !== null) win.cancelAnimationFrame(innerFrame)
    }
  }, [activeId, revealRequest?.seq, filter, currentPage])

  const lineMap = React.useMemo(
    () => (editor && ordered.length ? resolveCommentLinesInMarkdown(editor.getMarkdown(), ordered) : new Map<string, number>()),
    [editor, editor?.children, state?.comments],
  )

  if (!host || !host.currentFile || !editor || !state || !resolvedMap) {
    return (
      <div className="blo-comments-pane">
        <div className="blo-comments-empty">{ui('打开 Blo 笔记后可在此管理划线评论')}</div>
      </div>
    )
  }

  const hasCommentReply = (c: NoteComment) => !!c.replies?.some(r => r.body.trim().length > 0)
  const unresolvedCount = ordered.filter(c => !c.resolved).length
  const resolvedCount = ordered.length - unresolvedCount
  const pendingQaCount = ordered.filter(c => c.resolved && hasCommentReply(c) && !findOrganizedQaBlock(editor, c)).length
  const pageStart = (currentPage - 1) * COMMENTS_PER_PAGE
  const visible = visibleAll.slice(pageStart, pageStart + COMMENTS_PER_PAGE)
  const unresolvedOrder = new Map<string, number>()
  let unresolvedSeq = 0
  for (const item of ordered) {
    if (!item.resolved) unresolvedOrder.set(item.id, ++unresolvedSeq)
  }

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage))
    if (clamped === currentPage) return
    setPage(clamped)
    if (listRef.current) listRef.current.scrollTop = 0
  }

  const submitDraft = () => {
    if (!draft) return
    const trimmed = draftBody.trim()
    if (!trimmed) {
      draftInputRef.current?.focus()
      return
    }
    const created = addEditorComment(editor, draft, trimmed)
    pendingJumpIdRef.current = created.id
    setDraftBody('')
    if (filter === 'resolved') setFilter('unresolved')
  }

  const handleInsertCommentToQa = (comment: NoteComment) => {
    if (host.readOnly) {
      new Notice(ui('请先切换到编辑模式再写入正文'))
      return
    }
    const res = insertCommentIntoQa(editor, comment, host.currentFile?.basename)
    if (res.added > 0) new Notice(ui('已整理入对应章节末尾的 Q&A'))
    else if (res.skipped > 0) new Notice(ui('该条评论已整理为 Q&A'))
  }

  const handleOrganizeAllResolvedToQa = () => {
    if (host.readOnly) {
      new Notice(ui('请先切换到编辑模式再写入正文'))
      return
    }
    const resolvedItems = ordered.filter(c => c.resolved && hasCommentReply(c))
    if (!resolvedItems.length) {
      new Notice(ui('当前没有含回复的已归档评论可整理'))
      return
    }
    const res = insertCommentsIntoQa(editor, resolvedItems, host.currentFile?.basename)
    if (res.added > 0) {
      new Notice(ui('已整理 {count} 条评论为 Q&A', { count: res.added }))
    } else if (res.skipped > 0) {
      new Notice(ui('所有含回复的已归档评论均已整理为 Q&A'))
    }
  }

  return (
    <div className="blo-comments-pane">
      <div className="blo-comments-header">
        <div className="blo-comments-tabs" role="tablist" aria-label={ui('评论筛选')}>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'unresolved'}
            className={filter === 'unresolved' ? 'blo-comments-tab is-active' : 'blo-comments-tab'}
            onClick={() => switchFilter('unresolved')}
          >
            {ui('未归档')} <span className="blo-comments-count">{unresolvedCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'resolved'}
            className={filter === 'resolved' ? 'blo-comments-tab is-active' : 'blo-comments-tab'}
            onClick={() => switchFilter('resolved')}
          >
            {ui('已归档')} <span className="blo-comments-count">{resolvedCount}</span>
          </button>
        </div>

        <div className="blo-comments-ai-bar">
          {filter === 'resolved' ? (
            <button
              type="button"
              className="blo-comments-ai-copy mod-cta"
              disabled={pendingQaCount === 0 || host.readOnly}
              aria-label={ui('将当前笔记中所有尚未整理且含回复的已归档评论，按所属章节写入对应标题末尾的 Q&A 列表')}
              data-tooltip-position="bottom"
              onClick={handleOrganizeAllResolvedToQa}
            >
              {ui('智能整理为 Q&A')}
            </button>
          ) : (
            <button
              type="button"
              className="blo-comments-ai-copy mod-cta"
              disabled={visible.length === 0}
              aria-label={ui('打包复制当前页所有未归档的划线疑问与定位信息，方便分批喂给 AI 逐条解答')}
              data-tooltip-position="bottom"
              onClick={() => host.copyCommentsForAi('minimal', visible.map(c => c.id))}
            >
              {ui('复制本页评论为 AI 引用')}
            </button>
          )}

          <div className="blo-comments-pager" role="navigation" aria-label={ui('评论分页')}>
            <button
              type="button"
              className="blo-comments-page-btn"
              disabled={currentPage <= 1}
              aria-label={ui('上一页')}
              data-tooltip-position="bottom"
              onClick={() => goToPage(currentPage - 1)}
            >
              <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 3.5 5.5 8 10 12.5" />
              </svg>
            </button>
            <span className="blo-comments-page-info">
              <span className="blo-comments-page-current">{currentPage}</span>
              <span className="blo-comments-page-total">/{totalPages}</span>
            </span>
            <button
              type="button"
              className="blo-comments-page-btn"
              disabled={currentPage >= totalPages}
              aria-label={ui('下一页')}
              data-tooltip-position="bottom"
              onClick={() => goToPage(currentPage + 1)}
            >
              <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="blo-comments-list" ref={listRef}>
        {draft && (
          <div className="blo-comment-card is-draft">
            <div className="blo-comment-card-head">
              <span className="blo-comment-badge">{ui('新评论')}</span>
            </div>
            <div className="blo-comment-quote">{draft.quote}</div>
            <textarea
              ref={draftInputRef}
              className="blo-comment-textarea"
              rows={3}
              value={draftBody}
              placeholder={ui('写下评论…')}
              onChange={e => setDraftBody(e.target.value)}
              onKeyDown={e => handleCommentTextareaKeyDown(
                e,
                draftBody,
                setDraftBody,
                submitDraft,
                () => setCommentDraft(editor, null),
              )}
            />
            <div className="blo-comment-editor-actions">
              <button type="button" className="blo-comment-btn" onClick={() => setCommentDraft(editor, null)}>
                {ui('取消')}
              </button>
              <button type="button" className="blo-comment-btn mod-cta" disabled={!draftBody.trim()} onClick={submitDraft}>
                {ui('保存')}
              </button>
            </div>
          </div>
        )}

        {visible.length === 0 && !draft && (
          <div className="blo-comments-empty">
            {filter === 'unresolved' && ordered.length > 0
              ? ui('所有评论都已归档')
              : ui('选中正文文字后，点击工具栏评论图标或右键「添加评论」')}
          </div>
        )}

        {visible.map(comment => {
          const res = resolvedMap.resolved.get(comment.id)
          const breadcrumb = res ? headingBreadcrumbForBlock(editor, res.blockIndex) : []
          const line = lineMap.get(comment.id) ?? comment.line
          const isEditing = editingId === comment.id
          const isReplying = replyingToId === comment.id
          const num = unresolvedOrder.get(comment.id)
          const isActive = activeId === comment.id
          const confirmingDeleteComment = pendingDelete?.kind === 'comment' && pendingDelete.commentId === comment.id
          const organizedQa = findOrganizedQaBlock(editor, comment)
          const archiveLocked = comment.resolved && !!organizedQa

          return (
            <div
              key={comment.id}
              data-comment-card={comment.id}
              className={`blo-comment-card${isActive ? ' is-active' : ''}`}
              onClick={() => setActiveCommentId(editor, comment.id)}
            >
              <div className="blo-comment-card-head">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={comment.resolved}
                  aria-disabled={host.readOnly || archiveLocked || undefined}
                  disabled={host.readOnly}
                  tabIndex={archiveLocked ? -1 : undefined}
                  className={`blo-comment-check${comment.resolved ? ' is-checked' : ''}${archiveLocked ? ' is-locked' : ''}`}
                  aria-label={archiveLocked
                    ? ui('已整理为 Q&A，删除正文中的对应 Q&A 后可取消归档')
                    : comment.resolved ? ui('标记为未归档') : ui('标记为已归档')}
                  onClick={e => {
                    e.stopPropagation()
                    if (host.readOnly || archiveLocked) return
                    const nextResolved = !comment.resolved
                    if (nextResolved) {
                      if (editingId === comment.id) setEditingId(null)
                      if (replyingToId === comment.id) { setReplyingToId(null); setReplyBody('') }
                      if (editingReply?.commentId === comment.id) setEditingReply(null)
                    }
                    updateEditorComment(editor, comment.id, { resolved: nextResolved })
                  }}
                >
                  <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                  </svg>
                </button>
                {num !== undefined && <span className="blo-comment-num">#{num}</span>}

                <span className="blo-comment-meta" title={breadcrumb.join(' > ')}>
                  {breadcrumb.length ? breadcrumb[breadcrumb.length - 1] : ''}
                  {line ? `${breadcrumb.length ? ' · ' : ''}L${line}` : ''}
                </span>

                {res && !res.anchored && (
                  <span className="blo-comment-stale">{ui('原文已变更')}</span>
                )}

                {!comment.resolved ? (
                  <div className={`blo-comment-card-tools${confirmingDeleteComment ? ' is-visible' : ''}`} onClick={e => e.stopPropagation()}>
                    {!confirmingDeleteComment && (
                      <button
                        type="button"
                        className="blo-comment-icon-btn"
                        aria-label={ui('复制此条给 AI')}
                        onClick={() => host.copyCommentsForAi('minimal', comment.id)}
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <rect x="9" y="9" width="11" height="11" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    )}
                    {!host.readOnly && (
                      <>
                        {!confirmingDeleteComment && !organizedQa && (
                          <button
                            type="button"
                            className="blo-comment-icon-btn"
                            aria-label={ui('编辑评论')}
                            onClick={() => {
                              setEditingId(comment.id)
                              setEditingBody(comment.body)
                              if (replyingToId === comment.id) {
                                setReplyingToId(null)
                                setReplyBody('')
                              }
                            }}
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </button>
                        )}
                        {confirmingDeleteComment ? (
                          <button
                            type="button"
                            className="blo-comment-confirm-delete"
                            data-blo-delete-confirm="true"
                            onClick={() => {
                              setPendingDelete(null)
                              deleteEditorComment(editor, comment.id)
                            }}
                          >
                            {ui('确认删除')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="blo-comment-icon-btn is-danger"
                            data-blo-delete-confirm="true"
                            aria-label={ui('删除评论')}
                            onClick={() => setPendingDelete({ kind: 'comment', commentId: comment.id })}
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                            </svg>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ) : !host.readOnly && !organizedQa && hasCommentReply(comment) ? (
                  <div className="blo-comment-card-tools" onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      className="blo-comment-qa-chip"
                      aria-label={ui('整理为 Q&A')}
                      onClick={() => handleInsertCommentToQa(comment)}
                    >
                      Q&amp;A
                    </button>
                  </div>
                ) : null}
              </div>

              <div
                role="button"
                tabIndex={0}
                className="blo-comment-quote is-clickable"
                aria-label={ui('定位到正文')}
                onClick={e => {
                  e.stopPropagation()
                  host.navigateToComment(comment.id)
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    host.navigateToComment(comment.id)
                  }
                }}
              >
                {comment.quote}
              </div>

              {isEditing ? (
                <div className="blo-comment-edit-box" onClick={e => e.stopPropagation()}>
                  <textarea
                    className="blo-comment-textarea"
                    rows={3}
                    autoFocus
                    value={editingBody}
                    onChange={e => setEditingBody(e.target.value)}
                    onKeyDown={e => handleCommentTextareaKeyDown(
                      e,
                      editingBody,
                      setEditingBody,
                      () => {
                        if (editingBody.trim()) {
                          updateEditorComment(editor, comment.id, { body: editingBody.trim() })
                          setEditingId(null)
                        }
                      },
                      () => setEditingId(null),
                    )}
                  />
                  <div className="blo-comment-editor-actions">
                    <button type="button" className="blo-comment-btn" onClick={() => setEditingId(null)}>
                      {ui('取消')}
                    </button>
                    <button
                      type="button"
                      className="blo-comment-btn mod-cta"
                      disabled={!editingBody.trim()}
                      onClick={() => {
                        updateEditorComment(editor, comment.id, { body: editingBody.trim() })
                        setEditingId(null)
                      }}
                    >
                      {ui('保存')}
                    </button>
                  </div>
                </div>
              ) : (
                <CollapsibleCommentMarkdown
                  app={app}
                  sourcePath={host.currentFile.path}
                  text={comment.body}
                  className="blo-comment-body"
                />
              )}

              {organizedQa ? (
                <div
                  role="button"
                  tabIndex={0}
                  className="blo-comment-qa-link"
                  aria-label={ui('跳转到正文中的 Q&A')}
                  onClick={e => {
                    e.stopPropagation()
                    const liveQa = findOrganizedQaBlock(editor, comment)
                    if (liveQa) host.navigateToQaBlock(liveQa.blockId)
                    else syncQaBlockPresence(editor)
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      const liveQa = findOrganizedQaBlock(editor, comment)
                      if (liveQa) host.navigateToQaBlock(liveQa.blockId)
                      else syncQaBlockPresence(editor)
                    }
                  }}
                >
                  <div className="blo-comment-qa-link-head">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 17 17 7" />
                      <path d="M8 7h9v9" />
                    </svg>
                    <span>{ui('已整理为 Q&A')}</span>
                  </div>
                  {organizedQa.preview && (
                    <div className="blo-comment-qa-link-preview">{organizedQa.preview}</div>
                  )}
                </div>
              ) : (
                <>
                  {!!comment.replies?.length && (
                    <div className="blo-comment-replies" onClick={e => e.stopPropagation()}>
                      {comment.replies.map(reply => {
                        const editingThisReply = editingReply?.commentId === comment.id && editingReply.replyId === reply.id
                        return (
                          <div key={reply.id} className="blo-comment-reply">
                            {editingThisReply ? (
                              <>
                                <textarea
                                  className="blo-comment-textarea"
                                  rows={3}
                                  autoFocus
                                  value={editingReply.body}
                                  onChange={e => setEditingReply({ ...editingReply, body: e.target.value })}
                                  onKeyDown={e => handleCommentTextareaKeyDown(
                                    e,
                                    editingReply.body,
                                    next => setEditingReply({ ...editingReply, body: next }),
                                    () => {
                                      if (editingReply.body.trim()) {
                                        updateCommentReply(editor, comment.id, reply.id, editingReply.body)
                                        setEditingReply(null)
                                      }
                                    },
                                    () => setEditingReply(null),
                                  )}
                                />
                                <div className="blo-comment-editor-actions">
                                  <button type="button" className="blo-comment-btn" onClick={() => setEditingReply(null)}>
                                    {ui('取消')}
                                  </button>
                                  <button
                                    type="button"
                                    className="blo-comment-btn mod-cta"
                                    disabled={!editingReply.body.trim()}
                                    onClick={() => {
                                      updateCommentReply(editor, comment.id, reply.id, editingReply.body)
                                      setEditingReply(null)
                                    }}
                                  >
                                    {ui('保存')}
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <CollapsibleCommentMarkdown
                                  app={app}
                                  sourcePath={host.currentFile.path}
                                  text={reply.body}
                                  className="blo-comment-reply-body"
                                />
                                {!host.readOnly && !comment.resolved && (
                                  <div className="blo-comment-reply-actions">
                                    <button
                                      type="button"
                                      className="blo-comment-link-btn"
                                      onClick={() => setEditingReply({ commentId: comment.id, replyId: reply.id, body: reply.body })}
                                    >
                                      {ui('编辑')}
                                    </button>
                                    {pendingDelete?.kind === 'reply' && pendingDelete.commentId === comment.id && pendingDelete.replyId === reply.id ? (
                                      <button
                                        type="button"
                                        className="blo-comment-confirm-delete"
                                        data-blo-delete-confirm="true"
                                        onClick={() => {
                                          setPendingDelete(null)
                                          deleteCommentReply(editor, comment.id, reply.id)
                                        }}
                                      >
                                        {ui('确认删除')}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="blo-comment-link-btn is-danger"
                                        data-blo-delete-confirm="true"
                                        onClick={() => setPendingDelete({ kind: 'reply', commentId: comment.id, replyId: reply.id })}
                                      >
                                        {ui('删除')}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {!host.readOnly && !comment.resolved && !isEditing && editingReply?.commentId !== comment.id && (isReplying || !comment.replies?.length) && (
                    <div className="blo-comment-footer" onClick={e => e.stopPropagation()}>
                      {isReplying ? (
                        <div className="blo-comment-edit-box">
                          <textarea
                            className="blo-comment-textarea"
                            rows={3}
                            autoFocus
                            value={replyBody}
                            placeholder={ui('添加回复…')}
                            onChange={e => setReplyBody(e.target.value)}
                            onKeyDown={e => handleCommentTextareaKeyDown(
                              e,
                              replyBody,
                              setReplyBody,
                              () => {
                                if (replyBody.trim()) {
                                  addCommentReply(editor, comment.id, replyBody)
                                  setReplyBody('')
                                  setReplyingToId(null)
                                }
                              },
                              () => {
                                setReplyBody('')
                                setReplyingToId(null)
                              },
                            )}
                          />
                          <div className="blo-comment-editor-actions">
                            <button type="button" className="blo-comment-btn" onClick={() => { setReplyBody(''); setReplyingToId(null) }}>
                              {ui('取消')}
                            </button>
                            <button
                              type="button"
                              className="blo-comment-btn mod-cta"
                              disabled={!replyBody.trim()}
                              onClick={() => {
                                addCommentReply(editor, comment.id, replyBody)
                                setReplyBody('')
                                setReplyingToId(null)
                              }}
                            >
                              {ui('保存回复')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="blo-comment-reply-trigger"
                          onClick={() => { setReplyingToId(comment.id); setReplyBody('') }}
                        >
                          {ui('回复')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export class CommentsView extends ItemView {
  private plugin: BloEditorPlugin
  private root: Root | null = null
  private currentHost: BloView | null = null
  private stopPluginSync: (() => void) | null = null
  private revealSeq = 0
  private revealRequest: { commentId: string; seq: number } | null = null

  constructor(leaf: WorkspaceLeaf, plugin: BloEditorPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string {
    return VIEW_TYPE_BLO_COMMENTS
  }

  getDisplayText(): string {
    return ui('评论')
  }

  getIcon(): string {
    return 'message-square'
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty()
    this.contentEl.addClass('blo-comments-view-content')
    this.root = createRoot(this.contentEl)
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.syncHost()))
    this.registerEvent(this.app.workspace.on('layout-change', () => this.syncHost()))
    this.stopPluginSync = this.plugin.onCommentsHostChange(() => this.syncHost())
    this.syncHost()
  }

  async onClose(): Promise<void> {
    this.stopPluginSync?.()
    this.stopPluginSync = null
    this.root?.unmount()
    this.root = null
    this.currentHost = null
  }

  setTargetHost(host: BloView | null) {
    this.currentHost = host
    this.renderPanel()
  }

  revealComment(commentId: string) {
    this.revealRequest = { commentId, seq: ++this.revealSeq }
    this.renderPanel()
  }

  syncHost() {
    const resolved = this.plugin.resolveCommentsHost(this.currentHost)
    this.currentHost = resolved
    this.renderPanel()
  }

  private renderPanel() {
    if (!this.root) return
    this.root.render(
      <CommentsPanel
        app={this.app}
        host={this.currentHost}
        revealRequest={this.revealRequest}
      />,
    )
  }
}
