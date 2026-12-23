import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../src/scenery.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,step} from '../src/physics.js'
import {edge} from '../src/offpiste.js'
import {Crowd,place,folkPlan} from '../src/folk.js'

// A rider down the last 200 m and past the line: fell at `fall` metres before it, if given.
function race(mode,fall=0){
  const c=makeCourse(0,0,{},mode),crowd=new Crowd(new T.Group(),c),fans=[...crowd.plan.list,...crowd.plan.waiting].filter(a=>a.fan!=null),r=c.skier={x:c.center(c.length-260),d:c.length-260,speed:20,down:0},log=[]
  crowd.setDetail(2)
  for(let t=0;t<30;t+=.05){
    const to=c.length-r.d
    if(r.d<c.length+8)r.d+=.05*r.speed*(r.down?0:1)
    else r.speed=0
    r.down=fall&&to<fall&&t<14?1:0;r.x=c.center(r.d)
    crowd.update(t,r.d)
    log.push({t,to:c.length-r.d,all:fans.map(a=>({a,...place(crowd.plan,a,t,c,{})}))})
  }
  return {c,fans,log,r}
}
const most=(log,k)=>Math.max(...log.flatMap(q=>q.all.map(p=>p[k])))
test('the finish crowd is calm, claps and rings as the racer comes, and has its arms up when they are in',()=>{
  const {fans,log,c}=race('race')
  assert.ok(fans.length>16&&fans.some(a=>a.prop===12))
  assert.ok(!fans.some(a=>a.hurt||a.kneel),'whoever is hurt, or helps them, does not cheer')
  const calm=log.filter(q=>q.to>200),near=log.filter(q=>q.to>5&&q.to<70),after=log.filter(q=>q.to<-6&&q.t<17),late=log.filter(q=>q.t>25)
  for(const l of [calm,late])for(const k of ['clap','bell','cheer','woe'])assert.ok(most(l,k)<.06,k)
  assert.ok(most(near,'clap')>.8&&most(near,'bell')>.8&&most(near,'cheer')===0)
  assert.ok(most(after,'cheer')>.9&&most(log,'woe')===0)
  // Their heads go with the racer: nobody free to turn looks far past them.
  const q=near[0],r=c.length-q.to
  for(const p of q.all)if(p.y===undefined){
    const to=Math.atan2(c.center(r)-p.x,p.d-r),off=to-p.yaw-p.glance
    assert.ok(Math.abs(Math.atan2(Math.sin(off),Math.cos(off)))<.6,`${p.a.i}`)
  }
})
test('a fall within sight has their hands on their heads, and nobody cheers for it',()=>{
  const {log}=race('slalom',40)
  assert.ok(most(log.filter(q=>q.t<14),'woe')>.9)
  assert.equal(most(log.filter(q=>q.t<14),'cheer'),0)
})
test('no crowd on open runs; on race runs it stands out of reach on both sides of the line',()=>{
  // Whoever brings the drinks on a hut's terrace is no spectator.
  const crowd=a=>a.fan!=null||a.apart&&a.type!=='haul'
  for(const m of [0,4,9]){
    const c=makeCourse(m,0,{},'race'),free=folkPlan(makeCourse(m,0,{},'free')),added=folkPlan(c).waiting.filter(crowd)
    assert.ok(![...free.list,...free.waiting].some(crowd))
    for(const s of [-1,1])assert.ok(added.filter(a=>Math.sign(a.x-c.center(a.d))===s).length>4)
    for(const a of added)assert.ok(a.fan!=null&&Math.abs(a.x-c.center(a.d))>c.half(a.d)+edge+.4)
  }
})
test('the game\'s own finish sets them off: the run ends on the line and the picture goes on',()=>{
  const c=makeCourse(0,0,{},'race'),crowd=new Crowd(new T.Group(),c),r=spawn(c),a=crowd.plan.waiting.find(a=>a.apart&&a.prop!==12)
  Object.assign(r,{d:c.length-6,x:c.center(c.length-6),y:c.heightAt(c.center(c.length-6),c.length-6),speed:18,vd:18});c.skier=r
  let up=0,t=0
  for(;t<8;t+=1/60){
    for(let k=0;k<2&&!r.ended;k++)tick(r,c,{},step)
    crowd.update(t,r.d)
    up=Math.max(up,place(crowd.plan,a,t,c,{}).cheer)
  }
  assert.ok(r.ended&&up>0,`ended ${r.ended}, arms ${up}`)
})
