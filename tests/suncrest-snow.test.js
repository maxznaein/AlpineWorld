import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {snowFeel,spawn,still,step,tick} from '../src/physics.js'
import {ride,shots} from '../src/audio-mix.js'

const free=makeCourse(0,0,{},'free')
const at=(c,d,f)=>c.center(d)+f*c.half(d)
test('only the current Suncrest Free Ride strip gets new snow handling',()=>{
  const x=at(free,301,0)
  assert.equal(snowFeel(free,x,200),null)
  assert.equal(snowFeel(free,x,390),null)
  for(const c of [makeCourse(0,0,{},'race'),makeCourse(0,0,{},'park'),makeCourse(1,0,{},'free'),makeCourse(0,1,{},'free'),makeCourse(0,0,{},'free',null,1),{...free,park:true}])
    assert.equal(snowFeel(c,x,301),null)
  assert.equal(snowFeel(free,x,301,{form:.9}),null)
  assert.ok(snowFeel(free,x,301).groomed>.9)
  assert.ok(snowFeel(free,at(free,301,-.50),301).ice>.9)
  assert.ok(snowFeel(free,at(free,301,.97),301).soft>.9)
})
test('groomer, ice and soft edge sound distinct on the same ride state',()=>{
  const d=301,r={speed:17,contact:true,edge:.35,load:1.3,carve:.45,slip:.1}
  const [g,i,s]=[0,-.5,.99].map(f=>ride({...r,snowFeel:snowFeel(free,at(free,d,f),d)}))
  assert.ok(g.hiss[0]>i.hiss[0]&&g.hiss[0]>s.hiss[0])
  assert.ok(i.ice[0]>g.ice[0]&&i.chatter>g.chatter)
  assert.ok(s.hush[0]>g.hush[0]&&s.hush[1]<g.hush[1])
  assert.equal(shots('snow-puff',1)[0][1],'lowpass')
})
test('soft edge adds drag and puffs once on entry without changing terrain',()=>{
  const c={...free,heightAt:()=>0,center:()=>0,half:()=>10,surface:(x,d,o)=>Object.assign(o,{ice:0,soft:0,grip:1,glide:1,wet:0,crust:0}),trees:[],rolls:[]}
  const control={...c,line:1}
  const run=c=>{
    const r=spawn(c),out=[],u=still()
    Object.assign(r,{d:298,x:9.9,speed:18,time:2})
    for(let i=0;i<24;i++)tick(r,c,u,step,true,(n)=>out.push(n))
    return {r,out}
  }
  const a=run(c),b=run(control)
  assert.ok(a.r.speed<b.r.speed)
  assert.equal(a.r.soft,b.r.soft)
  assert.equal(a.r.ground,b.r.ground)
  assert.equal(a.out.filter(e=>e==='snow-puff').length,1)
  assert.equal(b.out.filter(e=>e==='snow-puff').length,0)
})
