import { Editor, Element, Node, NodeEntry, Path, Point, Range, Transforms } from 'slate'
import { withHistoryBatch as batch } from '../wysimark/utils/with-history-batch'
import { isStructuredBlock } from './structured-block'

type Block = Element & { __blockDepth?: number; __numbering?: 'continue' | 'restart' | 'explicit'; __firstAtDepth?: boolean; depth?: number; start?: number }
export const MAX_BODY_LIST_NUMBER = 99
export const blockDepth = (node: Node): number => Element.isElement(node) ? Math.max(0, (node as Block).__blockDepth ?? (node as Block).depth ?? 0) : 0
const quoteDepths=new WeakMap<Element,number>()
/** Quotes retain content indentation in saved Markdown. Project their shared
 * leading depth for the border and list guides without rewriting those nodes. */
export function quoteContentIndent(node: Node): number {
  if(!Element.isElement(node)||node.type!=='block-quote')return blockDepth(node)
  const cached=quoteDepths.get(node)
  if(cached!==undefined)return cached
  let depth=Infinity
  for(const child of node.children){depth=Math.min(depth,quoteContentIndent(child));if(!depth)break}
  depth=Number.isFinite(depth)?depth:0
  quoteDepths.set(node,depth)
  return depth
}
export const isListBlock = (node: Node) => Element.isElement(node) && ['ordered-list-item','unordered-list-item','task-list-item'].includes(node.type)
export const isFoldableList = (node: Node) => Element.isElement(node)&&['ordered-list-item','unordered-list-item'].includes(node.type)
export const isEditorSpacer = (node: Node) => Element.isElement(node)&&node.type==='paragraph'&&node.__collapsible&&Node.string(node)===''
export function groupEnd(nodes: Node[], start: number) {
  let end=start+1;while(end<nodes.length&&(isEditorSpacer(nodes[end])||blockDepth(nodes[end])>blockDepth(nodes[start])))end++;return end
}
export type BlockHeading={node:Element;number?:number;numberLabel?:string;listIndex?:number}
type HeadingProjection={headings:{node:Extract<Element,{type:'heading'}>;path:Path;listOffset?:number;numberedOwner?:Node}[];listCount:number}
const headingNodes=new WeakMap<Node,HeadingProjection>()
const emptyHeadings:HeadingProjection={headings:[],listCount:0}
const bodyList:HeadingProjection={headings:[],listCount:1}
function blockHeadings(node:Node):HeadingProjection {
  if(!Element.isElement(node))return emptyHeadings
  const hasBlockChildren = 'blockChildren' in node && node.blockChildren
  if(isListBlock(node)&&!hasBlockChildren)return bodyList
  if(node.type!=='heading'&&node.type!=='block-quote'&&!hasBlockChildren)return emptyHeadings
  let projection=headingNodes.get(node)
  if(!projection){
    if(node.type==='heading') {
      projection={headings:[{node,path:[]}],listCount:0}
      headingNodes.set(node,projection)
      return projection
    }
    projection={headings:[],listCount:0}
    const lists=new Map<Node,number>()
    for(const [element,path] of Node.elements(node)) {
      if(isListBlock(element))lists.set(element,projection.listCount++)
      if(element.type!=='heading')continue
      let listOffset:number|undefined,numberedOwner:Node|undefined
      for(let length=path.length-1;length>=0;length--){
        const parent=Node.get(node,path.slice(0,length))
        if(!isListBlock(parent))continue
        listOffset=lists.get(parent)
        if(Element.isElement(parent)&&parent.type==='ordered-list-item'&&parent.children[0]===element)numberedOwner=parent
        break
      }
      projection.headings.push({node:element,path,listOffset,numberedOwner})
    }
    headingNodes.set(node,projection)
  }
  return projection
}

