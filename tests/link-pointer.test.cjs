const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Transforms}=require('slate');
const loaded=new Module('link-pointer.cjs');
const reactEditor={
 focus(){},toDOMNode:(e,node)=>node===e?e.host:e.link,
 isComposing:()=>false,toDOMRange:(_e,range)=>({startContainer:{point:range.anchor},startOffset:range.anchor.offset}),
 toSlatePoint:(_e,[node])=>node.point,
 toSlateRange:(_e,selection)=>selection.range,
 toSlateNode:e=>e.children[0].children[1],findPath:()=>[0,1],
 toDOMPoint:(_e,point)=>[{point},point.offset],
};
loaded.require=id=>id==='slate-react'?{ReactEditor:reactEditor}:require(id);
loaded._compile(buildSync({entryPoints:['src/wysimark/anchor-plugin/pointer-selection.ts'],bundle:true,platform:'node',format:'cjs',external:['slate','slate-react'],write:false}).outputFiles[0].text,'link-pointer.cjs');
const {trackLinkIconSelection,linkIconHit}=loaded.exports;
function fixture(label='Title'){
 const e=createEditor();e.wysimark={readOnly:false};e.isInline=n=>n.type==='anchor';e.children=[{type:'paragraph',children:[{text:'body'},{type:'anchor',href:'https://example.test',children:[{text:label}]},{text:'after'}]}];
 const anchor={path:[0,1,0],offset:label.length},focus={path:[0,1,0],offset:0};Transforms.select(e,{anchor,focus});
 let writes=0,next=0;const listeners=new Map(),frames=new Map();
 const listen=(target,type,fn,capture)=>listeners.set(target+type,{fn,capture}),remove=(target,type)=>listeners.delete(target+type);
 const win={getComputedStyle:()=>({fontSize:'20px',lineHeight:'33px'}),addEventListener:(t,f)=>listen('win:',t,f),removeEventListener:t=>remove('win:',t),requestAnimationFrame:fn=>{frames.set(++next,fn);return next},cancelAnimationFrame:id=>frames.delete(id)};
 const selection={anchorNode:{point:anchor},anchorOffset:5,range:{anchor,focus},setBaseAndExtent(a,_a,f,_f){writes++;this.anchorNode=a;this.focusNode=f;this.range={anchor:a.point,focus:f.point}}};
 const link={getClientRects:()=>[{left:6,right:100,top:8,bottom:32,height:24}],querySelector:selector=>selector==='.wysimark-link-icon'?{getBoundingClientRect:()=>({left:10,right:30,width:20,height:20,top:10,bottom:30})}:{getClientRects:()=>[{left:36,right:100}]}};
 let hit=true,previousLine,nativePoint,caretOffset=4;
 const doc={defaultView:win,addEventListener:(t,f,c)=>listen('doc:',t,f,c),removeEventListener:t=>remove('doc:',t),getSelection:()=>selection,elementFromPoint:()=>({closest:selector=>hit&&selector==='a[data-link-icon]'?link:null}),caretRangeFromPoint:()=>previousLine||nativePoint?{startContainer:{point:nativePoint},startOffset:nativePoint?.offset,getBoundingClientRect:()=>previousLine}:null,createRange:()=>({setStart(_node,offset){caretOffset=offset},collapse(){},getBoundingClientRect:()=>({left:4-(e.children[0].children[0].text.length-caretOffset)*6,top:10,bottom:30,height:20})})};
 link.ownerDocument=doc;
 doc.documentElement={classList:{remove(){}}};
 const host={ownerDocument:doc,contains:()=>true};
 e.host=host;
 e.link=link;
 const event={currentTarget:host,button:0,detail:1,clientX:80,clientY:20,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}};
 return {e,event,link,selection,listeners,frames,missIcon(){hit=false},setNativeCaret(point){nativePoint=point},pointToPreviousLine(){previousLine={top:-22,bottom:0,height:22}},pointToNextLine(){previousLine={top:40,bottom:62,height:22}},get writes(){return writes},dispatch(type,extra={}){listeners.get('doc:'+type)?.fn({buttons:1,clientX:20,clientY:20,preventDefault(){},...extra})},blur(){listeners.get('win:blur')?.fn()},paint(){for(const [id,fn]of frames){frames.delete(id);fn()}}};
}

