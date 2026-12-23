import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera,Group,Vector3,Matrix4} from 'three'
import {FaunaForms} from '../src/fauna-form.js'
import {Animals,animalMotion} from '../src/wild-animals.js'
import {flushPerch,birdPose} from '../src/wild-birds.js'

test('patrol dog notices, checks snow along its cleared corridor, and returns without pursuing the rider',()=>{
 const s={kind:'rescueDog',x:0,d:10,phase:0,yaw:0,roamX:2},camera=new PerspectiveCamera(60,1,.1,200)
 camera.position.set(0,2,8);camera.lookAt(0,.5,-10)
 const w={c:{m:{}},mode:'ride',camera,scene:new Scene(),scenery:{ground:()=>0},localAmbience:{}},a=new Animals(w,[s])
 const frame=(time,x,freeze=false)=>a.update(w,{x,d:10,time},freeze)
 frame(0,20);frame(.2,8,true);w.vrView=true;frame(.5,8);w.vrView=false;frame(.8,8)
 assert.equal(s.searchAt,.8)
 const at=t=>animalMotion(s,0,.8+t,8,{x:8,d:10},false)
 assert.equal(at(.2).pose,'greet');assert.equal(at(2).pose,'trot');assert.equal(at(3.4).pose,'sniff')
 assert.equal(at(3.4).x,2);assert.equal(at(7.35).x,0);assert.equal(at(7.35).d,10)
 for(let t=0;t<7.4;t+=.05){assert.ok(at(t).x>=0&&at(t).x<=2);assert.equal(at(t).d,10)}
 frame(14,8);assert.equal(s.searchAt,.8);frame(15,21);frame(16,8);assert.equal(s.searchAt,16)
 assert.equal(animalMotion({...s,roamX:0},0,19.4,5,{},false).x,0)
 frame(0,20);assert.equal(s.searchAt,undefined);a.dispose()
})
test('a perched group launches in sequence away from the passer-by, settles and rearms only after departure',()=>{
 const site=()=>({x:0,z:2,y:3,use:'sign',yaw:0,b:[0,1,2].map(slot=>({slot,phase:0,turn:0,start:-1e6,period:30,wing:3.6}))})
 const a=site(),r={x:-8,d:-2,y:1.5}
 flushPerch(a,2,r);assert.deepEqual(a.b.map(b=>Number((b.start-2).toFixed(2))),[0,.14,.28])
 const pose=(i,t)=>birdPose(a.b[i],a,t,false,{})
 assert.equal(pose(2,2.13).fold,.99);assert.ok(pose(0,2.13).fold<.99)
 for(let i=0;i<3;i++){let p=pose(i,4);assert.ok(p.x>1&&p.y>a.y+.5);assert.ok(Math.hypot(p.x-a.x,p.z-a.z,p.y-a.y)<13)}
 for(const b of a.b)birdPose(b,a,15,false,{})
 assert.ok(pose(0,15).fold>.98);flushPerch(a,16,r);assert.equal(a.b[0].start,2)
 flushPerch(a,16.1,{...r,x:20});flushPerch(a,16.4,{...r,x:8})
 assert.ok(a.b[0].start>a.b[2].start);assert.ok(pose(2,18).x<0)
 const u=site();u.use='raptor';flushPerch(u,2,r);assert.equal(u.b[0].start,-1e6)
})

test('the sniffing rescue dog works nose-to-snow, including on rising ground',()=>{
 const f=new FaunaForms(new Group())
 for(const slope of [0,.45]){
   const ground=(x,z)=>slope*z
   f.begin();f.animal({kind:'rescueDog',x:0,y:0,z:0,pose:'sniff',ground,near:true,time:3});f.end()
   const m=new Matrix4();f.mesh.getMatrixAt(0,m)
   const tip=new Vector3().fromArray(f.texture.image.data,11*3*4).applyMatrix4(m)
   assert.ok(tip.y-ground(tip.x,tip.z)>=.018&&tip.y-ground(tip.x,tip.z)<.10)
 }
 f.dispose()
})
