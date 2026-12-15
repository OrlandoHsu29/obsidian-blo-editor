import type { MouseEvent } from "react"
import type { CSSProperties } from "react"
import { selectionHasHeading } from '../../blocks/heading-policy'
import { Descendant, Editor, Element, Node, Text, Transforms } from "slate"
import { ReactEditor, useReadOnly, useSlateStatic } from "slate-react"
import { useEditorFocused } from "../entry/use-editor-focused"
import { isDomElement } from "../../dom-guards"

import {
  createHotkeyHandler,
  createPlugin,
  ConstrainedRenderElementProps,
  TypedPlugin,
  useIsElementSelectionInside,
} from "../sink"

import { getCalloutInfo } from "./callout"
import { deleteQuotePrefix } from "./delete-backward"
import { blockDepth, canIndentBlock, isListBlock, quoteContentIndent } from '../../blocks/model'
import { isOrdinaryQuote, normalizeQuoteIndent, quoteChildIndent, setQuoteChildIndent, sharedQuoteIndent } from '../../blocks/quote-indent'
import { withHistoryBatch } from '../utils/with-history-batch'
import {
  $BlockQuote, $Callout, $CalloutBody, $CalloutFoldIcon, $CalloutIcon,
  $CalloutTitle, $CalloutTitleText,
} from "./styles"

function BlockQuote({
  element,
  attributes,
  children,
}: ConstrainedRenderElementProps<BlockQuoteElement>) {
  const editor = useSlateStatic()
  const callout = getCalloutInfo(element)
  const readOnly = useReadOnly()
  // Both are hooks, so they must run on every render; `&&` would change the
  // hook order when focus or the selection changes (#310).
  const focused = useEditorFocused(editor)
  const selectionInside = useIsElementSelectionInside(element)
  const isEditing = !readOnly && focused && selectionInside

  function editBlock(event: MouseEvent) {
    if (readOnly) return
    const target = event.target
    if (isDomElement(target) && (target as HTMLElement).closest(".wysimark-callout-body")) return
    event.preventDefault()
    const path = ReactEditor.findPath(editor, element)
    Transforms.select(editor, Editor.start(editor, path))
    ReactEditor.focus(editor)
  }

  if (element.footnoteIdentifier) {
    return <div {...attributes} id={`footnote-${element.footnoteIdentifier}`}>
      <sup contentEditable={false}>{element.footnoteIdentifier}</sup>
      {children}
    </div>
  }

  if (callout && !isEditing) {
    return (
      <$Callout
        {...attributes}
        data-callout={callout.type}
        data-callout-source-type={callout.displayType}
        data-callout-fold={callout.fold}
        onMouseDown={editBlock}
      >
        <$CalloutTitle className="wysimark-callout-title" contentEditable={false} data-fold={callout.fold}>
          <$CalloutFoldIcon>
            {callout.fold === "closed" ? "›" : callout.fold === "open" ? "⌄" : null}
          </$CalloutFoldIcon>
          <$CalloutIcon>{callout.icon}</$CalloutIcon>
          <$CalloutTitleText>{callout.title}</$CalloutTitleText>
        </$CalloutTitle>
        <$CalloutBody className="wysimark-callout-body">{children}</$CalloutBody>
      </$Callout>
    )
  }

  const indent=quoteContentIndent(element)
  const path=ReactEditor.findPath(editor,element)
  const parent=Editor.above(editor,{at:path,match:n=>Element.isElement(n)&&n.type==='block-quote'})
  const inherited=parent?quoteContentIndent(parent[0]):path.length===1?blockDepth(element):0
  const shared = sharedQuoteIndent(element)
  const inheritedShared = parent && parent[1].length === path.length - 1 ? sharedQuoteIndent(parent[0]) : 0
  const nestedOwn = parent && parent[1].length === path.length - 1 ? ((element as Element).__quoteIndent ?? 0) : 0
  const offset = Math.max(0, indent - inherited) + Math.max(0, shared - inheritedShared) + nestedOwn
  return <$BlockQuote {...attributes} style={{marginLeft:`calc(${offset*2}em + 2px)`,
    '--blo-shared-quote-indent':`${shared*2}em`,
    '--blo-quote-content-indent':`${indent*2}em`} as CSSProperties}>{children}</$BlockQuote>
}

