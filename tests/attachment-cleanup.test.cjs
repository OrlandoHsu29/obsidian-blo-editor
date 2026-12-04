const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const slate=require('slate');

class TFile {}
const trashEvents=[];
const loaded=new Module('attachment-cleanup.cjs');
loaded.require=id=>{
 if(id==='obsidian')return {TFile,Notice:class{}};
 if(id==='slate')return slate;
 if(id==='./drawings')return {isDrawingFile:()=>false};
 if(id==='./wysimark/utils/translations')return {ui:value=>value};
 if(id==='./attachments')return {
  isNativeAttachmentPath:(app,path)=>{
   const folder=String(app.vault.getConfig?.('attachmentFolderPath')??'/').replace(/^\/+|\/+$/g,'');
   return folder?path.startsWith(folder+'/'):!path.includes('/');
  },
  resolveAttachment:(app,url,sourcePath)=>{
   const target=url.startsWith('wysimark:wiki-embed:')
    ? decodeURIComponent(url.slice('wysimark:wiki-embed:'.length)).split('|')[0]
    : url.split('#')[0];
   return app.metadataCache.getFirstLinkpathDest(target,sourcePath);
  },
 };
 if(id==='./attachment-trash-store')return {
  loadAttachmentTrashStore:async app=>app.storedRecords??[],
  saveAttachmentTrashStore:async(app,records)=>{app.trashSaved.push(records)},
 };
 if(id.startsWith('.'))throw new Error('unexpected module '+id);
 return require(id);
};
loaded._compile(buildSync({entryPoints:['src/attachment-cleanup.ts'],bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','./*','../*'],write:false}).outputFiles[0].text,'attachment-cleanup.cjs');
const {
 CUT_GRACE_MS,
 METADATA_COOLDOWN_MS,
 startAttachmentCleanup,
 watchAttachments,
 notifyAttachmentNoteClosed,
 notifyAttachmentNoteSaved,
 cancelAttachmentCleanup,
 collectAttachmentGarbage,
 disposeAttachmentCleanup,
}=loaded.exports;

const image=(url='附件/a.png')=>({type:'image-block',url,children:[{text:''}]});

function fixture({
 attachmentMode='recommended',
 nativeFolder='附件',
 nativeTrashOption='system',
 stored=[],
 openSource=false,
 filesList=['附件/a.png','附件/b.png'],
}={}){
 trashEvents.length=0;
 let now=1_700_000_000_000,sequence=0;
 const origDateNow=Date.now;
 Date.now=()=>now;
 const timers=new Map(),intervals=new Map();
 global.window={
  setTimeout(fn,ms){const id=++sequence;timers.set(id,{fn,at:now+ms});return id},
  clearTimeout(id){timers.delete(id)},
  setInterval(fn,ms){const id=++sequence;intervals.set(id,{fn,at:now+ms,ms});return id},
  clearInterval(id){intervals.delete(id)},
 };
 const files=new Map();
 const makeFile=path=>{const file=Object.assign(new TFile(),{path,name:path.split('/').pop(),extension:path.split('.').pop(),stat:{size:64}});files.set(path,file);return file};
 for(const p of filesList)makeFile(p);
 const vault={
  getConfig:key=>key==='attachmentFolderPath'?nativeFolder:key==='trashOption'?nativeTrashOption:null,
  getAbstractFileByPath:path=>files.get(path)??null,
  trash:async()=>{throw new Error('use fileManager.trashFile')},
 };
 const leaves=[];
 if(openSource)leaves.push({view:{getViewType:()=>'blo-view',currentFile:{path:'notes/note.md'}}});
 const app={
  vault,
  fileManager:{trashFile:async file=>{trashEvents.push(file.path);files.delete(file.path)}},
  workspace:{iterateAllLeaves:callback=>leaves.forEach(callback)},
  metadataCache:{
   resolvedLinks:{},
   getFirstLinkpathDest:target=>{
    if(files.has(target))return files.get(target);
    for(const file of files.values())if(file.name===target.split('/').pop())return file;
    return null;
   },
  },
  storedRecords:stored,
  trashSaved:[],
 };
 const settings={attachmentMode};
 const editor=children=>{
  const instance={children,wysimark:{readOnly:false},apply(operation){
   if(operation.type==='remove_node')instance.children=instance.children.filter((_,index)=>index!==operation.path[0]);
   else if(operation.type==='insert_node')instance.children=[...instance.children.slice(0,operation.path[0]),operation.node,...instance.children.slice(operation.path[0])];
   else throw new Error('unexpected operation '+operation.type);
  }};
  return instance;
 };
 const settle=async()=>{for(let index=0;index<6;index++)await new Promise(r=>setImmediate(r))};
 const advance=async ms=>{
  now+=ms;
  for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn();}
  await settle();
 };
 const watch=(target,path='notes/note.md')=>watchAttachments(app,{path},target,()=>settings);
 return {
  app,files,editor,watch,settle,advance,trashEvents,settings,
  get now(){return now},
  get saved(){return app.trashSaved},
  get timerCount(){return timers.size+intervals.size},
  setOpenSource(value){leaves.length=0;if(value)leaves.push({view:{getViewType:()=>'blo-view',currentFile:{path:'notes/note.md'}}})},
  start(){startAttachmentCleanup(app,()=>settings)},
  async collect(){await collectAttachmentGarbage(app)},
  dispose(){disposeAttachmentCleanup(app);Date.now=origDateNow},
 };
}

test('removing a reference keeps the file while note is open and cancels on undo',async()=>{
 const f=fixture({openSource:true}),editor=f.editor([image()]);f.watch(editor);
 editor.apply({type:'remove_node',path:[0],node:image()});
 await f.advance(500);
 assert.equal(f.files.has('附件/a.png'),true);
 assert.equal(f.saved.at(-1).length,1);
 assert.equal(f.saved.at(-1)[0].closedAt,null);

 // Even hours later while the note stays open, undo must still work.
 await f.advance(CUT_GRACE_MS*10);
 await f.collect();
 assert.equal(f.files.has('附件/a.png'),true,'open note never loses undoable attachment');

 // Undo cancels candidate immediately.
 editor.apply({type:'insert_node',path:[0],node:image()});
 await f.advance(500);
 assert.deepEqual(f.saved.at(-1),[]);
 f.dispose();
});

test('closing the note starts the 10-minute cut grace window and trashes after expiry + cooldown',async()=>{
 const f=fixture({openSource:true}),editor=f.editor([image()]);f.watch(editor);
 editor.apply({type:'remove_node',path:[0],node:image()});
 await f.advance(500);

 // Close the note -> grace window starts, file still kept for cross-note paste.
 f.setOpenSource(false);
 notifyAttachmentNoteClosed(f.app,'notes/note.md');
 await f.advance(CUT_GRACE_MS-1000);
 await f.collect();
 assert.equal(f.files.has('附件/a.png'),true,'kept during cut grace window');

 // Right after a save, metadata cooldown prevents premature deletion.
 await f.advance(2000);
 notifyAttachmentNoteSaved(f.app);
 await f.collect();
 assert.equal(f.files.has('附件/a.png'),true,'held during metadata cooldown');

 // After cooldown passes, file is trashed cleanly.
 await f.advance(METADATA_COOLDOWN_MS+100);
 await f.collect();
 assert.equal(f.files.has('附件/a.png'),false);
 assert.deepEqual(f.trashEvents,['附件/a.png']);
 f.dispose();
});

test('startup restore timer executes without Promise deadlock and cleans expired prior-session candidates',async()=>{
 const f=fixture({stored:[{path:'附件/a.png',sourcePath:'notes/note.md',removedAt:1_700_000_000_000-CUT_GRACE_MS-5000,closedAt:null}]});
 f.start();
 await f.settle();
 // Fire the real startup setTimeout (15s) — previously deadlocked forever!
 await f.advance(20_000);
 assert.deepEqual(f.trashEvents,['附件/a.png']);
 // Subsequent collect() must also resolve cleanly (not blocked on a deadlocked queue).
 await f.collect();
 assert.equal(f.files.has('附件/a.png'),false);
 f.dispose();
 assert.equal(f.timerCount,0,'dispose clears all timers and intervals');
});

test('custom Obsidian folders and trash options work in recommended mode; native mode never cleans',async()=>{
 const custom=fixture({nativeFolder:'assets',nativeTrashOption:'obsidian',filesList:['assets/x.png']});
 const ed=custom.editor([image('assets/x.png')]);custom.watch(ed);
 ed.apply({type:'remove_node',path:[0],node:image('assets/x.png')});
 await custom.advance(500);
 assert.equal(custom.saved.at(-1).length,1,'works with non-Chinese custom folder and obsidian trash');
 cancelAttachmentCleanup(custom.app,'assets/x.png');
 await custom.advance(500);
 assert.deepEqual(custom.saved.at(-1),[],'cross-note paste cancels pending candidate');
 custom.dispose();

 const native=fixture({attachmentMode:'native'});
 const ned=native.editor([image()]);native.watch(ned);
 ned.apply({type:'remove_node',path:[0],node:image()});
 await native.advance(500);
 assert.deepEqual(native.saved.at(-1)??[],[]);
 native.dispose();
});
