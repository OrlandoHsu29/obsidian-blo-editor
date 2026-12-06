import { ui } from "../../utils/translations"
import { clsx } from "clsx"
import { useCallback, useEffect } from "react"
import { ReactEditor, useReadOnly, useSlateSelector, useSlateStatic } from "slate-react"
import { Menu } from 'obsidian'
import { showAnchoredMenu } from '../../use-reposition/native-menu'
import { listHeadingLevel, MAX_BODY_LIST_NUMBER, resolveOrderedNumbers, rootCache, setNumbering } from '../../../blocks/model'
import { Editor, Element, Node } from 'slate'

import { ConstrainedRenderElementProps } from "../../sink"

import { normalizeOrderedFirstAtDepth } from "../normalize-node"
import { OrderedListItemElement as OrderedListItemElement } from "../types"
import { $OrderedListItem } from "./styles"

export function OrderedListItem({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<OrderedListItemElement>) {
  const editor = useSlateStatic()
  const readOnly = useReadOnly()

  const first = element.children[0]
  const heading = element.blockChildren && Element.isElement(first) && first.type === 'heading' ? first : undefined
  const { index, number, label } = useSlateSelector(useCallback((editor: Editor) => {
    const cache = rootCache(editor), index = cache.indices.get(element)
    let number = cache.numbers.get(element) ?? element.start ?? 1
    let label = cache.numberLabels.get(element)
    if (index === undefined) {
      try {
        const path = ReactEditor.findPath(editor, element), parent = Node.parent(editor, path)
        const resolved = resolveOrderedNumbers(parent.children)
        number = resolved.numbers.get(element) ?? number
        label = resolved.numberLabels.get(element)
      } catch { /* element detached */ }
    }
    return { index, number, label: label ?? `${number}.` }
  }, [element]), (a, b) => a === b || !!a && !!b && a.index === b.index && a.number === b.number && a.label === b.label)
  const subtitle = listHeadingLevel(element) === 5
  useEffect(() => {
    const path = ReactEditor.findPath(editor, element)
    normalizeOrderedFirstAtDepth(editor, [element, path])
  }, [])
  const style = {
    marginLeft: `calc(${element.depth * 2}em - var(--blo-quote-content-indent, 0em))`,
    "--list-item-var": `list-item-depth-${element.depth}`,
    counterReset: element.start != null ? `list-item-depth-${element.depth} ${element.start - 1}` : undefined,
  } as React.CSSProperties
  const className = clsx({ "--first-at-depth": element.__firstAtDepth })
  return (
    <$OrderedListItem {...attributes} data-list-heading-level={heading?.level??(subtitle?5:undefined)} className={className} style={style}>
      <button className="wysimark-list-number" contentEditable={false} disabled={readOnly||index===undefined} data-list-number={number} data-list-marker={subtitle||!heading&&number>=1&&number<=MAX_BODY_LIST_NUMBER?true:undefined} aria-description={ui('序号 {number}，设置编号',{number:subtitle?label.slice(0,-1):number})} onMouseDown={event=>event.preventDefault()} onClick={event=>{
        if(index===undefined)return
        event.preventDefault();event.stopPropagation();const menu=new Menu()
        menu.addItem(item=>item.setTitle(ui("继续编号")).setIcon('list-ordered').onClick(()=>setNumbering(editor,index,'continue')))
        menu.addItem(item=>item.setTitle(ui(subtitle?"重新编号（从 a 开始）":"重新编号（从 1 开始）")).setIcon('rotate-ccw').onClick(()=>setNumbering(editor,index,'restart')))
        showAnchoredMenu(menu,event.currentTarget)
      }}><span className="wysimark-list-number-label">{label}</span></button>
      <div className="wysimark-list-content">{children}</div>
    </$OrderedListItem>
  )
}
