import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {body} from '../src/crowd-body.js'
import {batch,person,flush} from '../src/crowd-rig.js'
import {pose,skinned,at,WIDTH,THIGH,SHIN,UPPER,FORE,HAND,FOOT,POLE,SKI,usual,thigh,shin,upper,fore,ankle,SIZES} from '../src/crowd-pose.js'

// Every way the game shows a person: [kind, phase, speed, edge, style, fall, lie].
const poses=[]
for(const kind of [0,1,2,3])for(let t=0;t<6.3;t+=.7){
  poses.push([kind,t,0,0,0,0,0])
  if(kind<3)for(const lie of [-1.57,1.57])poses.push([kind,t,0,0,0,.5,lie],[kind,t,0,0,0,.999,lie])
  if(kind<2)for(const e of [-.55,-.2,.2,.55])poses.push([kind,t,1,e,0,0,0],[kind,t,.4,e,1,0,0],[kind,t,1,e,2,0,0])
  if(kind===2)poses.push([kind,t,1,0,0,0,0])
}
const row=new Float32Array(4*WIDTH),p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3(),turn=new T.Quaternion()
const spot=(bone,side,x,y,z,out)=>{const k=8*at(bone,side);return out.set(x,y,z).applyQuaternion(turn.fromArray(row,k)).add(q.fromArray(row,k+4))}

