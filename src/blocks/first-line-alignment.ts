import { RefObject, useCallback, useLayoutEffect } from 'react'
import { isViewportResizing, observeResizeSettled } from '../shared-observers'

/** Ignore empty Slate boundary leaves and measure a real glyph on the first line. */
export function firstTextRect(root: HTMLElement): DOMRect | undefined {
  let first:DOMRect|undefined,largest:DOMRect|undefined
  for(const leaf of root.querySelectorAll<HTMLElement>('[data-slate-string]')) {
    const walker=root.ownerDocument.createTreeWalker(leaf,4)
    for(let text=walker.nextNode();text;text=walker.nextNode()) {
      const value=text.textContent||'',offset=value.search(/[^\s\u200b\ufeff]/u)
      if(offset<0)continue
      const range=root.ownerDocument.createRange();range.setStart(text,offset);range.setEnd(text,offset+(value.codePointAt(offset)!>0xffff?2:1))
      const rect=Array.from(range.getClientRects()).find(r=>r.width>0&&r.height>0)
      if(rect) {
        if(first&&rect.top>=first.bottom)return largest
        if(!first)first=rect
        if(rect.top<first.bottom&&rect.bottom>first.top&&(!largest||rect.height>largest.height))largest=rect
        break
      }
    }
  }
  if(largest)return largest
  // Empty paragraphs still have a caret line; hidden preview leaves do not.
  return Array.from(root.querySelectorAll<HTMLElement>('[data-slate-zero-width]')).map(leaf=>leaf.getBoundingClientRect()).find(rect=>rect.height>0)
}

type Target={variable:string;visibleOnly:boolean;inViewport?:boolean;dirty?:boolean;width?:number;height?:number}
const documents=new WeakMap<Document,ReturnType<typeof createFirstLineAlignmentRegistry>>()
function measurements(root:HTMLElement,target:Target) {
  if(target.inViewport===false)return
  if(target.visibleOnly&&!root.matches(':hover,:focus-within'))return
  const text=firstTextRect(root);if(!text)return
  const rect=root.getBoundingClientRect(),style=root.ownerDocument.defaultView!.getComputedStyle(root)
  // offsetWidth includes padding and borders; computed width needs the box model.
  const width=parseFloat(style.width)+(style.boxSizing==='border-box'?0:parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+parseFloat(style.borderLeftWidth)+parseFloat(style.borderRightWidth))
  const scale=width>0?rect.width/width:1
  return `${(text.top+text.height/2-rect.top)/(scale||1)}px`
}
export function createFirstLineAlignmentRegistry(doc:Document) {
  const targets=new Map<HTMLElement,Target>(),pending=new Set<HTMLElement>(),win=doc.defaultView!;let frame=0
  const flush=()=>{frame=0;const updates=Array.from(pending,root=>({root,target:targets.get(root)})).filter(item=>item.target?.dirty).map(({root,target})=>({root,target:target!,value:measurements(root,target!)}));pending.clear();for(const {root,target,value} of updates)if(value){target.dirty=false;if(root.style.getPropertyValue(target.variable)!==value)root.style.setProperty(target.variable,value)}}
  const enqueue=(root:HTMLElement)=>{
    const target=targets.get(root)
    if(!target||!target.dirty||target.inViewport===false||target.visibleOnly&&!root.matches(':hover,:focus-within'))return
    pending.add(root)
  }
  const request=()=>{if(pending.size&&!frame)frame=win.requestAnimationFrame(flush)}
  const schedule=(root:HTMLElement)=>{const target=targets.get(root);if(target)target.dirty=true;enqueue(root);request()}
  const align=(root:HTMLElement)=>{
    const target=targets.get(root);if(!target)return
    const width=root.clientWidth
    if(!target.dirty&&(!width||target.width===width))return
    const value=measurements(root,{...target,visibleOnly:false})
    if(value){target.dirty=false;if(width)target.width=width;if(root.style.getPropertyValue(target.variable)!==value)root.style.setProperty(target.variable,value)}
  }
  const refresh=()=>targets.forEach((_target,root)=>schedule(root))
  const observer=new win.ResizeObserver(entries=>{
    const folding = !!doc.documentElement?.classList?.contains('blo-fold-transitioning')
    const resizing = isViewportResizing(doc)
    entries.forEach(({target:element,contentRect})=>{
      const root=element as HTMLElement,target=targets.get(root);if(!target)return
      // Offscreen content-visibility:auto chunks report 0x0; keep cached geometry
      // so scrolling back never forces synchronous first-line re-measurement.
      if(contentRect&&(contentRect.width<=0||contentRect.height<=0))return
      if(folding&&contentRect&&target.width===contentRect.width){
        target.height=contentRect.height
        return
      }
      if(!contentRect||target.width!==contentRect.width||target.height!==contentRect.height){
        target.width=contentRect?.width;target.height=contentRect?.height;target.dirty=true
      }
      enqueue(root)
    })
    if(!pending.size||resizing)return
    // Marker/handle offsets do not size the observed blocks. Read together,
    // then update before this frame paints instead of following one frame late.
    if(frame)win.cancelAnimationFrame(frame)
    flush()
  })
  const visibility=new win.IntersectionObserver(entries=>{
    // Scrolling changes viewport position, not the first line's local offset.
    // Reuse it until content, dimensions or fonts actually change.
    for(const {target,isIntersecting}of entries){const config=targets.get(target as HTMLElement);if(!config)continue;config.inViewport=isIntersecting;if(isIntersecting)enqueue(target as HTMLElement)}
    if(!isViewportResizing(doc))request()
  })
  // Width changes already reach the block observer; a window-wide sweep
  // repeats the work and queues roots that are not visible.
  let stopResizeSettled:(() => void)|undefined
  const attach=()=>{doc.fonts?.addEventListener('loadingdone',refresh);stopResizeSettled=observeResizeSettled(doc,()=>{if(pending.size)request()})}
  const detach=()=>{doc.fonts?.removeEventListener('loadingdone',refresh);stopResizeSettled?.();stopResizeSettled=undefined;if(frame)win.cancelAnimationFrame(frame);frame=0;pending.clear()}
  return {schedule,align,add:(root:HTMLElement,target:Target)=>{if(!targets.size)attach();target.inViewport=false;target.dirty=true;targets.set(root,target);if(!target.visibleOnly)observer.observe(root);visibility.observe(root);return()=>{if(!target.visibleOnly)observer.unobserve(root);visibility.unobserve(root);targets.delete(root);pending.delete(root);if(!targets.size)detach()}}}
}
function registry(doc:Document) {
  let entry=documents.get(doc)
  if(!entry){entry=createFirstLineAlignmentRegistry(doc);documents.set(doc,entry)}
  return entry
}
export function useFirstLineAlignment(ref:RefObject<HTMLElement|null>,variable:string,visibleOnly=false,enabled=true,contentKey?:unknown) {
  const align=useCallback(()=>{const root=ref.current;if(enabled&&root)registry(root.ownerDocument).align(root)},[ref,enabled])
  useLayoutEffect(()=>{const root=ref.current;if(enabled&&root)return registry(root.ownerDocument).add(root,{variable,visibleOnly})},[ref,variable,visibleOnly,enabled])
  // Content can change without resizing its block, such as deleting an empty leaf.
  useLayoutEffect(()=>{const root=ref.current;if(enabled&&root)registry(root.ownerDocument).schedule(root)},[ref,enabled,contentKey])
  return align
}
