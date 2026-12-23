import test from 'node:test'
import assert from 'node:assert/strict'
import {animalSites} from '../src/fauna-sites.js'
import {makeCourse} from '../src/trails.js'

const fixture=(seed=5,country='Switzerland')=>{
  const c={seed,length:1100,m:{country},center:d=>4*Math.sin(d/45),half:d=>12+Math.cos(d/39),heightAt:(x,d)=>-d*.2}
  const sections=Array.from({length:14},(_,i)=>({d:i*90-28,rocks:[{x:24,d:i*90+5,r:1.7}],chalets:[]}))
  const hut={x:28,y:5,d:40,scale:1,yaw:0}
  sections[0].chalets.push(hut)
  const patrol={type:'stand',prop:9,x:-24,d:90,yaw:.25,bed:[1.05,0,0]}
  return {c,sections,folk:[patrol],hut,patrol}
}
test('wildlife sites use the existing terrace and the left of the actual patroller, never a second patroller',()=>{
  const {c,sections,folk,hut,patrol}=fixture()
  const sites=animalSites(c,sections,folk),dog=sites.find(p=>p.kind==='dog'),rescue=sites.find(p=>p.kind==='rescueDog')
  assert.equal(dog.y,hut.y+1.16)
  assert.ok(Math.abs(dog.x-hut.x)<3&&Math.abs(dog.d-hut.d+2.94)<1e-8)
  assert.ok(Math.abs(rescue.x-(patrol.x-1.2*Math.cos(patrol.yaw)))<1e-8)
  assert.ok(Math.abs(rescue.d-(patrol.d-1.2*Math.sin(patrol.yaw)))<1e-8)
  assert.ok(!animalSites(c,sections,[]).some(p=>p.kind==='rescueDog'))
  assert.deepEqual(animalSites({...c,m:{...c.m,dark:true}},sections,folk),[])
})
test('seeded local wildlife stays clear of the piste and props for its whole escape line',()=>{
  const animals={Canada:'goat',Chile:'camelid',Japan:'deer',Scotland:'deer',Italy:'chamois'}
  let hares=0
  for(let n=0;n<25;n++){
    const country=Object.keys(animals)[n%5],{c,sections,folk}=fixture(n,country)
    const before=JSON.stringify({sections,folk}),a=animalSites(c,sections,folk)
    assert.deepEqual(animalSites(c,sections,folk),a);assert.equal(JSON.stringify({sections,folk}),before)
    assert.ok(a.some(p=>p.kind===animals[country]))
    const points=a.filter(p=>p.kind==='tracks').flatMap(p=>p.points)
    assert.ok(points.length>=8&&points.length<=48)
    for(const p of points)assert.ok(Math.abs(p.x-c.center(p.d))>c.half(p.d)+1)
    for(const p of a.filter(v=>v.dx!=null)){
      if(p.kind==='hare'){hares++;assert.notEqual(country,'Chile')}
      for(let j=0;j<=32;j++){
        const x=p.x+j*p.dx/32,d=p.d+j*p.dd/32
        assert.ok(Math.abs(x-c.center(d))>c.half(d)+1)
        assert.ok(sections.every(q=>q.rocks.every(o=>Math.hypot(o.x-x,o.d-d)>1.8*o.r)))
      }
    }
  }
  assert.ok(hares>0&&hares<15)
})
test('occupied snow and trees do not receive animals or footprints; natural piste data stays unmodified',()=>{
  const {c,sections}=fixture(),forest=sections.map(q=>({d:q.d,trees:[{x:0,d:q.d+45,h:1200,width:1}]}))
  assert.deepEqual(animalSites(c,sections,[],forest).map(p=>p.kind),['dog'])
  const real=makeCourse(1,0,{},'free'),old=real.solids
  const sites=animalSites(real,sections,[])
  assert.equal(real.solids,old)
  for(const p of sites.filter(v=>v.dx!=null))assert.ok(Math.abs(p.x-real.center(p.d))>real.half(p.d)+1)
})