test('a gesture already owned by table selection does not start a competing text tracker',()=>{
 const f=fixture();f.event.defaultPrevented=true;
 const before=structuredClone(f.e.selection);
 assert.equal(trackLinkIconSelection(f.e,f.event),undefined);
 assert.equal(f.listeners.size,0);
 for(const x of [20,40,80,40]){f.dispatch('mousemove',{clientX:x});f.dispatch('selectionchange');f.paint()}
 assert.equal(f.writes,0);assert.deepEqual(f.e.selection,before);
});

for(const spaces of [' ','   ','\u00a0'])test(`a press in preceding whitespace ${JSON.stringify(spaces)} resolves the icon without hitting the anchor DOM`,()=>{
 const f=fixture();f.e.children[0].children[0].text='body'+spaces;
 f.missIcon();f.setNativeCaret({path:[0,0],offset:4});
 f.event.clientX=4-spaces.length*6;f.event.clientY=20;
 const before=structuredClone(f.e.children),cleanup=trackLinkIconSelection(f.e,f.event);
 assert(f.event.prevented&&f.event.stopped);
 assert.deepEqual(f.e.selection.anchor,{path:[0,0],offset:4+spaces.length});
 assert.deepEqual(f.e.children,before);cleanup();assert.equal(f.listeners.size,0);
});
test('the leading gap includes fractional-pixel rounding without absorbing preceding text',()=>{
 const f=fixture();assert.ok(linkIconHit(f.e,f.link,3.5,20));assert.equal(linkIconHit(f.e,f.link,2,20),undefined);
});

for(const label of ['', 'Title'])test(`the right side of the icon places a caret ${label?'at the label start':'after the link'}`,()=>{
 const f=fixture(label), point=label?Editor.start(f.e,[0,1]):Editor.start(f.e,[0,2]);
 assert.ok(linkIconHit(f.e,f.link,29,20));
 assert.deepEqual(linkIconHit(f.e,f.link,31,20).gap,point);
 f.event.clientX=31;
 const cleanup=trackLinkIconSelection(f.e,f.event);
 assert.equal(f.event.prevented,true);
 assert.deepEqual(f.e.selection,{anchor:point,focus:point});
 assert.deepEqual(f.selection.anchorNode.point,f.e.selection.anchor);
 cleanup();
});

for(const [x,y] of [[5,20],[20,20],[28,20],[29,20],[28,-4],[28,44]])test(`starting at ${x},${y} uses the expanded icon geometry`,()=>{
 const f=fixture();assert.equal(linkIconHit(f.e,f.link,x,y).overLabel,false);
 f.event.clientX=x;f.event.clientY=y;
 const cleanup=trackLinkIconSelection(f.e,f.event);
 assert(f.event.prevented&&f.event.stopped);
 assert.deepEqual(f.e.selection,{anchor:{path:[0,0],offset:4},focus:{path:[0,2],offset:0}});
 assert(f.listeners.has('doc:dragstart'));cleanup();assert.equal(f.listeners.size,0);assert.equal(Editor.pointRefs(f.e).size,0);
});
test('actual label text and adjacent rows are excluded from the expanded start region',()=>{
 const f=fixture();assert.equal(linkIconHit(f.e,f.link,37,20).overLabel,true);
 assert.equal(linkIconHit(f.e,f.link,20,-8),undefined);assert.equal(linkIconHit(f.e,f.link,20,46),undefined);
 f.pointToPreviousLine();assert.equal(linkIconHit(f.e,f.link,20,-2),undefined);
});
test('mousemove waits for native selection; selectionchange normalizes before Slate without a feedback loop',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);
 assert.equal(f.listeners.get('doc:selectionchange').capture,true);
 f.dispatch('mousemove');assert.equal(f.writes,0,'must not compete with native mousemove selection');
 f.dispatch('selectionchange');assert.equal(f.writes,1);assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});
 f.dispatch('selectionchange');f.paint();assert.equal(f.writes,1,'canonical selection must not be rewritten');cleanup();
});
test('crossing the threshold stays selected through the glyph and its leading margin',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);
 for(const x of [23,22,21,20,19,15,11,9,7,5]){
  f.selection.range={anchor:f.selection.range.anchor,focus:{path:[0,1,0],offset:0}};
  f.dispatch('mousemove',{clientX:x});f.dispatch('selectionchange');f.paint();
  assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});
 }
 cleanup();
});
test('label positions remain native and never expand selection to the icon',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);
 f.dispatch('mousemove',{clientX:37});f.dispatch('selectionchange');f.paint();assert.equal(f.writes,0);assert.deepEqual(f.e.selection.focus,{path:[0,1,0],offset:0});cleanup();
});
test('leaving the icon hit target to its left does not discard the selected icon',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');f.dispatch('selectionchange');
 f.missIcon();const range={anchor:f.e.selection.anchor,focus:{path:[0,1,0],offset:0}};
 Transforms.select(f.e,range);f.selection.range=range;f.dispatch('mousemove',{clientX:5});f.dispatch('selectionchange');f.paint();
 assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});cleanup();
});
test('moving back across the right-third threshold deselects the icon while preserving label selection',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');f.dispatch('selectionchange');
 f.dispatch('mousemove',{clientX:24});f.dispatch('selectionchange');f.paint();assert.deepEqual(f.e.selection.focus,{path:[0,1,0],offset:0});
 f.dispatch('mousemove',{clientX:23});f.dispatch('selectionchange');f.paint();assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});cleanup();
});

