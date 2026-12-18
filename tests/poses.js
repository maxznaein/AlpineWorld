import * as T from 'three'
import {Rider,defaultBoard,defaultSkier} from '../src/rider.js'
const canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({antialias:true,canvas,preserveDrawingBuffer:true})
const scene=new T.Scene()
const sun=new T.DirectionalLight('#fff3e2',2.62);sun.position.set(6,4,-4)
const fill=new T.HemisphereLight(0xfffaff,0xbfd6f3,2.2)
scene.add(sun,fill)
scene.background=new T.Color('#acc5df')
const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshBasicMaterial({color:'#e9f0f8'}));ground.rotation.x=-Math.PI/2;scene.add(ground)
const env=new T.TextureLoader().load(window.asset,()=>{window.ok=true})
env.colorSpace=T.SRGBColorSpace
let riders=[]
const base={speed:18,jump:0,land:0,tuck:0,edge:0,lean:0,turn:0,brake:0,d:0,time:.64,contact:true,vy:0,air:0}
// list: [{board,state,label}], views: array of yaw angles
window.sheet=(list,views=[Math.PI,.5*Math.PI,2.4],w=1600)=>{
 for(const r of riders)r.dispose();riders=[]
 const cols=list.length,rows=views.length,h=Math.round(w/cols/1.5*1.9*rows)
 renderer.setSize(w,h)
 const cam=new T.OrthographicCamera(-cols*.75,cols*.75,rows*.95,-rows*.95+0,.1,100)
 cam.position.set(0,rows*.95,30);cam.lookAt(0,rows*.95,0)
 cam.top=rows*1.9;cam.bottom=0;cam.position.set(0,0,30);cam.rotation.set(0,0,0);cam.updateProjectionMatrix()
 ground.visible=false
 list.forEach((item,i)=>views.forEach((a,j)=>{
   const r=new Rider(scene,item.board,item.board?defaultBoard:defaultSkier,env)
   r.root.rotation.y=a
   r.root.position.set((i-(cols-1)/2)*1.5,(rows-1-j)*1.9+.12+(item.state.jump?.5:0),0)
   const st={...base,...item.state}
   if(st.lean===0&&st.edge)st.lean=st.edge
   r.pose(st.time,st,'ride')
   riders.push(r)
 }))
 renderer.render(scene,cam)
 return [w,h]
}
