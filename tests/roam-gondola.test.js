import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {cabinAt,cabins} from '../src/gondola.js'
import {cabinDeck,roamGates,gondolaApproach,summitNear,createRoamGondola,nextRoamCabin} from '../src/roam-gondola.js'
import {hud,roamCabin} from '../src/ui.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d,a.y-b.y)
const ski=(p,v=0)=>({...p,speed:v,contact:true,down:0,yaw:0})

test('the real lower terminal can be reached safely from every piste; a crash, zoom-by or the race base cannot board',()=>{
  for(const [n,m] of mountains.entries())for(const [r] of m.all.entries()){
    const c=makeCourse(n,r,{},'free'),{line,lower,upper}=roamGates(c)
    assert.ok(lower.gate.d<c.length)
    assert.ok(upper.gate.d<lower.gate.d)
    assert.equal(gondolaApproach(c,ski(lower.piste,3),lower),'ready')
    assert.equal(gondolaApproach(c,ski(lower.piste,9),lower),'brake')
    assert.equal(gondolaApproach(c,{...ski(lower.piste),crash:{}},lower),'brake')
    assert.equal(gondolaApproach(c,{...ski(lower.piste),contact:false},lower),'brake')
    assert.equal(gondolaApproach(c,{...ski(lower.piste),x:c.center(lower.piste.d)},lower),'')
    assert.equal(gondolaApproach(c,{...ski(lower.piste),d:c.length},lower),'')
    assert.equal(summitNear(ski(upper.piste),upper),true)
    assert.equal(summitNear(ski(lower.piste),upper),false)
    assert.equal(lower.platform.y,line.stations[1].y+.045)
    assert.equal(upper.platform.y,line.stations[0].y+.045)
  }
})

test('queue selects a real existing cabin, boards only with open doors and unloads onto the other platform',()=>{
  const {line}=roamGates(makeCourse(0,1,{},'free'))
  for(const clock of [0,4,40,line.cycle-1,line.cycle+.8,line.cycle*7+14]){
    const ride=nextRoamCabin(line,clock)
    assert.ok(ride.cabin>=0&&ride.cabin<cabins)
    assert.ok(ride.board>=clock+1.12-1e-9)
    assert.ok(ride.board<=clock+1.12+line.interval+1e-9)
    assert.ok(ride.arrival>ride.board+line.rope)
    for(const [t,station] of [[ride.board-1.12,1],[ride.board,1],[ride.arrival,0]]){
      const q=cabinAt(line,t+ride.cabin*line.interval)
      assert.equal(q.station,station);assert.ok(q.doors>.98);assert.equal(q.v,.5)
    }
  }
})

test('no jump from snow to boarding, from boarding to the rope, or from arriving doors to skiing again',()=>{
  const c=makeCourse(0,0,{},'free'),g=roamGates(c),{line}=g,now=22
  const r=ski(g.lower.piste,2),trip=createRoamGondola(c,g,r,now)
  assert.ok(distance(r,trip.lowerAt(now))<1e-9)
  const dt=1/60
  let past=r
  for(let t=now;t<trip.board;t+=dt){
    const here=trip.lowerAt(t)
    assert.ok(distance(past,here)<.4,'lower platform continuity')
    past=here
  }
  const aboard=trip.lowerAt(trip.board)
  trip.rideAt(trip.board)
  const a=cabinAt(line,trip.tau),ap=line.at(a.s,a.l)
  assert.ok(distance(aboard,{...ap,y:a.y-cabinDeck})<1e-9)
  assert.equal(trip.phase,'riding')
  assert.ok(trip.rideAt(trip.arrival))
  const exit=trip.upperAt(trip.arrival),b=cabinAt(line,trip.tau),bp=line.at(b.s,b.l)
  assert.ok(distance(exit,{...bp,y:b.y-cabinDeck})<1e-9)
  past=exit
  for(let t=trip.arrival;t<trip.arrival+22;t+=dt){
    const here=trip.upperAt(t)
    assert.ok(distance(past,here)<.55,'summit platform continuity')
    past=here
  }
  assert.equal(trip.phase,'done')
  assert.ok(distance(past,g.upper.piste)<1e-9)
  assert.equal(past.speed,0)
})

test('boarding action is absent from normal Free Ride and untimed in Free Roam',()=>{
  const c=makeCourse(0,0,{},'free'),roam=hud(c,false,{}, {label:'Morning'})
  assert.match(roam,/data-do="roam-gondola"/)
  assert.match(roam,/id="roam-gondola-control" hidden/)
  assert.doesNotMatch(hud(c,false,{}),/roam-gondola|roam-trail/)
  assert.doesNotMatch(roamCabin(),/id="clock"|score|medals|Skip to top/)
})
