// Fictional N1b routes: paint the grade real skis see, not the row's intended g.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeCourse,mountains,isNewMountain,soloRun,runCount} from '../src/trails.js'
import {runOf,levelOf,limits} from '../src/identity.js'
import {validCourse} from '../src/config.js'
import {readRun,runCode} from '../src/share-code.js'
import {liftFor} from '../src/lifts.js'
import {dragLine} from '../src/chairlift.js'
import {sceneryPlan,propsOf} from '../src/scenery.js'
import {shape,contact} from '../src/solids.js'
import {LARCH,SNAG,species} from '../src/forest.js'

const resorts=['ildervale','sereclast']
const rows=()=>resorts.flatMap((id,i)=>Array.from({length:7},(_,r)=>[14+i,r,id]))
const courses=(n,r,mode='free')=>makeCourse(n,r,{},mode)
const halfMetre=c=>{
  const N=c.length*2,s=new Float64Array(N+1),y=new Float64Array(N+1)
  let lastX=c.center(0),peak=0,short=0,up=0
  for(let i=0;i<=N;i++){
    const d=i*.5,x=c.center(d);y[i]=c.heightAt(x,d)
    if(i)s[i]=s[i-1]+Math.hypot(.5,x-lastX)
    lastX=x
    if(i>=12)short=Math.max(short,(y[i-12]-y[i])/(s[i]-s[i-12]))
    if(i>=16)up=Math.max(up,y[i]-y[i-16])
  }
  for(let i=0,j=1;i<N&&s[N]-s[i]>=60;i++){
    const end=s[i]+60;while(s[j]<end)j++
    const a=(end-s[j-1])/(s[j]-s[j-1]);peak=Math.max(peak,(y[i]-y[j-1]-a*(y[j]-y[j-1]))/60)
  }
  return {peak,short,up}
}

test('Ildervale and Sereclast append distinct local routes with reproducible transparent art',()=>{
  assert.deepEqual(mountains.slice(14,16).map(m=>m.id),resorts)
  for(const [n,r,id] of rows()){
    const c=courses(n,r),m=mountains[n],label=`${id}:${r}`
    assert.equal(m.runs.length,5);assert.equal(m.more.length,7);assert.equal(runCount(n),12)
    assert.ok(isNewMountain(n)&&soloRun(r,n)&&!validCourse(`${n}-${r}`))
    assert.ok(c.length>=1500&&c.distance<=4000,label)
    assert.equal(c.sections.length,3,label);assert.equal(c.identity.shape,runOf(n,r).shape,label)
    const decoded=readRun(runCode(n,r,c.tuning));assert.deepEqual([decoded.n,decoded.r],[n,r],label)
  }
  for(const [id,w,h] of [['ildervale',2048,768],['sereclast',2048,768],['ildervale-grove',2048,2048]]){
    const b=readFileSync(new URL(`../public/assets/${id}.webp`,import.meta.url))
    assert.equal(b.toString('ascii',8,16),'WEBPVP8X');assert.ok(b[20]&16)
    assert.deepEqual([b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1],[w,h])
  }
  const m=courses(14,0)
  assert.equal(species(m,.32,.1,1,0),LARCH)
  assert.equal(species(m,.73,.1,1,0),SNAG)
})

test('the signed ordinary lines earn their colour across real 60 m snow spans, and the easy Free Ride starts remain visible',()=>{
  for(const [n,r,id] of rows()){
    const grade=levelOf(n,r).level
    for(const mode of ['free','race','slalom','downhill','cross','bumps','glade']){
      const c=courses(n,r,mode),at=`${c.name} ${mode}`,v=halfMetre(c)
      if(limits[grade])assert.ok(v.peak<=limits[grade],`${id} ${at}: ${v.peak}`)
      if(mode==='free'){
        assert.equal(c.level,grade,at)
        if(grade==='green'||grade==='blue'){
          assert.ok(v.short<=limits[grade]+.025,`${at} short: ${v.short}`)
          assert.ok(v.up<=.065,`${at} abrupt rise: ${v.up}`)
        }
      }
    }
  }
})

test('every N1b Free Ride piste is clear of rock and tree solids, has a grounded signature hut and a working terminal tow',()=>{
  for(const [n,r] of rows()){
    const c=courses(n,r),line=dragLine(c),plan=sceneryPlan(c)
    assert.ok(line&&line===c.tow&&line.d1===c.length-28&&line.d1-line.d0===177,c.name)
    assert.ok(['button','tbar'].includes(liftFor(c)),c.name)
    for(let d=line.d0;d<=line.d1;d+=2)assert.ok(c.center(d)-c.half(d)-line.at(d)>7.95,c.name)
    const landmark=plan.sections.flatMap(q=>q.chalets).find(p=>p.landmark===c.m.id)
    assert.ok(landmark&&landmark.piers.length>=4,c.name)
    for(const p of propsOf(c,plan))if(['tree','rock'].includes(p.kind)&&p.d>=0&&p.d<=c.length){
      const o=shape(p)
      if(Math.abs(p.x-c.center(p.d))-o.R>c.half(p.d)+3)continue
      for(let d=Math.max(0,p.d-o.R);d<=Math.min(c.length,p.d+o.R);d+=.25){
        const x=c.center(d),w=c.half(d),px=Math.max(x-w,Math.min(x+w,p.x))
        assert.ok(!contact(o,px,d,0),`${c.name} ${p.kind} intersects piste at ${d}`)
      }
    }
  }
})
