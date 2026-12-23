import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVR,eyeHeight,immersiveSupported,snapAngle,vrBase,xrInput,xrPixelScale,xrRate,xrToggles} from '../src/vr.js'

const noop=()=>{}
async function settle(fn){
  for(let i=0;i<30;i++){
    if(fn())return
    await new Promise(r=>setImmediate(r))
  }
  assert.ok(fn(),'XR state did not settle')
}
class Item extends EventTarget{
  constructor(){super();this.style={};this.hidden=this.disabled=false}
  remove(){this.owner?.delete(this.id)}
  click(){this.dispatchEvent(new Event('click'))}
}
const ink={clearRect:noop,fillRect:noop,fillText:noop}
function documentFor(){
  const items=new Map()
  return {
    items,body:{append(e){items.set(e.id,e);e.owner=items}},
    createElement:k=>k==='canvas'?{getContext:()=>ink}:new Item()
  }
}
function gamepad(side){
  return {handedness:side,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}
}
class Session extends EventTarget{
  constructor({rates=[72,90]}={}){
    super();this.visibilityState='visible';this.inputSources=[gamepad('left'),gamepad('right')]
    this.supportedFrameRates=new Float32Array(rates)
  }
  updateTargetFrameRate(rate){this.want=rate;return Promise.resolve()}
  end(){this.ends=(this.ends||0)+1;this.dispatchEvent(new Event('end'));return Promise.resolve()}
  see(s){this.visibilityState=s;this.dispatchEvent(new Event('visibilitychange'))}
}
function fixture(session,api={},worldOps={}){
  const doc=documentFor(),log=[],ref=new EventTarget()
  const xr={
    enabled:false,isPresenting:false,
    setReferenceSpaceType(v){log.push(['reference',v])},
    setFramebufferScaleFactor(v){log.push(['scale',v])},
    setFoveation(v){log.push(['foveation',v])},
    setAnimationLoop(fn){this.loop=fn},
    getReferenceSpace(){return ref},
    async setSession(s){
      this.session=s;this.isPresenting=true
      s.addEventListener('end',()=>{this.isPresenting=false})
    }
  }
  const world={
    camera:new T.PerspectiveCamera(),scene:new T.Scene(),rung:2,mode:'menu',
    renderer:{xr,setAnimationLoop:value=>xr.setAnimationLoop(value)},
    setRung(n){this.rung=n;log.push(['rung',n])},
    view(k){this.mode=k;log.push(['view',k])},
    async load(c,board,look){this.c=c;log.push(['load',c.m.id,c.route,c.mode,board,look]);return true},
    frame(dt,r,freeze){this.last={dt,r,freeze}},
    ...worldOps
  }
  const args={world,doc,api:{
    isSessionSupported:async mode=>mode==='immersive-vr',
    requestSession:async(...props)=>{log.push(['request',...props]);return session},
    ...api
  },
    look:()=>({helmet:0}),hold:()=>log.push(['hold']),restore:async()=>{log.push(['restore']);world.mode='menu'},
    returned:()=>log.push(['returned']),tell:s=>log.push(['tell',s])}
  return {doc,args,log,world,xr}
}
function testFrame(x=0,y=0,z=0){
  return {getViewerPose:()=>({transform:{position:{x,y,z},orientation:{x:.08,y:.18,z:.14,w:.95}}})}
}

test('support and refresh-rate capability checks never request an immersive session',async()=>{
  assert.equal(await immersiveSupported({}),false)
  assert.equal(await immersiveSupported({isSessionSupported(){throw Error()}}),false)
  assert.equal(await immersiveSupported({isSessionSupported:async()=>true}),true)
  assert.equal(xrRate(new Session()),72)
  assert.equal(xrRate(new Session({rates:[80,90]})),null)
  for(const supported of [false,'reject']){
    const f=fixture(null,{isSessionSupported:async()=>{if(supported==='reject')throw Error();return supported}})
    assert.equal(await createVR(f.args),null)
    assert.equal(f.doc.items.size,0);assert.deepEqual(f.log,[])
  }
})

test('only the eligible menu path can request XR; rejection restores the unchanged normal path',async()=>{
  const f=fixture(null,{requestSession:async(...v)=>{f.log.push(v);throw Object.assign(Error(),{name:'NotAllowedError'})}})
  let menu=false
  const vr=await createVR({...f.args,canEnter:()=>menu})
  const b=f.doc.items.get('vr-entry')
  assert.ok(b.hidden)
  b.click();assert.deepEqual(f.log,[])
  menu=true;vr.sync();assert.equal(b.hidden,false)
  b.click();await settle(()=>vr.status==='idle')
  assert.equal(b.hidden,false);assert.equal(f.world.rung,2)
  assert.deepEqual(f.log,[['immersive-vr',{optionalFeatures:[]}],['tell','VR permission was not granted.']])
})

test('an XR grant that arrives after leaving the menu releases the session without touching the ride',async()=>{
  const session=new Session()
  let resolve,menu=true
  const f=fixture(session,{requestSession:()=>new Promise(r=>{resolve=r})})
  const vr=await createVR({...f.args,canEnter:()=>menu}),b=f.doc.items.get('vr-entry')
  b.click()
  menu=false;resolve(session)
  await settle(()=>vr.status==='idle')
  assert.equal(session.ends,1);assert.equal(f.world.rung,2)
  assert.deepEqual(f.log,[]);assert.ok(b.hidden)
})

