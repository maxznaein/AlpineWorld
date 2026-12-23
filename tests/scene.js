import {World} from '../src/world.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {defaultSkier,defaultBoard} from '../src/rider.js'
const world=new World(document.querySelector('canvas'),{capture:true})
window.w=world
window.draw=async(m=0,route=0,mode='menu',board=false,d=0,t=1.3,edge=0,angle=0,kind="race",tune={},ctl={})=>{   // ctl (people JOB Y): {u:{tuck:true}, r:{switch:true}} for the photos
 const course=makeCourse(m,route,tune,kind)
 if(!world.c||world.c.seed!==course.seed||world.c.mode!==course.mode||JSON.stringify(world.c.tuning)!==JSON.stringify(course.tuning)){
   console.time('generate')
   await world.load(course,board,board?defaultBoard:defaultSkier)
   console.timeEnd('generate')
 }else if(world.board!==board)world.setRider(board,board?defaultBoard:defaultSkier)
 world.resize()
 world.cameraMode=mode==='eyes'?'eyes':'follow'
 if(mode==='eyes')mode='ride'
 world.view(mode)
 if(mode==='edit'){world.yaw=world.angle=angle||Math.PI-.44}
 let r=spawn(course,board)
 if(ctl.r)Object.assign(r,ctl.r)
 for(let i=0;r.d<d&&i<22000&&!r.ended;i++){
    const u=Object.assign(still(),ctl.u)
    if(d-r.d<15)u.steer=edge
    tick(r,course,u,step)
    if(d-r.d<31&&i%3===0)world.fx.tick(step*3,r.time,world.camera,r,true,r.yaw,800,true,true)
 }
 world.time=t
 world.followAngle=r.yaw*.59
 world.followPitch=-r.pitch
 world.frame(.016,r)
 console.log('Rendered',world.renderer.info.render.calls,world.renderer.info.render.triangles,world.renderer.info.memory.geometries,'at',r.d,r.x)
}
// people 21 Dec (carving job): film a scripted link of turns, headless. film() sets a run going at a held speed (km/h) on a
// free course; filmStep(n, view) runs n physics steps with the script's steering, then frames the rider from the front
// ('front': downhill of them looking up) or the back ('back': uphill, the chase side) at a fixed distance, and renders.
let filmRun=null
window.film=async(m=0,route=0,kmh=50,script=[[-1,1.2],[1,1.2],[-1,1.2]],d0=200)=>{
  const course=makeCourse(m,route,{},'free')
  if(!world.c||world.c.seed!==course.seed||world.c.mode!==course.mode)await world.load(course,false,defaultSkier)
  else if(world.board)world.setRider(false,defaultSkier)
  world.resize();world.cameraMode='follow';world.view('ride')
  const r=spawn(course,false),u=still()
  for(let i=0;r.d<d0&&i<22000;i++){tick(r,course,u,step);r.speed=kmh/3.6}
  filmRun={course,r,u,script,t:0,kmh}
  return r.d
}
window.filmStep=(n=1,view='back',dist=5.5)=>{
  const f=filmRun,{course,r,u}=f
  for(let i=0;i<n;i++){
    let t=f.t,steer=0
    for(const [s,len] of f.script){if(t<len){steer=s;break}t-=len}
    u.steer=steer;tick(r,course,u,step);r.speed=f.kmh/3.6;f.t+=step
  }
  world.time=1.3;world.followAngle=r.yaw*.59;world.followPitch=-r.pitch
  world.frame(.016,r)
  const c=world.camera,dir=course.direction(r.d),y=course.heightAt(r.x,r.d)
  const fx=Math.sin(dir),fz=-Math.cos(dir),k=view==='front'?1:-1
  c.position.set(r.x+k*fx*dist,y+1.25,-r.d+k*fz*dist);c.fov=32;c.updateProjectionMatrix();c.lookAt(r.x,y+.8,-r.d)
  world.renderer.render(world.scene,c)
  return {t:f.t,steer:u.steer,edge:r.edge,lean:r.lean,speed:r.speed*3.6,x:r.x,d:r.d}
}
