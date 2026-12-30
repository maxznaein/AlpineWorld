// Draws the avalanche (open-avalanche.js): the two red flags, a rolling wall of powder and the blocks tumbling at its foot.
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {SnowClouds,upload} from './snow-clouds.js'
import {limits,MIST,CLOD} from './snow-flow.js'
import {clamp,smooth} from './trails.js'
import {middle,reach,slide} from './open-avalanche.js'
const {random,min,tan,PI}=Math

// Across the slide, -1 to 1. Most of it goes to the long arms at the sides, which are what the rider sees.
const across=()=>random()<.35?random()*2-1:(random()<.5?-1:1)*Math.cbrt(.15+.85*random())

export class AvalancheView{
  constructor(world,c,slope){
    this.world=world;this.c=c;this.slope=slope
    this.root=group(world.scene);this.root.name='avalanche'
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this.flags=[-1,1].map(s=>{
      const x=middle(slide.gate)+s*slide.flags,m=put(this.root,new Parts().bar('#2b2f36',.03,[0,-.2,0],[0,2.7,0]).block('#d6202a',.42,2.35,0,.84,.6,.016).geo(),this.mat)
      m.position.set(x,c.heightAt(x,slide.gate),-slide.gate);return m
    })
    this.puffs=[];this.blocks=[];this.seen=[];this.ahead=new T.Vector3();this.owed=0
  }
  // The clouds are made the first time a slide runs.
  build(){
    const fx=this.world.fx
    return this.clouds??=new SnowClouds(this.root,{noise:fx.made.noise,...(fx.lit&&{lit:fx.lit.clone(),dim:fx.dim.clone()})})
  }
  spot(u,back=0){
    const d=this.slope.front+reach(u,this.slope.time)-back,x=middle(d)+u*slide.half*1.12
    return {x,d,y:this.c.heightAt(x,d)}
  }
  puff(){
    const u=across(),p=this.spot(u,random()*16),v=this.slope.speed
    const size=5+random()*5
    return {...p,ground:p.y,y:p.y+size*.25,vx:(random()-.5)*4,vd:v*(.45+.6*random()),vy:2+random()*5,size,age:0,ttl:1.7+random()*1.6,seed:random()}
  }
  block(){
    const u=across(),p=this.spot(u,-random()*3)
    return {...p,vx:(random()-.5)*5,vd:this.slope.speed*(.8+.35*random()),vy:1+random()*4,size:.35+1.3*random()**2,age:0,ttl:1+random(),seed:random()}
  }
  update(r,dt){
    const a=this.slope,near=abs=>Math.abs(r.d-slide.gate)<abs
    for(const f of this.flags)f.visible=near(500)
    const going=a.phase&&a.time>.3
    if(!going&&!this.puffs.length)return
    this.build();const {c,puffs,blocks}=this,full=this.world.rung>1?1:.6
    dt=min(dt,.05)
    if(going)for(this.owed+=dt*full;this.owed>0;this.owed-=.011){
      if(puffs.length<limits[MIST])puffs.push(this.puff())
      if(blocks.length<limits[CLOD]*full)blocks.push(this.block())
    }
    const fly=(list,g,bounce)=>{
      let n=0
      for(const p of list){
        if((p.age+=dt)>p.ttl)continue
        p.vy-=g*dt;p.x+=p.vx*dt;p.d+=p.vd*dt;p.y+=p.vy*dt
        p.ground=c.heightAt(p.x,p.d)
        if(p.y<p.ground+bounce*p.size){p.y=p.ground+bounce*p.size;p.vy=Math.abs(p.vy)*.45+1.5*random()}
        list[n++]=p
      }
      list.length=n
    }
    fly(puffs,2.2,.2);fly(blocks,9.8,.3);this.paint()
  }
  // What the camera sees of it.
  paint(){
    if(!this.clouds)return
    const {puffs,blocks,clouds:{mist,clods,uniforms:u}}=this,cam=this.world.camera,eye=cam.position
    u.focal.value=.5/tan(cam.fov*PI/360);u.cap.value=.45
    // Most of it is behind the camera: only what is in front is drawn, the far ones first.
    const to=cam.getWorldDirection(this.ahead),seen=this.seen;seen.length=0
    for(const p of puffs)if((p.far=(p.x-eye.x)*to.x+(p.y-eye.y)*to.y-(p.d+eye.z)*to.z)>.6)seen.push(p)
    seen.sort((p,q)=>q.far-p.far)
    let k=0,o=mist.buffer.array
    for(const p of seen){
      const life=clamp(p.age/p.ttl)
      o[k++]=p.x;o[k++]=p.y;o[k++]=-p.d;o[k++]=p.size*(1+1.5*life)
      o[k++]=(p.seed<.5?-1:1)*(.01+p.seed);o[k++]=1.5*smooth(0,.25,p.age)*(1-smooth(.45,1,life))
      o[k++]=life;o[k++]=0
      // Slow in the shader's eyes: a cloud this big does not streak.
      o[k++]=0;o[k++]=0;o[k++]=0;o[k++]=p.y-p.ground
    }
    upload(mist,seen.length)
    k=0;o=clods.buffer.array
    for(const p of blocks){
      o[k++]=p.x;o[k++]=p.y;o[k++]=-p.d;o[k++]=p.size*(1-smooth(.8,1,p.age/p.ttl))
      o[k++]=p.seed;o[k++]=1;o[k++]=p.age*.4;o[k++]=0
    }
    upload(clods,blocks.length)
  }
  // One frame seen from below, looking back up at the rider and the snow above; the ride's own camera is put back after it.
  lookBack(draw,r){
    const cam=this.world.camera,p=cam.position.clone(),q=cam.quaternion.clone(),d=r.d+13,x=middle(d)+5
    return (...a)=>{
      cam.position.set(x,this.c.heightAt(x,d)+2.6,-d);cam.lookAt(r.x,r.y+5,-r.d+14);cam.updateMatrixWorld();this.paint()
      try{draw(...a)}finally{cam.position.copy(p);cam.quaternion.copy(q);cam.updateMatrixWorld()}
    }
  }
  // A new start: the air is clear again.
  clear(){this.puffs.length=this.blocks.length=0;this.clouds?.clear()}
  dispose(){disposeTree(this.root)}
}
