// The player's own ride up on the chair, and getting off it at the top: the
// lift slows into the station, the skis touch the unloading deck, the rider
// stands up and glides straight on while the chair turns away round the
// wheel. The deck is built for the ride and taken away with the view, as the
// boarding station is (boardview.js), so the mountain itself never changes.
import * as T from 'three'
import {Parts,group,disposeTree,vec} from './mesh.js'
import {mix,smooth,clamp} from './trails.js'
import {speed} from './chairlift.js'
import {radius} from './lift-plan.js'
import {makeDeck} from './rider.js'
import {Crafted,homeMaterial,WOOD,SNOW} from './homestead.js'
const {sin,cos,PI,max}=Math
// The lift runs fast-forward up the hill and slows over the last `slowing` metres.
export const fast=2.7,crawl=.7,slowing=24
export const pace=left=>mix(crawl,fast,smooth(0,slowing,left))
// The skis touch `contact` metres short of the top wheel; the glide after it
// starts at the chair's own speed and dies away over `settle` seconds.
export const contact=1,settle=3.8,fall=.045
export function glide(t){
  const u=clamp(t/settle),v0=speed*crawl
  return {gone:v0*settle*(u-u**3+u**4/2),v:v0*(1-smooth(0,1,u)),up:smooth(.05,.42,u),done:t>=settle}
}
// A chair of the open mountain (open-lifts.js) runs at its own slow speed near its stations and much faster between
// them. It is left on the snow, no deck, well before the wheel: the rider stands up and keeps going, clear of the chair as it turns.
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
// Straight on up the hill from the touchdown: snow on planks, on trestles.
export const deckLength=9.5,deckWidth=2.1
// The snow on it, close up: two lanes worn by everybody's skis, a ragged bank kicked up along each side.
function bed(k){
  const across=[-1.04,-.96,-.8,-.62,-.32,-.2,-.06,.06,.2,.32,.62,.8,.96,1.04],W=across.length,N=44,pos=[],col=[],idx=[]
  const ragged=(a,b)=>.5+.5*sin(a*2.3+b*5.1+1.7*sin(a*.9+b))
  for(let i=0;i<=N;i++)for(let j=0;j<W;j++){
    const u=-.5+deckLength*i/N,v=across[j],e=Math.abs(v),lane=e>.05&&e<.25?1:0,bank=smooth(.6,.85,e)*(1-smooth(.94,1.04,e)),r=ragged(i,v>0?3:0)
    pos.push(k.x+v+(e>.9?.05*(r-.5):0),k.deck-fall*u+(e>1?-.13:bank*(.03+.08*r)-.012*lane-.004*ragged(i*1.7,j)),k.z+u)
    const shade=1-.07*lane*(.6+.4*r)-.05*(e>1?1:0);col.push(.86*shade,.92*shade,shade)
    if(i<N&&j<W-1){const a=i*W+j;idx.push(a,a+W,a+1,a+1,a+W,a+W+1)}
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}
function buildDeck(parent,c,k){
  const near=c.decor>0,b=near?new Crafted():new Parts(),wood='#6c4232',x=k.x,half=deckWidth/2
  const tilt=Math.atan(fall),mid=deckLength/2-.5,y=k.deck-fall*mid
  if(near){
    b.made=SNOW;b.add(bed(k),null);b.made=WOOD
    for(let i=0;i<49;i++){const u=-.52+i*.197;b.block(i%3?wood:'#7d5238',x+.03*sin(i*7),k.deck-fall*u-.15,k.z+u,deckWidth+.3+.05*sin(i*4.7),.07,.18,0,tilt)}
  }else b.block('#eef6ff',x,y-.09,k.z+mid,deckWidth,.18,deckLength,.05,tilt)
   .block(wood,x,y-.25,k.z+mid,deckWidth+.16,.14,deckLength+.1,0,tilt)
  for(let u=.2;u<deckLength-.5;u+=2.9){
    const z=k.z+u,top=k.deck-fall*u-.3
    for(const s of [-1,1])b.bar(wood,.11,[x+s*half,c.heightAt(x+s*half,-z)-.4,z],[x+s*half*.9,top,z],.1,6)
    b.block(wood,x,top-.1,z,deckWidth,.18,.2)
  }
  // A rail along the open side and across the end.
  const out=x-k.side*(half+.06),end=k.z+deckLength-.55
  for(let u=1.6;u<=deckLength-.5;u+=1.5)b.bar(wood,.04,[out,k.deck-fall*u-.1,k.z+u],[out,k.deck-fall*u+.95,k.z+u],.04,5)
  for(const h of [.5,.95])b.bar(wood,.035,[out,k.deck-fall*1.6+h,k.z+1.6],[out,k.deck-fall*(deckLength-.55)+h,end],.035,5)
  const m=b.mesh(parent,near?homeMaterial(c):new T.MeshLambertMaterial({vertexColors:true}))
  m.receiveShadow=true
  return m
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
// through the deck while the shin rotated upright. Keep the shin animation;
// roll the separate feet and kit onto the actual deck plane near touchdown.
function plantGear(L,k,p,weight,board){
  const {anch,normal,ref,adjust,start,flat,undo}=L.contactPose,kit=L.kit
  kit.position.copy(L.shin.position)
  kit.rotation.set(p.shin,0,0)
  L.gear.rotation.x=board?0:.3*(1-weight)
  if(!weight)return
  const off=board?.0175:.015
  anch.set(0,L.gear.position.y-off,L.gear.position.z)
  ref.copy(anch).applyQuaternion(kit.quaternion).add(kit.position).applyQuaternion(L.quaternion).add(L.position)
  const drop=k.fall??fall,surface=k.deck-drop*(ref.z-k.z)+.006
  // On approach keep the feet above the snow; in contact the sole is flat
  // to the slope below them, including when the first-person yaw changes.
  ref.y=weight===1?surface:mix(ref.y,Math.max(surface,ref.y),weight)
  undo.copy(L.quaternion).invert()
  normal.set(0,1,drop).normalize().applyQuaternion(undo)
  start.copy(kit.quaternion)
  flat.setFromUnitVectors(adjust.set(0,1,0),normal)
  kit.quaternion.slerpQuaternions(start,flat,weight)
  kit.position.copy(ref.sub(L.position).applyQuaternion(undo)).sub(anch.applyQuaternion(kit.quaternion))
}
export function leaveChair(w){
  if(w.liftDeck)disposeTree(w.liftDeck)
  w.liftDeck=w.liftOff=null
}
export function chairRide(w,dt){
  const chairs=w.lift.chairs,{sample,total,side,plan:{laid}}=chairs.track,{speed}=chairs,rest=laid?step.time:settle,cam=w.camera,time=w.time,n=chairs.seats.length
  // Boarded where it stands: which chair, and when, the boarding hands on (boardview.js).
  if(laid&&w.liftSeat==null)w.lift.stage.hand({x:0,n:0})
  if(w.liftSeat==null){
    leaveChair(w)
    w.liftClock=time
    const phase=i=>(w.liftClock*speed+i*total/n)%total
    w.liftSeat=[...Array(n).keys()].reduce((a,i)=>{const g=(phase(i)-total/2+total)%total,ga=(phase(a)-total/2+total)%total;return g<ga?i:a},0)
    w.liftStart=total/2+((phase(w.liftSeat)-total/2+total)%total)
    w.liftClock0=w.liftClock
    w.liftTop={...touchdown(chairs.track),side}
    w.liftDeck=buildDeck(w.scene,w.c,w.liftTop)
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
    y=k.deck-(k.fall??fall)*g.gone+legs(up).drop+(k.y-k.deck-legs(0).drop)*(1-up)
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
