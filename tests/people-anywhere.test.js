// The crowd goes by what a run is, not by its number: on two made-up runs after the last and on a made-up mountain in the place of the last.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {expansion2} from '../src/expansion-2.js'
import {moreRuns} from '../src/more-runs.js'
import {hutDesigns} from '../src/expansion-huts.js'
import {makeCourse,mountains} from '../src/trails.js'
import {Crowd,folkAt,folkPlan,keepClear,place} from '../src/folk.js'
import {plantings} from '../src/forest.js'
import '../src/scenery.js'

const row=(level,g,half,k)=>({shape:'made up',level,g,roll:.2,half,bend:.2,f:[],sec:[[.1,'Here']],k})
// They come after whatever is there, and for one test only: all files run in one process, and the others count the mountains.
function added(run){
  const {all}=mountains[9],next=all.length,rows=moreRuns[9],{sites}=hutDesigns.vambril,last=expansion2.at(-1),old=last.rows,n=mountains.length-1,was=mountains[n]
  mountains[9].all=[...all,['Meadow',1500],['Gully',1900]];rows.push(row('green',.13,12,-1),row('itinerary',.37,10,2.55));sites.push([250,1],[310,-1])
  mountains[n]={...mountains[7],id:'made-up',name:'Made up',all:[['Low Road',1500],['High Road',1700]]};last.rows=[row('green',.13,12,-1),row('red',.28,13,1)]
  try{run(next,n)}finally{mountains[9].all=all;rows.length-=2;sites.length-=2;mountains[n]=was;last.rows=old}
}
const skiers=c=>folkPlan(c).list.filter(a=>a.type==='cruise')
// Standing about on the way down: neither patrol nor staff, nor the three friends at a lift.
const away=(a,c)=>a.type==='stand'&&a.look[0]<10&&a.hail===undefined&&a.d<c.length-60

test('a new green has its school and its beginners, a new itinerary a handful who know their way',()=>added(next=>{
  const green=makeCourse(9,next,{},'free'),wild=makeCourse(9,next+1,{},'free')
  assert.deepEqual([green.level,wild.level],['green','itinerary'])
  const people=skiers(green),slow=people.filter(a=>a.green)
  assert.ok(people.filter(a=>a.school&&a.scale<1).length>=15&&slow.length>people.length/3,`${slow.length} of ${people.length}`)
  assert.ok(skiers(wild).length<5&&skiers(wild).every(a=>!a.green&&!a.school))
  assert.ok(!folkPlan(wild).list.some(a=>away(a,wild)))
  for(const c of [green,wild]){
    const plan=folkPlan(c),crowd=new Crowd(new T.Group(),c)
    assert.ok(plan.waiting.length>3)
    for(let t=600;t<1500;t+=7.3)for(const a of plan.list){
      const o=place(plan,a,t,c)
      assert.ok(Number.isFinite(o.x+o.d+o.yaw+o.roll))
      if(o.show&&!o.off&&a.type==='cruise')assert.ok(Math.abs(o.x-c.center(o.d))<=1.01*c.half(o.d),`${c.name} ${a.i} at ${o.d|0}`)
    }
    for(const level of [0,1,2]){crowd.setDetail(level);crowd.update(640,c.length-60);crowd.draw(null)}
    assert.ok(crowd.drawn.some(n=>n))
    assert.ok(folkAt(c,640,0,c.length).length)
  }
}))
test('in a snowstorm few are at the open top of a mountain and nobody stands about there; an overcast day keeps nobody away',()=>added((_,peak)=>{
  for(const r of [0,1]){
    const storm=makeCourse(peak,r,{},'free'),fine=makeCourse(peak,r,{},'free');fine.m={...fine.m,weather:1,sky:'Clear',type:'sun'}
    const top=c=>{const plan=folkPlan(c);let n=0;for(let t=600;t<1200;t+=10)for(const a of plan.list){const o=place(plan,a,t,c);n+=o.show&&!o.off&&o.d<c.length/3}return n/60}
    assert.ok(top(storm)>0&&top(storm)<.45*top(fine),`${top(storm)} against ${top(fine)}`)
    // Snowfall by day, with children by the houses further down.
    const [snow,dull]=[true,false].map(snowing=>{const c=makeCourse(peak,r,{},'free');c.m={...c.m,sky:'Snowing',type:'snow',snowing};return c})
    assert.ok(!folkPlan(snow).list.some(a=>away(a,snow)&&snow.exposure(a.d)>.5))
    assert.equal(skiers(dull).length,skiers(fine).length)
  }
}))
// Last moved on purpose on 30 December 2026, when the lift stations came down onto flatter ground, and then to the snow.
test('rocks and trees stay where they are on the pistes there were before: what they keep clear of has not moved',()=>{
  // The third lift stands further down since its stations and queue were dug level into the snow, and people beside it moved too.
  assert.deepEqual([1,2,9].map(m=>Math.round(keepClear(makeCourse(m,0,{},'free')).spots.reduce((s,q)=>s+q.d,0))),[5766,10976,10580])
})
test('the forest planted piece by piece, as the people ask for it, is the one planted whole',()=>{
  const c=makeCourse(9,7,{},'free'),keep=keepClear(c),pieces=[]
  for(let d=-28;d<c.length+229;d+=90){
    const some=plantings(c,keep,d,d+1)
    assert.ok(some.every(t=>t.d>=d&&t.d<d+91.2))
    pieces.push(...some)
  }
  assert.ok(pieces.length>500)
  assert.deepEqual(pieces,plantings(c,keep))
})

test('Firnhallow has its own people, and they do not all wait at one lift',async()=>{
  const {firnhallow}=await import('../src/open-firnhallow.js'),{shape}=await import('../src/solids.js'),{folkAt,onHill}=await import('../src/folk.js')
  const c=firnhallow.openCourse(null,shape),all=folkAt(c,900,0,c.length+100,2,onHill).map(o=>[o.x,o.d])
  assert.ok(all.length>300,all.length+' people')
  for(const l of firnhallow.lifts){
    const near=all.filter(([x,d])=>Math.hypot(x-l.board[1],d-l.board[0])<60).length
    assert.ok(near<100,near+' people at '+l.name)
  }
})
