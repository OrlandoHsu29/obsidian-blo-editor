const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const loaded=new Module('drag-auto-scroll.cjs');
loaded._compile(buildSync({entryPoints:['src/blocks/drag-auto-scroll.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,'drag-auto-scroll.cjs');
const {edgeScrollSpeed,AUTO_SCROLL_OUTSIDE}=loaded.exports;

const top=100,bottom=700,edge=40,max=420;

test('the middle of the viewport does not scroll',()=>{
 assert.equal(edgeScrollSpeed(top+edge+1,top,bottom,edge,max),0);
 assert.equal(edgeScrollSpeed((top+bottom)/2,top,bottom,edge,max),0);
 assert.equal(edgeScrollSpeed(bottom-edge-1,top,bottom,edge,max),0);
});

test('the bottom ramps in from zero and peaks just outside the scroller',()=>{
 assert.equal(edgeScrollSpeed(bottom-edge,top,bottom,edge,max),0);
 const quarter=edgeScrollSpeed(bottom-edge/2,top,bottom,edge,max);
 assert(quarter>0&&quarter<max);
 assert(edgeScrollSpeed(bottom,top,bottom,edge,max)>quarter);
 assert.equal(edgeScrollSpeed(bottom+AUTO_SCROLL_OUTSIDE,top,bottom,edge,max),max);
 assert.equal(edgeScrollSpeed(bottom+edge,top,bottom,edge,max),0);
});

test('the top ramps to its cap at the visible edge and stops above it',()=>{
 assert.equal(edgeScrollSpeed(top+edge,top,bottom,edge,max),0);
 const half=edgeScrollSpeed(top+edge/2,top,bottom,edge,max);
 assert(half<0&&half>-max);
 assert.equal(edgeScrollSpeed(top,top,bottom,edge,max),-max);
 assert.equal(edgeScrollSpeed(top-1,top,bottom,edge,max),0,'the toolbar area never accelerates scrolling');
});

test('both directions share the same band and speed profile',()=>{
 for(const offset of [1,8,16,24,32,39]){
  const up=edgeScrollSpeed(top+offset,top,bottom,edge,max,0,0);
  const down=edgeScrollSpeed(bottom-offset,top,bottom,edge,max,0,0);
  assert.equal(up,-down,`offset ${offset}`);
 }
 assert.equal(edgeScrollSpeed(top,top,bottom,edge,max,0,0),-max);
 assert.equal(edgeScrollSpeed(bottom+AUTO_SCROLL_OUTSIDE,top,bottom,edge,max,0,AUTO_SCROLL_OUTSIDE),max);
 assert.equal(edgeScrollSpeed(top-1,top,bottom,edge,max),0);
 assert.equal(edgeScrollSpeed(bottom+AUTO_SCROLL_OUTSIDE+1,top,bottom,edge,max),0);
});

test('a short viewport shrinks the band instead of shrinking the pointer area',()=>{
 const smallBottom=top+90,smallEdge=Math.min(edge,(smallBottom-top)/3);
 assert(smallEdge>0);
 assert.equal(edgeScrollSpeed(top+smallEdge,top,smallBottom,smallEdge,max),0);
 assert.equal(edgeScrollSpeed((top+smallBottom)/2,top,smallBottom,smallEdge,max),0);
});
