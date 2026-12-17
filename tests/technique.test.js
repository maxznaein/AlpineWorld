import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,step,still,stages as handling} from '../src/physics.js'
import {createTechnique,createTally,practice,levelFor,byAge,marks,stages,stageName,full,techniqueKey} from '../src/technique.js'

const store=(init={})=>{const m=new Map(Object.entries(init));return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),m}}
// A scripted rider making linked turns down the piste for a while.
function ride(tech,board=false,seconds=40,n=0,r=0,input=t=>({steer:Math.sin(t*1.5)>0?.8:-.8})){
  const c=makeCourse(n,r,null,'free'),rider=spawn(c,board),tally=createTally()
  if(tech!=null)rider.tech=tech
  let wedge=0,edge=0,slip=0,ticks=0
  for(let i=0;i<seconds/step&&!rider.ended;i++){
    tick(rider,c,{...still(),...input(rider.time)},step,true)
    tally.tick(rider)
    if(rider.time>5){wedge+=rider.wedge||0;edge=Math.max(edge,Math.abs(rider.edge));slip+=rider.slip;ticks++}
  }
  return {rider,stats:tally.stats(rider),wedge:wedge/ticks,edge,slip:slip/ticks}
}

test('There are five stages for each sport, with a name and a line of teaching, and physics covers the four below the top',()=>{
  for(const k of ['ski','board']){
    assert.equal(stages[k].length,5)
    assert.equal(handling[k].length,4)
    for(const [name,text] of stages[k]){assert.ok(name.length>3&&name.length<20);assert.ok(text.length>30&&text.length<160)}
    assert.equal(new Set(stages[k].map(s=>s[0])).size,5)
    // Each stage holds more edge and answers no slower than the one before.
    for(let i=1;i<4;i++){assert.ok(handling[k][i][0]>handling[k][i-1][0]);assert.ok(handling[k][i][1]>=handling[k][i-1][1])}
  }
  assert.equal(stageName(false,0),'Snowplough')
  assert.equal(stageName(false,3),'Carving')
  assert.equal(stageName(true,0),'Side slip')
  assert.equal(stageName(false,99),stageName(false,full))
})

test('A rider with no technique set, or with all of it, rides exactly as before',()=>{
  const a=ride(null),b=ride(full)
  assert.equal(a.rider.d,b.rider.d)
  assert.equal(a.rider.x,b.rider.x)
  assert.equal(a.rider.speed,b.rider.speed)
  assert.ok(!('wedge' in a.rider))
})

test('Each stage is faster down the same piste than the one before, and the plough is slow',()=>{
  for(const board of [false,true]){
    const far=[0,1,2,3,4].map(t=>ride(t,board,40))
    for(let i=1;i<5;i++)assert.ok(far[i].rider.d>far[i-1].rider.d,`${board?'board':'ski'} stage ${i}: ${far[i].rider.d.toFixed(0)} m against ${far[i-1].rider.d.toFixed(0)} m`)
    assert.ok(far[0].rider.top*3.6<40,'the first stage stays under 40 km/h on a green: '+(far[0].rider.top*3.6).toFixed(0))
    assert.ok(far[0].rider.top*3.6>12,'and still gets down it')
    assert.ok(far[4].rider.top>far[0].rider.top*1.4)
  }
})

test('A snowplough is held all the way, a plough turn opens only in the turn, and parallel skis never plough',()=>{
  const plough=ride(0),stem=ride(1),straight=ride(1,false,30,0,0,()=>({steer:0})),parallel=ride(2),carve=ride(3)
  assert.ok(plough.wedge>.9,'held: '+plough.wedge.toFixed(2))
  assert.ok(stem.wedge>.3&&stem.wedge<plough.wedge)
  assert.ok(straight.wedge<stem.wedge-.15,'running straight the skis come together')
  assert.equal(parallel.wedge,0)
  // Edge angle grows with the stages, and a parallel turn skids more than a carved one.
  assert.ok(plough.edge<parallel.edge&&parallel.edge<carve.edge)
  assert.ok(parallel.slip>carve.slip)
})

test('A beginner cannot tuck, and a tuck gets lower with the stages',()=>{
  const low=t=>ride(t,false,25,0,0,()=>({steer:0,tuck:true})).rider.tuck
  assert.equal(low(0),0)
  assert.ok(low(1)>.2&&low(1)<low(2)&&low(2)<low(3))
  assert.ok(low(3)>.95)
})

