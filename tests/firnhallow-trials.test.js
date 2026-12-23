import test from 'node:test'
import assert from 'node:assert/strict'
import {firnhallowTrialSites as catalog,firnhallowTrialSaveKey as key} from '../src/firnhallow-trials.js'
import {firnhallow,lines,openCourse} from '../src/open-firnhallow.js'
import {contact,shape} from '../src/solids.js'
import {medalFor,challengeSites} from '../src/tarnholt-challenges.js'
import {createTrials,cardView,trialSaveKey} from '../src/tarnholt-trials.js'

const sites=catalog(),at=(id)=>sites.find(s=>s.id==='fh-'+id),distance=(a,b)=>Math.hypot(a.d-b.d,a.x-b.x)
const rider=(p,time=0)=>({...p,time,speed:0,contact:true,falls:0,crash:0})
const controller=store=>createTrials({store,sites,saveKey:key})
test('ten stable and disjoint places, ten distinct solo skills, accessible thresholds on every start card',()=>{
  assert.equal(sites.length,10)
  assert.equal(catalog(),sites)
  for(const field of ['id','name','kind'])assert.equal(new Set(sites.map(s=>s[field])).size,10,field)
  const old=challengeSites()
  const t=controller()
  for(const s of sites){
    assert.match(s.id,/^fh-[a-z-]+$/);assert.equal(s.fieldDay,false)
    assert.ok(old.every(other=>other.id!==s.id))
    assert.ok(s.end.d>s.start.d+40)
    assert.ok(sites.every(q=>q===s||distance(s.start,q.start)>20),'overlapping signs')
    assert.ok(s.gates.every((g,i,gs)=>g.half>0&&g.width===2*g.half&&g.d>s.start.d&&g.d<=s.end.d&&(!i||g.d>gs[i-1].d)))
    assert.ok(t.arm(s.id,rider(s.start)))
    assert.match(cardView(t),/Bronze .*Silver .*Gold /)
    const dir=s.better==='less'?-1:1
    for(let k=0;k<3;k++){
      const v=s.thresholds[k]
      assert.equal(medalFor(s,v),['bronze','silver','gold'][k])
      assert.equal(medalFor(s,v-dir*.001),['none','bronze','silver'][k])
    }
    assert.equal(medalFor(s,NaN),'none')
    assert.ok(t.leave())
  }
})
test('routes use Firnhallow terrain, pass its named landmarks and leave a clear corridor through real solids',()=>{
  const c=openCourse(null,shape),seen={}
  for(const s of sites){
    const q=lines.find(q=>q.name===s.piste)
    if(q)assert.ok(s.start.d>=q.from&&s.end.d<=q.to,s.name)
    const nearby=new Set()
    const validate=p=>{
      assert.ok(Math.abs(p.x)<firnhallow.wide&&p.d>=0&&p.d<=firnhallow.length)
      assert.ok(Number.isFinite(p.slope)&&Number.isFinite(c.heightAt(p.x,p.d)))
      c.follow({...p,time:1})
      for(const o of c.solids){
        assert.ok(!contact(o,p.x,p.d,1.1),s.name+' blocked by '+o.kind+' at '+p.d)
        if(Math.hypot(o.d-p.d,o.x-p.x)<58)nearby.add(o)
      }
    }
    for(let d=s.start.d;d<s.end.d;d+=3)validate(s.path(d))
    for(const p of [s.start,...s.gates,...s.waymarks,s.end])validate(p)
    seen[s.id]=[...nearby]
  }
  const blue=at('alley-thread'),[d,x]=firnhallow.finds.find(f=>f.id==='alley').at
  assert.ok(blue.start.d<d&&blue.end.d>d&&Math.abs(blue.path(d).x-x)<1.5)
  assert.ok(seen[blue.id].filter(o=>o.kind==='rock').length>=12)
  assert.ok(blue.waymarks.length>=4&&blue.waymarks.every(p=>p.kind==='ribbon'&&p.half===4))
  const church=at('sexton-stop'),building=seen[church.id].find(o=>o.kind==='building'&&o.x===-28&&o.d===4452)
  assert.ok(building&&distance(church.end,building)>9&&distance(church.end,building)<18)
  assert.ok(church.waymarks.some(p=>p.kind==='pocket'&&distance(p,church.end)<.01))
  assert.ok(at('last-lift').waymarks.some(p=>p.kind==='trail'&&p.d>4900))
  const ice=at('serac-windows'),area=firnhallow.areas.find(q=>q.id==='icefall')
  assert.ok(ice.gates.every(g=>g.d>=area.d[0]&&g.d<=area.d[1]&&g.x>=area.x[0]&&g.x<=area.x[1]))
  assert.ok(seen[ice.id].some(o=>o.kind==='rock'))
  for(const id of ['forest-stitch','timber-weave'])assert.ok(seen[at(id).id].filter(o=>o.kind==='tree').length>50)
  const [D,X]=firnhallow.lifts.find(l=>l.id==='gondola').board
  assert.ok(distance(at('last-lift').end,{d:D,x:X})<10)
})
test('a slow rider arms in person; failed runs do not overwrite saved medals; mountain stores stay separate',()=>{
  const original='{"duck-village":{"medal":"silver","score":36}}',map=new Map([[trialSaveKey,original],['aw2.player','other progress']]),writes=[]
  const store={getItem:k=>map.get(k),setItem(k,v){map.set(k,v);writes.push(k)}}
  const s=at('last-lift'),t=controller(store)
  assert.ok(!t.arm('duck-village',rider(s.start)))
  assert.ok(!t.arm(s.id,rider({...s.start,x:s.start.x+20})))
  t.step({...rider(s.start),speed:15},{tuck:true});assert.equal(t.mode,'idle')
  const start=t0=>{
    t.step(rider(s.start,t0),{});assert.equal(t.mode,'armed')
    t.step(rider(s.start,t0+.25),{tuck:true});assert.equal(t.mode,'running')
  }
  start(1)
  for(let i=1;i<=200;i++){
    const p=s.path(s.start.d+(s.end.d-s.start.d)*i/200)
    t.step(rider(p,1.25+30*i/200),{})
  }
  assert.equal(t.result.medal,'gold');assert.deepEqual(writes,[key]);t.leave()
  t.step(rider({...s.start,d:s.start.d-45},40),{});start(41)
  t.step({...rider(s.start,42),falls:1},{});assert.equal(t.result.medal,'none')
  assert.equal(controller(store).marks[s.id].score,30);assert.deepEqual(writes,[key])
  assert.equal(map.get(trialSaveKey),original);assert.equal(map.get('aw2.player'),'other progress')
  assert.ok(!createTrials({store}).siteById(s.id));assert.deepEqual(createTrials({store}).marks['duck-village'],{medal:'silver',score:36})
})
test('all ten physically rideable for gold with both gears, without synthetic checkpoints',async()=>{
  const {rideFirnhallowTrials}=await import('../tools/robot-firnhallow-trials.mjs')
  const rows=rideFirnhallowTrials()
  assert.equal(rows.length,20)
  for(const s of sites)for(const board of [false,true]){
    const r=rows.find(r=>r.id===s.id&&r.board===board)
    assert.ok(r,s.name);assert.equal(r.medal,'gold',s.name+' '+(board?'board':'skis')+': '+r.label)
    assert.ok(r.ticks>100&&r.seconds>0&&r.speed>0)
  }
})
