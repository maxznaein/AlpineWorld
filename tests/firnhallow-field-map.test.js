import test from 'node:test'
import assert from 'node:assert/strict'
import {firnhallow,openCourse} from '../src/open-firnhallow.js'
import {firnhallowTrialSites,firnhallowTrialSaveKey} from '../src/firnhallow-trials.js'
import {createTrials} from '../src/tarnholt-trials.js'
import {createRideMap,trialGuide} from '../src/ride-map.js'
import {openCourse as tarnholtCourse} from '../src/open-mountain.js'
import {addFieldWaymarks} from '../src/field-waymarks.js'
import {Parts} from '../src/mesh.js'
const pins=s=>[...s.matchAll(/data-trial-sign="([^"]+)" transform="translate\(([-.\d]+) ([-.\d]+)\)"/g)].map(m=>[m[1],+m[2],+m[3]])
test('ten native pins, including the off-piste ice lane, fit the guide and match the live field map on Firnhallow',()=>{
  const c=openCourse(),sites=firnhallowTrialSites(),r={...sites[0].start,yaw:0},trials=createTrials({sites,saveKey:firnhallowTrialSaveKey})
  const state={c,r,world:{camera:{position:{x:r.x,z:-r.d},quaternion:{x:0,y:0,z:0,w:1}}},courses:()=>[],trials}
  const live=createRideMap(()=>state,()=>true)(),guide=trialGuide(trials,r,true,c)
  assert.equal(c.map,firnhallow)
  assert.equal((guide.match(/data-d6-trail=/g)||[]).length,c.map.pistes.length)
  assert.deepEqual(pins(guide),pins(live));assert.equal(pins(guide).length,10)
  for(const [id,x,y] of pins(guide)){assert.ok(x>=13&&x<=976&&y>=40&&y<=950,id+' marker clipped')}
  for(const s of sites)assert.ok(guide.includes(s.name),s.name)
  assert.doesNotMatch(guide,/Tarnholt|Wanderer|data-do=/)
  const old=createTrials(),t=tarnholtCourse()
  assert.equal(trialGuide(old,r,true),trialGuide(old,r,true,t))
  assert.equal(pins(trialGuide(old,r,true,t)).length,22)
})
test('local route paint is finite, hugs the actual snow and never adds a scoring gate',()=>{
  const c=openCourse(),sites=firnhallowTrialSites()
  const supported=new Set()
  for(const site of sites){
    const saved=JSON.stringify(site.gates),b=new Parts()
    if(!site.waymarks?.length)continue
    for(const p of site.waymarks){supported.add(p.kind);assert.ok(p.d>=site.start.d&&p.d<=site.end.d)}
    addFieldWaymarks(b,c,site.waymarks)
    const g=b.geo(),pos=g.getAttribute('position')
    assert.ok(pos.count>0)
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),d=-pos.getZ(i)
      assert.ok([x,y,d].every(Number.isFinite));assert.ok(Math.abs(y-c.heightAt(x,d))<2,site.name)
    }
    g.dispose();assert.equal(JSON.stringify(site.gates),saved)
  }
  assert.deepEqual([...supported].sort(),['pocket','ribbon','trail'])
})
