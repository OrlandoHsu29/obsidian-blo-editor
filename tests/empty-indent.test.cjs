const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Node,Transforms}=require('slate');
const {withHistory}=require('slate-history');
const loaded=new Module('empty-indent.cjs');
loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {BlockStructurePlugin} from './src/blocks/plugin';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {InlineCodePlugin} from './src/wysimark/inline-code-plugin';
 import {HeadingPlugin} from './src/wysimark/heading-plugin';
 import {CodeBlockPlugin} from './src/wysimark/code-block-plugin';
 import {TablePlugin} from './src/wysimark/table-plugin';
 import {TrailingBlockPlugin} from './src/wysimark/trailing-block-plugin';
 import {ListPlugin} from './src/wysimark/list-plugin';
 import {AtomicDeletePlugin} from './src/wysimark/atomic-delete-plugin';
 import {NormalizeAfterDeletePlugin} from './src/wysimark/normalize-after-delete-plugin';
 import {CollapsibleParagraphPlugin} from './src/wysimark/collapsible-paragraph-plugin';
 import {BlockQuotePlugin} from './src/wysimark/block-quote-plugin';
 export const withBlocks=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,InlineCodePlugin.fn,HeadingPlugin.fn,CodeBlockPlugin.fn,TablePlugin.fn,TrailingBlockPlugin.fn,BlockQuotePlugin.fn,ListPlugin.fn,AtomicDeletePlugin.fn,NormalizeAfterDeletePlugin.fn,CollapsibleParagraphPlugin.fn]);
 export {blockDepth} from './src/blocks/model';
 export {sharedQuoteIndent} from './src/blocks/quote-indent';
 export {isWholeBlockSelected} from './src/blocks/selection';
 export {parse,serialize} from './src/wysimark/convert';
 export {createPasteMarkdownMethods} from './src/wysimark/paste-markdown-plugin/methods';
 export {normalizePastedLatex} from './src/wysimark/paste-markdown-plugin/latex-delimiters';
 export {selectWholeTableDrag,tableCellSelection} from './src/wysimark/table-plugin/cell-selection';
 export {mixedRangeCoversTable} from './src/wysimark/table-plugin/mixed-selection';
 export {moveTextSelection} from './src/blocks/text-drag';
 `,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-history','slate-react','react','react-dom'],write:false}).outputFiles[0].text,'empty-indent.cjs');
const {withBlocks,blockDepth,sharedQuoteIndent,isWholeBlockSelected,parse,serialize,createPasteMarkdownMethods,normalizePastedLatex,selectWholeTableDrag,tableCellSelection,mixedRangeCoversTable,moveTextSelection}=loaded.exports;
const p=(text='',depth=0)=>({type:'paragraph',__blockDepth:depth,children:[{text}]});
function fixture(nodes){const e=withHistory(createEditor());e.wysimark={readOnly:false};withBlocks(e,{});e.children=nodes;Editor.normalize(e,{force:true});e.history.undos=[];Transforms.select(e,Editor.end(e,[0]));return e}
function tab(e){let prevented=false;const handled=e.sink.plugins[0].editableProps.onKeyDown({key:'Tab',nativeEvent:{},preventDefault(){prevented=true},stopPropagation(){}});assert(handled&&prevented)}
function shiftTab(e){let prevented=false;const handled=e.sink.plugins[0].editableProps.onKeyDown({key:'Tab',shiftKey:true,nativeEvent:{},preventDefault(){prevented=true},stopPropagation(){}});assert(handled&&prevented)}

test('empty quotations can be opened and serialized alongside Blo block metadata',()=>{
 const source='<!-- wysimark-block:v1 %7B%22depth%22%3A0%7D -->\n\n>\n\n<!-- wysimark-block:v1 %7B%22depth%22%3A0%7D -->\n\nFollowing\n';
 const e=fixture(parse(source));
 assert.equal(e.children[0].children[0].type,'paragraph');
 assert.equal(serialize(e.children),source);
});

test('normalization repairs a quote left with a bare text leaf',()=>{
 const e=fixture([{type:'block-quote',children:[{text:''}]},p('Following')]);
 assert.deepEqual(e.children[0].children,[{type:'paragraph',children:[{text:''}]}]);
 assert.match(serialize(e.children),/^>/m);
});

test('pasted LaTeX retains display and inline formulas alongside prose and lists',()=>{
 const latex=String.raw`f_{WS}=\text{每秒帧数}=\text{每秒采样点数}=f_s`;
 for(const [fromHtml,separator] of [[false,'\n'],[true,'  \n'],[true,'\n\n']]){
  const e=fixture([p()]);
  const isInline=e.isInline;
  e.isInline=node=>node.type==='math-inline'||isInline(node);
  const markdown=['所以：','','\\[',latex,'\\]','','举例：48 kHz 采样率时：','','- WS 频率 = \\(f_s\\)'].join(separator);
  createPasteMarkdownMethods(e).pasteMarkdown(markdown,fromHtml);
  const formulas=[...Node.elements(e)].map(([node])=>node).filter(node=>node.type==='math-block'||node.type==='math-inline');
  assert.deepEqual(formulas.map(node=>[node.type,node.latex]),[['math-block',latex],['math-inline','f_s']], normalizePastedLatex(markdown));
  assert.match(Node.string(e),/所以：.*举例：.*WS 频率/s);
 }
});

test('a display formula copied inside a list is pasted as a separate block between its list items',()=>{
 const e=fixture([p()]);
 const isInline=e.isInline;
 e.isInline=node=>node.type==='math-inline'||isInline(node);
 const latex=String.raw`BCLK=f_s\times\text{声道数}`;
 createPasteMarkdownMethods(e).pasteMarkdown([
  '- **BCLK 是逐位传输时钟：**','','  $$','  '+latex,'  $$','','- PDM 说明',
 ].join('\n'),true);
 const blocks=e.children.filter(node=>!node.__collapsible);
 assert.deepEqual(blocks.map(node=>node.type),['unordered-list-item','math-block','unordered-list-item']);
 assert.equal(Node.string(blocks[0]),'BCLK 是逐位传输时钟：');
 assert.equal(blocks[1].latex,latex);
 assert.equal(Node.string(blocks[2]),'PDM 说明');
 assert.match(serialize(e.children),/\n\n\$\$\nBCLK=.*\n\$\$\n\n- PDM 说明/);
});

test('pasting a display formula at the end of an existing list row places it outside that item',()=>{
 const e=fixture(parse('- A list item'));
 const isInline=e.isInline;
 e.isInline=node=>node.type==='math-inline'||isInline(node);
 createPasteMarkdownMethods(e).pasteMarkdown('$$\nf_s\n$$',true);
 assert.equal(e.children[0].type,'unordered-list-item');
 assert.equal(Node.string(e.children[0]),'A list item');
 assert.equal(e.children[1].type,'math-block');
 assert.equal(e.children[1].latex,'f_s');
 assert.equal(serialize(e.children),'- A list item\n\n$$\nf_s\n$$');
});

test('pasted delimiters respect Markdown containers and preserve literal code and existing math',()=>{
 const fenced=['~~~tex','\\[xyz\\]','~~~'].join('\n');
 const inline='`\\(example\\)`';
 const existing='$x+\\(y\\)$';
 const quote=['> \\[','>','> ax+b','> \\]'].join('\n');
 const document=[fenced,inline,existing,quote,'\\(p\\)\\(q\\)'].join('\n\n');
 const normalized=normalizePastedLatex(document);
 for(const source of [fenced,inline,existing]) assert(normalized.includes(source));
 assert(normalized.includes('> $$\n> ax+b\n> $$'));
 assert(normalized.endsWith('$p$ $q$'));
});

test('Tab and Shift+Tab inside an ordinary quote follow per-line indent, subtree propagation, and minimum-indent normalization',()=>{
 const e=fixture(parse('> first\n>\n> second\n>\n> third'));
 const quote=()=>e.children[0];
 const absDepths=()=>quote().children.map(node=>blockDepth(quote())+(node.__quoteIndent??0));

 // 1. Tab on line 2 indents ONLY line 2; quote bar stays at 0.
 Transforms.select(e,Editor.start(e,[0,1]));
 tab(e);
 assert.equal(blockDepth(quote()),0);
 assert.deepEqual(absDepths(),[0,1,0]);

 // 2. Tab twice on line 3 -> [0, 1, 2], quote bar still at 0.
 Transforms.select(e,Editor.start(e,[0,2]));
 tab(e);tab(e);
 assert.equal(blockDepth(quote()),0);
 assert.deepEqual(absDepths(),[0,1,2]);

 // 3. Tab on line 1 (parent of lines 2 and 3) propagates to subtree -> [1, 2, 3],
 //    so quote bar automatically follows min=1 (Q=1, relative=[0, 1, 2]).
 Transforms.select(e,Editor.start(e,[0,0]));
 tab(e);
 assert.equal(blockDepth(quote()),1);
 assert.deepEqual(quote().children.map(n=>n.__quoteIndent??0),[0,1,2]);
 assert.deepEqual(absDepths(),[1,2,3]);

 // 4. Undo reverses the whole subtree indent in one step.
 e.undo();
 assert.equal(blockDepth(quote()),0);
 assert.deepEqual(absDepths(),[0,1,2]);
 e.redo();
 assert.equal(blockDepth(quote()),1);
 assert.deepEqual(absDepths(),[1,2,3]);

 // 5. Shift+Tab on a non-flush line (r > 0) outdents ONLY that line and its subtree;
 //    Shift+Tab on a flush line (r === 0) outdents the ENTIRE quote synchronously,
 //    preserving internal relative indents and external child alignment.
 const eq=fixture([
  {type:'block-quote',__blockDepth:2,children:[p('a'),{type:'paragraph',__quoteIndent:1,children:[{text:'b'}]},{type:'paragraph',__quoteIndent:2,children:[{text:'c'}]}]},
  p('ext-child',3),
 ]);
 // Non-flush line 2 (r=1) + its child line 3 (r=2) outdent together; quote stays at Q=2.
 Transforms.select(eq,Editor.start(eq,[0,1]));
 shiftTab(eq);
 assert.equal(blockDepth(eq.children[0]),2);
 assert.deepEqual(eq.children[0].children.map(n=>n.__quoteIndent??0),[0,0,1]);
 assert.equal(blockDepth(eq.children[1]),3);
 // Now line 2 is flush with the quote bar (r=0): Shift+Tab moves the WHOLE quote
 // back one level (Q: 2 -> 1), keeping internal relative indents [0, 0, 1] and moving ext-child (3 -> 2).
 shiftTab(eq);
 assert.equal(blockDepth(eq.children[0]),1);
 assert.deepEqual(eq.children[0].children.map(n=>n.__quoteIndent??0),[0,0,1]);
 assert.equal(blockDepth(eq.children[1]),2);
 // Another Shift+Tab on flush line 1 moves the whole quote to Q=0.
 Transforms.select(eq,Editor.start(eq,[0,0]));
 shiftTab(eq);
 assert.equal(blockDepth(eq.children[0]),0);
 assert.deepEqual(eq.children[0].children.map(n=>n.__quoteIndent??0),[0,0,1]);
 assert.equal(blockDepth(eq.children[1]),1);

 // 6. External child blocks below the quote follow delta-Q when quote depth changes.
 const ext=fixture([{type:'block-quote',children:[p('q1'),{type:'paragraph',__quoteIndent:1,children:[{text:'q2'}]}]},p('child',1),p('outside',0)]);
 Transforms.select(ext,Editor.start(ext,[0,0]));
 tab(ext);
 assert.equal(blockDepth(ext.children[0]),1);
 assert.equal(blockDepth(ext.children[1]),2);
 assert.equal(blockDepth(ext.children[2]),0);
});

test('Backspace at the start of any line inside an ordinary quote strips the quote bar first while preserving indent',()=>{
 const e=fixture([{type:'block-quote',__blockDepth:1,children:[
  p('first'),
  {type:'paragraph',__quoteIndent:1,children:[{text:'second'}]},
  {type:'paragraph',__quoteIndent:2,children:[{text:'third'}]},
 ]}]);
 const before=structuredClone(e.children);

 // 1st Backspace at start of middle line ("second", absDepth=2) removes ONLY
 // the quote bar, preserves __blockDepth=2, and re-normalizes the lower split quote to Q=3!
 const visible=()=>e.children.filter(n=>!n.__collapsible);
 Transforms.select(e,Editor.start(e,[0,1]));
 e.deleteBackward('character');
 assert.equal(visible().length,3);
 assert.equal(e.children[0].type,'block-quote');
 assert.equal(blockDepth(e.children[0]),1);
 assert.equal(Node.string(e.children[0]),'first');
 assert.equal(e.children[1].type,'paragraph');
 assert.equal(blockDepth(e.children[1]),2);
 assert.equal(e.children[1].__quoteIndent,undefined);
 assert.equal(Node.string(e.children[1]),'second');
 assert.equal(e.children[2].type,'block-quote');
 assert.equal(blockDepth(e.children[2]),3);
 assert.equal(e.children[2].children[0].__quoteIndent,undefined);
 assert.equal(Node.string(e.children[2]),'third');

 // Subsequent Backspaces step down indent (2 -> 1 -> 0), then merge onto the end of "first".
 e.deleteBackward('character');
 assert.equal(blockDepth(e.children[1]),1);
 e.deleteBackward('character');
 assert.equal(blockDepth(e.children[1]),0);
 e.deleteBackward('character');
 assert.equal(visible().length,2);
 assert.equal(Node.string(e.children[0]),'firstsecond');

 // Undo restores all four steps back to the original 3-line indented quote cleanly.
 e.undo();e.undo();e.undo();e.undo();
 assert.deepEqual(e.children,before);
});

test('pasting quoted content inside an ordinary quote keeps a single quote level without nesting',()=>{
 // 1. Slate fragment paste (e.g. copying bullet items from another quote into a quote with an image + empty line).
 const e=fixture([{type:'block-quote',children:[{type:'image-block',url:'diagram.png',children:[{text:''}]},p('')]}]);
 Transforms.select(e,Editor.start(e,[0,1]));
 e.insertFragment([{type:'block-quote',children:[
  {type:'unordered-list-item',depth:0,children:[{text:'负反馈'}]},
  {type:'unordered-list-item',depth:0,children:[{text:'正反馈'}]},
 ]}]);
 const quote=e.children[0];
 assert.equal(quote.type,'block-quote');
 assert.equal(quote.children.some(n=>n.type==='block-quote'),false,'no nested block-quote created');
 assert.deepEqual(quote.children.map(n=>n.type),['image-block','unordered-list-item','unordered-list-item']);
 assert.deepEqual(quote.children.slice(1).map(Node.string),['负反馈','正反馈']);

 // 2. Markdown paste of quoted lines (even multi-level `> >`) into an existing quote stays single-level.
 const md=fixture([{type:'block-quote',children:[p('intro'),p('')]}]);
 Transforms.select(md,Editor.start(md,[0,1]));
 createPasteMarkdownMethods(md).pasteMarkdown('> - first\n> - second');
 assert.equal(md.children[0].type,'block-quote');
 assert.equal(md.children[0].children.some(n=>n.type==='block-quote'),false);
 assert.deepEqual(md.children[0].children.map(Node.string),['intro','first','second']);

 // 3. Pasting into an indented blank line inside a quote inherits that line's __quoteIndent without nesting.
 const ind=fixture([{type:'block-quote',children:[p('top'),{type:'paragraph',__quoteIndent:1,children:[{text:''}]}]}]);
 Transforms.select(ind,Editor.start(ind,[0,1]));
 ind.insertFragment([{type:'block-quote',children:[p('nested-text')]}]);
 assert.equal(ind.children[0].children.some(n=>n.type==='block-quote'),false);
 assert.equal(ind.children[0].children[1].__quoteIndent,1);
 assert.equal(Node.string(ind.children[0].children[1]),'nested-text');
});

test('wrapping a list item (including one converted from a numbered heading or with blockChildren) puts the list inside the quote',()=>{
 // 1. Cancel heading inside an ordered-list-item(blockChildren: true) -> flattens and wraps whole list inside block-quote.
 const e=fixture([{type:'ordered-list-item',depth:0,blockChildren:true,children:[{type:'heading',level:2,children:[{text:'拔掉充电线后'}]}]}]);
 Transforms.select(e,Editor.start(e,[0,0]));
 e.heading.convertHeading(2,true);
 assert.equal(e.children[0].type,'ordered-list-item');
 assert.equal(e.children[0].blockChildren,undefined,'single-paragraph container flattens back to a plain list item');
 e.blockQuotePlugin.indent();
 assert.equal(e.children[0].type,'block-quote');
 assert.equal(e.children[0].children[0].type,'ordered-list-item');
 assert.equal(Node.string(e.children[0]),'拔掉充电线后');

 // 2. A multi-block container list item also wraps the outer list item inside block-quote, never inner paragraphs.
 const multi=fixture([{type:'ordered-list-item',depth:0,blockChildren:true,children:[p('line 1'),p('line 2')]}]);
 Transforms.select(multi,Editor.start(multi,[0,0]));
 multi.blockQuotePlugin.indent();
 assert.equal(multi.children[0].type,'block-quote');
 assert.equal(multi.children[0].children[0].type,'ordered-list-item');
 assert.equal(multi.children[0].children[0].children.some(n=>n.type==='block-quote'),false);
 multi.blockQuotePlugin.outdent();
 assert.equal(multi.children[0].type,'ordered-list-item');
 assert.equal(multi.children[0].children.length,2);
});

test('Backspace removes an empty quoted list marker without moving the quote bar or the previous item',()=>{
 for(const blockChildren of [false,true]) {
  const e=fixture([{type:'block-quote',children:[
   {type:'unordered-list-item',depth:0,__quoteIndent:1,children:[{text:'Previous item'}]},
   {type:'unordered-list-item',depth:0,__quoteIndent:1,...(blockChildren?{blockChildren:true}:{}),children:blockChildren?[p()]:[{text:''}]},
  ]}]);
  // Normalization hoists the shared indent=1 onto the quote block itself.
  assert.equal(blockDepth(e.children[0]),1);
  assert.equal(sharedQuoteIndent(e.children[0]),0);
  Transforms.select(e,Editor.start(e,[0,1]));
  const previous=e.children[0].children[0],before=structuredClone(e.children),selection=structuredClone(e.selection);
  e.deleteBackward('character');
  const quote=e.children[0],paragraph=quote.children[1];
  assert.equal(quote.type,'block-quote');assert.equal(blockDepth(quote),1);
  assert.equal(quote.children[0],previous);assert.equal(paragraph.type,'paragraph');
  assert.equal(paragraph.__quoteIndent,undefined);assert.equal(Node.string(paragraph),'');
  assert.deepEqual(e.selection.anchor,Editor.start(e,[0,1]));
  e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);
 }
});

test('single-line text and an image replace an indented blank without losing its depth',()=>{
 const prose=fixture([p('parent'),p('',2),p('following')]);
 Transforms.select(prose,Editor.start(prose,[1]));createPasteMarkdownMethods(prose).pasteMarkdown('one line');
 assert.equal(Node.string(prose.children[1]),'one line');assert.equal(blockDepth(prose.children[1]),2);
 const images=fixture([p('parent'),p('',2),p('following')]);
 Transforms.select(images,Editor.start(images,[1]));images.insertFragment([{type:'image-block',url:'photo.png',children:[{text:''}]}]);
 const image=images.children.find(node=>node.type==='image-block');assert(image);assert.equal(blockDepth(image),2);
});

test('multiline Markdown pasted into an indented blank inherits its depth on every line',()=>{
 for(const markdown of ['first\nsecond','first\n\nsecond']) {
  const e=fixture([p('parent'),p('',2),p('following')]);Transforms.select(e,Editor.start(e,[1]));
  createPasteMarkdownMethods(e).pasteMarkdown(markdown);
  const pasted=e.children.filter(node=>/^(first|second)/.test(Node.string(node)));
  assert(pasted.length);
  assert(pasted.every(node=>blockDepth(node)===2));
  assert.equal(blockDepth(e.children.at(-1)),0);
 }
});

test('pasting a nested list into an indented blank adds to its relative depths and supports undo',()=>{
 const e=fixture([p('parent'),p('',1),p('following')]);
 Transforms.select(e,Editor.start(e,[1]));
 const before=structuredClone(e.children);
 createPasteMarkdownMethods(e).pasteMarkdown('- item\n    - nested\n- sibling');
 const pasted=e.children.slice(1,-1);
 assert.deepEqual(pasted.map(blockDepth),[1,2,1]);
 assert.deepEqual(pasted.map(node=>node.depth),[1,2,1]);
 assert.deepEqual(parse(serialize(e.children)).slice(1,-1).map(blockDepth),[1,2,1]);
 e.undo();assert.deepEqual(e.children,before);
});

for(const type of ['unordered-list-item','ordered-list-item','task-list-item']) {
 test(`pasting multiple paragraphs into an indented empty ${type} keeps style and depth`,()=>{
  const item={type,depth:1,__blockDepth:1,...(type==='task-list-item'?{checked:false}:{}),children:[{text:''}]};
  const e=fixture([p('parent'),item,p('following')]);
  Transforms.select(e,Editor.start(e,[1]));
  createPasteMarkdownMethods(e).pasteMarkdown('first\n\nsecond');
  const pasted=e.children.filter(node=>['first','second'].includes(Node.string(node)));
  assert.deepEqual(pasted.map(node=>[node.type,blockDepth(node),node.depth]),[[type,1,1],[type,1,1]]);
  assert(!e.children.some(node=>node.type===type&&!Node.string(node)));
 });
}

test('explicit pasted list items inherit the empty list destination depth and keep their own styles',()=>{
 const e=fixture([p('parent'),{type:'ordered-list-item',depth:1,children:[{text:''}]},p('following')]);
 Transforms.select(e,Editor.start(e,[1]));
 createPasteMarkdownMethods(e).pasteMarkdown('- item\n    - nested');
 const pasted=e.children.filter(node=>['item','nested'].includes(Node.string(node)));
 assert.deepEqual(pasted.map(node=>[node.type,blockDepth(node)]),[['unordered-list-item',1],['unordered-list-item',2]]);
});

const markdownTable='| A | B |\n| --- | --- |\n| C | D |';
test('undoing whole-table deletion restores block selection for another Backspace',()=>{
 const e=fixture(parse(`Before\n\n${markdownTable}\n\nAfter`));
 const index=e.children.findIndex(node=>node.type==='table'), path=[index];
 const partial=Editor.range(e,[index,0,0]);Transforms.select(e,partial);
 assert.equal(selectWholeTableDrag(e,path,partial),false);
 const full=Editor.range(e,path);Transforms.select(e,full);
 assert(selectWholeTableDrag(e,path,full));assert.equal(tableCellSelection(e),undefined);
 const backspace=()=>{e.deleteFragment({direction:'backward'});assert(!e.children.some(node=>node.type==='table'))};
 const undo=()=>{
  e.undo();assert.equal(Node.string(e.children[index]),'ABCD');assert.deepEqual(e.selection,full);
  assert(isWholeBlockSelected(e,index));assert.equal(tableCellSelection(e),undefined);
 };
 backspace();undo();e.redo();assert(!e.children.some(node=>node.type==='table'));
 undo();backspace();undo();
});

test('undoing cell-content deletion does not promote a text range to whole-table selection',()=>{
 const e=fixture(parse(markdownTable)),index=e.children.findIndex(node=>node.type==='table');
 Transforms.select(e,Editor.range(e,[index]));
 assert(tableCellSelection(e));e.deleteFragment();e.undo();
 assert.equal(Node.string(e.children[index]),'ABCD');assert(!isWholeBlockSelected(e,index));assert(tableCellSelection(e));
});

test('mixed text selection removes a fully covered table and only the selected surrounding text',()=>{
 for(const anchorInTable of [false,true]) {
  const e=fixture(parse(`Before\n\n${markdownTable}\n\nAfter`));
  const index=e.children.findIndex(node=>node.type==='table'),after=e.children.findIndex(node=>Node.string(node)==='After');
  const anchor=anchorInTable?Editor.start(e,[index]):{path:[0,0],offset:3};
  Transforms.select(e,{anchor,focus:{path:[after,0],offset:2}});e.deleteFragment();
  assert(!e.children.some(node=>node.type==='table'));
  assert.equal(e.children.map(Node.string).join(''),anchorInTable?'Beforeter':'Befter');
  e.undo();assert(e.children.some(node=>node.type==='table'));
 }
});

test('mixed selections snap either table endpoint to the whole table in both drag directions',()=>{
 for(const startsInTable of [false,true])for(const backward of [false,true]){
  const e=fixture(parse(`Before\n\n${markdownTable}\n\nAfter`));
  const index=e.children.findIndex(n=>n.type==='table'),after=e.children.findIndex(n=>Node.string(n)==='After');
  const inside=Editor.end(e,[index,0,1]),beforePoint={path:[0,0],offset:3},afterPoint={path:[after,0],offset:2};
  const [start,end]=startsInTable?[inside,afterPoint]:[beforePoint,inside];
  Transforms.select(e,backward?{anchor:end,focus:start}:{anchor:start,focus:end});
  const range=structuredClone(e.selection), expected=startsInTable?Editor.start(e,[index]):Editor.end(e,[index]);
  assert.deepEqual(range[startsInTable!==backward?'anchor':'focus'],expected);
  assert(mixedRangeCoversTable(e,[index],range));assert.equal(tableCellSelection(e),undefined);
  assert.equal(Node.string(e.getFragment().find(n=>n.type==='table')),'ABCD');
  e.deleteFragment({direction:'backward'});
  assert(!e.children.some(n=>n.type==='table'));assert.equal(Node.string(e),startsInTable?'Beforeter':'BefAfter');
  e.undo();assert.deepEqual(e.selection,range);assert(mixedRangeCoversTable(e,[index],e.selection));
  assert.equal(Node.string(e.children[index]),'ABCD');e.redo();assert(!e.children.some(n=>n.type==='table'));
 }
});

test('a range ending inside a second table includes and removes both endpoint tables',()=>{
 const e=fixture(parse(`Before\n\n${markdownTable}\n\nBetween\n\n${markdownTable}\n\nAfter`));
 const paths=e.children.flatMap((n,i)=>n.type==='table'?[[i]]:[]);
 Transforms.select(e,{anchor:Editor.end(e,[...paths[0],0,0]),focus:Editor.start(e,[...paths[1],0,1])});
 assert(paths.every(path=>mixedRangeCoversTable(e,path,e.selection)));
 assert.deepEqual(e.getFragment().filter(n=>n.type==='table').map(Node.string),['ABCD','ABCD']);
 e.deleteFragment();assert(!e.children.some(n=>n.type==='table'));assert.equal(Node.string(e),'BeforeAfter');
});

test('typing and pasting replace a mixed selection without leaving table cells behind',()=>{
 const replace=[e=>e.insertText('New'),e=>e.insertFragment([p('New')]),e=>createPasteMarkdownMethods(e).pasteMarkdown('## New')];
 for(const insert of replace){
  const e=fixture(parse(`Before\n\n${markdownTable}\n\nAfter`)),index=e.children.findIndex(n=>n.type==='table');
  Transforms.select(e,{anchor:{path:[0,0],offset:3},focus:Editor.end(e,[index,0,1])});
  insert(e);assert.equal(Node.string(e),'BefNewAfter');assert(!e.children.some(n=>n.type==='table'));
  assert.equal(e.history.undos.length,1);e.undo();assert.equal(Node.string(e.children[index]),'ABCD');
 }
});

test('moving a mixed selection moves the complete table in one undo step',()=>{
 const e=fixture(parse(`Before\n\n${markdownTable}\n\nAfter`)),index=e.children.findIndex(n=>n.type==='table');
 const destination=Editor.end(e,[e.children.findIndex(n=>Node.string(n)==='After')]);
 const range={anchor:{path:[0,0],offset:3},focus:Editor.end(e,[index,0,1])};
 assert(moveTextSelection(e,range,destination));
 assert.deepEqual(e.children.filter(n=>n.type==='table').map(Node.string),['ABCD']);
 assert.equal(Node.string(e),'BefAfteroreABCD');assert.equal(e.history.undos.length,1);
 e.undo();assert.equal(Node.string(e),'BeforeABCDAfter');
});

test('Tab then Enter returns an empty paragraph to its original indentation without adding a row',()=>{
 const e=fixture([p(),p('following')]);tab(e);assert.equal(blockDepth(e.children[0]),1);e.insertBreak();
 assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[0]),0);assert.equal(Node.string(e.children[1]),'following');assert.deepEqual(e.selection.anchor,{path:[0,0],offset:0});
});
test('successive Enter presses outdent one level each, then create a normal blank row at depth zero',()=>{
 const e=fixture([p()]);tab(e);tab(e);tab(e);
 for(const depth of [2,1,0]){e.insertBreak();assert.equal(blockDepth(e.children[0]),depth);assert.equal(e.children.length,1)}
 e.insertBreak();assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);
});
test('empty Enter is one undo step and preserves inline marks, identity and selection',()=>{
 const node=p('',2);node.__blockId='keep';node.children[0].bold=true;const e=fixture([node]),before=structuredClone(e.children),selection=structuredClone(e.selection);
 e.insertBreak();assert.equal(blockDepth(e.children[0]),1);assert.equal(e.children[0].__blockId,'keep');assert.equal(e.children[0].children[0].bold,true);assert.equal(e.history.undos.length,1);
 const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);e.redo();assert.deepEqual(e.children,after);
});
test('outdenting an empty parent reuses subtree indentation without moving or deleting children',()=>{
 const e=fixture([p('',1),p('child',2),p('following')]);e.insertBreak();assert.deepEqual(e.children.map(blockDepth),[0,1,0]);assert.deepEqual(e.children.map(Node.string),['','child','following']);
});
test('typing after Tab and pressing Enter at the end creates a new paragraph at the same depth',()=>{
 const e=fixture([p()]);tab(e);e.insertText('content');e.insertBreak();assert.equal(e.children.length,2);assert.equal(Node.string(e.children[0]),'content');assert.equal(Node.string(e.children[1]),'');assert.deepEqual(e.children.map(blockDepth),[1,1]);assert.equal(e.selection.anchor.path[0],1);
});
test('clearing typed text makes Enter outdent again without tracking input history',()=>{
 const e=fixture([p()]);tab(e);e.insertText('content');Transforms.select(e,Editor.range(e,[0]));e.deleteFragment();e.insertBreak();assert.equal(e.children.length,1);assert.equal(blockDepth(e.children[0]),0);
});
test('splitting populated prose in the middle keeps both halves at the same indentation',()=>{
 const e=fixture([p('abcd',2)]);Transforms.select(e,{path:[0,0],offset:2});e.insertBreak();assert.deepEqual(e.children.map(Node.string),['ab','cd']);assert.deepEqual(e.children.map(blockDepth),[2,2]);
});
test('an expanded selection is replaced by a break instead of triggering empty-block outdent',()=>{
 const e=fixture([p('text',2)]);Transforms.select(e,Editor.range(e,[0]));e.insertBreak();assert.equal(e.children.length,2);assert.deepEqual(e.children.map(blockDepth),[2,2]);
});
test('Shift+Enter retains soft-break behavior in an empty indented paragraph',()=>{
 const e=fixture([p('',2)]);e.insertSoftBreak();assert.equal(e.children.length,1);assert.equal(blockDepth(e.children[0]),2);assert.equal(Node.string(e.children[0]),'\n');
});
for(const type of ['ordered-list-item','unordered-list-item','task-list-item']){
 test(`${type} keeps its empty-item outdent and populated-item continuation`,()=>{
  const e=fixture([{type,depth:1,children:[{text:''}]}]);e.insertBreak();assert.equal(e.children.length,1);assert.equal(e.children[0].type,type);assert.equal(blockDepth(e.children[0]),0);
  tab(e);e.insertText('item');e.insertBreak();assert.equal(e.children.length,2);assert.equal(e.children[1].type,type);assert.deepEqual(e.children.map(blockDepth),[1,1]);
 });
}
test('Enter inside an indented code block retains its code-frame behavior',()=>{
 const e=fixture([{type:'code-block',language:'text',__blockDepth:2,children:[{type:'code-block-line',children:[{text:'code'}]}]}]);e.insertBreak();assert.equal(e.children[0].type,'code-block');assert.equal(blockDepth(e.children[0]),2);assert.equal(e.children[0].children.length,2);
});

for(const type of ['ordered-list-item','unordered-list-item','task-list-item'])for(const text of ['content','']){
 test(`Backspace removes ${type} before indentation (${text?'populated':'empty'})`,()=>{
  const e=fixture([{type,depth:2,children:[{text,bold:true}]},p('child',3),p('following')]);
  Transforms.select(e,Editor.start(e,[0]));const before=structuredClone(e.children),selection=structuredClone(e.selection);
  e.deleteBackward('character');
  assert.equal(e.children[0].type,'paragraph');assert.equal(blockDepth(e.children[0]),2);
  assert.equal(Node.string(e.children[0]),text);assert.equal(e.children[0].children[0].bold,true);assert.equal(blockDepth(e.children[1]),3);
  const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);e.redo();assert.deepEqual(e.children,after);
  e.deleteBackward('character');assert.equal(blockDepth(e.children[0]),1);assert.equal(blockDepth(e.children[1]),3);
 });
}

test('populated prose at the start outdents through its indentation levels before merging',()=>{
 const e=fixture([p('Previous'),p('Content',2)]);Transforms.select(e,Editor.start(e,[1]));
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),1);
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);
 e.deleteBackward('character');assert.equal(e.children.length,1);assert.equal(Node.string(e.children[0]),'PreviousContent');
});

test('empty Backspace keeps descendant depths while Shift+Tab outdents the subtree',()=>{
 const nodes=()=>[p('',2),p('child',3),{type:'unordered-list-item',depth:4,children:[{text:'grandchild'}]},p('following',1)];
 const e=fixture(nodes());Transforms.select(e,Editor.start(e,[0]));const before=structuredClone(e.children),selection=structuredClone(e.selection),children=e.children.slice(1);
 e.deleteBackward('character');assert.deepEqual(e.children.map(blockDepth),[1,3,4,1]);assert(children.every((node,i)=>node===e.children[i+1]));assert.deepEqual(e.selection,selection);
 const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);e.redo();assert.deepEqual(e.children,after);
 const tabbed=fixture(nodes());Transforms.select(tabbed,Editor.start(tabbed,[0]));let prevented=false;
 assert.equal(tabbed.sink.plugins[0].editableProps.onKeyDown({key:'Tab',shiftKey:true,nativeEvent:{},preventDefault(){prevented=true},stopPropagation(){}}),true);
 assert.equal(prevented,true);assert.deepEqual(tabbed.children.map(blockDepth),[1,2,3,1]);
});

test('removing a structured list retains its child blocks and their indentation',()=>{
 const e=fixture([{type:'unordered-list-item',depth:2,blockChildren:true,children:[p('content'),p('attached',3)]},p('following')]);
 Transforms.select(e,Editor.start(e,[0]));e.deleteBackward('character');
 assert.equal(e.children[0].type,'paragraph');assert.equal(Node.string(e.children[0]),'content');assert.equal(blockDepth(e.children[0]),2);
 assert.equal(Node.string(e.children[1]),'attached');assert.equal(blockDepth(e.children[1]),3);
});

for(const type of ['ordered-list-item','unordered-list-item','task-list-item'])for(const text of ['content',''])test(`Backspace removes ${type}, then quote, then indentation (${text?'populated':'empty'})`,()=>{
 const e=fixture([{type:'block-quote',__blockDepth:2,children:[{type,depth:2,children:[{text,bold:true}]}]},p('following')]);
 Transforms.select(e,Editor.start(e,[0]));const before=structuredClone(e.children);
 e.deleteBackward('character');assert.equal(e.children[0].type,'block-quote');assert.equal(e.children[0].children[0].type,'paragraph');assert.equal(blockDepth(e.children[0].children[0]),2);
 e.deleteBackward('character');assert.equal(e.children[0].type,'paragraph');assert.equal(blockDepth(e.children[0]),2);assert.equal(Node.string(e.children[0]),text);
 e.deleteBackward('character');assert.equal(blockDepth(e.children[0]),1);e.undo();
 e.undo();assert.equal(e.children[0].type,'block-quote');e.undo();assert.deepEqual(e.children,before);
});

test('pressing Enter with an expanded selection inside a numbered heading splits into two sibling numbered headings',()=>{
 const e=fixture([
  {type:'ordered-list-item',depth:0,blockChildren:true,children:[{type:'heading',level:2,children:[{text:'工程落地实战：测试点、分段上电与自查清单'}]}]},
  p('Q1: 画原理图时，电源系统必须预留哪两类“致命设计”？'),
 ]);
 Transforms.select(e,{anchor:{path:[0,0,0],offset:6},focus:{path:[0,0,0],offset:7}});
 e.insertBreak();
 assert.equal(e.children.length,3);
 assert.equal(e.children[0].type,'ordered-list-item');
 assert.equal(e.children[0].children.length,1);
 assert.equal(e.children[0].children[0].type,'heading');
 assert.equal(Node.string(e.children[0]),'工程落地实战');
 assert.equal(blockDepth(e.children[0]),0);
 assert.equal(e.children[1].type,'ordered-list-item');
 assert.equal(e.children[1].__numbering,'continue');
 assert.equal(e.children[1].children.length,1);
 assert.equal(e.children[1].children[0].type,'heading');
 assert.equal(Node.string(e.children[1]),'测试点、分段上电与自查清单');
 assert.equal(blockDepth(e.children[1]),0);
 // Selecting through the end of a numbered heading deletes the selection and inserts a body paragraph below.
 const endCase=fixture([
  p('parent'),
  {type:'ordered-list-item',depth:1,__subtitle:true,blockChildren:true,children:[{type:'heading',level:5,__subtitle:true,children:[{text:'标题正文'}]}]},
 ]);
 Transforms.select(endCase,{anchor:{path:[1,0,0],offset:2},focus:{path:[1,0,0],offset:4}});
 endCase.insertBreak();
 assert.equal(endCase.children.length,3);
 assert.equal(Node.string(endCase.children[1]),'标题');
 assert.equal(endCase.children[2].type,'paragraph');
 assert.equal(blockDepth(endCase.children[2]),blockDepth(endCase.children[1]));
});