export function headingPathsForLevel(editor: Editor, level: 1 | 2 | 3 | 4): Path[] {
  const paths: Path[] = []
  editor.children.forEach((node, index) => {
    for (const heading of blockHeadings(node).headings) {
      if (heading.node.level === level && !heading.node.__subtitle) {
        paths.push([index, ...heading.path])
      }
    }
  })
  return paths
}
const caches = new WeakMap<Editor,{children: Editor['children']; indices: Map<Node,number>; numbers: Map<Node,number>;numberLabels:Map<Node,string>;headings:BlockHeading[];listCount:number;listGuides:Map<Node,number>;completedTasks:Set<Node>;foldable:Set<Node>;foldedBy:Map<Node,Node>;previousVisible:Map<Node,number>}>()
function sameRootStructure(previous: Node, next: Node): boolean {
  if (!Element.isElement(previous) || !Element.isElement(next)) return false
  if (previous.type !== next.type) return false
  // Headings, blockquotes, and container list items can alter headings, quote indents, or nested lists.
  if (previous.type === 'heading' || previous.type === 'block-quote') return false
  if (isListBlock(previous) && isListBlock(next)) {
    if (('blockChildren' in previous && previous.blockChildren) || ('blockChildren' in next && next.blockChildren)) return false
    if (previous.type === 'ordered-list-item' && next.type === 'ordered-list-item' && previous.start !== next.start) return false
    if (previous.type === 'task-list-item' && next.type === 'task-list-item' && previous.checked !== next.checked) return false
  }
  return blockDepth(previous) === blockDepth(next) &&
    isEditorSpacer(previous) === isEditorSpacer(next) &&
    previous.__collapsed === next.__collapsed &&
    previous.__subtitle === next.__subtitle &&
    previous.__numbering === next.__numbering
}
function swapMapKey<V>(map: Map<Node, V>, oldKey: Node, newKey: Node) {
  if (!map.has(oldKey)) return
  const value = map.get(oldKey)!
  map.delete(oldKey)
  map.set(newKey, value)
}
function replaceMapKeyInOrder<V>(map: Map<Node, V>, oldKey: Node, newKey: Node): Map<Node, V> {
  if (!map.has(oldKey)) return map
  const next = new Map<Node, V>()
  for (const [key, value] of map) next.set(key === oldKey ? newKey : key, value)
  return next
}
function swapSetKey(set: Set<Node>, oldKey: Node, newKey: Node) {
  if (!set.has(oldKey)) return
  set.delete(oldKey)
  set.add(newKey)
}
export function rootCache(editor: Editor) {
  let cache=caches.get(editor)
  if (!cache || cache.children!==editor.children) {
    // Fast path for ordinary single-block text edits: avoid rescanning all root
    // blocks, numbering, and outline projections when structure is unchanged.
    if (cache && cache.children.length === editor.children.length) {
      let changed = -1
      for (let i = 0; i < editor.children.length; i++) {
        if (cache.children[i] !== editor.children[i]) {
          if (changed !== -1) { changed = -2; break }
          changed = i
        }
      }
      if (changed >= 0) {
        const oldNode = cache.children[changed], newNode = editor.children[changed]
        if (sameRootStructure(oldNode, newNode) && !(Element.isElement(oldNode) && oldNode.__collapsed && cache.foldable.has(oldNode))) {
          swapMapKey(cache.indices, oldNode, newNode)
          cache.numbers = replaceMapKeyInOrder(cache.numbers, oldNode, newNode)
          cache.numberLabels = replaceMapKeyInOrder(cache.numberLabels, oldNode, newNode)
          swapMapKey(cache.listGuides, oldNode, newNode)
          swapMapKey(cache.foldedBy, oldNode, newNode)
          swapMapKey(cache.previousVisible, oldNode, newNode)
          swapSetKey(cache.completedTasks, oldNode, newNode)
          swapSetKey(cache.foldable, oldNode, newNode)
          cache.children = editor.children
          return cache
        }
      }
    }
    const {numbers,numberLabels}=resolveOrderedNumbers(editor.children),indices=new Map<Node,number>(),headings:BlockHeading[]=[]
    const listGuides=new Map<Node,number>()
    const completedTasks=new Set<Node>()
    const foldable=new Set<Node>(),foldedBy=new Map<Node,Node>(),previousVisible=new Map<Node,number>()
    let previous:Node|undefined,visible=-1,collapsed:Node|undefined,collapsedDepth=0
    let listCount=0,guideMask=0
    let completedDepth:number|undefined
    editor.children.forEach((node,index)=>{
      indices.set(node,index)
      if(isEditorSpacer(node)) {
        if(collapsed)foldedBy.set(node,collapsed)
      } else {
        const depth=blockDepth(node)
        if(completedDepth!==undefined&&depth<=completedDepth)completedDepth=undefined
        if(completedDepth===undefined&&Element.isElement(node)&&node.type==='task-list-item'&&node.checked)completedDepth=depth
        if(completedDepth!==undefined)completedTasks.add(node)
        if(previous&&depth>blockDepth(previous)&&isFoldableList(previous))foldable.add(previous)
        if(collapsed&&depth<=collapsedDepth)collapsed=undefined
        if(collapsed)foldedBy.set(node,collapsed)
        else {
          previousVisible.set(node,visible);visible=index
          if(Element.isElement(node)&&isFoldableList(node)&&node.__collapsed){collapsed=node;collapsedDepth=depth}
        }
        previous=node
      }
      const projection=blockHeadings(node)
      if(!isEditorSpacer(node)) {
        const depth=Math.max(blockDepth(node),quoteContentIndent(node))
        guideMask%=2**depth
        const subtitleList=Element.isElement(node)&&isListBlock(node)&&(!!node.__subtitle||(projection.headings.length===1&&projection.headings[0].node.level===5))
        if(Element.isElement(node)&&(!node.__subtitle&&!projection.headings.length||subtitleList)) {
          if(depth>0&&guideMask)listGuides.set(node,guideMask)
          // Body lists and list-styled subtitles start a guide; prose and widgets continue it.
          if(isListBlock(node))guideMask+=2**depth
        }
      }
      for(const heading of projection.headings)headings.push({node:heading.node,number:heading.numberedOwner?numbers.get(heading.numberedOwner):undefined,
        numberLabel:heading.numberedOwner?numberLabels.get(heading.numberedOwner):undefined,
        listIndex:heading.listOffset===undefined?undefined:listCount+heading.listOffset})
      listCount+=projection.listCount
    })
    // Body edits retain the outline projection when heading nodes/numbers are unchanged.
    const unchanged=cache?.headings.length===headings.length&&headings.every((heading,index)=>heading.node===cache!.headings[index].node&&heading.numberLabel===cache!.headings[index].numberLabel&&heading.listIndex===cache!.headings[index].listIndex)
    cache={children:editor.children,indices,numbers,numberLabels,headings:unchanged?cache!.headings:headings,listCount,listGuides,completedTasks,foldable,foldedBy,previousVisible};caches.set(editor,cache)
  }
  return cache
}
/** Paragraph style is the primary hierarchy; indentation scopes each style. */
export function listHeadingLevel(node: Node): number | undefined {
  if(!Element.isElement(node))return undefined
  if(node.__subtitle)return 5
  if(node.type==='heading')return node.level
  if(node.type==='ordered-list-item'&&node.blockChildren) {
    const first=node.children[0]
    if(Element.isElement(first)&&first.type==='heading')return first.level
  }
}
/** Titles, subheadings and their numbered owners always stay at root depth. */
export const canIndentBlock = (node: Node) => listHeadingLevel(node) === undefined
export function normalizeHeadingIndent(editor: Editor, [node,path]: NodeEntry): boolean {
  if (!Element.isElement(node) || canIndentBlock(node)) return false
  const block = node as Block
  if (!(block.__blockDepth || block.depth)) return false
  Transforms.setNodes(editor, { __blockDepth: 0, ...(block.depth !== undefined ? {depth:0} : {}) }, {at:path})
  return true
}
export function orderedNumbers(nodes: Node[]) {
  return resolveOrderedNumbers(nodes).numbers
}
/** Manual restart clears source starts; legacy automatic conversions retained them. */
const restartsNumbering = (node: Block) => node.__numbering === 'restart' && node.start === undefined
function alphabeticNumber(number: number): string {
  if(!Number.isSafeInteger(number)||number<1)return String(number)
  let label=''
  for(let value=number;value>0;value=Math.floor((value-1)/26))label=String.fromCharCode(97+(value-1)%26)+label
  return label
}
/** The nearest heading scopes numbering; an unnumbered heading blocks inherited paths. */
export function resolveOrderedNumbers(nodes: Node[], redundantStarts?: Set<Node>) {
  const counters=new Map<number,Map<number,number>>(), numbers=new Map<Node,number>(),numberLabels=new Map<Node,string>()
  const ancestors:{level:number;depth:number;path?:string}[]=[]
  for(const node of nodes) {
    if(isEditorSpacer(node))continue
    const headingLevel=listHeadingLevel(node)
    const style=headingLevel??7
    for(const level of counters.keys())if(level>style)counters.delete(level)
    const depth=blockDepth(node)
    if(headingLevel!==undefined)while(ancestors.length){
      const parent=ancestors[ancestors.length-1]
      if(parent.level<headingLevel||(parent.level===headingLevel&&parent.depth<depth))break
      ancestors.pop()
    }
    let counts=counters.get(style)
    if(!counts){counts=new Map();counters.set(style,counts)}
    // A same-style parent ends child series, even when the parent has no number.
    if(isListBlock(node)||headingLevel!==undefined)for(const level of counts.keys())if(level>depth)counts.delete(level)
    if(Element.isElement(node)&&node.type==='ordered-list-item') {
      const block=node as Block
      const continued=(counts.get(depth)||0)+1
      const explicitStart=block.__numbering==='explicit'?block.start:undefined
      const number=explicitStart??(restartsNumbering(block)?1:continued)
      if(explicitStart===continued)redundantStarts?.add(node)
      counts.set(depth,number);numbers.set(node,number)
      // Subheadings use an independent lowercase alphabetic sequence.
      if(headingLevel===5)numberLabels.set(node,`${alphabeticNumber(number)}.`)
      else if(headingLevel===undefined)numberLabels.set(node,`${number}.`)
      else {
        const parent=ancestors[ancestors.length-1]?.path
        const path=parent?`${parent}.${number}`:String(number)
        numberLabels.set(node,parent?path:`${number}.`)
        ancestors.push({level:headingLevel,depth,path})
      }
    } else if(headingLevel!==undefined&&headingLevel!==5)ancestors.push({level:headingLevel,depth})
  }
  return {numbers,numberLabels}
}
function depthProps(node: Node, depth: number) {return isEditorSpacer(node)?{}:isListBlock(node)?{depth,__blockDepth:depth}:{__blockDepth:depth}}
/** Tab moves quote blocks and their descendants; it never wraps another quote. */
export function indentSelectedQuoteBlocks(editor:Editor,delta:1|-1):boolean {
  return indentSelection(editor,delta,true)
}
/** Every root block has the same indentation and subtree movement behavior. */
export function indentSelectedBlocks(editor:Editor,delta:1|-1):boolean {
  return indentSelection(editor,delta,false)
}
function indentSelection(editor:Editor,delta:1|-1,quotesOnly:boolean):boolean {
  const indices=selectedRootBlocks(editor)
  if(!indices.length||indices.some(({node})=>!Element.isElement(node)||(quotesOnly&&node.type!=='block-quote')))return false
  return indentBlockGroups(editor,indices.map(({index})=>index),delta)
}
/** Selection end at the next block's start does not include that block. */
export function selectedRootBlocks(editor:Editor) {
  if(editor.wysimark.readOnly||!editor.selection)return []
  const [start,end]=Range.edges(editor.selection)
  const endsBeforeBlock=Range.isExpanded(editor.selection)&&end.path[0]>start.path[0]&&Point.equals(end,Editor.start(editor,[end.path[0]]))
  return editor.children.slice(start.path[0],end.path[0]+(endsBeforeBlock?0:1)).map((node,offset)=>({node,index:start.path[0]+offset})).filter(({node})=>!isEditorSpacer(node))
}
function indentBlockGroups(editor:Editor,indices:number[],delta:1|-1):boolean {
  if(editor.wysimark.readOnly||!indices.length)return false
  const groups:{start:number;end:number}[]=[]
  for(const index of indices)if(!groups.length||index>=groups[groups.length-1].end)groups.push({start:index,end:groupEnd(editor.children,index)})
  if(groups.some(group=>editor.children.slice(group.start,group.end).some(node=>!canIndentBlock(node))))return true
  if(delta>0&&groups.some(group=>editor.children.slice(group.start,group.end).some(node=>blockDepth(node)>=32)))return true
  batch(editor,()=>{for(const group of groups){if(delta<0&&blockDepth(editor.children[group.start])===0)continue;for(let i=group.start;i<group.end;i++)Transforms.setNodes(editor,depthProps(editor.children[i],blockDepth(editor.children[i])+delta),{at:[i]})}})
  return true
}
export function changeBlockIndent(editor: Editor, index: number, delta: 1|-1, includeChildren = true) {
  if(editor.wysimark.readOnly||!editor.children[index]||isEditorSpacer(editor.children[index]))return false
  if(!canIndentBlock(editor.children[index]))return false
  if(delta<0&&blockDepth(editor.children[index])===0)return false
  if(includeChildren)return indentBlockGroups(editor,[index],delta)
  const node=editor.children[index],depth=blockDepth(node)+delta
  if(depth>32)return false
  batch(editor,()=>Transforms.setNodes(editor,depthProps(node,depth),{at:[index]}))
  return true
}

