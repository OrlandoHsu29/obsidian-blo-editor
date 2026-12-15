const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor}=require('slate');

function renderCallout({readOnly=false,focused=false,selectionInside=false}={}){
 const editor=createEditor();
 const callout={
  type:'block-quote',
  children:[
   {type:'paragraph',children:[{text:'[!warning] 疑问点'}]},
   {type:'paragraph',children:[{text:'这个表要怎么解读？'}]},
  ],
 };
 editor.children=[{type:'paragraph',children:[{text:'before'}]},callout];
 editor.selection=Editor.range(editor,[0]);
 let focusCount=0;
 const loaded=new Module('block-quote-plugin.cjs');
 loaded.require=id=>{
  if(id==='slate-react')return {
   useSlateStatic:()=>editor,
   useReadOnly:()=>readOnly,
   ReactEditor:{findPath:()=>[1],focus:()=>{focusCount++}},
  };
  if(id==='../entry/use-editor-focused')return {useEditorFocused:()=>focused};
  if(id==='../sink')return {
   createHotkeyHandler:()=>()=>false,
   createPlugin:fn=>({fn}),
   useIsElementSelectionInside:()=>selectionInside,
  };
  if(id==='./styles')return {
   $BlockQuote:'blockquote',
   $Callout:'callout-card',
   $CalloutBody:'callout-body',
   $CalloutFoldIcon:'callout-fold',
   $CalloutIcon:'callout-icon',
   $CalloutTitle:'callout-title',
   $CalloutTitleText:'callout-title-text',
  };
  if(id==='obsidian')return {getLanguage:()=>'zh'};
  return require(id);
 };
 loaded._compile(buildSync({
  entryPoints:['src/wysimark/block-quote-plugin/index.tsx'],
  bundle:true,
  platform:'node',
  format:'cjs',
  jsx:'automatic',
  external:['../entry/use-editor-focused','../sink','./styles','react','react/*','slate','slate-react','obsidian'],
  write:false,
 }).outputFiles[0].text,'block-quote-plugin.cjs');
 const plugin=loaded.exports.BlockQuotePlugin.fn(editor,{});
 const wrapped=plugin.editableProps.renderElement({element:callout,attributes:{},children:'children'});
 const tree=wrapped.type(wrapped.props);
 return {editor,tree,get focusCount(){return focusCount}};
}

test('read-only and presentation modes render styled callouts even when the caret stayed inside',()=>{
 const {tree,editor,focusCount}=renderCallout({readOnly:true,focused:true,selectionInside:true});
 assert.equal(tree.type,'callout-card');
 assert.equal(tree.props['data-callout'],'warning');
 const before=structuredClone(editor.selection);
 let prevented=false;
 tree.props.onMouseDown({target:{},preventDefault(){prevented=true}});
 assert.equal(prevented,false);
 assert.deepEqual(editor.selection,before);
 assert.equal(focusCount,0);
});

test('edit mode reveals callout source while focused inside and renders the card once unfocused',()=>{
 const editing=renderCallout({readOnly:false,focused:true,selectionInside:true});
 assert.equal(editing.tree.type,'blockquote');
 const rendered=renderCallout({readOnly:false,focused:false,selectionInside:true});
 assert.equal(rendered.tree.type,'callout-card');
 assert.equal(rendered.tree.props['data-callout'],'warning');
});
