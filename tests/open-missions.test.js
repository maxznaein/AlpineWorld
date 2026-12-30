// The side missions of the open mountains (open-missions.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {createMissions,missions,way} from '../src/open-missions.js'
import {MissionView} from '../src/open-missions-view.js'

const memory=(data={})=>({getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v},data})
const courses=new Map(openMountains.map(m=>[m.id,m.openCourse(null,shape)]))
const rider=(p,more={})=>({x:p.x,d:p.d,y:0,speed:0,falls:0,contact:true,crash:false,time:0,...more})

test('everybody stands beside their piste on clear snow, and every place to go can be reached',()=>{
  for(const map of openMountains){
    const c=courses.get(map.id),jobs=createMissions(memory(),map);jobs.begin(c)
    assert.equal(jobs.list.length,11,map.name);assert.equal(new Set(jobs.list.map(m=>m.id)).size,11)
    for(const {m,from,to} of jobs.spots){
      for(const [p,at] of [[from,m.from],[to,m.to]]){
        const name=map.name+' '+m.name
        assert.ok(Math.abs(p.x)<map.wide&&p.d>0&&p.d<c.length,name)
        assert.ok(Number.isFinite(c.heightAt(p.x,p.d)),name)
        const gap=Math.min(...c.obstacles.filter(o=>Math.abs(o.d-p.d)<12).map(o=>Math.hypot(o.x-p.x,o.d-p.d)-Math.hypot(o.hx||0,o.hz||0)))
        assert.ok(gap>1,`${name}: something solid ${gap.toFixed(1)} m from them`)
        if(Array.isArray(at)){const q=c.lines[at[0]-1];assert.ok(at[1]>=q.from&&at[1]<=q.to,name+' is past the end of its piste');assert.ok(Math.abs(p.d-at[1])<=48,name)}
      }
      assert.ok(Math.hypot(from.x-to.x,from.d-to.d)>250,m.name+' is too short')
      if(to.d<from.d-15)assert.match(way(map,rider(from),to),/^take the /,map.name+' '+m.name)
    }
  }
})

test('a mission starts where somebody waits, ends where the thing goes, and is kept',()=>{
  const map=openMountains[0],store=memory(),jobs=createMissions(store,map),said=[],emit=(k,v)=>said.push(v.text)
  jobs.begin(courses.get(map.id));const s=jobs.spots[0],r=rider(s.from,{speed:9})
  jobs.step(r,.1,emit);assert.equal(jobs.active,null,'riding past is not stopping')
  r.speed=1;jobs.step(r,.1,emit);assert.equal(jobs.active.m,s.m);assert.ok(said.includes(s.m.ask));assert.match(jobs.hud(r),/ s$/)
  assert.deepEqual(jobs.marks(),[{x:s.to.x,d:s.to.d,name:s.m.name,to:true}])
  Object.assign(r,{x:s.to.x,d:s.to.d});jobs.step(r,.1,emit)
  assert.equal(jobs.active,null);assert.equal(jobs.count,1);assert.match(said.at(-1),/1 of 10$/)
  assert.equal(createMissions(store,map).count,1);assert.deepEqual(Object.keys(store.data),['alpineworld.missions.tarnholt.v1'])
  for(const bad of ['x','{"soup":"9"}','{"soup":-1}','null'])assert.equal(createMissions(memory({'alpineworld.missions.tarnholt.v1':bad}),map).count,0)
})

test('too fast, too late or a fall ends the ones that say so, a lift ride does not, and they can be tried again',()=>{
  const map=openMountains[0],jobs=createMissions(memory(),map),emit=()=>{}
  const begin=id=>{jobs.begin(courses.get(map.id));const s=jobs.spots.find(s=>s.m.id===id),r=rider(s.from);jobs.step(r,.1,emit);assert.equal(jobs.active?.m.id,id);return [s,Object.assign(r,{x:s.from.x+60,d:s.from.d+60})]}
  let [,r]=begin('eggs');r.speed=48/3.6;jobs.step(r,.1,emit);assert.equal(jobs.active,null)
  let s;[s,r]=begin('soup');jobs.step(r,s.m.limit+1,emit);assert.equal(jobs.active,null)
  Object.assign(r,{...s.from,speed:0});jobs.step(r,.1,emit);assert.equal(jobs.active?.m.id,'soup','it can be tried again at once')
  ;[,r]=begin('fiddle');const top=rider(r,{falls:3});jobs.step(top,.1,emit);assert.ok(jobs.active,'another rider object after a lift is not a fall')
  top.falls=4;jobs.step(top,.1,emit);assert.equal(jobs.active,null);assert.equal(jobs.count,0)
})

