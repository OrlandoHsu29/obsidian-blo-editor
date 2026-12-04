const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');

let locateCalls=[];
let locateResult;
const navigationStub={
 locateSearchMatch:(editor,content,hit)=>{locateCalls.push({editor,content,hit});return locateResult;},
};

function compile(path,external,requireFn){
 const m=new Module(path);m.require=requireFn;
 m._compile(buildSync({entryPoints:[path],bundle:true,platform:'node',format:'cjs',external,write:false,jsx:'automatic'}).outputFiles[0].text,path);
 return m.exports;
}
class FileView { setEphemeralState(){} }
const identity=()=>{};
const stub=new Proxy(identity,{get:()=>identity});
const obsidian={FileView,Notice:class{},TFile:class{},Scope:class{}};
const sync={NoteSync:class{},NoteSyncConflict:class extends Error{},validateWrite:()=>{},lockElement:()=>()=>{}};
const loaded=compile('src/BloView.tsx',['./*','obsidian','react','react/*','react-dom/*','slate','slate-react','@emotion/*'],id=>{
 if(id==='obsidian')return obsidian;
 if(id==='slate')return require('slate');
 if(id==='./note-sync')return sync;
 if(id==='./search/source-navigation')return navigationStub;
 return new Proxy({__esModule:true,default:stub},{get:(o,k)=>k in o?o[k]:stub});
});
const BloView=loaded.BloView;

function fixture(overrides={}){
 locateCalls=[];
 const file={path:'notes/note.md'};
 const view=Object.create(BloView.prototype);
 view.currentFile=file;
 view.editorFile=file;
 view.editor={children:[0,1,2].map(index=>({type:'paragraph',children:[{text:'block '+index}]})),getMarkdown:()=>''};
 view.readOnly=true;
 view.blockNavigationTimer=null;
 view.frontmatter='';
 view.shownMatches=[];
 view.flashedBlocks=[];
 view.findBar={showMatch:range=>view.shownMatches.push(range),clearMatch:()=>{}};
 view.contentEl={ownerDocument:{defaultView:{requestAnimationFrame:fn=>fn(),setTimeout:()=>1,clearTimeout:()=>{}}}};
 view.clearSearchFlash=()=>{};
 view.watchSearchClose=()=>{};
 view.revealSearchBlock=(_editor,_node,index)=>{const el={index,scrollIntoView:()=>{}};return el;};
 view.flashSearchBlock=el=>{if(el)view.flashedBlocks.push(el.index);};
 view.navigateToHeading=(heading,line)=>{view.headingFallback={heading,line};};
 Object.assign(view,overrides);
 return view;
}

test('a sidebar search result locates and highlights its block and matched range',()=>{
 const body='alpha\nbeta\nneedle here';
 const view=fixture();
 const range={anchor:{path:[2,0],offset:0},focus:{path:[2,0],offset:6}};
 locateResult={blockIndex:2,range};
 const start=body.indexOf('needle');
 view.setEphemeralState({match:{content:body,matches:[[start,start+6]]}});
 assert.equal(locateCalls.length,1);
 assert.deepEqual(locateCalls[0].hit,[start,start+6]);
 assert.deepEqual(view.shownMatches,[range]);
 assert.deepEqual(view.flashedBlocks,[2]);
});

test('malformed search match falls back to state.line instead of swallowing navigation',()=>{
 const view=fixture();
 view.setEphemeralState({match:{content:'text',matches:[]},line:5});
 assert.equal(locateCalls.length,0);
 assert.deepEqual(view.headingFallback,{heading:'',line:5});
});

test('invalid match ranges without line are ignored safely',()=>{
 const view=fixture();
 view.setEphemeralState({match:{content:'text',matches:[[5,2]]}});
 view.setEphemeralState({match:{content:'text',matches:[[0,99]]}});
 view.setEphemeralState({match:{content:42,matches:[[0,1]]}});
 assert.equal(locateCalls.length,0);
 assert.equal(view.shownMatches.length,0);
});
