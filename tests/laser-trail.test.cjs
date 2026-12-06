const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),Module=require('node:module');
const loaded=new Module('laser-trail.cjs');loaded._compile(buildSync({entryPoints:['src/presentation/laser-trail.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,'laser-trail.cjs');
const {LaserTrail,LaserPointer,DEFAULT_LASER_COLOR,LASER_DECAY_TIME,LASER_DECAY_LENGTH,LASER_STREAMLINE,easeOut,fillLaserOutline}=loaded.exports;

test('laser matches Excalidraw constants and easeOut curve',()=>{
 assert.equal(DEFAULT_LASER_COLOR,'red');
 assert.equal(LASER_DECAY_TIME,1000);
 assert.equal(LASER_DECAY_LENGTH,50);
 assert.equal(LASER_STREAMLINE,0.4);
 assert.equal(easeOut(0),0);
 assert.equal(easeOut(1),1);
 assert(Math.abs(easeOut(0.5)-(1-Math.pow(0.5,4)))<1e-12);
});

test('laser only draws while held, then decays by time and length until idle',()=>{
 const trail=new LaserTrail();
 trail.move(10,10,0);
 assert.deepEqual(trail.sample(0),{outlines:[],active:false,time:0});
 trail.begin(0,0,0);
 trail.move(20,0,10);
 trail.move(40,0,20);
 trail.move(60,0,30);
 const live=trail.sample(30);
 assert.equal(live.active,true);
 assert.equal(live.outlines.length,1);
 assert(live.outlines[0].length>=4);
 trail.end(30);
 const fading=trail.sample(500);
 assert.equal(fading.active,true);
 assert.equal(fading.outlines.length,1);
 // After DECAY_TIME (1000ms) from the last point (t=30), the released trail disappears and becomes idle.
 const gone=trail.sample(1040);
 assert.equal(gone.active,false);
 assert.equal(gone.outlines.length,0);
});

test('separate strokes remain independent past trails while fading',()=>{
 const trail=new LaserTrail();
 trail.begin(0,0,0);trail.move(30,0,20);trail.move(60,0,40);trail.end(40);
 trail.begin(0,100,200);trail.move(30,100,220);trail.move(60,100,240);trail.end(240);
 assert.equal(trail.sample(300).outlines.length,2);
 // First stroke expires after t=1040, second stroke remains until t=1240.
 const onlySecond=trail.sample(1100);
 assert.equal(onlySecond.outlines.length,1);
 assert(onlySecond.outlines[0].every(([,y])=>y>50));
 assert.equal(trail.sample(1300).active,false);
});

test('long held stroke decays tail by DECAY_LENGTH (50 points) just like Excalidraw',()=>{
 const trail=new LaserTrail();
 trail.begin(0,0,0);
 for(let i=1;i<=120;i++)trail.move(i*5,0,i*4);
 const {outlines}=trail.sample(480);
 assert.equal(outlines.length,1);
 // Points more than 50 samples behind the head have l=0 and are dropped from the visible ribbon.
 const minX=Math.min(...outlines[0].map(([x])=>x));
 assert(minX>300,`expected tail beyond DECAY_LENGTH to trim (minX=${minX})`);
});

test('fillLaserOutline emits smooth quadratic bezier path matching getSvgPathFromStroke',()=>{
 const ptr=new LaserPointer({simplify:0,streamline:0.4});
 ptr.addPoint([0,0,0]);ptr.addPoint([20,0,10]);ptr.addPoint([40,10,20]);ptr.addPoint([60,10,30]);
 const outline=ptr.getStrokeOutline();
 const ops=[];
 fillLaserOutline({beginPath(){ops.push('begin')},moveTo(){ops.push('move')},quadraticCurveTo(){ops.push('quad')},closePath(){ops.push('close')},fill(){ops.push('fill')}},outline);
 assert.equal(ops[0],'begin');
 assert.equal(ops[1],'move');
 assert.equal(ops.filter(o=>o==='quad').length,outline.length-2);
 assert.deepEqual(ops.slice(-2),['close','fill']);
});