export type BlockQuoteEditor = {
  supportsBlockQuote: true
  blockQuotePlugin: {
    indent: () => void
    outdent: () => void
    isActive: () => boolean
    increaseDepth: () => void
    decreaseDepth: () => void
    canIncreaseDepth: () => boolean
    canDecreaseDepth: () => boolean
  }
}

export type BlockQuoteElement = {
  type: "block-quote"
  footnoteIdentifier?: string
  children: Descendant[]
}

export type BlockQuotePluginCustomTypes = {
  Name: "block-quote"
  Editor: BlockQuoteEditor
  Element: BlockQuoteElement
}

function matchBlockQuoteSafe(node: Node) {
  return (
    Element.isElement(node) &&
    /**
     * TODO:
     *
     * This is probably:
     * Element.isElement(node) && !Element.isInline(node) &&
     * !Element.isDependant(node)
     */
    (node.type === "paragraph" ||
      node.type === "code-block" ||
      node.type === "table" ||
      node.type === "horizontal-rule" ||
      node.type === "task-list-item" ||
      node.type === "unordered-list-item" ||
      node.type === "ordered-list-item" ||
      node.type === "heading")
  )
}

const MAX_DEPTH = 2

export const BlockQuotePlugin = createPlugin<BlockQuotePluginCustomTypes>(
  (editor) => {
    editor.supportsBlockQuote = true
    editor.blockQuotePlugin = {
      indent: () => {
        if (selectionHasHeading(editor) || !editor.selection) return
        const entries = [...Editor.nodes(editor, { match: matchBlockQuoteSafe, mode: 'highest' })]
        if (!entries.length) return
        withHistoryBatch(editor, () => {
          const allRoot = entries.every(([, p]) => p.length === 1)
          const minDepth = allRoot ? Math.min(...entries.map(([n]) => blockDepth(n))) : 0
          if (allRoot && minDepth > 0) {
            for (const [node, path] of entries) {
              if (!Element.isElement(node)) continue
              const rel = Math.max(0, blockDepth(node) - minDepth)
              setQuoteChildIndent(editor, node, path, rel)
            }
          } else if (allRoot) {
            for (const [node, path] of entries) {
              if (!Element.isElement(node)) continue
              const d = blockDepth(node)
              if (d > 0 && !isListBlock(node)) setQuoteChildIndent(editor, node, path, d)
            }
          }
          Transforms.wrapNodes(
            editor,
            { type: "block-quote", ...(minDepth > 0 ? { __blockDepth: minDepth } : {}), children: [] },
            { match: matchBlockQuoteSafe, mode: 'highest' }
          )
        })
      },
      outdent: () => {
        if (!editor.selection) return
        const isDirectQuoteChild = (node: Node, path: number[]) =>
          matchBlockQuoteSafe(node) && path.length > 1 &&
          Element.isElement(Node.parent(editor, path)) && Node.parent(editor, path).type === 'block-quote'
        withHistoryBatch(editor, () => {
          const entries = [...Editor.nodes(editor, {
            match: isDirectQuoteChild,
            mode: 'highest',
          })]
          for (const [node, path] of entries) {
            if (!Element.isElement(node)) continue
            const parentPath = path.slice(0, -1)
            const parent = Node.get(editor, parentPath)
            if (!isOrdinaryQuote(parent)) continue
            if (parentPath.length === 1) {
              const abs = canIndentBlock(node) ? Math.min(32, blockDepth(parent) + quoteChildIndent(node)) : 0
              if (isListBlock(node)) Transforms.setNodes(editor, { depth: abs, __blockDepth: abs }, { at: path })
              else if (abs > 0) Transforms.setNodes(editor, { __blockDepth: abs }, { at: path })
              if (node.__quoteIndent !== undefined) Transforms.unsetNodes(editor, '__quoteIndent', { at: path })
            } else if (isOrdinaryQuote(Node.parent(editor, parentPath))) {
              const rel = Math.min(32, (parent.__quoteIndent ?? 0) + quoteChildIndent(node))
              setQuoteChildIndent(editor, node, path, rel)
            }
          }
          Transforms.liftNodes(editor, {
            match: isDirectQuoteChild,
            mode: 'highest',
          })
        })
      },
      isActive: () => {
        const [match] = Editor.nodes(editor, {
          match: (n: Node) => Element.isElement(n) && n.type === "block-quote",
        })
        return !!match
      },
      increaseDepth: () => {
        // Find the current block-quote
        const [match] = Editor.nodes(editor, {
          match: (n: Node) => Element.isElement(n) && n.type === "block-quote",
        })

        if (!match) return

        // Check if we're already at max depth
        if (!editor.blockQuotePlugin.canIncreaseDepth()) return

        const [, path] = match

        // Select all content inside the block-quote
        Transforms.select(editor, path)

        // Create a new block-quote wrapping the selected content
        Transforms.wrapNodes(
          editor,
          { type: "block-quote", children: [] },
          { at: path, split: false }
        )
      },
      decreaseDepth: () => {
        // Find the current block-quote
        const [match] = Editor.nodes(editor, {
          match: (n: Node) => Element.isElement(n) && n.type === "block-quote",
        })

        if (!match) return

        // Check if we can decrease depth
        if (!editor.blockQuotePlugin.canDecreaseDepth()) return

        const [node, path] = match

        // Get the children of the block-quote
        const children = (node as Element).children

        // Check if the first child is a block-quote
        if (
          children.length === 1 &&
          Element.isElement(children[0]) &&
          children[0].type === "block-quote"
        ) {
          // Unwrap the nested block-quote
          Transforms.unwrapNodes(editor, {
            at: [...path, 0], // Path to the nested block-quote
            match: (n) => Element.isElement(n) && n.type === "block-quote",
          })
        }
      },
      canIncreaseDepth: () => {
        // Find the current block-quote
        const [match] = Editor.nodes(editor, {
          match: (n: Node) => Element.isElement(n) && n.type === "block-quote",
        })

        if (!match) return false

        const [node] = match

        // Calculate the current depth
        let depth = 0
        let current = node

        while (
          (current as Element).children.length === 1 &&
          Element.isElement((current as Element).children[0]) &&
          ((current as Element).children[0] as Element).type === "block-quote"
        ) {
          depth++
          current = (current as Element).children[0]
        }

        return depth < MAX_DEPTH
      },
      canDecreaseDepth: () => {
        // Find the current block-quote
        const [match] = Editor.nodes(editor, {
          match: (n: Node) => Element.isElement(n) && n.type === "block-quote",
        })

        if (!match) return false

        const [node] = match

        // Check if the first child is a block-quote
        return (
          (node as Element).children.length === 1 &&
          Element.isElement((node as Element).children[0]) &&
          (node as Element).children[0] &&
          ((node as Element).children[0] as Element).type === "block-quote"
        )
      },
    }
    return {
      name: "block-quote",
      editor: {
        normalizeNode: ([node, path]) => {
          if (!Element.isElement(node) || node.type !== "block-quote") return false
          if (!node.children.length) {
            Transforms.insertNodes(editor, { type: "paragraph", children: [{ text: "" }] }, { at: [...path, 0] })
            return true
          }
          // Slate's fallback for an empty element can leave a bare text leaf.
          const leaf = node.children.findIndex(Text.isText)
          if (leaf >= 0) {
            Transforms.wrapNodes(editor, { type: "paragraph", children: [] }, { at: [...path, leaf] })
            return true
          }
          return normalizeQuoteIndent(editor, [node, path])
        },
        deleteBackward: () => deleteQuotePrefix(editor),
      },
      editableProps: {
        renderElement: ({ element, attributes, children }) => {
          if (element.type === "block-quote") {
            return (
              <BlockQuote element={element} attributes={attributes}>
                {children}
              </BlockQuote>
            )
          }
        },
        onKeyDown: createHotkeyHandler({
          "super+.": editor.blockQuotePlugin.indent,
          "super+,": editor.blockQuotePlugin.outdent,
        }),
      },
    }
  }
) as TypedPlugin<BlockQuotePluginCustomTypes>
