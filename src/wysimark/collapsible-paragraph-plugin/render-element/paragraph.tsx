import { clsx } from "clsx"
import { useCallback, useLayoutEffect, useRef } from "react"
import type { CSSProperties } from "react"
import { ReactEditor, useReadOnly, useSelected, useSlateSelector, useSlateStatic } from "slate-react"
import { isEditorSpacer, rootCache } from "../../../blocks/model"
import { isStructuredBlock, selectStructuredBoundary } from "../../../blocks/boundary"
import { structuredBlockBounds, structuredBlockContent } from '../../../blocks/structured-block'

import { ConstrainedRenderElementProps } from "../../sink"

import { ParagraphElement } from ".."
import { $Paragraph } from "./styles"
import { getIsEmpty } from "./utils"

function SpacerParagraph({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<ParagraphElement>) {
  const editor = useSlateStatic()
  const readOnly = useReadOnly()
  const selected = useSelected()
  const isEmpty = getIsEmpty(element)
  const foldHidden = useSlateSelector(useCallback(editor => rootCache(editor).foldedBy.has(element), [element]))
  const boundaryRef = useRef<HTMLParagraphElement>(null)
  const attachParagraph = useCallback((node: HTMLParagraphElement | null) => {
    boundaryRef.current = node
    attributes.ref(node)
  }, [attributes.ref])
  const anchor = useSlateSelector(useCallback(editor => {
    const index = rootCache(editor).indices.get(element)
    const previous = index === undefined ? undefined : editor.children[index - 1]
    return isStructuredBlock(previous)
      ? `--blo-${ReactEditor.findKey(editor, previous).id}` : undefined
  }, [element]))
  useLayoutEffect(() => {
    const paragraph = boundaryRef.current
    if (!anchor || !selected || readOnly || !paragraph) return
    const win = paragraph.ownerDocument.defaultView!
    let frame = 0
    const index = rootCache(editor).indices.get(element)
    if (index === undefined) return
    const block = ReactEditor.toDOMNode(editor, editor.children[index - 1])
    const position = () => {
      const parent = paragraph.offsetParent as HTMLElement | null
      if (!parent) return
      const root = block.closest<HTMLElement>('[data-wysimark-block]')
      const target = structuredBlockBounds((root && structuredBlockContent(root)) || block), origin = parent.getBoundingClientRect()
      const scale = parent.offsetWidth ? origin.width / parent.offsetWidth : 1
      const line = parseFloat(getComputedStyle(paragraph).lineHeight)
      paragraph.style.left = `${(target.right - origin.left) / scale + parent.scrollLeft - parent.clientLeft + 4}px`
      paragraph.style.top = `${(target.bottom - origin.top) / scale + parent.scrollTop - parent.clientTop - line}px`
    }
    const schedule = () => { if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; position() }) }
    // A selected boundary can live in the next Slate chunk; CSS anchors cannot
    // cross its layout containment. Measure only this active native caret.
    position()
    const observer = new win.ResizeObserver(schedule)
    observer.observe(block)
    if (paragraph.offsetParent) observer.observe(paragraph.offsetParent)
    win.addEventListener('scroll', schedule, true)
    win.addEventListener('resize', schedule)
    return () => {
      win.cancelAnimationFrame(frame); observer.disconnect()
      win.removeEventListener('scroll', schedule, true)
      win.removeEventListener('resize', schedule)
      paragraph.style.removeProperty('left'); paragraph.style.removeProperty('top')
    }
  }, [anchor, selected, readOnly, editor, element])
  return (
    <$Paragraph
      {...attributes}
      ref={attachParagraph}
      data-subtitle={element.__subtitle||undefined}
      data-block-boundary={anchor ? true : undefined}
      data-block-fold-hidden={foldHidden||undefined}
      style={anchor ? { '--blo-boundary-anchor': anchor } as CSSProperties : undefined}
      onMouseDown={event => {
        if (readOnly || event.button !== 0 || !isEmpty || !anchor) return
        const path = ReactEditor.findPath(editor, element)
        if (path.length !== 1) return
        event.preventDefault()
        selectStructuredBoundary(editor, path[0] - 1)
        ReactEditor.focus(editor)
      }}
      className={clsx({
        "--selected": selected,
        "--empty": isEmpty,
        "--collapsible": !!element.__collapsible,
      })}
    >
      {children}
    </$Paragraph>
  )
}

function PlainParagraph({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<ParagraphElement>) {
  const selected = useSelected()
  const isEmpty = getIsEmpty(element)
  return (
    <$Paragraph
      {...attributes}
      data-subtitle={element.__subtitle||undefined}
      className={clsx({
        "--selected": selected,
        "--empty": isEmpty,
        "--collapsible": !!element.__collapsible,
      })}
    >
      {children}
    </$Paragraph>
  )
}

export function Paragraph(props: ConstrainedRenderElementProps<ParagraphElement>) {
  return isEditorSpacer(props.element) ? <SpacerParagraph {...props} /> : <PlainParagraph {...props} />
}
