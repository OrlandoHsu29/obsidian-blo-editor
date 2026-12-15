import { useReadOnly, useSelected } from "slate-react"

import { ConstrainedRenderElementProps } from "../sink"

import { HorizontalRuleElement } from "."
import { $HorizontalRule } from "./styles"

export function HorizontalRule({
  attributes,
  children,
}: ConstrainedRenderElementProps<HorizontalRuleElement>) {
  const selected = useSelected()
  const readOnly = useReadOnly()
  return (
    <div {...attributes} draggable style={{ caretColor: "transparent" }}>
      {children}
      <div contentEditable={false}>
        <$HorizontalRule className={selected && !readOnly ? "--selected" : ""} />
      </div>
    </div>
  )
}
