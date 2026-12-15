import { ui } from "../../utils/translations"
import { useCallback, useId, useRef } from "react"
import { Editor, Node, Path, Transforms } from "slate"
import { ReactEditor, useSelected, useSlateSelector, useSlateStatic, useReadOnly } from "slate-react"
import { useEditorFocused } from "../../entry/use-editor-focused"

import { ConstrainedRenderElementProps } from "../../sink"
import { useLayer } from "../../use-layer"
import { ChevronDownIcon } from "../icons/ChevronDownIcon"
import { $CodeBlock, $CodeBlockControls, $CodeBlockLanguage, $CodeBlockLines, $CodeBlockScroller } from "../styles"
import { CodeBlockElement } from "../types"
import { LanguageMenu } from './LanguageMenu'
import { CodeBlockActions } from "./CodeBlockActions"
import { useBlockSelection } from '../../../blocks/use-block-selection'

export function CodeBlock({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<CodeBlockElement>) {
  const ref = useRef<HTMLButtonElement>(null)
  const labelId = useId()
  const editor = useSlateStatic()
  const selected = useSelected()
  const blockSelected = useBlockSelection(element)
  const focused = useEditorFocused(editor)
  const readOnly = useReadOnly()
  const dropdown = useLayer("code-block-dropdown")
  const onClick = useCallback(() => {
    if (readOnly) return
    if (dropdown.layer) { dropdown.close(); return }
    const dest = ref.current
    if (dest === null) return
    dropdown.open(() => (
      <LanguageMenu dest={dest} element={element} close={dropdown.close} />
    ))
  }, [element, readOnly, dropdown])

  const isMermaid = element.language.toLowerCase() === "mermaid"
  // Only expand a Mermaid diagram into source code when the selection stays
  // inside it; cross-block drags (or Ctrl+A) should keep the diagram stable.
  const selectionInsideBlock = useSlateSelector(useCallback((ed: Editor) => {
    if (!isMermaid || !ed.selection) return false
    try {
      const path = ReactEditor.findPath(ed, element)
      return Path.isAncestor(path, ed.selection.anchor.path) && Path.isAncestor(path, ed.selection.focus.path)
    } catch {
      return false
    }
  }, [element, isMermaid]))
  if (isMermaid && !(selected && focused && !readOnly && selectionInsideBlock) && editor.wysimark.renderMermaidPreview) {
    const code = element.children.map((line) => Node.string(line)).join("\n")
    return (
      <$CodeBlock
        data-wysimark-code-block
        data-block-selected={blockSelected && !readOnly || undefined}
        className={blockSelected && !readOnly ? "--selected" : ""}
        {...attributes}
      >
        <div contentEditable={false} data-wysimark-mermaid-scroller style={{ padding: "1em", overflowX: "auto" }}
          onMouseDown={event => {
            // Native scrollbar events target the scrolling element itself.
            // Keep their default action and prevent Slate from selecting the
            // hidden source. Renderer-owned scroll containers follow the same rule.
            event.stopPropagation()
            const target = event.target as HTMLElement
            if (readOnly || event.button !== 0 || target === event.currentTarget ||
              target.scrollWidth > target.clientWidth || target.scrollHeight > target.clientHeight) return
            event.preventDefault()
            const path = ReactEditor.findPath(editor, element)
            Transforms.select(editor, Editor.start(editor, path))
            ReactEditor.focus(editor)
          }}>
          {editor.wysimark.renderMermaidPreview(code)}
        </div>
        <div aria-hidden="true" style={{ display: "none" }}>{children}</div>
      </$CodeBlock>
    )
  }

  return (
    <$CodeBlock data-wysimark-code-block data-block-selected={blockSelected && !readOnly || undefined} className={blockSelected && !readOnly ? "--selected" : ""} {...attributes}>
      <$CodeBlockScroller data-wysimark-code-scroller>
        <$CodeBlockLines data-wysimark-code-lines>{children}</$CodeBlockLines>
        <$CodeBlockControls contentEditable={false} data-wysimark-code-controls>
          {selected && focused && !readOnly ? <CodeBlockActions element={element} /> : null}
          <$CodeBlockLanguage data-wysimark-code-language type="button" disabled={readOnly} aria-labelledby={`${labelId} ${labelId}-value`} aria-haspopup="listbox" onMouseDown={event => { event.preventDefault(); event.stopPropagation() }} onClick={onClick} ref={ref}>
            <span id={labelId} hidden>{ui("代码语言")}</span>
            <span id={`${labelId}-value`}>{element.language || "text"}</span>
            <ChevronDownIcon />
          </$CodeBlockLanguage>
        </$CodeBlockControls>
      </$CodeBlockScroller>
    </$CodeBlock>
  )
}
