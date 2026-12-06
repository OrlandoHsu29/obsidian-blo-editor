const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild'),Module=require('node:module');
const {createEditor,Editor,Element,Node,Transforms}=require('slate'),{withHistory}=require('slate-history');
const loaded=new Module('math-table.cjs');loaded.require=id=>id==='obsidian'?{getLanguage:()=> 'en'}:require(id);
loaded._compile(buildSync({stdin:{contents:`
 import {createWithSink} from './src/wysimark/sink/editor';
 import {BlockStructurePlugin} from './src/blocks/plugin';
 import {ConvertElementPlugin} from './src/wysimark/convert-element-plugin';
 import {TablePlugin} from './src/wysimark/table-plugin';
 import {MarksPlugin} from './src/wysimark/marks-plugin';
 import {InlineCodePlugin} from './src/wysimark/inline-code-plugin';
 import {applyTextColor,toggleTextColor} from './src/wysimark/marks-plugin/methods/text-color';
 import {applyHighlightColor} from './src/wysimark/marks-plugin/methods/highlight-color';
 import {beginTableCellEdit,handleTableCellKey,isTableCellEditing,selectTableCell,tableCellSelection} from './src/wysimark/table-plugin/cell-selection';
 import {MathPlugin,canInsertMath} from './src/wysimark/math-plugin';
 export {canInsertMath,beginTableCellEdit,handleTableCellKey,isTableCellEditing,selectTableCell,tableCellSelection,applyTextColor,toggleTextColor,applyHighlightColor};
 export const withPlugins=createWithSink([BlockStructurePlugin.fn,ConvertElementPlugin.fn,TablePlugin.fn,MarksPlugin.fn,InlineCodePlugin.fn,MathPlugin.fn]);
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

test('inline formula inside a table cell stays inactive until the cell enters edit mode',()=>{
 const {beginTableCellEdit,handleTableCellKey,isTableCellEditing,selectTableCell,tableCellSelection}=loaded.exports;
 const e=fixture();
 const cellPath=[0,0,0];
 Transforms.select(e,{anchor:Editor.start(e,cellPath),focus:Editor.end(e,cellPath)});
 assert.equal(e.math.insertInline(),true);
 const formulaEntry=[...Editor.nodes(e,{at:cellPath,match:n=>Element.isElement(n)&&n.type==='math-inline'})][0];
 assert(formulaEntry);

 // Cell selection mode: cell is selected, not editing -> formula must not show selection or open on click.
 selectTableCell(e,cellPath);
 assert.equal(isTableCellEditing(e,cellPath),false);
 assert.equal(tableCellSelection(e)?.kind,'cell');

 // Double-clicking / pressing Enter enters cell edit mode.
 assert.equal(beginTableCellEdit(e,cellPath),true);
 assert.equal(isTableCellEditing(e,cellPath),true);
 assert.equal(tableCellSelection(e),undefined);

 // Clicking the formula inside the edited cell selects the formula while remaining in cell-edit mode.
 Transforms.select(e,formulaEntry[1]);
 assert.equal(isTableCellEditing(e,cellPath),true);
 assert.equal(tableCellSelection(e),undefined);

 // Escape returns to cell selection mode.
 assert.equal(handleTableCellKey(e,{key:'Escape'}),true);
 assert.equal(isTableCellEditing(e,cellPath),false);
 assert.equal(tableCellSelection(e)?.kind,'cell');
});

test('cell-level highlight, marks, and text color also apply and toggle on inline formulas',()=>{
 const {selectTableCell,toggleTextColor,applyHighlightColor}=loaded.exports;
 const e=fixture();
 e.children=[{type:'table',columns:[{align:'left'},{align:'left'}],children:[
  {type:'table-row',children:[
   {type:'table-cell',children:[{type:'table-content',children:[{type:'paragraph',children:[
    {text:'启用 '},
    {type:'inline-code',children:[{text:'ILIM'}]},
    {text:' 公式 '},
    {type:'math-inline',latex:'R_{ILIM}=1.1k\\Omega',children:[{text:''}]},
    {text:''},
   ]}]}]},
   cell('other'),
  ]},
 ]}];
 Editor.normalize(e,{force:true});e.history.undos=[];
 const cellPath=[0,0,0];
 const formulaLeaf=()=>[...Editor.nodes(e,{at:cellPath,match:n=>Element.isElement(n)&&n.type==='math-inline'})][0][0].children[0];
 selectTableCell(e,cellPath);

 // Highlight toggle on & off
 e.marksPlugin.toggleHighlight();
 assert.equal(formulaLeaf().highlight,true);
 e.marksPlugin.toggleHighlight();
 assert.equal(formulaLeaf().highlight,undefined);

 // Custom highlight color
 applyHighlightColor(e,'#1677FF');
 assert.equal(formulaLeaf().highlight,true);
 assert.ok(formulaLeaf().inlineStyle?.includes('background-color:'));

 // Bold, strike, underline toggle on & off
 e.marksPlugin.toggleBold();
 e.marksPlugin.toggleStrike();
 e.marksPlugin.toggleUnderline();
 assert.equal(formulaLeaf().bold,true);
 assert.equal(formulaLeaf().strike,true);
 assert.equal(formulaLeaf().underline,true);
 e.marksPlugin.toggleStrike();
 assert.equal(formulaLeaf().strike,undefined);

 // Text color toggle on & off
 toggleTextColor(e,'#DF2A3F');
 assert.ok(formulaLeaf().inlineStyle?.includes('color:#DF2A3F'));
 toggleTextColor(e,'#DF2A3F');
 assert.ok(!formulaLeaf().inlineStyle?.includes('color:#DF2A3F'));
});
