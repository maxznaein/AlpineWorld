import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {hitSolids} from '../src/solids.js'
import {folkAt,folkPlan,place,onHill,KNOCK,DOWN} from '../src/folk.js'

// A free run with the crowd wired as scenery.js Lift wires it, and a rider
// sent straight down the hill into skier `i` at `speed`, at run time `run`.
function meet(speed,run=40){
  const c=makeCourse(0,4,{},'free'),plan=folkPlan(c)
  c.people=(d0,d1,t)=>folkAt(c,0,d0,d1,2,t+onHill)
  plan.shift=onHill
  // The blow alone: nobody steps aside for the rider here (folk.js giveWay()).
  Object.defineProperty(c,'skier',{get:()=>null,set(){}})
  const i=plan.list.findIndex(a=>a.type==='cruise'&&place(plan,a,run,c,{}).show&&place(plan,a,run,c,{}).speed>.5)
  assert.ok(i>=0)
  const a=plan.list[i],p={...place(plan,a,run,c,{})}
  const r={x:p.x,d:p.d-.55,y:c.heightAt(p.x,p.d),yaw:0,speed,down:0,wobble:0,collision:0,contact:true,touch:-1,time:run}
  let tumbles=0
  hitSolids(r,c,1/120,()=>{},()=>{tumbles++})
  // The same skier on an untouched copy of the course.
  const c2=makeCourse(0,4,{},'free'),plan2=folkPlan(c2)
  plan2.shift=onHill
  // Nor for anybody else on the hill, who is somewhere else DOWN seconds later.
  for(const q of [plan,plan2])q.list[i].others=[]
  return {c,plan,a,i,p,r,run,tumbles,clean:t=>({...place(plan2,plan2.list[i],t,c2,{})}),now:t=>({...place(plan,a,t,c,{})})}
}

test('run into at speed, the other skier goes down too, slides on and gets up again',()=>{
  const {c,i,p,run,tumbles,clean,now}=meet(12)
  assert.equal(tumbles,1,'the rider falls as before')
  const lying=now(run+2)
  assert.ok(Math.abs(Math.abs(lying.lie)-Math.PI/2)<1e-9&&lying.down===1&&lying.speed===0,'flat on the snow, not skiing')
  assert.ok(lying.d>p.d+2,'thrown on down the hill by the blow')
  assert.equal(now(run+.5).down,2)
  // While they slide, the rider who hit them is not caught on them again; lying still, they are in the way.
  assert.ok(!folkAt(c,0,0,c.length,2,run+.5+onHill).some(q=>q.i===i))
  assert.ok(folkAt(c,0,0,c.length,2,run+2+onHill).some(q=>q.i===i))
  // No jumps on the way down or up, and upright at the end.
  let last=now(run)
  for(let t=run;t<run+DOWN+5;t+=1/60){
    const q=now(t)
    assert.ok(Math.hypot(q.x-last.x,q.d-last.d)<.4,`jumped at ${t-run}`)
    last=q
  }
  const up=now(run+DOWN+3.01),want=clean(run+3.01)
  assert.equal(up.lie,0);assert.equal(up.down,0)
  // Back on their own line, DOWN seconds behind where they would have been.
  assert.ok(Math.abs(up.x-want.x)<1e-6&&Math.abs(up.d-want.d)<1e-6)
  // The run started again: nobody falls over by themselves.
  assert.deepEqual(now(run-5),clean(run-5))
})

test('a gentle brush leaves them standing',()=>{
  const {r,run,tumbles,clean,now}=meet(KNOCK-.5)
  assert.equal(tumbles,0)
  assert.ok(r.wobble>0,'the rider staggers')
  for(const t of [run,run+.5,run+2,run+DOWN+1])assert.deepEqual(now(t),clean(t))
})

test('someone already down is not knocked again, and a glancing pass at speed is a brush',()=>{
  const {c,i,run}=meet(12)
  assert.equal(folkAt(c,0,0,c.length,2,run+2+onHill).knock(i,20,0,20),false)
  // 20 m/s past the shoulder, only 2 m/s of it into them.
  const g=meet(0)
  assert.equal(folkAt(g.c,0,0,g.c.length,2,g.run+onHill).knock(g.i,2,2,20),false)
  assert.equal(g.now(g.run+1).lie,0)
})
