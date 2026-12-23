import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,step} from '../src/physics.js'
import {pilot,ghostState,gap} from '../src/goals.js'
import {makeGhostSpec,buildFriendGhost,parseFriendGhost,sameGhostSpec,listOwnGhosts,keepOwnGhost,
  loadImportedGhost,keepImportedGhost,clearImportedGhost,maxGhostBytes,ownLimit} from '../src/friend-ghost.js'

const prefs={assist:true,gentle:true,quickup:false,learn:false}
const profile={board:false,prefs,name:'Private profile',room:'PRIVATE-ROOM'}
function run({mode='race',board=false,day=null,settings=prefs,tech=4}={}){
  const c=makeCourse(0,0,{},mode,day),r=spawn(c,board);r.tech=tech
  for(let i=0;i<108000&&!r.ended;i++)tick(r,c,{steer:pilot(c,r)||0,tuck:true},step,settings.assist,undefined,settings)
  assert.ok(r.ended)
  const spec=makeGhostSpec(c,{...profile,board,prefs:settings},tech)
  const ghost=buildFriendGhost(spec,r.result,r.trace)
  assert.ok(ghost);return {c,r,ghost,spec}
}
const {c,r,ghost,spec}=run()
const text=JSON.stringify(ghost)
const copy=structuredClone
const mem=()=>{
  const rows=new Map([['best.legacy',{keep:true}],['medals',{gold:true}]])
  return {rows,get:(k,def)=>copy(rows.get(k)??def),set:(k,v)=>{rows.set(k,copy(v));return true},remove:k=>rows.delete(k)}
}

