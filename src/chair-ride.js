// The player's own ride up on the chair, and getting off it at the top: the
// lift slows into the station, the skis touch the snow, the rider stands up
// and glides straight on while the chair turns away round the wheel.
import * as T from 'three'
import {Parts,group,disposeTree,vec} from './mesh.js'
import {mix,smooth,clamp} from './trails.js'
import {speed} from './chairlift.js'
import {radius} from './lift-plan.js'
import {makeDeck} from './rider.js'
const {sin,cos,PI,max}=Math
// The lift runs fast-forward up the hill and slows over the last `slowing` metres.
export const fast=2.7,crawl=.7,slowing=24
export const pace=left=>mix(crawl,fast,smooth(0,slowing,left))
// The skis touch `contact` metres short of the top wheel; the glide after it
// starts at the chair's own speed and dies away over `settle` seconds.
export const contact=1,settle=3.8
export function glide(t){
  const u=clamp(t/settle),v0=speed*crawl
  return {gone:v0*settle*(u-u**3+u**4/2),v:v0*(1-smooth(0,1,u)),up:smooth(.05,.42,u),done:t>=settle}
}
// A chair of the open mountain (open-lifts.js) runs at its own slow speed near its stations and much faster between
// them. It is left well before the wheel: the rider stands up and keeps going, clear of the chair as it turns.
const long=(gone,left)=>mix(1,4.8,smooth(0,45,Math.min(gone,left)))
export const step={contact:5.5,time:1.6,gone:(v,t)=>v*t+.25*t*t}
// The rider below the eye, seated (up 0) to standing (up 1): the knee, how
// far the thigh and the shin have turned, and how far down the skis are.
const hip=[-.62,-.05],thigh=.43,sole=.57
export function legs(up){
  const a=mix(-.05,-1.32,up),b=mix(0,-.3,smooth(0,.3,up))
  const y=hip[0]+thigh*sin(a),z=hip[1]-thigh*cos(a)
  // Tips are up in the chair; the ski is flat once the shin has come forward.
  return {thigh:a,shin:b,y,z,drop:-y+sole}
}
const eye=1.28
export function touchdown({sample,total,plan}){
  const s=total-PI*radius-(plan?.laid?step.contact:contact),{point,yaw}=sample(s)
  return {s,x:point.x,y:point.y-eye,z:point.z,yaw,deck:point.y-eye-legs(0).drop}
}
// The rider's own skis or board, running surface `off` below the origin (plantGear).
const grounded=(g,off=.015)=>{g.computeBoundingBox();return g.translate(0,-off-g.boundingBox.min.y,0)}
function buildLegs(parent,rider){
  const root=new T.Group(),top=new Parts(),low=new Parts(),boot=new Parts(),gear=new Parts()
  root.kit=group(root)
  for(const s of [-1,1]){
    top.bar(rider.colors.pants,.075,[s*.13,0,0],[s*.13,0,-thigh])
    low.bar(rider.colors.pants,.06,[s*.13,0,0],[s*.13,-.41,-.07])
    boot.block('#1c1f24',s*.13,-.46,-.12,.13,.16,.3)
    if(!rider.board)gear.add(grounded(makeDeck(.129,1.85,false,rider.colors.deck)),null,s*.13)
  }
  if(rider.board)gear.add(grounded(makeDeck(.308,1.63,true,rider.colors.deck),.0175).rotateY(PI/2),null)
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  root.thigh=top.mesh(root,mat);root.shin=low.mesh(root,mat);boot.mesh(root.kit,mat)
  root.gear=gear.mesh(root.kit,mat)
  root.gear.position.set(0,-.55,rider.board?-.14:-.37)
  root.contactPose={anch:vec(),normal:vec(),ref:vec(),adjust:vec(),start:new T.Quaternion(),flat:new T.Quaternion(),undo:new T.Quaternion()}
  root.traverse(o=>{o.castShadow=false})
  parent.add(root)
  return root
}
// The skis used to be baked into the lower-leg mesh. Their tips could fall
// through the snow while the shin rotated upright. Keep the shin animation;
// roll the separate feet and kit onto the actual snow near touchdown.
function plantGear(L,k,p,weight,board){
  const {anch,normal,ref,adjust,start,flat,undo}=L.contactPose,kit=L.kit
  kit.position.copy(L.shin.position)
  kit.rotation.set(p.shin,0,0)
  L.gear.rotation.x=board?0:.3*(1-weight)
  if(!weight)return
  const off=board?.0175:.015
  anch.set(0,L.gear.position.y-off,L.gear.position.z)
  ref.copy(anch).applyQuaternion(kit.quaternion).add(kit.position).applyQuaternion(L.quaternion).add(L.position)
  const surface=k.deck+.006
  // On approach keep the feet above the snow; in contact the sole is flat
  // to the level below them, including when the first-person yaw changes.
  ref.y=weight===1?surface:mix(ref.y,Math.max(surface,ref.y),weight)
  undo.copy(L.quaternion).invert()
  normal.set(0,1,0).applyQuaternion(undo)
  start.copy(kit.quaternion)
  flat.setFromUnitVectors(adjust.set(0,1,0),normal)
  kit.quaternion.slerpQuaternions(start,flat,weight)
  kit.position.copy(ref.sub(L.position).applyQuaternion(undo)).sub(anch.applyQuaternion(kit.quaternion))
}
export function chairRide(w,dt){
  const chairs=w.lift.chairs,{sample,total,plan:{laid}}=chairs.track,{speed}=chairs,rest=laid?step.time:settle,cam=w.camera,time=w.time,n=chairs.seats.length
  // Boarded where it stands: which chair, and when, the boarding hands on (boardview.js).
  if(laid&&w.liftSeat==null)w.lift.stage.hand({x:0,n:0})
  if(w.liftSeat==null){
    w.liftOff=null
    w.liftClock=time
    const phase=i=>(w.liftClock*speed+i*total/n)%total
    w.liftSeat=[...Array(n).keys()].reduce((a,i)=>{const g=(phase(i)-total/2+total)%total,ga=(phase(a)-total/2+total)%total;return g<ga?i:a},0)
    w.liftStart=total/2+((phase(w.liftSeat)-total/2+total)%total)
    w.liftClock0=w.liftClock
    w.liftTop=touchdown(chairs.track)
    w.liftTop.deck=w.c.heightAt(w.liftTop.x,-w.liftTop.z)
  }
  const k=w.liftTop,along=()=>w.liftStart+(w.liftClock-w.liftClock0)*speed
  // In short steps, so a slow frame does not run past the slowing.
  for(let left=dt;left>1e-6;left-=1/60){
    const s=along(),to=max(0,k.s-s)
    w.liftClock+=Math.min(left,1/60)*(laid?long(s-w.liftStart,to):pace(to))
  }
  w.wind=(w.wind||0)+dt
  const s=along()
  let x,y,z,yaw,up=0,nod=0
  if(s<k.s){
    // The rope bends sharply at a tower. The view takes the bend over the
    // length of the sheaves, and is back on the rope to touch down.
    const reach=Math.min(1.7,.9+k.s-s),near=[-3,-2,-1,0,1,2,3].map(i=>sample(s+reach*i/3).point),a=near[0],e=near[6]
    const mean=near.reduce((m,p)=>m.addScaledVector(p,1/7),vec(0,0,0))
    ;({x,z}=mean);y=mean.y-eye;yaw=Math.atan2(e.x-a.x,e.z-a.z)
  }else{
    // Off: how long ago the skis touched, to the fraction of a frame.
    const v0=speed*(laid?1:crawl),off=w.liftOff??={t:(s-k.s)/v0-dt}
    off.t+=dt
    const g=laid?{gone:step.gone(v0,off.t),up:smooth(.05,.6,off.t/rest),done:off.t>=rest}:glide(off.t)
    // A look down at the skis while gliding, then up again at the hill.
    nod=.27*smooth(0,.4,off.t/rest)*(1-smooth(.62,1,off.t/rest))
    up=g.up;yaw=k.yaw*(1-smooth(0,.6,off.t/rest))
    x=k.x+sin(k.yaw)*Math.min(g.gone,1.5);z=k.z+g.gone
    y=k.deck+legs(up).drop+(k.y-k.deck-legs(0).drop)*(1-up)
    w.liftDone=g.done
  }
  const d=-z,r={...w.idle,d,x,y:y-.12,speed:0}
  w.field.update(d-150)
  w.scenery.update(d-150,false,w.wind,w.quality)
  w.sky.update(time,r,false)
  w.lift.update(w.liftClock,d,w.wind)
  chairs.seats[w.liftSeat].visible=false
  w.rider.root.visible=false
  const calm=1-up
  cam.position.set(x+.06*sin(yaw)*calm,y,z+.06*cos(yaw)*calm)
  cam.rotation.set(-.16-nod+.012*sin(time*1.3)*calm,yaw+PI,.018*sin(time*.9)*calm,'YXZ')
  cam.fov=68
  // Your own legs and skis (or board); rebuilt when the rider's gear changes.
  if(w.liftLegsFor!==w.rider){
    if(w.liftLegs)disposeTree(w.liftLegs)
    w.liftLegs=buildLegs(w.scene,w.rider)
    w.liftLegsFor=w.rider
  }
  const p=legs(up),L=w.liftLegs
  L.visible=true
  L.position.copy(cam.position)
  L.rotation.set(0,cam.rotation.y,0)
  L.thigh.position.set(0,hip[0],hip[1]);L.thigh.rotation.x=p.thigh
  L.shin.position.set(0,p.y,p.z);L.shin.rotation.x=p.shin
  plantGear(L,k,p,w.liftOff?1:1-smooth(.01,1.9,k.s-s),w.rider.board)
  w.present(dt,false,r,false)
}
