// Private-room ride only. Attach the two actual players to carrier zero on the
// resident lift, using its own transform (including the grip's wind/sway).
// No second rope, cabin, chair, ski simulation or transport clock.
import * as T from 'three'
import {Parts,disposeTree} from './mesh.js'
import {Rider,makeDeck} from './rider.js'
import {speed as chairSpeed} from './chairlift.js'
import {cabinAt} from './gondola.js'
import {createFriendTowView} from './friend-lift-tow.js'
import {interior} from './gondola-view.js'

const clamp=n=>Math.max(0,Math.min(1,n))
// The two who ski are the two who sit: the player's own figure and the friend's,
// in the pose boarding uses. Indoors their skis are in the rack and the poles away.
function seatPair(pair,w,room,lift,cabin){
  const rack=new Parts()
  const people=lift.seats.map((slot,i)=>{
    const {look,board}=room.players.find(p=>p.slot===slot).gear,side=i?1:-1
    const own=slot===room.self,model=own?w.rider:new Rider(w.scene,board,look,w.assets?.range)
    const root=model.root,home=root.parent,kit=(board?[model.boardBase.children.find(o=>o.isMesh)]:model.parts.map(p=>p.base.userData.ski)).filter(Boolean)
    model.firstPerson(false)
    root.position.set(side*(cabin?.33:.39),cabin?-3.06:-2.6,cabin?-.55:.12)
    root.rotation.set(cabin?0:.16,Math.PI+side*.07,0,'YXZ')
    pair.add(root);root.visible=true
    if(cabin)for(const j of board?[0]:[-1,1])rack.add(makeDeck(board?.27:.10,board?1.45:1.66,board,model.colors.deck),null,-1.05,-2.26,side*.32+j*.055,Math.PI/2,0,Math.PI/2)
    return {pose(time,idle){
      model.pose(time,{...idle,speed:0,time,tuck:.25,land:1,bump:1,terrainLoad:1,contact:true,sit:1},'ride')
      model.head.rotation.y-=side*.6*Math.max(0,Math.sin(time*.55+i*1.4)) // now and then a word with the other
      if(!cabin)return
      for(const m of kit)m.visible=false
      for(const p of model.parts)p.pole?.scale.setScalar(1e-4)
    },leave(){
      if(!own){model.dispose();return}
      for(const m of kit)m.visible=true
      for(const p of model.parts)p.pole?.scale.setScalar(1)
      home.add(root)
    }}
  })
  if(cabin)pair.add(new T.Mesh(rack.geo(),new T.MeshLambertMaterial({vertexColors:true})))
  return people
}

