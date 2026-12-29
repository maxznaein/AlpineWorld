// What lies between the trees of the open mountains: trunks that fell last autumn, half under the snow (art/fallen-log.py).
import * as T from 'three'
import {smooth} from './trails.js'
import {LOG} from './fallen-log-mesh.js'
const {sin,cos,PI}=Math
const hash=(a,b)=>{const v=sin(a*41.3+b*17.9)*43758.5453;return v-Math.floor(v)}
function log(){
  const read=(k,Kind)=>new Kind(Uint8Array.from(atob(LOG[k]),q=>q.charCodeAt(0)).buffer),g=new T.BufferGeometry()
  const shade=read('shade',Uint8Array),snow=LOG.parts[1][0],color=new Float32Array(3*shade.length)
  shade.forEach((v,i)=>(i<snow?[.17,.12,.088]:[.84,.89,.98]).forEach((c,k)=>color[3*i+k]=c*(.3+.7*v/255)))
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(read('position',Int16Array),v=>v*LOG.step),3))
  g.setAttribute('normal',new T.BufferAttribute(Float32Array.from(read('normal',Int8Array),v=>v/127),3))
  g.setAttribute('color',new T.BufferAttribute(color,3))
  return g
}
// Where the trunk near this tree lies, or null: one tree in eleven has one at most, along the slope as it is and never near a piste.
export function fallenBy(t,c){
  if(hash(t.x,t.d)>.09||t.h<6)return null
  const a=hash(t.d,t.x)*2*PI,b=hash(t.x+3,t.d)*PI,x=t.x+2.6*cos(a),d=t.d+2.6*sin(a),size=.75+.5*hash(t.x,t.d+5),u=2*size*cos(b),v=2*size*sin(b)
  if([-1,0,1].some(s=>c.border(x+s*u,d+s*v)<4))return null
  const y=c.heightAt(x,d),along=new T.Vector3(2*u,c.heightAt(x+u,d+v)-c.heightAt(x-u,d-v),-2*v).normalize()
  const over=new T.Vector3(-2*v,c.heightAt(x-v,d+u)-c.heightAt(x+v,d-u),-2*u).normalize(),up=over.clone().cross(along).normalize()
  if(up.y<0)up.negate()
  // It would have rolled off a steeper place.
  if(up.y<.72)return null
  return new T.Matrix4().makeBasis(along,up,along.clone().cross(up)).scale(new T.Vector3(size,size,size)).setPosition(x,y-.07*size,-d)
}
export class FallenTrunks{
  constructor(root,limit=40){
    this.mesh=new T.InstancedMesh(log(),new T.MeshLambertMaterial({vertexColors:true}),limit)
    this.mesh.castShadow=this.mesh.receiveShadow=true;this.mesh.frustumCulled=false;this.mesh.count=0
    this.grow=new T.Matrix4();this.scale=new T.Vector3();root.add(this.mesh)
  }
  // From the snow up over the last metres of sight, so that none jumps out.
  add(t,c,gap,ahead){
    const at=t.fallen===undefined?t.fallen=fallenBy(t,c):t.fallen,{mesh}=this,k=smooth(ahead,ahead-14,gap)
    if(!at||k<=0||mesh.count>=mesh.instanceMatrix.count)return
    mesh.setMatrixAt(mesh.count++,this.grow.copy(at).scale(this.scale.set(1,k,k)))
  }
  done(){this.mesh.visible=this.mesh.count>0;this.mesh.instanceMatrix.needsUpdate=true}
  dispose(){this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh.dispose()}
}
