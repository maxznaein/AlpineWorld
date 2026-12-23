import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {lastLineKey,lastLineLimit,lastLineStore,loadLastLine,keepLastLine,recordKey} from '../src/save.js'
import {lineLandmark,lineCrossing,lastLineCue,ghostState} from '../src/goals.js'
const trace=(v=150,x=0)=>Array.from({length:100},(_,i)=>[x,i*v,-i*8,0,0])
const stores=()=>{
  const map=new Map()
  return {map,read:(k,f)=>map.get(k)??f,write:(k,v)=>{map.set(k,v);return true}}
}
const free=(m=0,i=0)=>makeCourse(m,i,{},'free')
test('first ride has no ghost, next ride loads the previous trace and replaces it on completion',()=>{
  const s=stores(),c=free(),key=lastLineKey(c,false)
  assert.equal(loadLastLine(key,s.read),null)
  assert.ok(keepLastLine(key,trace(),s.read,s.write))
  const first=loadLastLine(key,s.read)
  assert.deepEqual(first,trace())
  assert.ok(ghostState(first,2,c),'uses the existing ghost sampler')
  keepLastLine(key,trace(177,200),s.read,s.write)
  assert.deepEqual(loadLastLine(key,s.read),trace(177,200))
  assert.equal(s.map.get(lastLineStore).length,1)
})
test('different mountain, route, equipment and race cannot pick up a Free Ride ghost',()=>{
  const s=stores(),c=free(),race=makeCourse(0,0,{},'race'),key=lastLineKey(c,false),raceKey='ghost.'+recordKey(race,'race',{board:false,prefs:{assist:false}})
  s.write(raceKey,trace(200))
  keepLastLine(key,trace(),s.read,s.write)
  for(const k of [lastLineKey(free(1),false),lastLineKey(free(0,1),false),lastLineKey(c,true),lastLineKey(race,false),lastLineKey({...c,dayKey:'storm'},false)])assert.equal(loadLastLine(k,s.read),null)
  assert.deepEqual(s.map.get(raceKey),trace(200))
})
test('last rides are bounded; a quota error cannot wipe a previously saved ride',()=>{
  const s=stores()
  for(let i=0;i<9;i++)keepLastLine(lastLineKey(free(i),false),trace(),s.read,s.write)
  assert.equal(s.map.get(lastLineStore).length,lastLineLimit)
  assert.equal(loadLastLine(lastLineKey(free(0),false),s.read),null)
  const key=lastLineKey(free(8),false)
  assert.equal(keepLastLine(key,trace(180),s.read,()=>{throw Error('quota')}),false)
  assert.deepEqual(loadLastLine(key,s.read),trace())
})
test('one truthful comparison at a common landmark; partial or reverse traces are not crossings',()=>{
  const mark={name:'Sun Deck',d:85},state={},before=lineCrossing(trace(),mark.d)
  assert.ok(lineLandmark(free()).d>55)
  assert.equal(lastLineCue(before,trace(167,200).slice(0,10),mark,state),null)
  assert.equal(lastLineCue(before,trace(167,200),mark,state),'Sun Deck: 2 m farther right, 6 km/h faster than last time.')
  assert.equal(lastLineCue(before,trace(167,200),mark,state),null)
  assert.equal(lineCrossing(trace().reverse(),mark.d),null)
})
