import test from 'node:test'
import assert from 'node:assert/strict'
import {peakCount,validCourse} from '../src/config.js'
import {makeCourse,mountains,soloRun,towSheave} from '../src/trails.js'
import {expansion2} from '../src/expansion-2.js'
import {levelOf} from '../src/identity.js'
import {propsOf} from '../src/scenery.js'
import {shape,contact} from '../src/solids.js'
const ids=['isvel','karnvoss','ildervale','sereclast']
const ceilings={green:.15,blue:.25,red:.40}
test('the second atlas is appended, solo-only, and any existing index keeps its identity',()=>{
  assert.equal(peakCount,9)
  assert.deepEqual(mountains.slice(0,12).map(m=>m.id),['vento','arolla','kestrel','asahi','lumiere','boreal','tasman','cairn','condor','vambril','thimbrake','purliven'])
  assert.deepEqual(mountains.slice(12).map(m=>m.id),ids.slice(0,expansion2.length))
  assert.ok(expansion2.length===2||expansion2.length===4)
  assert.equal(mountains.length,12+expansion2.length)
  assert.ok(validCourse('8-4')&&!validCourse('9-0'))
  for(let n=12;n<mountains.length;n++)for(let r=0;r<mountains[n].all.length;r++)assert.ok(soloRun(r,n)&&!validCourse(n+'-'+r))
})
test('the new groomed runs have the intended grades, clear edges and a physical finish tow',()=>{
  for(let n=12;n<mountains.length;n++)for(let r=0;r<7;r++){
    const m=mountains[n],c=makeCourse(n,r,{},'free')
    assert.equal(m.all.length,12)
    assert.ok(c.length>=1500&&c.length<=4000,c.name)
    const defined=levelOf(n,r).level,h=d=>c.heightAt(c.center(d),d)
    if(defined in ceilings){
      assert.equal(c.level,defined,c.name)
      for(let d=0;d+60<=c.length;d++)assert.ok(h(d)-h(d+60)<=60*ceilings[defined]+.01,c.name+' at '+d)
    }
    assert.ok(c.tow&&c.length-c.tow.d1<=35&&c.length-c.tow.d1>=0,c.name)
    const tx=c.tow.at(c.tow.d1)+towSheave
    assert.ok(Math.abs(tx-c.center(c.tow.d1))>=c.half(c.tow.d1)+5,c.name)
    const positions=propsOf(c).filter(p=>(p.kind==='tree'||p.kind==='rock')&&p.d>0&&p.d<c.length)
    for(const p of positions){
      const o=shape(p)
      if(Math.abs(p.x-c.center(p.d))-o.R>c.half(p.d)+3)continue
      for(let d=Math.max(0,p.d-o.R);d<=Math.min(c.length,p.d+o.R);d+=.25){
        const x=c.center(d),w=c.half(d)
        const u=Math.max(x-w,Math.min(x+w,p.x))
        assert.ok(!contact(o,u,d,0)&&!contact(o,x-w,d,0)&&!contact(o,x+w,d,0),c.name+' '+p.kind+' at '+d)
      }
    }
  }
})
