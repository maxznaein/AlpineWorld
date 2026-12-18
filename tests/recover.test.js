// Getting going again after a fall or a stop, wherever it happens: on foot
// in a co-op shift, behind a net, and stopped with the rescue sled.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains,random} from '../src/trails.js'
import {spawn,step,tick,tumble} from '../src/physics.js'
import {encodeState} from '../src/race-protocol.js'
import {onward} from '../src/network.js'
import {move} from '../workspace/resort-actions.js'
import {RescueRun} from '../src/rescue.js'
import {colliders,contact,hard} from '../src/solids.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'

const ahead=(c,r)=>Math.max(-1,Math.min(1,(Math.atan((c.center(r.d+20)-r.x)/20)-r.yaw)*3))

test('walking back up to a ski in a co-op shift never sends the rider back to the menu',()=>{
  const c=makeCourse(0,0,{},'free'),r=spawn(c,false)
  for(let i=0;i<120*12;i++)tick(r,c,{steer:ahead(c,r),tuck:true,brake:false,jump:false},step,false,()=>{},{gentle:true})
  tumble(r,1,()=>{},{kind:'solid',speed:r.speed,dir:'front'})
  assert.ok(r.crash.gear.length,'a ski came off')
  const work={path:'',hits:0,hard:0,powder:0,arcs:0,cover:0,jolts:0,phase:''}
  const s={course:{length:c.length},starts:1,round:1},me={playing:true,result:null,begin:0,role:'school',lap:0}
  let previous=null,seq=0,floor=null,top=r.d,back=0,sent=0
  for(let i=0;i<120*40&&r.crash;i++){
    const ph=r.crash.phase
    tick(r,c,{steer:ph==='walk'?.6:0,tuck:false,brake:false,jump:ph==='rest'},step,false,()=>{},{gentle:true})
    top=Math.max(top,r.d);back=Math.max(back,top-r.d)
    if(i%32)continue // a pulse every ~265 ms, as network.js sends them
    const pose=encodeState(r)
    floor=onward(pose,floor,s.round+':'+me.lap)
    const m=move(s,me,{seq:++seq,pose,work},previous,[],1e12)
    if(m){previous={round:1,seq,movement:JSON.stringify(m)};sent++}
  }
  assert.equal(r.crash,null,'back on the skis')
  assert.ok(back>2,'the walk went back up the hill ('+back.toFixed(1)+' m)')
  assert.ok(sent>20)
})

test('the co-op floor holds within a shift and lap and starts again after either',()=>{
  const pose=d=>[1,0,d]
  let f=onward(pose(100),null,'1:0')
  const p=pose(96);f=onward(p,f,'1:0')
  assert.equal(p[2],100)
  const q=pose(104);f=onward(q,f,'1:0')
  assert.equal(q[2],104)
  const lap=pose(5);f=onward(lap,f,'1:1')
  assert.equal(lap[2],5)
  const shift=pose(2);onward(shift,f,'2:1')
  assert.equal(shift[2],2)
})

test('a rider stopped with the rescue sled pushes off with Tuck when steering by hand',()=>{
  for(const [n,route] of [[1,0],[1,4],[2,4],[4,4]]){
    const c=makeCourse(n,route,{},'free'),run=new RescueRun(c),R=spawn(c,false),s=run.site
    R.time=5
    Object.assign(R,{x:s.x-s.side*2,d:s.d,yaw:0,speed:0})
    R.y=R.ground=c.heightAt(R.x,R.d)
    run.begin(R);run.phase='carry'
    for(let i=0;i<120*20&&!R.ended;i++)run.tick(R,c,{steer:ahead(c,R),tuck:true,brake:false,jump:false},step,false,()=>{},{gentle:true})
    assert.ok(R.d-s.d>20,n+'-'+route+' moved '+(R.d-s.d).toFixed(1))
    assert.ok(!run.failed)
  }
  // At speed, or with the assist, the sled still has no tuck.
  const c=makeCourse(0,1,{},'free'),run=new RescueRun(c),R=spawn(c,false)
  for(let i=0;i<120*8;i++)tick(R,c,{steer:ahead(c,R),tuck:true,brake:false,jump:false},step,false)
  run.begin(R);run.phase='carry'
  assert.ok(R.speed>6)
  run.tick(R,c,{steer:0,tuck:true,brake:false,jump:false},step,false)
  assert.equal(run.drive.tuck,false)
  R.speed=1;run.tick(R,c,{steer:0,tuck:true,brake:false,jump:false},step,true)
  assert.equal(run.drive.tuck,false)
})

test('a loose ski is always left where the rider can walk straight to it, short of nets, chalets and trees',()=>{
  const rng=random(7)
  let falls=0
  for(let m=0;m<mountains.length;m++)for(const mode of ['race','glade']){
    const c=makeCourse(m,m%5,{},mode)
    c.solids=colliders(c,propsOf(c),solidsOf(c))
    for(let k=0;k<14;k++){
      const d=40+rng()*(c.length-120),side=rng()<.5?-1:1,r=spawn(c,false)
      r.time=5
      Object.assign(r,{d,x:c.center(d)+side*(c.half(d)-3+rng()*3),yaw:side*(.3+rng()*.6),speed:16+rng()*6})
      r.y=r.ground=c.heightAt(r.x,r.d)
      tumble(r,side,()=>{},{kind:'solid',speed:r.speed,dir:'front'})
      if(!r.crash.gear.length)continue
      falls++
      let walk=0
      for(let i=0;i<120*60&&r.crash;i++){
        const ph=r.crash.phase
        tick(r,c,{steer:ph==='walk'?.6:0,tuck:false,brake:false,jump:ph==='rest'},step,false,()=>{},{gentle:true})
        if(r.crash&&ph==='walk')walk+=step
        if(r.crash&&ph==='walk'&&r.crash.phase==='clickin'){
          const g=r.crash.gear[r.crash.target],far=Math.hypot(g.x-r.x,g.d-r.d)
          assert.ok(far<.4,`${m}-${m%5} ${mode} d=${d.toFixed(0)}: clicked in ${far.toFixed(2)} m from the ski`)
          for(const o of c.solids)assert.ok(!(hard(o.kind)&&contact(o,g.x,g.d,0)),`${m} ${mode}: ski inside a ${o.kind}`)
        }
      }
      assert.equal(r.crash,null)
      assert.ok(walk<15,`${m}-${m%5} ${mode} d=${d.toFixed(0)}: ${walk.toFixed(1)} s on foot`)
    }
  }
  assert.ok(falls>150)
})
