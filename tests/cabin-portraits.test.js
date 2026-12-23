import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,PCFShadowMap,PCFSoftShadowMap} from 'three'
import {Parts} from '../src/mesh.js'
import {batch,person,flush,company} from '../src/crowd-rig.js'
import {SKI,HEAD,at} from '../src/crowd-pose.js'
import {cabinPassenger,seatPassenger,seatCrew} from '../src/cabin-passengers.js'
import {cabinShell,GondolaLift} from '../src/gondola-view.js'
import {makeCourse} from '../src/trails.js'

test('the exterior fleet keeps exactly its existing low-poly passengers and draw batches',()=>{
  for(const close of [false,true]){
    const g=cabinShell(close)
    assert.equal(g.index.count/3,close?2810:748)
    g.dispose()
  }
  for(let i=0;i<6;i++){
    const g=cabinPassenger(i,false)
    assert.equal(g.index.count/3,i%3===1?255:259)
    assert.equal(g.attributes.position.count,i%3===1?190:198)
    g.dispose()
  }
  const lift=new GondolaLift(new Group(),makeCourse())
  for(const level of [0,1,2]){
    lift.setDetail(level)
    assert.equal(lift.root.children.filter(m=>m.visible&&m.isMesh).length,level===0?2:5)
  }
  lift.dispose()
})

test('close art has a rounded helmet, cheek relief, glove knuckle ridges and bent garments with finite smooth normals',()=>{
  const signatures=new Set()
  for(let i=0;i<6;i++){
    const g=cabinPassenger(i,true),{position:p,normal:n,color:c}=g.attributes
    assert.ok(g.index.count/3<=2320)
    assert.equal(n.count,p.count);assert.equal(c.count,p.count)
    g.computeBoundingBox()
    assert.ok(g.boundingBox.max.y>1.33&&g.boundingBox.max.y<1.41)
    assert.ok(g.boundingBox.min.y>=0&&g.boundingBox.max.z<.67)
    const cheeks=[],helmet=[],cuffs=[],hips=[],knees=[],boot=[]
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j)
      assert.ok(Number.isFinite(n.getX(j)+n.getY(j)+n.getZ(j)+x+y+z))
      if(y>1.292&&Math.abs(x)<.13)helmet.push(y)
      if(y>1.13&&y<1.2&&Math.abs(x)<.11)cheeks.push(z)
      if(y>.542&&y<.60&&z>.34)cuffs.push(Math.abs(x))
      if(y>1&&y<1.06&&Math.abs(x)<.08&&z>.061)hips.push(z) // front of neck overlap
      if(y>.405&&y<.49&&Math.abs(x)<.215)knees.push(z)
      if(y<.04&&Math.abs(x)<.22)boot.push(z)
    }
    assert.ok(new Set(helmet).size>20&&Math.max(...helmet)-Math.min(...helmet)>.04)
    assert.ok(new Set(cheeks).size>32&&Math.max(...cheeks)-Math.min(...cheeks)>.12)
    assert.ok(cuffs.length>25&&hips.length>8)
    assert.ok(Math.max(...boot)>Math.max(...knees)+.045,'toes under the bent knees')
    signatures.add(Array.from(c.array.slice(0,90)).join(','))
    g.dispose()
  }
  assert.equal(signatures.size,6,'winter coat colors are genuinely distinct')
})

test('the four interior passengers share one shell geometry and fit the floor, aisle, roof and windows',()=>{
  const b=new Parts()
  for(const seat of [0,2,1,5])seatPassenger(b,seat,true)
  const g=b.geo();g.computeBoundingBox()
  const inCabin=g.boundingBox
  assert.ok(inCabin.min.y>=-3.07&&inCabin.min.y<=-3.055,'boots on the existing floor')
  assert.ok(inCabin.max.y<-1.59,'below the overhead rail and door top')
  assert.ok(inCabin.min.x>-.88&&inCabin.max.x<.88,'inside the window pillars')
  assert.ok(inCabin.min.z>-.84&&inCabin.max.z<.84,'no clipping through the backrests or panes')
  const p=g.attributes.position
  for(let i=0;i<p.count;i++)assert.ok(Math.abs(p.getZ(i))>.16,'knees and toes leave the centre aisle open')
  assert.ok(g.index.count/3<=9280,'upper bound for all four occupants, baked once')
  g.dispose()
})

test('on High and Ultra: the crowd\'s own people in the cabin, alive, in one draw without skis or shadow, and in the windows of the fleet',()=>{
  const root=new Group(),tick=seatCrew(root,[0,2,1,5]),near=root.children.find(m=>m.userData.crowd?.finest),{finest}=near.userData.crowd
  near.onBeforeRender({shadowMap:{enabled:true,type:PCFSoftShadowMap}})
  const seen=new Set(),row=finest.userData.crowd.bones.image.data
  for(let t=0;t<120;t+=3){
    tick(t)
    assert.deepEqual([near.count,finest.count],[0,4]);assert.ok(!finest.castShadow)
    for(const s of [-1,1])assert.equal(row[8*at(SKI,s)+5],-9)
    assert.ok(row.every(Number.isFinite))
    seen.add(row.slice(8*HEAD,8*HEAD+4).join())
  }
  assert.ok(seen.size>30&&company.now>0,'they look about')
  const plain=cabinShell(true),rich=cabinShell(true,true)
  assert.ok(rich.index.count/3<17000&&rich.attributes.cabinSlot.count===rich.attributes.position.count&&plain.index.count/3===2810)
  const g=new Parts();for(let i=0;i<6;i++)seatPassenger(g,i,false,true)
  const b=g.geo();b.computeBoundingBox()
  assert.ok(b.boundingBox.min.y>-3.07&&b.boundingBox.max.y<-1.59&&b.boundingBox.max.x<.88&&b.boundingBox.min.x>-.88&&b.boundingBox.max.z<.84&&b.boundingBox.min.z>-.84,'inside the cabin')
})
test('on the chairs everyone near is the finest on High and Ultra, in place of the near batch',()=>{
  const root=new Group(),near=batch(root,3,true,30,Array(16).fill('#ffffff')),far=()=>[near.count,near.userData.crowd.finest.count]
  const draw=type=>{near.onBeforeRender({shadowMap:{enabled:true,type}});near.count=0;for(let i=0;i<9;i++)person(near,new Matrix4(),[i,2,12,15],i*7,0,0,0);flush([near]);return far()}
  assert.deepEqual(draw(PCFSoftShadowMap),[0,9])
  assert.deepEqual(draw(PCFShadowMap),[9,0])
})
