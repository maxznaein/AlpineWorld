import * as T from 'three'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {makeCourse} from '../src/trails.js'
const env=new T.TextureLoader().load(window.asset,()=>window.stances(0))
env.colorSpace=T.SRGBColorSpace
const renderer=new T.WebGLRenderer({antialias:true,canvas:document.querySelector('canvas'),preserveDrawingBuffer:true})
renderer.setSize(1730,866)
const scene=new T.Scene(),camera=new T.OrthographicCamera(-5,5,2.5,-2.5,.05,60)
camera.position.z=16
const sun=new T.DirectionalLight('#ffefd4',2.93)
sun.position.set(7,4,-5)
const fill=new T.HemisphereLight(0xdbefff,0xc3d8ff,2.04)
const rim=new T.DirectionalLight('#e0efff',.57)
rim.position.set(-3,2,6)
scene.add(sun,fill,rim)
scene.background=new T.Color('#aec4d7')
let actors=[]
window.stances=(board,turn=0)=>{
 if(!actors.length||actors[0]?.board!==board){
  actors.forEach(r=>r.dispose()); actors=[]
  for(let i=0;i<8;i++)actors.push(new Rider(scene,board,board?defaultBoard:defaultSkier,env))
 }
 const c=makeCourse(1,1,{},'park')
 const r=spawn(c,board)
 const tests=[{...r,time:.37,speed:4,pumping:1}, {...r,time:1,speed:27},{...r,time:3,speed:31,tuck:1},
   {...r,time:3,speed:17,brake:1},{...r,time:2,speed:23,edge:.88,lean:.83,press:.64},{...r,time:2,speed:20,edge:-.87,lean:-.88,press:.59},
   {...r,time:2,speed:18,jump:1.8,air:.51,spinVelocity:5.2},{...r,time:3,speed:23,edge:-.34,lean:-.24,land:.9,press:.29}]
 for(let i=0;i<8;i++){
   const actor=actors[i]
   actor.root.rotation.set(.18,turn,0)
   actor.root.position.set((i%4-1.5)*2.5,i<4?.25:-2.21,0)
   actor.pose(tests[i].time,tests[i],'ride')
 }
 renderer.render(scene,camera)
 window.ok=true
}
