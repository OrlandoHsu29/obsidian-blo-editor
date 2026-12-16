import { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { Path, Range } from "slate"
import { ReactEditor, useReadOnly, useSelected, useSlateSelector, useSlateStatic } from "slate-react"

import { ConstrainedRenderElementProps } from "../../sink"

import { normalizeTableIndexes } from "../normalize/normalize-table"
import { TableElement } from "../types"
import { $Table } from "./styles"
import { TableContext, TableDeletePreview } from "./table-context"
import { useBlockSelection } from '../../../blocks/use-block-selection'
import { getTableAxisSelection, subscribeTableAxisSelection, tableCellSelection } from '../cell-selection'
import { TableInteractions } from './table-interactions'
import { useTableOverflow } from './use-table-overflow'
import { RowMenu } from './table-cell/row-menu'

/** Render row handles in a stationary rail outside .blo-table-scroll so horizontal
 * scrolling never lags behind or exposes scrolled cells in the left gutter. */
function TableRowRail({ element, frame }: { element: TableElement; frame: RefObject<HTMLDivElement | null> }) {
  const railRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = frame.current, rail = railRef.current
    const table = host?.querySelector('table')
    if (!host || !rail || !table) return
    const win = host.ownerDocument.defaultView!
    const sync = () => {
      const hostRect = host.getBoundingClientRect()
      const scale = host.offsetWidth ? hostRect.width / host.offsetWidth : 1
      const rows = table.rows, handles = rail.children
      const count = Math.min(rows.length, handles.length)
      const boxes: Array<[number, number]> = []
      for (let i = 0; i < count; i++) {
        const rect = rows[i].getBoundingClientRect()
        boxes.push([(rect.top - hostRect.top) / scale, rect.height / scale])
      }
      for (let i = 0; i < count; i++) {
        const handle = handles[i] as HTMLElement
        const [top, height] = boxes[i]
        handle.style.top = `${top}px`
        handle.style.height = `${height + 1}px`
      }
    }
    sync()
    const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(sync) : null
    if (observer) {
      observer.observe(host)
      observer.observe(table)
      for (const row of Array.from(table.rows)) observer.observe(row)
    }
    return () => observer?.disconnect()
  }, [element, frame])
  return (
    <div ref={railRef} className="blo-table-row-rail" contentEditable={false}>
      {element.children.map((row, y) => {
        const firstCell = row.children[0]
        return firstCell ? <RowMenu key={y} cellElement={firstCell} rowIndex={y} /> : null
      })}
    </div>
  )
}

export function Table({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<TableElement>) {
  const editor = useSlateStatic()
  const isSelected = useSelected()
  const readOnly=useReadOnly()
  const blockSelected=useBlockSelection(element)
  // Mixed ranges use the table's block highlight and keep its controls closed.
  const crossBlockSelection=useSlateSelector(useCallback(editor=>{
    const selection=editor.selection
    if(!selection||Range.isCollapsed(selection))return false
    const path=ReactEditor.findPath(editor,element)
    return !Path.isAncestor(path,selection.anchor.path)||!Path.isAncestor(path,selection.focus.path)
  },[editor,element]))
  const controlsActive=!readOnly&&!crossBlockSelection&&(isSelected||blockSelected)
  const frame = useTableOverflow(element)
  const [deletePreview,setDeletePreview]=useState<TableDeletePreview>(null)
  const axis=useSyncExternalStore(useCallback(listener=>subscribeTableAxisSelection(editor,listener),[editor]),
    useCallback(()=>getTableAxisSelection(editor),[editor]))
  const cells=useSlateSelector(useCallback(editor=>{
    if(blockSelected)return undefined
    const cells=tableCellSelection(editor)
    return cells?.table===element?cells:undefined
  },[element,blockSelected,axis]),(a,b)=>a?.table===b?.table&&a?.left===b?.left&&a?.right===b?.right&&a?.top===b?.top&&a?.bottom===b?.bottom&&a?.axis===b?.axis&&a?.kind===b?.kind)
  /**
   * The first time we render a table, we make sure it is normalized.
   * When it comes out of an `initialValue` it's not guaranteed to include
   * `x` and `y` properties as they are optional.
   *
   * This mainly helps us not have to manually add these values when the
   * `x` and `y` are purely an internal requirement for rendering.
   */
  useEffect(() => {
    try {
      const path = ReactEditor.findPath(editor, element)
      normalizeTableIndexes(editor, [element, path])
    } catch {
      // The element path may be stale if other normalizations shifted indices
      // before this effect runs. normalizeNode will handle x/y as needed.
    }
  }, [])
  return (
    <TableContext.Provider value={{ isSelected:isSelected&&!readOnly,controlsActive,blockSelected:blockSelected&&!readOnly,cells,headerRow:element.headerRow!==false,headerColumn:!!element.headerColumn,deletePreview:controlsActive?deletePreview:null,setDeletePreview }}>
      <div ref={frame} className="blo-table-frame" data-header-column={element.headerColumn ? 'true' : undefined} data-controls-active={controlsActive || undefined} data-block-selected={blockSelected&&!readOnly||undefined} data-scrollbar-active={isSelected||blockSelected||!!cells||undefined}>
        <div className="blo-table-placeholder" aria-hidden="true" />
        {controlsActive ? <TableRowRail element={element} frame={frame} /> : null}
        <div className="blo-table-scroll">
          <$Table {...attributes} columns={element.columns} data-block-selected={blockSelected&&!readOnly||undefined} data-cell-selection={!readOnly&&!blockSelected&&!!cells||undefined}
            data-text-selection={readOnly||isSelected&&!cells&&!blockSelected&&!crossBlockSelection||undefined}>
            <tbody>{children}</tbody>
          </$Table>
        </div>
      </div>
      <TableInteractions element={element} readOnly={readOnly} active={controlsActive} />
    </TableContext.Provider>
  )
}
