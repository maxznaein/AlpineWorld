// Off the piste (offpiste.js): steering by hand in free ride, the powder
// beside the run can be ridden; everybody else keeps the old side bound.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,tick,step,still} from '../src/physics.js'
import {classic} from '../src/goals.js'
import {colliders,contact,hard} from '../src/solids.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {gondolaLine} from '../src/gondola.js'
import {liftPlan} from '../src/lift-plan.js'
import {band,edge,deepest} from '../src/offpiste.js'
const {abs,sin,cos,max,min}=Math

const built=(m,r,mode='free')=>{const c=makeCourse(m,r,{},mode);c.solids=colliders(c,propsOf(c),solidsOf(c));return c}
const out=(c,r)=>abs(r.x-c.center(r.d))-c.half(r.d)
function start(c,{d,side,speed=9}){
  const r=spawn(c,false),x=c.center(d)+side*(c.half(d)-1)
  Object.assign(r,{x,d,yaw:c.direction(d)+side*.3,speed,time:5})
  r.y=r.ground=c.heightAt(x,d)
  return r
}
// Holds a heading out into the powder, `lean` off the run's own line.
const outward=(r,c,side,lean=.35)=>({...still(),tuck:r.speed<4,steer:max(-1,min(1,(c.direction(r.d)+side*lean-r.yaw)*3))})

test('the powder is wide where it is open, never narrower than the old bound, and closes smoothly',()=>{
  for(let m=0;m<mountains.length;m++){
    const c=makeCourse(m,0,{},'free')
    let open=0,n=0
    for(const s of [-1,1])for(let d=0;d<c.length;d+=1){
      const w=band(c,d,s)
      assert.ok(w>=edge-1e-9&&w<=deepest+1e-9,`${mountains[m].id} ${d}: ${w}`)
      assert.ok(abs(w-band(c,d+1,s))<=.25,`${mountains[m].id} ${d}: a jump in the bound`)
      if(d>80&&d<c.length-120){n++;open+=w>9}
    }
    assert.ok(open/n>.35,`${mountains[m].id}: open for ${(100*open/n).toFixed(0)}% of the run`)
    for(const s of [-1,1])for(const d of [0,12,c.length-20,c.length])assert.equal(band(c,d,s),edge,'start and finish as they were')
  }
})

test('a rider heading into the powder for 20 s rides it, goes through nothing and stays on the drawn snow',()=>{
  let far=0
  for(let m=0;m<mountains.length;m++)for(const side of [-1,1]){
    const c=built(m,0),at=`${mountains[m].id} ${side}`
    const r=start(c,{d:150,side});let deep=0,stay=0
    for(let i=0;i<120*20&&!r.ended;i++){
      tick(r,c,outward(r,c,side),step,false)
      const o=out(c,r)
      deep=max(deep,o)
      assert.ok(o<=band(c,r.d,Math.sign(r.x-c.center(r.d)))+.5,`${at}: ${o.toFixed(2)} m out at ${r.d.toFixed(0)}`)
      assert.ok([r.x,r.d,r.y,r.speed,r.yaw].every(Number.isFinite),at)
      let inside=false
      if(r.contact)assert.ok(abs(r.y-c.heightAt(r.x,r.d))<1e-6,at+': on the snow')
      for(const k of c.solids)if(hard(k.kind)&&abs(k.d-r.d)<k.R+1&&r.y<k.top){
        // Pushed off one rock the rider can touch the next for a tick; staying in is going through.
        const hit=contact(k,r.x,r.d)
        if(hit&&hit.pen>.3)inside=true
      }
      stay=inside?stay+1:0
      assert.ok(stay<4,`${at}: inside something solid at ${r.d.toFixed(0)}`)
    }
    far+=deep>6
  }
  assert.ok(far>=mountains.length,'most of them got well off the piste: '+far)
})

test('every lift tower inside the band is solid, and the stations are outside it',()=>{
  for(let m=0;m<mountains.length;m++)for(let q=0;q<3;q++){
    const c=built(m,q),l=liftPlan(c),g=gondolaLine(c),at=`${mountains[m].id}/${q}`
    for(const p of [...l.nodes,...g.towers]){
      const s=Math.sign(p.x-c.center(p.d)),o=abs(p.x-c.center(p.d))-c.half(p.d)
      if(o-.6<band(c,p.d,s))assert.ok(c.solids.some(k=>k.kind==='tower'&&abs(k.x-p.x)<.01&&abs(k.d-p.d)<.01),`${at}: tower at ${p.d.toFixed(0)}`)
    }
    for(const p of [l.nodes[0],l.nodes.at(-1)])for(let u=-6;u<=6;u++)assert.equal(band(c,p.d+u,l.side),edge,at+': chair station')
  }
})

test('deeper is slower, and nobody is left stuck',()=>{
  const c=built(0,0)
  // The same slope and heading at three depths, held for eight seconds.
  const flat={...c,center:()=>0,direction:()=>0,half:()=>15,heightAt:(x,d)=>-.3*d,surface:c.surface,pack:null,wind:null,trees:[],solids:[],length:5000,gates:[]}
  const speeds=[2,6,11].map(o=>{
    const r=spawn(flat,false);Object.assign(r,{x:15+o,d:300,speed:10,time:5});r.y=r.ground=flat.heightAt(r.x,r.d)
    for(let i=0;i<120*8;i++)tick(r,flat,still(),step,false)
    return r.speed
  })
  assert.ok(speeds[0]>speeds[1]+.2&&speeds[1]>speeds[2]+.2,speeds.map(v=>v.toFixed(1)).join(' > '))
  assert.ok(speeds[2]>2.5,'still sliding in the deepest: '+speeds[2])
})

test('races, the assist and the medal pilot keep the old bound',()=>{
  for(const [mode,assist,o] of [['race',false,null],['slalom',false,null],['free',true,null],['free',false,classic]]){
    const c=built(0,0,mode),r=start(c,{d:150,side:1})
    let most=0
    for(let i=0;i<120*12&&!r.ended;i++){tick(r,c,outward(r,c,1),step,assist,()=>{},o);most=max(most,out(c,r))}
    assert.ok(most<=edge+.35,`${mode} ${assist}: ${most.toFixed(2)}`)
  }
})
