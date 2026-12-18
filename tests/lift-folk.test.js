import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {cable,dragLine,dragMaze,dragStep,taken,raised,loaded,operatorHut,sag,chair,restraint} from '../src/chairlift.js'
import {folkPlan,place,caps,openModes,skierFigure,boarderFigure,walkerFigure,passengers} from '../src/folk.js'
import {crowdSpots} from '../src/scenery.js'

const courses=function*(){
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].runs.length;r++)for(const mode of ['free','race','bumps','slalom'])yield makeCourse(n,r,{},mode)
}
const tris=g=>g.index.count/3
test('people on the piste keep to its sides, clear of the racing line',()=>{
  for(const c of courses()){
    const plan=folkPlan(c),open=openModes.includes(c.mode)
    for(const a of plan.list){
      if(a.type!=='cruise')continue
      assert.ok(open,`${c.name} ${c.mode}: skiers on a closed course`)
      for(let t=0;t<900;t+=3.7){
        const o=place(plan,a,t,c)
        assert.ok(Number.isFinite(o.x+o.d+o.yaw+o.roll),`${c.name} ${t}`)
        if(!o.show)continue
        const k=Math.abs(o.x-c.center(o.d))/c.half(o.d)
        assert.ok(k>.48&&k<.93,`${c.name} skier at ${k.toFixed(2)} of the half width, d ${o.d|0}`)
        assert.ok(o.d>20&&o.d<c.length-15)
      }
    }
  }
})
test('ski school on the green runs only, a snake of five pupils in the same tracks',()=>{
  for(let n=0;n<mountains.length;n++)for(const r of [0,1,4]){
    const c=makeCourse(n,r,{},'free'),plan=folkPlan(c),kids=plan.list.filter(a=>a.scale<1)
    assert.equal(kids.length,r===1?0:5)
    if(!kids.length)continue
    // Each pupil follows two metres behind the one in front, on the instructor's own trail.
    const lead=plan.list.find(a=>a.type==='cruise'&&a.back===0&&a.wave===kids[0].wave&&a.v===kids[0].v)
    assert.ok(lead.scale===1)
    for(const k of kids)for(const key of ['side','band','af','wave','phase','v','ride','rest','d0'])assert.equal(k[key],lead[key])
    for(let t=10;t<600;t+=13.1){
      const o=place(plan,lead,t,c)
      if(!o.show||o.k)continue
      for(const k of kids){
        const p=place(plan,k,t,c)
        if(p.show)assert.ok(Math.abs(o.d-p.d-k.back)<1e-6,`${n}/${r} pupil not ${k.back} m behind`)
      }
    }
  }
})
test('standing, walking and queuing people stay off the piste and out of the lifts',()=>{
  for(const c of courses()){
    const plan=folkPlan(c),{nodes}=cable(c),line=dragLine(c),{spots,hut,bench,sign}=crowdSpots(c),props=[hut,bench,sign]
    for(const a of plan.list){
      if(a.type==='cruise')continue
      for(let t=0;t<400;t+=2.3){
        const o=place(plan,a,t,c)
        assert.ok(Math.abs(o.x-c.center(o.d))>c.half(o.d)+1.5,`${c.name} ${a.type} on the piste`)
        for(const p of [nodes[0],nodes.at(-1)])assert.ok(Math.hypot(o.x-p.x,o.d+p.z)>4,`${c.name} ${a.type} in the bullwheel`)
        // The towed track runs at at(d)+.9 between d0 and the bottom wheel at d1.
        if(line&&o.d>line.d0-2&&o.d<line.d1+1.5)assert.ok(Math.abs(o.x-line.at(o.d)-.9)>1.2,`${c.name} ${a.type} on the tow track ${o.x-line.at(o.d)} ${o.d-line.d0} ${line.d1-o.d}`)
        for(const s of spots)if(s.kind!=='groomer'&&s.kind!=='cannon')assert.ok(Math.hypot(o.x-s.x,o.d-s.d)>.7,`${c.name} ${a.type} inside a ${s.kind}`)
        for(const p of props)assert.ok(Math.hypot(o.x-p.x,o.d-p.d)>1.6,`${c.name} ${a.type} inside a hut, bench or board`)
        if(a.type==='stroll'){const h=operatorHut(c);assert.ok(Math.abs(o.x-h.x)>1.3||Math.abs(o.d-h.d)>1.3)}
      }
    }
  }
})
test('the drag-lift queue moves up one place for each taken hanger and its maze stays clear',()=>{
  for(let n=0;n<mountains.length;n++){
    const c=makeCourse(n,0,{},'free'),plan=folkPlan(c),line=dragLine(c),{step,per}=dragStep(c,line),q=plan.list.filter(a=>a.type==='queue')
    assert.equal(q.length,11)
    // The person at the gate just before a departure is gone just after it, if that hanger was taken.
    for(let k=1;k<40;k++){
      const before=place(plan,q[0],k*step-.01,c),after=place(plan,q[0],k*step+step*.6,c)
      const moved=Math.hypot(before.x-after.x,before.d-after.d)
      assert.ok(taken(k)?true:moved<1e-6,`${n} queue moved for an empty hanger ${k}`)
    }
    const boardedBy=t=>{const k=Math.floor(t/step);return per*(k-Math.floor((k+1)/3))}
    assert.equal(boardedBy(30*step+1),per*20)
    // Maze: off the piste, below the bottom wheel, clear of the static extras.
    const {path,fences}=dragMaze(c,line),{spots,bench}=crowdSpots(c)
    for(const [x,d] of [...path,...fences.flatMap(f=>[[f[0],f[1]],[f[2],f[3]]])]){
      assert.ok(c.center(d)-c.half(d)-x>1.4,`${n} maze on the piste`)
      assert.ok(d>line.d1+1.9)
      for(const s of [...spots,bench])assert.ok(Math.hypot(x-s.x,d-s.d)>2,`${n} maze on a ${s.kind||'bench'}`)
    }
  }
})
test('people are seeded: the same course and time give the same crowd',()=>{
  const c=makeCourse(3,4,{},'free'),a=folkPlan(c),b=folkPlan(makeCourse(3,4,{},'free'))
  assert.equal(a.list.length,b.list.length)
  for(let i=0;i<a.list.length;i++)assert.deepEqual(place(a,a.list[i],321.7,c),place(b,b.list[i],321.7,c))
})
test('distant people are cheap: small figures and a hard cap per detail level',()=>{
  const per=[skierFigure(),boarderFigure(),walkerFigure()].map(tris)
  for(const n of per)assert.ok(n<400)
  // At most 4.3k, 9.3k and 14.6k triangles of people a frame, three instanced draws (plus shadows above level 0).
  const budget=caps.map(c=>c.reduce((s,k,i)=>s+k*per[i],0))
  assert.ok(budget[0]<4500&&budget[1]<10000&&budget[2]<15000,String(budget))
  assert.ok(caps[0].every((k,i)=>k<caps[1][i]&&caps[1][i]<caps[2][i]))
  // A full chair is half what it was (2,540 triangles) and an empty one is lighter too (836).
  assert.ok(tris(chair(true))<1300&&tris(chair(false))<560)
  assert.ok(tris(passengers())<900&&tris(restraint())<200)
})
test('chairs: bar up through the stations and down on the line; up full, down empty',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++){
    const c=makeCourse(n,r),tr=cable(c),{length,back,total}=tr,arc=Math.PI*2.32
    assert.equal(raised(tr,length+arc/2),1)
    assert.equal(raised(tr,total-arc/2),1)
    assert.equal(raised(tr,1),1)
    assert.equal(raised(tr,length/2),0)
    assert.equal(raised(tr,length+arc+back/2),0)
    assert.equal(loaded(tr,length/2),false)
    assert.equal(loaded(tr,length+arc+back/2),true)
    // The loaded side hangs lower than the slack side mid-span.
    const mid=tr.down.path[8].y-tr.up.path[8].y
    assert.ok(Math.abs(mid-(sag.loaded-sag.slack)/4)<.01,String(mid))
    // Chairs pass over the gates and the operator's hut with room to spare.
    const hut=operatorHut(c),low=tr.nodes.at(-1)
    const roof=hut.y+2.45
    for(let s=0;s<total;s+=.5){
      const {point:p}=tr.sample(s)
      if(Math.abs(p.x-hut.x)<2.8&&Math.abs(-p.z-hut.d)<2.8)assert.ok(p.y-2.7>roof,`${n}/${r} chair through the hut`)
      const gx=low.x+tr.side*3.5
      for(const w of [-1.4,0,1.4])if(Math.abs(p.x-gx)<1.5&&Math.abs(-p.z+low.z-w)<.8)assert.ok(p.y-2.7>c.heightAt(gx,-low.z+w)+1.1)
    }
  }
})
test('towers number up from the bottom and each carries a sheave train per rope',()=>{
  const c=makeCourse(0,1),tr=cable(c)
  assert.equal(tr.towers.length,2*(tr.nodes.length-2))
  for(let i=1;i<tr.towers.length;i++)assert.ok(tr.towers[i]>tr.towers[i-1])
})
test('crowd skiers keep out of a story scene while it is filmed',async()=>{
  const T=await import('three'),{Crowd}=await import('../src/folk.js'),{block}=await import('../src/scenes.js')
  const cast=[{id:'you',you:true},{id:'dad'},{id:'lena'}]
  let without=0
  for(let n=0;n<mountains.length;n++)for(const r of [0,2,4]){
    const c=makeCourse(n,r,{},'free'),crowd=new Crowd(new T.Group(),c)
    crowd.setDetail(2)
    for(const spot of ['queue','hut','groomer','net','run']){
      const lay=block(c,{cast,place:{spot,at:.6},beats:[]}),marks=lay.marks
      const near=q=>marks.some(k=>Math.hypot(q.x-k.x,q.d-k.d)<3)
      for(let t=0;t<90;t+=.25){
        // The same moment with nobody filming: the skiers that would pass through the group.
        crowd.update(t,lay.home.d,[])
        let i=0
        const cruise=new Set()
        for(const a of crowd.plan.list)if(a.tier<=crowd.level){if(a.type==='cruise')cruise.add(crowd.spot[i]);i++}
        without+=crowd.near.filter(q=>cruise.has(q)&&near(q)).length
        crowd.update(t,lay.home.d,[{pose:'ski',x:lay.home.x+1,d:lay.home.d,y:0,yaw:0,s:1,look:[0,0,0,15]}],lay)
        for(const q of crowd.near)assert.ok(!(cruise.has(q)||q.y===0)||!near(q),`${n}/${r} ${spot}: a skier through the cast at ${t}s`)
      }
    }
    crowd.update(0,0,[])
    assert.equal(crowd.zones,null,'the keep-out ends with the scene')
  }
  assert.ok(without>0,'the check would see a skier through the cast')
})
test('after dark the lifts are closed: no public, empty chairs and hangers; Boreal by day stays open',async()=>{
  const T=await import('three'),{afterDark}=await import('../src/work.js'),{Chairlift}=await import('../src/chairlift.js')
  for(let n=0;n<mountains.length;n++)for(const r of [0,4]){
    const day=makeCourse(n,r,{},'free'),c=afterDark(makeCourse(n,r,{},'free'))
    if(!c.m.dark){assert.equal(c.m.weather,5);continue}
    assert.ok(folkPlan(day).list.some(a=>a.type==='cruise'))
    const plan=folkPlan(c)
    assert.deepEqual(plan.list.map(a=>a.type),['stand'],`${n}/${r} only the operator stays`)
    assert.equal(plan.list[0].y,operatorHut(c).y)
    // Beside the chairlift's middle, wherever this run has it (lift-plan.js).
    const lift=new Chairlift(new T.Group(),c),mid=(lift.top+lift.bottom)/2
    for(let t=0;t<600;t+=7.3){
      lift.update(t,day.length-120)
      assert.equal(lift.towed.length,0,'nobody on the drag lift')
      lift.update(t,mid)
      assert.ok(lift.chairs.every(ch=>ch.mask===0),'nobody on the chairs')
    }
    lift.dispose()
  }
  // Boreal's own polar night is an open resort: its runs keep their skiers.
  const boreal=makeCourse(5,0,{},'free')
  assert.equal(boreal.m.weather,5)
  assert.ok(folkPlan(boreal).list.some(a=>a.type==='cruise')&&folkPlan(boreal).list.some(a=>a.type==='queue'))
  const lift=new Chairlift(new T.Group(),boreal),mid=(lift.top+lift.bottom)/2
  let seated=0
  for(let t=0;t<300;t+=7.3){lift.update(t,mid);seated+=lift.chairs.filter(ch=>ch.mask).length}
  assert.ok(seated>0)
  lift.dispose()
})
test('every resort paints its gondola cabins its own colour',async()=>{
  const {liveries}=await import('../src/gondola-view.js')
  for(const id of mountains.map(m=>m.id))assert.ok(liveries[id]?.length===2,`${id} has a gondola livery`)
  assert.equal(new Set(mountains.map(m=>liveries[m.id].join())).size,mountains.length,'no two resorts share a livery')
})
