import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Crowd,onHill,place} from '../src/folk.js'
import {SnowFlow} from '../src/snow-flow.js'

test('quick skiers throw snow off the outside ski, and a stopped clock throws none',()=>{
  const c=makeCourse(0,4,{},'free'),crowd=new Crowd(new T.Group(),c),flow=new SnowFlow(c)
  crowd.setDetail(2)
  // Beside somebody quick who is under way all those ten seconds, wherever today's plan has them.
  const way=crowd.plan.list.filter(a=>a.type==='cruise'&&a.v>8).map(a=>[0,5,10].map(t=>({...place(crowd.plan,a,onHill+t,c)}))).find(p=>p.every(o=>o.show&&!o.off&&!o.k)),by=way[1].d
  let calls=0,last=null
  crowd.spray=(who,dt,board)=>{calls++;if(Math.abs(who.edge)>.5&&dt>0&&dt<.5)last={...who};flow.scatter(who,dt,true,board)}
  crowd.update(onHill,by)
  flow.reset()
  for(let i=1;i<600;i++)crowd.update(onHill+i/60,by)
  assert.ok(calls>0&&flow.live>20,'snow is in the air: '+flow.live)
  const live=flow.live
  for(let i=0;i<60;i++)crowd.update(onHill+599/60,by)
  assert.equal(flow.live,live,'paused: nothing new')
  assert.ok(last,'somebody was well over on an edge')
  flow.reset()
  for(let i=0;i<40;i++)flow.scatter({...last,skid:0},.025,true,false)
  const items=flow.pools.flatMap(p=>p.items.slice(0,p.count)),out=Math.sign(-last.edge)
  assert.ok(items.filter(v=>v.side===out).length>items.length*.6,'mostly from the outside ski')
  crowd.spray=null
  crowd.update(onHill+11,300)
})
