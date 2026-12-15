import * as T from 'three'
import {Rider,defaultBoard,defaultSkier} from '../src/rider.js'
const canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({antialias:true,canvas,preserveDrawingBuffer:true})
renderer.setSize(1440,900)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(27,1.6,.05,100)
const sun=new T.DirectionalLight('#fff3e2',2.62)
sun.position.set(6,4,-4)
const fill=new T.HemisphereLight(0xfffaff,0xbfd6f3,2.2)
const rim=new T.DirectionalLight('#e0efff',.22)
rim.position.set(-3,2,6)
scene.add(sun,fill,rim)
scene.background=new T.Color('#acc5df')
const env=new T.TextureLoader().load(window.asset,()=>window.drawing(0))
env.colorSpace=T.SRGBColorSpace
let riders=[]
window.drawing=(board=0,turn=0,edge=0)=>{
 for(const r of riders)r.dispose()
 riders=[]
 for(const [i,a] of [0,Math.PI,.5*Math.PI].entries()){
   const r=new Rider(scene,board,board?defaultBoard:defaultSkier,env)
   r.root.rotation.y=a+turn
   r.root.position.x=(i-1)*1.15
   riders.push(r)
   r.pose(.64,{speed:18,jump:0,land:0,tuck:0,edge,turn:edge,brake:0,d:0},edge?'ride':'edit')
 }
 camera.position.set(0,1.32,4.8);camera.lookAt(0,.855,0)
 renderer.render(scene,camera)
 console.log('rider test',JSON.stringify(renderer.info.render),renderer.info.programs.length)
 window.ok=!!env.image
}
