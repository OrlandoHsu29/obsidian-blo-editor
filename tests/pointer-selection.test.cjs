const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Node,Range}=require('slate');
const {withHistory}=require('slate-history');
const loaded=new Module('pointer-selection.cjs');
loaded.require=id=>id==='slate-react'?{ReactEditor:{focus(){},toDOMNode:e=>e.host,toDOMPoint:(_e,p)=>[{point:p},p.offset],toSlatePoint:(_e,[n])=>n.point,toSlateNode:(_e,el)=>el.node,findPath:(e,node)=>[e.children.indexOf(node)]}}:require(id);
loaded._compile(buildSync({stdin:{contents:`export * from './src/blocks/pointer-selection';export {selectBoundaryFromPointer} from './src/blocks/boundary-pointer';export {selectLink} from './src/wysimark/anchor-plugin/link-keyboard';`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['slate','slate-react'],write:false}).outputFiles[0].text,'pointer-selection.cjs');
const {startPointerSelection,isPointerSelecting,consumePointerSelectionClick,selectLink,selectBoundaryFromPointer,tableCellFromDragPoint}=loaded.exports;
function fixture(){
 const e=withHistory(createEditor());e.wysimark={};e.isInline=n=>n.type==='anchor';e.children=[{type:'paragraph',children:[{text:'body'},{type:'anchor',href:'https://example.test',children:[{text:'Title'}]},{text:'after'}]}];
 const listeners=new Map(),classes=new Set(),overlayClasses=new Set();let target={path:[0,1,0],offset:2};
 const overlay={classList:{add:c=>overlayClasses.add(c),remove:c=>overlayClasses.delete(c)}};
 const doc={elementFromPoint:()=>null,querySelectorAll:()=>[overlay],defaultView:{addEventListener:(t,f)=>listeners.set('win:'+t,f),removeEventListener:t=>listeners.delete('win:'+t)},documentElement:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},addEventListener:(t,f)=>listeners.set(t,f),removeEventListener:t=>listeners.delete(t),caretRangeFromPoint:()=>({startContainer:{point:target},startOffset:target.offset}),getSelection:()=>({setBaseAndExtent(){}})};
 const event={currentTarget:{ownerDocument:doc,contains:()=>true},clientX:30,clientY:20,preventDefault(){this.prevented=true}};e.host={contains:()=>true};
 const cleanup=startPointerSelection(e,{path:[0,0],offset:4},event);selectLink(e,[0,1]);
 return {e,event,cleanup,listeners,classes,overlayClasses,setTarget:p=>target=p,dispatch(type,extra={}){const event={buttons:1,clientX:60,clientY:20,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true},...extra};listeners.get(type)?.(event);return event}};
}
test('an icon click can select the whole link without changing any document content',()=>{
 const f=fixture(),before=structuredClone(f.e.children),selected=structuredClone(f.e.selection);assert(f.event.prevented);f.dispatch('mouseup');assert.deepEqual(f.e.selection,selected);assert.deepEqual(f.e.children,before);assert.equal(f.e.history.undos.length,0);assert.equal(isPointerSelecting(f.e),false);f.cleanup();
});
test('dragging from the icon selects label characters from the stable leading boundary',()=>{
 const f=fixture(),before=structuredClone(f.e.children);f.dispatch('mousemove');assert.deepEqual(f.e.selection,{anchor:{path:[0,0],offset:4},focus:{path:[0,1,0],offset:2}});assert.equal(Editor.string(f.e,f.e.selection),'Ti');
 f.setTarget({path:[0,2],offset:3});f.dispatch('mousemove',{clientX:100});assert.equal(Editor.string(f.e,f.e.selection),'Titleaft');f.dispatch('mouseup');assert.deepEqual(f.e.children,before);assert.equal(f.e.history.undos.length,0);assert.equal(consumePointerSelectionClick(f.e),true);assert.equal(consumePointerSelectionClick(f.e),false);f.cleanup();
});
test('native dragstart is cancelled throughout a selection gesture so Slate cannot copy/drop the link',()=>{
 const f=fixture(),before=structuredClone(f.e.children);const event=f.dispatch('dragstart');assert(event.prevented&&event.stopped);f.dispatch('mousemove');const again=f.dispatch('dragstart');assert(again.prevented&&again.stopped);f.dispatch('mouseup');assert.deepEqual(f.e.children,before);assert.equal(f.e.history.undos.length,0);assert.equal(f.listeners.has('dragstart'),false);f.cleanup();
});
test('click jitter preserves whole-link selection and does not suppress the click',()=>{
 const f=fixture(),selected=structuredClone(f.e.selection);f.dispatch('mousemove',{clientX:31,clientY:20});f.dispatch('mouseup');assert.deepEqual(f.e.selection,selected);assert.equal(consumePointerSelectionClick(f.e),false);f.cleanup();
});
test('blur and unmount release drag protection, visual state and all point references',()=>{
 for(const blur of [false,true]){const f=fixture();f.dispatch('mousemove');assert.equal(Editor.pointRefs(f.e).size,1);assert.equal(f.classes.size,0);assert(f.overlayClasses.has('blo-pointer-passthrough'));if(blur)f.dispatch('win:blur');else f.cleanup();assert.equal(f.listeners.size,0);assert.equal(f.overlayClasses.size,0);assert.equal(Editor.pointRefs(f.e).size,0);assert.equal(isPointerSelecting(f.e),false);assert.equal(Range.isExpanded(f.e.selection),true);assert.equal(Node.string(f.e),'bodyTitleafter');f.cleanup()}
});

