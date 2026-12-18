import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {liftFor,liftNames,dragKind,createPass,tiers} from '../src/lifts.js'
import {dragLine} from '../src/chairlift.js'

function memory(initial=null){
  let value=initial
  return {getItem:()=>value,setItem:(k,v)=>{value=v},get value(){return value}}
}
test('every run has a lift, and drag lifts have a line to ride',()=>{
  const seen=new Set()
  for(const [n,m] of mountains.entries())for(const r of m.runs.keys()){
    const c=makeCourse(n,r),kind=liftFor(c)
    assert.ok(liftNames[kind],m.name+' '+r)
    seen.add(kind)
    if(kind==='button'||kind==='tbar'){
      assert.equal(kind,dragKind(c))
      const line=dragLine(c)
      assert.ok(line&&line.d1>line.d0+100)
      // The tow track stays off the piste all the way up.
      for(let d=line.d0;d<=line.d1;d+=5)assert.ok(line.at(d)<c.center(d)-c.half(d)-5)
    }
  }
  assert.deepEqual([...seen].sort(),Object.keys(liftNames).sort())
})
test('the pass counts rides and is upgraded, never locked',()=>{
  const db=memory(),pass=createPass(db,mountains,'k',()=>1765432100123)
  assert.equal(pass.view().total,0)
  assert.equal(pass.view().tier,'Day pass')
  assert.equal(pass.view().number,'')
  const first=pass.scan('vento','chair',420)
  assert.deepEqual(first,{ok:true,first:true,here:1,total:1,tier:'Day pass',upgraded:false})
  assert.match(pass.view().number,/^AW \d{3} \d{3}$/)
  for(let i=0;i<6;i++)assert.equal(pass.scan('vento','button',100).upgraded,false)
  const eighth=pass.scan('arolla','gondola',600)
  assert.equal(eighth.upgraded,true)
  assert.equal(eighth.first,true)
  assert.equal(eighth.tier,'Week pass')
  const v=createPass(db,mountains,'k').view()
  assert.equal(v.total,8)
  assert.equal(v.climbed,420+600+600)
  assert.deepEqual(v.resorts,['vento','arolla'])
  assert.deepEqual(v.by,{button:6,tbar:0,chair:1,gondola:1})
  assert.deepEqual(v.next,{name:'Season pass',left:22})
  assert.equal(tiers.at(-1).name,'Lifetime pass')
})
test('bad scans and damaged saves are refused without losing play',()=>{
  const pass=createPass(memory(),mountains)
  for(const bad of [['nowhere','chair',100],['vento','rocket',100],['vento','chair',0],['vento','chair',NaN]])assert.equal(pass.scan(...bad).ok,false)
  assert.equal(pass.view().total,0)
  for(const db of [undefined,memory('{'),memory('{"issued":1,"climbed":-4,"rides":{}}'),memory('{"issued":1,"climbed":4,"rides":{"vento":{"chair":-1}}}')]){
    const p=createPass(db,mountains)
    assert.equal(p.view().saved,false)
    assert.equal(p.scan('vento','chair',300).ok,true)
    assert.equal(p.view().total,1)
  }
})
