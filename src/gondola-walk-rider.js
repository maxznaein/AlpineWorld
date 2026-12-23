// Board and unload with the player's actual suit, boots and removable kit.
// Owns only this short render pose; normal Rider.pose, physics and collision
// are completely unchanged outside the gondola transfer.
import * as T from 'three'
import {solveJoint} from './rider.js'
import {clamp,mix,smooth} from './trails.js'

const right=new T.Vector3(1,0,0)
export function stationWalker(hero){
  const root=hero.spinGroup,feet=hero.parts
  const gear=(hero.board?[hero.boardBase.children.find(o=>o.isMesh)]:feet.map(p=>p.base.userData.ski)).filter(Boolean)
  const attached=gear.map(m=>({m,parent:m.parent,p:m.position.clone(),q:m.quaternion.clone(),s:m.scale.clone(),rest:new T.Vector3(),restQ:new T.Quaternion()}))
  const inv=new T.Matrix4(),basis=new T.Matrix4(),rot=new T.Quaternion(),euler=new T.Euler()
  const u=new T.Vector3(),v=new T.Vector3(),w=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  const from=new T.Vector3(),to=new T.Vector3(),hip=new T.Vector3(),pull=new T.Vector3(),target=new T.Vector3(),support=new T.Vector3()
  let off=false
  function turn(bone,at,along){
    w.crossVectors(right,along).normalize();v.crossVectors(along,w)
    bone.position.copy(at);bone.quaternion.setFromRotationMatrix(basis.makeBasis(v,along,w));bone.scale.set(1,1,1)
  }
  function bend(parts,end,k,start){
    const v1=from.copy(k).sub(end).normalize(),v2=to.copy(start).sub(k).normalize()
    turn(parts[0],k,v1);turn(parts[2],k,v2);turn(parts[1],k,v1.add(v2).normalize())
  }
  function rest(){
    if(!off)return
    for(const {m,parent,p,q,s} of attached){
      parent.add(m);m.position.copy(p);m.quaternion.copy(q);m.scale.copy(s)
    }
    off=false
  }
  function liftKit(){
    if(off)return
    root.updateWorldMatrix(true,true)
    for(const link of attached){
      root.attach(link.m)
      link.rest.copy(link.m.position);link.restQ.copy(link.m.quaternion)
    }
    off=true
  }
  function pose(p,type){
    if(!p?.feet){rest();return}
    const grounded=type==='unclip'||type==='click'
    const mount=p.mount??1,carry=p.carry??1,bow=(p.bend||0)*mount,duck=p.duck||0
    if(grounded&&mount<=0){rest();return}
    if(mount>0)liftKit()
    hero.firstPerson(false)
    const r=hero.root
    r.position.set(p.x,p.y,-p.d);r.rotation.set(0,-p.yaw,0)
    root.position.set(0,0,0);root.quaternion.identity()
    root.updateWorldMatrix(true,false)
    inv.copy(root.matrixWorld).invert()
    const h=hero.hips
    support.set(0,0,0)
    if(!grounded)for(const [i,k] of feet.entries()){
      const f=p.feet[i]
      k.base.position.set(f.x,f.y,-f.d).applyMatrix4(inv)
      // The boots move independently even for the board, whose two foot
      // pivots normally live under the deck's single fixed stance.
      if(hero.board)hero.boardBase.updateMatrix()
      k.ankle.copy(k.base.position).add(a.set(0,.143,-.008))
      support.y+=k.ankle.y*.5
    }
    // When unclipping, boots start in the riding stance; on snow at the
    // top they ease back into it. Keep equipment and body over the same feet.
    if(grounded){
      for(const [i,k] of feet.entries()){
        const f=p.feet[i],base=k.base
        target.set(f.x,f.y,-f.d).applyMatrix4(inv)
        if(hero.board){
          k.ankle.copy(base.position).applyMatrix4(hero.boardBase.matrix).lerp(target,mount).add(a.set(0,.171,-.008))
        }else k.ankle.copy(base.position).lerp(target,mount).add(a.set(0,.171,-.008))
        support.y+=k.ankle.y*.5
      }
    }else if(hero.board){
      hero.boardBase.position.set(0,0,0);hero.boardBase.rotation.set(0,0,0)
    }
    h.set(0,Math.min(support.y+.74,Math.min(feet[0].ankle.y,feet[1].ankle.y)+.82)-.20*duck-.25*bow+(p.bob||0),.035+.11*bow)
    hero.body.position.copy(h);hero.body.rotation.set(-(.055+.55*duck+.94*bow),0,.024*((p.feet[0].y-p.feet[1].y)*3),'YXZ')
    hero.head.rotation.set(.48*duck+.34*bow,.087*(1-bow),.015,'YXZ')
    const handSide=hero.board?-1:1
    for(const k of feet){
      const {s,leg,arm,ankle,base,glove,elbow,knee}=k
      if(!grounded||hero.board){
        if(grounded&&hero.board){hero.boardBase.position.set(0,0,0);hero.boardBase.rotation.set(0,0,0)}
        base.position.copy(ankle).sub(a.set(0,.171,-.008))
        base.rotation.set(0,0,0)
      }
      hip.copy(h).add(a.set(s*.098,0,.025))
      solveJoint(ankle,hip,u.set(.065*s,0,-1),.428,.444,knee);bend(leg,ankle,knee,hip)
      const shape=hero.shape
      k.shoulder.set(s*shape.x,shape.y,shape.z).applyQuaternion(hero.body.quaternion).add(h)
      const sw=(p.feet[s<0?0:1].d-p.feet[s<0?1:0].d)*(p.walk||0)
      pull.set(s*(s===handSide?.245:.225),h.y+(s===handSide?.25:.05)-.46*bow,s===handSide?-.19:.075-.18*sw)
      if(s!==handSide)pull.z+=.10*bow
      const length=pull.distanceTo(k.shoulder)
      if(length>shape.reach)pull.sub(k.shoulder).setLength(shape.reach).add(k.shoulder)
      glove.position.lerp(pull,Math.max(mount,bow))
      solveJoint(glove.position,k.shoulder,u.set(s*.41,-.43,.64),shape.fore,shape.upper,elbow)
      bend(arm,glove.position,elbow,k.shoulder)
      a.copy(elbow).sub(glove.position).normalize()
      b.crossVectors(a,c.set(.2,.83,-.52)).normalize()
      glove.quaternion.setFromRotationMatrix(basis.makeBasis(b,a,c.crossVectors(b,a)))
    }
    if(!hero.board){
      // The right mitten carries the skis and both poles.
      for(const {s,pole} of feet)if(pole){
        pole.position.lerp(feet[1].glove.position,mount)
        pole.position.x+=mount*.038*s
        pole.rotation.x=mix(pole.rotation.x,-1.02,mount)
        pole.rotation.y=mix(pole.rotation.y,0,mount)
        pole.rotation.z=mix(pole.rotation.z,.04*s,mount)
      }
    }
    // Full mount ends when the skier has clicked back in. Do not touch
    // individual meshes in any subsequent race, free ski or story scene.
    if(mount<=0){rest();return}
    const palm=feet[handSide<0?0:1].glove.position
    for(const [i,{m,rest:home,restQ}] of attached.entries()){
      const s=i?1:-1,tilt=hero.board?.68:.76
      target.set(palm.x+(hero.board?-.06:.018*s),palm.y+.008,palm.z+.11)
      const parked=type==='click'?support.set(hero.board?0:s*.113,.006,.038):home
      m.position.lerpVectors(parked,target,carry)
      rot.setFromEuler(euler.set(-tilt,hero.board?.03:.046*s,hero.board?.18:.06,'YXZ'))
      if(type==='click'){
        const floorQ=hero.board?euler.set(0,Math.PI/2,0):euler.set(0,0,0)
        m.quaternion.setFromEuler(floorQ).slerp(rot,carry)
      }else m.quaternion.slerpQuaternions(restQ,rot,carry)
    }
  }
  return {pose,rest}
}
