import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {faceParts,ACT} from '../src/cabin-clothing.js'
import {Acting} from '../src/story-acting.js'
const {sin,cos,atan2,hypot,abs,max,min,PI}=Math

const palette=['#209cde','#243040','#1c2634','#d39b78','#c3d7ef','#243040'],pivot=new T.Vector3(0,.675,-.055)
const sewn=()=>{const r=new Rider(new T.Group(),false,defaultSkier,null);r.tailor(true);r.figure.geometry=r.full;return r}
test('the collar of the sewn jacket stays under the mouth of a head that looks over its shoulder',()=>{
  const r=sewn(),p=r.full.attributes.position,si=r.full.attributes.skinIndex
  for(const yaw of [-1.05,-.6,0,.6,1.05])for(const pitch of [-.25,0,.3]){
    const mouth=new T.Vector3(0,-.0645,-.085).applyEuler(new T.Euler(pitch,yaw,0,'YXZ')).add(pivot),to=atan2(mouth.x,-mouth.z);let rim=0
    for(let i=0;i<p.count;i++)if(si.getX(i)===0&&p.getY(i)>.5&&hypot(p.getX(i),p.getZ(i))<.13&&abs(atan2(p.getX(i),-p.getZ(i))-to)<.3)rim=max(rim,p.getY(i))
    assert.ok(rim>.5&&rim<mouth.y,`turned ${yaw}, bowed ${pitch}: collar ${rim.toFixed(3)}, mouth ${mouth.y.toFixed(3)}`)
  }
  r.dispose()
})
test('the foot of the neck is inside the collar and does not turn with the head',()=>{
  for(const own of [{indoor:true,bare:true},{}]){
    const neck=faceParts(palette,1,0,{hair:'#4a3227',...own}).parts.filter(g=>g.userData.act===ACT.NECK);assert.equal(neck.length,own.indoor?1:2)
    // In the head's own frame it looks along +z.
    for(const g of neck){const p=g.attributes.position;for(let i=0;i<p.count;i++)if(p.getY(i)<-.150)assert.ok(hypot(p.getX(i),-p.getZ(i)+pivot.z+.012)<.0735+(own.indoor?0:.012))}
  }
  // What the shader is told is the head's turn, back.
  const r=sewn(),a=new Acting({cast:[]},null,true),uNeck={value:new T.Quaternion()},f={id:'lena',rider:r,m:{},eye:new T.Vector3(0,1.6,0),face:{u:{uNeck}}}
  f.act=a.start(f);a.express=()=>{};r.root.updateMatrixWorld(true);a.look(f,new T.Vector3(2,1.6,-1),1/60)
  // Also when the turn comes out written with every sign the other way round: the neck then burst.
  for(let y=-6;y<=6;y+=.5){r.root.rotation.y=y;r.root.updateMatrixWorld(true);a.look(f,new T.Vector3(2,1.6,-1),1/60);assert.ok(uNeck.value.w>=0,'body turned '+y)}
  r.root.rotation.y=0;r.root.updateMatrixWorld(true);a.look(f,new T.Vector3(2,1.6,-1),1/60)
  assert.ok(2*Math.acos(min(1,abs(uNeck.value.w)))>.4);assert.ok(uNeck.value.clone().multiply(r.head.quaternion).angleTo(new T.Quaternion())<1e-6)
  r.dispose()
})
test('sat down in the snow is sat in it: neither above it nor sunk in',()=>{
  const r=sewn(),a=new Acting({cast:[]},null,true),f={id:'lena',rider:r,m:{},eye:new T.Vector3(0,1.6,0),st:{board:false,falls:0,yaw:0,time:0,speed:0,contact:true,d:0,tuck:0,land:0,brake:0,down:0,wobble:0,bump:0,terrainLoad:0,sit:0,press:0,lean:0}},v=new T.Vector3()
  f.act=a.start(f);f.act.way='floor';a.pose(f,f.st,0,1/60,{beat:{who:'lena',text:'',to:'you',kind:'say'},t:0,speaker:f,toward:null,figures:[f]})
  r.root.updateMatrixWorld(true);const p=r.full.attributes.position,si=r.full.attributes.skinIndex,sw=r.full.attributes.skinWeight;let low=9
  for(let i=0;i<p.count;i++)if(si.getX(i)===0&&sw.getX(i)>.5)low=min(low,r.figure.localToWorld(r.figure.applyBoneTransform(i,v.fromBufferAttribute(p,i))).y)
  assert.ok(low<.005&&low>-.04,'the seat is '+(low*100).toFixed(1)+' cm over the snow');r.dispose()
})