/** The caret/original selection anchor owns current-block commands. */
export function currentRootBlock(editor: Editor) {
  if(!editor.selection)return
  let index=editor.selection.anchor.path[0],node=editor.children[index]
  if(isEditorSpacer(node)&&index>0&&isStructuredBlock(editor.children[index-1]))node=editor.children[--index]
  if(!Element.isElement(node)||isEditorSpacer(node))return
  return {node,index}
}
export function indentCurrentBlock(editor: Editor, delta: 1|-1): boolean {
  const current=currentRootBlock(editor)
  return !!current&&changeBlockIndent(editor,current.index,delta,false)
}
/** Remove the same subtree that the block handle selects, as one undo step. */
export function deleteBlockGroup(editor: Editor, index: number, selectedEnd?: number): boolean {
  if(editor.wysimark.readOnly||!editor.children[index]||isEditorSpacer(editor.children[index]))return false
  const removed=editor.children[index]
  const end=selectedEnd??groupEnd(editor.children,index)
  const wholeDocument=selectedEnd!==undefined&&index===0&&end===editor.children.length
  batch(editor,()=>{
    for(let i=end-1;i>=index;i--)Transforms.removeNodes(editor,{at:[i]})
    // Restore a durable input row at the removed block, instead of accepting
    // Slate's fallback caret inside the preceding heading/table/code block.
    if(isStructuredBlock(removed)) {
      Transforms.insertNodes(editor,{type:'paragraph',__blockDepth:wholeDocument?0:blockDepth(removed),children:[{text:''}]},{at:[index]})
      Transforms.select(editor,Editor.start(editor,[index]))
      editor.marks=null
      return
    }
    if(!editor.children.length)Transforms.insertNodes(editor,{type:'paragraph',children:[{text:''}]},{at:[0]})
    const target=Math.min(index,editor.children.length-1),node=editor.children[target]
    // Structured neighbors stay selected rather than unexpectedly entering a cell or code.
    const range=Editor.range(editor,[target])
    Transforms.select(editor,Element.isElement(node)&&editor.isMaster(node)
      ?range:target<index?range.focus:range.anchor)
  })
  return true
}
export type BlockDragGroup={children:Node[];from:number;end:number;depth:number;maxRelativeDepth:number;maxDepth:number;ends:Map<number,number>}
export function blockDragGroup(children:Node[],from:number,selectedEnd=from+1):BlockDragGroup|undefined {
  if(!children[from]||isEditorSpacer(children[from]))return
  let end=groupEnd(children,from)
  while(end<Math.min(selectedEnd,children.length))end=groupEnd(children,end)
  let depth=blockDepth(children[from])
  for(let i=from;i<end;i++)if(!isEditorSpacer(children[i]))depth=Math.min(depth,blockDepth(children[i]))
  let maxRelativeDepth=0
  for(let i=from;i<end;i++)if(!isEditorSpacer(children[i]))maxRelativeDepth=Math.max(maxRelativeDepth,blockDepth(children[i])-depth)
  const maxDepth=children.slice(from,end).some(node=>!canIndentBlock(node))?0:32-maxRelativeDepth
  return {children,from,end,depth,maxRelativeDepth,maxDepth,ends:new Map([[from,end]])}
}
/** A handle inside a multi-block text selection drags every selected subtree. */
export function selectedBlockDragGroup(editor:Editor,index:number):BlockDragGroup|undefined {
  const selection=editor.selection
  if(selection&&Range.isExpanded(selection)) {
    const [start,end]=Range.edges(selection)
    const last=end.path[0]-(end.path[0]>start.path[0]&&Point.equals(end,Editor.start(editor,[end.path[0]]))?1:0)
    if(last>start.path[0]&&index>=start.path[0]&&index<=last)return blockDragGroup(editor.children,start.path[0],last+1)
  }
  return blockDragGroup(editor.children,index)
}
/** Share the exact insertion boundary and depth between the guide and the move. */
export function blockDropTarget(group:BlockDragGroup,target:number,position:'before'|'inside'|'after',requestedDepth?:number) {
  const {children,from,end}=group
  if(!children[target]||isEditorSpacer(children[target]))return
  const source=target>=from&&target<end
  const targetDepth=source?group.depth:blockDepth(children[target])
  const requested=requestedDepth??targetDepth+(position==='inside'?1:0)
  if(!Number.isFinite(requested))return
  const desired=Math.max(0,Math.min(group.maxDepth,Math.round(requested)))
  let destination=source?from:target
  if(!source&&position!=='before') {
    if(target!==from&&desired>targetDepth)destination=target+1
    else {
      let last=group.ends.get(target)
      if(last===undefined){last=groupEnd(children,target);group.ends.set(target,last)}
      destination=last
    }
  }
  // Find the preceding real block after removing the source subtree.
  let previous=destination-1
  while(previous>=0) {
    if(previous>=from&&previous<end){previous=from-1;continue}
    if(!isEditorSpacer(children[previous]))break
    previous--
  }
  const maxDepth=Math.min(group.maxDepth,previous<0?0:blockDepth(children[previous])+1)
  const depth=Math.min(desired,maxDepth)
  return {destination,depth,maxDepth,previous}
}
export function moveBlockGroup(editor: Editor, from: number, target: number, position:'before'|'inside'|'after',requestedDepth?:number,selectedEnd=from+1) {
  if(editor.wysimark.readOnly)return false
  const group=blockDragGroup(editor.children,from,selectedEnd)
  if(!group)return false
  const drop=blockDropTarget(group,target,position,requestedDepth)
  if(!drop)return false
  const {end}=group,{destination,depth}=drop,delta=depth-group.depth
  const adjusted=destination>end-1?destination-(end-from):destination
  if(adjusted===from&&delta===0)return false
  const first = Math.min(from, destination), last = Math.max(end, destination)
  const moving = editor.children.slice(from, end)
  const redundantStarts = new Set<Node>()
  if (moving.some(node => Element.isElement(node) && node.type === 'ordered-list-item') &&
    editor.children.slice(first, last).some(node => Element.isElement(node) && node.__numbering === 'explicit')) {
    resolveOrderedNumbers(editor.children, redundantStarts)
  }
  batch(editor,()=>{
    // Starts that were already the next number should follow their new position.
    for (let i = first; redundantStarts.size && i < last; i++) {
      if (redundantStarts.has(editor.children[i])) Transforms.unsetNodes(editor, ['start','__numbering'], { at: [i] })
    }
    const nodes=editor.children.slice(from,end).map(node=>({...node,...depthProps(node,blockDepth(node)+delta)}))
    for(let i=end-1;i>=from;i--)Transforms.removeNodes(editor,{at:[i]})
    Transforms.insertNodes(editor,nodes,{at:[adjusted]})
    Transforms.select(editor,Editor.start(editor,[adjusted]))
  });return true
}
export function setNumbering(editor: Editor, index: number, mode:'continue'|'restart') {
  const node=editor.children[index]
  if(editor.wysimark.readOnly||!Element.isElement(node)||node.type!=='ordered-list-item')return
  batch(editor,()=>{Transforms.unsetNodes(editor,'start',{at:[index]});Transforms.setNodes(editor,{__numbering:mode},{at:[index]})})
}
/** Connected default lists are dynamic; source starts must not pin old numbers after a conversion. */
export function reflowFollowingLists(editor: Editor, path: Path, depth = blockDepth(Node.get(editor,path))) {
  const parent=Node.parent(editor,path),parentPath=Path.parent(path)
  const style=listHeadingLevel(Node.get(editor,path))??7
  for(let i=path[path.length-1]+1;i<parent.children.length;i++) {
    const node=parent.children[i]
    if(isEditorSpacer(node))continue
    const nextStyle=listHeadingLevel(node)??7
    if(nextStyle<style)break
    if(nextStyle>style)continue
    if(blockDepth(node)<depth)break
    if(blockDepth(node)!==depth)continue
    if(!Element.isElement(node)||node.type!=='ordered-list-item')continue
    if(restartsNumbering(node as Block)||node.__numbering==='explicit')break
    const at=[...parentPath,i]
    Transforms.unsetNodes(editor,'start',{at})
  }
}
/** Normalize actual text, including native DOM insertions, paste and formatted prefixes. */
export function normalizeOrderedText(editor: Editor, [node,path]: NodeEntry): boolean {
  if(editor.wysimark.readOnly||!Element.isElement(node)||!['paragraph','heading','unordered-list-item','task-list-item','ordered-list-item'].includes(node.type)||('blockChildren' in node&&node.blockChildren))return false
  // Explicitly escaped source text stays literal until that block's text is edited.
  if(node.__literalOrderedText===Node.string(node))return false
  const match=Node.string(node).match(/^(\d{1,6})\. /)
  if(!match||Number(match[1])<1)return false
  if(listHeadingLevel(node)===undefined&&Number(match[1])>MAX_BODY_LIST_NUMBER)return false
  let prefixLength=match[0].length
  for(const [text] of Node.texts(node)){if(prefixLength<=0)break;if(text.text.length&&text.code)return false;prefixLength-=text.text.length}
  const start=Editor.start(editor,path),end=Editor.after(editor,start,{distance:match[0].length,unit:'offset'})
  if(!end)return false
  Editor.withoutNormalizing(editor,()=>{
    Transforms.delete(editor,{at:{anchor:start,focus:end}})
    let listPath=path
    if(node.type==='heading') {
      const numbering = node.level >= 1 && node.level <= 4 && !node.__subtitle
        ? { start: undefined, __numbering: 'continue' as const }
        : { start: Number(match[1]), __numbering: 'explicit' as const }
      const containing=Editor.above(editor,{at:path,match:n=>Element.isElement(n)&&n.type==='ordered-list-item'})
      if(containing) {
        listPath=containing[1]
        Transforms.setNodes(editor,numbering,{at:listPath})
      } else {
        Transforms.wrapNodes(editor,{
          type:'ordered-list-item',depth:blockDepth(node),blockChildren:true,
          ...numbering,children:[],
        },{at:path})
      }
    } else {
      Transforms.setNodes(editor,{type:'ordered-list-item',depth:blockDepth(node),start:Number(match[1]),__numbering:'explicit'},{at:path})
    }
    Transforms.unsetNodes(editor,'__literalOrderedText',{at:node.type==='heading'?[...listPath,0]:listPath})
    reflowFollowingLists(editor,listPath,blockDepth(node))
  });return true
}
