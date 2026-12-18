import test from 'node:test'
import assert from 'node:assert/strict'
import {controls,curve,thumb,hit,readPad,tiltSteer,tiltLean,skis,settle,arrow,idle,ramp,latch,pulse,dead,loose,restZone,restTime} from '../src/input.js'

// A stand-in for the play surface: a steering pad on the left, three keys on the right,
// and the second layout's two ski columns with a jump key beside each.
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
function rig(prefs={},pads=()=>[],kept={}){
  const heard={},win={},surface=node('play',[0,0,1280,800])
  const pad=node('steer-pad',[40,560,320,140],surface)
  const keys={left:node('',[40,560,86,140],pad,'left'),right:node('',[274,560,86,140],pad,'right'),
    brake:node('',[1037,615,83,83],surface,'brake'),tuck:node('',[1090,520,83,83],surface,'tuck'),jump:node('',[1128,598,105,105],surface,'jump')}
  const pause=node('',[1180,30,46,46],surface);pause.dataset.do='pause'
  const cols={l:node('ski-col',[37,364,158,340],surface),r:node('ski-col',[1085,364,158,340],surface)}
  cols.l.dataset.ski='l';cols.r.dataset.ski='r'
  const jumps={l:node('',[195,604,100,100],surface,'jump'),r:node('',[985,604,100,100],surface,'jump')}
  // As the style sheet does it: each layout hides the other's controls.
  const twin=()=>surface.classList.contains('skis')
  for(const [n,ski] of [[pad,0],...Object.values(keys).map(k=>[k,0]),...Object.values(cols).map(k=>[k,1]),...Object.values(jumps).map(k=>[k,1])]){
    const full=n.getBoundingClientRect
    n.getBoundingClientRect=()=>twin()===!!ski?full():{left:0,top:0,width:0,height:0}
  }
  const captured=[],taps=[],buzzes=[],saved=kept,doc={hidden:false,addEventListener:(type,fn)=>{win[type]=fn}}
  Object.assign(surface,{
    addEventListener:(type,fn)=>{(heard[type]||=[]).push(fn)},
    querySelector:q=>q==='.steer-pad'?pad:null,
    querySelectorAll:q=>q==='[data-hold]'?[...Object.values(keys),...Object.values(jumps)]:q==='.ski-col'?Object.values(cols):[],
    setPointerCapture:id=>captured.push(id)
  })
  const clock={t:1000},state={active:true}
  const store={getItem:k=>saved[k]??null,setItem:(k,v)=>{saved[k]=String(v)}}
  const nav={getGamepads:()=>pads(),vibrate:ms=>buzzes.push(ms)}
  // Only while the controls are made is there a window: other tests share this process.
  const before=[globalThis.window,globalThis.innerWidth]
  globalThis.window={addEventListener:(type,fn)=>{win[type]=fn}}
  globalThis.innerWidth=1280
  let c
  try{c=controls(surface,()=>state.active,(code,target)=>{taps.push(code);return code==='GamepadStart'},undefined,prefs,{now:()=>clock.t,nav,timer:false,doc,store})}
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
  return {c,u:c.input,surface,pad,keys,cols,jumps,doc,saved,pause,fire,key,win,wait,clock,state,taps,buzzes,captured,restore:()=>{globalThis.innerWidth=before[1]}}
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
  near(g.u.steer,curve(.21,dead))
  assert.ok(g.u.steer>0&&g.u.steer<.06,'just past it is the gentlest of turns')
  for(const k of [.12,-.1,.08,0]){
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
  near(thumb(p,ramp/2),.25)
  assert.equal(thumb(p,ramp),1)
  assert.equal(p.latched,false)
  thumb(p,latch)
  assert.equal(p.latched,true)
  const q={x0:100,x:140,t0:0,side:1,radius:80,w:1,latched:false}
  near(thumb(q,10),curve(.5,dead))
  assert.equal(q.w,0)
})
test('Dragging on the open snow steers as before',()=>{
  const g=rig()
  const e=g.fire('pointerdown',1,640,300)
  assert.ok(e.stopped)
  assert.equal(g.u.steer,0)
  g.fire('pointermove',1,640+58,300)
  near(g.u.steer,curve(.5,.1,1.15))
  assert.ok(g.u.steer>.35&&g.u.steer<.5)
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
  near(g.u.steer,1-curve(.5,.1,1.15))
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
  g.win.deviceorientation({beta:0,gamma:0})
  g.wait(600)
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

// Steering nobody asked for: each way the stick, a controller or tilt could turn on its own.
test('arrow(): the ends of the pad are keys and the middle is only a stick',()=>{
  assert.equal(arrow(40,40,320),-1)
  assert.equal(arrow(120,40,320),-1)
  assert.equal(arrow(130,40,320),0)
  assert.equal(arrow(200,40,320),0)
  assert.equal(arrow(270,40,320),0)
  assert.equal(arrow(280,40,320),1)
  assert.equal(arrow(360,40,320),1)
})
test('A thumb resting on the middle of the stick does not turn',()=>{
  for(const x of [130,170,200,215,270]){
    const g=rig()
    g.fire('pointerdown',1,x,630,g.pad)
    for(let i=0;i<80;i++){g.wait(25);assert.equal(g.u.steer,0,'resting at '+x)}
    assert.ok(!g.keys.left.classList.contains('held')&&!g.keys.right.classList.contains('held'))
    // It never lies perfectly still.
    g.fire('pointermove',1,x+4,633)
    g.wait(400)
    g.fire('pointermove',1,x-5,628)
    g.wait(400)
    assert.equal(g.u.steer,0)
    g.fire('pointerup',1,x-5,628)
    for(let i=0;i<12;i++){g.wait(25);assert.equal(g.u.steer,0,'and lifting it is not a tap')}
    g.restore()
  }
})
test('A thumb that lands on an arrow and at once slides the other way gives no kick',()=>{
  const g=rig()
  g.fire('pointerdown',1,100,630,g.pad)
  let worst=0,sum=0
  // 500 px a second to the right, from the left arrow.
  for(let ms=5;ms<=120;ms+=5){
    g.clock.t+=5
    g.fire('pointermove',1,100+ms*.5,630)
    worst=Math.min(worst,g.u.steer)
    sum+=Math.min(0,g.u.steer)*5
  }
  assert.ok(worst>-.15,'the turn to the left never got going: '+worst)
  assert.ok(sum>-2.5,'all of it together is under three thousandths of a second of full turn: '+sum)
  assert.ok(g.u.steer>.3)
  g.restore()
})
test('settle(): a thumb that comes to rest near the middle becomes the middle',()=>{
  const p={x0:100,y0:50,x:118,y:52,sx:100,sy:50,st:0,radius:80}
  assert.equal(settle(p,10),false,'it has only just moved')
  assert.equal(settle(p,10+restTime-1),false)
  assert.equal(settle(p,10+restTime),true)
  assert.deepEqual([p.x0,p.y0],[118,52])
  assert.equal(settle(p,5000),false,'nothing left to do')
  // Held still far out is a turn that is meant.
  const q={x0:100,y0:50,x:100+80*restZone+1,y:50,sx:0,sy:0,st:0,radius:80}
  settle(q,0)
  assert.equal(settle(q,5000),false)
  assert.equal(q.x0,100)
  // One that keeps moving is never taken for resting.
  const m={x0:100,y0:50,x:100,y:50,sx:100,sy:50,st:0,radius:80}
  for(let t=0;t<3000;t+=100){m.x=100+(t/100%2?8:14);assert.equal(settle(m,t),false)}
  assert.equal(m.x0,100)
})
test('The place a thumb rests can creep without the stick turning it into a turn',()=>{
  const g=rig(),r=Math.min(96,320*.26)
  g.fire('pointerdown',1,200,630,g.pad)
  g.clock.t+=20
  g.fire('pointermove',1,200+r*.6,630)
  const turning=g.u.steer
  assert.ok(turning>.3)
  for(let i=0;i<60;i++)g.wait(50)
  assert.equal(g.u.steer,turning,'a held turn is kept for as long as it is held')
  // Back, but not quite to where it started: a slight turn at first, gone once the thumb has settled.
  g.fire('pointermove',1,200+r*.26,632)
  assert.ok(g.u.steer>0&&g.u.steer<.08)
  for(let i=0;i<8;i++)g.wait(50)
  assert.equal(g.u.steer,0)
  near(+g.pad.vars['--ox'],r*.26,.11)
  // From there the stick is measured from the new middle, both ways.
  g.fire('pointermove',1,200+r*.26+r*.6,632)
  near(g.u.steer,turning)
  g.fire('pointermove',1,200+r*.26-r*.6,632)
  near(g.u.steer,-turning)
  g.restore()
})
test('A second finger never adds a turn of its own',()=>{
  const g=rig()
  // Two on the stick: it belongs to the first.
  g.fire('pointerdown',1,200,630,g.pad)
  const second=g.fire('pointerdown',2,330,630,g.pad)
  assert.ok(second.stopped)
  g.wait(300)
  assert.equal(g.u.steer,0,'the second is not a held arrow')
  g.fire('pointermove',2,100,630)
  assert.equal(g.u.steer,0)
  g.fire('pointermove',1,80,630)
  assert.equal(g.u.steer,-1)
  g.fire('pointerup',2,100,630)
  assert.equal(g.u.steer,-1,'and lifting it changes nothing')
  // A hand on the snow while the stick is in use steers nothing.
  g.fire('pointerdown',3,700,300)
  g.fire('pointermove',3,900,300)
  assert.equal(g.u.steer,-1)
  g.fire('pointermove',1,200,630)
  assert.equal(g.u.steer,0)
  // Nor does it take over where it lies when the thumb lifts: it starts again from there.
  g.fire('pointerup',1,200,630)
  assert.equal(g.u.steer,0)
  g.fire('pointermove',3,900-58,300)
  near(g.u.steer,-curve(.5,.1,1.15))
  // Two on the snow: only the first steers, and the other starts from nothing when it is left alone.
  g.fire('pointerdown',4,500,400)
  g.fire('pointermove',4,100,400)
  near(g.u.steer,-curve(.5,.1,1.15))
  g.fire('pointerup',3,842,300)
  assert.equal(g.u.steer,0)
  g.fire('pointerup',4,100,400)
  // A finger lying on the snow creeps a little without turning.
  g.fire('pointerdown',5,640,300)
  g.fire('pointermove',5,640+11,304)
  assert.equal(g.u.steer,0)
  g.restore()
})
test('Losing the window, the tab or the shape of the screen lets everything go',()=>{
  for(const how of ['blur','pagehide','visibilitychange']){
    const g=rig()
    g.fire('pointerdown',1,80,630,g.pad)
    g.fire('pointerdown',2,...centre(g.keys.tuck),g.keys.tuck)
    g.key('keydown','ArrowLeft')
    g.wait(300)
    assert.deepEqual([g.u.steer,g.u.tuck],[-1,true])
    g.doc.hidden=true
    g.win[how]()
    assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake],[0,false,false],how)
    assert.ok(!g.keys.left.classList.contains('held')&&!g.keys.tuck.classList.contains('held'),how)
    // The fingers were still down: what they do next is not read until they land again.
    g.fire('pointermove',1,60,630)
    g.wait(300)
    assert.equal(g.u.steer,0,how)
    g.restore()
  }
  // Coming back to the tab is not a reason to let go.
  const v=rig()
  v.fire('pointerdown',1,80,630,v.pad)
  v.wait(300)
  v.win.visibilitychange()
  assert.equal(v.u.steer,-1)
  v.restore()
  for(const how of ['resize','orientationchange']){
    const g=rig()
    g.fire('pointerdown',1,200,630,g.pad)
    g.clock.t+=20
    g.fire('pointermove',1,290,630)
    g.fire('pointerdown',2,...centre(g.keys.brake),g.keys.brake)
    assert.equal(g.u.steer,1)
    g.win[how]()
    assert.equal(g.u.steer,0,how+': where the thumb is now is the middle')
    assert.equal(g.u.brake,true,'a key that is held stays held')
    g.fire('pointermove',1,290-90,630)
    assert.equal(g.u.steer,-1)
    g.fire('pointerup',1,200,630)
    assert.equal(g.u.steer,0)
    // A held arrow is let go too, and so is a drag on the snow.
    g.fire('pointerdown',3,330,630,g.pad)
    g.wait(300)
    assert.equal(g.u.steer,1)
    g.win[how]()
    g.wait(300)
    assert.equal(g.u.steer,0)
    g.fire('pointerup',3,330,630)
    g.wait(300)
    assert.equal(g.u.steer,0)
    g.fire('pointerdown',4,640,300)
    g.fire('pointermove',4,800,300)
    assert.equal(g.u.steer,1)
    g.win[how]()
    assert.equal(g.u.steer,0)
    g.restore()
  }
})
test('A worn or absent controller stick does not steer',()=>{
  assert.equal(readPad(gamepad([.2])).steer,0,'a worn stick rests this far off')
  assert.equal(readPad(gamepad([-.21])).any,false)
  assert.ok(readPad(gamepad([loose+.1])).steer>0)
  assert.equal(readPad(gamepad([-1]),false).steer,0)
  assert.equal(readPad(gamepad([-1],{15:true}),false).steer,1,'the d-pad is still read')
  // An axis that has sat hard over since it appeared is not a stick: a trigger, a throttle, a sensor.
  let pads=[gamepad([-1])]
  const g=rig({},()=>pads)
  for(let i=0;i<20;i++)g.wait(16)
  assert.equal(g.u.steer,0)
  assert.ok(!g.surface.classList.contains('gamepad'))
  pads=[gamepad([-1],{0:true})]
  g.wait(16)
  assert.deepEqual([g.u.steer,g.u.jump],[0,true],'its buttons work')
  // Once it has been seen at rest it is a stick.
  pads=[gamepad([.05])];g.wait(16)
  pads=[gamepad([-1])];g.wait(16)
  assert.equal(g.u.steer,-1)
  // Unplugged and another plugged into the same place: that one has to be seen at rest as well.
  pads=[null];g.wait(16)
  assert.equal(g.u.steer,0)
  pads=[gamepad([1])];g.wait(16)
  assert.equal(g.u.steer,0)
  g.restore()
})
test('A controller that goes away mid-turn leaves nothing held',()=>{
  let pads=[gamepad()],broken=false
  const g=rig({},()=>{if(broken)throw new Error('gone');return pads})
  g.wait(16)
  pads=[gamepad([1],{1:true})];g.wait(16)
  assert.deepEqual([g.u.steer,g.u.brake],[1,true])
  broken=true
  g.wait(16)
  assert.deepEqual([g.u.steer,g.u.brake],[0,false],'the browser stopped answering')
  broken=false
  pads=[gamepad([-1],{2:true})];g.wait(16)
  assert.deepEqual([g.u.steer,g.u.tuck],[-1,true])
  g.win.gamepaddisconnected()
  assert.deepEqual([g.u.steer,g.u.tuck],[0,false],'unplugged')
  g.restore()
})
test('Tilt takes the way the device is held as level, and a thumb on the stick overrules it',()=>{
  near(tiltLean(0,24,0),24,1e-9)
  near(tiltLean(24,0,90),24,1e-9)
  assert.equal(tiltSteer(0,8,0,24,8),0)
  assert.equal(tiltSteer(0,32,0,24,8),1)
  assert.equal(tiltSteer(0,-16,0,24,8),-1)
  assert.equal(tiltSteer(0,3,0),0,'three degrees is a hand, not a turn')
  const prefs={tilt:true}
  const g=rig(prefs)
  // Held 8 degrees off level, as most people do.
  for(let i=0;i<50;i++){g.win.deviceorientation({beta:0,gamma:8+(i%2?.4:-.4)});g.wait(16);assert.equal(g.u.steer,0)}
  g.win.deviceorientation({beta:0,gamma:32});g.wait(16)
  assert.equal(g.u.steer,1)
  g.win.deviceorientation({beta:0,gamma:-16});g.wait(16)
  assert.equal(g.u.steer,-1)
  // The thumb steers and the lean is left out.
  g.win.deviceorientation({beta:0,gamma:32});g.wait(16)
  g.fire('pointerdown',1,200,630,g.pad)
  assert.equal(g.u.steer,0)
  g.fire('pointerup',1,200,630)
  assert.equal(g.u.steer,1)
  // After a pause, level is learned again.
  g.c.clear()
  for(let i=0;i<40;i++){g.win.deviceorientation({beta:0,gamma:-10});g.wait(16)}
  assert.equal(g.u.steer,0)
  g.win.deviceorientation({beta:0,gamma:14});g.wait(16)
  assert.equal(g.u.steer,1)
  g.restore()
  // Held right over is not level: only so much is forgiven.
  const far=rig({tilt:true})
  for(let i=0;i<40;i++){far.win.deviceorientation({beta:0,gamma:40});far.wait(16)}
  assert.equal(far.u.steer,1)
  far.restore()
})

