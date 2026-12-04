const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');

class WorkspaceLeaf {
 constructor(view){this.view=view}
 setEphemeralState(state){this.applied=state}
}
class MarkdownView {
 constructor(file){this.file=file}
}
const obsidian={WorkspaceLeaf,MarkdownView};
const compiled=buildSync({entryPoints:['src/native-navigation.ts'],bundle:true,platform:'node',format:'cjs',write:false,external:['obsidian']}).outputFiles[0].text;
const loaded=new Module('native-navigation.cjs');
loaded.require=id=>id==='obsidian'?obsidian:require(id);
loaded._compile(compiled,'native-navigation.cjs');
const {installNativeNavigationBridge,disposeNativeNavigationBridge,takeNativeNavigation}=loaded.exports;

function leaf(file, isMarkdown=true){
 const view=isMarkdown?new MarkdownView({path:file}):{file:{path:file}};
 return new WorkspaceLeaf(view);
}

test('search navigation applied to the native view is handed to its replacement',()=>{
 installNativeNavigationBridge();
 const target=leaf('notes/a.md');
 const state={match:{content:'text',matches:[[0,4]]}};
 target.setEphemeralState(state);
 assert.equal(target.applied,state,'the native view still receives the state');
 assert.equal(takeNativeNavigation(target,'notes/a.md'),state);
 assert.equal(takeNativeNavigation(target,'notes/a.md'),undefined,'each state is consumed once');
 disposeNativeNavigationBridge();
});

test('states for another note or another view type are not reused',()=>{
 installNativeNavigationBridge();
 const target=leaf('notes/a.md');
 target.setEphemeralState({subpath:'#^block'});
 assert.equal(takeNativeNavigation(target,'notes/b.md'),undefined);
 assert.equal(takeNativeNavigation(target,'notes/a.md'),undefined,'a mismatched read forgets the entry');

 const other=leaf('notes/a.md',false);
 other.setEphemeralState({line:3});
 assert.equal(takeNativeNavigation(other,'notes/a.md'),undefined,'only native Markdown views are bridged');
 disposeNativeNavigationBridge();
});

test('plain non-navigation states are ignored and the patch is reversible',()=>{
 const original=WorkspaceLeaf.prototype.setEphemeralState;
 installNativeNavigationBridge();
 const target=leaf('notes/a.md');
 target.setEphemeralState({focus:true});
 assert.equal(takeNativeNavigation(target,'notes/a.md'),undefined);
 disposeNativeNavigationBridge();
 assert.equal(WorkspaceLeaf.prototype.setEphemeralState,original,'the prototype method is restored');
 const after=leaf('notes/a.md');
 after.setEphemeralState({line:1});
 assert.equal(takeNativeNavigation(after,'notes/a.md'),undefined);
});
