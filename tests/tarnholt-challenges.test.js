import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openCourse,lines} from '../src/open-mountain.js'
import {shape} from '../src/solids.js'
import {challengeSites,beginChallenge,stepChallenge,medalFor} from '../src/tarnholt-challenges.js'
import {ride} from '../tools/robot-tarnholt.mjs'
const sites=challengeSites(),pilot=s=>({x:s.start.x,d:s.start.d,time:0,contact:true,speed:0,hits:0,falls:0})
test('all 22 invitations have distinct IDs, names and events; the original twelve retain their pistes',()=>{
 assert.equal(sites.length,22);const originals=sites.slice(0,12)
 for(const key of ['id','kind','name'])assert.equal(new Set(sites.map(s=>s[key])).size,22,key)
 for(const key of ['piste'])assert.equal(new Set(originals.map(s=>s[key])).size,12,key)
 for(const s of sites){assert.ok(s.start.d<s.end.d);assert.equal(s.thresholds.length,3);for(let i=1;i<s.gates.length;i++)assert.ok(s.gates[i].d>s.gates[i-1].d)}
})
test('a moved piste carries each mark with it even when its place in the catalogue changes',()=>{
 const routes=lines.map(q=>({...q,from:q.from+83,to:q.to+83,cx:q.cx.map(x=>x+37)})).reverse()
 const moved=challengeSites(routes)
 for(const s of sites){const t=moved.find(z=>z.id===s.id)
   for(const [i,p] of [s.start,...s.gates,s.end].entries()){const q=[t.start,...t.gates,t.end][i]
     assert.ok(Math.abs(q.x-p.x-37)<.001);assert.ok(Math.abs(q.d-p.d-83)<.001)}
 }
 const l=lines[0],stretch=challengeSites([{...l,to:l.to+100}])[0]
 assert.ok(stretch.end.d>sites[0].end.d)
})
test('inclusive thresholds in both directions; NaN and no finish get no medal',()=>{
 for(const s of sites){
   s.thresholds.forEach((n,i)=>assert.equal(medalFor(s,n),['bronze','silver','gold'][i]))
   assert.equal(medalFor(s,s.thresholds[0]+(s.better==='less'?1:-1)), 'none')
   for(const n of [NaN,null,Infinity])assert.equal(medalFor(s,n),'none')
 }
})
test('fall and teleport cannot produce a medal, and an ended result is immutable on later ticks',()=>{
 const s=sites[0]
 for(const event of [{falls:1},{d:s.end.d+200}]){
   const r=pilot(s),a=beginChallenge(s,r),mark=stepChallenge(a,{...r,time:.02,...event})
   assert.equal(mark.medal,'none');assert.equal(mark.score,null)
   assert.equal(stepChallenge(a,{...r,time:1}),mark)
 }
})
test('actual contact fails the clean line and a crossed marker does not count outside its opening',()=>{
 const clean=sites.find(s=>s.kind==='clean'),r=pilot(clean)
 assert.match(stepChallenge(beginChallenge(clean,r),{...r,time:.02,touched:.6}).reason,/contact/)
 const s=sites[0],g=s.gates[0],bad={...pilot(s),d:g.d-.3,x:g.x+g.half*Math.hypot(1,g.slope)+2}
 const a=beginChallenge(s,bad)
 assert.equal(stepChallenge(a,{...bad,time:.1,d:g.d+.3}),null);assert.equal(a.gate,1);assert.equal(a.points,0)
})
test('44 achievable golds: every challenge ridden under game physics on skis and a board',()=>{
 const c=openCourse(null,shape)
 for(const s of sites)for(const board of [false,true]){const mark=ride(c,s,board)
  assert.equal(mark.medal,'gold',JSON.stringify(mark));assert.ok(mark.seconds>1&&mark.ticks>120)}
})
