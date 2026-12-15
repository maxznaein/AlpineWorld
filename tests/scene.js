import {World} from '../src/world.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {defaultSkier,defaultBoard} from '../src/rider.js'
const world=new World(document.querySelector('canvas'),{capture:true})
window.w=world
window.draw=async(m=0,route=0,mode='menu',board=false,d=0,t=1.3,edge=0,angle=0,kind="race",tune={})=>{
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
 for(let i=0;r.d<d&&i<22000&&!r.ended;i++){
    const u=still()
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
