import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {cabinInside,cabinLeaf,cabinLining} from '../src/cabin-inside.js'
import {makeCourse} from '../src/trails.js'

const rider=board=>({board,colors:{pants:'#373b45',deck:'#ff9900'}})
test('the cabin from inside fits the cabin, leaves the eye free and stays light',()=>{
  for(const board of [false,true]){
    const g=cabinInside(rider(board)),p=g.attributes.position,eye=new T.Vector3(-.3,-1.78,.46),v=new T.Vector3()
    for(const [k,a] of Object.entries(g.attributes))assert.ok(a.array.every(Number.isFinite),k)
    let near=9
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);near=Math.min(near,v.distanceTo(eye))
      if(v.y<-1.25&&v.x>-.97)assert.ok(Math.abs(v.x)<1&&Math.abs(v.z)<1&&v.y>-3.2,'inside its walls: '+v.toArray())
    }
    for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i)+.66)<.2&&p.getX(i)<-.95&&p.getX(i)>-.965&&p.getY(i)>-2.5&&p.getY(i)<-1.6)assert.fail('the rack stays outside the glass')
    assert.ok(near>.3,'nothing in the face: '+near)
    assert.ok(g.index.count/3<16000,'triangles '+g.index.count/3)
  }
  assert.ok(cabinLeaf('#ef3617').index.count>0)
})
test('no snow settles on the seats: the lining changes the one line it means to',()=>{
  const c=makeCourse(0,3,{},'free'),s={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader}
  cabinLining(c).onBeforeCompile(s)
  assert.ok(s.vertexShader.includes('min(normal.y,.3)'))
})
