import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Crowd} from '../src/folk.js'
import '../src/scenery.js'
import {talkers,talk,meet} from '../src/crowd-talk.js'

const at=(x,d,act={})=>({id:x*10+d,x,d,y:5,yaw:0,size:1,look:[1,2,12,15],act})
const camera=(x,y,d)=>({camera:{position:{x,y,z:-d}}})

test('talk() gives one of a group the word for as long as it is called, and the others listen',()=>{
  const all=[at(0,0),at(1,0),at(0,1)],[a,b,c]=all.map(p=>p.act)
  for(let k=0;k<40;k++){meet(1,'piste',k/40,all);const [g]=talkers(camera(3,6,0));assert.deepEqual([g.place,g.heads.length,g.child.length,g.woman.length],['piste',3,3,3]);talk(g,1,.7)}
  assert.ok(b.word===1&&b.mouth===.7&&b.with===1&&a.word===-1&&c.word===-1&&!a.mouth&&!c.mouth)
  // To the right of the first, to the left of the second: they look at each other.
  assert.ok(a.toward>1&&b.toward<-1)
  for(let k=40;k<100;k++)meet(1,'piste',k/40,all,false)
  assert.ok(all.every(p=>p.act.with===0&&p.act.word===0&&p.act.mouth===0))
  assert.equal(talkers(camera(30,6,0)).length,0)
})

test('people who stand together are found along a run, with a mouth that opens for the picture',()=>{
  const c=makeCourse(1,4,{},'free'),crowd=new Crowd(new T.Scene(),c),places=new Set()
  crowd.plan.shift=600;crowd.setDetail(2)
  for(let d=20,t=10;d<c.length+60;d+=20,t+=5){
    const x=c.center(d),eye=camera(x,c.heightAt(x,d)+2,d)
    crowd.update(t,d)
    for(const g of talkers(eye)){
      if(g.t!==t)continue // of the place before
      places.add(g.place)
      assert.ok(g.heads.length>1&&g.heads.length<4&&[g.x,g.y,g.d].every(Number.isFinite)&&Math.abs(g.y-c.heightAt(g.x,g.d)-1.5)<6)
      for(let k=1;k<11;k++){talk(g,0,1);crowd.update(t+.04*k,d)}
      const q=crowd.near.find(q=>(q.who??q.id)===g.heads[0]&&q.mouth===1)
      assert.ok(q&&q.word>0,g.place)
    }
  }
  assert.ok(places.size>2,[...places].join())
})

test('they talk by themselves: in turns, with pauses, not all at once, and the same for every player',()=>{
  const run=(key,step)=>{
    const all=[at(0,0),at(1,0)],said=[0,0,0],seen=new Set()
    for(let t=0;t<300;t+=step){
      meet(key,'queue',t,all)
      const who=all.findIndex(p=>p.act.word>.5)
      said[who<0?2:who]+=step
      for(const {act} of all)for(const k of ['laugh','nods','away','phone'])if(act[k]>.5)seen.add(k)
      if(who<0)assert.ok(all.every(p=>p.act.mouth<.6))
    }
    return {said,seen}
  }
  const a=run(11,1/30),b=run(12,1/30),c=run(11,1/60)
  for(const {said} of [a,b])assert.ok(said.every(s=>s>45),said.join()) // both have their say, and there are pauses
  assert.ok(['laugh','nods','away'].every(k=>a.seen.has(k)||b.seen.has(k)))
  a.said.forEach((s,i)=>assert.ok(Math.abs(s-c.said[i])<6))
  assert.ok(Math.abs(a.said[0]-b.said[0])>.5) // each pair in its own time
})

test('the voice that talk() gives goes before what they do by themselves, and Eco keeps its people',()=>{
  const all=[at(0,0),at(1,0)]
  for(let k=0;k<600;k++){
    meet(3,'hut',k/30,all)
    talk(talkers(camera(0,6,0)).find(g=>g.place==='hut'),1,.5)
    if(k>20)assert.ok(all[1].act.word===1&&all[1].act.mouth===.5&&all[0].act.word===-1)
  }
  const still=[at(5,0),at(6,0)]
  for(let k=0;k<900;k++)meet(4,'hut',k/30,still,false)
  assert.ok(still.every(p=>!p.act.with&&!p.act.word&&!p.act.mouth))
})
