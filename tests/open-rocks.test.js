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
test('on a steep slope the foot of a rock goes down into the snow all round',()=>{
  const b=new Parts(),ground=(x,z)=>6+.8*(z+90),r=3
  boulder(b,40,6-.75,-90,r,{shape:.6,tone:.2,axis:.4},['#544c45','#a39582'],ground)
  const p=b.parts[0].attributes.position,low=Array(8).fill(1e9)
  for(let i=0;i<p.count;i++){const x=p.getX(i)-40,z=p.getZ(i)+90;if(Math.hypot(x,z)>.8){const k=Math.floor((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*8)%8;low[k]=Math.min(low[k],p.getY(i)-ground(p.getX(i),p.getZ(i)))}}
  assert.ok(low.every(v=>v<0),low.map(v=>v.toFixed(2)).join(' '))
})
