import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {body} from '../src/crowd-body.js'

test('the straps of a pack lie on the front of the coat: neither in it nor off it',()=>{
  // The edges are turned into the coat.
  for(const level of [1,2]){
    const g=body(0,level),{position:p,joint}=g.attributes,ix=[...g.index.array],only=zone=>ix.filter((_,i)=>joint.getX(ix[i-i%3])===zone&&!joint.getZ(ix[i-i%3])===(zone===7))
    const coat=new T.BufferGeometry().setAttribute('position',p).setIndex(only(1)),mesh=new T.Mesh(coat,new T.MeshBasicMaterial({side:T.DoubleSide})),ray=new T.Raycaster(),straps=only(7),at=new T.Vector3(),v=new T.Vector3(),gaps=[]
    for(let i=0;i<straps.length;i+=3){
      at.set(0,0,0);for(let k=0;k<3;k++)at.add(v.fromBufferAttribute(p,straps[i+k]).divideScalar(3))
      if(at.z<.06||at.y<.2||at.y>.46)continue
      ray.set(v.set(at.x,at.y,1),new T.Vector3(0,0,-1));const hit=ray.intersectObject(mesh)[0]
      if(hit)gaps.push(at.z-hit.point.z)
    }
    assert.ok(gaps.length>20&&Math.min(...gaps)>-.01&&Math.max(...gaps)<.03,`${level}: ${gaps.length} ${Math.min(...gaps)} ${Math.max(...gaps)}`)
  }
})
