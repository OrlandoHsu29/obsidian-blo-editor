import { clsx } from 'clsx'
import { type CSSProperties, type MutableRefObject, type Ref, useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { Path, Range } from 'slate'
import { ReactEditor, RenderElementProps, useReadOnly, useSlateSelection, useSlateStatic } from 'slate-react'
import { inlineStyleProps } from '../../blocks/typography'
import { getInlineCodeCommentDecoration, subscribeEditorComments } from '../../comments/store'
import { useContinuousInlineMarks } from '../utils/continuous-inline-marks'
import { $InlineCode } from './styles'
import type { InlineCodeElement } from './types'

export type InlineCodeMarks = {
  highlight: boolean
  highlightBackground?: string
  strike: boolean
  underline: boolean
  decorationColor?: string
}

/**
 * Derive continuous chip-level marks when every non-empty text leaf inside
 * inline code shares the same highlight, strikethrough, or underline.
 */
export function uniformInlineCodeMarks(children: InlineCodeElement['children']): InlineCodeMarks {
  const nonEmpty = children.filter(leaf => leaf.text.length > 0)
  const leaves = nonEmpty.length > 0 ? nonEmpty : children
  if (leaves.length === 0) return { highlight: false, strike: false, underline: false }
  const styles = leaves.map(leaf => inlineStyleProps(leaf.inlineStyle))
  const firstBg = styles[0]?.backgroundColor
  const highlight = leaves.every((leaf, index) => (!!leaf.highlight || !!styles[index]?.backgroundColor) && styles[index]?.backgroundColor === firstBg)
  const strike = leaves.every(leaf => !!leaf.strike)
  const underline = leaves.every(leaf => !!leaf.underline)
  const firstColor = styles[0]?.color
  const decorationColor = firstColor && styles.every(style => style?.color === firstColor) ? firstColor : undefined
  return {
    highlight,
    highlightBackground: highlight ? firstBg : undefined,
    strike,
    underline,
    decorationColor,
  }
}

/** Only mount a selection subscriber while an inline-code chip is empty. */
function EmptyInlineCodeCaret({ element }: { element: InlineCodeElement }) {
  const editor = useSlateStatic()
  const selection = useSlateSelection()

  useLayoutEffect(() => {
    if (editor.wysimark.readOnly || !selection || !Range.isCollapsed(selection) ||
      !ReactEditor.isFocused(editor) || ReactEditor.isComposing(editor)) return
    const path = ReactEditor.findPath(editor, element)
    if (!Path.isAncestor(path, selection.anchor.path)) return
    const range = ReactEditor.toDOMRange(editor, selection)
    const native = range.startContainer.ownerDocument?.getSelection()
    if (native && (native.anchorNode !== range.startContainer || native.anchorOffset !== range.startOffset ||
      native.focusNode !== range.endContainer || native.focusOffset !== range.endOffset)) {
      native.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset)
    }
  }, [editor, element, selection])

  return null
}

export function InlineCode({ element, attributes, children }: Omit<RenderElementProps, 'element'> & { element: InlineCodeElement }) {
  const editor = useSlateStatic()
  const readOnly = useReadOnly()
  const empty = element.children.every(text => text.text === '')
  const subscribeCodeComment = useCallback(
    (listener: () => void) => subscribeEditorComments(editor, listener),
    [editor],
  )
  const codeCommentKey = useSyncExternalStore(
    subscribeCodeComment,
    () => {
      const info = getInlineCodeCommentDecoration(editor, element)
      return info ? `${info.commentId}:${info.active ? 1 : 0}:${info.kind}:${info.continuesLeft ? 1 : 0}:${info.continuesRight ? 1 : 0}` : ''
    },
    () => '',
  )
  const [commentId, commentActiveFlag, commentKind, commentLeftFlag, commentRightFlag] = codeCommentKey
    ? codeCommentKey.split(':')
    : ['', '0', 'question', '0', '0']
  const codeCommented = !!commentId
  const codeCommentActive = codeCommented && commentActiveFlag === '1'
  const marks = uniformInlineCodeMarks(element.children)
  const decorated = marks.highlight || marks.strike || marks.underline || codeCommented
  const codeRef = useRef<HTMLElement | null>(null)
  const probeHostRef = useRef<HTMLSpanElement | null>(null)
  const slateRef = (attributes as { ref?: Ref<HTMLElement> }).ref
  const setCodeRef = (node: HTMLElement | null) => {
    codeRef.current = node
    if (typeof slateRef === 'function') slateRef(node)
    else if (slateRef && typeof slateRef === 'object') (slateRef as MutableRefObject<HTMLElement | null>).current = node
  }

  // Mount probes in the trailing non-editable guard span so they stay glued to
  // the code text's line even when the chip wraps onto a new line start.
  useContinuousInlineMarks(codeRef, decorated, { probeHostRef, deps: [readOnly] })

  const codeStyle: CSSProperties | undefined =
    marks.highlightBackground || marks.decorationColor
      ? ({
          ...(marks.highlightBackground ? { '--blo-inline-highlight': marks.highlightBackground } : undefined),
          ...(marks.decorationColor ? { '--blo-inline-decoration-color': marks.decorationColor } : undefined),
        } as CSSProperties)
      : undefined

  return <$InlineCode {...attributes} ref={setCodeRef} data-inline-code spellCheck={false}
    data-blo-comment={codeCommented ? 'true' : undefined}
    data-blo-comment-active={codeCommentActive ? 'true' : undefined}
    data-blo-comment-id={codeCommented ? commentId : undefined}
    data-blo-comment-kind={codeCommented ? commentKind : undefined}
    data-blo-comment-left={codeCommented && commentLeftFlag === '1' ? 'true' : undefined}
    data-blo-comment-right={codeCommented && commentRightFlag === '1' ? 'true' : undefined}
    className={clsx({
      '--underline': marks.underline,
      '--strike': marks.strike,
      '--highlight': marks.highlight,
    })}
    style={codeStyle}>
    {empty && !readOnly && <EmptyInlineCodeCaret element={element} />}
    {/* Keep Chromium from merging the editable positions inside and outside the code. */}
    <span contentEditable={false} aria-hidden style={{ fontSize: 0 }}>{'\u00a0'}</span>
    {children}
    <span ref={probeHostRef} contentEditable={false} aria-hidden style={{ fontSize: 0, whiteSpace: 'nowrap' }}>{'\u00a0'}</span>
  </$InlineCode>
}
