const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const {createEditor,Editor,Transforms}=require('slate');
const {withHistory}=require('slate-history');
const loaded=new Module('undo-overwrite.cjs');
loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en',Platform:{isMacOS:false}}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {BlockStructurePlugin} from './src/blocks/plugin';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {AnchorPlugin} from './src/wysimark/anchor-plugin';
 import {MarksPlugin} from './src/wysimark/marks-plugin';
 import {InlineCodePlugin} from './src/wysimark/inline-code-plugin';
 import {HeadingPlugin} from './src/wysimark/heading-plugin';
 import {BlockQuotePlugin} from './src/wysimark/block-quote-plugin';
 import {CodeBlockPlugin} from './src/wysimark/code-block-plugin';
 import {TablePlugin} from './src/wysimark/table-plugin';
 import {TrailingBlockPlugin} from './src/wysimark/trailing-block-plugin';
 import {ListPlugin} from './src/wysimark/list-plugin';
 import {AtomicDeletePlugin} from './src/wysimark/atomic-delete-plugin';
 import {NormalizeAfterDeletePlugin} from './src/wysimark/normalize-after-delete-plugin';
 import {CollapsibleParagraphPlugin} from './src/wysimark/collapsible-paragraph-plugin';
 export const withBlocks=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,AnchorPlugin.fn,MarksPlugin.fn,InlineCodePlugin.fn,HeadingPlugin.fn,BlockQuotePlugin.fn,CodeBlockPlugin.fn,TablePlugin.fn,TrailingBlockPlugin.fn,ListPlugin.fn,AtomicDeletePlugin.fn,NormalizeAfterDeletePlugin.fn,CollapsibleParagraphPlugin.fn]);
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-history','slate-react','react','react-dom'],write:false}).outputFiles[0].text,'undo-overwrite.cjs');
const {withBlocks}=loaded.exports;

function make(){
 const base=withHistory(createEditor());base.wysimark={readOnly:false};base.normalizeAfterDelete={};base.isInline=node=>['anchor'].includes(node.type);
 const editor=withBlocks(base,{});
 editor.children=[{type:'paragraph',children:[{text:'abcdef'}]}];
 Editor.normalize(editor,{force:true});
 editor.history.undos=[];editor.history.redos=[];
 return editor;
}
test('typing over a dragged selection is one undo step',()=>{
 const editor=make();
 Transforms.select(editor,{anchor:{path:[0,0],offset:1},focus:{path:[0,0],offset:4}});
 const before=structuredClone(editor.children);
 editor.insertText('X');
 assert.equal(editor.history.undos.length,1);
 const after=structuredClone(editor.children);
 editor.undo();
 assert.deepEqual(editor.children,before);
 editor.redo();
 assert.deepEqual(editor.children,after);
});

test('an overwrite after typing is its own undo step',()=>{
 const editor=make();
 const beforeTyping=structuredClone(editor.children);
 Transforms.select(editor,Editor.end(editor,[0]));
 editor.insertText('1');
 const beforeOverwrite=structuredClone(editor.children);
 Transforms.select(editor,{anchor:{path:[0,0],offset:1},focus:{path:[0,0],offset:2}});
 editor.insertText('X');
 assert.equal(editor.history.undos.length,2);
 editor.undo();
 assert.deepEqual(editor.children,beforeOverwrite);
 editor.undo();
 assert.deepEqual(editor.children,beforeTyping);
});

