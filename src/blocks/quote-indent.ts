import { Editor, Element, Node, Path, Point, Range, Transforms } from 'slate'
import { getCalloutInfo } from '../wysimark/block-quote-plugin/callout'
import { withHistoryBatch } from '../wysimark/utils/with-history-batch'
import { blockDepth, canIndentBlock, groupEnd, isEditorSpacer, isListBlock } from './model'

export function isOrdinaryQuote(node: Node): node is Element & { type: 'block-quote' } {
  return Element.isElement(node) && node.type === 'block-quote' && !node.footnoteIdentifier && !getCalloutInfo(node)
}

const sharedIndents = new WeakMap<Element, number>()

/** Relative indent of a direct child inside an ordinary block-quote. */
export function quoteChildIndent(node: Node): number {
  if (!Element.isElement(node)) return 0
  if (isOrdinaryQuote(node)) return Math.max(0, (node.__quoteIndent ?? 0) + sharedQuoteIndent(node))
  return Math.max(0, node.__quoteIndent ?? 0)
}

export function sharedQuoteIndent(node: Node): number {
  if (!isOrdinaryQuote(node)) return 0
  const cached = sharedIndents.get(node)
  if (cached !== undefined) return cached

  let depth = Infinity
  for (const child of node.children) {
    if (isEditorSpacer(child)) continue
    const indent = quoteChildIndent(child)
    depth = Math.min(depth, indent)
    if (!depth) break
  }
  if (!Number.isFinite(depth)) depth = 0
  sharedIndents.set(node, depth)
  return depth
}

export function isQuoteContent(editor: Editor, path: Path): boolean {
  return path.length >= 2 && isOrdinaryQuote(Node.parent(editor, path))
}

/** Update a direct child's relative indent inside an ordinary block-quote. */
export function setQuoteChildIndent(editor: Editor, node: Element, path: Path, next: number): void {
  const clamped = Math.max(0, Math.min(32, next))
  if (clamped === 0) {
    if (node.__quoteIndent !== undefined) Transforms.unsetNodes(editor, '__quoteIndent', { at: path })
  } else if (node.__quoteIndent !== clamped) {
    Transforms.setNodes(editor, { __quoteIndent: clamped }, { at: path })
  }
}

/** Canonicalize an ordinary quote so min(childRelativeIndent) === 0 and Q === min(absIndent). */
export function normalizeQuoteIndent(editor: Editor, [node, path]: [Element, Path]): boolean {
  if (!isOrdinaryQuote(node)) return false
  let min = Infinity
  for (const child of node.children) {
    if (isEditorSpacer(child)) continue
    min = Math.min(min, quoteChildIndent(child))
    if (min === 0) break
  }
  if (!Number.isFinite(min) || min <= 0) return false

  if (path.length === 1) {
    const current = blockDepth(node)
    const shift = Math.min(min, 32 - current)
    if (shift <= 0) return false
    Transforms.setNodes(editor, { __blockDepth: current + shift }, { at: path })
    node.children.forEach((child, index) => {
      if (!Element.isElement(child) || isEditorSpacer(child)) return
      const own = child.__quoteIndent ?? 0
      const nextOwn = Math.max(0, own - shift)
      setQuoteChildIndent(editor, child, [...path, index], nextOwn)
    })
    return true
  }

  const parent = Node.parent(editor, path)
  if (isOrdinaryQuote(parent)) {
    const current = node.__quoteIndent ?? 0
    const shift = Math.min(min, 32 - current)
    if (shift <= 0) return false
    Transforms.setNodes(editor, { __quoteIndent: current + shift }, { at: path })
    node.children.forEach((child, index) => {
      if (!Element.isElement(child) || isEditorSpacer(child)) return
      setQuoteChildIndent(editor, child, [...path, index], Math.max(0, (child.__quoteIndent ?? 0) - shift))
    })
    return true
  }
  return false
}

/** Subtree end inside an ordinary quote's children (matching root groupEnd). */
export function quoteGroupEnd(children: Node[], start: number): number {
  const base = quoteChildIndent(children[start])
  let end = start + 1
  while (end < children.length && (isEditorSpacer(children[end]) || quoteChildIndent(children[end]) > base)) end++
  return end
}

/** Find the innermost ordinary block-quote enclosing the entire selection. */
function enclosingOrdinaryQuote(editor: Editor, selection: Range): [Element & { type: 'block-quote' }, Path] | undefined {
  const [start, end] = Range.edges(selection)
  const common = Path.common(start.path, end.path)
  for (let len = common.length; len >= 1; len--) {
    const path = common.slice(0, len)
    const node = Node.get(editor, path)
    if (isOrdinaryQuote(node)) return [node, path]
  }
  return undefined
}

function rootDepthProps(node: Node, depth: number) {
  return isEditorSpacer(node) ? {} : isListBlock(node) ? { depth, __blockDepth: depth } : { __blockDepth: depth }
}

