import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {summitTrailChoice} from '../src/roam.js'
import {roamSummitBoard} from '../src/ui.js'

test('each summit lists every run of its own mountain, including expansion mountains and added runs',()=>{
  assert.ok(mountains.length>9)
  for(const [n,m] of mountains.entries()){
    const courses=m.all.map((_,r)=>makeCourse(n,r,{},'free'))
    const current=courses[5],html=roamSummitBoard(current,courses)
    assert.ok(html.includes(m.name+' · Summit station'))
    const actions=[...html.matchAll(/data-do="roam-summit-run:(\d+),(\d+)"/g)]
    assert.equal(actions.length,m.all.length)
    assert.deepEqual(new Set(actions.map(a=>+a[1])),new Set([n]))
    assert.deepEqual(actions.map(a=>+a[2]).sort((a,b)=>a-b),m.all.map((_,i)=>i))
    for(const {name} of courses)assert.ok(html.includes(name),name)
    assert.match(html,new RegExp(`data-do="roam-summit-run:${n},5" class="course primary" aria-current="true"[^]*?<b>Keep skiing</b>`))
    assert.doesNotMatch(html,/roam-peak|Previous mountain|Next mountain|id="clock"|score|medal/i)
  }
})

test('choosing the live trail is classified as keeping it, not starting again; another trail loads separately',()=>{
  const n=mountains.length-1,current=makeCourse(n,6,{},'free')
  assert.deepEqual(summitTrailChoice(current,n+',6'),{n,r:6,keep:true})
  for(const r of [0,1,2,3,4,5])assert.deepEqual(summitTrailChoice(current,n+','+r),{n,r,keep:false})
})

test('non-canonical, out-of-range, and other mountain choices cannot be selected',()=>{
  const current=makeCourse(0,0,{},'free')
  for(const token of [null,undefined,[],{},0,'','0','0,','0,-0','0,+1','0,-1','0,12','01,1','0,01','0,1\n','0,1 ','0, 1','0,1,2','0,1:2','0,1.0','0,1e0','0,Infinity','0,9007199254740992','0,constructor','0,__proto__','1,0','11,6'])assert.equal(summitTrailChoice(current,token),null,String(token))
  assert.equal(summitTrailChoice(null,'0,0'),null)
  const html=roamSummitBoard(current,[current,makeCourse(1,1,{},'free')])
  assert.doesNotMatch(html,/roam-summit-run:1,1/)
})
