import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {clearNightResort,nightLane,nightShiftPose,updateNightResort} from '../src/night-resort-scene.js'
const rig=()=>{const c={length:800,m:{id:'boreal',weather:5},center:d=>.035*d,half:()=>10,solids:[]}
 const h={kind:'chalet',x:23,y:2,d:53,scale:1,yaw:.29}
 return {c,scene:new T.Scene(),scenery:{sections:[{homes:[h],plan:{rocks:[]}}],ground:(x,z)=>.06*x+.05*z},camera:new T.PerspectiveCamera(),mode:'ride',localAmbience:{},rung:0,time:2}}
test('night shift uses existing night and local availability, never changes course data, clocks or the scene lights',()=>{
 const w=rig(),record=JSON.stringify(w.c),r={d:50,x:0};w.camera.position.z=-50
 for(const weather of [0,1,2,3,4]){w.c.m.weather=weather;updateNightResort(w,r);assert.ok(!w.nightResort)}
 w.c.m.weather=5;updateNightResort(w,r);const n=w.nightResort;assert.ok(n.cat&&n.huts.length===1);assert.equal(JSON.stringify(w.c),record)
 let lights=0;w.scene.traverse(o=>lights+=+!!o.isLight);assert.equal(lights,0)
 for(const [k,v] of [['vrView',true],['rung',4],['cut',{}],['localAmbience',null],['mode','menu']]){
   const old=w[k];w[k]=v;updateNightResort(w,r);assert.equal(w.scene.children.length,0);w[k]=old;updateNightResort(w,r)
 }
 w.c.m.weather=3;w.c.m.dark=true;updateNightResort(w,r);assert.ok(w.nightResort)
 w.renderer={xr:{isPresenting:true}};updateNightResort(w,r);assert.equal(w.nightResort,null)
})
test('service pass is seeded by the actual terrain, clear of obstacles, noncolliding, weighted onto drawn snow and still for Calm or a photo',()=>{
 const w=rig(),lane=nightLane(w);assert.deepEqual(nightLane(w),lane)
 w.camera.position.set(lane.x,0,-lane.d);const r={x:w.c.center(lane.d),d:lane.d}
 const p=t=>{w.time=t;updateNightResort(w,r);return w.nightResort.cat.body.position.clone()}
 const a=p(1),b=p(5);assert.ok(a.distanceTo(b)>3)
 const beam=w.nightResort.cat;assert.ok(Math.max(...beam.baseColor)<.2);assert.ok(beam.vtx[0][2]>2.4&&beam.vtx[44][2]<.11,
   'headlights dip gradually from the machine towards the snow rather than painting white bands on the ground')
 for(let t=0;t<60;t+=.5){const f=nightShiftPose(lane,t);assert.ok(Math.abs(f.x-w.c.center(f.d))-w.c.half(f.d)>9)}
 assert.ok(Math.abs(b.y-w.scenery.ground(b.x,b.z)-.035)<1e-8)
 w.calm=true;const still=p(6);assert.deepEqual(p(15),still);w.calm=false;const c=p(20);w.time=28;updateNightResort(w,r,true);assert.deepEqual(w.nightResort.cat.body.position,c)
 updateNightResort(w,{x:lane.x,d:lane.d});assert.equal(w.nightResort.cat.body.visible,false)
 w.c.solids=[{x:lane.x,d:lane.d,R:10}];assert.notDeepEqual(nightLane(w),lane)
 clearNightResort(w);assert.equal(w.scene.children.length,0)
})
test('warm window spill and floodlights contribute only on shoulder snow; distant and day views release or cull them',()=>{
 const w=rig();w.camera.position.z=-49;updateNightResort(w,{x:0,d:55});const n=w.nightResort,h=n.huts[0].mesh
 h.updateWorldMatrix(true,true);const m=h.children[1],g=m.geometry.attributes
 for(let i=0;i<g.position.count;i++)if(g.color.getX(i)>.001){
   const v=new T.Vector3().fromBufferAttribute(g.position,i).applyMatrix4(m.matrixWorld)
   assert.ok(Math.abs(v.x-w.c.center(-v.z))-w.c.half(-v.z)>.9)
 }
 w.camera.position.set(0,0,-550);updateNightResort(w,null);assert.equal(h.visible,false);assert.equal(n.cat.light.visible,false)
 w.c.m.weather=1;updateNightResort(w,null);assert.equal(w.nightResort,null)
})

test('natural North Star has a clear service pass in the real planted and occupied resort, not just on empty snow',async()=>{
 const {makeCourse}=await import('../src/trails.js'),{sceneryPlan,clearOf,propsOf}=await import('../src/scenery.js')
 const {plantings}=await import('../src/forest.js'),{drawnGround}=await import('../src/homestead.js')
 const {folkPlan}=await import('../src/folk.js'),{colliders}=await import('../src/solids.js'),{solidsOf}=await import('../src/signage.js'),{liftPlan}=await import('../src/lift-plan.js')
 const c=makeCourse(5,0,{},'free'),p=sceneryPlan(c),trees=plantings(c,clearOf(c,p)),ground=drawnGround(c),plan=folkPlan(c)
 c.solids=colliders(c,propsOf(c,p,trees),solidsOf(c))
 const w={c,scenery:{ground,sections:p.sections.map(q=>({homes:q.chalets,plan:q})),forest:{sections:[{trees}]}},
   lift:{chairs:{crowd:{plan},track:{nodes:liftPlan(c).nodes.map(o=>({x:o.x,z:-o.d}))}}}}
 const {gondolaClear}=await import('../src/gondola.js')
 const l=nightLane(w);assert.ok(l,'the night machine has a real clearing')
 for(let t=0;t<43;t+=.25){
   const {x,d}=nightShiftPose(l,t)
   assert.ok((c.border?c.border(x,d):Math.abs(x-c.center(d))-c.half(d))>9)
   assert.equal(gondolaClear(c,x,d,4,4.8),false,'clear of gondola bays, queues and tower feet, not just the pole centre')
   for(const o of trees)if(Math.abs(o.d-d)<12)assert.ok(Math.hypot(o.x-x,o.d-d)>.25*o.h*(o.width||1)+3.5)
   assert.ok(Math.hypot(ground(x+.5,-d)-ground(x-.5,-d),ground(x,-d+.5)-ground(x,-d-.5))<.48)
 }
})