test('a real ski race uses its native ten-Hz trace and official time, with no identifying fields',()=>{
  const file=parseFriendGhost(text)
  assert.equal(JSON.stringify(file),text)
  assert.equal(file.result,r.result);assert.deepEqual(file.trace,JSON.parse(JSON.stringify(r.trace)))
  assert.deepEqual(Object.keys(file).sort(),['format','result','spec','trace','version'])
  assert.ok(!text.includes(profile.name)&&!text.includes(profile.room))
  assert.ok(ghostState(file.trace,2,c))
  assert.ok(Math.abs(gap(file.trace,{d:file.trace[20][1]/100,time:2},{i:0}))<.1)
})
for(const [i,mode] of ['slalom','downhill','cross','glade','bumps'].entries()){
  test(mode+' uses real native physics and round-trips matching settings',()=>{
    const board=i%2===0
    const a=run({mode,board,day:{hour:2,sky:5},settings:{...prefs,learn:true},tech:3})
    const b=parseFriendGhost(JSON.stringify(a.ghost))
    assert.ok(b);assert.equal(b.spec.board,board);assert.equal(b.spec.tech,3);assert.equal(b.spec.day,'2-k5')
    assert.equal(b.result,a.r.result);assert.ok(sameGhostSpec(a.spec,b.spec));assert.ok(!sameGhostSpec(spec,b.spec))
  })
}
test('course, geometry, weather, all tuning, sport and physics-aid changes do not silently match',()=>{
  const different=makeGhostSpec(makeCourse(1,1,{},'race'),profile,4)
  assert.ok(different);assert.equal(sameGhostSpec(spec,different),false)
  for(const [k,v] of Object.entries({peak:'no-such-peak',route:99,seed:0,mode:'slalom',line:0,length:44,day:'2-1',board:true,assist:false,gentle:false,quickup:true,learn:true,tech:2})){
    assert.equal(sameGhostSpec(spec,{...spec,[k]:v}),false,k)
  }
  for(const k of Object.keys(spec.tuning)){
    const tuning={...spec.tuning,[k]:spec.tuning[k]+(k==='powder'?1:5)}
    assert.equal(sameGhostSpec(spec,{...spec,tuning}),false,k)
  }
  assert.ok(sameGhostSpec(spec,{...spec,tuning:Object.fromEntries(Object.entries(spec.tuning).reverse())}))
  assert.equal(makeGhostSpec(c,{board:false,prefs:{...prefs,learn:true}},undefined),null)
  assert.ok(!sameGhostSpec({...spec,learn:true,tech:1},{...spec,learn:true,tech:2}))
})
test('untimed free roam, park and story are excluded; bounded course identities only',()=>{
  for(const cc of [{...c,open:true},{...c,park:true},{...c,m:{...c.m,dark:true}},{...c,mode:'park'},{...c,mode:'free'}]){
    assert.equal(makeGhostSpec(cc,profile,4),null)
  }
  for(const patch of [{mountain:999},{route:-1},{route:2000},{mode:'unknown'},{line:99},{seed:0},{length:1},{day:'2-5'},{tech:0},{tech:9},{assist:'true'},{tuning:{...spec.tuning,gates:10000}}]){
    assert.equal(parseFriendGhost(JSON.stringify({...ghost,spec:{...spec,...patch}})),null)
  }
})
test('malformed, oversized, surplus fields and private identifiers rejected rather than propagated',()=>{
  for(const source of [undefined,'','{}','[]','null','{','"hello"',' '.repeat(maxGhostBytes+1),
    '🗻'.repeat(Math.ceil(maxGhostBytes/4)+1),JSON.stringify({...ghost,version:2}),JSON.stringify({...ghost,format:'other'}),
    JSON.stringify({...ghost,room:profile.room}),JSON.stringify({...ghost,spec:{...spec,name:profile.name}}),
    '{"__proto__":{"name":"bad"},"format":"alpineworld.friend-ghost"}'
  ])assert.equal(parseFriendGhost(source),null)
  assert.equal({}.name,undefined)
})
test('invalid sample counts, channels, positions/scores and invented finish cannot become records',()=>{
  for(const tr of [[],[[]],new Array(9001).fill([0,0,0,0,0]),[...r.trace.slice(0,-1),[0,1,2,3]],
    [...r.trace.slice(0,-1),[0,1,2,3,Infinity]]])assert.equal(buildFriendGhost(spec,r.result,tr),null)
  for(const value of [-1,Infinity,NaN,0,r.result+1,r.result+10000])assert.equal(buildFriendGhost(spec,value,r.trace),null)
  for(const [i,k,val] of [[0,0,200],[0,1,120],[32,1,800000],[25,2,1.2],[24,3,701],[24,4,-301],[r.trace.length-1,1,c.length*100-1500]]){
    const tr=copy(r.trace);tr[i][k]=val;assert.equal(buildFriendGhost(spec,r.result,tr),null)
  }
  // A globally plausible trace still cannot start in mid-air or drift miles away from the actual trail.
  const floated=r.trace.map(row=>row.map((v,k)=>k===2?v+9000:v))
  assert.equal(parseFriendGhost(JSON.stringify({...ghost,trace:floated})),null)
  const outside=copy(r.trace);outside[60][0]+=6500
  assert.equal(parseFriendGhost(JSON.stringify({...ghost,trace:outside})),null)
})
test('real gate penalties remain in the official result; free-form fractional penalties are rejected',()=>{
  const raw=(r.trace.length-1)/10
  assert.ok(buildFriendGhost(spec,raw+4+.033,r.trace))
  assert.equal(buildFriendGhost(spec,raw+4.5,r.trace),null)
  assert.equal(buildFriendGhost({...spec,mode:'glade'},raw+2.033,r.trace),null)
})
test('true best per matching setup survives rereads; slower or tied race never overwrites it',()=>{
  const s=mem(),slower={...ghost,result:ghost.result+2}
  assert.ok(keepOwnGhost(slower,s.get,s.set));assert.ok(keepOwnGhost(ghost,s.get,s.set))
  assert.equal(keepOwnGhost(slower,s.get,s.set),false);assert.equal(keepOwnGhost(ghost,s.get,s.set),false)
  const alternate={...ghost,spec:{...spec,assist:false}}
  assert.ok(keepOwnGhost(alternate,s.get,s.set))
  assert.deepEqual(listOwnGhosts(s.get).map(g=>[g.spec.assist,g.result]),[[false,ghost.result],[true,ghost.result]])
  assert.equal(loadImportedGhost(s.get),null)
  assert.deepEqual(s.rows.get('best.legacy'),{keep:true});assert.deepEqual(s.rows.get('medals'),{gold:true})
})
test('two independent local stores allow an opted-in handoff, survive reload and forget independently',()=>{
  const a=mem(),b=mem()
  assert.ok(keepOwnGhost(ghost,a.get,a.set));assert.equal(loadImportedGhost(b.get),null)
  const file=JSON.stringify(listOwnGhosts(a.get)[0]), received=parseFriendGhost(file)
  assert.ok(keepImportedGhost(received,b.set));assert.deepEqual(listOwnGhosts(b.get),[])
  assert.equal(JSON.stringify(loadImportedGhost(b.get)),text);assert.equal(loadImportedGhost(a.get),null)
  assert.ok(!keepImportedGhost({...received,format:'bad'},b.set))
  assert.equal(JSON.stringify(loadImportedGhost(b.get)),text)
  assert.ok(clearImportedGhost(b.remove));assert.equal(loadImportedGhost(b.get),null)
  assert.equal(listOwnGhosts(a.get).length,1)
})
test('catalog is bounded and writing while storage is full preserves the previous save',()=>{
  const a=mem()
  for(let i=0;i<ownLimit+2;i++){
    const g={...ghost,spec:{...spec,day:Math.floor(i/5)+'-'+(i%5)}}
    assert.ok(keepOwnGhost(g,a.get,a.set))
  }
  const old=listOwnGhosts(a.get)
  assert.equal(old.length,ownLimit);assert.equal(old[0].spec.day,'1-2')
  const quota=()=>{throw new Error('quota')}
  assert.equal(keepOwnGhost(ghost,a.get,quota),false);assert.deepEqual(listOwnGhosts(a.get),old)
  assert.equal(keepImportedGhost(ghost,()=>false),false);assert.equal(keepImportedGhost(ghost,quota),false)
  assert.equal(loadImportedGhost(a.get),null);assert.equal(clearImportedGhost(quota),false)
  assert.deepEqual(listOwnGhosts(()=>({bad:true})),[]);assert.deepEqual(listOwnGhosts(()=>[null]),[])
  assert.equal(loadImportedGhost(()=>({bad:true})),null)
})
