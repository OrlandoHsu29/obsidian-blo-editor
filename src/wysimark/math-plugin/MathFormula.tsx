import { finishRenderMath } from "obsidian"
import { clsx } from "clsx"
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { Editor, Element, Point, Text, Transforms } from "slate"
import { HistoryEditor } from "slate-history"
import { ReactEditor, useReadOnly, useSelected, useSlateStatic } from "slate-react"
import type { RenderElementProps } from "slate-react"
import { ui } from "../utils/translations"
import { editMath, useMathEditing } from "./editing"
import type { MathElement } from "./types"
import { loadFormulaRenderer, renderFormula } from "./render-formula"
import { inlineStyleProps } from "../../blocks/typography"
import { startPointerSelection } from "../../blocks/pointer-selection"
import { getTableAxisSelection, isTableCellEditing, subscribeTableAxisSelection, tableCellSelection } from "../table-plugin/cell-selection"
import { startMathInputDrag } from "./input-drag"
import { useContinuousInlineMarks } from "../utils/continuous-inline-marks"
import { getMathCommentDecoration, subscribeEditorComments } from "../../comments/store"

export function MathFormula({ element, attributes, children }: Omit<RenderElementProps, "element"> & { element: MathElement }) {
  const editor = useSlateStatic(), readOnly = useReadOnly(), selected = useSelected()
  const tableAxis = useSyncExternalStore(
    useCallback(listener => subscribeTableAxisSelection(editor, listener), [editor]),
    () => getTableAxisSelection(editor),
  )
  const subscribeMathComment = useCallback(
    (listener: () => void) => (element.type === "math-inline" ? subscribeEditorComments(editor, listener) : () => {}),
    [editor, element.type],
  )
  const mathCommentKey = useSyncExternalStore(
    subscribeMathComment,
    () => {
      if (element.type !== "math-inline") return ""
      const info = getMathCommentDecoration(editor, element)
      return info ? `${info.commentId}:${info.active ? 1 : 0}:${info.kind}:${info.continuesLeft ? 1 : 0}:${info.continuesRight ? 1 : 0}` : ""
    },
    () => "",
  )
  const [mathCommentId, mathCommentActiveFlag, mathCommentKind, mathCommentLeftFlag, mathCommentRightFlag] = mathCommentKey
    ? mathCommentKey.split(":")
    : ["", "0", "question", "0", "0"]
  const editingHeight = useMathEditing(editor, element)
  const editing = editingHeight !== undefined && !readOnly
  const mathCommented = !!mathCommentId && !editing
  const mathCommentActive = mathCommented && mathCommentActiveFlag === "1"
  const sourceLabel = useId()
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const stopInputDrag = useRef<(() => void) | null>(null)
  const preview = useRef<HTMLSpanElement>(null), changed = useRef(false)
  const wrapper = useRef<HTMLElement | null>(null)
  const [failed, setFailed] = useState(false)
  const [source, setSource] = useState(element.latex)
  const display = element.type === "math-block"
  const empty = !element.latex.trim()
  // Text marks live on the formula's own leaf; the editing input stays plain.
  const leaf = element.type === "math-inline" ? element.children.find(node => Text.isText(node)) : undefined
  const marks = editing ? undefined : leaf
  const markStyle = inlineStyleProps(marks?.inlineStyle)
  // The highlight band is drawn by CSS so it can match the surrounding text.
  const markBackground = marks?.highlight ? markStyle?.backgroundColor : undefined
  const styled = markStyle ? { ...markStyle } : undefined
  if (styled && markBackground) delete styled.backgroundColor
  const decorated = !!marks && !!(marks.underline || marks.strike || marks.highlight)
  const slateRef = (attributes as { ref?: React.Ref<HTMLElement> }).ref
  const setWrapper = (node: HTMLElement | null) => {
    wrapper.current = node
    if (typeof slateRef === "function") slateRef(node)
    else if (slateRef && typeof slateRef === "object") (slateRef as React.MutableRefObject<HTMLElement | null>).current = node
  }
  useLayoutEffect(() => { setSource(element.latex) }, [element.latex])
  useLayoutEffect(() => {
    if (!editing) {
      stopInputDrag.current?.()
      stopInputDrag.current = null
      return
    }
    changed.current = false
    input.current?.focus({ preventScroll: true })
    input.current?.setSelectionRange(element.latex.length, element.latex.length)
    return () => {
      stopInputDrag.current?.()
      stopInputDrag.current = null
    }
  }, [editing])
  useEffect(() => {
    if (editing || !preview.current) return
    const target = preview.current
    let cancelled = false
    target.replaceChildren()
    setFailed(false)
    if (!element.latex.trim()) { target.textContent = display ? ui('LaTeX 公式') : "LaTeX"; return }
    void loadFormulaRenderer().then(async () => {
      if (cancelled) return
      target.replaceChildren(renderFormula(element.latex, display))
      await finishRenderMath()
    }).catch(() => {
      if (!cancelled) { target.textContent = element.latex; setFailed(true) }
    })
    return () => { cancelled = true; target.replaceChildren() }
  }, [element.latex, display, editing])

  useContinuousInlineMarks(wrapper, (decorated || mathCommented) && !display, { deps: [element.latex, readOnly] })

  const finish = (moveCaret = false) => {
    editMath(editor)
    if (!display && empty) {
      Transforms.removeNodes(editor, { at: ReactEditor.findPath(editor, element) })
    } else if (moveCaret) {
      const after = Editor.after(editor, ReactEditor.findPath(editor, element))
      if (after) Transforms.select(editor, after)
    }
    if (moveCaret) ReactEditor.focus(editor)
  }
  const sourceProps = {
    value: source,
    placeholder: display ? undefined : 'LaTeX',
    'aria-labelledby': sourceLabel,
    spellCheck: false,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const latex = event.target.value
      setSource(latex)
      const run = () => Transforms.setNodes(editor, { latex }, { at: ReactEditor.findPath(editor, element) })
      if (changed.current) HistoryEditor.withMerging(editor, run)
      else HistoryEditor.withNewBatch(editor, run)
      changed.current = true
    },
    onBlur: () => finish(),
    onBeforeInput: (event: React.FormEvent) => event.stopPropagation(),
    onInput: (event: React.FormEvent) => event.stopPropagation(),
    onPaste: (event: React.ClipboardEvent) => event.stopPropagation(),
    onMouseDown: (event: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      stopInputDrag.current?.()
      stopInputDrag.current = startMathInputDrag(event.currentTarget, event)
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      event.stopPropagation()
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
      if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault()
        if (event.key.toLowerCase() === 'y' || event.shiftKey) editor.redo(); else editor.undo()
      } else if ((!display && event.key === 'Backspace' && !event.currentTarget.value.trim()) ||
        event.key === 'Escape' || event.key === 'Tab' || event.key === 'Enter' && (!display || !event.shiftKey)) {
        event.preventDefault(); finish(true)
      }
    },
  }
  const enclosingTableCell = () => {
    try {
      const path = ReactEditor.findPath(editor, element)
      return Editor.above(editor, { at: path, match: node => Element.isElement(node) && node.type === 'table-cell' })
    } catch { return undefined }
  }
  // Inside a table cell that is only cell-selected (not in cell-edit mode),
  // hide the formula's own selection outline so only the cell border highlights.
  let inInactiveTableCell = false
  if ((selected || tableAxis) && !editing && !readOnly) {
    const cell = enclosingTableCell()
    if (cell) inInactiveTableCell = !isTableCellEditing(editor, cell[1]) || !!tableCellSelection(editor)
  }
  const Wrapper = display ? "div" : "span"
  return <Wrapper {...attributes} ref={setWrapper} style={{ ...styled, ...(markBackground ? { "--blo-inline-highlight": markBackground } : undefined) } as React.CSSProperties} data-blo-math={display ? "block" : "inline"}
    data-blo-comment={mathCommented ? "true" : undefined}
    data-blo-comment-active={mathCommentActive ? "true" : undefined}
    data-blo-comment-id={mathCommented ? mathCommentId : undefined}
    data-blo-comment-kind={mathCommented ? mathCommentKind : undefined}
    data-blo-comment-left={mathCommented && mathCommentLeftFlag === "1" ? "true" : undefined}
    data-blo-comment-right={mathCommented && mathCommentRightFlag === "1" ? "true" : undefined}
    className={clsx("blo-math", {
      "is-selected": selected && !readOnly && !inInactiveTableCell,
      "is-editing": editing,
      "is-invalid": failed,
      "--bold": marks?.bold,
      "--italic": marks?.italic,
      "--underline": marks?.underline,
      "--strike": marks?.strike,
      "--highlight": marks?.highlight,
    })}>
    <span className="blo-math-surface" contentEditable={false} onDoubleClick={event => {
      if (readOnly || editing) return
      const cell = enclosingTableCell()
      if (cell && !isTableCellEditing(editor, cell[1])) return
      event.preventDefault(); event.stopPropagation(); editMath(editor, element)
    }} onMouseDown={event => {
      if (readOnly || editing) return
      const path = ReactEditor.findPath(editor, element)
      const cell = Editor.above(editor, { at: path, match: node => Element.isElement(node) && node.type === 'table-cell' })
      if (cell && !isTableCellEditing(editor, cell[1])) return
      event.preventDefault(); event.stopPropagation()
      ReactEditor.focus(editor)
      Transforms.select(editor, path)
      if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
      // Tables own their drag gestures: a formula drag must stay in its cell.
      let clampPoint: ((point: Point) => Point) | undefined
      if (cell) {
        const cellStart = Editor.start(editor, cell[1]), cellEnd = Editor.end(editor, cell[1])
        clampPoint = point => Point.isBefore(point, cellStart) ? cellStart : Point.isAfter(point, cellEnd) ? cellEnd : point
      }
      // Pressing inside a void formula would otherwise only resolve on mouseup;
      // drag the selection live from the half of the formula that was pressed.
      const surface = event.currentTarget as HTMLElement
      const host = surface.closest<HTMLElement>('[data-slate-editor="true"]')
      if (!host) return
      const bounds = surface.getBoundingClientRect()
      const anchor = event.clientX >= bounds.left + bounds.width / 2 ? Editor.end(editor, path) : Editor.start(editor, path)
      startPointerSelection(editor, anchor, { clientX: event.clientX, clientY: event.clientY, currentTarget: host, preventDefault: () => {} }, false, Editor.range(editor, path), clampPoint)
    }}>
      {editing && <span id={sourceLabel} hidden>{ui('LaTeX 公式源码')}</span>}
      {editing ? display
        ? <textarea {...sourceProps} ref={node => { input.current = node }} rows={3} style={{ minHeight: editingHeight || undefined }} />
        : <input {...sourceProps} ref={node => { input.current = node }} type="text"
            style={source ? { width: `${Math.min(48, Math.max(8, source.length + 2))}ch` } : undefined} />
        : <span ref={preview} className={clsx("blo-math-preview", { "blo-math-placeholder": display && empty })} />}
    </span>
    {children}
  </Wrapper>
}
