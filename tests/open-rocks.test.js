import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3} from 'three'
import {boulder} from '../src/open-rocks.js'
import {boulder as plain} from '../src/scenery.js'
import {Parts} from '../src/mesh.js'

test('the rocks of the open mountains keep the place, size and marks of the plain ones, with snow on top and at the foot',()=>{
  for(const [r,shape,tone] of [[.8,.1,.2],[1.5,.5,.9],[3.2,.93,.6]]){
    const make=(f,...more)=>{const b=new Parts();f(b,40,6,-90,r,{shape,tone,axis:.7},['#544c45','#a39582'],...more);return b.parts.filter(g=>!g.userData.stone.lid)}
    const a=make(boulder,()=>5.5),b=make(plain,{dx:.6,dz:.8})
    assert.deepEqual(a.map(g=>g.userData.stone),b.map(g=>g.userData.stone))
    const size=g=>new Box3().setFromBufferAttribute(g.attributes.position)
    const [p,q]=[size(a[0]),size(b[0])]
    for(const k of ['x','y','z']){assert.ok(Math.abs(p.max[k]-q.max[k])<.55*r,k);if(k!=='y')assert.ok(Math.abs(p.min[k]-q.min[k])<.55*r,k)}
    const {position,normal,color}=a[0].attributes
    assert.ok(color.array.every(v=>v>=0&&v<=1)&&normal.array.every(Number.isFinite))
    let top=0,side=1
    for(let i=0;i<position.count;i++){if(normal.getY(i)>.95)top=Math.max(top,color.getX(i));if(Math.abs(normal.getY(i))<.2&&position.getY(i)>5.9)side=Math.min(side,color.getX(i))}
    assert.ok(top>side+.3,'snow '+top+' stone '+side)
  }
})
