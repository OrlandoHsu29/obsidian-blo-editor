const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild'),Module=require('node:module');
const {createEditor,Editor,Node,Transforms}=require('slate'),{withHistory,HistoryEditor}=require('slate-history');
const loaded=new Module('math-selection.cjs');loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
import {createWithSink} from './src/wysimark/sink/editor';
import {MathPlugin} from './src/wysimark/math-plugin';
export {canInsertMath} from './src/wysimark/math-plugin';
export const withMath=createWithSink([MathPlugin.fn]);
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-react','slate-history','react','react-dom'],write:false}).outputFiles[0].text,'math-selection.cjs');
const formula=latex=>({type:'math-inline',latex,children:[{text:''}]});
function fixture(){const e=withHistory(createEditor());e.wysimark={readOnly:false};loaded.exports.withMath(e,{});e.children=[{type:'paragraph',children:[{text:'pre '},formula('a+b'),{text:' tail'},formula('c^2'),{text:' end'}]}];Editor.normalize(e,{force:true});e.history.undos=[];return e}
for(const backward of[false,true])test(`formula and neighboring text merge without losing LaTeX (${backward?'backward':'forward'})`,()=>{
 const e=fixture(),start={path:[0,0],offset:2},end={path:[0,2],offset:3};Transforms.select(e,backward?{anchor:end,focus:start}:{anchor:start,focus:end});
 const before=structuredClone(e.children);assert.equal(e.math.insertInline(),true);
 const maths=[...Editor.nodes(e,{at:[],match:n=>n.type==='math-inline'})].map(([n])=>n.latex);assert.deepEqual(maths,['e a+b ta','c^2']);
 const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);e.redo();assert.deepEqual(e.children,after);
});
test('text converted beside an unselected formula remains a separate formula',()=>{
 const e=fixture();Transforms.select(e,{anchor:{path:[0,2],offset:1},focus:{path:[0,2],offset:5}});e.math.insertInline();
 assert.deepEqual([...Editor.nodes(e,{at:[],match:n=>n.type==='math-inline'})].map(([n])=>n.latex),['a+b','tail','c^2']);
});
for(const mode of ['clicked','forward','backward'])test(`toggling one ${mode} formula restores its exact LaTeX as plain text`,()=>{
 const e=fixture(),start=Editor.end(e,[0,0]),end=Editor.start(e,[0,2]);
 Transforms.select(e,mode==='clicked'?Editor.start(e,[0,1]):mode==='backward'?{anchor:end,focus:start}:{anchor:start,focus:end});
 const before=structuredClone(e.children),selection=structuredClone(e.selection);
 assert.equal(e.math.insertInline(),true);
 assert.deepEqual(e.children[0].children,[{text:'pre a+b tail'},formula('c^2'),{text:' end'}]);
 const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);e.redo();assert.deepEqual(e.children,after);
});
test('multiple selected formulas retain every source when combined',()=>{
 const e=fixture();Transforms.select(e,{anchor:{path:[0,0],offset:4},focus:{path:[0,4],offset:0}});e.math.insertInline();
 assert.deepEqual([...Editor.nodes(e,{at:[],match:n=>n.type==='math-inline'})].map(([n])=>n.latex),['a+b tailc^2']);
});

const title=(level,children)=>({type:'heading',level,children});
test('the math command and inline insertion cannot create formulas in main headings',()=>{
 for(const level of [1,2,3,4,6]){
  const e=fixture();e.children=[title(level,[{text:'Title '}])];Transforms.select(e,Editor.end(e,[0]));
  assert.equal(loaded.exports.canInsertMath(e),false);assert.equal(e.math.insertInline(),false);
  Transforms.insertNodes(e,formula('x^2'),{at:[0,1]});
  assert.deepEqual(e.children,[title(level,[{text:'Title x^2'}])]);
 }
});

test('H5 subtitles allow the math command and inline formula nodes',()=>{
 const e=fixture();e.children=[title(5,[{text:'Title '}])];Transforms.select(e,Editor.end(e,[0]));
 assert.equal(loaded.exports.canInsertMath(e),true);
 assert.equal(e.math.insertInline(),true);
 assert.deepEqual([...Editor.nodes(e,{at:[],match:n=>n.type==='math-inline',voids:true})].map(([n])=>n.latex),['']);
 const h=fixture();h.children=[title(5,[{text:'Title '}])];Transforms.select(h,Editor.end(h,[0]));
 Transforms.insertNodes(h,formula('x^2'),{at:[0,1]});
 assert.deepEqual([...Editor.nodes(h,{at:[],match:n=>n.type==='math-inline',voids:true})].map(([n])=>n.latex),['x^2']);
 assert.equal(Node.string(h.children[0]),'Title ');
});

