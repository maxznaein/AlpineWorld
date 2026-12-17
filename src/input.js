import {clamp,smooth} from './trails.js'
import {still} from './physics.js'
// A dead zone at the centre, fine control near it and the full turn at the edge.
export function curve(x,zone=.09,power=1.55){
  const a=Math.abs(x)
  return a>zone?Math.sign(x)*Math.min(1,((a-zone)/(.97-zone))**power):0
}
// One thumb on the steering pad. Left where it landed it is a button for that
// half of the pad: a tap or a hold is a full turn. Once it slides it is a stick
// centred where it landed, so nobody has to look down to find the middle.
export const ramp=80,latch=150,pulse=150
export function thumb(p,t){
  const dx=p.x-p.x0,slop=p.radius*.2
  if(!p.latched){
    if(Math.abs(dx)>slop)p.w=0
    else if(p.w&&t-p.t0>=latch)p.latched=true
  }
  // A held half lets go as the thumb slides back across towards the other one.
  if(p.latched&&p.w)p.w=Math.min(p.w,1-smooth(slop,slop*2.4,-p.side*dx))
  return p.w*p.side*clamp((t-p.t0)/ramp)+(1-p.w)*curve(dx/p.radius)
}
// The key under a thumb. The one already held reaches further, so a thumb
// resting on an edge does not flicker between two.
export function hit(x,y,spots,held=null){
  let best=null,near=1
  for(const s of spots){
    const d=Math.hypot(x-s.x,y-s.y)/(s.r*(s.name===held?1.42:1.1))
    if(d<=near){near=d;best=s.name}
  }
  return best
}
// A controller: left stick or d-pad steers, A jumps, B or the left trigger
// brakes, X or the right trigger tucks. Up and down on the d-pad match the arrow keys.
export function readPad(g){
  const b=i=>{const k=g.buttons?.[i];return !!k&&(k.pressed||k.value>.35)}
  const steer=clamp(curve(clamp(g.axes?.[0]||0,-1,1),.16,1.3)+Number(b(15))-Number(b(14)),-1,1)
  const s={steer,jump:b(0),brake:b(1)||b(6)||b(13),tuck:b(2)||b(7)||b(12),start:b(9)}
  s.any=!!steer||s.jump||s.brake||s.tuck||s.start
  return s
}
// Tilt: how far the screen's own left-to-right axis leans from level, whichever
// way up the device is held. beta and gamma are the event's, turn is screen.orientation.angle.
export function tiltSteer(beta,gamma,turn=0,full=24){
  if(!Number.isFinite(beta)||!Number.isFinite(gamma))return 0
  const k=Math.PI/180,gx=Math.cos(beta*k)*Math.sin(gamma*k),gy=-Math.sin(beta*k)
  const lean=Math.asin(clamp(gx*Math.cos(turn*k)-gy*Math.sin(turn*k),-1,1))/k
  return curve(clamp(lean/full,-1,1),.1,1.2)
}
export function controls(surface,active,tap,signal,prefs={},env={}){
  const pointers=new Map(),keys=new Set(),u=still()
  const now=env.now||(()=>performance.now()),nav=env.nav||globalThis.navigator||{},page=window
  const pad=surface.querySelector('.steer-pad')
  const press=[...surface.querySelectorAll('[data-hold]')]
  const none={steer:0,jump:false,brake:false,tuck:false,start:false,any:false}
  let taps=[],game=none,seen=false,probe=0,box=null,drawn={},lean={v:0,at:-1e9},tilting=false,asked=false,fingers=false
  function clear(){
    pointers.clear();keys.clear();taps=[]
    Object.assign(u,still())
    refresh()
  }
  const paint=(k,v)=>{if(drawn[k]!==v){drawn[k]=v;pad.style.setProperty(k,v)}}
  const mark=(node,k,on)=>{if(drawn[k]!==on){drawn[k]=on;node.classList.toggle(k,on);box=null}}
  const frame=()=>box||(box=pad.getBoundingClientRect())
  const reach=()=>clamp(frame().width*.26,36,96)
  // The turn asked for at this instant. A press on the pad builds and a tap
  // fades with time, so the physics reads it afresh on every tick.
  function turn(t){
    let angle=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))+game.steer
    for(const p of taps)if(t<p.until)angle+=thumb(p,t)
    for(const p of pointers.values())if(p.control==='steer')angle+=p.pad?thumb(p,t):p.amount
    if(prefs.tilt&&t-lean.at<600)angle+=lean.v
    return clamp(angle,-1,1)
  }
  Object.defineProperty(u,'steer',{get:()=>turn(now()),set(){},enumerable:true})
  function refresh(t=now()){
    u.brake=keys.has('ArrowDown')||keys.has('KeyS')||game.brake
    u.tuck=keys.has('ArrowUp')||keys.has('KeyW')||game.tuck
    let jump=keys.has('Space')||game.jump,live=null
    if(taps.length)taps=taps.filter(p=>t<p.until)
    for(const p of pointers.values()){
      if(p.control==='brake')u.brake=true
      if(p.control==='tuck')u.tuck=true
      if(p.control==='jump')jump=true
      if(p.pad)live=p
    }
    const steer=turn(t)
    if(u.brake)u.tuck=false
    const down={left:steer<-.03,right:steer>.03,brake:u.brake,tuck:u.tuck,jump}
    for(const button of press){
      const k=button.dataset.hold
      if(drawn[k]!==down[k]){drawn[k]=down[k];button.classList.toggle('held',down[k])}
    }
    paint('--steer',steer.toFixed(3))
    mark(pad,'live',!!live)
    // The knob sits under the thumb. With no thumb on it, it shows the turn.
    const r=live?live.radius:reach(),b=frame()
    let kx=steer*r,ky=0
    if(live){
      const cx=b.left+b.width*.5,cy=b.top+b.height*.5,ox=live.x0-cx,oy=live.y0-cy
      kx=clamp(ox+clamp(live.x-live.x0,-r,r),-b.width*.5,b.width*.5)
      ky=clamp(oy+clamp(live.y-live.y0,-r*.6,r*.6),-b.height*.5,b.height*.5)
      paint('--ox',ox.toFixed(1));paint('--oy',oy.toFixed(1));paint('--r',r.toFixed(1))
    }
    paint('--kx',kx.toFixed(1));paint('--ky',ky.toFixed(1))
  }
  const buzz=ms=>{if(fingers&&!prefs.calm)try{nav.vibrate?.(ms)}catch{}}
  const spots=()=>press.filter(b=>!pad.contains(b)).map(b=>{
    const r=b.getBoundingClientRect()
    return {name:b.dataset.hold,x:r.left+r.width*.5,y:r.top+r.height*.5,r:Math.max(r.width,r.height)*.5}
  }).filter(s=>s.r>0)
  function drag(e){
    const p=pointers.get(e.pointerId)
    if(!p)return
    if(p.pad){p.x=e.clientX;p.y=e.clientY}
    else if(p.control==='steer')p.amount=clamp((e.clientX-p.anchor)/p.travel,-1,1)
    else{
      // A thumb slides from one key to the next without lifting, and off them all to let go.
      const over=hit(e.clientX,e.clientY,p.spots,p.control)
      if(over===p.control)return
      p.control=over
      if(over==='jump'){u.jump=true;buzz(9)}
    }
    refresh()
  }
  function up(e){
    // A capture handed on from a key to the surface is not a finger lifting.
    if(e.type==='lostpointercapture'&&e.target!==surface)return
    const p=pointers.get(e.pointerId)
    if(!p)return
    pointers.delete(e.pointerId)
    const t=now()
    // A quick tap on a half still turns for a moment.
    if(e.type==='pointerup'&&p.pad&&p.w&&!p.latched&&Math.abs(p.x-p.x0)<=p.radius*.2){p.until=p.t0+pulse;taps.push(p)}
    refresh(t)
  }
  surface.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse'){
      fingers=true
      if(drawn.gamepad)mark(surface,'gamepad',false)
      // Where tilt needs asking for, a touch is the only moment it can be asked.
      if(prefs.tilt&&!asked){
        asked=true
        try{globalThis.DeviceOrientationEvent?.requestPermission?.()?.catch?.(()=>{})}catch{}
      }
    }
    if(!active()||e.button>0||e.target.closest('[data-do]'))return
    const isPad=!!e.target.closest('.steer-pad')
    const action=isPad?null:e.target.closest('[data-hold]')?.dataset.hold
    e.preventDefault()
    const t=now()
    if(isPad){
      box=null
      const b=frame()
      pointers.set(e.pointerId,{control:'steer',pad:true,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,t0:t,side:e.clientX<b.left+b.width*.5?-1:1,radius:reach(),w:1,latched:false})
    }else if(action){
      pointers.set(e.pointerId,{control:action,spots:spots()})
      if(action==='jump'){u.jump=true;buzz(9)}
    }else pointers.set(e.pointerId,{control:'steer',anchor:e.clientX,travel:clamp(innerWidth*.13,55,116),amount:0})
    try{surface.setPointerCapture(e.pointerId)}catch{}
    refresh(t)
  })
  surface.addEventListener('pointermove',drag)
  for(const type of ['pointerup','pointercancel','lostpointercapture','pointerleave'])surface.addEventListener(type,up)
  // No long-press menu on the play surface.
  surface.addEventListener('contextmenu',e=>e.preventDefault())
  const keysInGame=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','KeyA','KeyD','KeyW','KeyS','Space']
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||e.target.isContentEditable)return
    if(active()&&keysInGame.includes(e.code)){
      e.preventDefault()
      if(e.repeat)return
      if(e.code==='Space')u.jump=true
      keys.add(e.code)
      refresh()
    }else if(!e.repeat&&tap(e.code,e.target))e.preventDefault()
  },{signal})
  window.addEventListener('keyup',e=>{if(keys.delete(e.code))refresh()},{signal})
  window.addEventListener('blur',clear,{signal})
  window.addEventListener('resize',()=>{box=null},{signal})
  window.addEventListener('gamepadconnected',()=>{seen=true},{signal})
  const onTilt=e=>{
    if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return
    lean={v:tiltSteer(e.beta,e.gamma,globalThis.screen?.orientation?.angle??globalThis.orientation??0),at:now()}
  }
  // Called many times a second: the controller, the tap and hold timing and the two layout preferences.
  function poll(t=now()){
    mark(surface,'lefty',!!prefs.lefty)
    if(prefs.tilt&&!tilting){tilting=true;page.addEventListener('deviceorientation',onTilt,{signal})}
    let pads=null
    if(seen||t-probe>1000){
      probe=t
      try{pads=nav.getGamepads?.()}catch{}
    }
    const was=game
    if(pads){
      game=none
      for(const g of pads){
        if(!g||g.connected===false)continue
        seen=true
        const s=readPad(g)
        if(!s.any)continue
        game=game===none?s:{steer:clamp(game.steer+s.steer,-1,1),jump:game.jump||s.jump,brake:game.brake||s.brake,tuck:game.tuck||s.tuck,start:game.start||s.start,any:true}
      }
      if(game.any){
        // A controller in use has the screen to itself until the next touch.
        mark(surface,'gamepad',true)
        if(game.jump&&!was.jump&&active())u.jump=true
        if(game.start&&!was.start)tap('GamepadStart',surface)
      }
    }
    let held=taps.length>0||game!==was||(prefs.tilt&&t-lean.at<700)
    for(const p of pointers.values())if(p.pad&&p.w)held=true
    if(held)refresh(t)
  }
  mark(surface,'lefty',!!prefs.lefty)
  if(env.timer!==false){
    const timer=setInterval(poll,16)
    signal?.addEventListener('abort',()=>clearInterval(timer))
  }
  refresh()
  return {input:u,clear,poll,buzz}
}
export function draggable(target,apply){
  let p=null
  target.addEventListener('pointerdown',e=>{
    if(p||e.button>0||e.target.closest('button'))return
    target.setPointerCapture(e.pointerId)
    p={id:e.pointerId,x:e.clientX}
  })
  target.addEventListener('pointermove',e=>{
    if(!p||p.id!==e.pointerId)return
    apply(e.clientX-p.x)
    p.x=e.clientX
  })
  target.addEventListener('lostpointercapture',()=>{p=null})
}
