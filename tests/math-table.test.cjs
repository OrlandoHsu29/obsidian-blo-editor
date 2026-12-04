const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild'),Module=require('node:module');
const {createEditor,Editor,Element,Node,Transforms}=require('slate'),{withHistory}=require('slate-history');
const loaded=new Module('math-table.cjs');loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {BlockStructurePlugin} from './src/blocks/plugin';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {TablePlugin} from './src/wysimark/table-plugin';
 import {MathPlugin,canInsertMath} from './src/wysimark/math-plugin';
 export {canInsertMath};
 export const withPlugins=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,TablePlugin.fn,MathPlugin.fn]);
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','slate-react','slate-history','react','react-dom'],write:false}).outputFiles[0].text,'math-table.cjs');

const paragraph=text=>({type:'paragraph',children:[{text}]});
const cell=text=>({type:'table-cell',children:[{type:'table-content',children:[paragraph(text)]}]});
const table=()=>({type:'table',columns:[{align:'left'},{align:'left'}],children:[
 {type:'table-row',children:[cell('V_Z'),cell('I_ZT')]},
 {type:'table-row',children:[cell('r_z'),cell('I_Zmin')]},
]});
function fixture(){
 const e=withHistory(createEditor());e.wysimark={readOnly:false};loaded.exports.withPlugins(e,{});e.children=[table()];Editor.normalize(e,{force:true});e.history.undos=[];return e;
}
const maths=e=>[...Editor.nodes(e,{at:[],match:n=>Element.isElement(n)&&n.type==='math-inline'})].map(([n])=>n.latex);
const cellTexts=e=>e.children[0].children.flatMap(row=>row.children.map(Node.string));
const grid=e=>e.children[0];

test('inline formula is unavailable when the selection spans multiple table cells',()=>{
 const e=fixture(),before=structuredClone(e.children);
 Transforms.select(e,{anchor:Editor.start(e,[0,0,0]),focus:Editor.end(e,[0,1,1])});
 assert.equal(loaded.exports.canInsertMath(e),false);
 assert.equal(e.math.insertInline(),false);
 assert.equal(e.math.insertInline(true),false);
 assert.deepEqual(e.children,before);
 assert.deepEqual(cellTexts(e),['V_Z','I_ZT','r_z','I_Zmin']);
});

test('one selected cell still converts to a single inline formula',()=>{
 const e=fixture();
 Transforms.select(e,{anchor:Editor.start(e,[0,0,0]),focus:Editor.end(e,[0,0,0])});
 assert.equal(loaded.exports.canInsertMath(e),true);
 assert.equal(e.math.insertInline(),true);
 const rows=grid(e).children;
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(row=>row.children.length),[2,2]);
 assert.deepEqual(maths(e),['V_Z']);
 assert.deepEqual(cellTexts(e),['','I_ZT','r_z','I_Zmin']);
 e.undo();
 assert.deepEqual(cellTexts(e),['V_Z','I_ZT','r_z','I_Zmin']);
});

test('a caret inside one cell is available but a whole-table block selection is not',()=>{
 const e=fixture();
 Transforms.select(e,Editor.start(e,[0,0,0]));
 assert.equal(loaded.exports.canInsertMath(e),true);
 Transforms.select(e,Editor.range(e,[0]));
 assert.equal(loaded.exports.canInsertMath(e),false);
});

test('a selection that leaks out of one cell is not treated as a cell formula',()=>{
 const e=fixture();
 e.children=[{type:'paragraph',children:[{text:'before'}]},table()];
 Editor.normalize(e,{force:true});e.history.undos=[];
 Transforms.select(e,{anchor:{path:[0,0],offset:0},focus:Editor.end(e,[1,0,0])});
 assert.equal(loaded.exports.canInsertMath(e),false);
 assert.equal(e.math.insertInline(),false);
});