for (const [type,interactive] of [['unordered-list-item',false],['ordered-list-item',true],['task-list-item',false],['task-list-item',true]]) test(`dragging right from a ${type} ${interactive?'interactive marker':'marker gap'} selects the leading text`,()=>{
 const f=fixture();f.cleanup();
 const item={type,depth:0,...(type==='task-list-item'?{checked:false}:{}),children:[{text:'Signal low'}]};
 f.e.children.push(item);
 f.setTarget({path:[1,0],offset:9});
 const box={getBoundingClientRect:()=>({left:30,right:52,top:12,bottom:33})};
 const li={node:item,querySelector:selector=>selector.includes('[data-list-marker]')?box:{getBoundingClientRect:()=>({left:58})}};
 const down={...f.event,type:'mousedown',button:0,detail:1,clientX:interactive?35:55,clientY:20,
  target:{closest:selector=>selector.startsWith('li')?li:selector.includes('button.wysimark-list-number')&&interactive?box:null},stopPropagation(){}};
 const before=f.e.selection;
 assert.equal(selectBoundaryFromPointer(f.e,down),true);
 if(interactive){
  assert.deepEqual(f.e.selection,before);
  assert.equal(selectBoundaryFromPointer(f.e,{...down,type:'click'}),false);
 }
 f.setTarget({path:[1,0],offset:6});
 f.dispatch('mousemove');f.dispatch('mouseup',{button:0});
 assert.deepEqual(f.e.selection.anchor,{path:[1,0],offset:0});
 assert.equal(Editor.string(f.e,f.e.selection),'Signal');
 assert.equal(Range.isBackward(f.e.selection),false);
 assert.equal(f.e.history.undos.length,0);
});

test('dragging outside a table projects the pointer onto the original grid and preserves its column',()=>{
 const table={getBoundingClientRect:()=>({left:0,right:400,top:20,bottom:200})};
 const frame={getBoundingClientRect:()=>({left:100,right:350})};
 const otherTable={};
 const makeCell=(left,right,owner=table)=>({
  getBoundingClientRect:()=>({left,right,top:160,bottom:200}),
  closest:selector=>selector==='table'?owner:undefined,
 });
 const middle=makeCell(200,300),right=makeCell(300,400),other=makeCell(300,500,otherTable);
 const hit=cell=>({nodeType:1,closest:()=>cell});
 const calls=[];
 table.ownerDocument={elementFromPoint(x,y){calls.push([x,y]);return hit(x<300?middle:right)}};
 assert.equal(tableCellFromDragPoint(table,frame,{target:hit(middle),clientX:250,clientY:180}),middle);
 assert.deepEqual(calls,[]);
 assert.equal(tableCellFromDragPoint(table,frame,{target:null,clientX:250,clientY:260}),middle);
 assert.equal(tableCellFromDragPoint(table,frame,{target:hit(other),clientX:450,clientY:180}),right);
 assert.deepEqual(calls,[[250,199],[349,180]]);
 table.ownerDocument.elementFromPoint=()=>hit(other);
 assert.equal(tableCellFromDragPoint(table,frame,{target:null,clientX:450,clientY:180}),undefined);
});

test('a custom text drag starting in a table cell cannot extend into surrounding paragraphs',()=>{
 const f=fixture();f.cleanup();
 f.e.children=[
  {type:'paragraph',children:[{text:'Before'}]},
  {type:'table',children:[{type:'table-row',children:[{type:'table-cell',children:[{text:'Cell text'}]}]}]},
  {type:'paragraph',children:[{text:'After'}]},
 ];
 const doc=f.event.currentTarget.ownerDocument;
 const cell={getBoundingClientRect:()=>({left:10,right:70,top:10,bottom:40})};
 doc.elementFromPoint=x=>x===30?{nodeType:1,closest:selector=>selector==='td,th'?cell:null}:null;
 const path=[1,0,0,0];
 const cleanup=startPointerSelection(f.e,{path,offset:4},f.event);
 f.setTarget({path:[0,0],offset:2});f.dispatch('mousemove');
 assert.deepEqual(f.e.selection.focus,{path,offset:0});
 f.setTarget({path:[2,0],offset:3});f.dispatch('mouseup',{button:0});
 assert.deepEqual(f.e.selection.focus,{path,offset:9});
 cleanup();
});

test('the lower edge of a wrapped inline code fragment maps to the text on the same line',()=>{
 const code={getClientRects:()=>[
  {left:60,right:100,top:10,bottom:30},{left:10,right:70,top:44,bottom:64},
 ]};
 const doc={elementFromPoint:()=>({closest:()=>code}),caretRangeFromPoint:(x,y)=>({x,y})};
 const host={ownerDocument:doc,contains:node=>node===code};
 assert.deepEqual(loaded.exports.caretRangeFromPointer(host,35,62),{x:35,y:54});
});