test('forward dragging retains the leading anchor when Chromium restarts selection inside the label',()=>{
 const f=fixture(),origin={path:[0,0],offset:4};
 f.selection.anchorNode={point:origin};f.selection.anchorOffset=4;
 const cleanup=trackLinkIconSelection(f.e,f.event);
 f.dispatch('mousemove',{clientX:24});f.dispatch('selectionchange');
 assert.deepEqual(f.e.selection,{anchor:origin,focus:{path:[0,1,0],offset:0}});
 for(const offset of [1,2,3,5]){
  const range={anchor:{path:[0,1,0],offset:0},focus:{path:[0,1,0],offset}};
  f.selection.range=range;Transforms.select(f.e,range);
  f.dispatch('mousemove',{clientX:50+offset});f.dispatch('selectionchange');f.paint();
  assert.deepEqual(f.e.selection,{anchor:origin,focus:range.focus});
  const writes=f.writes;f.dispatch('selectionchange');assert.equal(f.writes,writes,'stable ranges must not oscillate');
 }
 f.missIcon();const range={anchor:{path:[0,1,0],offset:0},focus:{path:[0,2],offset:2}};
 f.selection.range=range;Transforms.select(f.e,range);f.dispatch('mousemove',{clientX:130});f.dispatch('selectionchange');
 assert.deepEqual(f.e.selection,{anchor:origin,focus:range.focus});
 f.dispatch('mouseup',{clientX:130});assert.deepEqual(f.e.selection.anchor,origin);cleanup();
});
test('the upper line leading retains icon selection even outside the painted glyph and hit target',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');f.dispatch('selectionchange');f.missIcon();
 for(const y of [9,7,3,0,-4]){
  const range={anchor:f.e.selection.anchor,focus:{path:[0,1,0],offset:0}};Transforms.select(f.e,range);f.selection.range=range;
  f.dispatch('mousemove',{clientY:y});f.dispatch('selectionchange');f.paint();assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});
 }
 cleanup();
});
test('actually entering the preceding text line leaves selection to native line navigation',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.pointToPreviousLine();f.dispatch('mousemove',{clientY:-2});f.dispatch('selectionchange');f.paint();assert.equal(f.writes,0);cleanup();
});
test('the lower leading has the same generous selection extent as the upper leading',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');f.dispatch('selectionchange');f.missIcon();
 for(const y of [31,33,38,42,44]){
  const range={anchor:f.e.selection.anchor,focus:{path:[0,1,0],offset:0}};Transforms.select(f.e,range);f.selection.range=range;
  f.dispatch('mousemove',{clientY:y});f.dispatch('selectionchange');f.paint();assert.deepEqual(f.e.selection.focus,{path:[0,0],offset:4});
 }
 cleanup();
});
test('actually entering the following text line leaves selection to native line navigation',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.pointToNextLine();f.dispatch('mousemove',{clientY:42});f.dispatch('selectionchange');f.paint();assert.equal(f.writes,0);cleanup();
});
test('returning over the label releases a retained outside-inline caret without selecting label characters',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');f.dispatch('selectionchange');
 f.dispatch('mousemove',{clientX:37});f.dispatch('selectionchange');f.paint();assert.deepEqual(f.e.selection.focus,{path:[0,1,0],offset:0});cleanup();
});
test('clicking without dragging preserves the existing icon-click selection',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mouseup');assert.equal(f.writes,0);assert.equal(f.listeners.size,0);cleanup();
});
test('blur or unmount releases the point reference, listeners and queued frame',()=>{
 for(const blur of [false,true]){
  const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');assert.equal(Editor.pointRefs(f.e).size,1);assert.equal(f.frames.size,1);
  if(blur)f.blur();else cleanup();assert.equal(f.listeners.size,0);assert.equal(f.frames.size,0);assert.equal(Editor.pointRefs(f.e).size,0);cleanup();
 }
});
test('read-only and modified clicks do not install drag handlers',()=>{
 for(const key of ['readOnly','shiftKey','ctrlKey','metaKey','altKey']){const f=fixture();if(key==='readOnly')f.e.wysimark.readOnly=true;else f.event[key]=true;assert.equal(trackLinkIconSelection(f.e,f.event),undefined);assert.equal(f.listeners.size,0)}
});

