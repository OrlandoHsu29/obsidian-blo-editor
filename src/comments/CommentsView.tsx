import * as React from 'react'
import { createRoot, Root } from 'react-dom/client'
import { App, Component, ItemView, Keymap, MarkdownRenderer, Notice, WorkspaceLeaf } from 'obsidian'
import type { Editor } from 'slate'
import { ui } from '../wysimark/utils/translations'
import { clipboardHtmlToMarkdown } from '../wysimark/paste-markdown-plugin/html-markdown'
import type BloEditorPlugin from '../main'
import type { BloView } from '../BloView'
import { headingBreadcrumbForBlock } from './anchor'
import { resolveCommentLinesInMarkdown } from './codec'
import { findOrganizedQaBlock, insertCommentIntoQa } from './qa-builder'
import {
  addEditorComment,
  deleteEditorComment,
  getEditorCommentState,
  getResolvedComments,
  setActiveCommentId,
  setCommentDraft,
  setCommentDraftKind,
  subscribeEditorComments,
  syncQaBlockPresence,
  updateEditorComment,
} from './store'
import type { CommentExportMode, CommentKind, NoteComment } from './types'

export const VIEW_TYPE_BLO_COMMENTS = 'blo-comments-view'
export const COMMENTS_PER_PAGE = 5

type FilterTab = 'all' | CommentKind

export interface CommentsHostView {
  readonly currentFile: { path: string; basename: string } | null
  readonly editor: Editor | null
  readonly readOnly: boolean
  navigateToComment(commentId: string): void
  navigateToQaBlock(blockId: string, focusChild?: boolean): void
  copyCommentsForAi(mode: CommentExportMode, target?: string | readonly string[]): void
}

async function readClipboardReplyMarkdown(doc: Document): Promise<{ markdown: string; fromHtml: boolean } | null> {
  let html = ''
  let plain = ''
  try {
    const { clipboard } = require('electron')
    html = typeof clipboard.readHTML === 'function' ? (clipboard.readHTML() ?? '') : ''
    plain = typeof clipboard.readText === 'function' ? (clipboard.readText() ?? '') : ''
  } catch {
    try {
      plain = (await doc.defaultView?.navigator.clipboard?.readText?.()) ?? ''
    } catch {
      plain = ''
    }
  }
  if (html.trim()) {
    try {
      const converted = clipboardHtmlToMarkdown(html).trim()
      if (converted) return { markdown: converted, fromHtml: true }
    } catch {
      // Fall back to plain clipboard text if HTML conversion fails.
    }
  }
  const trimmedPlain = plain.trim()
  return trimmedPlain ? { markdown: trimmedPlain, fromHtml: false } : null
}

function handleCommentTextareaKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  setValue: (next: string) => void,
  onSubmit: () => void,
  onCancel: () => void,
  onToggleKind?: () => void,
) {
  if (e.nativeEvent.isComposing || e.keyCode === 229) return
  if (e.key === 'Tab' && onToggleKind && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    onToggleKind()
    return
  }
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

function CommentKindIcon({ kind }: { kind: CommentKind }) {
  return (
    <span className={`blo-comment-kind-icon ${kind === 'question' ? 'is-question' : 'is-note'}`} aria-hidden="true">
      {kind === 'question' ? (
        <svg viewBox="0 0 12 16" width="11" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 5.4a2.85 2.85 0 0 1 5.35 1.15c0 1.6-2.45 2.05-2.45 3.45" />
          <circle cx="4.9" cy="13" r="0.85" fill="currentColor" stroke="none" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1.5 4h12M1.5 8h12M1.5 12h7.5" />
        </svg>
      )}
    </span>
  )
}

function CommentKindSwitch({
  value,
  onChange,
  disabled = false,
  disabledTooltip,
}: {
  value: CommentKind
  onChange: (next: CommentKind) => void
  disabled?: boolean
  disabledTooltip?: string
}) {
  return (
    <div className={`blo-comment-kind-picker${disabled ? ' is-disabled' : ''}`} role="radiogroup">
      <button
        type="button"
        role="radio"
        aria-checked={value === 'question'}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : undefined}
        aria-label={disabled && disabledTooltip ? disabledTooltip : ui('疑问（Tab 切换）')}
        data-tooltip-position="bottom"
        className={`blo-comment-kind-option is-question${value === 'question' ? ' is-active' : ''}`}
        onClick={() => { if (!disabled) onChange('question') }}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.1 6.1a2.1 2.1 0 0 1 3.95.95c0 1.4-2.05 1.75-2.05 3" />
          <circle cx="8" cy="12.6" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === 'note'}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : undefined}
        aria-label={disabled && disabledTooltip ? disabledTooltip : ui('注释（Tab 切换）')}
        data-tooltip-position="bottom"
        className={`blo-comment-kind-option is-note${value === 'note' ? ' is-active' : ''}`}
        onClick={() => { if (!disabled) onChange('note') }}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3.5 4.5h9M3.5 8h9M3.5 11.5h5.5" />
        </svg>
      </button>
    </div>
  )
}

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
  const [filter, setFilter] = React.useState<FilterTab>('all')
  const [page, setPage] = React.useState(1)
  const [draftBody, setDraftBody] = React.useState('')
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editingBody, setEditingBody] = React.useState('')
  const [editingKind, setEditingKind] = React.useState<CommentKind>('question')
  const [pendingDeleteId, setPendingDeleteId] = React.useState<string | null>(null)
  const draftCardRef = React.useRef<HTMLDivElement>(null)
  const draftInputRef = React.useRef<HTMLTextAreaElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const pendingJumpIdRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!pendingDeleteId) return
    const doc = listRef.current?.ownerDocument ?? document
    const win = doc.defaultView ?? window
    const timer = win.setTimeout(() => setPendingDeleteId(null), 3000)
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest?.('[data-blo-delete-confirm="true"]')) return
      setPendingDeleteId(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingDeleteId(null)
    }
    doc.addEventListener('pointerdown', onPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
    return () => {
      win.clearTimeout(timer)
      doc.removeEventListener('pointerdown', onPointerDown, true)
      doc.removeEventListener('keydown', onKeyDown, true)
    }
  }, [pendingDeleteId])

  const state = React.useSyncExternalStore(
    React.useCallback(listener => (editor ? subscribeEditorComments(editor, listener) : () => {}), [editor]),
    React.useCallback(() => (editor ? getEditorCommentState(editor) : null), [editor]),
    React.useCallback(() => null, []),
  )

  const draft = state?.draft ?? null
  const draftKind: CommentKind = draft?.kind ?? 'question'
  const draftSession = state?.draftSession ?? 0
  const activeId = state?.activeId ?? null

  React.useEffect(() => {
    if (!draft || !editor) return
    setDraftBody('')
    if (filter === 'note') setCommentDraftKind(editor, 'note')
    setFilter('all')
    setPage(1)
    if (listRef.current) listRef.current.scrollTop = 0
    const timer = window.setTimeout(() => draftInputRef.current?.focus(), 20)
    return () => window.clearTimeout(timer)
  }, [draftSession, editor])

  // Dismiss the unsaved draft (and clear its preview highlight) when clicking outside the draft card.
  React.useEffect(() => {
    if (!draft || !editor) return
    const doc = listRef.current?.ownerDocument ?? document
    const win = doc.defaultView ?? window
    let listening = false
    const onOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && draftCardRef.current?.contains(target)) return
      setCommentDraft(editor, null)
    }
    const frame = win.requestAnimationFrame(() => {
      listening = true
      doc.addEventListener('pointerdown', onOutsidePointerDown, true)
    })
    return () => {
      win.cancelAnimationFrame(frame)
      if (listening) doc.removeEventListener('pointerdown', onOutsidePointerDown, true)
    }
  }, [!!draft, draftSession, editor])

  const lastRevealSeqRef = React.useRef(0)

  const resolvedMap = editor && state ? getResolvedComments(editor) : null
  const ordered = resolvedMap?.ordered ?? []

  // Reset pagination when switching notes.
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
    const nextFilter: FilterTab = filter === 'all' ? 'all' : target.kind
    if (nextFilter !== filter) setFilter(nextFilter)
    const nextVisible = nextFilter === 'all' ? ordered : ordered.filter(c => c.kind === nextFilter)
    const targetIdx = nextVisible.findIndex(c => c.id === target.id)
    if (targetIdx >= 0) {
      setPage(Math.floor(targetIdx / COMMENTS_PER_PAGE) + 1)
    }
  }, [revealRequest?.seq])

  // After creating a comment, jump to the page containing it so it stays in view.
  React.useEffect(() => {
    const targetId = pendingJumpIdRef.current
    if (!targetId) return
    const list = filter === 'all' ? ordered : ordered.filter(c => c.kind === filter)
    const idx = list.findIndex(c => c.id === targetId)
    if (idx < 0) return
    pendingJumpIdRef.current = null
    setPage(Math.floor(idx / COMMENTS_PER_PAGE) + 1)
  }, [ordered, filter])

  const visibleAll = filter === 'all' ? ordered : ordered.filter(c => c.kind === filter)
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

  const questionCount = ordered.filter(c => c.kind === 'question').length
  const noteCount = ordered.length - questionCount
  const pageStart = (currentPage - 1) * COMMENTS_PER_PAGE
  const visible = visibleAll.slice(pageStart, pageStart + COMMENTS_PER_PAGE)
  const pendingPageQuestions = visible.filter(c => c.kind === 'question' && !findOrganizedQaBlock(editor, c))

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
    const created = addEditorComment(editor, draft, trimmed, draftKind)
    pendingJumpIdRef.current = created.id
    setDraftBody('')
    if (filter !== 'all' && filter !== draftKind) setFilter(draftKind)
  }

  const handleInsertCommentToQa = (comment: NoteComment) => {
    if (host.readOnly) {
      new Notice(ui('请先切换到编辑模式再写入正文'))
      return
    }
    if (editingId === comment.id) setEditingId(null)
    const res = insertCommentIntoQa(editor, comment, host.currentFile?.basename)
    if (res.added > 0) {
      new Notice(ui('已写入对应章节末尾的 Q&A'))
      if (res.firstQaBlockId) {
        host.navigateToQaBlock(res.firstQaBlockId, !!res.focusChildParagraph)
      }
    } else if (res.skipped > 0) {
      new Notice(ui('该条评论已整理为 Q&A'))
    }
  }

  const handlePasteReplyToQa = async (comment: NoteComment) => {
    if (host.readOnly) {
      new Notice(ui('请先切换到编辑模式再写入正文'))
      return
    }
    const doc = listRef.current?.ownerDocument ?? document
    const reply = await readClipboardReplyMarkdown(doc)
    if (!reply) {
      new Notice(ui('剪贴板暂无可粘贴的文本内容'))
      return
    }
    if (editingId === comment.id) setEditingId(null)
    const res = insertCommentIntoQa(editor, comment, host.currentFile?.basename, reply)
    if (res.added > 0) {
      new Notice(ui('已粘贴并整理至对应章节末尾的 Q&A'))
      if (res.firstQaBlockId) {
        host.navigateToQaBlock(res.firstQaBlockId, false)
      }
    } else if (res.skipped > 0) {
      new Notice(ui('该条评论已整理为 Q&A'))
    }
  }

  return (
    <div className="blo-comments-pane">
      <div className={`blo-comments-header${filter !== 'question' ? ' is-split-pager' : ''}`}>
        <div className="blo-comments-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={filter === 'all' ? 'blo-comments-tab is-active' : 'blo-comments-tab'}
            onClick={() => switchFilter('all')}
          >
            {ui('所有')} <span className="blo-comments-count">{ordered.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'note'}
            className={filter === 'note' ? 'blo-comments-tab is-active' : 'blo-comments-tab'}
            onClick={() => switchFilter('note')}
          >
            {ui('注释')} <span className="blo-comments-count">{noteCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'question'}
            className={filter === 'question' ? 'blo-comments-tab is-active' : 'blo-comments-tab'}
            onClick={() => switchFilter('question')}
          >
            {ui('疑问')} <span className="blo-comments-count">{questionCount}</span>
          </button>
        </div>

        <div className={`blo-comments-ai-bar${filter !== 'question' ? ' is-split' : ''}`}>
          {filter === 'question' && (
            <button
              type="button"
              className="blo-comments-ai-copy mod-cta"
              disabled={pendingPageQuestions.length === 0}
              aria-label={ui('打包复制当前页未整理进 Q&A 的划线疑问与定位信息，方便分批喂给 AI 逐条解答')}
              data-tooltip-position="bottom"
              onClick={() => host.copyCommentsForAi('minimal', pendingPageQuestions.map(c => c.id))}
            >
              {ui('复制本页疑问为 AI 引用')}
            </button>
          )}

          <div
            className="blo-comments-pager"
            role="navigation"
          >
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
          <div
            ref={draftCardRef}
            className="blo-comment-card is-draft"
            data-comment-kind={draftKind}
            onBlur={e => {
              const next = e.relatedTarget as Node | null
              if (!next || draftCardRef.current?.contains(next)) return
              setCommentDraft(editor, null)
            }}
          >
            <div className="blo-comment-card-head">
              <CommentKindIcon kind={draftKind} />
              <span className="blo-comment-badge">{ui('新评论')}</span>
            </div>
            <div className="blo-comment-quote">{draft.quote}</div>
            <textarea
              ref={draftInputRef}
              className="blo-comment-textarea"
              rows={3}
              value={draftBody}
              placeholder={draftKind === 'question' ? ui('写下疑问…') : ui('写下注释…')}
              onChange={e => setDraftBody(e.target.value)}
              onKeyDown={e => handleCommentTextareaKeyDown(
                e,
                draftBody,
                setDraftBody,
                submitDraft,
                () => setCommentDraft(editor, null),
                () => setCommentDraftKind(editor, draftKind === 'question' ? 'note' : 'question'),
              )}
            />
            <div className="blo-comment-editor-actions">
              <CommentKindSwitch
                value={draftKind}
                onChange={next => {
                  setCommentDraftKind(editor, next)
                  draftInputRef.current?.focus()
                }}
              />
              <div className="blo-comment-editor-btns">
                <button type="button" className="blo-comment-btn" onClick={() => setCommentDraft(editor, null)}>
                  {ui('取消')}
                </button>
                <button type="button" className="blo-comment-btn mod-cta" disabled={!draftBody.trim()} onClick={submitDraft}>
                  {ui('保存')}
                </button>
              </div>
            </div>
          </div>
        )}

        {visible.length === 0 && !draft && (
          <div className="blo-comments-empty">
            {ordered.length > 0 && filter !== 'all'
              ? (filter === 'question' ? ui('当前没有待解答的疑问') : ui('当前没有注释'))
              : ui('选中正文文字后，点击工具栏评论图标或右键「添加评论」')}
          </div>
        )}

        {visible.map(comment => {
          const res = resolvedMap.resolved.get(comment.id)
          const breadcrumb = res ? headingBreadcrumbForBlock(editor, res.blockIndex) : []
          const line = lineMap.get(comment.id) ?? comment.line
          const isEditing = editingId === comment.id
          const isQuestion = comment.kind === 'question'
          const isActive = activeId === comment.id
          const confirmingDelete = pendingDeleteId === comment.id
          const organizedQa = findOrganizedQaBlock(editor, comment)
          const displayKind: CommentKind = isEditing && !organizedQa ? editingKind : comment.kind

          const commitEdit = () => {
            const trimmed = editingBody.trim()
            if (!trimmed) return
            const nextKind = organizedQa ? comment.kind : editingKind
            updateEditorComment(editor, comment.id, {
              body: trimmed,
              ...(nextKind !== comment.kind ? { kind: nextKind } : {}),
            })
            setEditingId(null)
            if (nextKind !== comment.kind && filter !== 'all') {
              pendingJumpIdRef.current = comment.id
              setFilter(nextKind)
            }
          }

          return (
            <div
              key={comment.id}
              data-comment-card={comment.id}
              data-comment-kind={displayKind}
              className={`blo-comment-card${isActive ? ' is-active' : ''}`}
              onClick={() => setActiveCommentId(editor, comment.id)}
            >
              <div className="blo-comment-card-head">
                <CommentKindIcon kind={displayKind} />

                <span className="blo-comment-meta" title={breadcrumb.join(' > ')}>
                  {breadcrumb.length ? breadcrumb[breadcrumb.length - 1] : ''}
                  {line ? `${breadcrumb.length ? ' · ' : ''}L${line}` : ''}
                </span>

                {res && !res.anchored && (
                  <span className="blo-comment-stale">{ui('原文已变更')}</span>
                )}

                <div className={`blo-comment-card-tools${confirmingDelete ? ' is-visible' : ''}`} onClick={e => e.stopPropagation()}>
                  {(!isQuestion || !organizedQa) && !confirmingDelete && (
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
                      {!confirmingDelete && (
                        <button
                          type="button"
                          className="blo-comment-icon-btn"
                          aria-label={ui('编辑评论')}
                          onClick={() => {
                            setEditingId(comment.id)
                            setEditingBody(comment.body)
                            setEditingKind(comment.kind)
                          }}
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
                        </button>
                      )}
                      {confirmingDelete ? (
                        <button
                          type="button"
                          className="blo-comment-confirm-delete"
                          data-blo-delete-confirm="true"
                          onClick={() => {
                            setPendingDeleteId(null)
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
                          onClick={() => setPendingDeleteId(comment.id)}
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                          </svg>
                        </button>
                      )}
                    </>
                  )}
                </div>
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
                      commitEdit,
                      () => setEditingId(null),
                      organizedQa ? undefined : () => setEditingKind(prev => (prev === 'question' ? 'note' : 'question')),
                    )}
                  />
                  <div className="blo-comment-editor-actions">
                    <CommentKindSwitch
                      value={organizedQa ? comment.kind : editingKind}
                      onChange={setEditingKind}
                      disabled={!!organizedQa}
                      disabledTooltip={ui('已整理为 Q&A，删除正文中的对应 Q&A 后可修改类型')}
                    />
                    <div className="blo-comment-editor-btns">
                      <button type="button" className="blo-comment-btn" onClick={() => setEditingId(null)}>
                        {ui('取消')}
                      </button>
                      <button
                        type="button"
                        className="blo-comment-btn mod-cta"
                        disabled={!editingBody.trim()}
                        onClick={commitEdit}
                      >
                        {ui('保存')}
                      </button>
                    </div>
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
                  onClick={e => {
                    e.stopPropagation()
                    const liveQa = findOrganizedQaBlock(editor, comment)
                    if (liveQa) host.navigateToQaBlock(liveQa.blockId, false)
                    else syncQaBlockPresence(editor)
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      const liveQa = findOrganizedQaBlock(editor, comment)
                      if (liveQa) host.navigateToQaBlock(liveQa.blockId, false)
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
              ) : isQuestion && !host.readOnly && !isEditing ? (
                <div className="blo-comment-footer" onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    className="blo-comment-qa-paste"
                    aria-label={ui('粘贴剪贴板内容并整理至 Q&A')}
                    data-tooltip-position="bottom"
                    onClick={() => { void handlePasteReplyToQa(comment) }}
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="8" y="2" width="8" height="4" rx="1" />
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <path d="M9 14h6M9 18h4" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="blo-comment-qa-trigger"
                    aria-label={ui('将此疑问写入对应章节末尾的 Q&A 并在正文回复')}
                    data-tooltip-position="bottom"
                    onClick={() => handleInsertCommentToQa(comment)}
                  >
                    {ui('回复至 Q&A')}
                  </button>
                </div>
              ) : null}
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
