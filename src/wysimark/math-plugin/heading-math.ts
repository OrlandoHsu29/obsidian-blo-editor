import { Editor, Element, Node, Path } from 'slate'
import type { Descendant } from 'slate'
import { HistoryEditor } from 'slate-history'
import { restoreInlineMathText } from './inline-text'

const isHeading = (node: Node): node is Extract<Element, { type: 'heading' }> =>
  Element.isElement(node) && node.type === 'heading'
/** H5 is the "subtitle" style; it is allowed to contain inline math. */
const isMainHeading = (node: Node): node is Extract<Element, { type: 'heading' }> =>
  isHeading(node) && node.level !== 5

function inMainHeading(editor: Editor, path: Path): boolean {
  return path.length > 1 && !!Editor.above(editor, { at: path, match: isMainHeading })
}

function headingMathAsText(node: Descendant, insideMainHeading = false): Descendant {
  if (!Element.isElement(node)) return node
  if (insideMainHeading && node.type === 'math-inline') return { text: node.latex }
  const main = insideMainHeading || isMainHeading(node)
  const children = node.children.map(child => headingMathAsText(child, main))
  return children.some((child, index) => child !== node.children[index]) ? { ...node, children } as Descendant : node
}

/** Limit new main-heading content without altering formulas loaded from existing notes. */
export function withHeadingMathPolicy(editor: Editor): void {
  const { apply } = editor
  editor.apply = operation => {
    if (HistoryEditor.isSaving(editor) === false) return apply(operation)
    if (operation.type === 'insert_node' && Element.isElement(operation.node)) {
      const parent = Node.parent(editor, operation.path)
      const main = isMainHeading(parent) || inMainHeading(editor, Path.parent(operation.path))
      const node = headingMathAsText(operation.node, main)
      return apply(node === operation.node ? operation : { ...operation, node })
    }
    if (operation.type === 'set_node') {
      const properties = operation.newProperties as { type?: string; level?: number }
      if ('type' in properties || 'level' in properties) {
        const previous = Node.get(editor, operation.path)
        const level = typeof properties.level === 'number'
          ? properties.level
          : isHeading(previous) ? previous.level : undefined
        const heading = properties.type === 'heading' || (!('type' in properties) && isHeading(previous))
        if (heading && level !== undefined && level !== 5 && !isMainHeading(previous)) {
          return Editor.withoutNormalizing(editor, () => {
            apply(operation)
            restoreInlineMathText(editor, operation.path)
          })
        }
      }
    }
    if (operation.type === 'move_node') {
      const node = Node.get(editor, operation.path)
      const destination = Path.transform(operation.path, operation)
      if (destination && Element.isElement(node) && editor.isInline(node)) {
        return Editor.withoutNormalizing(editor, () => {
          apply(operation)
          if (inMainHeading(editor, destination)) restoreInlineMathText(editor, destination)
        })
      }
    }
    apply(operation)
  }
}
