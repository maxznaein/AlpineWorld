import test from 'node:test'
import assert from 'node:assert/strict'
import {controls,curve,thumb,hit,readPad,tiltSteer,ramp,latch,pulse} from '../src/input.js'

// A stand-in for the play surface: a steering pad on the left, three keys on the right.
function node(name,rect,parent=null,hold=null){
  const classes=new Set(name?[name]:[])
  const n={
    name,parent,dataset:hold?{hold}:{},vars:{},
    classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k),contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)},
    style:{setProperty:(k,v)=>{n.vars[k]=v}},
    getBoundingClientRect:()=>({left:rect[0],top:rect[1],width:rect[2],height:rect[3]}),
    matches:s=>s==='[data-hold]'?!!hold:s==='[data-do]'?!!n.dataset.do:s[0]==='.'&&classes.has(s.slice(1)),
    closest:s=>{for(let e=n;e;e=e.parent)if(e.matches(s))return e;return null},
    contains:o=>{for(let e=o;e;e=e.parent)if(e===n)return true;return false}
  }
  return n
}
function rig(prefs={},pads=()=>[]){
  const heard={},win={},surface=node('play',[0,0,1280,800])
  const pad=node('steer-pad',[40,560,320,140],surface)
  const keys={left:node('',[40,560,86,140],pad,'left'),right:node('',[274,560,86,140],pad,'right'),
    brake:node('',[1037,615,83,83],surface,'brake'),tuck:node('',[1090,520,83,83],surface,'tuck'),jump:node('',[1128,598,105,105],surface,'jump')}
  const pause=node('',[1180,30,46,46],surface);pause.dataset.do='pause'
  const captured=[],taps=[],buzzes=[]
  Object.assign(surface,{
    addEventListener:(type,fn)=>{(heard[type]||=[]).push(fn)},
    querySelector:()=>pad,querySelectorAll:()=>Object.values(keys),
    setPointerCapture:id=>captured.push(id)
  })
  const clock={t:1000},state={active:true}
  const nav={getGamepads:()=>pads(),vibrate:ms=>buzzes.push(ms)}
  // Only while the controls are made is there a window: other tests share this process.
  const before=[globalThis.window,globalThis.innerWidth]
  globalThis.window={addEventListener:(type,fn)=>{win[type]=fn}}
  globalThis.innerWidth=1280
  let c
  try{c=controls(surface,()=>state.active,(code,target)=>{taps.push(code);return code==='GamepadStart'},undefined,prefs,{now:()=>clock.t,nav,timer:false})}
  finally{globalThis.window=before[0]}
  const fire=(type,id,x,y,target=surface,more={})=>{
    const e={type,pointerId:id,clientX:x,clientY:y,button:0,pointerType:'touch',target,stopped:false,preventDefault(){e.stopped=true},...more}
    for(const fn of heard[type]||[])fn(e)
    return e
  }
  const key=(type,code,more={})=>{
    const e={code,target:{tagName:'BODY'},stopped:false,preventDefault(){e.stopped=true},...more}
    win[type](e)
    return e
  }
  const wait=ms=>{clock.t+=ms;c.poll()}
  return {c,u:c.input,surface,pad,keys,pause,fire,key,win,wait,clock,state,taps,buzzes,captured,restore:()=>{globalThis.innerWidth=before[1]}}
}
const centre=n=>{const r=n.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,`${a} should be ${b}`)

