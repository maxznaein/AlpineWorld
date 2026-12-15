import test from 'node:test'
import assert from 'node:assert/strict'
import {createTour} from '../src/tour.js'
const peaks=Array.from({length:6},(_,i)=>({id:String(i),name:i?'Test '+i:'Vento'}))
function memory(initial=null){
  let value=initial
  return {getItem:()=>value,setItem:(k,v)=>{assert.match(k,/^alpineworld\.tour\.v1\./);value=v}}
}
function race(t,runId='a',result={finished:true,gatePenalties:0,landedJumps:1}){
  return t.finish(t.begin({...t.view().current,runId}),result).status
}
test('full tour with reload between every race',()=>{
  const db=memory()
  for(const [i,status] of ['advanced','advanced','advanced','advanced','partial','repeat','complete-chapter','complete'].entries()){
    const t=createTour(peaks,db)
    assert.equal(race(t,i===6?'b':'a'),status==='complete-chapter'?'advanced':status)
  }
  const t=createTour(peaks,db)
  assert.equal(t.view().current,null)
  assert.equal(t.view().completed.length,6)
  assert.equal(race(t),'ignored')
})
test('wrong mode, peak, cancelled and stale results cannot award progress',()=>{
  const t=createTour(peaks,memory()), valid={peakId:'0',mode:'free',runId:'a'}
  for(const change of [{mode:'park'},{peakId:'2'},{runId:''}]) assert.equal(t.begin({...valid,...change}),null)
  const a=t.begin(valid),b=t.begin(valid)
  assert.equal(t.finish(a,{finished:true}).status,'ignored')
  t.cancel()
  assert.equal(t.finish(b,{finished:true}).status,'ignored')
  assert.equal(race(t,'a',{finished:false}),'unfinished')
  assert.equal(t.view().index,0)
})
test('positive evidence required for clean gates and landed jump',()=>{
  const t=createTour(peaks,memory())
  race(t)
  for(const gatePenalties of [1,undefined,'0']) assert.equal(race(t,'a',{finished:true,gatePenalties}),'retry')
  race(t);race(t)
  for(const landedJumps of [undefined,0,-1,true]) assert.equal(race(t,'a',{finished:true,landedJumps}),'retry')
  assert.equal(t.view().index,3)
})
test('blocked and malformed storage allow play',()=>{
  for(const db of [undefined,memory('{'),memory('{"index":7,"runs":[]}')]){
    const t=createTour(peaks,db)
    assert.equal(t.view().saved,false)
    assert.equal(race(t),'advanced')
    assert.equal(t.view().saved,!!db)
  }
})
test('reject duplicate peaks or incorrect start',()=>{
  assert.throws(()=>createTour(peaks.slice().reverse()))
  assert.throws(()=>createTour(peaks.map(p=>({...p,id:'0'}))))
})
