import { Editor, Element, Node, Path, Range, Transforms } from 'slate'
import { withHistoryBatch } from '../utils/with-history-batch'
import { blockDepth, canIndentBlock, isListBlock } from '../../blocks/model'
import { isOrdinaryQuote, quoteChildIndent, setQuoteChildIndent } from '../../blocks/quote-indent'

export function quotePrefixBoundary(editor: Editor) {
  const selection = editor.selection
  if (editor.wysimark.readOnly || !selection || !Range.isCollapsed(selection)) return
  const point = selection.anchor
  if (point.offset !== 0) return
  const quote = Editor.above(editor, {
    match: node => Element.isElement(node) && node.type === 'block-quote',
  })
  if (!quote) return
  const list = Editor.above(editor, { at: point, match: isListBlock })
  if (list && Editor.isStart(editor, point, list[1])) return
  const block = Editor.above(editor, {
    match: node => Element.isElement(node) && Editor.isBlock(editor, node),
  })
  if (!block || !Path.equals(Path.parent(block[1]), quote[1])) return
  const firstChild = block[1][block[1].length - 1] === 0
  // Inside an ordinary quote, Backspace at the start of ANY line strips the
  // quote bar first (preserving indent) before a second Backspace can merge it.
  // Callouts and footnotes keep the first-child / empty-paragraph rule so body
  // edits never split the callout frame accidentally.
  if (!isOrdinaryQuote(quote[0]) && !firstChild && (block[0].type !== 'paragraph' || !Editor.isEmpty(editor, block[0]))) return

  // A link's first character and the empty text before it share a visual start.
  const prefix = { anchor: Editor.start(editor, block[1]), focus: point }
  if (Editor.string(editor, prefix) !== '') return
  for (const _entry of Editor.nodes(editor, {
    at: prefix, match: node => Element.isElement(node) && Editor.isVoid(editor, node),
  })) return

  return { quote, block }
}

/** Remove one quote level before Backspace can merge text across its boundary. */
export function deleteQuotePrefix(editor: Editor): boolean {
  const boundary = quotePrefixBoundary(editor)
  if (!boundary) return false
  const { quote, block } = boundary

  withHistoryBatch(editor, () => {
    const child = block[0] as Element
    const childPath = block[1]
    const quotePath = quote[1]
    if (quotePath.length === 1) {
      const absDepth = canIndentBlock(child)
        ? Math.min(32, Math.max(blockDepth(quote[0]) + quoteChildIndent(child), blockDepth(child)))
        : 0
      if (isListBlock(child)) {
        Transforms.setNodes(editor, { depth: absDepth, __blockDepth: absDepth }, { at: childPath })
      } else if (absDepth > 0) {
        Transforms.setNodes(editor, { __blockDepth: absDepth }, { at: childPath })
      } else if (child.__blockDepth !== undefined) {
        Transforms.unsetNodes(editor, '__blockDepth', { at: childPath })
      }
      if (child.__quoteIndent !== undefined) Transforms.unsetNodes(editor, '__quoteIndent', { at: childPath })
    } else {
      const outer = Node.parent(editor, quotePath)
      if (isOrdinaryQuote(outer)) {
        const nextRelative = Math.min(32, (quote[0].__quoteIndent ?? 0) + quoteChildIndent(child))
        setQuoteChildIndent(editor, child, childPath, nextRelative)
      } else {
        const depth = blockDepth(quote[0])
        if (depth > blockDepth(child)) Transforms.setNodes(editor, { __blockDepth: depth }, { at: childPath })
      }
    }
    Transforms.liftNodes(editor, { at: childPath })
  })
  return true
}
