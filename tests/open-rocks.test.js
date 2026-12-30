import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3} from 'three'
import {boulder} from '../src/open-rocks.js'
import {Parts} from '../src/mesh.js'

test('a boulder has the place, size and marks that its plan gives it, with snow on top and at the foot, and a drift behind it beside a piste',()=>{
  for(const [r,shape,tone,tall] of [[.8,.1,.2,1],[1.5,.5,.9,1],[3.2,.93,.6,1],[2.3,.8,.4,2.1]]){
    const make=wind=>{const b=new Parts();boulder(b,40,6,-90,r,{shape,tone,axis:.7,tall},['#544c45','#a39582'],()=>5.5,wind);return b.parts}
    const a=make(),scale=[.79+.38*tone,(.53+.48*shape)*tall,1.03+.51*(1-shape)]
    assert.deepEqual(a[0].userData.stone,{x:40,y:6,z:-90,r,scale,tilt:.19*(shape-.5),axis:.7})
    assert.equal(a.length,tone>.54?2:1)
    assert.equal(make({dx:.6,dz:.8}).filter(g=>g.userData.stone.lid).length,r>1.1?1:0)
    const p=new Box3().setFromBufferAttribute(a[0].attributes.position)
    // Never larger than what the skier hits, and not much smaller.
    assert.ok(p.max.y-6>.6*r*scale[1]&&p.max.y-6<1.1*r*scale[1],'height '+(p.max.y-6)/r/scale[1])
    const wide=Math.max(p.max.x-40,40-p.min.x,p.max.z+90,-90-p.min.z)
    assert.ok(wide>.55*r*scale[0]&&wide<1.1*r*Math.max(scale[0],scale[2]),'width '+wide/r)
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
test('a stone on a wall has no drift: it would hang down the rock as a white strip',()=>{
  const lids=k=>{const b=new Parts();boulder(b,40,6,-90,2,{shape:.6,tone:.2,axis:.4},['#544c45','#a39582'],(x,z)=>5.5+k*(x-40),{dx:.6,dz:.8});return b.parts.filter(g=>g.userData.stone.lid).length}
  assert.equal(lids(.3),1);assert.equal(lids(1.6),0)
})
test('the ice towers beside a piste are no taller than what the skier hits, blue in the cracks and white on top',async()=>{
  const {drawBeside,things}=await import('../src/beside.js')
  for(let k=0;k<6;k++){
    const b=new Parts();drawBeside(b,{kind:'serac',x:7*k,d:50,a:.3,size:1},()=>0)
    const {position:p,normal:n,color:c}=b.parts[0].attributes;let top=0,blue=0,white=0
    for(let i=0;i<p.count;i++){top=Math.max(top,p.getY(i));blue=Math.max(blue,c.getZ(i)-c.getX(i));if(n.getY(i)>.85)white=Math.max(white,c.getX(i))}
    assert.ok(top<things.serac[4]+.4&&top>2.4,'height '+top);assert.ok(blue>.2&&white>.8,blue+' '+white)
  }
})
test('the shader finds the stones of a section, and nothing else, by their mark',async()=>{
  const {bake}=await import('../src/scenery.js'),{Group}=await import('three'),b=new Parts(),q={g:new Group()}
  b.block('#6b4a33',0,0,0,1,1,1);const post=b.parts[0].attributes.position.count
  boulder(b,40,6,-90,2,{shape:.6,tone:.2,axis:.4},['#544c45','#a39582'],()=>5.5,{dx:.6,dz:.8})
  const stone=b.parts[1].attributes.position.count,count=b.parts.map(g=>g.attributes.position.count);bake(q,b,null)
  const mark=[...q.mesh.geometry.attributes.stoneMark.array]
  assert.equal(mark.length,count.reduce((a,b)=>a+b));assert.deepEqual([...new Set(mark.slice(0,post))],[0]);assert.deepEqual([...new Set(mark.slice(post,post+stone))],[1])
  assert.deepEqual([...new Set(mark.slice(post+stone))],[0],'its drift is snow')
})