test('ordinary text dragging never repairs an anchor before crossing an icon',()=>{
 const f=fixture();f.missIcon();const cleanup=trackLinkIconSelection(f.e,f.event);
 const range={anchor:{path:[0,0],offset:1},focus:{path:[0,2],offset:3}};
 Transforms.select(f.e,range);f.selection.range=range;
 f.dispatch('mousemove',{clientX:130});f.dispatch('selectionchange');f.paint();
 assert.equal(f.writes,0);assert.deepEqual(f.e.selection,range);cleanup();
});

test('a native range that collapses on release is restored from the press and release points',()=>{
 const f=fixture();f.missIcon();
 const anchor={path:[0,0],offset:1},focus={path:[0,2],offset:3};
 f.setNativeCaret(anchor);
 const cleanup=trackLinkIconSelection(f.e,f.event);
 f.setNativeCaret(focus);
 f.dispatch('mousemove',{clientX:130});
 f.selection.range={anchor:focus,focus};
 f.dispatch('mouseup',{clientX:130});
 assert.deepEqual(f.e.selection,{anchor,focus});
 assert.equal(f.listeners.size,0);
 cleanup();
});

test('a stalled native drag highlights the pointer range before release and keeps following the mouse',()=>{
 const f=fixture();f.missIcon();
 const anchor={path:[0,0],offset:4}, first={path:[0,1,0],offset:2}, last={path:[0,1,0],offset:4};
 f.setNativeCaret(anchor);
 f.selection.range={anchor,focus:anchor};
 const cleanup=trackLinkIconSelection(f.e,f.event);
 f.setNativeCaret(first);
 f.dispatch('mousemove',{clientX:108});
 f.paint();
 assert.deepEqual(f.e.selection,{anchor,focus:first});
 assert.deepEqual(f.selection.range,f.e.selection);
 f.setNativeCaret(last);
 f.dispatch('mousemove',{clientX:124});
 assert.deepEqual(f.selection.range,{anchor,focus:last});
 f.dispatch('mouseup',{clientX:124});
 assert.deepEqual(f.e.selection,{anchor,focus:last});
 cleanup();
});

test('a partly selected inline code follows the pointer when native highlighting stalls',()=>{
 const f=fixture();f.missIcon();
 const anchor={path:[0,0],offset:4}, partial={path:[0,1,0],offset:2}, focus={path:[0,1,0],offset:5};
 f.setNativeCaret(anchor);
 const cleanup=trackLinkIconSelection(f.e,f.event);
 const doc=f.event.currentTarget.ownerDocument;
 const code={getClientRects:()=>[{left:90,right:140,top:10,bottom:30}]};
 doc.elementFromPoint=()=>({closest:selector=>selector==='[data-inline-code]'?code:null});
 f.selection.range={anchor,focus:partial};
 f.setNativeCaret(focus);
 f.dispatch('mousemove',{clientX:130});
 f.paint();
 assert.deepEqual(f.selection.range,{anchor,focus});
 cleanup();
});

