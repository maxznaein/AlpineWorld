import {clamp,smooth} from './trails.js'
import {still} from './physics.js'
import {rideKeys,padDeadzone,fullTilt,touchTurn} from './control-profile.js'
import {checkTilt} from './ios.js'
import {cleanCarve} from './audio-mix.js'
// A dead zone at the centre, fine control near it and the full turn at the edge.
export function curve(x,zone=.09,power=1.55){
  const a=Math.abs(x)
  return a>zone?Math.sign(x)*Math.min(1,((a-zone)/(.97-zone))**power):0
}
// One thumb on the steering pad. Left where it landed on an arrow it is a
// button: a tap or a hold is a full turn. Once it slides, or if it landed in
// the middle, it is a stick centred where it landed, so nobody has to look
// down to find the middle and a thumb can rest there without turning.
export const ramp=80,latch=150,pulse=150
// A thumb on glass rolls a few millimetres without meaning anything by it.
export const dead=.13
// The ends of the pad are the arrows. The middle is only ever a stick.
export const arrow=(x,left,width)=>{const k=(x-left)/width;return k<.27?-1:k>.73?1:0}
export function thumb(p,t){
  const dx=p.x-p.x0,slop=p.radius*.2
  if(!p.latched){
    if(Math.abs(dx)>slop)p.w=0
    else if(p.w&&t-p.t0>=latch)p.latched=true
  }
  // A held half lets go as the thumb slides back across towards the other one.
  if(p.latched&&p.w)p.w=Math.min(p.w,1-smooth(slop,slop*2.4,-p.side*dx))
  // The press builds slowly at first, so a thumb that lands and at once slides the other way gives no kick.
  return p.w*p.side*clamp((t-p.t0)/ramp)**2+(1-p.w)*curve(dx/p.radius,dead)
}
// Where a thumb rests creeps over a long run. One that has come to rest near
// the middle becomes the middle, so the creep never adds up to a turn.
export const restZone=.3,restTime=350
export function settle(p,t,rx=p.radius,ry=rx){
  if(Math.hypot(p.x-p.sx,p.y-p.sy)>3){p.sx=p.x;p.sy=p.y;p.st=t;return false}
  if(t-p.st<restTime||(p.x===p.x0&&p.y===p.y0)||Math.abs(p.x-p.x0)>restZone*rx||Math.abs(p.y-p.y0)>restZone*ry)return false
  p.x0=p.x;p.y0=p.y
  return true
}
// Two skis: a ball for each, read from where its thumb landed, x to the right
// and y up the screen, each -1..1. Both the same way is a turn, and one ball
// alone turns as far. Tips together is a snowplough, both down is the brake
// and both up is a tuck. Brake and tuck have to be let well go before they
// let go, so neither flickers at its threshold: was is the last answer.
export const idle={steer:0,wedge:0,slow:0,crouch:0,brake:false,tuck:false}
export function skis(l,r,was=idle){
  const both=!!l&&!!r,x=b=>b?curve(clamp(b.x,-1,1),.14,1.35):0,y=b=>b?curve(clamp(b.y,-1,1),.2,1):0
  const lx=x(l),rx=x(r),ly=y(l),ry=y(r)
  const steer=both?(lx+rx)/2:lx+rx
  const wedge=both?clamp(Math.min(lx,-rx)):0
  const lift=both?(ly*ry>0?Math.sign(ly)*Math.min(Math.abs(ly),Math.abs(ry)):0):ly+ry
  const brake=-lift>(was.brake?.3:.5)||wedge>(was.brake?.35:.55)
  const slow=clamp(Math.max(-lift,wedge*.6))
  return {steer,wedge,slow,crouch:slow?0:clamp(lift),brake,tuck:!brake&&lift>(was.tuck?.3:.5)}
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
// A worn stick sits a little off its middle, and one that has never been seen
// at rest (stick false) is some other kind of axis: neither steers.
export const loose=.22
// The phone (phone.js) has the buttons the ride leaves free: View opens it, the bumpers walk it and Y presses.
const phoneKeys=['PadPhone','PadPrev','PadNext','PadOk']
export const phonePad=g=>[8,4,5,3].reduce((m,b,i)=>m|(g.buttons?.[b]?.pressed?1<<i:0),0)
export function readPad(g,stick=true,prefs){
  const b=i=>{const k=g.buttons?.[i];return !!k&&(k.pressed||k.value>.35)}
  const steer=clamp((stick?curve(clamp(g.axes?.[0]||0,-1,1),padDeadzone(prefs),1.3):0)+Number(b(15))-Number(b(14)),-1,1)
  const swap=prefs?.padLayout==='swap'
  const s={steer,jump:b(swap?1:0),brake:b(swap?0:1)||b(6)||b(13),tuck:b(2)||b(7)||b(12),start:b(9)}
  s.any=!!steer||s.jump||s.brake||s.tuck||s.start
  return s
}
// Tilt: how far the screen's own left-to-right axis leans from level, in
// degrees, whichever way up the device is held. beta and gamma are the
// event's, turn is screen.orientation.angle.
export function tiltLean(beta,gamma,turn=0){
  if(!Number.isFinite(beta)||!Number.isFinite(gamma))return 0
  const k=Math.PI/180,gx=Math.cos(beta*k)*Math.sin(gamma*k),gy=-Math.sin(beta*k)
  return Math.asin(clamp(gx*Math.cos(turn*k)-gy*Math.sin(turn*k),-1,1))/k
}
// zero is the lean that counts as level: nobody holds a tablet dead flat.
export const tiltSteer=(beta,gamma,turn=0,full=24,zero=0)=>curve(clamp((tiltLean(beta,gamma,turn)-zero)/full,-1,1),.14,1.2)
// Progressive enhancement: unsupported or inaccessible actuators are a
// no-op. An edge gets one short pulse, never a continuous vibration.
export function carvePulse(r,pad,prefs,state,t){
  const force=prefs.rumble!==false&&!prefs.calm?cleanCarve(r):0
  const edge=force?Math.sign(r.edge):0
  if(!edge){state.edge=0;return false}
  if(edge===state.edge||t<(state.after??0))return false
  const motor=pad?.vibrationActuator
  if(typeof motor?.playEffect!=='function')return false
  state.edge=edge;state.after=t+230
  try{
    motor.playEffect('dual-rumble',{duration:38,startDelay:0,weakMagnitude:.09+.19*force,strongMagnitude:0})?.catch?.(()=>{})
    return true
  }catch{return false}
}
export function controls(surface,active,tap,signal,prefs={},env={}){
  const pointers=new Map(),keys=new Set(),u=still()
  let steerPad=null
  const carveState={edge:0,after:0}
  const now=env.now||(()=>performance.now()),nav=env.nav||globalThis.navigator||{},page=window,doc=env.doc||globalThis.document
  const pad=surface.querySelector('.steer-pad')
  const press=[...surface.querySelectorAll('[data-hold]')],cols=[...surface.querySelectorAll('.ski-col')]
  const knobs=new Map(cols.map(c=>[c,c.querySelector?.('b')]))
  const none={steer:0,jump:false,brake:false,tuck:false,start:false,any:false}
  const ink=new Map(),rects=new Map(),rested=new Set()
  let taps=[],game=none,seen=false,probe=0,lean={v:0,at:-1e9,zero:0,sum:0,n:0,t0:0},tilting=false,asked=false,fingers=false,padWas=0
  // What steers by touch: the one thumb on the stick, or the thumb on each ski ball.
  let bindings=rideKeys(prefs)
  const downKey=role=>{for(const code of keys)if(bindings[code]===role)return true;return false}
  const resetLean=()=>{lean.n=lean.sum=lean.v=lean.zero=0;lean.at=-Infinity}
  const recenterTilt=()=>{if(prefs.tilt){resetLean();lean.manual=true}}
  let stick=null,balls={l:null,r:null},ski=idle,twin=false,tip=0,tipAt=0
  const lift=()=>{pointers.clear();taps=[];stick=null;balls={l:null,r:null}}
  function clear(){
    lift();keys.clear();steerPad=null;carveState.edge=0
    resetLean()
    Object.assign(u,still())
    refresh()
  }
  const memo=node=>ink.get(node)||ink.set(node,{}).get(node)
  const paint=(k,v,node=pad)=>{const d=memo(node);if(d[k]!==v){d[k]=v;node.style.setProperty(k,v)}}
  const mark=(node,k,on,moves=true)=>{const d=memo(node);if(d[k]!==on){d[k]=on;node.classList.toggle(k,on);if(moves)rects.clear()}}
  const frame=(node=pad)=>rects.get(node)||rects.set(node,node.getBoundingClientRect()).get(node)
  const reach=()=>clamp(frame().width*.26,36,96)
  const ball=p=>p&&{x:(p.x-p.x0)/p.rx,y:(p.y0-p.y)/p.ry}
  const lead=()=>{for(const p of pointers.values())if(p.control==='steer'&&!p.pad)return p;return null}
  // The turn asked for at this instant. A press on the pad builds and a tap
  // fades with time, so the physics reads it afresh on every tick.
  function turn(t){
    let angle=Number(downKey('right'))-Number(downKey('left'))+game.steer
    for(const p of taps)if(t<p.until)angle+=thumb(p,t)
    // One touch steers at a time. A finger on the snow counts only while the
    // stick and the balls are free, and only the first: a second finger or
    // the heel of a hand resting on the glass must not add a turn of its own.
    const snow=lead(),touch=!!stick||!!balls.l||!!balls.r||!!snow
    if(touch)angle+=touchTurn(stick?thumb(stick,t):balls.l||balls.r?ski.steer:curve(snow.amount,.1,1.15),prefs)
    if(prefs.tilt&&!touch&&t-lean.at<600)angle+=lean.v
    return clamp(angle,-1,1)
  }
  Object.defineProperty(u,'steer',{get:()=>turn(now()),set(){},enumerable:true})
  function refresh(t=now()){
    const was=ski
    ski=balls.l||balls.r?skis(ball(balls.l),ball(balls.r),ski):idle
    u.brake=downKey('brake')||game.brake
    u.tuck=downKey('tuck')||game.tuck
    let jump=downKey('jump')||game.jump
    if(taps.length)taps=taps.filter(p=>t<p.until)
    for(const p of pointers.values()){
      if(p.control==='brake')u.brake=true
      if(p.control==='tuck')u.tuck=true
      if(p.control==='jump')jump=true
    }
    // How hard, 0..1, for a physics that wants more than on and off: a key is all of it.
    u.slow=u.brake?1:ski.slow
    u.brake||=ski.brake
    u.crouch=u.brake?0:u.tuck?1:ski.crouch
    u.tuck=!u.brake&&(u.tuck||ski.tuck)
    u.wedge=ski.wedge
    if((ski.brake&&!was.brake)||(ski.tuck&&!was.tuck))buzz(6)
    const steer=turn(t)
    const down={left:steer<-.03,right:steer>.03,brake:u.brake,tuck:u.tuck,jump}
    for(const button of press)mark(button,'held',down[button.dataset.hold],false)
    paint('--steer',steer.toFixed(3))
    mark(pad,'live',!!stick)
    // The knob sits under the thumb. With no thumb on it, it shows the turn.
    const r=stick?stick.radius:reach(),b=frame()
    let kx=steer*r,ky=0
    if(stick){
      const cx=b.left+b.width*.5,cy=b.top+b.height*.5,ox=stick.x0-cx,oy=stick.y0-cy
      kx=clamp(ox+clamp(stick.x-stick.x0,-r,r),-b.width*.5,b.width*.5)
      ky=clamp(oy+clamp(stick.y-stick.y0,-r*.6,r*.6),-b.height*.5,b.height*.5)
      paint('--ox',ox.toFixed(1));paint('--oy',oy.toFixed(1));paint('--r',r.toFixed(1))
    }
    paint('--kx',kx.toFixed(1));paint('--ky',ky.toFixed(1))
    // Each ball sits under its thumb, its ski turns with it and the ski carrying the load lights up:
    // the outside one in a turn, both in a plough, a stop or a tuck.
    for(const c of cols){
      const s=c.dataset.ski,p=balls[s],f=frame(c)
      let bx=0,by=0,a=steer
      if(p){
        // The ball stays inside its column, even at the screen's edge.
        const k=knobs.get(c),hw=Math.max(0,f.width*.5-(k?frame(k).width*.5:0))
        const cx=f.left+f.width*.5,cy=f.top+f.height*.5,ox=p.x0-cx,oy=p.y0-cy,dx=clamp(p.x-p.x0,-p.rx,p.rx)
        bx=clamp(ox+dx,-hw,hw)
        by=clamp(oy+clamp(p.y-p.y0,-p.ry,p.ry),-f.height*.5,f.height*.5)
        a=dx/p.rx
        paint('--ox',ox.toFixed(1),c);paint('--oy',oy.toFixed(1),c)
      }
      paint('--bx',bx.toFixed(1),c);paint('--by',by.toFixed(1),c);paint('--a',a.toFixed(2),c)
      paint('--load',clamp(Math.max(steer*(s==='l'?1:-1),ski.wedge,u.brake||u.tuck?1:0)).toFixed(2),c)
      mark(c,'live',!!p,false);mark(c,'stop',u.brake,false);mark(c,'low',u.tuck,false)
    }
  }
  const buzz=ms=>{if(fingers&&!prefs.calm)try{nav.vibrate?.(ms)}catch{}}
  const spots=()=>press.filter(b=>!pad.contains(b)).map(b=>{
    const r=b.getBoundingClientRect()
    return {name:b.dataset.hold,x:r.left+r.width*.5,y:r.top+r.height*.5,r:Math.max(r.width,r.height)*.5}
  }).filter(s=>s.r>0)
  function drag(e){
    const p=pointers.get(e.pointerId)
    if(!p)return
    p.x=e.clientX;p.y=e.clientY
    if(p.control==='steer'&&!p.pad)p.amount=clamp((p.x-p.anchor)/p.travel,-1,1)
    else if(!p.pad&&!p.ski){
      // A thumb slides from one key to the next without lifting, and off them all to let go.
      const over=hit(p.x,p.y,p.spots,p.control)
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
    const first=lead()
    pointers.delete(e.pointerId)
    if(p===stick)stick=null
    if(p.ski)balls[p.ski]=null
    // What was steering has gone. A finger still on the snow starts from where it lies: it does not take over mid-turn.
    if(p.pad||p.ski||p===first)for(const q of pointers.values())if(q.control==='steer'){q.anchor=q.x;q.amount=0}
    const t=now()
    // A quick tap on an arrow still turns for a moment.
    if(e.type==='pointerup'&&p.pad&&p.w&&!p.latched&&Math.abs(p.x-p.x0)<=p.radius*.2){p.until=p.t0+pulse;taps.push(p)}
    refresh(t)
  }
  // The screen turned or changed size under the thumbs: where each one is now
  // is its new middle, so nothing is left turning by a reference that has gone.
  function rebase(){
    rects.clear();taps=[]
    const t=now()
    for(const p of pointers.values()){
      if(p.pad||p.ski)Object.assign(p,{x0:p.x,y0:p.y,sx:p.x,sy:p.y,st:t,w:0})
      else if(p.control==='steer'){p.anchor=p.x;p.amount=0}
      else p.spots=spots()
    }
    refresh(t)
  }
  surface.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse'){
      fingers=true
      mark(surface,'gamepad',false)
    }
    if(!active()||e.button>0||e.target.closest('[data-do]'))return
    const col=twin?e.target.closest('.ski-col'):null,isPad=!col&&!!e.target.closest('.steer-pad')
    const action=col||isPad?null:e.target.closest('[data-hold]')?.dataset.hold
    e.preventDefault()
    // The stick and each ball belong to the thumb that got there first. Another finger landing beside it is not a second stick.
    if(col?balls[col.dataset.ski]:isPad&&stick)return
    const t=now(),x=e.clientX,y=e.clientY,land={x0:x,y0:y,x,y,sx:x,sy:y,st:t,t0:t}
    if(col){
      rects.clear()
      const b=frame(col),ry=clamp(b.height*.3,40,120)
      pointers.set(e.pointerId,balls[col.dataset.ski]={control:'ski',ski:col.dataset.ski,...land,ry,rx:clamp(b.width*.34,30,ry*.62)})
    }else if(isPad){
      rects.clear()
      const b=frame(),side=arrow(x,b.left,b.width)
      pointers.set(e.pointerId,stick={control:'steer',pad:true,...land,side,radius:reach(),w:side?1:0,latched:false})
    }else if(action){
      pointers.set(e.pointerId,{control:action,spots:spots(),x,y})
      if(action==='jump'){u.jump=true;buzz(9)}
    }else pointers.set(e.pointerId,{control:'steer',anchor:x,travel:clamp(innerWidth*.13,55,116),amount:0,x,y})
    try{surface.setPointerCapture(e.pointerId)}catch{}
    refresh(t)
  })
  surface.addEventListener('pointermove',drag)
  for(const type of ['pointerup','pointercancel','lostpointercapture','pointerleave'])surface.addEventListener(type,up)
  // No long-press menu on the play surface.
  surface.addEventListener('contextmenu',e=>e.preventDefault())
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||e.target.isContentEditable)return
    // A phone button reached by Tab is pressed, not jumped over.
    if(e.code==='Space'&&e.target.matches?.('#phone button:focus-visible'))return
    const role=bindings[e.code]
    if(active()&&Object.hasOwn(bindings,e.code)){
      e.preventDefault()
      if(e.repeat)return
      if(role==='jump'&&!downKey('jump'))u.jump=true
      keys.add(e.code)
      refresh()
    }else if(!e.repeat&&tap(e.code,e.target))e.preventDefault()
  },{signal})
  window.addEventListener('keyup',e=>{if(keys.delete(e.code))refresh()},{signal})
  // Nothing is held once the game cannot see it let go: another window, another tab, the screen off.
  if(!prefs.localSeat)window.addEventListener('blur',clear,{signal})
  window.addEventListener('pagehide',clear,{signal})
  doc?.addEventListener?.('visibilitychange',()=>{if(doc.hidden)clear()},{signal})
  window.addEventListener('resize',rebase,{signal})
  window.addEventListener('orientationchange',()=>{resetLean();rebase()},{signal})
  window.addEventListener('alpineworld:recenter-tilt',recenterTilt,{signal})
  window.addEventListener('gamepadconnected',()=>{seen=true},{signal})
  window.addEventListener('gamepaddisconnected',e=>{rested.delete(e?.gamepad?.index);if(game!==none){game=none;refresh()}},{signal})
  const onTilt=e=>{
    if(!prefs.tilt||!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return
    const t=now(),deg=tiltLean(e.beta,e.gamma,globalThis.screen?.orientation?.angle??globalThis.orientation??0)
    // Level is however the device is held for the first half second of play, within reason:
    // nothing is learned while paused, so a lean held as the pause opens is not taken as level.
    if(!active()){resetLean();return}
    if(!lean.n)lean.t0=t
    if(t-lean.t0<=500){lean.sum+=deg;lean.n++;const range=lean.manual?40:15;lean.zero=clamp(lean.sum/lean.n,-range,range)}
    lean.v=curve(clamp((deg-lean.zero)/fullTilt(prefs),-1,1),.14,1.2);lean.at=t
  }
  // Called many times a second: the controller, the tap and hold timing and the layout preferences.
  function poll(t=now()){
    const selected=rideKeys(prefs)
    if(selected!==bindings){bindings=selected;keys.clear();refresh(t)}
    mark(surface,'lefty',!!prefs.lefty)
    // The second layout: a column and a ball for each ski. Thumbs down on the old one are let go.
    const want=!!prefs.skis&&cols.length>1
    if(want!==twin){twin=want;lift();mark(surface,'skis',twin);refresh(t)}
    // How to use it, once: shown for the first seconds of the first ride with it.
    if(twin&&tip>=0&&active()){
      const store=env.store||globalThis.localStorage
      if(!tip){
        let told=null
        try{told=store?.getItem('aw2.skitip')}catch{}
        tip=told?-1:12000;tipAt=t
        mark(surface,'ski-how',tip>0,false)
      // It counts only time the game is running: the first frames of a ride can stall for seconds on a slow tablet.
      }else if((tip-=Math.min(t-tipAt,100),tipAt=t,tip<=0)){
        tip=-1
        mark(surface,'ski-how',false,false)
        try{store?.setItem('aw2.skitip','1')}catch{}
      }
    }
    if(!prefs.tilt&&tilting){page.removeEventListener?.('deviceorientation',onTilt);tilting=asked=false;lean.manual=false;resetLean()}
    if(prefs.tilt&&!tilting){tilting=true;page.addEventListener('deviceorientation',onTilt,{signal})}
    // Where tilt needs asking for (iOS), a finished tap asks (ios.js); elsewhere, check readings come at all.
    if(prefs.tilt&&!asked)asked=checkTilt()
    let pads=null
    const was=game
    if(seen||t-probe>1000){
      probe=t
      // A browser that stops answering has no controller: nothing it last said is kept.
      try{pads=nav.getGamepads?.()}catch{game=none}
    }
    if(pads){
      game=none;steerPad=null
      let i=0,extra=0
      for(const g of pads){
        const n=g?.index??i
        if(prefs.localSeat&&n!==prefs.localSeat-1){i++;continue}
        i++
        if(!g||g.connected===false){rested.delete(n);continue}
        seen=true
        extra|=phonePad(g)
        if(Math.abs(g.axes?.[0]||0)<padDeadzone(prefs))rested.add(n)
        const s=readPad(g,rested.has(n),prefs)
        if(Math.abs(s.steer)>.08&&(!steerPad||Math.abs(s.steer)>Math.abs(game.steer)))steerPad=g
        if(!s.any)continue
        game=game===none?s:{steer:clamp(game.steer+s.steer,-1,1),jump:game.jump||s.jump,brake:game.brake||s.brake,tuck:game.tuck||s.tuck,start:game.start||s.start,any:true}
      }
      if(game.any){
        // A controller in use has the screen to itself until the next touch.
        mark(surface,'gamepad',true)
        if(game.jump&&!was.jump&&active())u.jump=true
        if(game.start&&!was.start)tap('GamepadStart',surface)
      }
      phoneKeys.forEach((code,k)=>{if(extra>>k&1&&!(padWas>>k&1))tap(code,surface)})
      padWas=extra
    }
    let held=taps.length>0||game!==was||(prefs.tilt&&t-lean.at<700)||!!stick?.w
    if(stick&&!stick.w&&settle(stick,t))held=true
    for(const p of [balls.l,balls.r])if(p&&settle(p,t,p.rx,p.ry))held=true
    if(held)refresh(t)
  }
  mark(surface,'lefty',!!prefs.lefty)
  if(env.timer!==false){
    const timer=setInterval(poll,16)
    signal?.addEventListener('abort',()=>clearInterval(timer))
  }
  poll()
  refresh()
  return {input:u,clear,poll,buzz,recenterTilt,carveFeedback:r=>carvePulse(r,steerPad,prefs,carveState,now())}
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