test('The response curve has a dead zone, is fine near the centre and full at the edge',()=>{
  assert.equal(curve(0),0)
  assert.equal(curve(.05),0)
  assert.equal(curve(-.08),0)
  assert.ok(curve(.12)>0&&curve(.12)<.02)
  assert.ok(curve(.3)<.15,'a third of the way out is a gentle turn')
  assert.ok(curve(.6)>.35&&curve(.6)<.6)
  assert.equal(curve(1),1)
  assert.equal(curve(.98),1)
  assert.equal(curve(3),1)
  for(let x=0,last=0;x<=1.001;x+=.01){
    const y=curve(x)
    assert.ok(y>=last,'never turns back on itself')
    near(curve(-x),-y)
    last=y
  }
})
test('A thumb that slides is a stick centred where it landed, not on the middle of the pad',()=>{
  const amounts=[]
  // Land on the left half, the middle and the right half, and push 50 px right each time.
  for(const x of [90,200,300]){
    const g=rig()
    g.fire('pointerdown',1,x,630,g.pad)
    g.clock.t+=20
    g.fire('pointermove',1,x+50,630)
    assert.ok(g.u.steer>0,'pushed right from '+x)
    assert.ok(g.u.steer<1)
    amounts.push(g.u.steer)
    // The knob is under the thumb and the ring is where the thumb landed.
    near(+g.pad.vars['--ox'],x-200,.11)
    near(+g.pad.vars['--kx'],x+50-200,.11)
    assert.ok(g.pad.classList.contains('live'))
    g.fire('pointermove',1,x-120,630)
    assert.equal(g.u.steer,-1,'the edge of the stick is a full turn')
    g.fire('pointerup',1,x-120,630)
    assert.equal(g.u.steer,0)
    assert.ok(!g.pad.classList.contains('live'))
    assert.equal(+g.pad.vars['--kx'],0,'the knob goes back to the middle')
    g.restore()
  }
  near(amounts[0],amounts[1]);near(amounts[1],amounts[2])
})
test('A small movement stays inside the dead zone',()=>{
  const g=rig()
  g.fire('pointerdown',1,200,630,g.pad)
  g.clock.t+=10
  // Once it is a stick, the middle of it is dead: a resting thumb does not wander.
  const r=Math.min(96,320*.26)
  g.fire('pointermove',1,200+r*.21,630)
  g.wait(300)
  near(g.u.steer,curve(.21))
  assert.ok(g.u.steer>0&&g.u.steer<.06,'just past it is the gentlest of turns')
  for(const k of [.08,-.05,0]){
    g.fire('pointermove',1,200+r*k,630)
    g.wait(300)
    assert.equal(g.u.steer,0)
  }
  g.restore()
})
test('Holding or tapping a half without moving is a full turn that way',()=>{
  for(const [x,side] of [[80,-1],[320,1]]){
    const g=rig()
    g.fire('pointerdown',1,x,630,g.keys[side<0?'left':'right'])
    g.wait(ramp)
    assert.equal(g.u.steer,side)
    assert.ok(g.keys[side<0?'left':'right'].classList.contains('held'))
    g.wait(1000)
    // A thumb never rests perfectly still.
    g.fire('pointermove',1,x+3,632)
    g.wait(500)
    assert.equal(g.u.steer,side)
    // Rolling outwards keeps the turn.
    g.fire('pointermove',1,x+side*30,632)
    assert.equal(g.u.steer,side)
    g.fire('pointerup',1,x,630)
    assert.equal(g.u.steer,0)
    g.wait(200)
    assert.equal(g.u.steer,0)
    // A quick tap: down and up again inside 40 ms still turns for a moment.
    g.fire('pointerdown',2,x,630,g.pad)
    g.wait(40)
    g.fire('pointerup',2,x,630)
    g.wait(ramp-40)
    assert.equal(g.u.steer,side,'the tap is still turning')
    g.wait(pulse-ramp+1)
    assert.equal(g.u.steer,0,'and then it is over')
    g.restore()
  }
})
test('A held half lets go and turns the other way as the thumb slides across',()=>{
  const g=rig()
  g.fire('pointerdown',1,90,630,g.pad)
  g.wait(latch+50)
  assert.equal(g.u.steer,-1)
  let last=-1
  for(let x=90;x<=260;x+=5){
    g.fire('pointermove',1,x,630)
    assert.ok(g.u.steer>=last-1e-9,'smoothly, never back towards the left')
    last=g.u.steer
  }
  assert.equal(g.u.steer,1)
  // Once it has become a stick it stays one.
  g.fire('pointermove',1,90,630)
  assert.equal(g.u.steer,0)
  g.restore()
})
test('thumb() on its own: ramp, latch and stick',()=>{
  const p={x0:100,x:100,t0:0,side:1,radius:80,w:1,latched:false}
  assert.equal(thumb(p,0),0)
  near(thumb(p,ramp/2),.5)
  assert.equal(thumb(p,ramp),1)
  assert.equal(p.latched,false)
  thumb(p,latch)
  assert.equal(p.latched,true)
  const q={x0:100,x:140,t0:0,side:1,radius:80,w:1,latched:false}
  near(thumb(q,10),curve(.5))
  assert.equal(q.w,0)
})
test('Dragging on the open snow steers as before',()=>{
  const g=rig()
  const e=g.fire('pointerdown',1,640,300)
  assert.ok(e.stopped)
  assert.equal(g.u.steer,0)
  g.fire('pointermove',1,640+58,300)
  near(g.u.steer,.5)
  g.fire('pointermove',1,640-400,300)
  assert.equal(g.u.steer,-1)
  near(+g.pad.vars['--steer'],-1)
  g.fire('pointerup',1,240,300)
  assert.equal(g.u.steer,0)
  // A press on a menu button is left alone.
  const m=g.fire('pointerdown',2,1200,50,g.pause)
  assert.ok(!m.stopped)
  g.fire('pointermove',2,900,50)
  assert.equal(g.u.steer,0)
  // Nothing is read while the ride is paused.
  g.state.active=false
  g.fire('pointerdown',3,640,300)
  g.fire('pointermove',3,900,300)
  assert.equal(g.u.steer,0)
  g.restore()
})
test('Two thumbs at once: steer with the left, hold tuck and tap jump with the right',()=>{
  const g=rig()
  g.fire('pointerdown',1,200,630,g.pad)
  g.clock.t+=15
  g.fire('pointermove',1,100,630)
  assert.equal(g.u.steer,-1)
  g.fire('pointerdown',2,...centre(g.keys.tuck),g.keys.tuck)
  assert.equal(g.u.tuck,true)
  assert.equal(g.u.steer,-1)
  g.fire('pointerdown',3,...centre(g.keys.jump),g.keys.jump)
  assert.equal(g.u.jump,true)
  assert.ok(g.keys.jump.classList.contains('held'))
  g.u.jump=false // the physics takes the jump
  g.fire('pointerup',3,...centre(g.keys.jump))
  assert.ok(!g.keys.jump.classList.contains('held'))
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake,g.u.jump],[-1,true,false,false])
  g.fire('pointerup',1,100,630)
  assert.deepEqual([g.u.steer,g.u.tuck],[0,true])
  g.fire('pointerup',2,...centre(g.keys.tuck))
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake],[0,false,false])
  assert.deepEqual(g.captured,[1,2,3])
  g.restore()
})
test('A thumb slides from one key to the next without lifting',()=>{
  const g=rig()
  const [tx,ty]=centre(g.keys.tuck),[bx,by]=centre(g.keys.brake),[jx,jy]=centre(g.keys.jump)
  g.fire('pointerdown',1,tx,ty,g.keys.tuck)
  assert.deepEqual([g.u.tuck,g.u.brake],[true,false])
  // Captured by the surface, so later events no longer name the key.
  for(let i=1;i<=10;i++)g.fire('pointermove',1,tx+(bx-tx)*i/10,ty+(by-ty)*i/10)
  assert.deepEqual([g.u.tuck,g.u.brake],[false,true])
  assert.ok(g.keys.brake.classList.contains('held')&&!g.keys.tuck.classList.contains('held'))
  assert.equal(g.u.jump,false)
  for(let i=1;i<=10;i++)g.fire('pointermove',1,bx+(jx-bx)*i/10,by+(jy-by)*i/10)
  assert.deepEqual([g.u.tuck,g.u.brake,g.u.jump],[false,false,true])
  // Off them all: nothing is held, and nothing steers.
  g.fire('pointermove',1,700,300)
  assert.deepEqual([g.u.tuck,g.u.brake,g.u.steer],[false,false,0])
  assert.ok(!g.keys.jump.classList.contains('held'))
  // And back on again.
  g.fire('pointermove',1,tx,ty)
  assert.equal(g.u.tuck,true)
  g.fire('pointerup',1,tx,ty)
  assert.equal(g.u.tuck,false)
  g.restore()
})
test('hit() favours the key already held',()=>{
  const spots=[{name:'a',x:0,y:0,r:40},{name:'b',x:90,y:0,r:40}]
  assert.equal(hit(0,0,spots),'a')
  assert.equal(hit(88,3,spots),'b')
  assert.equal(hit(45,0,spots,'a'),'a')
  assert.equal(hit(45,0,spots,'b'),'b')
  assert.equal(hit(45,90,spots,'a'),null)
  assert.equal(hit(0,50,spots),null)
  assert.equal(hit(0,50,spots,'a'),'a','a held key reaches a little further')
})
test('A pointer that is cancelled or leaves never leaves a control stuck on',()=>{
  for(const end of ['pointercancel','lostpointercapture','pointerleave','pointerup']){
    const g=rig()
    g.fire('pointerdown',1,90,630,g.pad)
    g.fire('pointerdown',2,...centre(g.keys.brake),g.keys.brake)
    g.fire('pointerdown',3,640,300)
    g.fire('pointermove',3,900,300)
    g.wait(300)
    assert.equal(g.u.brake,true)
    for(const id of [1,2,3])g.fire(end,id,0,0)
    g.wait(pulse+1)
    assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck],[0,false,false],end)
    for(const k of Object.values(g.keys))assert.ok(!k.classList.contains('held'),end)
    assert.ok(!g.pad.classList.contains('live'))
    // Late events for fingers that are gone do nothing.
    g.fire('pointermove',1,300,630)
    g.fire('pointerup',2,0,0)
    assert.deepEqual([g.u.steer,g.u.brake],[0,false])
    g.restore()
  }
  const g=rig()
  g.fire('pointerdown',1,320,630,g.pad)
  g.fire('pointerdown',2,...centre(g.keys.tuck),g.keys.tuck)
  g.wait(200)
  assert.deepEqual([g.u.steer,g.u.tuck],[1,true])
  // A capture handed from a key up to the surface is not a finger lifting.
  g.fire('lostpointercapture',2,0,0,g.keys.tuck)
  assert.equal(g.u.tuck,true)
  g.c.clear()
  assert.deepEqual([g.u.steer,g.u.tuck],[0,false])
  g.wait(100)
  assert.deepEqual([g.u.steer,g.u.tuck],[0,false])
  g.fire('pointerdown',3,320,630,g.pad)
  g.wait(200)
  g.win.blur()
  assert.equal(g.u.steer,0)
  g.restore()
})
test('The keyboard is unchanged',()=>{
  const g=rig()
  assert.ok(g.key('keydown','ArrowLeft').stopped)
  assert.equal(g.u.steer,-1)
  g.key('keydown','KeyD')
  assert.equal(g.u.steer,0)
  g.key('keyup','ArrowLeft')
  assert.equal(g.u.steer,1)
  g.key('keyup','KeyD')
  assert.equal(g.u.steer,0)
  g.key('keydown','KeyW')
  assert.equal(g.u.tuck,true)
  g.key('keydown','ArrowDown')
  assert.deepEqual([g.u.brake,g.u.tuck],[true,false],'braking comes out of the tuck')
  g.key('keyup','ArrowDown')
  assert.deepEqual([g.u.brake,g.u.tuck],[false,true])
  g.key('keyup','KeyW')
  g.key('keydown','Space')
  assert.equal(g.u.jump,true)
  g.u.jump=false
  g.key('keydown','Space',{repeat:true})
  assert.equal(g.u.jump,false,'a held key does not jump again')
  g.key('keyup','Space')
  // Other keys go to the game, and keys typed into a field are left alone.
  assert.ok(!g.key('keydown','KeyP').stopped)
  assert.deepEqual(g.taps,['KeyP'])
  g.key('keydown','ArrowLeft',{target:{tagName:'INPUT'}})
  g.key('keydown','ArrowRight',{ctrlKey:true})
  assert.equal(g.u.steer,0)
  g.key('keydown','KeyA')
  g.win.blur()
  assert.equal(g.u.steer,0)
  // Keys and a thumb add up.
  g.key('keydown','ArrowRight')
  g.fire('pointerdown',1,640,300)
  g.fire('pointermove',1,640-58,300)
  near(g.u.steer,.5)
  g.restore()
})
const gamepad=(axes=[0,0,0,0],down={})=>({connected:true,mapping:'standard',axes,buttons:Array.from({length:17},(_,i)=>({pressed:down[i]===true,value:typeof down[i]==='number'?down[i]:down[i]?1:0}))})
test('A controller is read the way players expect',()=>{
  assert.deepEqual(readPad(gamepad()),{steer:0,jump:false,brake:false,tuck:false,start:false,any:false})
  assert.equal(readPad(gamepad([.1])).steer,0,'a loose stick is not a turn')
  assert.equal(readPad(gamepad([-.15])).any,false)
  assert.equal(readPad(gamepad([1])).steer,1)
  assert.equal(readPad(gamepad([-1])).steer,-1)
  const half=readPad(gamepad([.5])).steer
  assert.ok(half>.2&&half<.5)
  assert.equal(readPad(gamepad([0],{14:true})).steer,-1)
  assert.equal(readPad(gamepad([0],{15:true})).steer,1)
  assert.equal(readPad(gamepad([0],{0:true})).jump,true)
  assert.equal(readPad(gamepad([0],{1:true})).brake,true)
  assert.equal(readPad(gamepad([0],{6:.8})).brake,true,'left trigger')
  assert.equal(readPad(gamepad([0],{6:.2})).brake,false,'a resting trigger')
  assert.equal(readPad(gamepad([0],{2:true})).tuck,true)
  assert.equal(readPad(gamepad([0],{7:.9})).tuck,true,'right trigger')
  assert.equal(readPad(gamepad([0],{9:true})).start,true)
  assert.equal(readPad({}).any,false)
})
test('A controller drives the ride, hides the touch controls and gives them back on a touch',()=>{
  let pads=[null,gamepad()]
  const g=rig({},()=>pads)
  g.wait(16)
  assert.ok(!g.surface.classList.contains('gamepad'),'a controller lying idle hides nothing')
  pads=[null,gamepad([-1],{7:1})]
  g.wait(16)
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake,g.u.jump],[-1,true,false,false])
  assert.ok(g.surface.classList.contains('gamepad'))
  assert.ok(g.keys.left.classList.contains('held'))
  pads=[null,gamepad([.6],{0:true,1:true,7:1})]
  g.wait(16)
  assert.ok(g.u.steer>.3&&g.u.steer<1)
  assert.deepEqual([g.u.tuck,g.u.brake,g.u.jump],[false,true,true])
  g.u.jump=false
  g.wait(16)
  assert.equal(g.u.jump,false,'holding A is one jump')
  pads=[null,gamepad()]
  g.wait(16)
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake],[0,false,false])
  // Start pauses through the game's own callback, once for each press.
  pads=[null,gamepad([0],{9:true})]
  g.wait(16);g.wait(16)
  assert.deepEqual(g.taps,['GamepadStart'])
  // While paused the controller cannot jump, but Start is still heard.
  g.state.active=false
  pads=[null,gamepad()];g.wait(16)
  pads=[null,gamepad([0],{0:true,9:true})];g.wait(16)
  assert.equal(g.u.jump,false)
  assert.deepEqual(g.taps,['GamepadStart','GamepadStart'])
  g.state.active=true
  pads=[null,gamepad()];g.wait(16)
  g.fire('pointerdown',1,640,300)
  assert.ok(!g.surface.classList.contains('gamepad'),'the next touch brings the keys back')
  g.fire('pointerup',1,640,300)
  // Unplugged mid-turn: nothing sticks.
  pads=[null,gamepad([1],{2:true})];g.wait(16)
  assert.deepEqual([g.u.steer,g.u.tuck],[1,true])
  pads=[null,null];g.wait(16)
  assert.deepEqual([g.u.steer,g.u.tuck],[0,false])
  g.restore()
})
test('A browser with no controller support is fine',()=>{
  const g=rig({},()=>{throw new Error('blocked')})
  g.wait(2000)
  g.key('keydown','ArrowRight')
  assert.equal(g.u.steer,1)
  g.restore()
})
test('Tilt reads the lean of the screen in every orientation',()=>{
  assert.equal(tiltSteer(0,0,0),0)
  assert.equal(tiltSteer(40,0,0),0,'held up to read, level side to side')
  assert.equal(tiltSteer(0,2,0),0,'dead zone')
  assert.equal(tiltSteer(0,24,0),1)
  assert.equal(tiltSteer(0,-30,0),-1)
  assert.equal(tiltSteer(24,0,90),1,'landscape, right side down')
  assert.equal(tiltSteer(-24,0,90),-1)
  assert.equal(tiltSteer(24,0,270),-1,'landscape the other way up')
  assert.equal(tiltSteer(-24,0,270),1)
  assert.equal(tiltSteer(0,24,180),-1)
  const part=tiltSteer(12,0,90)
  assert.ok(part>.25&&part<.6)
  assert.equal(tiltSteer(null,null,0),0)
  assert.equal(tiltSteer(NaN,3,0),0)
})
test('Tilt is off unless chosen, and fails safe when the sensor says nothing',()=>{
  const off=rig()
  off.wait(16)
  assert.equal(off.win.deviceorientation,undefined,'no sensor is woken when the setting is off')
  off.restore()
  const prefs={tilt:true}
  const g=rig(prefs)
  g.wait(16)
  assert.equal(typeof g.win.deviceorientation,'function')
  assert.equal(g.u.steer,0)
  g.win.deviceorientation({beta:null,gamma:null})
  g.wait(16)
  assert.equal(g.u.steer,0,'a device with no sensor sends empty events')
  g.win.deviceorientation({beta:0,gamma:30})
  g.wait(16)
  assert.equal(g.u.steer,1)
  g.win.deviceorientation({beta:0,gamma:0})
  g.wait(16)
  assert.equal(g.u.steer,0)
  g.win.deviceorientation({beta:0,gamma:-30})
  g.wait(16)
  assert.equal(g.u.steer,-1)
  // The sensor stops: the turn is let go rather than held for ever.
  for(let i=0;i<60;i++)g.wait(16)
  assert.equal(g.u.steer,0)
  g.win.deviceorientation({beta:0,gamma:30})
  g.wait(16)
  prefs.tilt=false
  g.key('keydown','KeyW');g.key('keyup','KeyW')
  assert.equal(g.u.steer,0,'switched off in Settings')
  g.restore()
})
test('Left-handed layout and the jump tick follow the settings',()=>{
  const prefs={lefty:true,calm:false}
  const g=rig(prefs)
  assert.ok(g.surface.classList.contains('lefty'))
  prefs.lefty=false
  g.wait(16)
  assert.ok(!g.surface.classList.contains('lefty'))
  g.c.buzz(14)
  assert.deepEqual(g.buzzes,[],'no buzz for a keyboard player')
  g.fire('pointerdown',1,...centre(g.keys.jump),g.keys.jump)
  assert.deepEqual(g.buzzes,[9])
  g.c.buzz(14)
  assert.deepEqual(g.buzzes,[9,14])
  prefs.calm=true
  g.c.buzz(14)
  g.fire('pointerup',1,0,0)
  g.fire('pointerdown',2,...centre(g.keys.jump),g.keys.jump)
  assert.deepEqual(g.buzzes,[9,14],'none with reduced motion')
  g.restore()
})
