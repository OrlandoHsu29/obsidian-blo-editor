const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');

const obsidian={normalizePath:path=>path.replace(/\\/g,'/')};
const compiled=buildSync({entryPoints:['src/attachment-trash-store.ts'],bundle:true,platform:'node',format:'cjs',write:false,external:['obsidian']}).outputFiles[0].text;
const loaded=new Module('attachment-trash-store.cjs');
loaded.require=id=>id==='obsidian'?obsidian:require(id);
loaded._compile(compiled,'attachment-trash-store.cjs');
const {configureAttachmentTrashStore,loadAttachmentTrashStore,saveAttachmentTrashStore}=loaded.exports;

class Adapter {
 constructor(){this.files=new Map();this.writes=0}
 async exists(path){return this.files.has(path)}
 async read(path){return this.files.get(path)}
 async write(path,data){this.writes++;this.files.set(path,data)}
}
function app(){
 const adapter=new Adapter();
 return {vault:{adapter},adapter};
}
const record={path:'附件/a.png',sourcePath:'notes/note.md',removedAt:1700000000000,closedAt:null};

test('pending removals round-trip through the plugin folder',async()=>{
 const a=app();
 configureAttachmentTrashStore(a,'.obsidian/plugins/blo-editor');
 await saveAttachmentTrashStore(a,[record]);
 assert.equal(a.adapter.writes,1);
 assert(a.adapter.files.has('.obsidian/plugins/blo-editor/attachment-trash.json'));
 assert.deepEqual(await loadAttachmentTrashStore(a),[record]);
});

test('missing, corrupt, v1 legacy or partially invalid stores degrade safely',async()=>{
 const a=app();
 configureAttachmentTrashStore(a,'.obsidian/plugins/blo-editor');
 assert.deepEqual(await loadAttachmentTrashStore(a),[],'a missing file is an empty bin');

 await a.adapter.write('.obsidian/plugins/blo-editor/attachment-trash.json','{not json');
 const original=console.error;console.error=()=>{};
 assert.deepEqual(await loadAttachmentTrashStore(a),[]);
 const legacy={path:'附件/old.png',sourcePath:'notes/old.md',urls:['附件/old.png'],expiresAt:1700000050000};
 await a.adapter.write('.obsidian/plugins/blo-editor/attachment-trash.json',JSON.stringify({version:2,records:[record,{path:1},null,legacy]}));
 const records=await loadAttachmentTrashStore(a);
 console.error=original;
 assert.deepEqual(records.map(item=>item.path),['附件/a.png','附件/old.png']);
 assert.equal(records[1].closedAt,1700000050000);
});

test('without a configured plugin folder nothing is written or read',async()=>{
 const a=app();
 await saveAttachmentTrashStore(a,[record]);
 assert.equal(a.adapter.writes,0);
 assert.deepEqual(await loadAttachmentTrashStore(a),[]);
});
