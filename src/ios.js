// iPhone and iPad (Safari's engine, which every iOS browser uses). What the
// game needs that a desktop browser does by itself: a lost graphics context
// given back, no pinch zoom over the game, motion access asked for in a tap,
// and saves kept past Safari's week. Small hooks in main.js call these.
export const HERE='Tilt is not available here',ALLOW='Allow Motion & Orientation access to steer by tilting'
// An iPad with a keyboard or trackpad says its pointer is fine; it still has a touch screen.
export const touchy=(env=globalThis)=>!!(env.matchMedia?.('(pointer:coarse)').matches||env.navigator?.maxTouchPoints>1)
// Inside another page's frame (a shared preview, a private page): motion is refused there.
export function framed(env=globalThis){try{return env.top!==env.self}catch{return true}}

// Graphics. iOS drops the WebGL context when the app goes to the background
// or memory runs short, and gives it back once the loss is preventDefault()ed.
// three.js uploads everything again by itself; the game only stops drawing
// meanwhile. With no context back `wait` ms after the page is visible, it fails as before.
export const graphics={lost:false}
export function keepGraphics(canvas,{lost,back,fail,wait=8000,doc=globalThis.document}){
  let timer=0
  const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!graphics.lost)return;if(doc?.hidden)return arm();fail()},wait)}
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();graphics.lost=true;lost();arm()})
  canvas.addEventListener('webglcontextrestored',()=>{graphics.lost=false;clearTimeout(timer);back()})
  doc?.addEventListener?.('visibilitychange',()=>{if(graphics.lost&&!doc.hidden)arm()})
  return graphics
}

// Tilt to steer. iOS sends no motion until requestPermission() says granted,
// and only shows its question inside a click or a finished touch (pointerdown
// does not count), so the request is the first thing done there. Resolves
// true once a reading arrives, or the words to show when none can.
let granted=false,asking=null,report=null
export const tiltNeedsAsk=(env=globalThis)=>!granted&&typeof env.DeviceOrientationEvent?.requestPermission==='function'
export function askTilt(env=globalThis,wait=2000){
  if(asking)return asking
  const D=env.DeviceOrientationEvent
  if(!D||!env.addEventListener)return Promise.resolve(HERE)
  let ask=null
  if(tiltNeedsAsk(env)){try{ask=Promise.resolve(D.requestPermission())}catch(e){ask=Promise.reject(e)}}
  asking=(ask||Promise.resolve('granted')).then(r=>{
    if(r!=='granted')return framed(env)?HERE:ALLOW
    if(ask)granted=true
    return heard(env,wait)
  },()=>HERE)
  asking.then(()=>{asking=null})
  return asking
}
// A switch that is on and silent is worse than one that is off: no reading in `wait` ms, and it says so.
function heard(env,wait){
  return new Promise(done=>{
    let timer=0
    const on=e=>{if(Number.isFinite(e?.beta)&&Number.isFinite(e?.gamma))end(true)}
    const end=v=>{env.removeEventListener?.('deviceorientation',on);clearTimeout(timer);done(v)}
    env.addEventListener('deviceorientation',on)
    timer=setTimeout(()=>end(HERE),wait)
  })
}
// From the ride (input.js): where nothing needs asking, check readings come.
export function checkTilt(env=globalThis){
  if(tiltNeedsAsk(env))return false
  askTilt(env).then(r=>{if(r!==true)report?.(r)})
  return true
}

// Once at boot. `tilt` says whether the switch is on; `off` turns it off with a message.
export function guardPage(doc=globalThis.document,{tilt=()=>false,off=null}={},env=globalThis){
  report=off
  if(!doc?.addEventListener)return
  const active={passive:false}
  // Safari ignores user-scalable=no: a pinch on the game would zoom the whole
  // page and leave the controls off screen. Scrolling lists still scroll.
  for(const g of ['gesturestart','gesturechange','gestureend'])doc.addEventListener(g,e=>e.preventDefault(),active)
  let kept=false
  const tap=e=>{
    // Safari may clear a site's storage after a week unused; ask to keep it, once, in a gesture.
    if(!kept){kept=true;try{env.navigator?.storage?.persist?.()?.catch?.(()=>{})}catch{}}
    // Tilt saved on from an earlier visit: this tap is the first chance to ask.
    // The switch itself asks in its own click (main.js), so it is left to do so.
    if(tilt()&&tiltNeedsAsk(env)&&!asking&&!e?.target?.closest?.('[data-do="set:tilt"]'))askTilt(env).then(r=>{if(r!==true)report?.(r)})
  }
  for(const g of ['touchend','click'])doc.addEventListener(g,tap,{capture:true,passive:true})
}