export function indentQuoteContents(editor: Editor, delta: 1 | -1): boolean {
  const selection = editor.selection
  if (editor.wysimark.readOnly || !selection) return false
  const found = enclosingOrdinaryQuote(editor, selection)
  if (!found) return false
  const [quote, quotePath] = found
  const [start, end] = Range.edges(selection)
  const childDepth = quotePath.length
  if (start.path.length <= childDepth || end.path.length <= childDepth) return false

  const firstIndex = start.path[childDepth]
  let lastIndex = end.path[childDepth]
  if (Range.isExpanded(selection) && lastIndex > firstIndex && Point.equals(end, Editor.start(editor, [...quotePath, lastIndex]))) {
    lastIndex--
  }

  const selectedIndices: number[] = []
  for (let i = firstIndex; i <= lastIndex; i++) {
    const child = quote.children[i]
    if (!Element.isElement(child) || isEditorSpacer(child)) continue
    selectedIndices.push(i)
  }
  if (!selectedIndices.length) return false

  // Merge overlapping internal subtrees, mirroring root-level indentBlockGroups.
  const groups: { start: number; end: number }[] = []
  for (const index of selectedIndices) {
    if (!groups.length || index >= groups[groups.length - 1].end) {
      groups.push({ start: index, end: quoteGroupEnd(quote.children, index) })
    }
  }

  if (groups.some(group => quote.children.slice(group.start, group.end).some(node => !isEditorSpacer(node) && !canIndentBlock(node)))) {
    return true
  }

  const baseDepth = quotePath.length === 1 ? blockDepth(quote) : (quote.__quoteIndent ?? 0)
  const currentAbs = quote.children.map(child => baseDepth + quoteChildIndent(child))
  const nextAbs = [...currentAbs]

  if (delta > 0) {
    if (groups.some(group => quote.children.slice(group.start, group.end).some((_, offset) => {
      const idx = group.start + offset
      return !isEditorSpacer(quote.children[idx]) && currentAbs[idx] >= 32
    }))) return true
    for (const group of groups) {
      for (let i = group.start; i < group.end; i++) {
        if (!isEditorSpacer(quote.children[i])) nextAbs[i] = currentAbs[i] + 1
      }
    }
  } else {
    const flushSelected = groups.some(group => quoteChildIndent(quote.children[group.start]) === 0)
    if (flushSelected && baseDepth > 0) {
      if (quote.children.some(node => !isEditorSpacer(node) && !canIndentBlock(node))) return true
      // Outdenting a line already flush with the quote bar moves the whole quote
      // block back one level synchronously, preserving internal relative indents.
      for (let i = 0; i < quote.children.length; i++) {
        if (!isEditorSpacer(quote.children[i])) nextAbs[i] = Math.max(0, currentAbs[i] - 1)
      }
    } else {
      for (const group of groups) {
        if (currentAbs[group.start] <= 0) continue
        for (let i = group.start; i < group.end; i++) {
          if (!isEditorSpacer(quote.children[i])) nextAbs[i] = Math.max(0, currentAbs[i] - 1)
        }
      }
    }
  }

  if (nextAbs.every((value, index) => value === currentAbs[index])) return true

  let nextBase = Infinity
  for (let i = 0; i < quote.children.length; i++) {
    if (!isEditorSpacer(quote.children[i])) nextBase = Math.min(nextBase, nextAbs[i])
  }
  if (!Number.isFinite(nextBase)) nextBase = 0
  const baseDelta = nextBase - baseDepth

  withHistoryBatch(editor, () => {
    // Capture external children before changing the root quote's __blockDepth.
    const externalEnd = quotePath.length === 1 && baseDelta !== 0 ? groupEnd(editor.children, quotePath[0]) : -1

    quote.children.forEach((child, index) => {
      if (!Element.isElement(child) || isEditorSpacer(child)) return
      const nextRelative = nextAbs[index] - nextBase
      if (quoteChildIndent(child) !== nextRelative) {
        setQuoteChildIndent(editor, child, [...quotePath, index], nextRelative)
      }
    })

    if (baseDelta !== 0) {
      if (quotePath.length === 1) {
        Transforms.setNodes(editor, { __blockDepth: nextBase }, { at: quotePath })
        for (let i = quotePath[0] + 1; i < externalEnd; i++) {
          const ext = editor.children[i]
          if (isEditorSpacer(ext) || !canIndentBlock(ext)) continue
          const extNext = Math.max(0, Math.min(32, blockDepth(ext) + baseDelta))
          Transforms.setNodes(editor, rootDepthProps(ext, extNext), { at: [i] })
        }
      } else {
        if (nextBase === 0) Transforms.unsetNodes(editor, '__quoteIndent', { at: quotePath })
        else Transforms.setNodes(editor, { __quoteIndent: nextBase }, { at: quotePath })
      }
    }
  })

  return true
}