test('Every stage gets a rider to the bottom of a green and a black without being told to brake',()=>{
  for(const [n,r] of [[0,4],[0,2],[4,2]])for(const board of [false,true]){
    const c=makeCourse(n,r,null,'free'),rider=spawn(c,board)
    rider.tech=0
    for(let i=0;i<900/step&&!rider.ended;i++)tick(rider,c,{...still(),steer:Math.sin(rider.time*.9)>0?.6:-.6},step,true)
    assert.ok(rider.ended,`${board?'board':'ski'} on ${n},${r} stopped at ${rider.d.toFixed(0)} of ${c.length.toFixed(0)} m`)
    assert.equal(rider.falls,0)
  }
})

test('Practice is counted from linked turns, distance and a finished run, and a fall takes some back',()=>{
  assert.equal(practice(),0)
  assert.equal(practice({distance:1500,turns:30,finished:true}),15+90+20+10)
  assert.equal(practice({distance:1500,turns:30,finished:true,falls:2}),15+90+20-10)
  assert.equal(practice({distance:1500,turns:30}),105)
  assert.equal(practice({distance:1e9,turns:1e9,finished:true}),400)
  assert.equal(practice({distance:-5,turns:-5,falls:50}),0)
  const linked=ride(2,false,40),straight=ride(2,false,40,0,0,()=>({steer:0})),flutter=ride(2,false,40,0,0,t=>({steer:Math.sin(t*40)>0?1:-1}))
  assert.ok(linked.stats.turns>=15&&linked.stats.turns<=40,'turns '+linked.stats.turns)
  assert.equal(straight.stats.turns,0)
  assert.ok(flutter.stats.turns<linked.stats.turns,'wagging the stick is not turning')
  assert.ok(Math.abs(linked.stats.distance-linked.rider.d)<1)
})

test('Stages are reached at their marks, each sport on its own, and the count survives a reload',()=>{
  assert.deepEqual(marks.map(levelFor),[0,1,2,3,4])
  assert.equal(levelFor(marks[1]-1),0)
  const s=store(),t=createTechnique(s)
  assert.equal(t.level(false),0)
  assert.equal(t.view(false).name,'Snowplough')
  assert.equal(t.view(false).next.name,'Plough turns')
  assert.equal(t.view(false).next.left,marks[1])
  const run={distance:1500,turns:30,finished:true}
  const one=t.earn(false,run)
  assert.equal(one.gained,135)
  assert.ok(!one.up)
  assert.ok(one.next.part>.5&&one.next.part<.6)
  const two=t.earn(false,run)
  assert.ok(two.up)
  assert.equal(two.name,'Plough turns')
  assert.equal(t.level(true),0,'the board is learned separately')
  const again=createTechnique(s)
  assert.equal(again.level(false),1)
  assert.equal(again.view(false).points,270)
  // A count of runs to each stage that a person would put up with.
  const fresh=createTechnique(store());let runs=0,at=[]
  while(fresh.level(false)<full&&runs<200){const before=fresh.level(false);fresh.earn(false,run);runs++;if(fresh.level(false)>before)at.push(runs)}
  assert.deepEqual(at,[2,6,12,23])
  assert.equal(fresh.view(false).next,null)
})

test('What the story has taught is kept, never taken away, and a damaged save starts again',()=>{
  assert.deepEqual([5,6,7,8,12,13,14,15,22].map(byAge),[0,0,1,2,2,3,3,4,4])
  const t=createTechnique(store())
  assert.ok(t.atLeast(false,2))
  assert.equal(t.level(false),2)
  assert.ok(!t.atLeast(false,1))
  assert.equal(t.level(false),2)
  t.atLeast(false,99)
  assert.equal(t.level(false),full)
  for(const bad of ['{','null','[]','{"ski":"lots","board":-4}','{"ski":1e99}'])assert.ok(createTechnique(store({[techniqueKey]:bad})).level(false)>=0)
  assert.equal(createTechnique(store({[techniqueKey]:'{"ski":"lots","board":-4}'})).view(true).points,0)
  const broken={getItem(){throw new Error('no')},setItem(){throw new Error('no')}}
  const b=createTechnique(broken)
  assert.equal(b.earn(false,{distance:1000,turns:10,finished:true}).level,0)
})
