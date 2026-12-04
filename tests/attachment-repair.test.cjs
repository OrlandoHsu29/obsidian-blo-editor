const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild'),Module=require('node:module');
class TFile{constructor(path,size=10){this.path=path;this.name=path.split('/').pop();this.extension=this.name.split('.').pop();this.stat={size}}}
class TFolder{constructor(path){this.path=path}}
const cancelled=[];
const loaded=new Module('attachment-repair.cjs');
loaded.require=id=>{
 if(id==='obsidian')return {TFile,TFolder,normalizePath:p=>p.replace(/^\/+|\/+$/g,'').replace(/\/+/g,'/')};
 if(id==='./attachment-cleanup')return {cancelAttachmentCleanup:(_app,path)=>cancelled.push(path)};
 return require(id);
};
loaded._compile(buildSync({stdin:{contents:`
 export {annotateCopiedAttachments,rebasePastedAttachmentFragment} from './src/attachment-repair';
 export {relativeAttachmentUrl,nativeAttachmentFolder,isNativeAttachmentPath,targetAttachmentPath} from './src/attachments';
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['obsidian','slate','./attachment-cleanup'],write:false}).outputFiles[0].text,'attachment-repair.cjs');
const {
 annotateCopiedAttachments,rebasePastedAttachmentFragment,
 relativeAttachmentUrl,nativeAttachmentFolder,isNativeAttachmentPath,targetAttachmentPath,
}=loaded.exports;

function fixture(vaultFiles=[]){
 cancelled.length=0;
 const files=new Map(vaultFiles.map(path=>[path,new TFile(path)]));
 const app={
  vault:{
   getAbstractFileByPath:path=>files.get(path)??null,
   getConfig:()=>'附件',
  },
  metadataCache:{
   getFirstLinkpathDest:(target,sourcePath)=>{
    if(files.has(target))return files.get(target);
    const base=sourcePath?sourcePath.split('/').slice(0,-1):[];
    const parts=[...base,...target.split('/')];
    const resolved=[];
    for(const part of parts){if(part==='..')resolved.pop();else if(part&&part!=='.')resolved.push(part)}
    return files.get(resolved.join('/'))??null;
   },
  },
 };
 return {app,files};
}

test('annotateCopiedAttachments + rebasePastedAttachmentFragment resolves exact file even when another folder has the same filename',()=>{
 const {app}=fixture(['folderA/assets/image.png','folderB/assets/image.png']);
 const source=[{type:'image-block',url:'assets/image.png#srcSize=400x300',children:[{text:''}]}];
 const copied=annotateCopiedAttachments(app,source,'folderA/noteA.md');
 assert.equal(copied[0].__vaultPath,'folderA/assets/image.png');
 assert.equal(source[0].__vaultPath,undefined,'source editor node is not mutated');

 // Pasting into folderB/sub/noteB.md must point back to folderA/assets/image.png, NOT folderB/assets/image.png!
 const rebased=rebasePastedAttachmentFragment(app,copied,'folderB/sub/noteB.md');
 assert.equal(rebased[0].url,'../../folderA/assets/image.png#srcSize=400x300');
 assert.equal('__vaultPath' in rebased[0],false,'transient __vaultPath is stripped before insert');
 assert.deepEqual(cancelled,['folderA/assets/image.png'],'cross-note paste cancels GC candidate');
});

test('remote, data, and wiki image URLs keep their URLs intact while stripping transient metadata',()=>{
 const {app}=fixture(['附件/a.png']);
 for(const url of ['https://example.com/a.png','data:image/png;base64,abc','wysimark:wiki-embed:%E9%99%84%E4%BB%B6%2Fa.png']){
  const fragment=[{type:'image-block',url,__vaultPath:'附件/a.png',children:[{text:''}]}];
  const rebased=rebasePastedAttachmentFragment(app,fragment,'a/b/note.md');
  assert.equal(rebased[0].url,url);
  assert.equal('__vaultPath' in rebased[0],false);
 }
});

test('relative path and targetAttachmentPath helpers handle all Obsidian folder modes',()=>{
 assert.equal(relativeAttachmentUrl('a/b/c/MOS.md','附件/a.png'),'../../../%E9%99%84%E4%BB%B6/a.png');
 assert.equal(relativeAttachmentUrl('note.md','附件/a.png','#srcSize=1x1'),'%E9%99%84%E4%BB%B6/a.png#srcSize=1x1');
 const app=config=>({vault:{getConfig:()=>config}});
 assert.equal(nativeAttachmentFolder(app('/'),'notes/deep/a.md'),'');
 assert.equal(nativeAttachmentFolder(app('./'),'notes/deep/a.md'),'notes/deep');
 assert.equal(nativeAttachmentFolder(app('./assets'),'notes/deep/a.md'),'notes/deep/assets');
 assert.equal(nativeAttachmentFolder(app('附件'),'notes/deep/a.md'),'附件');
 assert.equal(targetAttachmentPath(app('./assets'),'hash-pic.png','notes/deep/a.md'),'notes/deep/assets/hash-pic.png');
 assert.equal(targetAttachmentPath(app('/'),'hash-pic.png','notes/deep/a.md'),'hash-pic.png');
 assert.equal(isNativeAttachmentPath(app('附件'),'附件/x.png','notes/deep/a.md'),true);
 assert.equal(isNativeAttachmentPath(app('附件'),'notes/x.png','notes/deep/a.md'),false);
 assert.equal(isNativeAttachmentPath(app('./'),'notes/deep/x.png','notes/deep/a.md'),true);
});
