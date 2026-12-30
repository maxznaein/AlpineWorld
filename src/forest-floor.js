// The bare wood of the open mountains near the rider: trunks that fell last autumn, half under the snow (art/fallen-log.py),
// and the larches and dead snags that stand (art/bare-trees.py).
import * as T from 'three'
import {smooth} from './trails.js'
import {fallen} from './open-ground.js'
import {LOG} from './fallen-log-mesh.js'
import {BARE} from './bare-trees-mesh.js'
// What Blender made: corners, normals and shade, bark first and then snow.
function baked(m,step,snow,bark){
  const read=(k,Kind)=>new Kind(Uint8Array.from(atob(m[k]),q=>q.charCodeAt(0)).buffer),g=new T.BufferGeometry()
  const shade=read('shade',Uint8Array),color=new Float32Array(3*shade.length)
  shade.forEach((v,i)=>(i<snow?bark:[.84,.89,.98]).forEach((c,k)=>color[3*i+k]=c*(.3+.7*v/255)))
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(read('position',Int16Array),v=>v*step),3))
  g.setAttribute('normal',new T.BufferAttribute(Float32Array.from(read('normal',Int8Array),v=>v/127),3))
  g.setAttribute('color',new T.BufferAttribute(color,3))
  if(m.uv)g.setAttribute('uv',new T.BufferAttribute(read('uv',Uint16Array),2,true)).setIndex(new T.BufferAttribute(read('index',Uint16Array),1))
  return g
}
export function fallenBy(t,c){
  const l=fallen(t,c)
  if(!l)return null
  const {x,d,size,u,v}=l,along=new T.Vector3(2*u,l.along,-2*v).normalize(),over=new T.Vector3(-2*v,l.over,-2*u).normalize()
  const up=over.cross(along).normalize()
  if(up.y<0)up.negate()
  return new T.Matrix4().makeBasis(along,up,along.clone().cross(up)).scale(new T.Vector3(size,size,size)).setPosition(x,c.heightAt(x,d)-.07*size,-d)
}
export class FallenTrunks{
  constructor(root,map=null,limit=40){
    this.mesh=new T.InstancedMesh(baked(LOG,LOG.step,LOG.snow,[1,1,1]),new T.MeshLambertMaterial({vertexColors:true,map}),limit)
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
// Room for the thickest stand of larches there is, 59 on Firnhallow (tests/forest-floor.test.js).
// Larches and snags with real boughs, in place of their pictures (tree-cards.js `crowned`). They sway in the wind of the forest's bark.
export class BareTrees{
  constructor(root,material,limit=72){
    this.kinds=BARE.trees.map((m,i)=>{
      const g=baked(m,BARE.step,m.snow,i?[.15,.125,.105]:[.105,.078,.062])
      g.setAttribute('open',new T.InstancedBufferAttribute(new Float32Array(limit),1))
      const o=new T.InstancedMesh(g,material,limit)
      o.castShadow=o.receiveShadow=true;o.frustumCulled=false;o.renderOrder=3;o.count=0;root.add(o)
      return o
    })
    this.pivot=new T.Object3D()
  }
  clear(){for(const o of this.kinds)o.count=0}
  add(t,snag){
    const o=this.kinds[+snag],p=this.pivot
    if(o.count>=o.instanceMatrix.count)return
    if(!t.matrix){
      p.position.set(t.x,t.y,-t.d);p.scale.set(t.h*t.width,t.h,t.h*t.width);p.rotation.y=t.d*.39;p.updateMatrix();t.matrix=p.matrix.clone()
    }
    o.geometry.attributes.open.setX(o.count,t.e);o.setMatrixAt(o.count++,t.matrix)
  }
  done(){for(const o of this.kinds){o.visible=o.count>0;o.instanceMatrix.needsUpdate=o.geometry.attributes.open.needsUpdate=true}}
}
