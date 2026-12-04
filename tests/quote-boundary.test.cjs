const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Node,Range,Transforms}=require('slate');
const {withHistory}=require('slate-history');

const loaded=new Module('quote-boundary.cjs');
loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {BlockQuotePlugin} from './src/wysimark/block-quote-plugin';
 import {AtomicDeletePlugin} from './src/wysimark/atomic-delete-plugin';
 import {NormalizeAfterDeletePlugin} from './src/wysimark/normalize-after-delete-plugin';
 export const withQuotes=createWithSink([ConvertElementPlugin.fn,BlockQuotePlugin.fn,AtomicDeletePlugin.fn,NormalizeAfterDeletePlugin.fn]);
 export {handleLinkKey} from './src/wysimark/anchor-plugin/link-keyboard';
 export {quoteContentIndent} from './src/blocks/model';
 `,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-history','slate-react'],write:false}).outputFiles[0].text,'quote-boundary.cjs');
const {withQuotes,handleLinkKey}=loaded.exports;
const paragraph=text=>({type:'paragraph',children:[{text}]});
const quote=(...children)=>({type:'block-quote',children});
const link=()=>({type:'anchor',href:'https://example.com',title:'Example',children:[{text:'Example',bold:true}]});
const linkedParagraph=()=>({type:'paragraph',children:[{text:''},link(),{text:''}]});
function fixture(children,point){
 const base=withHistory(createEditor());
 base.isInline=node=>node.type==='anchor';
 const editor=withQuotes(base,{});
 editor.convertElement.addConvertElementType('paragraph');
 editor.wysimark={readOnly:false};
 editor.children=children;
 Transforms.select(editor,point);
 return editor;
}
function backspace(editor){
 if(handleLinkKey(editor,'Backspace'))return;
 if(editor.selection&&Range.isExpanded(editor.selection))editor.deleteFragment({direction:'backward'});
 else editor.deleteBackward('character');
}

test('quote borders follow the shared content indentation without modifying stored depths',()=>{
 const {quoteContentIndent}=loaded.exports;
 for(const type of ['ordered-list-item','unordered-list-item','task-list-item','paragraph']){
  const child={type,...(type==='paragraph'?{__blockDepth:2}:{depth:2}),children:[{text:'content'}]},node=quote(child),before=structuredClone(node);
  assert.equal(quoteContentIndent(node),2);assert.equal(quoteContentIndent(quote(node)),2);assert.deepEqual(node,before);
  assert.equal(quoteContentIndent(quote(child,{...child,depth:3,__blockDepth:3})),2);
  assert.equal(quoteContentIndent({...node,children:[{...child,depth:1,__blockDepth:1}]}),1);
 }
 assert.equal(quoteContentIndent(quote()),0);
});

for(const insideLink of [false,true]){
 test(`first Backspace removes quote at ${insideLink?'link start':'empty boundary'} without changing text`,()=>{
  const content=linkedParagraph();
  const editor=fixture([paragraph('Previous!'),quote(content)],{path:insideLink?[1,0,1,0]:[1,0,0],offset:0});
  const before=structuredClone(editor.children),selection=structuredClone(editor.selection);
  backspace(editor);
  assert.deepEqual(editor.children,[before[0],content]);
  assert.equal(Node.string(editor.children[0]),'Previous!');
  assert.equal(editor.selection.anchor.offset,0);
  const after=structuredClone(editor.children);
  editor.undo();assert.deepEqual(editor.children,before);assert.deepEqual(editor.selection,selection);
  editor.redo();assert.deepEqual(editor.children,after);
 });
}

test('next Backspace merges the unquoted link without deleting the previous last character',()=>{
 const editor=fixture([paragraph('Previous!'),quote(linkedParagraph())],{path:[1,0,0],offset:0});
 backspace(editor);backspace(editor);
 assert.equal(editor.children.length,1);
 assert.equal(editor.children[0].type,'paragraph');
 assert.equal(Node.string(editor.children[0]),'Previous!Example');
 assert.deepEqual(editor.children[0].children.find(node=>node.type==='anchor'),link());
});

test('only the first paragraph leaves a multi-paragraph quote',()=>{
 const content=linkedParagraph(),following=paragraph('Still quoted');
 const editor=fixture([paragraph('Previous!'),quote(content,following)],{path:[1,0,0],offset:0});
 backspace(editor);
 assert.deepEqual(editor.children,[paragraph('Previous!'),content,quote(following)]);
});

test('nested quote loses one level per Backspace',()=>{
 const content=linkedParagraph();
 const editor=fixture([quote(quote(content))],{path:[0,0,0,0],offset:0});
 backspace(editor);assert.deepEqual(editor.children,[quote(content)]);
 backspace(editor);assert.deepEqual(editor.children,[content]);
});

test('plain text and empty quote also leave the quote on first Backspace',()=>{
 for(const text of ['Text','']){
  const content=paragraph(text),editor=fixture([quote(content)],{path:[0,0,0],offset:0});
  backspace(editor);assert.deepEqual(editor.children,[content]);
 }
});

test('Backspace lifts the empty line created by Enter at the end of a quote',()=>{
 const first=paragraph('Still quoted'),following=paragraph('Following'),editor=fixture([{...quote(first),__blockDepth:2},following],{path:[0,0,0],offset:12});
 editor.insertBreak();
 const before=structuredClone(editor.children),selection=structuredClone(editor.selection);
 backspace(editor);
 const after=[{...quote(first),__blockDepth:2},{...paragraph(''),__blockDepth:2},following];
 assert.deepEqual(editor.children,after);
 assert.deepEqual(editor.selection.anchor,{path:[1,0],offset:0});
 editor.undo();assert.deepEqual(editor.children,before);assert.deepEqual(editor.selection,selection);
 editor.redo();assert.deepEqual(editor.children,after);
});

test('normal deletion within a link keeps its quote and metadata',()=>{
 const editor=fixture([quote(linkedParagraph())],{path:[0,0,1,0],offset:3});
 backspace(editor);
 assert.equal(editor.children[0].type,'block-quote');
 assert.equal(editor.children[0].children[0].children[1].href,'https://example.com');
 assert.equal(Node.string(editor.children[0]),'Exmple');
});

test('Backspace selects a link later in quoted text without changing the quote',()=>{
 const editor=fixture([quote({...linkedParagraph(),children:[{text:'Before。'},link(),{text:''}]})],{path:[0,0,1,0],offset:0});
 const before=structuredClone(editor.children);
 backspace(editor);
 assert.deepEqual(editor.children,before);
 assert.deepEqual(editor.selection,{anchor:{path:[0,0,0],offset:7},focus:{path:[0,0,2],offset:0}});
});

test('later quoted paragraphs strip their quote bar on first Backspace and merge on second Backspace',()=>{
 const editor=fixture([quote(paragraph('First!'),linkedParagraph())],{path:[0,1,0],offset:0});
 backspace(editor);
 assert.equal(editor.children.length,2);
 assert.equal(editor.children[0].type,'block-quote');
 assert.equal(Node.string(editor.children[0]),'First!');
 assert.equal(editor.children[1].type,'paragraph');
 assert.equal(Node.string(editor.children[1]),'Example');
 backspace(editor);
 assert.equal(editor.children[0].type,'block-quote');
 assert.equal(editor.children[0].children.length,1);
 assert.equal(Node.string(editor.children[0]),'First!Example');
});

test('expanded selection deletes text without removing the quote',()=>{
 const editor=fixture([quote(paragraph('Example'))],{path:[0,0,0],offset:0});
 Transforms.select(editor,{anchor:{path:[0,0,0],offset:0},focus:{path:[0,0,0],offset:2}});
 backspace(editor);
 assert.deepEqual(editor.children,[quote(paragraph('ample'))]);
});

test('a preceding inline image is content, not an empty link boundary',()=>{
 const editor=fixture([quote({type:'paragraph',children:[
  {text:''},{type:'image-inline',url:'photo.png',children:[{text:''}]},{text:''},link(),{text:''},
 ]})],{path:[0,0,3,0],offset:0});
 const isInline=editor.isInline;
 editor.isInline=node=>node.type==='image-inline'||isInline(node);
 editor.isVoid=node=>node.type==='image-inline';
 backspace(editor);
 assert.equal(editor.children[0].type,'block-quote');
});