test('pasted headings and fragments inside headings keep the source as text while body formulas remain',()=>{
 const e=fixture();e.children=[title(2,[{text:'Title '}])];
 Transforms.select(e,Editor.end(e,[0]));
 e.insertFragment([{type:'paragraph',children:[formula('first')]}]);
 assert.equal(Node.string(e.children[0]),'Title first');
 Transforms.insertNodes(e,[title(3,[formula('second')]),{type:'paragraph',children:[formula('body')]}],{at:[1]});
 assert.equal(Node.string(e.children[1]),'second');
 assert.deepEqual([...Editor.nodes(e,{at:[],match:n=>n.type==='math-inline',voids:true})].map(([n])=>n.latex),['body']);
});

test('conversion to a heading restores formula text and undo restores formula nodes',()=>{
 const e=fixture();Transforms.select(e,Editor.start(e,[0,1]));
 const before=structuredClone(e.children);
 HistoryEditor.withNewBatch(e,()=>Transforms.setNodes(e,{type:'heading',level:2},{at:[0]}));
 assert.equal(Node.string(e.children[0]),'pre a+b tailc^2 end');
 assert.equal(e.children[0].children.some(n=>n.type==='math-inline'),false);
 e.undo();assert.deepEqual(e.children,before);
});

test('existing formulas survive document load and ordinary edits to legacy headings',()=>{
 const e=fixture();
 HistoryEditor.withoutSaving(e,()=>Transforms.insertNodes(e,title(2,[formula('legacy')]),{at:[0]}));
 Transforms.select(e,Editor.end(e,[0]));e.insertText(' tail');
 assert.equal(e.children[0].children.find(n=>n.type==='math-inline').latex,'legacy');
 assert.equal(loaded.exports.canInsertMath(e),false);
});

 test('formula menu switches an inline formula to its own block and can switch it back',()=>{
 const e=fixture();
 e.children=[{type:'paragraph',children:[{text:''},formula('a+b'),{text:''}]}];
 Transforms.select(e,Editor.start(e,[0,1]));
 const before=structuredClone(e.children);
 assert(e.math.insertBlock());
 assert.deepEqual(e.children.map(node=>[node.type,node.latex]),[['math-block','a+b']]);
 assert(e.math.insertInline(true));
 assert.deepEqual(e.children,before);
 e.undo();
 assert.deepEqual(e.children.map(node=>[node.type,node.latex]),[['math-block','a+b']]);
 e.undo();
 assert.deepEqual(e.children,before);
});

