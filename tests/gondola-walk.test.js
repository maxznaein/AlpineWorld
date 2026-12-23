import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {bootWalk,distance} from '../src/gondola-walk.js'
import {createRoamGondola,roamGates} from '../src/roam-gondola.js'
import {stationWalker} from '../src/gondola-walk-rider.js'
import {Rider,defaultBoard,defaultSkier} from '../src/rider.js'
import {hud} from '../src/ui.js'

function route(c){
  const stops=roamGates(c),r={...stops.lower.piste,speed:3,yaw:c.direction(stops.lower.piste.d)}
  return {stops,r,trip:createRoamGondola(c,stops,r,12)}
}
test('a boot stays planted in world space while the other reaches the next rendered stair',()=>{
  const c=makeCourse(0,0,{},'free'),{stops}=route(c)
  for(const [st,ascend] of [[stops.lower,true],[stops.upper,false]]){
    const {snow,treads,lip}=st.stairs
    const marks=[snow,...treads,lip,st.platform]
    if(!ascend)marks.reverse()
    const gait=bootWalk(marks[0],marks.slice(1,-1),marks.at(-1))
    assert.ok(distance(gait.at(0),marks[0])<1e-9)
    assert.ok(distance(gait.at(gait.duration),marks.at(-1))<1e-9)
    for(const p of treads){
      const i=gait.marks.indexOf(p)
      assert.ok(i>0)
      const s=i%2?1:0
      const held=gait.at((i+.08)*.31).feet[s]
      for(let t=.14;t<.99;t+=.077){
        const f=gait.at((i+t)*.31).feet[s]
        assert.deepEqual(f,held)
        assert.equal(f.y,p.y)
      }
    }
  }
})

test('real cabin approach, unclip, carry, mirrored exit and click-in do not create gaps',()=>{
  for(const [n,m] of mountains.entries()){
    const c=makeCourse(n,m.all.length-1,{},'free'),{stops,trip,r}=route(c)
    const collect=(at,from,to)=>{
      const all=new Set()
      let last=at(from)
      for(let t=from+.022;t<to;t+=.022){
        const p=at(t)
        assert.ok(distance(last,p)<.50,m.name+': '+trip.pose)
        all.add(trip.pose)
        if(trip.pose==='walk')assert.ok(p.carry===1&&p.speed===0&&p.feet.length===2)
        last=p
      }
      return {all,last}
    }
    assert.ok(distance(trip.lowerAt(12),r)<1e-9)
    const approach=collect(trip.lowerAt,12,trip.board+.023)
    assert.ok(['unclip','walk','wait','board'].every(k=>approach.all.has(k)))
    assert.equal(trip.phase,'riding')
    trip.startExit()
    const summit=collect(trip.upperAt,trip.arrival,trip.arrival+22)
    assert.ok(['exit','walk','click','glide'].every(k=>summit.all.has(k)))
    assert.equal(trip.phase,'done');assert.equal(trip.release,1)
    assert.ok(distance(summit.last,stops.upper.piste)<1e-9)
  }
})

test('one skip leaves the existing cabin reservation in place, then starts the same descent and ride setup',()=>{
  const c=makeCourse(0,0,{},'free'),{stops,trip}=route(c)
  const board=trip.board,cabin=trip.cabin,arrival=trip.arrival
  assert.equal(trip.skip(12.26),true)
  assert.ok(distance(trip.lowerAt(12.27),stops.lower.platform)<1e-9)
  assert.equal(trip.skip(12.28),false)
  assert.deepEqual([trip.board,trip.cabin,trip.arrival],[board,cabin,arrival])
  trip.startExit();assert.equal(trip.skip(arrival+.42),true)
  trip.upperAt(arrival+24)
  assert.equal(trip.phase,'done')
  assert.match(hud(c,false,{}, {label:'Morning'}),/data-do="roam-walk-skip"/)
  assert.doesNotMatch(hud(c,false,{}),/roam-walk-skip/)
})

test('the actual skinned skier and snowboarder can detach the right kit and restore it without leaving hidden gear',()=>{
  const c=makeCourse(0,0,{},'free'),{stops}=route(c),{snow,treads,lip}=stops.lower.stairs
  const gait=bootWalk(snow,[...treads,lip],stops.lower.platform)
  for(const isBoard of [false,true]){
    const hero=new Rider(new T.Group(),isBoard,isBoard?defaultBoard:defaultSkier)
    const gear=isBoard?[hero.boardBase.children.find(o=>o.isMesh)]:hero.parts.map(p=>p.base.userData.ski)
    const parents=gear.map(m=>m.parent),walker=stationWalker(hero)
    for(let n=0;n<=10;n++){
      walker.pose(gait.at(n*gait.duration/10),'walk')
      for(const m of gear){
        assert.equal(m.parent,hero.spinGroup)
        assert.ok(m.position.toArray().every(Number.isFinite))
      }
      for(const k of hero.parts){
        assert.ok(k.ankle.toArray().every(Number.isFinite))
        assert.ok(k.leg.every(g=>g.quaternion.toArray().every(Number.isFinite)))
      }
    }
    walker.rest()
    gear.forEach((m,i)=>assert.equal(m.parent,parents[i]))
    hero.dispose()
  }
})
