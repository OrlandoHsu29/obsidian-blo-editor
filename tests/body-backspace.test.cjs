const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Node,Transforms}=require('slate');
const {withHistory}=require('slate-history');
const loaded=new Module('body-backspace.cjs');
loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {BlockStructurePlugin} from './src/blocks/plugin';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {ListPlugin} from './src/wysimark/list-plugin';
 import {HorizontalRulePlugin} from './src/wysimark/horizontal-rule-plugin';
 import {CollapsibleParagraphPlugin} from './src/wysimark/collapsible-paragraph-plugin';
 export const withBlocks=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn]);
 export const withFoldedLists=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,CollapsibleParagraphPlugin.fn,ListPlugin.fn]);
 export const withRules=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,HorizontalRulePlugin.fn,CollapsibleParagraphPlugin.fn]);
 export {deleteAtBlockBoundary} from './src/blocks/selection';
 export {blockDepth} from './src/blocks/model';
 `,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-history','slate-react'],write:false}).outputFiles[0].text,'body-backspace.cjs');
const {withBlocks,withFoldedLists,withRules,deleteAtBlockBoundary,blockDepth}=loaded.exports;
const paragraph=(text,depth=0)=>({type:'paragraph',__blockDepth:depth,children:[{text}]});
function fixture(nodes,withEditor=withBlocks){const base=withHistory(createEditor());base.wysimark={readOnly:false};base.normalizeAfterDelete={};base.isInline=node=>node.type==='anchor';const editor=withEditor(base,{});editor.children=nodes;return editor}

test('Backspace at populated indented prose outdents one level before merging',async()=>{
 const e=fixture([paragraph('Before'),paragraph('Body',1)]);Transforms.select(e,Editor.start(e,[1]));const original=structuredClone(e.children);
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);assert.equal(Node.string(e.children[1]),'Body');
 const outdented=structuredClone(e.children);
 await Promise.resolve();
 e.deleteBackward('character');assert.equal(e.children.length,1);assert.equal(Node.string(e.children[0]),'BeforeBody');assert.equal(e.selection.anchor.offset,6);
 const merged=structuredClone(e.children);
 e.undo();assert.deepEqual(e.children,outdented);
 e.undo();assert.deepEqual(e.children,original);
 e.redo();assert.deepEqual(e.children,outdented);
 e.redo();assert.deepEqual(e.children,merged);
});

test('populated prose dragged or set to depth 2 steps down 2 -> 1 -> 0 before merging',()=>{
 const e=fixture([paragraph('Before'),paragraph('Body',2)]);Transforms.select(e,Editor.start(e,[1]));
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),1);
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);
 e.deleteBackward('character');assert.equal(e.children.length,1);assert.equal(Node.string(e.children[0]),'BeforeBody');
});

test('Enter-split indented prose outdents the new second block on Backspace before merging back',()=>{
 const e=fixture([paragraph('HelloWorld',1)]);
 Transforms.select(e,{path:[0,0],offset:5});
 e.insertBreak();
 assert.deepEqual(e.children.map(Node.string),['Hello','World']);
 assert.deepEqual(e.children.map(blockDepth),[1,1]);
 e.deleteBackward('character');
 assert.deepEqual(e.children.map(Node.string),['Hello','World']);
 assert.deepEqual(e.children.map(blockDepth),[1,0]);
 e.deleteBackward('character');
 assert.deepEqual(e.children.map(Node.string),['HelloWorld']);
 assert.deepEqual(e.children.map(blockDepth),[1]);
});

const heading=(level,text,marks={})=>({type:'heading',level,children:[{text,...marks}]});
const bullet=text=>({type:'unordered-list-item',depth:0,children:[{text}]});
for(const [label,previous] of [
 ['empty bullet',bullet('')],
 ['populated bullet',bullet('Microphone ')],
 ['empty H2',heading(2,'')],
 ['populated H2',heading(2,'Microphone ')],
 ['paragraph',paragraph('Microphone ')],
])for(const source of [heading(3,'PCM',{bold:true}),{type:'paragraph',children:[{text:'PCM',bold:true}]}])test(`Backspace at ${source.type} clears its prefix if present, then merges into the preceding ${label}`,async()=>{
 const text=Node.string(previous);
 const e=fixture([structuredClone(previous),source,paragraph('Body')],withFoldedLists);
 Editor.normalize(e,{force:true});Transforms.select(e,Editor.start(e,[1]));
 const original=structuredClone(e.children);
 if(source.type==='heading') {
  e.deleteBackward('character');
  assert.deepEqual(e.children.map(Node.string),[text,'PCM','Body']);
  assert.deepEqual(e.children[0],original[0]);
  assert.deepEqual(e.children[1].__headingList,{style:'hash',enabled:false});
  assert.deepEqual(e.selection.anchor,Editor.start(e,[1]));
  // Let Slate flush the first input event before delivering the next keypress.
  await Promise.resolve();
 }
 const beforeMerge=structuredClone(e.children);
 e.deleteBackward('character');
 assert.deepEqual(e.children.map(n=>n.type),[previous.type,'paragraph']);
 assert.equal(e.children[0].level,previous.level);
 assert.deepEqual(e.children.map(Node.string),[text+'PCM','Body']);
 assert.equal(e.children[0].children.at(-1).bold,true);
 assert.equal(Editor.string(e,{anchor:Editor.start(e,[0]),focus:e.selection.anchor}),text);
 const merged=structuredClone(e.children);
 e.undo();assert.deepEqual(e.children,beforeMerge);
 if(source.type==='heading') {
  e.undo();assert.deepEqual(e.children,original);
  e.redo();assert.deepEqual(e.children,beforeMerge);
 }
 e.redo();assert.deepEqual(e.children,merged);
});

for(const previous of [paragraph('Before'),bullet('Before'),heading(2,'Before')])test(`Backspace clears an empty heading prefix after ${previous.type}`,()=>{
 const e=fixture([previous,heading(2,''),paragraph('Body')],withFoldedLists);
 Editor.normalize(e,{force:true});Transforms.select(e,Editor.start(e,[1]));
 const before=structuredClone(e.children);
 e.deleteBackward('character');
 assert.deepEqual(e.children.map(n=>n.type),[previous.type,'heading','paragraph']);
 assert.deepEqual(e.children[0],before[0]);
 assert.deepEqual(e.children[1].__headingList,{style:'hash',enabled:false});
 assert.deepEqual(e.selection.anchor,Editor.start(e,[1]));
 e.undo();assert.deepEqual(e.children,before);
});

test('outdenting populated prose on Backspace does not outdent its descendants',()=>{
 const e=fixture([paragraph('Before'),paragraph('Body',1),{type:'unordered-list-item',depth:2,__blockDepth:2,children:[{text:'child'}]},paragraph('attached',3),paragraph('Next')]);
 Transforms.select(e,Editor.start(e,[1]));const before=structuredClone(e.children);
 e.deleteBackward('character');assert.deepEqual(e.children.map(blockDepth),[0,0,2,3,0]);assert.deepEqual(e.children.map(Node.string),['Before','Body','child','attached','Next']);
 e.deleteBackward('character');assert.deepEqual(e.children.map(blockDepth),[0,2,3,0]);assert.deepEqual(e.children.map(Node.string),['BeforeBody','child','attached','Next']);
 e.undo();e.undo();assert.deepEqual(e.children,before);
});

test('deleting inside a populated block removes text without changing indentation',()=>{
 const e=fixture([paragraph('Before'),paragraph('Body',1)]);Transforms.select(e,{path:[1,0],offset:2});e.deleteBackward('character');assert.equal(Node.string(e.children[1]),'Bdy');assert.equal(blockDepth(e.children[1]),1);
});

test('a later marked leaf is not mistaken for the start of its block',()=>{
 const e=fixture([paragraph('Before'),{type:'paragraph',__blockDepth:1,children:[{text:'First'},{text:'Second',bold:true}]}]);Transforms.select(e,{path:[1,1],offset:0});e.deleteBackward('character');assert.equal(blockDepth(e.children[1]),1);assert.equal(Node.string(e.children[1]),'FirsSecond');
});

test('the first populated indented block outdents one level at its start',()=>{
 const e=fixture([paragraph('Body',1)]);Transforms.select(e,Editor.start(e,[0]));e.deleteBackward('character');assert.equal(blockDepth(e.children[0]),0);assert.equal(Node.string(e.children[0]),'Body');
});

test('empty indented prose retains its one-level Backspace behavior',()=>{
 const e=fixture([paragraph('Before'),paragraph('',1)]);Transforms.select(e,Editor.start(e,[1]));e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);
});

for(const depth of [0,2])test(`Backspace on empty prose at depth ${depth} selects the preceding rule before removing it`,async()=>{
 const rule={type:'horizontal-rule',__blockDepth:depth,children:[{text:''}]};
 const e=fixture([rule,paragraph('',depth),{type:'heading',level:3,children:[{text:'Next'}]}],withRules);
 Editor.normalize(e,{force:true});Transforms.select(e,Editor.start(e,[1]));
 const before=structuredClone(e.children),selection=structuredClone(e.selection);
 e.deleteBackward('character');
 assert.deepEqual(e.children,[before[0],before[2]]);
 assert.deepEqual(e.selection.anchor,Editor.start(e,[0]));
 const after=structuredClone(e.children);
 await Promise.resolve();
 e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);
 e.redo();assert.deepEqual(e.children,after);assert.deepEqual(e.selection.anchor,Editor.start(e,[0]));
 e.deleteBackward('character');assert.deepEqual(e.children,[before[2]]);
});

for(const type of ['unordered-list-item','ordered-list-item'])for(const depth of [0,1])test(`Backspace from empty prose after folded ${type} at depth ${depth} returns to the visible parent`,()=>{
 const list=(text,at,extra={})=>({type,depth:at,__blockDepth:at,children:[{text,bold:true}],...extra});
 const e=fixture([list('Parent',depth,{__collapsed:true}),list('Child',depth+1,{__collapsed:true}),list('Grandchild',depth+2),paragraph('',depth),paragraph('Next')]);
 Transforms.select(e,Editor.start(e,[3]));const before=structuredClone(e.children),selection=structuredClone(e.selection),children=e.children.slice(0,3);
 e.deleteBackward('character');assert.equal(e.children.length,4);assert.deepEqual(e.children.slice(0,3),children);assert.deepEqual(e.selection.anchor,Editor.end(e,[0]));assert.equal(e.children[0].__collapsed,true);assert.equal(e.children[1].__collapsed,true);assert.equal(Node.string(e.children[3]),'Next');
 assert.equal(e.history.undos.length,1);const after=structuredClone(e.children);e.undo();assert.deepEqual(e.children,before);assert.deepEqual(e.selection,selection);e.redo();assert.deepEqual(e.children,after);assert.deepEqual(e.selection.anchor,Editor.end(e,[0]));
});

for(const parentType of ['unordered-list-item','ordered-list-item'])for(const blankType of ['ordered-list-item','unordered-list-item','task-list-item'])for(const depth of [0,1])test(`empty ${blankType} after folded ${parentType} at depth ${depth} clears its list before returning to the parent`,()=>{
 const list=(text,at,extra={})=>({type:parentType,depth:at,__blockDepth:at,children:[{text}],...extra});
 const e=fixture([list('Parent',depth,{__collapsed:true}),list('Child',depth+1,{__collapsed:true}),list('Grandchild',depth+2),list('',depth,{type:blankType,...(blankType==='task-list-item'?{checked:true}:{})}),paragraph('Next')],withFoldedLists);
 Editor.normalize(e,{force:true});Transforms.select(e,Editor.start(e,[3]));const parents=structuredClone(e.children.slice(0,3));
 e.deleteBackward('character');assert.equal(e.children.length,5);assert.equal(e.children[3].type,'paragraph');assert.equal(Node.string(e.children[3]),'');assert.deepEqual(e.selection.anchor,Editor.start(e,[3]));assert.deepEqual(e.children.slice(0,3),parents);
 e.deleteBackward('character');assert.equal(e.children.length,4);assert.deepEqual(e.selection.anchor,Editor.end(e,[0]));assert.deepEqual(e.children.slice(0,3),parents);
 e.undo();assert.equal(e.children[3].type,'paragraph');assert.equal(e.selection.focus.path[0],3);e.undo();assert.equal(e.children[3].type,blankType);assert.deepEqual(e.children.slice(0,3),parents);
});

test('consecutive blank rows are removed one at a time before returning to a folded parent',()=>{
 const e=fixture([{type:'unordered-list-item',depth:0,__collapsed:true,children:[{text:'Parent'}]},{type:'unordered-list-item',depth:1,children:[{text:'Child'}]},paragraph(''),paragraph('')]);Transforms.select(e,Editor.start(e,[3]));
 e.deleteBackward('character');assert.equal(e.children.length,3);assert.deepEqual(e.selection.anchor,Editor.start(e,[2]));assert.equal(e.children[0].__collapsed,true);
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.deepEqual(e.selection.anchor,Editor.end(e,[0]));assert.equal(e.children[0].__collapsed,true);
});

test('expanded text selection is deleted without outdenting the block',()=>{
 const e=fixture([paragraph('Before'),paragraph('Body',1)]);Transforms.select(e,{anchor:{path:[1,0],offset:0},focus:{path:[1,0],offset:2}});e.deleteFragment();assert.equal(Node.string(e.children[1]),'dy');assert.equal(blockDepth(e.children[1]),1);
});

test('structured block contents keep their own Backspace rules',()=>{
 const e=fixture([paragraph('Before'),{type:'code-block',__blockDepth:1,language:'text',children:[{text:'code'}]}]);Transforms.select(e,Editor.start(e,[1]));assert.equal(deleteAtBlockBoundary(e),false);assert.equal(blockDepth(e.children[1]),1);
});

test('a leading inline link at depth 1 outdents first, then merges at depth 0',()=>{
 const e=fixture([paragraph('Before'),{type:'paragraph',__blockDepth:1,children:[{text:''},{type:'anchor',href:'https://example.com',children:[{text:'Link'}]},{text:''}]}]);
 Transforms.select(e,{path:[1,1,0],offset:0});
 e.deleteBackward('character');assert.equal(e.children.length,2);assert.equal(blockDepth(e.children[1]),0);assert.equal(Node.string(e.children[1]),'Link');
 e.deleteBackward('character');assert.equal(e.children.length,1);assert.equal(Node.string(e.children[0]),'BeforeLink');assert.equal(e.children[0].children.find(n=>n.type==='anchor').href,'https://example.com');
});
