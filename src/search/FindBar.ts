import { ui } from "../wysimark/utils/translations"
import { setIcon } from 'obsidian'
import { Editor, Range } from 'slate'
import { ReactEditor } from 'slate-react'
import { findText, replaceMatches } from './model'
import { revealFoldedSelection } from '../blocks/folding'
import { replacementIcon } from './icons'

let nextId = 0
export class FindBar {
  private panel: HTMLDivElement
  private query: HTMLInputElement
  private replacement: HTMLInputElement
  private replaceRow: HTMLDivElement
  private count: HTMLSpanElement
  private caseButton: HTMLButtonElement
  private replaceToggle: HTMLButtonElement
  private results: Range[] = []
  private index = 0
  private matchCase = false
  private frame = 0
  private externalFrame = 0
  private name = `wysimark-find-${++nextId}`
  private externalName = this.name + '-external'
  private style: HTMLStyleElement
  private resize: ResizeObserver
  private win: Window & typeof globalThis
  private toolbar: HTMLElement | null = null
  private search?: {editor: Editor; children: Editor['children']; query: string; matchCase: boolean}
  private highlighted?: Range[]
  constructor(private host: HTMLElement, private getEditor: () => Editor | null, private readonlyMode: () => boolean) {
    this.panel = host.createDiv({cls:'wysimark-find-panel'}); this.panel.hidden=true
    this.panel.setAttribute('role','search'); this.panel.setAttribute('aria-labelledby',this.name+'-label')
    this.panel.createSpan({text:ui("当前文档查找和替换"),attr:{id:this.name+'-label',hidden:''}})
    const row = this.panel.createDiv({cls:'wysimark-find-row'})
    this.replaceToggle=this.button(row,ui("展开或收起替换"),'chevron-right',()=>{this.replaceRow.hidden=!this.replaceRow.hidden||this.readonlyMode();this.replaceToggle.setAttribute('aria-expanded',String(!this.replaceRow.hidden));this.updateHeight()})
    this.replaceToggle.classList.add('blo-find-replace-toggle');this.replaceToggle.setAttribute('aria-expanded','false')
    this.query=row.createEl('input',{type:'text',placeholder:ui("查找文字"),attr:{'aria-label':ui("查找文字")}})
    this.count=row.createSpan({cls:'wysimark-find-count',attr:{'aria-live':'polite'}})
    this.caseButton=this.button(row,ui("区分大小写"),'case-sensitive',()=>{this.matchCase=!this.matchCase;this.caseButton.setAttribute('aria-pressed',String(this.matchCase));this.refresh(true)})
    this.caseButton.setAttribute('aria-pressed','false')
    this.button(row,ui("上一个（Shift+Enter）"),'chevron-up',()=>this.navigate(-1))
    this.button(row,ui("下一个（Enter）"),'chevron-down',()=>this.navigate(1))
    this.button(row,ui("关闭（Esc）"),'x',()=>this.close(true))
    this.replaceRow=this.panel.createDiv({cls:'wysimark-find-row'});this.replaceRow.hidden=true
    this.replacement=this.replaceRow.createEl('input',{type:'text',placeholder:ui("替换为"),attr:{'aria-label':ui("替换为")}})
    this.button(this.replaceRow,ui("替换当前"),'replace-current',()=>this.replace(false))
    this.button(this.replaceRow,ui("全部替换"),'replace-all',()=>this.replace(true))
    this.query.addEventListener('input',()=>this.refresh(true))
    this.panel.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.close(true)}
      else if(event.key==='Enter'&&!event.isComposing){event.preventDefault();event.stopPropagation();if(event.target===this.replacement)this.replace(false);else this.navigate(event.shiftKey?-1:1)}
    })
    // Highlight rules and the registry belong to this view's window, so a
    // popout (the quick memo panel) highlights its own text.
    const doc = host.ownerDocument
    this.win = doc.defaultView!
    this.style=doc.head.createEl('style');this.style.textContent=`::highlight(${this.name}){background-color:var(--text-highlight-bg);color:inherit}::highlight(${this.name}-active){background-color:var(--interactive-accent);color:var(--text-on-accent)}::highlight(${this.externalName}){background-color:var(--interactive-accent);color:var(--text-on-accent)}`
    this.resize=new this.win.ResizeObserver(()=>this.updateHeight());this.resize.observe(host)
  }
  private button(row:HTMLElement,title:string,icon:string,action:()=>void) {
    const button=row.createEl('button',{type:'button',attr:{'aria-label':title,'data-tooltip-position':'bottom'}})
    if(icon==='replace-current'||icon==='replace-all'){button.innerHTML=replacementIcon(icon==='replace-all');button.classList.add('blo-find-replace-action')}
    else setIcon(button,icon)
    button.addEventListener('click',action);return button
  }
  toggle() {
    if (this.panel.hidden) this.open()
    else this.close(true)
  }
  open(replace=false) {
    this.attach();
    const editor=this.getEditor();if(!editor)return
    if(this.panel.hidden && editor.selection && Range.isExpanded(editor.selection)) {
      const selected=Editor.string(editor,editor.selection);if(selected&&!selected.includes('\n'))this.query.value=selected
    }
    this.panel.hidden=false;this.replaceRow.hidden=!replace||this.readonlyMode();this.updateHeight();this.refresh(true);this.query.focus();this.query.select()
    this.replaceToggle.setAttribute('aria-expanded',String(!this.replaceRow.hidden))
  }
  attach(){
    const slot=this.host.querySelector('[data-wysimark-find-slot]')
    if(slot&&this.panel.parentElement!==slot)slot.append(this.panel)
    const toolbar=this.host.querySelector<HTMLElement>('[data-wysimark-toolbar]')
    if(toolbar!==this.toolbar){if(this.toolbar)this.resize.unobserve(this.toolbar);this.toolbar=toolbar;if(toolbar)this.resize.observe(toolbar)}
    this.updateHeight()
  }
  private updateHeight(){const value=`${this.toolbar?.getBoundingClientRect().height||0}px`;if(this.host.style.getPropertyValue('--wysimark-toolbar-height')!==value)this.host.style.setProperty('--wysimark-toolbar-height',value)}
  refresh(reset=false) {
    if(this.panel.hidden)return
    const editor=this.getEditor(),query=this.query.value,previous=this.search
    if(!previous||previous.editor!==editor||previous.children!==editor?.children||previous.query!==query||previous.matchCase!==this.matchCase){
      this.results=editor?findText(editor,query,this.matchCase):[]
      this.search=editor?{editor,children:editor.children,query,matchCase:this.matchCase}:undefined
    }
    this.index=reset?0:Math.min(this.index,Math.max(0,this.results.length-1))
    this.count.textContent=this.query.value?(this.results.length?`${this.index+1} / ${this.results.length}`:ui("无结果")):''
    this.replaceRow.hidden=this.replaceRow.hidden||this.readonlyMode()
    this.replaceToggle.setAttribute('aria-expanded',String(!this.replaceRow.hidden))
    for(const button of this.replaceRow.querySelectorAll('button'))button.disabled=this.readonlyMode()||!this.results.length
    this.win.cancelAnimationFrame(this.frame);this.frame=this.win.requestAnimationFrame(()=>{this.frame=0;this.highlight(reset)})
  }
  navigate(direction:number) {
    if(!this.results.length)return
    this.index=(this.index+direction+this.results.length)%this.results.length
    this.win.cancelAnimationFrame(this.frame);this.frame=0
    this.count.textContent=`${this.index+1} / ${this.results.length}`;this.highlight(true)
  }
  /** Reuse the find highlight registry for a sidebar search result, handling
   * folded ancestors and lazy-rendered chunks on long documents. */
  showMatch(range: Range, prepared = false) {
    const editor=this.getEditor();if(!editor)return
    if(!prepared) {
      const unfolded=revealFoldedSelection(editor,range)
      try {
        const root=ReactEditor.toDOMNode(editor,editor.children[range.focus.path[0]])
        const skipped=root.closest<HTMLElement>('.ks-editor-chunk-leaf')?.dataset.bloChunkSkipped==='true'
        if(unfolded||skipped) {
          if(skipped)root.scrollIntoView({block:'center',inline:'nearest'})
          this.win.cancelAnimationFrame(this.externalFrame)
          this.externalFrame=this.win.requestAnimationFrame(()=>{this.externalFrame=0;this.showMatch(range,true)})
          return
        }
      } catch {/* The editor may still be committing this block. */}
    }
    const view=this.win as any, highlights=view.CSS?.highlights, Highlight=view.Highlight
    if(!highlights||!Highlight)return
    try {
      const active=ReactEditor.toDOMRange(editor,range)
      highlights.set(this.externalName,new Highlight(active))
      this.centerRange(active)
    } catch { /* The editor may still be committing this block. */ }
  }
  clearMatch() {
    this.win.cancelAnimationFrame(this.externalFrame);this.externalFrame=0
    ;(this.win.CSS as any)?.highlights?.delete(this.externalName)
  }
  private centerRange(active:globalThis.Range) {
    const scroller=this.host.querySelector<HTMLElement>('.wysimark-editor-container')||this.host
    const rect=active.getBoundingClientRect(),bounds=scroller.getBoundingClientRect()
    const panel=this.panel.hidden?0:this.panel.getBoundingClientRect().bottom
    const toolbar=this.host.querySelector('[data-wysimark-toolbar]')?.getBoundingClientRect()
    const top=Math.max(bounds.top+12,panel,toolbar?.bottom||0)+12
    const center=(top+bounds.bottom-20)/2
    scroller.scrollTop+=(rect.top+rect.height/2)-center
  }
  private highlight(scroll=false, prepared=false) {
    const editor=this.getEditor();if(!editor||this.panel.hidden)return
    const result=this.results[this.index]
    if(scroll&&result&&!prepared) {
      const unfolded=revealFoldedSelection(editor,result)
      try {
        const root=ReactEditor.toDOMNode(editor,editor.children[result.focus.path[0]])
        const skipped=root.closest<HTMLElement>('.ks-editor-chunk-leaf')?.dataset.bloChunkSkipped==='true'
        if(unfolded||skipped) {
          if(skipped)root.scrollIntoView({block:'nearest',inline:'nearest'})
          this.frame=this.win.requestAnimationFrame(()=>{this.frame=0;this.highlight(true,true)})
          return
        }
      }catch{/* A changed Slate node may not have committed its DOM yet. */}
    }
    const view=this.host.ownerDocument.defaultView as any
    const highlights=view?.CSS?.highlights,Highlight=view?.Highlight
    let active:globalThis.Range|undefined
    try {if(this.results[this.index])active=ReactEditor.toDOMRange(editor,this.results[this.index])}catch {/* Render may still be updating. */}
    if(highlights&&Highlight){
      if(this.highlighted!==this.results){
        const domRanges=this.results.slice(0,1000).flatMap(range=>{try{return [ReactEditor.toDOMRange(editor,range)]}catch{return []}})
        highlights.set(this.name,new Highlight(...domRanges));this.highlighted=this.results
      }
      highlights.set(this.name+'-active',new Highlight(...(active?[active]:[])))
    }
    if(scroll&&active) {
      const scroller=this.host.querySelector<HTMLElement>('.wysimark-editor-container')||this.host
      const rect=active.getBoundingClientRect(),bounds=scroller.getBoundingClientRect(),toolbar=this.host.querySelector('[data-wysimark-toolbar]')?.getBoundingClientRect()
      const top=Math.max(bounds.top+12,this.panel.getBoundingClientRect().bottom,toolbar?.bottom||0)+12
      if(rect.top<top)scroller.scrollTop-=top-rect.top
      else if(rect.bottom>bounds.bottom-20)scroller.scrollTop+=rect.bottom-bounds.bottom+20
    }
  }
  replace(all:boolean) {
    const editor=this.getEditor();if(!editor||this.readonlyMode())return
    this.results=findText(editor,this.query.value,this.matchCase)
    const current=this.results[Math.min(this.index,this.results.length-1)]
    replaceMatches(editor,all?this.results:(current?[current]:[]),this.replacement.value);this.refresh(false)
  }
  close(focus=false){this.panel.hidden=true;this.host.style.removeProperty('--wysimark-find-height');this.win.cancelAnimationFrame(this.frame);this.frame=0;this.search=undefined;this.highlighted=undefined;this.results=[];const highlights=(this.win.CSS as any)?.highlights;highlights?.delete(this.name);highlights?.delete(this.name+'-active');const editor=this.getEditor();if(focus&&editor&&!this.readonlyMode())ReactEditor.focus(editor)}
  destroy(){this.resize.disconnect();this.clearMatch();this.close();this.panel.remove();this.style.remove();this.host.style.removeProperty('--wysimark-toolbar-height')}
}
