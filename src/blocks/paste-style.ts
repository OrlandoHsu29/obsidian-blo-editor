import { Editor, Element, Location, Path, Range, Text } from 'slate'
import type { Descendant } from 'slate'
import { blockDepth, canIndentBlock, isEditorSpacer, isListBlock } from './model'
import { isOrdinaryQuote } from './quote-indent'

function unwrapOrdinaryQuotes(nodes: Descendant[]): Descendant[] {
  const result: Descendant[] = []
  for (const node of nodes) {
    if (isOrdinaryQuote(node)) {
      const base = node.__quoteIndent ?? 0
      for (const child of unwrapOrdinaryQuotes(node.children as Descendant[])) {
        if (base && Element.isElement(child) && !isEditorSpacer(child)) {
          result.push({ ...child, __quoteIndent: Math.min(32, base + (child.__quoteIndent ?? 0)) } as Descendant)
        } else {
          result.push(child)
        }
      }
    } else {
      result.push(node)
    }
  }
  return result
}

function styledTextBlock(node: Descendant): node is Element {
  return Element.isElement(node) && (node.type === 'heading' || isListBlock(node) || node.type === 'paragraph' && !!node.__subtitle)
}

function inlineContent(editor: Editor, node: Element): Descendant[] | undefined {
  const children = node.children as Descendant[]
  if (children.every(child => Text.isText(child) || editor.isInline(child as Element))) return children
  const first = children[0]
  if (children.length === 1 && Element.isElement(first) && (first.type === 'heading' || first.type === 'paragraph')) return inlineContent(editor, first)
}

export function emptyPasteTarget(editor: Editor) {
  if (!editor.selection || !Range.isCollapsed(editor.selection)) return
  return Editor.above<Element>(editor, {
    mode: 'highest',
    match: node => Element.isElement(node) && (node.type === 'paragraph' || isListBlock(node)) &&
      !!inlineContent(editor, node)?.every(child => Text.isText(child) && child.text === ''),
  })
}

/** Ordinary prose supplies content, rather than replacing the destination style. */
export function pasteTextContent(editor: Editor, input: Descendant[], at?: Location): Descendant[] {
  const location = at ?? editor.selection
  if (!location) return input
  // Pasting quoted content inside an existing ordinary quote keeps one quote
  // level instead of creating nested block-quotes.
  const inQuote = !!Editor.above(editor, { at: location, match: isOrdinaryQuote })
  const fragment = inQuote ? unwrapOrdinaryQuotes(input) : input
  const first = fragment[0], selection = editor.selection
  if (!selection || at) return fragment
  const target = emptyPasteTarget(editor)?.[0]
  if (target && !target.__subtitle && !isEditorSpacer(target) && canIndentBlock(target)) {
    const list = isListBlock(target)
    if (list && fragment.length === 1 && Element.isElement(first) && first.type === 'paragraph' && !first.__subtitle) {
      return first.children
    }
    const depth = blockDepth(target), quoteDepth = target.__quoteIndent ?? 0
    if (depth || quoteDepth) return fragment.map(node => {
      if (!Element.isElement(node) || isEditorSpacer(node) || !canIndentBlock(node)) return node
      const nextDepth = Math.min(32, depth + blockDepth(node))
      const block = list && node.type === 'paragraph'
        ? { ...node, type: target.type, depth: nextDepth, ...(target.type === 'task-list-item' ? { checked: false } : {}) } as Element
        : node
      return {
        ...block,
        ...(depth ? { __blockDepth: nextDepth, ...(isListBlock(block) ? { depth: nextDepth } : {}) } : {}),
        ...(quoteDepth ? { __quoteIndent: Math.min(32, quoteDepth + (node.__quoteIndent ?? 0)) } : {}),
      }
    })
  }
  if (fragment.length !== 1 || !Element.isElement(first)) return fragment
  if (first.type !== 'paragraph' || first.__subtitle) return fragment
  const styledTarget = Editor.above(editor, { at: Range.start(selection), match: n => Element.isElement(n) && styledTextBlock(n), mode: 'lowest' })
  if (!styledTarget || !Path.isAncestor(styledTarget[1], Range.end(selection).path) ||
    !(styledTarget[0].children as Descendant[]).every(child => Text.isText(child) || editor.isInline(child as Element))) return fragment
  return first.children
}

/** Partial selections contain text and marks; only complete blocks carry styles. */
export function copiedTextContent(editor: Editor, fragment: Descendant[]): Descendant[] {
  if (!editor.selection) return fragment
  const selection = editor.selection, start = Range.start(selection).path[0]
  return fragment.map((node, offset) => {
    if (!styledTextBlock(node)) return node
    const children = inlineContent(editor, node)
    if (!children) return node
    const original = editor.children[start + offset]
    if (!original) return node
    const range = Editor.range(editor, [start + offset])
    if (Range.includes(selection, range.anchor) && Range.includes(selection, range.focus)) return node
    return { type: 'paragraph', children }
  })
}
