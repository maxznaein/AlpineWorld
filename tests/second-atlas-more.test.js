import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains,runCount,soloRun,towSheave} from '../src/trails.js'
import {firstSoloExpansionRoute} from '../src/expansion-2.js'
import {runGuide} from '../src/expansion-details.js'
import {levelOf,limits,runOf} from '../src/identity.js'
import {modes,validCourse} from '../src/config.js'
import {friendPiste,privateCourse} from '../src/friend-round.js'
import {readRun,runCode} from '../src/share-code.js'
import {liftFor} from '../src/lifts.js'
import {dragLine} from '../src/chairlift.js'
import {sceneryPlan,propsOf} from '../src/scenery.js'
import {contact,shape} from '../src/solids.js'
import {findPistes,pisteRows} from '../src/map-directory.js'
import {makePanorama} from '../src/piste-map.js'
import {summitTrailChoice} from '../src/roam.js'

const ids=['isvel','karnvoss','ildervale','sereclast']
const added=ids.flatMap((_,i)=>Array.from({length:5},(_,r)=>[12+i,firstSoloExpansionRoute+r]))
const ordinary=Object.keys(modes).filter(mode=>mode!=='park')
function spans(c){
  // Measure the actual skier contact surface at half-metre steps,
  // with the 60 m span along the winding centre, not down a map axis.
  const N=c.length*2,s=new Float64Array(N+1),h=new Float64Array(N+1)
  let prior=c.center(0),long=0,short=0,up=0
  for(let i=0;i<=N;i++){
    const d=i*.5,x=c.center(d)
    h[i]=c.heightAt(x,d)
    if(i)s[i]=s[i-1]+Math.hypot(.5,x-prior)
    prior=x
    if(i>=12)short=Math.max(short,(h[i-12]-h[i])/(s[i]-s[i-12]))
    if(i>=16)up=Math.max(up,h[i]-h[i-16])
  }
  for(let i=0,j=1;i<N&&s[N]-s[i]>=60;i++){
    const end=s[i]+60
    while(s[j]<end)j++
    const y=h[j-1]+(h[j]-h[j-1])*(end-s[j-1])/(s[j]-s[j-1])
    long=Math.max(long,(h[i]-y)/60)
  }
  return {long,short,up}
}

test('the second atlas adds five original local lines per mountain without widening either room catalogue',()=>{
  const all=pisteRows(mountains)
  assert.equal(all.filter(({n})=>n>=12&&n<16).length,48)
  assert.deepEqual(mountains.slice(12).map(m=>m.id),ids)
  assert.equal(new Set(all.map(p=>p.name)).size,all.length)
  for(let n=0;n<mountains.length;n++){
    for(let r=0;r<7;r++){
      assert.ok(friendPiste(n,r))
      assert.equal(validCourse(n+'-'+r),n<9&&r<5)
    }
    if(n<12)continue
    assert.equal(runCount(n),12)
    for(let r=7;r<12;r++)assert.ok(!friendPiste(n,r)&&!validCourse(n+'-'+r))
    assert.deepEqual(findPistes(all,{n}).map(x=>x.r),Array.from({length:12},(_,r)=>r))
    const courses=mountains[n].all.map((_,r)=>makeCourse(n,r,{},'free')),map=makePanorama(courses)
    assert.equal(new Set(map.routes.map(x=>x.lane)).size,12)
    for(let r=7;r<12;r++){
      const c=courses[r],row=runOf(n,r)
      assert.ok(c.length>=1500&&c.distance<=4000&&soloRun(r,n)&&runGuide(c),c.name)
      assert.deepEqual(c.sections.map(x=>x.name),row.sec.map(x=>x[1]),c.name)
      assert.deepEqual([readRun(runCode(n,r,c.tuning)).n,readRun(runCode(n,r,c.tuning)).r],[n,r],c.name)
      assert.equal(summitTrailChoice(c,n+','+r)?.keep,true)
      assert.throws(()=>privateCourse({n,r,mode:'free'}),{tag:'invalid'})
    }
  }
  assert.equal(new Set(added.map(([n,r])=>runOf(n,r).shape)).size,20)
})

test('new ordinary lines stay under their signed 60 m ceilings and easy pistes have no blind drops',()=>{
  for(const [n,r] of added){
    const expected=levelOf(n,r).level
    for(const mode of ordinary){
      const c=makeCourse(n,r,{},mode),probe=spans(c),label=c.name+' '+mode
      if(expected in limits)assert.ok(probe.long<=limits[expected],label+' 60 m: '+probe.long)
      else assert.ok(probe.long>.40,label+' ought to be a steep itinerary: '+probe.long)
      if(mode==='free'){
        assert.equal(c.level,expected,label)
        if(expected==='green'||expected==='blue'){
          assert.ok(probe.short<=limits[expected]+.025,label+' 6 m: '+probe.short)
          assert.ok(probe.up<.09,label+' rise in 8 m: '+probe.up)
        }
      }
    }
  }
})

test('new pistes keep rock and tree colliders beyond the groomed edge and have a real, isolated finish tow',()=>{
  for(const [n,r] of added){
    const c=makeCourse(n,r,{},'free'),tow=dragLine(c),plan=sceneryPlan(c)
    assert.ok(tow&&tow===c.tow&&c.length-tow.d1===28&&tow.d1-tow.d0===177,c.name)
    assert.ok(['button','tbar'].includes(liftFor(c)),c.name)
    for(let d=tow.d0;d<=tow.d1;d++)assert.ok(c.center(d)-c.half(d)-tow.at(d)-towSheave>7.95,c.name)
    assert.ok(c.towY(tow.d0)>c.towY(tow.d1),c.name+' groomed lift track')
    assert.ok(plan.sections.some(s=>s.chalets.some(p=>p.landmark===c.m.id&&p.piers.length>=4)),c.name+' landmark')
    for(const p of propsOf(c,plan))if(['tree','rock'].includes(p.kind)&&p.d>=0&&p.d<=c.length){
      const solid=shape(p)
      if(Math.abs(p.x-c.center(p.d))-solid.R>c.half(p.d)+3)continue
      for(let d=Math.max(0,p.d-solid.R);d<=Math.min(c.length,p.d+solid.R);d+=.25){
        const x=c.center(d),w=c.half(d),nearest=Math.max(x-w,Math.min(x+w,p.x))
        assert.ok(!contact(solid,nearest,d,0)&&!contact(solid,x-w,d,0)&&!contact(solid,x+w,d,0),c.name+' '+p.kind+' at '+d)
      }
    }
  }
})