test('a later claimed move cancels queued link corrections and releases references',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);
 f.dispatch('mousemove');assert.equal(f.frames.size,1);
 f.dispatch('mousemove',{defaultPrevented:true});f.paint();
 assert.equal(f.writes,0);assert.equal(f.listeners.size,0);assert.equal(Editor.pointRefs(f.e).size,0);cleanup();
});

test('read-only transitions and detached editors cancel an active tracker',()=>{
 for(const detached of [false,true]){
  const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');
  if(detached)f.e.host.isConnected=false;else f.e.wysimark.readOnly=true;
  f.dispatch('mousemove');f.paint();assert.equal(f.writes,0);assert.equal(f.listeners.size,0);assert.equal(Editor.pointRefs(f.e).size,0);cleanup();
 }
});

test('a queued frame observes read-only changes without waiting for another move',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);f.dispatch('mousemove');
 f.e.wysimark.readOnly=true;f.paint();
 assert.equal(f.writes,0);assert.equal(f.listeners.size,0);assert.equal(Editor.pointRefs(f.e).size,0);cleanup();
});

test('synchronous selection notifications do not reenter a correction',()=>{
 const f=fixture(),cleanup=trackLinkIconSelection(f.e,f.event);
 const set=f.selection.setBaseAndExtent;
 f.selection.setBaseAndExtent=function(...args){f.dispatch('selectionchange');set.apply(this,args)};
 f.dispatch('mousemove');f.dispatch('selectionchange');f.paint();
 assert.equal(f.writes,1);cleanup();assert.equal(f.listeners.size,0);
});

test('crossing a media border claims the move before native selection can replace the block range',()=>{
 const f=fixture();f.missIcon();
 const anchor={path:[0,0],offset:2};f.setNativeCaret(anchor);Transforms.select(f.e,anchor);
 f.e.children.push({type:'image-block',url:'diagram.excalidraw.md',children:[{text:''}]},{type:'paragraph',children:[{text:'after'}]});
 f.e.isVoid=n=>n.type==='image-block';
 const doc=f.event.currentTarget.ownerDocument,originalHit=doc.elementFromPoint;
 const originalNode=reactEditor.toSlateNode,originalPath=reactEditor.findPath;
 const media={closest:()=>media};let overMedia=false;
 doc.elementFromPoint=()=>overMedia?{closest:selector=>selector.includes('data-blo-drawing')?media:null}:originalHit();
 reactEditor.toSlateNode=(e,el)=>el===media?e.children[1]:originalNode(e,el);
 reactEditor.findPath=(e,node)=>node===e.children[1]?[1]:originalPath(e,node);
 const cleanup=trackLinkIconSelection(f.e,f.event);
 try{
  let blocked=false;
  f.dispatch('dragstart',{preventDefault(){blocked=true},stopPropagation(){}});
  assert.equal(blocked,false); // native text dragging has not been taken over
  overMedia=true;
  for(let i=0;i<4;i++){
   let prevented=false;
   f.dispatch('mousemove',{clientY:40+i,preventDefault(){prevented=true}});
   assert.equal(prevented,true);
   assert.deepEqual(f.e.selection,{anchor,focus:Editor.start(f.e,[2])});
   assert.equal(f.frames.size,0);
  }
  f.dispatch('dragstart',{preventDefault(){blocked=true},stopPropagation(){}});
  assert.equal(blocked,true); // extending the corrected range must not turn into native drag/drop
  overMedia=false;let prevented=false;
  f.dispatch('mousemove',{clientY:90,preventDefault(){prevented=true}});
  assert.equal(prevented,true);
  assert.deepEqual(f.e.selection,{anchor,focus:anchor});
 }finally{cleanup();reactEditor.toSlateNode=originalNode;reactEditor.findPath=originalPath}
});
