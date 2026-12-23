// The people of the side missions (open-missions.js), the flag each stands by, and the thing somebody lost.
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {palette} from './folk.js'
import {batch,flush} from './crowd-rig.js'
import {SideView,thing} from './side-jobs-view.js'
const {sin,hypot}=Math
const dress=[[1,3,12,15],[3,8,14,15],[10,9,12,15],[4,6,13,14],[7,2,12,14],[5,9,14,15]],reach=170,most=4

export class MissionView{
  constructor(world,c,missions){
    this.c=c;this.missions=missions;this.clock=0
    this.root=group(world.scene);this.root.name='side missions';this.o=new T.Object3D()
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this.flags=missions.spots.map(({from})=>this.flag(from,'#f26a1b',1.75));this.goal=null
    this.folk=batch(this.root,most,true,1,palette)
  }
  // Bamboo and a pennant, as the resort marks things.
  flag(p,color,tall){
    const x=p.x+.75*p.side,y=this.c.heightAt(x,p.d),b=new Parts().bar('#d9b45a',.018,[0,-.1,0],[0,tall,0]).block(color,.19,tall-.15,0,.36,.24,.012)
    const m=put(this.root,b.geo(),this.mat);m.position.set(x,y,-p.d);return m
  }
  update(r,dt){
    const {missions,c}=this,on=missions.active
    this.clock+=dt
    if(on!==this.on){
      // Whoever was just helped stays where they are.
      this.met=on||this.on;this.on=on;for(const m of [this.goal,this.item])if(m){m.geometry.dispose();m.removeFromParent()}
      this.goal=this.item=null
      if(on?.m.clue){this.item=put(this.root,thing('ski'),this.mat);this.item.position.set(on.to.x,c.heightAt(on.to.x,on.to.d)+.05,-on.to.d);this.item.rotation.x=-.9}
      else if(on)this.goal=this.flag(on.to,'#2f6fd0',2.6)
    }
    this.folk.count=0
    const wave=[[-.27,.93,.17],[.36+.10*sin(this.clock*7),1.84,.14]],gap=p=>hypot(p.x-r.x,p.d-r.d)
    const people=missions.spots.flatMap((s,i)=>!on||s.m===on.m?[[s.from,i]]:[]),last=this.met
    if(last&&!last.m.clue)people.push([last.to,missions.list.indexOf(last.m)+3])
    people.filter(([p])=>gap(p)<reach).sort((a,b)=>gap(a[0])-gap(b[0])).slice(0,most)
      .forEach(([p,i])=>SideView.prototype.stand.call(this,p,dress[i%dress.length],r,gap(p)>9&&(!on||p===on.to)?wave:null))
    flush([this.folk])
    this.flags.forEach((f,i)=>{f.visible=!on&&gap(missions.spots[i].from)<400})
  }
  dispose(){disposeTree(this.root)}
}
