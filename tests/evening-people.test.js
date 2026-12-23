// People on an evening under the lamps (weather 5, lifts open): fewer on the runs, more by the huts, collars up, hands in the
// pockets, some with a head torch.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Crowd,folkPlan,keepClear,place,SCHOOL} from '../src/folk.js'
import {pose,at,WIDTH,PELVIS,HAND,HEAD,usual} from '../src/crowd-pose.js'
import '../src/scenery.js'
const evening=r=>makeCourse(5,r,{},'free'),noon=r=>{const c=evening(r);c.m={...c.m,weather:0,type:'sun',sky:'Sunny'};return c}
const count=(c,which)=>folkPlan(c).list.filter(which).length

test('of an evening half as many are on the runs, no class among them, and more stand by the huts; rocks and trees stay where they are',()=>{
  let huts=0
  for(const r of [0,2,4]){
    const [late,day]=[evening(r),noon(r)],skis=a=>a.type==='cruise',by=a=>a.base&&a.type==='stand'&&!a.tool&&a.look[0]<10
    assert.ok(count(late,skis)<.6*count(day,skis)&&count(late,skis)>12,`${late.name} ${count(late,skis)} of ${count(day,skis)}`)
    assert.equal(count(late,a=>a.lag!=null),0)
    assert.ok(count(late,a=>a.look?.[0]===SCHOOL)<2) // one of the patrol wears that red too
    huts+=count(late,by)-count(day,by)
    assert.ok(count(late,a=>a.menu?.includes('pocket'))>8)
    assert.deepEqual(keepClear(late),keepClear(day))
  }
  assert.ok(huts>0,'by the huts '+huts)
})
test('closed for a night job there is still nobody but the operator',()=>{
  const c=evening(0);c.m={...c.m,dark:true}
  assert.equal(folkPlan(c).list.length,1)
})
test('some wear a head torch, and its glow is in the same draw as the people',()=>{
  const lit=c=>{
    const crowd=new Crowd(new T.Group(),c),hip=(q,s,k)=>q.row[8*at(HAND,s)+k]-q.row[8*PELVIS+k];crowd.setDetail(2);crowd.eye=new T.Vector3(c.center(200),c.heightAt(c.center(200),200)+3,-200)
    let torches=0,pockets=0
    for(let t=600;t<640;t+=2){crowd.update(t,200);crowd.draw();const out=crowd.near.filter(q=>q.torch&&q.drawn===crowd.frame).length;torches+=out
      // What is drawn: the lamp on the helmet, the hands at the hips.
      for(const q of crowd.near)if(q.drawn===crowd.frame&&q.row){assert.equal(q.row[8*HEAD+7],q.torch?1:0);if(q.pocket>.95&&[-1,1].every(s=>Math.abs(hip(q,s,5)-.1)<.02&&Math.abs(hip(q,s,6)-.06)<.02))pockets++}
    }
    assert.ok(torches)
    // The collars, and the four corners of the glow among what is drawn.
    for(const m of crowd.root.children)if(m.userData.crowd){
      const {index,attributes:{joint},drawRange}=m.geometry,late=c.m.weather===5,ends=index.array.slice(0,Math.min(index.count,drawRange.count))
      assert.equal('EVENING' in m.material.defines,late)
      // Three.js still has the lines the glow is put into.
      const s={...T.ShaderLib.lambert,uniforms:{}};m.material.onBeforeCompile(s,{getContextAttributes:()=>({antialias:true})})
      for(const [text,part] of [[s.vertexShader,/vTorch=bone/],[s.vertexShader,/joint\.x>98/],[s.fragmentShader,/vTag\.x>98/]])assert.match(text,part)
      assert.deepEqual([m.material.transparent,m.material.alphaToCoverage],[late,late])
      assert.equal(new Set(ends.filter(i=>joint.getX(i)===99)).size,late?4:0)
    }
    const skiers=crowd.all.filter(a=>a.type==='cruise')
    return {crowd,pockets,share:skiers.filter(a=>crowd.meet(a).torch).length/skiers.length}
  }
  const {crowd,share,pockets}=lit(evening(2))
  assert.ok(pockets)
  assert.ok(share>.2&&share<.65,'share '+share)
  assert.equal(crowd.root.children.length,lit(noon(2)).crowd.root.children.length)
})
test('whoever claps or cheers at the finish has the hands out of the pockets',()=>{
  const c=makeCourse(5,0,{},'race'),plan=folkPlan(c);let cheering=0
  c.skier={x:c.center(c.length),d:c.length,speed:12,down:0}
  for(let t=600;t<715;t+=5){
    c.fans={near:.98,joy:t%2?-99:t-1.5,woe:-99,t,d:c.length,down:false}
    for(const a of plan.list)if(a.fan!=null){const o=place(plan,a,t,c,{});if(o.cheer>.9||o.clap>.9){cheering++;assert.ok(o.pocket<.1)}}
  }
  assert.ok(cheering>20)
})
test('hands in the pockets are at the hips, inside the jacket',()=>{
  const row=pose(new Float32Array(4*WIDTH),0,2,0,0,0,0,0,0,undefined,0,0,{...usual,pocket:1})
  for(const s of [-1,1]){
    const [x,y,z]=[4,5,6].map(k=>row[8*at(HAND,s)+k]-(k===5?row[8*PELVIS+5]:0))
    assert.ok(s*x>.12&&s*x<.19&&y>.05&&y<.16&&z>0&&z<.1,[x,y,z].join())
  }
})