test('limbs keep their length and stay joined in every pose',()=>{
  const a=new T.Vector3(),b=new T.Vector3()
  for(const s of poses){
    pose(row,0,...s)
    assert.ok(row.every(Number.isFinite),String(s))
    for(const side of [-1,1]){
      const joined=(A,B)=>assert.ok(a.distanceTo(b)<1e-4,`${A} ${B} ${s}`)
      spot(THIGH,side,0,0,0,a);spot(SHIN,side,0,0,0,b);joined('thigh','shin')
      spot(SHIN,side,0,-shin,0,a);spot(FOOT,side,0,0,0,b);joined('shin','foot')
      spot(UPPER,side,0,0,0,a);spot(FORE,side,0,0,0,b);joined('upper','fore')
      spot(FORE,side,0,-fore,0,a);spot(HAND,side,0,0,0,b);joined('fore','hand')
      assert.ok(thigh>.4&&upper>.25)
    }
  }
})
test('no triangle is torn open at a joint, and none collapses the body, in any pose at any level',()=>{
  for(const kind of [0,1,2,3])for(const level of [0,1,2]){
    const g=body(kind,level),pos=g.attributes.position,j=g.attributes.joint,k=g.attributes.skin,lid=[0,16,28][level],ix=g.index.array,out=new Float32Array(pos.count*3)
    for(const s of poses.filter(s=>s[0]===kind).filter((_,i)=>level<2||i%4===0)){
      pose(row,0,...s)
      for(let i=0;i<pos.count;i++){skinned(row,0,j.getX(i),k.getX(i),k.getY(i),k.getZ(i),p.fromBufferAttribute(pos,i),n.set(0,1,0));p.toArray(out,3*i)}
      let worst=0
      for(let i=0;i<ix.length;i++){
        // The disc that closes the coat inside the hem (the first shape made) is never seen and may stretch.
        const t=i-i%3;if(ix[t]<lid&&ix[t+1]<lid&&ix[t+2]<lid)continue
        const a=ix[i],b=ix[i%3===2?i-2:i+1],was=Math.hypot(pos.getX(a)-pos.getX(b),pos.getY(a)-pos.getY(b),pos.getZ(a)-pos.getZ(b))
        worst=Math.max(worst,Math.hypot(out[3*a]-out[3*b],out[3*a+1]-out[3*b+1],out[3*a+2]-out[3*b+2])-was)
      }
      assert.ok(worst<(level?.13:.2),`kind ${kind} level ${level} pose ${s}: an edge grew by ${worst}`)
    }
  }
})
test('the hem of the jacket hangs over the thighs: no leg comes through it, in any pose',()=>{
  for(const kind of [0,1,2])for(const level of [1,2]){
    const g=body(kind,level),pos=g.attributes.position,j=g.attributes.joint,k=g.attributes.skin
    for(const s of poses.filter(s=>s[0]===kind&&!s[5])){
      pose(row,0,...s)
      let deepest=0
      for(let i=0;i<pos.count;i++)if(j.getX(i)===1&&k.getX(i)===0&&k.getY(i)&&pos.getY(i)<0){
        skinned(row,0,1,k.getX(i),k.getY(i),k.getZ(i),p.fromBufferAttribute(pos,i),n.set(0,1,0))
        for(const side of [-1,1]){
          const b=8*at(THIGH,side)
          q.copy(p).sub(new T.Vector3().fromArray(row,b+4)).applyQuaternion(turn.fromArray(row,b).conjugate())
          if(q.y>0&&q.y<.3)deepest=Math.max(deepest,.09-Math.hypot(q.x,q.z))
        }
      }
      assert.ok(deepest<.03,`kind ${kind} level ${level} pose ${s}: ${deepest} into the leg`)
    }
  }
})
test('knocked over, on either side, both arms and the poles lie on the snow, not in it',()=>{
  for(const kind of [0,1,2])for(const lie of [-1.57,1.57]){
    pose(row,0,kind,1,0,0,0,.999,lie)
    // Lifted .2 and rolled onto their side (folk.js), so this is the height over the snow.
    const high=v=>v.x*Math.sign(lie)+.2
    for(const side of [-1,1]){
      for(const [bone,y,least] of [[UPPER,upper,.05],[UPPER,0,.05],[HAND,0,.03]])assert.ok(high(spot(bone,side,0,y,0,p))>least,`kind ${kind} lie ${lie} side ${side} bone ${bone}: ${high(p)}`)
      if(kind===0){const h=high(spot(POLE,side,0,-1.05,0,p));assert.ok(h>0&&h<.1,`basket ${lie} ${side}: ${h}`)}
    }
  }
})
test('both skis stay on the snow when the figure is rolled into a turn',()=>{
  const a=new T.Vector3()
  for(const e of [-.55,-.3,0,.3,.55]){
    pose(row,0,0,1,1,e)
    for(const side of [-1,1]){
      spot(FOOT,side,0,-ankle,0,a)
      const height=a.x*Math.sin(e)+a.y*Math.cos(e)
      assert.ok(Math.abs(height)<.03,`edge ${e} side ${side}: ${height}`)
    }
  }
})
test('the finest figures: about 18,000 triangles, four at most, only with soft shadows, nobody drawn twice',()=>{
  for(const kind of [0,1,2])assert.ok(body(kind,2).index.count/3<18200)
  // The figures every other setting draws stay as light as they were (the map in the hand is 8 triangles; all they can hold or have beside them 1,430, from afar 111).
  for(const kind of [0,1,2,3]){assert.ok(body(kind,0).index.count/3<=420);assert.ok(body(kind,1).index.count/3<=5140)}
  const root=new T.Group(),near=[0,1,2].map(k=>batch(root,k,true,12,Array(16).fill('#ffffff'))),m=new T.Matrix4()
  const draw=type=>{
    near[0].onBeforeRender({shadowMap:{enabled:true,type}})
    for(const b of near)b.count=0
    for(let i=0;i<9;i++)person(near[i%3],m,[1,2,12,15],0,0,0,0)
    flush(near)
    return [near.reduce((s,b)=>s+b.userData.crowd.finest.count,0),near.reduce((s,b)=>s+b.count,0)]
  }
  assert.deepEqual(draw(T.PCFSoftShadowMap),[4,5])
  assert.deepEqual(draw(T.PCFSoftShadowMap),[4,5])
  assert.deepEqual(draw(T.PCFShadowMap),[0,9])
})
test('cloth moves by speed, on High and Ultra only',()=>{
  const root=new T.Group(),near=batch(root,0,true,4,Array(16).fill('#ffffff')),m=new T.Matrix4()
  const wind=(type,speed,down=0)=>{
    near.onBeforeRender({shadowMap:{enabled:true,type}});near.count=0
    person(near,m,[1,2,12,15],5,speed,0,0,down)
    const drawn=type===T.PCFSoftShadowMap?near.userData.crowd.finest:near,w=drawn.userData.crowd.bones.image.data[SIZES+10]
    flush([near]);return w
  }
  assert.equal(wind(T.PCFSoftShadowMap,1),1)
  const breeze=wind(T.PCFSoftShadowMap,0)
  assert.ok(breeze>.05&&breeze<.21,'only a breeze for those who stand')
  assert.equal(wind(T.PCFSoftShadowMap,1,.9),0)
  assert.equal(wind(T.PCFShadowMap,1),0)
})
test('a near person is drawn in full and casts the shadow of the light figure',()=>{
  for(const kind of [0,1,2,3]){
    const m=batch(new T.Group(),kind,true,3,Array(16).fill('#ffffff')),{drawRange,index}=m.geometry,near=body(kind,1).index.count,far=body(kind,0).index.count
    assert.equal(index.count,near+far)
    assert.deepEqual([drawRange.start,drawRange.count],[0,near])
    m.onBeforeShadow();assert.equal(m.geometry.drawRange.start,near)
    m.onAfterShadow();assert.deepEqual([m.geometry.drawRange.start,m.geometry.drawRange.count],[0,near])
  }
})
test('faces of their own, and a look at the rider going by, on High and Ultra only',()=>{
  const colours=Array(16).fill('#888888'),known=new Map()
  const draw=(type,look,act)=>{
    const root=new T.Group(),m=batch(root,2,true,4,colours)
    m.onBeforeRender({shadowMap:{enabled:true,type}})
    person(m,new T.Matrix4(),look,1,0,0,0,0,0,0,null,act)
    flush([m])
    const f=m.userData.crowd.finest,used=f.count?f:m,d=used.userData.crowd.bones.image.data,k=SIZES
    return {face:[19,23,31,43,47,35].map(i=>d[k+i]),beard:d[k+51],eyes:d[k+39]}
  }
  for(let i=0;i<200;i++){
    const look=[i%10,(i/10|0)%10,12+(i%4),15],soft=draw(T.PCFSoftShadowMap,look),plain=draw(T.PCFShadowMap,look)
    assert.ok(plain.face.every(x=>x===0)&&plain.beard===0&&plain.eyes===0,'Medium keeps the plain face')
    known.set(soft.face.map(x=>x.toFixed(2)).join(),soft.beard)
  }
  assert.ok(known.size>95&&new Set(known.values()).size===5,`${known.size} faces, beards ${[...new Set(known.values())]}`)
  // The rider on one side, then on the other, then too far away to matter.
  const at=(eyes,notice)=>draw(T.PCFSoftShadowMap,[1,2,12,15],{eyes,notice}).eyes
  assert.ok(at(1.2,1)>.001&&at(-1.2,1)<-.001&&at(1.2,0)===0)
})
test('the skirt of a jacket swings behind the hips, one way and then the other, on High and Ultra only',()=>{
  const root=new T.Group(),near=batch(root,0,true,4,Array(16).fill('#ffffff')),m=new T.Matrix4()
  const swings=type=>{
    const look=[3,4,12,15],out=[]
    near.onBeforeRender({shadowMap:{enabled:true,type}})
    for(let i=0;i<240;i++){
      near.count=0
      person(near,m,look,i/60*2.42,1,.5*Math.sin(i/60*3),0)
      const drawn=type===T.PCFSoftShadowMap?near.userData.crowd.finest:near
      out.push(drawn.userData.crowd.bones.image.data[SIZES+55]);flush([near])
    }
    return out
  }
  const ultra=swings(T.PCFSoftShadowMap)
  assert.ok(Math.min(...ultra)<-.6&&Math.max(...ultra)>.6&&Math.min(...ultra)>=-1&&Math.max(...ultra)<=1)
  for(let i=5;i<240;i++)assert.ok(Math.abs(ultra[i]-ultra[i-1])<.12,`frame ${i}: no jumps`)
  assert.ok(swings(T.PCFShadowMap).every(x=>x===0),'Medium keeps the plain cloth')
})
test('skis go on the shoulder, and a boot out of its binding stands beside a ski that stays on the snow',()=>{
  const row=new Float32Array(4*WIDTH),y=(bone,s)=>row[8*at(bone,s)+5]
  pose(row,0,2,1,0,0,0,0,0,undefined,0,0,{...usual,carry:1})
  for(const s of [-1,1])assert.ok(y(SKI,s)>1&&y(SKI,s)<1.6)
  pose(row,0,0,1,0,0,0,0,0,undefined,0,0,{...usual,apart:1,left:.5,right:1})
  for(const s of [-1,1])assert.ok(Math.abs(y(SKI,s)-ankle)<1e-6)
  assert.ok(y(FOOT,-1)>ankle+.08,'lifted over to it')
  assert.ok(row[8*at(SKI,1)+4]-row[8*at(FOOT,1)+4]>.1,'beside it')
})
