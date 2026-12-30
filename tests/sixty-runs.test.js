// Five more pistes a mountain (more-runs.js, routes 7 to 11). The 84 before them stay number for number what v52
// built; each of the 60 is the colour its steepness earns, can be ridden to the lift on skis and on a board, has
// nothing standing in it, is like no other piste, and lets a slow rider out of every side line.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {makeCourse,mountains,soloRun,reach} from '../src/trails.js'
import {validCourse} from '../src/config.js'
import {moreRuns} from '../src/more-runs.js'
import {liftPlan} from '../src/lift-plan.js'
import {apart,carries,getsDown,glides,honest,letsOut,measured,nothingIn,plain} from './piste-checks.js'

const each=f=>moreRuns.forEach((m,n)=>{for(let r=7;r<12;r++)f(n,r)})
const free=new Map()
const course=(n,r)=>{const k=n+'-'+r;if(!free.has(k))free.set(k,makeCourse(n,r,{},'free'));return free.get(k)}

// Heights, gates and trees of one piste in every mode that has its own, to a millionth of a metre.
// Out of a rider's reach it is the snow before the lift's stations were dug into it.
function print(n,r){
  const h=createHash('sha1')
  for(const mode of ['free','race','downhill','park','glade','bumps']){
    const c=makeCourse(n,r,{},mode)
    h.update(JSON.stringify([c.name,c.level,c.length,c.drop,c.sections,c.gates,c.trees,c.moguls],(k,v)=>typeof v==='number'?+v.toFixed(6):v))
    for(let d=-20;d<c.length+40;d+=17.3)for(const x of [-60,-24,-11,-3,0,5,14,33,70])h.update((Math.abs(x-c.center(d))>c.half(d)+reach?c.heightAt.bare:c.heightAt)(x,d).toFixed(6)+' ')
  }
  return h.digest('hex').slice(0,12)
}

test('the first 84 pistes are number for number the ones of v52',()=>{
  const v52=JSON.parse(readFileSync(new URL('./fixtures/first-84.json',import.meta.url)))
  assert.equal(Object.keys(v52).length,84)
  for(const [id,want] of Object.entries(v52))assert.equal(print(...id.split('-').map(Number)),want,id)
})

test('every mountain gains a green, two blues, a red and a black or an itinerary, for solo play only',()=>{
  assert.equal(moreRuns.length,12)
  const names=new Set(mountains.flatMap(m=>m.all.map(([name])=>name)))
  assert.equal(names.size,192)
  each((n,r)=>{
    const c=course(n,r),want=['green','blue','blue','red',r===11&&c.itinerary?'itinerary':'black'][r-7]
    assert.equal(c.name,mountains[n].all[r][0]);assert.equal(c.level,want,c.name)
    assert.ok(soloRun(r,n)&&!validCourse(n+'-'+r),c.name)
    assert.equal(c.sections.length,3)
    c.sections.reduce((last,s)=>(assert.ok(s.d>last+20&&s.d<c.length-90,c.name+' '+s.name),s.d),110)
    // Down to a lift that fits the hill.
    assert.ok(c.lift.M.d>c.lift.T.d&&!liftPlan(c).why.includes('nothing else fits'),c.name+' lift')
  })
})

test('each of the 60 is the colour its steepness earns, and no green or blue hides a drop',()=>{
  each((n,r)=>honest(course(n,r)))
})

test('nothing stands in any of the 60',()=>{
  each((n,r)=>nothingIn(course(n,r)))
})

test('the test rider gets down every one of the 60 on skis and on a board',()=>{
  each((n,r)=>{
    for(const c of [course(n,r),makeCourse(n,r,{},'race')])for(const board of [false,true])getsDown(c,board)
  })
})

test('a slow rider gets out of every side line',()=>{
  let lines=0
  each((n,r)=>{letsOut(course(n,r));lines+=course(n,r).identity.lines.length})
  assert.ok(lines>150,lines+' side lines')
})

test('a careful rider glides over every flat of a green or a blue without a push',()=>each((n,r)=>glides(course(n,r))))

test('no side line throws a rider who links turns off a green or a blue, and the snow is drawn where it is ridden',()=>{
  each((n,r)=>carries(course(n,r)))
})

test('no piste of the 60 is close to any other, and none is among the ten plainest',()=>{
  const all=measured(mountains.flatMap((m,n)=>m.all.map((_,r)=>r>6?course(n,r):makeCourse(n,r,{},'free'))))
  for(const p of all)if(p.r>6&&p.n<12)for(const q of all)if(q!==p)assert.ok(apart(p,q)>=1,`${p.name} and ${q.name} are ${apart(p,q).toFixed(2)} apart`)
  for(const p of [...all].sort((a,b)=>plain(a)-plain(b)).slice(0,10))assert.ok(p.r<7||p.n>11,p.name+' is one of the plainest')
})
