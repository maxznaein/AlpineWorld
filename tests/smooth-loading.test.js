import test from 'node:test'
import assert from 'node:assert/strict'
import {loadPacer,nextPaint,settleDraw,launchClock} from '../src/governor.js'
test('one paint before costly preparation; cheap stages coalesce and forced start view paints',async()=>{
 let t=0;const names=[],p=loadPacer({now:()=>t,stage:n=>names.push(n),paint:async()=>{t+=7}})
 await p('mountain',true);t+=3;await p('sky');t+=5;await p('snow');t+=9;await p('lifts');await p('start',true)
 assert.deepEqual(names,['mountain','lifts','start'])
})
test('hidden tab and environments without rAF cannot hang preparation',async()=>{
 for(const win of [{document:{hidden:true},requestAnimationFrame:()=>assert.fail('hidden rAF')},{}])
  await nextPaint({...win,setTimeout})
})
test('throttled rAF falls back once and cancels pending callback',async()=>{
 let cb,frame=0;const win={setTimeout:f=>{cb=f;return 6},clearTimeout:id=>assert.equal(id,6),requestAnimationFrame:()=>12,cancelAnimationFrame:id=>{assert.equal(id,12);frame++}}
 const p=nextPaint(win);cb();await p;assert.equal(frame,1)
})
test('warm-up fence only polls with zero blocking time; cleanup on finish, cap and errors',async()=>{
 for(const how of ['done','timeout','error']){
  let t=0,n=0,del=0,flushed=0
  const gl={SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,fenceSync:(condition,flags)=>{assert.equal(condition,1);assert.equal(flags,0);return 7},flush:()=>flushed++,deleteSync:f=>{assert.equal(f,7);del++},clientWaitSync:(f,y,ns)=>{assert.deepEqual([f,y,ns],[7,0,0]);if(how==='error')throw Error('lost');return how==='done'&&n>1?0:2}}
  const action=settleDraw(gl,async()=>{t+=100;n++},()=>t)
  if(how==='error')await assert.rejects(action,/lost/);else await action
  assert.equal(del,1);assert.equal(flushed,1);assert(n<20);if(how==='done')assert.equal(n,2)
 }
})
test('unsupported or lost context does no warm-up work',async()=>{
 const no=()=>assert.fail('unexpected call')
 await settleDraw(null,no);await settleDraw({isContextLost:()=>true,fenceSync:no,clientWaitSync:no},no)
})

test('solo start uses real foreground seconds even when rendering takes several seconds',()=>{
 let a=2.52;for(const ms of [310,1100,290,830])a=launchClock(a,ms)
 assert(Math.abs(a+.01)<1e-10)
 assert.equal(launchClock(2.52,-80),2.52)
 assert.equal(launchClock(2.52,NaN),2.52)
 assert.equal(launchClock(2.52,0),2.52) // reset on resume
 assert.equal(Math.min(.16,Math.max(0,-launchClock(2.52,8000))),.16) // no catch-up burst
})
