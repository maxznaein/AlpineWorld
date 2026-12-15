import {clamp} from './trails.js'
import {still} from './physics.js'
export function controls(surface,active,tap,signal) {
  const pointers=new Map(),keys=new Set(),u=still()
  const pad=surface.querySelector('.steer-pad')
  const press=[...surface.querySelectorAll('[data-hold]')]
  function clear(){
    pointers.clear();keys.clear()
    Object.assign(u,still())
    refresh()
  }
  function refresh(){
    const dir=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
    u.brake=keys.has('ArrowDown')||keys.has('KeyS')
    u.tuck=keys.has('ArrowUp')||keys.has('KeyW')
    let angle=dir,count=0,jump=keys.has('Space')
    for(const p of pointers.values()){
      if(p.control==='brake')u.brake=true
      if(p.control==='tuck')u.tuck=true
      if(p.control==='jump')jump=true
      if(p.control==='steer'){angle+=p.amount;count++}
    }
    u.steer=clamp(angle,-1,1)
    if(u.brake)u.tuck=false
    const down={left:u.steer<-.03,right:u.steer>.03,brake:u.brake,tuck:u.tuck,jump}
    for(const button of press){
      button.classList.toggle('held',down[button.dataset.hold])
    }
    pad.style.setProperty('--steer',u.steer.toFixed(3))
  }
  function drag(e) {
    const p=pointers.get(e.pointerId)
    if(!p||p.control!=='steer')return
    p.amount=clamp((e.clientX-p.anchor)/p.travel,-1,1)
    refresh()
  }
  function up(e){
    if(pointers.delete(e.pointerId))refresh()
  }
  surface.addEventListener('pointerdown',e=>{
    if(!active()||e.button>0||e.target.closest('[data-do]'))return
    const button=e.target.closest('[data-hold]')
    const action=button?.dataset.hold
    const isPad=!!e.target.closest('.steer-pad')
    const control=isPad||!action?'steer':action
    e.preventDefault()
    const rect=pad.getBoundingClientRect()
    const travel=isPad?rect.width*.22:clamp(innerWidth*.13,55,116)
    const anchor=isPad?rect.left+rect.width*.5:e.clientX
    pointers.set(e.pointerId,{anchor,travel,control,amount:0})
    if(control==='jump')u.jump=true
    surface.setPointerCapture(e.pointerId)
    if(control==='steer')drag(e)
    refresh()
  })
  surface.addEventListener('pointermove',drag)
  for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,up)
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
  return {input:u,clear}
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
