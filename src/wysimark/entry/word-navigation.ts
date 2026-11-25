import { Platform } from 'obsidian'
import { Editor, Element, Path, Point, Range, Transforms } from 'slate'
import { ReactEditor } from 'slate-react'
import { withHistoryBatch } from '../utils/with-history-batch'

/** Let Chromium resolve linguistic word boundaries, including unspaced CJK. */
export function handleWordNavigation(editor: Editor, event: KeyboardEvent): boolean {
  const deleting = event.key === 'Backspace' && !event.shiftKey
  if (editor.wysimark.readOnly || !editor.selection || event.isComposing ||
    event.defaultPrevented || (!deleting && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return false
  const wordModifier = Platform.isMacOS ? event.altKey && !event.ctrlKey && !event.metaKey
    : event.ctrlKey && !event.altKey && !event.metaKey
  if (!wordModifier) return false
  const { anchor: caret } = editor.selection
  // Let the usual deletion policy handle selections and selected void widgets.
  if (deleting && (Range.isExpanded(editor.selection) || Editor.void(editor, { at: caret }))) return false
  const host = ReactEditor.toDOMNode(editor, editor), selection = host.ownerDocument.getSelection()
  if (!selection?.modify || !selection.anchorNode || !selection.focusNode ||
    !host.contains(selection.anchorNode) || !host.contains(selection.focusNode)) return false
  // Slate may already be ahead of the debounced native selection on key repeat.
  const [anchor, a] = ReactEditor.toDOMPoint(editor, editor.selection.anchor)
  const [focus, f] = ReactEditor.toDOMPoint(editor, editor.selection.focus)
  const restore = () => selection.setBaseAndExtent(anchor, a, focus, f)
  restore()
  selection.modify(deleting || event.shiftKey ? 'extend' : 'move',
    deleting ? 'backward' : event.key === 'ArrowLeft' ? 'left' : 'right', 'word')
  if (!selection.anchorNode || !selection.focusNode || !host.contains(selection.anchorNode) || !host.contains(selection.focusNode)) {
    restore(); return false
  }
  const range = ReactEditor.toSlateRange(editor, selection, { exactMatch: false, suppressThrow: true })
  if (!range) { restore(); return false }
  if (deleting) {
    restore()
    const block = Editor.above(editor, { at: caret, match: node => Element.isElement(node) && Editor.isBlock(editor, node) })
    if (!block) return false
    const start = Editor.start(editor, block[1])
    const previous = Path.isAncestor(block[1], range.focus.path) ? range.focus : start
    if (Point.equals(caret, start)) {
      editor.deleteBackward('character')
    } else if (Point.isBefore(previous, caret)) {
      withHistoryBatch(editor, () => Transforms.delete(editor, { at: { anchor: previous, focus: caret }, hanging: true }))
    }
  } else {
    Transforms.select(editor, range)
  }
  event.preventDefault(); event.stopPropagation()
  return true
}
