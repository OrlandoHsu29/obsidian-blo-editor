import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Editor, Element, Path, Point, Range, Transforms } from 'slate'
import { HistoryEditor } from 'slate-history'
import { ReactEditor, useSlateStatic } from 'slate-react'
import { ui } from '../../utils/translations'
import { beginTableCellEdit, clearTableAxisSelection, isTableCellEditing, prepareTableCellComposition, selectTableCell, selectWholeTableDrag, tableCellSelection } from '../cell-selection'
import type { TableColumnAlign, TableElement } from '../types'
import { useBlockToolbarPosition } from '../../use-reposition/hooks/use-block-toolbar-position'
import { editorOverlayViewport } from '../../use-reposition/observe-anchored-overlay'
import { structuredBlockBounds } from '../../../blocks/structured-block'
import { preservePointerSelectionClick, setPointerSelection, tableCellFromDragPoint, tableCellFromPointer } from '../../../blocks/pointer-selection'
import { TableContext } from './table-context'

type Position = { left: number; top: number }
type Insertion = Position & { axis: 'row' | 'column'; index: number }

/** Single clicks select cells; explicit editing restores native text selection. */
export function TableInteractions({ element, readOnly, active }: { element: TableElement; readOnly: boolean; active: boolean }) {
  const editor = useSlateStatic()
  const [tableAnchor, setTableAnchor] = useState<HTMLTableElement | null>(null)
  const [insertions, setInsertions] = useState<Insertion[]>([])
  const menuRef = useRef<HTMLDivElement>(null)
  const insertRef = useRef<HTMLDivElement>(null)
  const {cells}=useContext(TableContext)

  useLayoutEffect(() => {
    setTableAnchor(active && !readOnly ? ReactEditor.toDOMNode(editor, element) as HTMLTableElement : null)
  }, [active, editor, element, readOnly])
  const anchorRect=useCallback(()=>{
    const bounds=structuredBlockBounds(tableAnchor!),viewport=editorOverlayViewport(tableAnchor!)
    const left=Math.max(bounds.left,viewport.left),right=Math.min(bounds.right,viewport.right)
    return {...bounds,left,right,width:Math.max(0,right-left)}
  },[tableAnchor])
  // Only reserve the extra action row when its insert/delete control is open.
  const actionRow=cells?.axis==='column'||insertions.some(insertion=>insertion.axis==='column')
  const menu = useBlockToolbarPosition(tableAnchor, menuRef, { active: active && !readOnly, alignment: 'center', aboveGap: actionRow?62:28, belowGap: 16, getAnchorRect:anchorRect })

  useEffect(() => {
    if (readOnly) return
    const table = ReactEditor.toDOMNode(editor, element) as HTMLTableElement
    const doc = table.ownerDocument, win = doc.defaultView!
    const frame = table.closest<HTMLElement>('.blo-table-frame') ?? table
    let origin: Path | undefined, snapped: Range | undefined
    let enteringEdit = false, selectingMultipleCells = false
    // Text drags inside the cell being edited are driven by the pointer and
    // always stay in that cell, so nothing outside ever flashes as selected.
    let editingCell: Path | undefined, editingAnchor: Point | undefined
    let editingElement: HTMLElement | undefined, editingDrag = false, editingMoved = false
    let hoverTimer: number | undefined, leaveTimer: number | undefined
    let pending: Insertion[] | undefined
    let repairing = false, showingInsertions = false, watchingScroll = false
    const endEditingDrag = () => {
      editingCell = undefined; editingAnchor = undefined; editingElement = undefined; editingDrag = false; editingMoved = false
    }
    const clampToEditingCell = (point: Point): Point => {
      const start = Editor.start(editor, editingCell!), end = Editor.end(editor, editingCell!)
      if (Point.isBefore(point, start)) return start
      if (Point.isAfter(point, end)) return end
      return point
    }
    /** Visual lines of the edited cell: leaf boxes of one line are merged. */
    const editingLines = () => {
      const lines: { left: number; right: number; top: number; bottom: number }[] = []
      if (!editingElement) return lines
      for (const string of editingElement.querySelectorAll('[data-slate-string]')) {
        const node = string.firstChild
        if (!node || node.nodeType !== 3) continue
        const range = doc.createRange()
        range.selectNodeContents(node)
        for (const rect of Array.from(range.getClientRects())) {
          const line = lines.find(item => Math.abs(item.top - rect.top) < 2 && Math.abs(item.bottom - rect.bottom) < 2)
          if (line) {
            line.left = Math.min(line.left, rect.left)
            line.right = Math.max(line.right, rect.right)
          } else {
            lines.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom })
          }
        }
      }
      return lines
    }
    const editingPointAt = (x: number, y: number): Point | undefined => {
      if (!editingElement) return
      const lines = editingLines()
      // Nearest line to the pointer; an empty cell falls back to its own box.
      const bounds = editingElement.getBoundingClientRect()
      let box = { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom }
      if (lines.length) {
        box = lines.reduce((best, line) =>
          Math.abs((line.top + line.bottom) / 2 - y) < Math.abs((best.top + best.bottom) / 2 - y) ? line : best)
      }
      // Only the horizontal position decides where inside the line it lands.
      const left = box.left + 1, right = Math.max(left, box.right - 1)
      const top = box.top + 1, bottom = Math.max(top, box.bottom - 1)
      const cx = Math.min(Math.max(x, left), right), cy = Math.min(Math.max(y, top), bottom)
      const hit = doc.caretRangeFromPoint(cx, cy)
      const point = hit && ReactEditor.toSlatePoint(editor, [hit.startContainer, hit.startOffset], { exactMatch: false, suppressThrow: true })
      if (point) return clampToEditingCell(point)
      return x < left ? Editor.start(editor, editingCell!) : Editor.end(editor, editingCell!)
    }
    const insideEditingCell = (point: Point): boolean =>
      !!editingCell && !Point.isBefore(point, Editor.start(editor, editingCell)) && !Point.isAfter(point, Editor.end(editor, editingCell))
    const cancelHover = () => { win.clearTimeout(hoverTimer); hoverTimer = undefined; pending = undefined }
    const stopWatchingScroll = () => {
      if (!watchingScroll) return
      watchingScroll = false
      doc.removeEventListener('scroll', hideInsertions, true)
    }
    const hideInsertions = () => {
      cancelHover(); win.clearTimeout(leaveTimer); leaveTimer = undefined
      stopWatchingScroll()
      if (showingInsertions) { showingInsertions = false; setInsertions([]) }
    }
    setInsertions(previous => previous.length ? [] : previous)
    const cellPath = (cell: HTMLElement | undefined) => {
      if (!cell || cell.closest('table') !== table) return
      const node = ReactEditor.toSlateNode(editor, cell)
      return Element.isElement(node) && node.type === 'table-cell' ? ReactEditor.findPath(editor, node) : undefined
    }
    const cellAt = (event: MouseEvent) => cellPath(tableCellFromPointer(event.target, event.clientX, event.clientY))
    const synchronize = () => {
      if (!snapped || repairing) return
      repairing = true
      try {
        setPointerSelection(editor, snapped, doc)
      } finally { repairing = false }
    }
    /** Native selection can spill into neighbouring cells; keep it in the edited one. */
    const down = (event: MouseEvent) => {
      if (event.button !== 0 || menuRef.current?.contains(event.target as globalThis.Node) || insertRef.current?.contains(event.target as globalThis.Node)) return
      hideInsertions()
      origin = undefined; snapped = undefined; enteringEdit = false; selectingMultipleCells = false
      endEditingDrag()
      const target = event.target as HTMLElement
      const inMath = !!target.closest('.blo-math-surface')
      if (!inMath && target.closest('[contenteditable="false"],button')) return
      if (table.contains(target)) {
        origin = cellAt(event)
        if (!origin) return
        // Inside an already-edited cell, let inline formulas handle their own
        // click, drag-selection and double-click editing gestures.
        if (inMath && isTableCellEditing(editor, origin)) {
          origin = undefined
          return
        }
        clearTableAxisSelection(editor)
        if (isTableCellEditing(editor, origin) && event.detail < 2) {
          // Take over the drag: the browser's own selection would run past the
          // cell first and only be corrected later, which flickers.
          event.preventDefault()
          editingCell = origin
          editingElement = target.closest<HTMLElement>('td,th') ?? undefined
          const focus = editingPointAt(event.clientX, event.clientY) ?? Editor.start(editor, origin)
          const selection = editor.selection
          editingAnchor = event.shiftKey && selection && insideEditingCell(selection.anchor) ? selection.anchor : focus
          editingDrag = true
          editingMoved = false
          origin = undefined
          ReactEditor.focus(editor)
          setPointerSelection(editor, { anchor: editingAnchor, focus }, doc)
          return
        }
        if (event.detail >= 2) {
          event.preventDefault()
          if (inMath) event.stopPropagation()
          enteringEdit = beginTableCellEdit(editor,origin); ReactEditor.focus(editor)
          origin = undefined
        } else if (!isTableCellEditing(editor,origin)) {
          event.preventDefault()
          if (inMath) event.stopPropagation()
          selectTableCell(editor,origin)
          snapped = Editor.range(editor,origin)
          ReactEditor.focus(editor)
        }
      }
    }
    const click = (event: MouseEvent) => {
      const target=event.target as HTMLElement
      const inMath = !!target.closest('.blo-math-surface')
      if(!inMath && target.closest('[contenteditable="false"],button'))return
      const cell=cellAt(event)
      if(!cell)return
      if(enteringEdit) {
        event.preventDefault();event.stopPropagation()
      } else if(tableCellSelection(editor)?.kind==='cell') {
        event.preventDefault();event.stopPropagation()
      }
    }
    // Entering cell-edit via a double-click on a formula must not also open
    // the formula editor; a second double-click inside the edited cell does.
    const dblclick = (event: MouseEvent) => {
      if (!enteringEdit) return
      event.preventDefault(); event.stopPropagation()
      enteringEdit = false
    }
    // Chromium dispatches compositionstart on the editable root, not the td.
    const composition = () => { if(tableCellSelection(editor)?.table===element)prepareTableCellComposition(editor) }
    const hover = (event: MouseEvent) => {
      if (event.buttons || !table.contains(event.target as globalThis.Node)) return
      const handle=event.target instanceof globalThis.Element?event.target.closest<HTMLElement>('[data-table-axis]'):null
      const axis=handle?.getAttribute('data-table-axis')
      if(!handle||(axis!=='row'&&axis!=='column')){hideInsertions();return}
      win.clearTimeout(leaveTimer); leaveTimer = undefined
      const rect = table.getBoundingClientRect()
      const target = handle.closest('td') as HTMLTableCellElement | null
      if (!target || target.closest('table') !== table) return
      const cell = target.getBoundingClientRect(), row = target.parentElement as HTMLTableRowElement
      const button=handle.getBoundingClientRect()
      const viewport=editorOverlayViewport(handle)
      if(button.bottom<=viewport.top||button.top>=viewport.bottom||button.right<=viewport.left||button.left>=viewport.right){hideInsertions();return}
      // Portaled controls may sit outside the table's internal scroll viewport.
      const controlHost=table.closest<HTMLElement>('.wysimark-container')??table
      const controlViewport=editorOverlayViewport(controlHost),controlBounds=controlHost.getBoundingClientRect()
      controlViewport.left=Math.max(controlViewport.left,controlBounds.left)
      controlViewport.right=Math.min(controlViewport.right,controlBounds.right)
      controlViewport.top=Math.max(controlViewport.top,controlBounds.top)
      controlViewport.bottom=Math.min(controlViewport.bottom,controlBounds.bottom)
      const right = event.clientX >= button.left + button.width / 2
      const below = event.clientY >= button.top + button.height / 2
      const next: Insertion[] = []
      if (axis === 'column') next.push({ axis: 'column', index: target.cellIndex + (right ? 1 : 0),
        left: (right ? cell.right : cell.left) - 14, top: rect.top - 54 })
      else next.push({ axis: 'row', index: row.sectionRowIndex + (below ? 1 : 0),
        left: rect.left - 54, top: (below ? cell.bottom : cell.top) - 14 })
      for (const button of next) {
        button.left = Math.max(controlViewport.left + 4, Math.min(controlViewport.right - 32, button.left))
        button.top = Math.max(controlViewport.top + 4, Math.min(controlViewport.bottom - 32, button.top))
      }
      if (pending?.length === next.length && pending.every((button, i) =>
        button.axis === next[i].axis && button.index === next[i].index && button.left === next[i].left && button.top === next[i].top)) return
      cancelHover()
      pending = next
      if (showingInsertions) { showingInsertions = false; setInsertions([]) }
      if (!watchingScroll) {
        watchingScroll = true
        doc.addEventListener('scroll', hideInsertions, { capture: true, passive: true })
      }
      hoverTimer = win.setTimeout(() => { hoverTimer = undefined; showingInsertions = true; setInsertions(next) }, 220)
    }
    const move = (event: MouseEvent) => {
      if (editingCell) {
        if (!(event.buttons & 1)) { endEditingDrag(); return }
        const focus = editingPointAt(event.clientX, event.clientY)
        if (!focus) return
        event.preventDefault()
        editingMoved = true
        setPointerSelection(editor, { anchor: editingAnchor ?? focus, focus }, doc)
        return
      }
      if (!origin || !(event.buttons & 1)) {
        if (insertRef.current?.contains(event.target as globalThis.Node)) {
          win.clearTimeout(leaveTimer); leaveTimer = undefined
        } else if (!table.contains(event.target as globalThis.Node)) {
          cancelHover()
          if (leaveTimer === undefined) leaveTimer = win.setTimeout(hideInsertions, 180)
        }
        return
      }
      event.preventDefault()
      const cell = cellPath(tableCellFromDragPoint(table, frame, event))
      if (!cell) return
      selectingMultipleCells = !Path.equals(cell, origin)
      if (selectingMultipleCells || snapped) {
        const path = Path.parent(Path.parent(origin))
        const top = Math.min(origin[origin.length - 2], cell[cell.length - 2])
        const bottom = Math.max(origin[origin.length - 2], cell[cell.length - 2])
        const left = Math.min(origin[origin.length - 1], cell[cell.length - 1])
        const right = Math.max(origin[origin.length - 1], cell[cell.length - 1])
        snapped = { anchor: Editor.start(editor, [...path, top, left]), focus: Editor.end(editor, [...path, bottom, right]) }
        if (!selectingMultipleCells) selectTableCell(editor, cell)
        synchronize()
      }
    }
    const up = () => {
      // A drag would otherwise collapse the selection through the following click.
      if (editingDrag && editingMoved) preservePointerSelectionClick(editor)
      endEditingDrag()
      if (!origin) return
      if (!selectingMultipleCells || !snapped || !selectWholeTableDrag(editor, origin.slice(0, -2), snapped)) synchronize()
      origin = undefined; snapped = undefined
    }
    const dismiss = hideInsertions
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss() }
    table.addEventListener('mousemove', hover)
    table.addEventListener('click',click,true)
    table.addEventListener('dblclick', dblclick, true)
    doc.addEventListener('compositionstart',composition,true)
    doc.addEventListener('mousedown', down, true)
    doc.addEventListener('mousemove', move, true)
    doc.addEventListener('mouseup', up)
    doc.addEventListener('selectionchange', synchronize)
    doc.addEventListener('keydown', key, true)
    win.addEventListener('resize', dismiss)
    return () => {
      win.clearTimeout(hoverTimer); win.clearTimeout(leaveTimer)
      table.removeEventListener('mousemove', hover)
      table.removeEventListener('click',click,true)
      table.removeEventListener('dblclick', dblclick, true)
      doc.removeEventListener('compositionstart',composition,true)
      doc.removeEventListener('mousedown', down, true)
      doc.removeEventListener('mousemove', move, true)
      doc.removeEventListener('mouseup', up)
      doc.removeEventListener('selectionchange', synchronize)
      doc.removeEventListener('keydown', key, true)
      stopWatchingScroll()
      win.removeEventListener('resize', dismiss)
    }
  }, [editor, element, readOnly])

  const selectionInTable=(path:Path)=>editor.selection&&Path.isAncestor(path,editor.selection.anchor.path)&&Path.isAncestor(path,editor.selection.focus.path)
  const focusTable=(path:Path)=>{
    if(!selectionInTable(path))Transforms.select(editor,Editor.start(editor,path))
    ReactEditor.focus(editor)
  }
  const align = (align: TableColumnAlign) => {
    const path = ReactEditor.findPath(editor, element), selection = editor.selection
    const inside=selectionInTable(path)
    const cells = inside?tableCellSelection(editor):undefined
    const anchor = inside&&selection?selection.anchor.path[path.length+1]:0
    const focus = inside&&selection?selection.focus.path[path.length+1]:element.columns.length-1
    const left = cells?.left ?? Math.min(anchor, focus), right = cells?.right ?? Math.max(anchor, focus)
    const columns = element.columns.map((column, x) => x >= left && x <= right ? { align } : column)
    HistoryEditor.withNewBatch(editor, () => Transforms.setNodes(editor, { columns }, { at: path }))
    focusTable(path)
  }
  const insert = (insertion: Insertion) => {
    const path = ReactEditor.findPath(editor, element)
    const count = insertion.axis === 'row' ? element.children.length : element.columns.length
    const index = Math.min(insertion.index, count - 1), offset = insertion.index === count ? 1 : 0
    const at = [...path, insertion.axis === 'row' ? index : 0, insertion.axis === 'column' ? index : 0]
    HistoryEditor.withNewBatch(editor, () => {
      if (insertion.axis === 'row') editor.tablePlugin.insertRow({ at, offset })
      else editor.tablePlugin.insertColumn({ at, offset })
    })
    setInsertions([]); ReactEditor.focus(editor)
  }
  if (readOnly) return null
  // Menus belong to the table's window, which may be a popout window.
  const hostDocument = () => {
    try { return (ReactEditor.toDOMNode(editor, element) as HTMLElement).ownerDocument } catch { return document }
  }
  return <>
    {active && tableAnchor && createPortal(<div ref={menuRef} className="wysimark-overlay wysimark-block-toolbar wysimark-table-actions" data-table-align-menu contentEditable={false}
      style={{ position: 'fixed', left: menu.left, top: menu.top, maxWidth: menu.maxWidth, visibility: menu.visible ? 'visible' : 'hidden', pointerEvents: menu.visible ? 'auto' : 'none' }}>
      {(['left', 'center', 'right'] as const).map(value => <button key={value} aria-label={ui(value === 'left' ? '列左对齐' : value === 'center' ? '列居中对齐' : '列右对齐')}
        onMouseDown={event => { event.preventDefault(); event.stopPropagation(); align(value) }}>
        <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          {[5, 10, 15, 20].map((y, i) => <path key={y} d={`M${i % 2 ? value === 'right' ? 10 : value === 'center' ? 6 : 3 : 3} ${y}h${i % 2 ? 11 : 18}`} />)}
        </svg>
      </button>)}
      {(['headerRow', 'headerColumn'] as const).map(key => <button key={key} aria-label={ui(key === 'headerRow' ? '标题行' : '标题列')}
        aria-pressed={key === 'headerRow' ? element.headerRow !== false : !!element.headerColumn}
        onMouseDown={event => {
          event.preventDefault(); event.stopPropagation()
          const value = key === 'headerRow' ? element.headerRow === false : !element.headerColumn
          const path=ReactEditor.findPath(editor,element)
          HistoryEditor.withNewBatch(editor, () => Transforms.setNodes(editor, { [key]: value }, { at:path }))
          focusTable(path)
        }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="1" />
          <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
          <path d={key === 'headerRow' ? 'M3 3h18v6H3z' : 'M3 3h6v18H3z'} fill="currentColor" stroke="none" />
        </svg>
      </button>)}
    </div>, hostDocument().body)}
    {active && insertions.length > 0 && createPortal(<div ref={insertRef} contentEditable={false}>
      {insertions.map(insertion => <div key={insertion.axis} className="wysimark-overlay wysimark-table-actions wysimark-table-insert" data-table-insert={insertion.axis} data-insert-index={insertion.index} style={{ position: 'fixed', left: insertion.left, top: insertion.top }}>
      <button aria-label={ui(insertion.axis === 'row' ? insertion.index === element.children.length ? '下方插入行' : '上方插入行' : insertion.index === element.columns.length ? '右侧插入列' : '左侧插入列')} onMouseDown={event => { event.preventDefault(); event.stopPropagation(); insert(insertion) }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
      </button>
      </div>)}
    </div>, hostDocument().body)}
  </>
}
