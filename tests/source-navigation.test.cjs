const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');

const entry=`
export {createEditor,Node} from 'slate';
export {locateSearchMatch,lineNumberAt,stripInlineMarkdown} from './src/search/source-navigation';
export {parse} from './src/wysimark/convert/parse';
export {serialize} from './src/wysimark/convert/serialize';
`;
const compiled=buildSync({stdin:{contents:entry,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['obsidian','slate','slate-history']}).outputFiles[0].text;
const loaded=new Module('source-navigation.cjs');
loaded.require=id=>id==='obsidian'?{}:require(id);
loaded._compile(compiled,'source-navigation.cjs');
const {createEditor,Node,locateSearchMatch,lineNumberAt,parse,serialize}=loaded.exports;

function fixture(markdown){
 const editor=createEditor();
 editor.children=parse(markdown);
 return editor;
}

test('duplicate needles across blocks resolve to the exact matched block using context and position',()=>{
 const raw='Alpha match here.\n\nMiddle paragraph.\n\nBeta match here.';
 const editor=fixture(raw);
 const firstAt=raw.indexOf('match');
 const secondAt=raw.indexOf('match',firstAt+1);
 const first=locateSearchMatch(editor,raw,[firstAt,firstAt+5]);
 const second=locateSearchMatch(editor,raw,[secondAt,secondAt+5]);
 assert.equal(first.blockIndex,0);
 assert.equal(first.range.focus.path[0],0);
 assert.equal(second.blockIndex,2);
 assert.equal(second.range.focus.path[0],2);
});

test('duplicate needles inside one block pick the right occurrence case-insensitively',()=>{
 const raw='One Needle and another needle here.';
 const editor=fixture(raw);
 const firstAt=raw.indexOf('Needle');
 const secondAt=raw.indexOf('needle',firstAt+1);
 const first=locateSearchMatch(editor,raw,[firstAt,firstAt+6]);
 const second=locateSearchMatch(editor,raw,[secondAt,secondAt+6]);
 assert.equal(first.blockIndex,0);
 assert.equal(second.blockIndex,0);
 assert(first.range.anchor.offset<second.range.anchor.offset);
});

test('frontmatter with CRLF and non-canonical disk spacing still locate the exact block',()=>{
 const raw='---\r\ntitle: note\r\ntags:\r\n  - test\r\n---\r\n\r\nFirst block.\r\n\r\n\r\n\r\nTarget **keyword** here.\r\n';
 const body=raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/,'');
 const editor=fixture(body);
 const at=raw.indexOf('keyword');
 const hit=locateSearchMatch(editor,raw,[at,at+7]);
 assert.equal(Node.string(editor.children[hit.blockIndex]),'Target keyword here.');
 assert.equal(hit.range.focus.path[0],hit.blockIndex);
});

test('match spanning inline Markdown formatting still locates rendered text',()=>{
 const raw='Intro\n\nAlpha **bold** word here.';
 const editor=fixture(raw);
 const snippet='Alpha **bold**';
 const at=raw.indexOf(snippet);
 const hit=locateSearchMatch(editor,raw,[at,at+snippet.length]);
 assert.equal(hit.blockIndex,1);
 assert(hit.range,'stripped inline markdown locates the rendered range');
 assert.equal(hit.range.focus.path[0],1);
});

test('works with Blo block metadata comments and falls back gracefully on frontmatter / non-rendered syntax',()=>{
 const elements=parse('- one\n    - nested\n\nTarget text.');
 elements[0].__collapsed=true;
 const saved=serialize(elements);
 assert(saved.includes('wysimark-block:v1'));
 const editor=createEditor();
 editor.children=elements;
 const at=saved.indexOf('Target');
 const hit=locateSearchMatch(editor,saved,[at,at+6]);
 assert.equal(Node.string(editor.children[hit.blockIndex]),'Target text.');

 const fm='---\ntitle: secret\n---\nBody';
 const fmEditor=fixture('Body');
 assert.equal(locateSearchMatch(fmEditor,fm,[fm.indexOf('secret'),fm.indexOf('secret')+6]),undefined);
});

test('line numbers count LF offsets only',()=>{
 const text='a\nb\n\nc';
 assert.equal(lineNumberAt(text,0),0);
 assert.equal(lineNumberAt(text,2),1);
 assert.equal(lineNumberAt(text,4),2);
 assert.equal(lineNumberAt(text,text.length),3);
 assert.equal(lineNumberAt(text,-4),0);
 assert.equal(lineNumberAt(text,999),3);
});
