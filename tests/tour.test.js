import test from 'node:test'
import assert from 'node:assert/strict'
import {createTour,chapters} from '../src/tour.js'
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
    if(i===7){while(t.view().index<chapters.length-1)playChapter(t);assert.equal(race(t,'a'),'partial');assert.equal(race(t,'b'),'partial');assert.equal(race(t,'c'),'complete');break}
    assert.equal(race(t,i===6?'b':'a'),status==='complete-chapter'?'advanced':status)
  }
  const t=createTour(peaks,db)
  assert.equal(t.view().current,null)
  assert.equal(t.view().completed.length,chapters.length)
  assert.equal(race(t),'ignored')
})
function playChapter(t){
  const c=t.view().current,ids=c.route!=null?[String(c.route)]:['0','1','2'].slice(0,c.routes)
  let out
  for(const id of ids)out=t.finish(t.begin({peakId:c.peakId,mode:c.mode,runId:id}),{finished:true,gatePenalties:0,landedJumps:c.jumps})
  assert.ok(['advanced','complete'].includes(out.status),c.title+' '+out.status)
  return out
}
test('eighteen chapters in three acts visit every peak and every run',()=>{
  assert.equal(chapters.length,18)
  const seen=new Set()
  for(const c of chapters.slice(12)){assert.equal(c.routes,3);seen.add(c.peak)}
  assert.equal(seen.size,6)
  const t=createTour(peaks,memory())
  const acts=[]
  while(t.view().current){const out=playChapter(t);if(out.act)acts.push(out.act)}
  assert.deepEqual(acts,['Storm season','The long traverse'])
})
test('act two rules: named run, several jumps and old saves continue',()=>{
  const db=memory(JSON.stringify({index:6,runs:[]}))
  const t=createTour(peaks,db),c=t.view().current
  assert.equal(c.title,'Front line')
  assert.equal(t.begin({peakId:c.peakId,mode:c.mode,runId:'0'}),null)
  playChapter(t)
  assert.equal(race(t,'a',{finished:true,landedJumps:2}),'retry')
  assert.equal(race(t,'a',{finished:true,landedJumps:3}),'advanced')
  assert.equal(createTour(peaks,memory(JSON.stringify({index:12,runs:['0','1']}))).view().runs.length,2)
  assert.equal(createTour(peaks,memory(JSON.stringify({index:12,runs:['0','1','2']}))).view().saved,false)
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
  for(const db of [undefined,memory('{'),memory('{"index":19,"runs":[]}')]){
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
