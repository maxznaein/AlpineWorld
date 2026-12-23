import {test} from 'node:test'
import assert from 'node:assert/strict'
import {controls,readPad,phonePad} from '../src/input.js'
import {controlChoices,controlDefaults,fullTilt,padDeadzone,rideKeys,touchTurn} from '../src/control-profile.js'

// Drive the same controls() object that main.js attaches to the play surface.
// No real physical device is claimed: the pad, sensor, touch and keys are simulated.
const gamepad=(axis=0,pressed=[])=>({connected:true,index:0,axes:[axis,0],buttons:Array.from({length:17},(_,i)=>({pressed:pressed.includes(i)}))})
function rig(prefs={}){
  const page=new EventTarget(),surface=new EventTarget(),classes=new Set(),actions=[]
  const pad={style:{setProperty(){}},classList:{toggle(){}},getBoundingClientRect:()=>({left:0,top:0,width:200,height:80})}
  surface.querySelector=()=>pad;surface.querySelectorAll=()=>[]
  surface.classList={toggle:(k,b)=>b?classes.add(k):classes.delete(k)}
  surface.closest=()=>null
  const state={t:0,active:true,pads:[]},before=globalThis.window,ctl=new AbortController()
  let c
  try{globalThis.window=page;c=controls(surface,()=>state.active,k=>{actions.push(k);return false},ctl.signal,prefs,{now:()=>state.t,nav:{getGamepads:()=>state.pads},doc:new EventTarget(),timer:false})}
  finally{globalThis.window=before}
  const event=(name,obj={},el=page)=>{const e=new Event(name,{cancelable:true});Object.assign(e,obj);el.dispatchEvent(e);return e}
  const key=(type,code,extra={})=>event(type,{code,...extra})
  return {prefs,page,state,c,u:c.input,surface,actions,classes,ctl,key,event,wait(ms=16){state.t+=ms;c.poll()},orient(gamma,beta=0){event('deviceorientation',{beta,gamma})}}
}
test('D6 defaults and all fallback values retain original control shapes',()=>{
  for(const [k,v] of Object.entries(controlChoices))assert.equal(v[0],controlDefaults[k])
  assert.equal(padDeadzone({padZone:'bogus'}),.22)
  assert.equal(fullTilt({tiltResponse:'bogus'}),24)
  assert.equal(rideKeys({keyLayout:'other'}).KeyA,'left')
  for(const x of [-1,-.125,0,.25,1])assert.equal(touchTurn(x,{}),x)
})
test('D6 both parallel arrows and keypad aliases release independently',()=>{
  const g=rig({keyLayout:'numpad'})
  for(const [key,role] of [['Numpad4',-1],['Numpad6',1]]){
    assert.equal(g.key('keydown',key).defaultPrevented,true);assert.equal(g.u.steer,role);g.key('keyup',key);assert.equal(g.u.steer,0)
  }
  g.key('keydown','Numpad8');assert.equal(g.u.tuck,true)
  for(const key of ['Numpad2','Numpad5','ArrowDown'])g.key('keydown',key)
  assert.equal(g.u.tuck,false)
  for(const key of ['ArrowDown','Numpad2']){g.key('keyup',key);assert.equal(g.u.brake,true)}
  g.key('keyup','Numpad5');assert.equal(g.u.brake,false);assert.equal(g.u.tuck,true)
  g.key('keydown','Numpad0');assert.equal(g.u.jump,true);g.u.jump=false
  g.key('keydown','Space');assert.equal(g.u.jump,false,'two aliases held together should not double jump')
  g.key('keyup','Numpad0');g.key('keyup','Space');g.key('keydown','Space');assert.equal(g.u.jump,true)
  assert.equal(g.key('keydown','KeyK').defaultPrevented,false,'unrelated shortcut remains free')
  g.ctl.abort()
})
test('D6 changing keyboard profile and losing focus release obsolete held keys',()=>{
  const g=rig()
  g.key('keydown','KeyD');assert.equal(g.u.steer,1)
  g.prefs.keyLayout='numpad';g.wait();assert.equal(g.u.steer,0)
  g.key('keyup','KeyD');g.key('keydown','Numpad6');assert.equal(g.u.steer,1)
  g.event('blur');assert.equal(g.u.steer,0)
  assert.equal(g.key('keydown','Numpad6',{metaKey:true}).defaultPrevented,false)
  g.ctl.abort()
})
test('D6 optional pad layout swaps only jump and brake; triggers and phone controls stay assigned',()=>{
  const prefs={padLayout:'swap'}
  assert.equal(readPad(gamepad(0,[1]),true,prefs).jump,true)
  assert.equal(readPad(gamepad(0,[0]),true,prefs).brake,true)
  assert.equal(readPad(gamepad(0,[6]),true,prefs).brake,true)
  assert.equal(readPad(gamepad(0,[7]),true,prefs).tuck,true)
  assert.equal(phonePad(gamepad(0,[3,4,5,8])),15)
  assert.equal(readPad(gamepad(0,[9]),true,prefs).start,true)
})
test('D6 worn/drift, normal and fine pad profiles keep neutral and reach the same full turn',()=>{
  for(const [v,zone] of [['fine',.12],['normal',.22],['wide',.32]]){
    const prefs={padZone:v},g=rig(prefs)
    g.state.pads=[gamepad(1)];g.event('gamepadconnected');g.wait();assert.equal(g.u.steer,0)
    for(const [axis,steers] of [[zone-.001,false],[zone+.01,true],[1,true]]){
      g.state.pads=[gamepad(axis)];g.wait();assert.equal(g.u.steer>0,steers)
    }
    assert.equal(g.u.steer,1);g.ctl.abort()
  }
})
test('D6 touch sensitivity changes real drag to steer without changing full range or steering keys',()=>{
  const old=globalThis.innerWidth;globalThis.innerWidth=800
  try{
    const angles=[]
    for(const mode of ['gentle','normal','quick']){
      const g=rig({touchResponse:mode,lefty:true})
      assert.ok(g.classes.has('lefty'))
      const finger=(type,x)=>g.event(type,{pointerId:1,button:0,pointerType:'touch',clientX:x,clientY:500},g.surface)
      finger('pointerdown',400);finger('pointermove',452);angles.push(g.u.steer)
      finger('pointermove',800);assert.equal(g.u.steer,1)
      finger('pointerup',800);assert.equal(g.u.steer,0)
      g.key('keydown','ArrowLeft');assert.equal(g.u.steer,-1)
      g.ctl.abort()
    }
    assert.ok(0<angles[0]&&angles[0]<angles[1]&&angles[1]<angles[2]&&angles[2]<1)
  }finally{globalThis.innerWidth=old}
})
test('D6 real sensor handler respects response presets, drops stale samples and recentres from the next active reading',()=>{
  const values=[]
  for(const response of ['gentle','normal','quick']){
    const g=rig({tilt:true,tiltResponse:response})
    g.orient(0);g.wait(600);g.orient(14);values.push(g.u.steer)
    g.event('alpineworld:recenter-tilt');assert.equal(g.u.steer,0)
    g.state.active=false;g.orient(-20);g.state.active=true;g.orient(22);assert.equal(g.u.steer,0)
    g.wait(600);g.orient(10);assert.ok(g.u.steer<0)
    g.prefs.tilt=false;g.wait();g.orient(40);assert.equal(g.u.steer,0)
    g.prefs.tilt=true;g.wait();assert.equal(g.u.steer,0)
    g.orient(0);g.wait(700);g.orient(30);assert.ok(g.u.steer>0)
    g.ctl.abort()
  }
  assert.ok(0<values[0]&&values[0]<values[1]&&values[1]<values[2]&&values[2]<1)
})
