import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import {touchy,framed,askTilt,tiltNeedsAsk,keepGraphics,graphics,HERE,ALLOW} from '../src/ios.js'

const wait=ms=>new Promise(r=>setTimeout(r,ms))

test('compat.js gives Safari 15.0-15.3 the built-ins it lacks, and leaves real ones alone',()=>{
  // A fresh realm without them, so this process's own built-ins are never touched.
  const ctx=vm.createContext({})
  vm.runInContext(`delete Object.hasOwn;delete Array.prototype.at;delete String.prototype.at;delete Array.prototype.findLast;delete Array.prototype.findLastIndex;delete Object.getPrototypeOf(Int8Array.prototype).at`,ctx)
  assert.equal(vm.runInContext(`typeof Object.hasOwn+typeof [].at+typeof ''.at+typeof [].findLast`,ctx),'undefinedundefinedundefinedundefined')
  vm.runInContext(fs.readFileSync(new URL('../src/compat.js',import.meta.url),'utf8'),ctx)
  const got=vm.runInContext(`JSON.stringify({
    own:[Object.hasOwn({a:1},'a'),Object.hasOwn({a:1},'toString'),Object.hasOwn(Object.create({a:1}),'a'),Object.hasOwn('ab','1')],
    at:[[1,2,3].at(0),[1,2,3].at(-1),[1,2,3].at(-4)===undefined,[1,2,3].at(3)===undefined,[1,2,3].at(1.7),[1,2,3].at('x'),[].at(0)===undefined],
    str:['hello'.at(-1),'hello'.at(1),'hi'.at(5)===undefined],
    last:[[1,2,3,4].findLast(x=>x%2),[1,2,3,4].findLastIndex(x=>x%2),[1,2].findLast(x=>x>5)===undefined,[1,2].findLastIndex(x=>x>5)],
    typed:[new Float32Array([1,2,3]).at(-1),new Uint8Array([4,5]).at(0)],
    hidden:[Object.keys(Array.prototype).length,(()=>{const k=[];for(const i in [7,8])k.push(i);return k.join()})(),Object.getOwnPropertyDescriptor(Array.prototype,'at').enumerable]
  })`,ctx)
  assert.deepEqual(JSON.parse(got),{own:[true,false,false,true],at:[1,3,true,true,2,1,true],str:['o','e',true],last:[3,2,true,-1],typed:[3,4],hidden:[0,'0,1',false]})
  // Where the browser has them, compat.js changes nothing.
  const real=vm.createContext({})
  const before=vm.runInContext('[Object.hasOwn,Array.prototype.at,String.prototype.at,Array.prototype.findLast]',real)
  vm.runInContext(fs.readFileSync(new URL('../src/compat.js',import.meta.url),'utf8'),real)
  const after=vm.runInContext('[Object.hasOwn,Array.prototype.at,String.prototype.at,Array.prototype.findLast]',real)
  for(let i=0;i<before.length;i++)assert.equal(after[i],before[i])
  assert.match(fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8'),/^import '\.\/compat\.js'\n/,'the very first import of the game')
})

test('An iPad with a keyboard or trackpad is still a touch device',()=>{
  const env=(coarse,points)=>({matchMedia:()=>({matches:coarse}),navigator:{maxTouchPoints:points}})
  assert.equal(touchy(env(true,5)),true,'a phone')
  assert.equal(touchy(env(false,5)),true,'an iPad with a Magic Keyboard reports a fine pointer')
  assert.equal(touchy(env(false,0)),false,'a Mac')
  assert.equal(touchy(env(false,1)),false,'one touch point is a pen tablet or an emulator, not a touch screen')
  assert.equal(touchy({}),false)
  assert.equal(framed({top:1,self:1}),false)
  assert.equal(framed({top:1,self:2}),true)
  assert.equal(framed({get top(){throw new Error('cross-origin')},self:1}),true)
})

// A window with motion sensors: `answer` is what iOS's question resolves to,
// or an Error to reject with; no `answer` means no question (Android, desktop).
function motion({answer,framedIn=false,reading=true}={}){
  const on=new Set(),calls=[]
  const D=function(){}
  if(answer!==undefined)D.requestPermission=()=>{calls.push('ask');if(answer instanceof Error)throw answer;return Promise.resolve(answer)}
  const env={DeviceOrientationEvent:D,self:1,top:framedIn?2:1,
    addEventListener:(k,f)=>{if(k==='deviceorientation'){on.add(f);if(reading)setTimeout(()=>f({beta:3,gamma:-4}),5)}},
    removeEventListener:(k,f)=>on.delete(f)}
  return {env,calls,on}
}

test('Tilt: asked for synchronously, and a refusal, a frame or silence turns the switch off with the reason',async()=>{
  assert.equal(await askTilt({}),HERE,'no sensors at all')
  let m=motion({answer:'denied'})
  const p=askTilt(m.env,50)
  assert.deepEqual(m.calls,['ask'],'the question is put before anything is awaited, while the tap still counts')
  assert.equal(await p,ALLOW)
  m=motion({answer:'denied',framedIn:true})
  assert.equal(await askTilt(m.env,50),HERE,'in a private page the frame refuses it: simply not available')
  m=motion({answer:new Error('NotAllowedError')})
  assert.equal(await askTilt(m.env,50),HERE)
  assert.equal(tiltNeedsAsk(m.env),true,'a refusal is not remembered as a grant')
  // Android or a desktop: nothing to ask, but readings must come.
  m=motion({reading:false})
  assert.equal(await askTilt(m.env,40),HERE,'on and silent is not allowed')
  assert.equal(m.on.size,0,'the listener is taken away again')
  m=motion()
  assert.equal(await askTilt(m.env,500),true)
  // iOS: granted, and readings arrive.
  m=motion({answer:'granted'})
  const two=[askTilt(m.env,500),askTilt(m.env,500)]
  assert.equal(two[0],two[1],'one question at a time')
  assert.deepEqual(await Promise.all(two),[true,true])
  assert.equal(m.calls.length,1)
  assert.equal(tiltNeedsAsk(m.env),false,'granted is remembered for the rest of the visit')
})

test('Tap guard: no pinch zoom, storage kept once, tilt asked on a finished tap but not by its own switch',async()=>{
  const {guardPage}=await import('../src/ios.js?guard')
  const on={}
  const doc={addEventListener:(k,f,o)=>(on[k]??=[]).push({f,o})}
  let persisted=0,tilt=true,off=[]
  const m=motion({answer:'denied'})
  m.env.navigator={storage:{persist(){persisted++;return Promise.resolve(true)}}}
  guardPage(doc,{tilt:()=>tilt,off:r=>off.push(r)},m.env)
  for(const g of ['gesturestart','gesturechange','gestureend']){
    assert.equal(on[g].length,1,g)
    assert.equal(on[g][0].o.passive,false,'a passive listener could not stop Safari zooming')
    let stopped=false;on[g][0].f({preventDefault(){stopped=true}})
    assert.ok(stopped,g)
  }
  assert.equal(on.touchmove,undefined,'lists still scroll')
  const tap=(k,target={closest:()=>null})=>on[k].forEach(h=>h.f({target}))
  tap('click',{closest:s=>s==='[data-do="set:tilt"]'?{}:null})
  assert.equal(m.calls.length,0,'the switch asks in its own click')
  assert.equal(persisted,1)
  tap('touchend');tap('click')
  assert.equal(persisted,1,'once')
  assert.equal(m.calls.length,1,'a finished touch asks, its click does not ask again')
  await wait(10)
  assert.deepEqual(off,[ALLOW])
  tilt=false;tap('touchend')
  assert.equal(m.calls.length,1,'nothing asked with the switch off')
  assert.doesNotThrow(()=>guardPage(null))
})

test('A lost graphics context pauses and comes back; with no context back it fails as before',async()=>{
  const make=()=>{const on={},doc={hidden:false,addEventListener:(k,f)=>(on['doc:'+k]=f)};return {on,doc,canvas:{addEventListener:(k,f)=>(on[k]=f)}}}
  let {on,doc,canvas}=make(),log=[]
  keepGraphics(canvas,{lost:()=>log.push('lost'),back:()=>log.push('back'),fail:()=>log.push('fail'),wait:30,doc})
  let prevented=false
  on.webglcontextlost({preventDefault(){prevented=true}})
  assert.ok(prevented,'without preventDefault the browser never gives it back')
  assert.equal(graphics.lost,true,'the game stops drawing')
  await wait(10)
  on.webglcontextrestored()
  assert.equal(graphics.lost,false)
  await wait(40)
  assert.deepEqual(log,['lost','back'],'no failure once restored')
  ;({on,doc,canvas}=make());log=[]
  keepGraphics(canvas,{lost:()=>log.push('lost'),back:()=>log.push('back'),fail:()=>log.push('fail'),wait:30,doc})
  doc.hidden=true
  on.webglcontextlost({preventDefault(){}})
  await wait(80)
  assert.deepEqual(log,['lost'],'not failed while the page is hidden: iOS gives it back on return')
  doc.hidden=false;on['doc:visibilitychange']()
  await wait(45)
  assert.deepEqual(log,['lost','fail'])
  graphics.lost=false
})
