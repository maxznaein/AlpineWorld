import test from 'node:test'
import assert from 'node:assert/strict'
import {script} from '../src/saga.js'
import {stage,block,whereOf,lie} from '../src/scenes.js'
import {makeCourse} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {propsOf} from '../src/scenery.js'
import {colliders,contact} from '../src/solids.js'
import {solidsOf} from '../src/signage.js'

const views=()=>script.flatMap(item=>{
  const v=(stage,lines,tier,pick)=>({book:'saga',item,stage,lines,tier,pick})
  const first=v('brief',item.brief)
  if(item.type==='job')return [first,v('fail',item.after.fail),...['ok','good'].map(t=>v('debrief',item.after[t],t))]
  if(item.type==='choice')return [first,...item.options.map((o,i)=>v('debrief',o.reply,null,i))]
  return [first]
}).filter(v=>v.lines?.length)
const radius=pose=>pose==='down'?.78:pose==='crouch'?.62:.49

test('every scripted conversation uses clear, spaced marks against loaded resort colliders',()=>{
  const loaded=new Map(),presets=new Set(),mountains=new Set(),problems=[]
  for(const v of views()){
    const w=whereOf(v.item),p=stage(v,{loaded:{n:w.n,r:w.r??4}})
    const {n,r,mode,day,spot}=p.place,key=[n,r,mode,day].join('/')
    if(!loaded.has(key)){
      const c=makeCourse(n,r,{},mode,parseDay(day))
      c.solids=colliders(c,propsOf(c),solidsOf(c))
      loaded.set(key,c)
    }
    const c=loaded.get(key),b=block(c,p)
    presets.add(spot);mountains.add(n)
    assert.deepEqual(p.beats.map(t=>[t.who,t.from?`${t.from}: ${t.text}`:t.text]),v.lines.map(([who,text])=>[who,text]),p.key+' changed dialogue')
    if(b.room)continue // indoors: tests/scenes.test.js
    for(const [i,m] of b.marks.entries()){
      const pose=p.cast.find(k=>m.id===k.id)?.pose,r=radius(pose),tag=`${p.key} (${n}/${c.route}): ${m.id}`
      if(pose!=='sit'){
        assert.equal(m.y,c.heightAt(m.x,m.d),tag+' off ground')
        const overlap=c.solids.find(o=>contact(o,m.x,m.d,r))
        if(overlap)problems.push(`${tag} overlaps ${overlap.kind}`)
        if(c.trees.some(t=>Math.hypot(m.x-t.x,m.d-t.d)<t.r+r))problems.push(`${tag} overlaps glade trunk`)
        if(pose!=='down'){
          if(lie(c,m.x,m.d,m.yaw)>=.2)problems.push(`${tag} skis off snow`)
          for(const t of [-.79,.79]){
            const x=m.x-Math.sin(m.yaw)*t,d=m.d+Math.cos(m.yaw)*t
            if(c.solids.some(o=>contact(o,x,d,.26)))problems.push(`${tag} ski clips a prop`)
          }
        }
      }
      for(const other of b.marks.slice(i+1)){
        const q=p.cast.find(k=>other.id===k.id)?.pose
        if(Math.hypot(m.x-other.x,m.d-other.d)<r+radius(q)+.26)problems.push(`${tag} intersects ${other.id}`)
      }
    }
  }
  assert.deepEqual(problems,[])
  assert.deepEqual([...presets].sort(),['bench','finish','groomer','hut','net','queue','run','top'])
  assert.ok(mountains.size>=8,mountains.size+' different mountains')
})

test('a companion stands clear of the authored seat, and the offsite pair and extras remain',()=>{
  const v=(id)=>views().find(o=>o.item.id===id&&o.stage==='brief')
  const mark=(id)=>{
    const a=v(id),w=whereOf(a.item),p=stage(a,{loaded:{n:w.n,r:w.r??4}}),c=makeCourse(p.place.n,p.place.r)
    return block(c,p).marks
  }
  const seated=mark('ward')
  assert.equal(seated[0].pose,'sit')
  assert.ok(seated.slice(1).every(m=>Math.hypot(m.x-seated[0].x,m.d-seated[0].d)>1.25))
  assert.deepEqual(mark('games').filter(m=>m.away).map(m=>m.id).sort(),['dad','gerard'])
  assert.equal(mark('club').filter(m=>m.extra).length,2)
})

test('the rescue crew can face the fallen skier without planting skis on their body',()=>{
  const v=views().find(o=>o.item.id==='lumiere'&&o.tier==='good')
  const w=whereOf(v.item),p=stage(v,{loaded:w}),c=makeCourse(w.n,w.r,{},w.mode,parseDay(w.day))
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  const {marks}=block(c,p),you=marks.find(m=>m.id==='you'),g=marks.find(m=>m.id==='gerard')
  for(const m of marks.filter(m=>m!==you))for(const t of [-.85,.85]){
    const x=m.x-Math.sin(m.yaw)*t,d=m.d+Math.cos(m.yaw)*t
    assert.ok(Math.hypot(x-you.x,d-you.d)>1,`${m.id} is crossing rescue patient`)
  }
  assert.ok(Math.hypot(you.x-g.x,you.d-g.d)<2.9,'Gérard not close enough to help')
})