// The second layout: a column at each edge of the screen and a ball for each ski.
const B=(x,y)=>({x,y})
test('skis(): both balls the same way is a turn, and one alone turns as far',()=>{
  assert.deepEqual(skis(null,null),idle)
  assert.deepEqual(skis(B(0,0),B(0,0)),idle)
  assert.equal(skis(B(-1,0),B(-1,0)).steer,-1)
  assert.equal(skis(B(1,0),B(1,0)).steer,1)
  assert.equal(skis(B(-1,0),null).steer,-1,'the left thumb alone')
  assert.equal(skis(null,B(1,0)).steer,1,'the right thumb alone')
  near(skis(B(-1,0),B(0,0)).steer,-.5)
  // Dead in the middle, gentle near it, and never back on itself.
  assert.equal(skis(B(.12,0),B(-.1,0)).steer,0)
  assert.equal(skis(B(.13,.18),null).steer,0)
  let last=0
  for(let x=0;x<=1.2;x+=.02){
    const s=skis(B(x,0),B(x,0)).steer
    assert.ok(s>=last&&s<=1)
    near(skis(B(-x,0),B(-x,0)).steer,-s)
    last=s
  }
  assert.ok(skis(B(.4,0),B(.4,0)).steer<.25,'fine control near the middle')
  // A turn alone brakes nothing and tucks nothing.
  for(const s of [skis(B(-1,0),B(-1,0)),skis(B(1,.15),B(.8,-.15)),skis(null,B(-1,.1))])assert.deepEqual([s.brake,s.tuck,s.wedge,s.slow,s.crouch],[false,false,0,0,0])
})
test('skis(): tips together is a snowplough, both down brakes and both up tucks',()=>{
  // Left ball to the right and right ball to the left: the tips meet.
  const plough=skis(B(1,0),B(-1,0))
  assert.deepEqual([plough.steer,plough.wedge,plough.brake,plough.tuck],[0,1,true,false])
  assert.ok(plough.slow>.5&&plough.slow<1,'a plough is a gentler brake than a stop')
  const part=skis(B(.5,0),B(-.5,0))
  assert.ok(part.wedge>.3&&part.wedge<.55)
  assert.equal(part.brake,false,'half a plough is not yet the brake')
  // Tips apart is nothing at all, and so is one ball on its own.
  assert.deepEqual(skis(B(-1,0),B(1,0)),idle)
  assert.equal(skis(B(1,0),null).wedge,0)
  // A plough with more on one side turns towards the other.
  const turning=skis(B(1,0),B(-.5,0))
  assert.ok(turning.steer>0&&turning.wedge>0)
  const stop=skis(B(0,-1),B(0,-1))
  assert.deepEqual([stop.brake,stop.tuck,stop.slow,stop.crouch,stop.steer],[true,false,1,0,0])
  const tuck=skis(B(0,1),B(0,1))
  assert.deepEqual([tuck.brake,tuck.tuck,tuck.slow,tuck.crouch],[false,true,0,1])
  // It takes both: one thumb straying while the other holds its place does neither.
  assert.deepEqual(skis(B(0,-1),B(0,0)),idle)
  assert.deepEqual(skis(B(0,1),B(0,-1)),idle)
  // The weaker of the two is what counts.
  near(skis(B(0,-1),B(0,-.6)).slow,curve(.6,.2,1))
  // One thumb alone does it all.
  assert.equal(skis(B(0,-1),null).brake,true)
  assert.equal(skis(null,B(0,1)).tuck,true)
  // Braking comes out of the tuck, as on the keys.
  const both=skis(B(1,1),B(-1,1))
  assert.deepEqual([both.brake,both.tuck],[true,false])
  // Up and to the side in the air: a turn and a tuck together, for a spin with a grab.
  const grab=skis(B(-1,1),B(-1,1))
  assert.deepEqual([grab.steer,grab.tuck,grab.brake],[-1,true,false])
})
test('skis(): brake and tuck do not flicker at their thresholds',()=>{
  const at=y=>B(0,y)
  let s=idle,flips=0,was=false
  // Down to just past the threshold, then trembling about it.
  for(const y of [-.3,-.5,-.62,-.64,-.56,-.6,-.52,-.61,-.5,-.6,-.47,-.6]){
    s=skis(at(y),at(y),s)
    if(s.brake!==was){flips++;was=s.brake}
  }
  assert.deepEqual([flips,s.brake],[1,true])
  for(const y of [-.4,-.3,-.1,0]){s=skis(at(y),at(y),s)}
  assert.equal(s.brake,false)
  flips=0;was=false
  for(const y of [.3,.5,.62,.64,.56,.6,.52,.61,.5,.6]){
    s=skis(at(y),at(y),s)
    if(s.tuck!==was){flips++;was=s.tuck}
  }
  assert.deepEqual([flips,s.tuck],[1,true])
  // A turn drifts a little up or down with the arc of the thumb: not enough to tuck or brake.
  for(const y of [.3,-.3,.4,-.4])assert.deepEqual([skis(B(-1,y),null).brake,skis(B(-1,y),null).tuck],[false,false])
})
const L=[116,534],R=[1164,534],RX=158*.34,RY=340*.3
test('Two thumbs, a ball each: turn, plough, stop and tuck',()=>{
  const g=rig({skis:true})
  assert.ok(g.surface.classList.contains('skis'))
  const a=g.fire('pointerdown',1,...L,g.cols.l)
  assert.ok(a.stopped)
  g.fire('pointerdown',2,...R,g.cols.r)
  assert.deepEqual(g.captured,[1,2])
  assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck],[0,false,false])
  assert.ok(g.cols.l.classList.contains('live')&&g.cols.r.classList.contains('live'))
  // Both to the left.
  g.fire('pointermove',1,L[0]-60,L[1])
  near(g.u.steer,-.5)
  g.fire('pointermove',2,R[0]-60,R[1])
  assert.equal(g.u.steer,-1)
  // The ball is under the thumb as far as it travels, the ski turns with it and the outside ski carries the turn.
  near(+g.cols.l.vars['--bx'],-RX,.06)
  assert.equal(+g.cols.l.vars['--a'],-1)
  assert.equal(+g.cols.r.vars['--load'],1)
  assert.equal(+g.cols.l.vars['--load'],0)
  // Tips together.
  g.fire('pointermove',1,L[0]+60,L[1])
  assert.deepEqual([g.u.steer,g.u.brake,g.u.wedge],[0,true,1])
  assert.deepEqual([+g.cols.l.vars['--a'],+g.cols.r.vars['--a']],[1,-1])
  assert.ok(g.cols.l.classList.contains('stop'))
  assert.deepEqual([+g.cols.l.vars['--load'],+g.cols.r.vars['--load']],[1,1])
  // Back to the middle, then both down.
  g.fire('pointermove',1,...L);g.fire('pointermove',2,...R)
  assert.deepEqual([g.u.steer,g.u.brake,g.u.wedge],[0,false,0])
  assert.ok(!g.cols.l.classList.contains('stop'))
  g.fire('pointermove',1,L[0],L[1]+110)
  assert.equal(g.u.brake,false,'one is not both')
  g.fire('pointermove',2,R[0],R[1]+110)
  assert.deepEqual([g.u.brake,g.u.tuck,g.u.slow],[true,false,1])
  near(+g.cols.r.vars['--by'],RY,.06)
  // Both up.
  g.fire('pointermove',1,L[0],L[1]-110);g.fire('pointermove',2,R[0],R[1]-110)
  assert.deepEqual([g.u.brake,g.u.tuck,g.u.crouch],[false,true,1])
  assert.ok(g.cols.r.classList.contains('low'))
  // Up and across: a tuck in a turn.
  g.fire('pointermove',1,L[0]+60,L[1]-110);g.fire('pointermove',2,R[0]+60,R[1]-110)
  assert.deepEqual([g.u.steer,g.u.tuck],[1,true])
  // Let go of both: each ball springs back and nothing is held.
  g.fire('pointerup',1,0,0);g.fire('pointerup',2,0,0)
  assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck,g.u.wedge,g.u.slow,g.u.crouch],[0,false,false,0,0,0])
  for(const c of Object.values(g.cols)){
    assert.deepEqual([+c.vars['--bx'],+c.vars['--by'],+c.vars['--a'],+c.vars['--load']],[0,0,0,0])
    assert.ok(!c.classList.contains('live')&&!c.classList.contains('low')&&!c.classList.contains('stop'))
  }
  g.restore()
})
test('Each ball starts from where its thumb lands, and a resting thumb turns nothing',()=>{
  const g=rig({skis:true})
  // Well off the middle of each column.
  g.fire('pointerdown',1,70,440,g.cols.l)
  g.fire('pointerdown',2,1215,650,g.cols.r)
  for(let i=0;i<40;i++){g.wait(25);assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck],[0,false,false])}
  near(+g.cols.l.vars['--ox'],70-L[0],.06)
  near(+g.cols.l.vars['--oy'],440-L[1],.06)
  near(+g.cols.l.vars['--bx'],70-L[0],.06)
  // Thumbs roll a few pixels.
  g.fire('pointermove',1,76,436);g.fire('pointermove',2,1210,655)
  g.wait(100)
  assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck],[0,false,false])
  // From there the full travel is a full turn.
  g.fire('pointermove',1,70+60,440);g.fire('pointermove',2,1215+60,650)
  assert.equal(g.u.steer,1)
  // The rest place creeps: once the thumbs lie still again that is the middle.
  g.fire('pointermove',1,70+14,440+20);g.fire('pointermove',2,1215+14,650+20)
  assert.ok(g.u.steer>0&&g.u.steer<.1)
  for(let i=0;i<10;i++)g.wait(50)
  assert.equal(g.u.steer,0)
  near(+g.cols.l.vars['--ox'],84-L[0],.06)
  g.fire('pointermove',1,84-60,460);g.fire('pointermove',2,1229-60,670)
  assert.equal(g.u.steer,-1)
  g.restore()
})
test('One thumb alone can ride, and a third finger jumps',()=>{
  const g=rig({skis:true})
  g.fire('pointerdown',1,...R,g.cols.r)
  g.fire('pointermove',1,R[0]-60,R[1])
  assert.equal(g.u.steer,-1)
  g.fire('pointermove',1,R[0],R[1]+110)
  assert.deepEqual([g.u.steer,g.u.brake],[0,true])
  g.fire('pointermove',1,R[0]+60,R[1]-110)
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake],[1,true,false])
  // Jump with the free thumb, on the key beside either column.
  for(const side of ['l','r']){
    g.fire('pointerdown',5,...centre(g.jumps[side]),g.jumps[side])
    assert.equal(g.u.jump,true)
    assert.ok(g.jumps.l.classList.contains('held')&&g.jumps.r.classList.contains('held'),'both keys show it')
    assert.deepEqual([g.u.steer,g.u.tuck],[1,true],'and the ball is not disturbed')
    g.u.jump=false
    g.fire('pointerup',5,0,0)
    assert.ok(!g.jumps.l.classList.contains('held')&&!g.jumps.r.classList.contains('held'))
  }
  // Both balls held and a third finger on Jump.
  g.fire('pointerdown',2,...L,g.cols.l)
  g.fire('pointermove',2,L[0]+60,L[1]-110)
  g.fire('pointerdown',3,...centre(g.jumps.r),g.jumps.r)
  assert.deepEqual([g.u.steer,g.u.tuck,g.u.jump],[1,true,true])
  g.fire('pointerup',3,0,0)
  assert.deepEqual([g.u.steer,g.u.tuck],[1,true])
  // The buzz of a threshold crossed is felt, quietly.
  assert.ok(g.buzzes.includes(6)&&g.buzzes.includes(9))
  g.restore()
})
test('A ball let go by any path springs back, and nothing sticks',()=>{
  for(const end of ['pointerup','pointercancel','lostpointercapture','pointerleave']){
    const g=rig({skis:true})
    g.fire('pointerdown',1,...L,g.cols.l)
    g.fire('pointerdown',2,...R,g.cols.r)
    g.fire('pointerdown',3,...centre(g.jumps.l),g.jumps.l)
    g.u.jump=false
    g.fire('pointermove',1,L[0]-60,L[1]+110);g.fire('pointermove',2,R[0]-60,R[1]+110)
    assert.deepEqual([g.u.steer,g.u.brake],[-1,true])
    // One thumb goes: the other still has its ski.
    g.fire(end,1,0,0)
    assert.deepEqual([g.u.steer,g.u.brake],[-1,true],end)
    assert.ok(!g.cols.l.classList.contains('live')&&g.cols.r.classList.contains('live'))
    assert.equal(+g.cols.l.vars['--bx'],0)
    g.fire(end,2,0,0)
    g.fire(end,3,0,0)
    g.wait(pulse+1)
    assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck,g.u.jump],[0,false,false,false],end)
    assert.ok(!g.cols.r.classList.contains('live')&&!g.jumps.l.classList.contains('held'))
    // Late events for fingers that are gone do nothing.
    g.fire('pointermove',1,0,900);g.fire('pointermove',2,2000,900)
    g.fire('pointerup',1,0,0)
    assert.deepEqual([g.u.steer,g.u.brake],[0,false],end)
    // And the column takes a new thumb straight away.
    g.fire('pointerdown',4,...L,g.cols.l)
    g.fire('pointermove',4,L[0]+60,L[1])
    assert.equal(g.u.steer,1,end)
    g.restore()
  }
  for(const how of ['blur','pagehide','visibilitychange']){
    const g=rig({skis:true})
    g.fire('pointerdown',1,...L,g.cols.l);g.fire('pointerdown',2,...R,g.cols.r)
    g.fire('pointermove',1,L[0]+60,L[1]-110);g.fire('pointermove',2,R[0]+60,R[1]-110)
    assert.deepEqual([g.u.steer,g.u.tuck],[1,true])
    g.doc.hidden=true
    g.win[how]()
    assert.deepEqual([g.u.steer,g.u.tuck,g.u.brake],[0,false,false],how)
    assert.ok(!g.cols.l.classList.contains('live')&&!g.cols.r.classList.contains('low'))
    g.fire('pointermove',1,L[0]-60,L[1])
    assert.equal(g.u.steer,0)
    g.restore()
  }
  // The run ends or pauses with the thumbs down.
  const g=rig({skis:true})
  g.fire('pointerdown',1,...L,g.cols.l)
  g.fire('pointermove',1,L[0]-60,L[1]+110)
  g.c.clear()
  assert.deepEqual([g.u.steer,g.u.brake],[0,false])
  g.state.active=false
  const e=g.fire('pointerdown',2,...R,g.cols.r)
  assert.ok(!e.stopped)
  g.fire('pointermove',2,R[0]+60,R[1])
  assert.equal(g.u.steer,0,'nothing is read while paused')
  g.restore()
})
test('A stray finger in a column, or on the snow, does not take the ski from its thumb',()=>{
  const g=rig({skis:true})
  g.fire('pointerdown',1,...L,g.cols.l)
  g.fire('pointermove',1,L[0]-60,L[1])
  assert.equal(g.u.steer,-1)
  const stray=g.fire('pointerdown',2,L[0]+20,L[1]+90,g.cols.l)
  assert.ok(stray.stopped)
  g.fire('pointermove',2,L[0]+70,L[1]+90)
  assert.equal(g.u.steer,-1)
  g.fire('pointerup',2,0,0)
  assert.equal(g.u.steer,-1)
  assert.ok(g.cols.l.classList.contains('live'))
  assert.deepEqual(g.captured,[1])
  // A hand lying on the snow between the columns.
  g.fire('pointerdown',3,640,400)
  g.fire('pointermove',3,900,400)
  assert.equal(g.u.steer,-1)
  g.fire('pointermove',1,...L)
  assert.equal(g.u.steer,0)
  g.fire('pointerup',1,0,0)
  assert.equal(g.u.steer,0,'and it does not take over where it lies')
  g.restore()
})
test('Turning the screen under the thumbs re-centres both balls',()=>{
  for(const how of ['resize','orientationchange']){
    const g=rig({skis:true})
    g.fire('pointerdown',1,...L,g.cols.l);g.fire('pointerdown',2,...R,g.cols.r)
    g.fire('pointermove',1,L[0]+60,L[1]+110);g.fire('pointermove',2,R[0]+60,R[1]+110)
    assert.deepEqual([g.u.steer,g.u.brake],[1,true])
    g.win[how]()
    assert.deepEqual([g.u.steer,g.u.brake,g.u.tuck],[0,false,false],how)
    g.fire('pointermove',1,L[0],L[1]+110);g.fire('pointermove',2,R[0],R[1]+110)
    assert.equal(g.u.steer,-1,'measured from where they were')
    g.restore()
  }
})
test('The layout follows the setting, keeps the thumb stick as it was and lets go when it changes',()=>{
  const prefs={skis:false}
  const g=rig(prefs)
  assert.ok(!g.surface.classList.contains('skis'))
  // With the stick chosen a touch where a column would be is a drag on the snow, as ever.
  g.fire('pointerdown',1,...L,g.cols.l)
  g.fire('pointermove',1,L[0]+200,L[1])
  assert.equal(g.u.steer,1)
  assert.ok(!g.cols.l.classList.contains('live'))
  g.fire('pointerup',1,0,0)
  g.fire('pointerdown',2,80,630,g.pad)
  g.wait(300)
  assert.equal(g.u.steer,-1)
  // Changed in Settings in the middle of a run.
  prefs.skis=true
  g.wait(16)
  assert.ok(g.surface.classList.contains('skis'))
  assert.equal(g.u.steer,0,'the thumb on the stick is let go')
  g.fire('pointerdown',3,...L,g.cols.l)
  g.fire('pointermove',3,L[0]+60,L[1])
  assert.equal(g.u.steer,1)
  prefs.skis=false
  g.wait(16)
  assert.ok(!g.surface.classList.contains('skis'))
  assert.equal(g.u.steer,0)
  // Keys and a controller work with either.
  prefs.skis=true
  g.wait(16)
  g.key('keydown','ArrowLeft')
  assert.equal(g.u.steer,-1)
  assert.equal(+g.cols.l.vars['--a'],-1,'the skis show a turn made on the keys')
  g.key('keydown','ArrowDown')
  assert.deepEqual([g.u.brake,g.u.slow],[true,1])
  g.restore()
})
test('How to use the two columns is shown once, on the first ride with them',()=>{
  const prefs={skis:false}
  const g=rig(prefs)
  g.wait(16)
  assert.ok(!g.surface.classList.contains('ski-how'),'not with the stick')
  prefs.skis=true
  g.state.active=false
  g.wait(16)
  assert.ok(!g.surface.classList.contains('ski-how'),'not behind a menu')
  g.state.active=true
  g.wait(16)
  assert.ok(g.surface.classList.contains('ski-how'))
  // A stall of seconds while the first frames are drawn does not use up the time.
  g.wait(9000)
  assert.ok(g.surface.classList.contains('ski-how'))
  for(let i=0;i<680;i++)g.wait(16)
  assert.ok(g.surface.classList.contains('ski-how'))
  assert.deepEqual(g.saved,{})
  for(let i=0;i<80;i++)g.wait(16)
  assert.ok(!g.surface.classList.contains('ski-how'))
  assert.deepEqual(g.saved,{'aw2.skitip':'1'})
  g.wait(60000)
  assert.ok(!g.surface.classList.contains('ski-how'))
  g.restore()
  // Where the browser keeps nothing it is simply shown again, and a broken store breaks nothing.
  const bad=rig({skis:true})
  bad.wait(16)
  assert.ok(bad.surface.classList.contains('ski-how'))
  bad.restore()
})
test('The how-to is not shown to somebody who has seen it',()=>{
  const g=rig({skis:true},()=>[],{'aw2.skitip':'1'})
  for(let i=0;i<10;i++)g.wait(16)
  assert.ok(g.surface.classList.contains('skis')&&!g.surface.classList.contains('ski-how'))
  g.restore()
})
test('A lean held as the pause opens is not learned as level',()=>{
  const g=rig({tilt:true})
  g.wait(16)
  g.win.deviceorientation({beta:0,gamma:0})
  g.wait(600)
  // Leaning into a turn, the player pauses: the controls let go and the game stops.
  g.win.deviceorientation({beta:0,gamma:14})
  g.c.clear();g.state.active=false
  for(let i=0;i<40;i++){g.clock.t+=16;g.win.deviceorientation({beta:0,gamma:14})}
  // Back in the run, holding the tablet level again.
  g.state.active=true
  for(let i=0;i<40;i++){g.clock.t+=16;g.win.deviceorientation({beta:0,gamma:0})}
  g.wait(16)
  assert.equal(g.u.steer,0,'level is learned as play resumes')
  g.restore()
})
test('A second controller leaving does not drop the first one\'s held stick',()=>{
  let pads=[gamepad(),gamepad()]
  const g=rig({},()=>pads)
  g.wait(16)
  pads=[gamepad([1]),gamepad()];g.wait(16)
  assert.equal(g.u.steer,1)
  g.win.gamepaddisconnected({gamepad:{index:1}})
  pads=[gamepad([1]),null];g.wait(16)
  assert.equal(g.u.steer,1,'still turning with the first controller')
  g.restore()
})
