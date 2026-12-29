// Draws the zipline (open-zipline.js): the yellow arch at the top, the cable, the frame at the end, and the seat a rider hangs in.
import * as T from 'three'
import {Parts,canvasTexture,group,put,disposeTree} from './mesh.js'
import {along,heading,long,zip} from './open-zipline.js'

// The cable is cut in this many pieces of 30 corners, to leave out the ones behind a rider.
const pieces=240
const yellow='#f7c52b',steel='#59636e',dark='#20262d'

// An arch over the snow at `p` that faces `head`, its feet on the ground on either side, and a board on top of it.
export function arch(root,mat,c,p,head,half,tall,color,name,ink=dark){
  const b=new Parts(),co=Math.cos(head),si=Math.sin(head),foot=u=>c.heightAt(p.x+u*co,p.d-u*si)-p.y-.4
  for(const u of [-half,half])b.bar(color,.11,[u,foot(u),0],[u,tall,0]).bar(steel,.05,[u,foot(u),1.7],[u,tall-.2,.05])
  b.bar(color,.11,[-half-.2,tall,0],[half+.2,tall,0])
  const m=put(root,b.geo(),mat);m.position.set(p.x,p.y,-p.d);m.rotation.y=-head
  if(name){
    const print=canvasTexture(512,96,ctx=>{
      ctx.fillStyle=color;ctx.fillRect(0,0,512,96);ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='bold 66px sans-serif';ctx.fillText(name,256,72)
    })
    put(m,new T.PlaneGeometry(4.2,.8),new T.MeshLambertMaterial({map:print,side:T.DoubleSide})).position.set(0,tall+.55,.02)
  }
  return m
}

export class ZiplineView{
  constructor(world,c,line){
    this.world=world;this.line=line
    this.root=group(world.scene);this.root.name='zipline'
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    const p=along(c,0),end=along(c,long),tall=4.7
    // High enough for the camera to follow the rider under it.
    const top=arch(this.root,this.mat,c,p,heading,zip.half,tall,yellow,'ZIPLINE')
    arch(this.root,this.mat,c,end,heading,2.6,zip.hang+.1,steel)
    this.hanger=put(top,new Parts().bar(dark,.05,[0,tall,0],[0,zip.hang,0]).geo(),this.mat)
    const points=[];for(let i=0;i<=48;i++){along(c,long*i/48,p);points.push(new T.Vector3(p.x,p.y+zip.hang,-p.d))}
    this.cable=put(this.root,new Parts().add(new T.TubeGeometry(new T.CatmullRomCurve3(points),pieces,.035,5),dark).geo(),this.mat)
    // Two wheels on the cable, the straps, and the sling under the thighs.
    const seat=new Parts().block(steel,0,zip.hang-.02,0,.09,.2,.42).bar(dark,.022,[0,zip.hang-.1,0],[0,1.75,.12])
      .bar(yellow,.03,[-.27,1.75,.12],[.27,1.75,.12]).block(yellow,0,.5,-.1,.5,.05,.36,.02)
    for(const u of [-.26,.26])seat.bar(dark,.018,[u,1.75,.12],[u,.5,.06]).bar(dark,.018,[u,1.75,.12],[u,.5,-.26])
    this.seat=put(this.root,seat.geo(),this.mat);this.seat.visible=false
  }
  update(r){
    const {seat,line}=this
    // What is behind the rider, and what the arch holds it by, would hang right in front of the camera.
    this.cable.geometry.setDrawRange(line.on?30*Math.floor(pieces*line.s/long):0,Infinity)
    this.hanger.visible=!line.on
    if(!(seat.visible=line.on&&this.world.cameraMode!=='eyes'))return
    seat.position.set(r.x,r.y,-r.d);seat.rotation.set(0,-r.yaw,r.bank,'YXZ')
  }
  dispose(){disposeTree(this.root)}
}
