import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {drawnGround} from '../src/homestead.js'
import {sceneryPlan,clearOf,propsOf} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {colliders} from '../src/solids.js'
import {solidsOf} from '../src/signage.js'
import {folkPlan} from '../src/folk.js'
import {deepest} from '../src/offpiste.js'
import {shoreSite,shoreGeometry,updateShore,clearShore} from '../src/side-water.js'

function setup(n,r){
 const c=makeCourse(n,r,{},'free'),p=sceneryPlan(c),trees=plantings(c,clearOf(c,p)),ground=drawnGround(c)
 c.solids=colliders(c,propsOf(c,p,trees),solidsOf(c))
 return {c,scenery:{sections:p.sections.map(plan=>({plan})),forest:{sections:[{trees}]},ground},lift:{chairs:{crowd:{plan:folkPlan(c)}}},
  camera:new T.PerspectiveCamera(),scene:new T.Scene(),rung:0,time:43,localAmbience:{}}
}
for(const [n,r,kind] of [[7,7,'lake'],[7,10,'fall'],[7,5,'stream'],[6,7,'stream']])test(kind+' clears the actual piste, trees, huts, props and lift on '+n+':'+r,()=>{
 const w=setup(n,r),s=shoreSite(w);assert.equal(s?.kind,kind)
 const g=shoreGeometry(s,w.scenery.ground),v=g.attributes.position
 assert.ok(g.index.count/3<4000)
 const tags=g.attributes.waterTag,level=v.getY(0),g0=w.scenery.ground(s.x,-s.d)
 let submerged=0
 for(let i=0;i<v.count;i++){const x=s.x+v.getX(i),d=s.d-v.getZ(i),y=g0+v.getY(i)
  assert.ok(Number.isFinite(y));assert.ok(Math.abs(x-w.c.center(d))-w.c.half(d)>deepest+1)
  if(kind==='lake'&&tags.getY(i)<.64)assert.ok(Math.abs(v.getY(i)-level)<1e-5,'level water')
  if((kind==='lake'&&tags.getY(i)===1)||(kind==='fall'&&tags.getX(i)===4&&Math.abs(v.getZ(i))>3.149)){
   assert.ok(y<w.scenery.ground(x,-d)-.07,'outer bank sinks into the actual ground');submerged++}}
 if(kind!=='stream')assert.ok(submerged>16)
 // A future chalet at this position must suppress the asset, not be moved or overlapped.
 const sec=w.scenery.sections.find(q=>q.plan.d<s.d&&q.plan.d+90>=s.d).plan
 sec.chalets.push({x:s.x,d:s.d,scale:1});assert.equal(shoreSite(w),null);g.dispose()
})
test('quality/VR and distant culling; calm, freeze, silence and close waterfall sound',()=>{
 const w=setup(7,10),s=shoreSite(w),sounds=[];assert.ok(s)
 w.camera.position.set(s.x,w.scenery.ground(s.x,-s.d)+1.7,-s.d);Object.assign(w.localAmbience,{enabled:true,ctx:{state:'running'},grit:{},burst:(...a)=>sounds.push(a)})
 for(const rung of [2,3,4]){w.rung=rung;updateShore(w,false);assert.equal(w.scene.children.length,0)}
 w.rung=0;w.vrView=true;updateShore(w,false);assert.equal(w.scene.children.length,0)
 w.vrView=false;w.calm=true;updateShore(w,false);assert.equal(w.scene.children.length,1);assert.equal(sounds.length,0)
 w.calm=false;updateShore(w,true);assert.equal(sounds.length,0);w.localAmbience.volume=0;updateShore(w,false);assert.equal(sounds.length,0)
 w.localAmbience.volume=1;w.camera.position.y+=40;updateShore(w,false);assert.equal(sounds.length,0);w.camera.position.y-=40;updateShore(w,false);updateShore(w,false);assert.equal(sounds.length,1)
 w.camera.position.x+=175;updateShore(w,false);assert.equal(w.shoreWater.mesh.visible,false);assert.equal(sounds.length,1)
 clearShore(w);assert.equal(w.scene.children.length,0);assert.equal(w.shoreWater,null)
})
