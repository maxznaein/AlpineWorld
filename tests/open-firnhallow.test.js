// Firnhallow, the second open mountain (open-firnhallow.js): all that Tarnholt keeps, and what is its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import {firnhallow,openMountains} from '../src/open-firnhallow.js'
import {mountains} from '../src/trails.js'
import {shape,contact} from '../src/solids.js'
import {checks,mid} from './open-checks.js'
import {marks} from '../src/open-marks.js'
import * as T from 'three'
const {abs}=Math

const c=firnhallow.openCourse(null,shape),plan=c.plan(),{lines}=c
checks(c,{levels:[5,5,4,2],lifts:['button','chair','chair','chair','gondola'],end:95,starts:[[-690,900],[-600,2300],[380,1610],[600,60],[640,1000],[560,1800],[645,2150],[600,3000],[-380,1100],[-250,3700],[300,4200]]})

test('Firnhallow is a mountain of its own, with nothing of the others in its list',()=>{
  const other=[...mountains.flatMap(m=>[m.id,m.name,...m.all.map(p=>p[0])]),...openMountains[0].pistes.map(p=>p.name),...openMountains[0].finds.map(f=>f.name),...openMountains[0].lifts.map(l=>l.name)]
  for(const n of [firnhallow.id,firnhallow.name,...firnhallow.pistes.map(p=>p.name),...firnhallow.finds.map(f=>f.name),...firnhallow.lifts.map(l=>l.name)])assert.ok(!other.includes(n),n)
  assert.deepEqual(Object.keys(firnhallow),Object.keys(openMountains[0]))
})

test('the wild back side has no piste, no lift and no way back over the ridge but one, and comes out on a piste',()=>{
  const a=firnhallow.areas.find(a=>a.id==='back')
  for(const q of lines)for(let d=q.from;d<q.to;d+=4)assert.ok(mid(q,d)+q.half<a.x[0]||d<a.d[0]||d>a.d[1],q.name)
  for(const l of firnhallow.lifts)assert.ok(l.from[1]<a.x[0]&&l.to[1]<a.x[0],l.id)
  assert.ok(a.d[1]-a.d[0]>2000)
})

test('the icefall, the blue alley and the church stand clear of the pistes, with a way through between the blocks',()=>{
  const ice=plan.blocks.filter(b=>b.form==='serac');assert.ok(ice.length>50)
  for(const b of plan.blocks)for(const u of [-1,-.5,0,.5,1])for(const v of [-1,0,1]){
    const x=b.x+u*b.hx*Math.cos(b.a)+v*b.hz*Math.sin(b.a),d=b.d-v*b.hz*Math.cos(b.a)+u*b.hx*Math.sin(b.a)
    assert.ok(c.border(x,d)>2,`${b.form} at ${b.x.toFixed(0)}, ${b.d.toFixed(0)}`)
  }
  // Down through both with 1.6 m of room to either side: from a row of free places to the next, never more than half a metre across for each one down.
  for(const [from,to,x0,x1] of [[1165,1350,-470,-270],[1000,1145,520,640]]){
    let open=new Set()
    for(let d=from;d<to;d+=.5){
      c.follow({x:(x0+x1)/2,d,time:1})
      const near=c.solids.filter(o=>abs(o.d-d)<o.R+2),free=x=>near.every(o=>!contact(o,x,d,1.6)),next=new Set()
      for(let x=x0;x<x1;x+=.5)if(free(x)&&(d===from||[x-.5,x,x+.5].some(v=>open.has(v))))next.add(x)
      open=next;assert.ok(open.size,`no way through at ${d}`)
    }
  }
})

test('the ice that is drawn is the ice that stops you',()=>{
  const root=new T.Group();marks(root,plan.blocks,(x,z)=>c.heightAt(x,-z));let seen=0
  const ice=plan.blocks.filter(b=>b.form==='serac').map(shape)
  root.traverse(({geometry:g})=>{
    if(!g?.attributes.ice||g.attributes.position.getZ(0)<-1800)return
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),d=-p.getZ(i),h=p.getY(i)-c.heightAt(x,d)
      assert.ok(Number.isFinite(h))
      // Between a rider's boots and shoulders. A ski's width may show outside the box.
      if(g.attributes.ice.getX(i)&&h>.2&&h<1.6){seen++;assert.ok(ice.some(o=>abs(o.d-d)<12&&contact(o,x,d,.35)),`ice at ${x.toFixed(1)}, ${d.toFixed(1)} nobody runs into`)}
    }
  })
  assert.ok(seen>2000)
})
