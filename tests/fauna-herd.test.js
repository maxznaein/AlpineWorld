import test from 'node:test'
import assert from 'node:assert/strict'
import {gatherHerd,fleeAt} from '../src/fauna-herd.js'
import {animalSites} from '../src/fauna-sites.js'
import {makeCourse} from '../src/trails.js'

const wild=(x,d,extra={})=>({kind:'ibex',x,d,dx:3.5,dd:3,phase:2.9,side:1,yaw:0,...extra})
test('pair keeps its slots, phase and distinct escape lanes; obstructed ground leaves the original solos unchanged',()=>{
  const a=wild(22,102),b=wild(-76,400,{phase:4,side:-1,dx:-3}),hare={kind:'hare',x:-42,d:260,phase:3}
  const all=[a,b,hare],old=structuredClone(all)
  gatherHerd(all,'ibex',()=>false);assert.deepEqual(all,old)
  let checked=0;gatherHerd(all,'ibex',(x,d,dx,dd,r)=>{checked++;return r===1.2&&d>a.d})
  assert.ok(checked>=2);assert.equal(all.length,3);assert.equal(a.herd,b.herd)
  assert.equal(b.phase,old[1].phase);assert.equal(a.x,old[0].x);assert.deepEqual(hare,old[2])
  for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){
    const gap=Math.hypot(a.x+a.dx*i/10-b.x-b.dx*j/10,a.d+a.dd*i/10-b.d-b.dd*j/10)
    assert.ok(gap>3.7)
  }
})
test('first visible grazer alerts its nearby partner a beat later, not distant, calm or riderless animals',()=>{
  const pair=[wild(0,0),wild(0,50)]
  gatherHerd(pair,'ibex',()=>true)
  const [a,b]=pair
  for(const near of [null,undefined,NaN,27])assert.equal(fleeAt(a,0,near),undefined)
  assert.equal(fleeAt(b,0,1,true),undefined);assert.equal(a.herd.at,undefined)
  // This time the second animal is the one the skier reaches first.
  assert.equal(fleeAt(b,4,18),4);assert.equal(fleeAt(a,4,17),undefined)
  assert.equal(fleeAt(a,4+a.herd.delay/2,24),undefined)
  assert.equal(fleeAt(a,4.9,28,true),undefined);assert.equal(fleeAt(a,4.9,40),undefined)
  assert.equal(fleeAt(a,4.9,28),4+a.herd.delay);assert.equal(fleeAt(a,10,28),undefined)
  assert.equal(fleeAt(a,10,20),10);assert.equal(fleeAt({kind:'hare'},6,18),undefined)
  assert.equal(fleeAt({kind:'hare'},6,16),6)
})
test('the seed keeps a natural pair wholly off the real mountain piste from first step to last',()=>{
  const c=makeCourse(0,0,{},'free'),sections=Array.from({length:Math.ceil(c.length/90)+1},(_,i)=>({d:i*90-28,rocks:[],chalets:[]}))
  // Open snow isolate: full scenery (boulders, forest and patrol) is covered by the site tests.
  let found=false
  for(let seed=0;seed<12&&!found;seed++){
    const course={...c,seed},sites=animalSites(course,sections),pair=sites.filter(s=>s.herd)
    if(!pair.length)continue
    assert.equal(pair.length,2);assert.ok(Math.hypot(pair[0].x-pair[1].x,pair[0].d-pair[1].d)<8)
    for(const s of pair)for(let k=0;k<=24;k++){const x=s.x+s.dx*k/24,d=s.d+s.dd*k/24;assert.ok(Math.abs(x-c.center(d))>c.half(d)+2)}
    found=true
  }
  assert.ok(found)
})