export function createFriendLiftView(w,room,lift){
  const id=room.course?.open,line=id&&w.lift.all?.find(q=>q.id===lift.kind)
  if(id&&(w.c.map?.id!==id||!line))throw Error('This lift is not on the selected open mountain.')
  if(line?.kind==='button')return createFriendTowView(w,room,lift,line)
  const cabin=(line?.kind||lift.kind)==='gondola'
  const chairs=line&&!cabin?line.view:w.lift.chairs,gd=line&&cabin?line.view:chairs.gondola,track=chairs.track
  const pair=new T.Group()
  pair.name='Shared '+(cabin?'gondola':'chair')+' seats'
  pair.matrixAutoUpdate=false
  w.scene.add(pair)
  const people=seatPair(pair,w,room,lift,cabin)
  // The room a solo rider sits in, without that rider.
  const inside=cabin?interior(w.rider,{count:0},line?.course||w.c,false):null
  if(inside){inside.root.matrixAutoUpdate=false;w.scene.add(inside.root)}
  const r={...w.idle,speed:0,jump:0},eye=new T.Vector3(),focus=new T.Vector3(),c=w.c,cam=w.camera
  const startCam={position:cam.position.clone(),rotation:cam.quaternion.clone(),fov:cam.fov,up:cam.up.clone()}
  const hidden=new Map(),hide=o=>{if(o){if(!hidden.has(o))hidden.set(o,o.visible);o.visible=false}}
  const shown=!cabin&&chairs.seats[0].shown
  let done=false
  function frame(dt,nowMs){
    if(done)return
    dt=Math.max(0,Math.min(.25,dt))
    w.time+=dt;w.wind=(w.wind||0)+dt
    const p=clamp((nowMs-lift.started)/Math.max(1,lift.until-lift.started))
    let clock,d,x,doors
    if(cabin){
      const line=gd.line
      clock=line.ride.from+(line.ride.to-line.ride.from)*p
      const st=cabinAt(line,clock),at=line.at(st.s,st.l)
      d=at.d;x=at.x;doors=st.doors
    }else{
      // Start after the lower bullwheel; leave just before the upper one.
      const ease=p*p*(3-2*p),arc=(track.total-track.length-track.back)*.5
      const s=track.length+arc+ease*(track.back-1),{point}=track.sample(s)
      d=-point.z;x=point.x;clock=s/(chairs.speed||chairSpeed)
    }
    // Stream terrain and nearby chairs at the actual player-selected line.
    // Only that fleet follows the shared ride clock; other lifts keep running.
    if(line){c.at.x=x;c.at.d=d;line.ahead=clock-w.time}
    r.d=d;r.x=x;r.ground=r.y=c.heightAt(x,d)
    w.field.update(d-70)
    w.scenery.update(d-70,false,w.wind,w.quality)
    w.sky.update(w.time,r,false)
    w.lift.update(clock,d,w.wind)
    if(cabin){
      // Fleet.update has already placed carrier zero. Take its place, then
      // leave its outside shell out: this pair is seen from inside.
      const i=gd.which.subarray(0,gd.n).indexOf(0)
      if(i<0){pair.visible=inside.root.visible=false;return}
      pair.matrix.fromArray(gd.placed,16*i)
      gd.update(clock,d,w.wind,0)
      inside.root.matrix.copy(pair.matrix);inside.root.visible=inside.root.matrixWorldNeedsUpdate=true
      for(const [k,l] of inside.leaves.entries())l.position.z=(k?1:-1)*(.225+.42*doors)
    }else{
      chairs.seats[0].visible=false // built-in chairRide: hides only the NPCs
      pair.matrix.copy(chairs.chairs[0].frame)
    }
    pair.visible=true;pair.matrixWorldNeedsUpdate=true
    for(const p of people)p.pose(w.time,w.idle)
    hide(w.liftLegs);hide(w.cabin);hide(w.shade?.root)
    for(const slot of lift.seats)hide(w.others?.get(slot)?.root)
    // A clear view of both riders on every aspect ratio, from the opposite
    // bench inside the cabin, or a tracking camera facing the moving chair.
    if(cabin){
      eye.set(.03,-1.845,.80);focus.set(0,-2.12,-.48)
      cam.fov=Math.max(65,2*Math.atan(.53/Math.max(.24,cam.aspect))*180/Math.PI)
    }else{
      const pull=Math.min(2,Math.max(0,1/Math.max(.24,cam.aspect)-1))
      eye.set(.76,-1.19,2.97+pull);focus.set(0,-1.94,.0);cam.fov=56
    }
    eye.applyMatrix4(pair.matrix);focus.applyMatrix4(pair.matrix)
    cam.position.copy(eye);cam.up.set(0,1,0);cam.lookAt(focus)
    w.present(dt,false,r,false)
  }
  function dispose(){
    if(done)return;done=true
    if(!cabin)chairs.seats[0].visible=shown
    for(const [o,visible] of hidden)o.visible=visible
    cam.position.copy(startCam.position);cam.quaternion.copy(startCam.rotation);cam.up.copy(startCam.up)
    cam.fov=startCam.fov;cam.updateProjectionMatrix()
    for(const p of people)p.leave()
    disposeTree(pair)
    if(inside)disposeTree(inside.root)
  }
  return {frame,dispose}
}
