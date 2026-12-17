// What a lesson sets out on the piste (lesson.js `layout`): cones, flags,
// bamboo poles, a box and a line dyed into the snow, and the coach standing
// beside the try that is being ridden. Everything static is one mesh; the
// coach is a second one that walks on to the next try.
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {figure} from './rescue.js'
const {atan2}=Math
const orange='#f26a1b',red='#d6202f',blue='#1f5fd1',white='#eef3f8',bamboo='#d9b45a',dye='#2a63d8',dark='#20252c'
// The coaches in the jackets they would wear: Dad's old shop fleece, the club's navy, a physio in a borrowed white shell.
const kit={dad:['#3d5a3a','#2a2e33','#9a2a22'],lena:['#1d3557','#1c2230','#e8eef5'],marta:['#e9edf2','#3b3f48','#c4202b']}

export class LessonView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    const mat=this.mat=new T.MeshLambertMaterial({vertexColors:true})
    const b=new Parts(),h=(x,d)=>c.heightAt(x,d)
    // A dyed stripe laid on the snow in short pieces, so it follows the ground.
    const stripe=(x0,d0,x1,d1,w=.14)=>{
      const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,d1-d0)/1.2))
      for(let i=0;i<n;i++){
        const x=x0+(x1-x0)*(i+.5)/n,d=d0+(d1-d0)*(i+.5)/n,len=Math.hypot(x1-x0,d1-d0)/n+.04
        b.block(dye,x,h(x,d)+.015,-d,w,.025,len,0,0,-atan2(x1-x0,d1-d0))
      }
    }
    for(const s of run.drill.stations)for(const m of s.marks){
      const {d,x}=m
      if(m.type==='cone')b.add(new T.ConeGeometry(.21,.56,10),orange,x,h(x,d)+.28,-d).block(white,x,h(x,d)+.36,-d,.15,.06,.15)
      else if(m.type==='flag'){
        // A short stubby gate flag, panel towards the piste.
        const y=h(x,d),col=m.side>0?red:blue
        b.bar(dark,.022,[x,y,-d],[x,y+1.5,-d]).block(col,x-m.side*.28,y+1.25,-d,.52,.4,.02)
      }else if(m.type==='pole'){
        const y=h(x,d)
        b.bar(bamboo,.02,[x,y,-d],[x,y+1.7,-d]).block(red,x,y+1.62,-d,.05,.16,.05)
      }else if(m.type==='box'){
        const {d0,d1,w}=m
        stripe(x-w,d0,x-w,d1);stripe(x+w,d0,x+w,d1);stripe(x-w,d1,x+w,d1)
      }else if(m.type==='line')stripe(x-m.w,d,x+m.w,d,.24)
    }
    this.marks=b.parts.length?b.mesh(this.root,mat):null
    const [jacket,trousers,helmet]=kit[run.item.coach]||kit.lena
    this.coach=put(this.root,figure('queue',jacket,trousers,helmet),mat)
    this.at=-1
    this.place()
  }
  // The coach stands at the edge beside the try being ridden, looking up the piste at the rider.
  place(){
    const k=Math.min(this.run.drill.k,this.run.drill.stations.length-1),s=this.run.drill.stations[k]
    this.at=this.run.drill.k
    const m=s?.marks.find(m=>m.type==='coach')
    this.coach.visible=!!m
    if(!m)return
    this.coach.position.set(m.x,this.c.heightAt(m.x,m.d)+.01,-m.d)
    this.coach.rotation.y=0
  }
  frame(w,dt,r){
    if(this.run.drill.k!==this.at)this.place()
    return false
  }
  dispose(){disposeTree(this.root)}
}