test('a search says where to look and never how far',()=>{
  for(const map of openMountains)for(const m of missions[map.id])assert.equal(!!m.clue,!Array.isArray(m.to),m.name)
  const map=openMountains[1],jobs=createMissions(memory(),map);jobs.begin(courses.get(map.id))
  const s=jobs.spots.find(s=>s.m.clue),r=rider(s.from);jobs.step(r,.1,()=>{})
  for(const m of Object.values(missions).flat())assert.ok(!m.clue||(m.name+m.clue).length<50,m.name+' is cut off in the corner')
  assert.equal(jobs.hud(r),s.m.name+' · '+s.m.clue);assert.deepEqual(jobs.marks(),[])
})

test('the way up names the lift whose gate is nearest: Ivo sends you to the Crest Chair, and so does the screen',()=>{
  const map=openMountains[0],jobs=createMissions(memory(),map);jobs.begin(courses.get(map.id))
  const {from,to}=jobs.spots.find(s=>s.m.id==='battery')
  assert.equal(way(map,rider(from),to),'take the Crest Chair')
})

test('the first 18 missions keep their ids, so nobody loses what they have done',()=>{
  const first={tarnholt:'soup fiddle battery eggs ski card',firnhallow:'bread lens cake rope ski keys',merrowfell:'post glass tea flare ski ring'}
  for(const [id,ids] of Object.entries(first))assert.deepEqual(missions[id].slice(0,6).map(m=>m.id),ids.split(' '))
})

test('nobody waits so close to another person, or to the end of a mission, that stopping there starts the wrong one',()=>{
  for(const map of openMountains){
    const jobs=createMissions(memory(),map);jobs.begin(courses.get(map.id))
    for(const a of jobs.spots)for(const b of jobs.spots){
      if(a!==b)assert.ok(Math.hypot(a.from.x-b.from.x,a.from.d-b.from.d)>20,a.m.name+' and '+b.m.name)
      assert.ok(Math.hypot(a.from.x-b.to.x,a.from.d-b.to.d)>20,a.m.name+' and the end of '+b.m.name)
    }
  }
})

test('several people can wait within sight of each other',()=>{
  const map=openMountains[0],c=courses.get(map.id),jobs=createMissions(memory(),map);jobs.begin(c)
  const [a,b,d,e]=jobs.spots,view=new MissionView({scene:new T.Scene()},c,jobs)
  for(const [i,s] of [a,b,d,e].entries())s.from={...a.from,d:a.from.d+30*i}
  view.update(rider(a.from),.1);assert.equal(view.folk.count,4)
  view.dispose()
})

test('the last chapter waits until all ten are helped, is told on the way down, and is kept',()=>{
  for(const map of openMountains){
    const ten=missions[map.id].filter(m=>!m.last),last=missions[map.id].at(-1),key='alpineworld.missions.'+map.id+'.v1'
    assert.ok(last.last);assert.equal(ten.length,10)
    const store=memory({[key]:JSON.stringify(Object.fromEntries(ten.slice(1).map(m=>[m.id,1])))}),jobs=createMissions(store,map),said=[],emit=(k,v)=>said.push(v.text)
    jobs.begin(courses.get(map.id))
    const at=id=>jobs.spots.find(s=>s.m.id===id),end=at(last.id),r=rider(end.from)
    jobs.step(r,.1,emit);assert.equal(jobs.active,null,'too early');assert.equal(jobs.marks().length,10);assert.equal(jobs.text(),'9 of 10 missions')
    Object.assign(r,{...at(ten[0].id).from});jobs.step(r,.1,emit);assert.equal(jobs.active.m,ten[0])
    Object.assign(r,{...at(ten[0].id).to});jobs.step(r,.1,emit);assert.match(said.at(-1),/10 of 10$/)
    jobs.step(r,5.1,emit);assert.ok(said.at(-1).includes(last.who),'you are told who asks for you')
    assert.ok(jobs.hud(rider({x:end.from.x,d:end.from.d+900})).startsWith(last.who.split(',')[0]+' · take the '))
    assert.equal(jobs.marks().length,11);assert.match(jobs.text(),/^10 of 10 missions · .* is waiting$/)
    Object.assign(r,end.from);said.length=0;jobs.step(r,.1,emit);assert.equal(jobs.active.m,last)
    for(let k=0;k<=1;k+=.01){Object.assign(r,{x:end.from.x,d:end.from.d+(end.to.d-end.from.d)*k,speed:15});jobs.step(r,.1,emit)}
    assert.deepEqual(said,[last.ask,...last.along.map(v=>v[1])])
    Object.assign(r,{...end.to,speed:0});jobs.step(r,.1,emit);assert.equal(said.at(-1),last.thanks)
    // Then somebody at home rings, once.
    const rung=[],ring=(name,v)=>{if(name==='call')rung.push(v)}
    jobs.step(r,5,ring);assert.equal(rung.length,0);for(let i=0;i<9;i++)jobs.step(r,5,ring)
    assert.deepEqual(rung,[{key:'open:'+map.id,id:last.home[0],text:last.home[1]}])
    assert.equal(createMissions(store,map).text(),'10 of 10 missions · '+last.name)
  }
})

