import { Text as SlateText } from "slate"

import { Segment, Text } from "../../../types"
import { assertUnreachable } from "../../../utils"
import { serializeImageShared } from "../../serialize-image-shared"
import { EscapeTextOptions, getCommonInlineCodeMarks } from "../utils"
import { serializeCodeText } from "../segment/serialize-code-text"
import { serializeAnchor } from "./serialize-anchor"
import { serializeNonCodeText } from "./serialize-non-code-text"
import { cleanInlineStyle } from '../../../../../blocks/typography'
import { serializeMath } from "../../../../math-plugin/serialize"
import { serializeLine } from '../serialize-line'
import { serializeCodeFrame } from './serialize-code-frame'

export function serializeSegment(
  segment: Segment,
  options?: EscapeTextOptions,
  preserveCodeBoundary = false
): string {
  if (SlateText.isText(segment)) {
    if (segment.inlineStyle) {
      const { inlineStyle, ...text } = segment;
      const style=cleanInlineStyle(inlineStyle)
      return style?`<span style="${style}">${serializeSegment(text, options)}</span>`:serializeSegment(text, options);
    }
    if (segment.html) return segment.text
    if (segment.footnote) return `[^${segment.footnote}]`
    /**
     * If the segment is a `code` segment, we need to use a different strategy
     * for escaping the `code` segment. This is why it needs a separate
     * serializing function.
     */
    if (segment.code) return serializeCodeText(segment, options)
    /**
     * Otherwise, we use the standard text escaping code.
     */
    return serializeNonCodeText(segment, options)
  }
  switch (segment.type) {
    case 'inline-code': {
      if (!segment.children.some(text => text.text)) return ''
      const commonMarks = getCommonInlineCodeMarks(segment.children)
      if (preserveCodeBoundary || segment.children.length > 1) {
        return serializeCodeFrame(segment, commonMarks)
      }
      return serializeLine(
        segment.children.map(text => ({ ...text, code: true })),
        commonMarks,
        commonMarks,
        options,
      )
    }
    case "math-inline": {
      const formula = serializeMath(segment.latex, false, options?.inTable)
      const leaf = segment.children.find(child => SlateText.isText(child)) as Text | undefined
      if (!leaf) return formula
      const style = cleanInlineStyle(leaf.inlineStyle)
      return style ? `<span style="${style}">${formula}</span>` : formula
    }
    case "anchor": {
      return serializeAnchor(segment, options)
    }
    case "image-inline":
      return serializeImageShared(segment, options)
    default:
      assertUnreachable(segment)
  }
}