test('inline math input drag stays inside the input, clamps right/left edges, and tracks X when dragging above/below',()=>{
 const dragMod=new Module('math-input-drag.cjs');
 dragMod._compile(buildSync({entryPoints:['src/wysimark/math-plugin/input-drag.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,'math-input-drag.cjs');
 const {offsetAtTextX,inputOffsetAtPointerX,startMathInputDrag}=dragMod.exports;

 // Fixed-width 10px/char measurer to verify exact X mapping.
 const measure=s=>s.length*10;
 assert.equal(offsetAtTextX('3.35\\,\\text{V}',0,measure),0);
 assert.equal(offsetAtTextX('3.35\\,\\text{V}',42,measure),4);
 assert.equal(offsetAtTextX('3.35\\,\\text{V}',46,measure),5);
 assert.equal(offsetAtTextX('3.35\\,\\text{V}',999,measure),14);

 // Simulated <input> at left=100, right=260, borderLeft=1, paddingLeft=6 (text starts at x=107).
 const listeners=new Map(),winListeners=new Map(),classes=new Set(),timers=[];
 const doc={
  activeElement:null,
  documentElement:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},
  createElement:()=>({getContext:()=>({font:'',measureText:s=>({width:s.length*10})})}),
  addEventListener(type,fn){listeners.set(type,fn)},
  removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type)},
 };
 const win={
  getComputedStyle:()=>({font:'14px monospace',borderLeftWidth:'1px',paddingLeft:'6px',letterSpacing:'0px'}),
  addEventListener(type,fn){winListeners.set(type,fn)},
  removeEventListener(type,fn){if(winListeners.get(type)===fn)winListeners.delete(type)},
  setTimeout(fn){timers.push(fn);return timers.length},
 };
 doc.defaultView=win;
 const input={
  tagName:'INPUT',isConnected:true,value:'3.35\\,\\text{V}',scrollLeft:0,scrollWidth:200,
  selectionStart:0,selectionEnd:0,selectionDirection:'forward',ownerDocument:doc,
  getBoundingClientRect:()=>({left:100,right:260,top:50,bottom:76}),
  focus(){doc.activeElement=input},
  setSelectionRange(start,end,dir){input.selectionStart=start;input.selectionEnd=end;input.selectionDirection=dir},
 };

 assert.equal(inputOffsetAtPointerX(input,50),0);
 assert.equal(inputOffsetAtPointerX(input,320),14);
 assert.equal(inputOffsetAtPointerX(input,147),4); // 107 + 40 = char 4

 // Start drag at char 4 (x=147).
 let prevented=false,stopped=false;
 startMathInputDrag(input,{button:0,detail:1,shiftKey:false,clientX:147,preventDefault(){prevented=true},stopPropagation(){stopped=true}});
 assert.equal(prevented,true);assert.equal(stopped,true);
 assert.equal(classes.has('blo-math-input-dragging'),true);
 assert.deepEqual([input.selectionStart,input.selectionEnd],[4,4]);

 // Outer selectstart is blocked while dragging; selectstart on the input itself passes through.
 let outerSelectBlocked=false,innerSelectBlocked=false;
 listeners.get('selectstart')({target:{},preventDefault(){outerSelectBlocked=true},stopImmediatePropagation(){}});
 listeners.get('selectstart')({target:input,preventDefault(){innerSelectBlocked=true},stopImmediatePropagation(){}});
 assert.equal(outerSelectBlocked,true);
 assert.equal(innerSelectBlocked,false);

 // 1. Drag above the input box (clientY=10 < top=50) at x=187 (char 8): tracks X only!
 let movePrevented=false,moveStopped=false,moveImmediateStopped=false;
 listeners.get('mousemove')({buttons:1,clientX:187,clientY:10,preventDefault(){movePrevented=true},stopPropagation(){moveStopped=true},stopImmediatePropagation(){moveImmediateStopped=true}});
 assert.equal(movePrevented,true);assert.equal(moveStopped,true);assert.equal(moveImmediateStopped,true);
 assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[4,8,'forward']);

 // 2. Drag past the right edge (clientX=360 > right=260): clamps to end of input (14).
 listeners.get('mousemove')({buttons:1,clientX:360,clientY:60,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[4,14,'forward']);
 assert.equal(input.scrollLeft,200);

 // 3. Drag past the left edge (clientX=40 < left=100): clamps to start (0) backwards.
 listeners.get('mousemove')({buttons:1,clientX:40,clientY:60,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[0,4,'backward']);
 assert.equal(input.scrollLeft,0);

 // 4. Mouseup cleans up drag listeners, removes dragging class, and suppresses the synthetic click.
 listeners.get('mouseup')({target:{}});
 assert.equal(classes.has('blo-math-input-dragging'),false);
 assert.equal(winListeners.size,0);
 assert.equal(typeof listeners.get('click'),'function');
 let clickSwallowed=false;
 listeners.get('click')({preventDefault(){clickSwallowed=true},stopPropagation(){},stopImmediatePropagation(){}});
 assert.equal(clickSwallowed,true);
 assert.equal(listeners.size,0);

 // 5. Double-click selects word ("text" = 7..11) and dragging right clamps to end (14).
 startMathInputDrag(input,{button:0,detail:2,shiftKey:false,clientX:197,preventDefault(){},stopPropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd],[7,11]);
 listeners.get('mousemove')({buttons:1,clientX:360,clientY:60,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[7,14,'forward']);
 listeners.get('mouseup')({target:input});
 while(timers.length)timers.shift()();
 assert.equal(listeners.size,0);

 // 6. Triple-click selects all (0..14) and stays all-selected when dragged outside.
 startMathInputDrag(input,{button:0,detail:3,shiftKey:false,clientX:147,preventDefault(){},stopPropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd],[0,14]);
 listeners.get('mousemove')({buttons:1,clientX:40,clientY:10,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
 assert.deepEqual([input.selectionStart,input.selectionEnd],[0,14]);
 listeners.get('mouseup')({target:input});
 while(timers.length)timers.shift()();
 assert.equal(listeners.size,0);
});

test('trackLinkIconSelection ignores mousedown inside math input controls',()=>{
 const anchorMod=new Module('anchor-pointer.cjs');
 anchorMod.require=id=>id==='obsidian'?{getLanguage:()=>'en'}:require(id);
 anchorMod._compile(buildSync({entryPoints:['src/wysimark/anchor-plugin/pointer-selection.ts'],bundle:true,platform:'node',format:'cjs',external:['obsidian','react','react-dom','slate','slate-react','slate-history'],write:false}).outputFiles[0].text,'anchor-pointer.cjs');
 const {trackLinkIconSelection}=anchorMod.exports;

 const added=[];
 const doc={
  defaultView:{},
  addEventListener:(type,fn)=>added.push([type,fn]),
  removeEventListener(){},
  getSelection:()=>null,
  elementFromPoint:()=>null,
  caretRangeFromPoint:()=>null,
 };
 const host={ownerDocument:doc,contains:()=>true};
 const editor={wysimark:{readOnly:false}};
 const inputTarget={closest:sel=>sel.includes('input')?{}:null};
 const cleanup=trackLinkIconSelection(editor,{
  defaultPrevented:false,button:0,detail:1,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,
  clientX:150,clientY:60,currentTarget:host,target:inputTarget,
 });
 assert.equal(cleanup,undefined);
 assert.equal(added.length,0);
});