test('everybody you helped says once what became of it, and nobody else does',()=>{
  for(const map of openMountains){
    const [a,b]=missions[map.id],jobs=createMissions(memory({['alpineworld.missions.'+map.id+'.v1']:JSON.stringify({[a.id]:1})}),map),said=[],emit=(k,v)=>said.push(v.text)
    for(const m of missions[map.id])assert.ok(m.after&&m.after.length<80,m.name)
    jobs.begin(courses.get(map.id))
    const pass=id=>{const p=jobs.spots.find(s=>s.m.id===id).from;for(let k=0;k<3;k++)jobs.step(rider({x:p.x,d:p.d-20+5*k},{speed:12}),.1,emit)}
    pass(a.id);assert.deepEqual(said.filter(t=>t===a.after),[a.after]);pass(b.id);assert.ok(!said.includes(b.after))
  }
})

test('the whole village is there when the last chapter ends, and stands on the snow',()=>{
  for(const map of openMountains){
    const c=courses.get(map.id),jobs=createMissions(memory({['alpineworld.missions.'+map.id+'.v1']:JSON.stringify(Object.fromEntries(missions[map.id].slice(0,10).map(m=>[m.id,1])))}),map)
    jobs.begin(c);const end=jobs.spots.at(-1),view=new MissionView({scene:new T.Scene()},c,jobs)
    jobs.step(rider(end.from),.1,()=>{});view.update(rider(end.from),.1);assert.equal(view.folk.count,1,'only who asks, up here')
    const r=rider(end.to);view.update(r,.1);assert.ok(view.folk.count>=8,map.name);jobs.step(r,.1,()=>{});assert.equal(jobs.active,null);view.update(r,.1);assert.ok(view.folk.count>=9,'and they stay')
    for(let i=0;i<8;i++){const a=.35+i*.35,x=end.to.x+6*Math.cos(a),d=end.to.d+2+4.5*Math.sin(a);assert.ok(!c.obstacles.some(o=>Math.hypot(o.x-x,o.d-d)<.5+Math.hypot(o.hx||0,o.hz||0)),`${map.name}: ${i} stands in something`)}
    view.dispose()
  }
})

test('somebody already helped does not ask all over again, and a mission lost says how in its own words',()=>{
  const map=openMountains[0],store=memory({'alpineworld.missions.tarnholt.v1':'{"swan":1}'}),jobs=createMissions(store,map),out=[];jobs.begin(courses.get(map.id))
  const go=(id,after)=>{const s=jobs.spots.find(s=>s.m.id===id),r=rider(s.from);out.length=0;jobs.step(r,.1,(k,v)=>out.push(v));const asked=out.at(-1);Object.assign(r,after);jobs.step(r,.1,(k,v)=>out.push(v));return [asked,out.at(-1).text]}
  const [asked,lost]=go('swan',{falls:1})
  assert.match(asked.text,/Once more$/);assert.equal(asked.voice,undefined)
  assert.match(lost,/It is a duck now\. Go back to Teodor/)
  const [first,egg]=go('eggs',{speed:20});assert.ok(first.voice);assert.match(egg,/Omelette\. Go back to Berta/)
})