test('level unscaled parent composes rider position without changing the tracked head view',()=>{
  const rig=new T.Group(),head=new T.PerspectiveCamera()
  rig.add(head)
  const anchor={x:.42,y:1.1,z:-.31},r={x:5,d:21,pitch:.4,bank:.65,yaw:-.9}
  const am=eyeHeight(false)
  head.position.set(anchor.x,anchor.y,anchor.z);head.rotation.set(.3,.5,.35)
  const q=head.quaternion.clone()
  vrBase(rig,anchor,r,am,.7,9)
  assert.equal(rig.rotation.x,0);assert.equal(rig.rotation.z,0)
  assert.deepEqual(rig.scale.toArray(),[1,1,1])
  const p=head.getWorldPosition(new T.Vector3())
  assert.ok(p.distanceTo(new T.Vector3(r.x,9+am,-r.d))<1e-8)
  assert.ok(head.quaternion.angleTo(q)<1e-7)
  assert.notEqual(eyeHeight(true),eyeHeight(false))
})

test('XR-standard steering and brake plus edge-triggered comfort actions and snap latch',()=>{
  const toggle=xrToggles(),left=gamepad('left'),right=gamepad('right')
  left.gamepad.axes[2]=-.71;right.gamepad.axes[2]=.9
  left.gamepad.buttons[0].value=.77;right.gamepad.buttons[4].pressed=true
  let i=xrInput([left,right]),a=toggle(i)
  assert.ok(i.steer<-.55&&i.brake);assert.equal(a.snap,1);assert.equal(a.pause,true)
  a=toggle(i);assert.equal(a.snap,0);assert.equal(a.pause,false)
  right.gamepad.axes[2]=0;right.gamepad.buttons[4].pressed=false;toggle(xrInput([left,right]))
  right.gamepad.axes[2]=-.7;left.gamepad.buttons[5].pressed=true
  a=toggle(xrInput([left,right]));assert.equal(a.snap,-1);assert.ok(a.seated)
})

test('mock runtime owns a full Suncrest practice, pause, comfort, visibility and cleanup',async()=>{
  const s=new Session(),f=fixture(s),desktop=f.world.camera,prev=globalThis.document
  globalThis.document=f.doc
  try{
    const vr=await createVR(f.args)
    assert.deepEqual(f.log,[]);assert.equal(vr.engaged,false)
    f.doc.items.get('vr-entry').click()
    await settle(()=>vr.status==='playing')
    assert.equal(vr.engaged,true);assert.equal(f.world.rung,4);assert.ok(f.xr.isPresenting)
    assert.deepEqual(f.log.slice(0,7),[['request','immersive-vr',{optionalFeatures:[]}],['hold'],['rung',4],['reference','local'],['scale',xrPixelScale],['foveation',.75],['load','vento',0,'free',false,{helmet:0}]])
    assert.equal(s.want,72)
    const left=s.inputSources[0].gamepad,right=s.inputSources[1].gamepad
    let time=0
    const once=(pose=testFrame())=>{time+=1000/72;f.xr.loop(time,pose)}
    once();assert.equal(vr.run.paused,true)
    const yaw=vr.run.heading
    right.axes[2]=.9;once(testFrame(.3,.15,-.1))
    assert.ok(Math.abs(vr.run.heading-yaw-snapAngle)<1e-8)
    right.axes[2]=0;once();left.buttons[4].pressed=left.buttons[5].pressed=true;once()
    assert.deepEqual([vr.run.vignette,vr.run.seated],[false,true])
    right.buttons[4].pressed=true;once();right.buttons[4].pressed=false
    for(let i=0;i<130;i++)once()
    assert.ok(vr.run.speed>.4);assert.ok(vr.run.d>0)
    right.buttons[0].pressed=true;once();assert.ok(f.world.last.r.brake>0)
    right.buttons[0].pressed=false
    s.see('visible-blurred');const d=vr.run.d
    for(let i=0;i<30;i++)once()
    assert.equal(vr.run.d,d);assert.ok(vr.run.paused)
    s.see('visible');once();assert.ok(vr.run.paused)
    right.buttons[4].pressed=true;once();right.buttons[4].pressed=false
    for(let i=0;i<8500&&!vr.run.done;i++)once()
    assert.equal(vr.run.done,true);assert.ok(vr.run.d>=f.world.c.length)
    assert.ok(f.world.last.freeze);assert.equal(f.world.camera.parent.rotation.x,0)
    await vr.end();await settle(()=>vr.status==='idle')
    assert.equal(f.world.mode,'menu');assert.equal(f.world.camera,desktop);assert.equal(f.world.rung,2)
    assert.equal(f.xr.loop,null);assert.equal(f.xr.enabled,false);assert.equal(f.world.scene.children.length,0)
    assert.equal(f.doc.items.has('vr-exit'),false)
    assert.deepEqual(f.log.slice(-3),[['rung',2],['restore'],['returned']])
  }finally{globalThis.document=prev}
})

test('ending while mountain assets load restores the normal path only after that load settles',async()=>{
  const s=new Session(),f=fixture(s)
  let resolve
  f.world.load=()=>new Promise(r=>{resolve=r})
  const vr=await createVR(f.args);f.doc.items.get('vr-entry').click()
  await settle(()=>!!resolve)
  await s.end()
  assert.equal(vr.status,'loading')
  resolve(true)
  await settle(()=>vr.status==='idle')
  assert.equal(f.world.rung,2)
  assert.deepEqual(f.log.slice(-3),[['rung',2],['restore'],['returned']])
})
