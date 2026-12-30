import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {cable,dragLine,dragMaze,dragStep,taken,raised,loaded,operatorHut,sag,chair,restraint,wait,load} from '../src/chairlift.js'
import {Crowd,folkPlan,mood,place,caps,openModes,skierFigure,boarderFigure,walkerFigure,passengers,boarded,LEAD} from '../src/folk.js'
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
        // On the way up again by the drag lift they are off the run.
        if(!o.show||o.off)continue
        const k=Math.abs(o.x-c.center(o.d))/c.half(o.d)
        // Those who stop rest on the very edge, out of everybody's way.
        // Past the finish they keep between the houses. The patrol looks all over the run on the last round of the day.
        assert.ok(k>(a.patrol?.14:o.d<c.length?.48:.25)&&k<(o.k?1.01:.93),`${c.name} skier at ${k.toFixed(2)} of the half width, d ${o.d|0}`)
        // From over the brow above the start until they are out of sight below the finish.
        assert.ok(o.d>-52&&o.d<=plan.out)
      }
    }
  }
})
// An evening under the lamps, or a snowstorm on a mountain that is open at the top.
const quiet=c=>mood(c.m)==='evening'||c.m.weather===3&&c.exposure(c.length/3)>.5
test('children\'s ski school on the green runs only, snakes of five pupils in the same tracks',()=>{
  for(let n=0;n<mountains.length;n++)for(const r of [0,1,4]){
    const c=makeCourse(n,r,{},'free'),plan=folkPlan(c),small=plan.list.filter(a=>a.scale<1&&a.school)
    assert.equal(small.length%5,0)
    // No class on a red, nor where few are out.
    assert.ok(quiet(c)||c.level==='red'?!small.length:small.length>=(c.level==='green'?10:5),`${n}/${r}: ${small.length} children`)
    for(let g=0;g<small.length;g+=5){
    const kids=small.slice(g,g+5)
    // Each pupil follows two metres behind the one in front, on the instructor's own trail.
    const lead=plan.list.find(a=>a.type==='cruise'&&a.back===0&&a.wave===kids[0].wave&&a.v===kids[0].v&&a.d0===kids[0].d0)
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
  }
})
test('every open run but the itineraries has beginners, classes, good skiers and a few very fast ones; more of them on longer runs',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++){
    const c=makeCourse(n,r,{},'free'),people=folkPlan(c).list.filter(a=>a.type==='cruise')
    if(c.itinerary){assert.ok(people.filter(a=>!a.patrol).length<5);continue}
    if(quiet(c)){assert.ok(people.length>8&&!people.some(a=>a.school));continue} // half of them, and no class
    const slow=people.filter(a=>a.v<3.8).length,good=people.filter(a=>a.v>=8.5&&!a.fast).length,fast=people.filter(a=>a.fast).length
    assert.ok(good>=4&&fast>=2&&fast<good,`${n}/${r}: ${slow} slow, ${good} good, ${fast} fast`)
    if(r!==2)assert.ok(slow>=8,`${n}/${r}: ${slow} slow`)
    if(c.level==='black')assert.ok(!people.some(a=>a.lag!=null),`${n}/${r} has a class`)
    assert.ok(people.length>c.length/40,`${n}/${r}: ${people.length} people on ${c.length|0} m`)
  }
})
test('a fast skier coming past gives the rider room and never jumps sideways',()=>{
  let passes=0,tight=0
  for(let n=0;n<mountains.length;n++)for(const r of [0,1,2]){
    const c=makeCourse(n,r,{},'free'),alone=makeCourse(n,r,{},'free'),plan=folkPlan(c),q={},own={}
    for(const a of plan.list.filter(a=>a.fast)){
      let last=null
      for(let t=600;t<600+(c.length-120)/8;t+=1/30){
        // A rider at 8 m/s, weaving across the piste.
        const d=60+(t-600)*8
        c.skier={d,x:c.center(d)+c.half(d)*.8*Math.sin(t*.4)}
        place(plan,a,t,c,q);place(plan,a,t,alone,own)
        if(!q.show||q.speed<.9){last=null;continue}
        const gap=Math.hypot(q.x-c.skier.x,q.d-d),k=Math.abs(q.x-c.center(q.d))/c.half(q.d),aside=q.x-own.x
        assert.ok(k<(q.k?1.01:.93),`${n}/${r} off the piste at ${k.toFixed(2)}`)
        if(gap<8)passes++
        if(gap<1.3)tight++
        if(last!=null)assert.ok(Math.abs(aside-last)<.5,`${n}/${r} jumped ${(aside-last).toFixed(2)} m`)
        last=aside
      }
    }
  }
  assert.ok(passes>100,`only ${passes} close passes seen`)
  // This rider swerves from edge to edge without looking: now and then into somebody's way.
  assert.ok(tight<passes*.03,`${tight} of ${passes} moments too close`)
})
test('a sledge goes by the clock of the run, as the skiers do: it is where the rider hits it on every device',()=>{
  const c=makeCourse(1,0,{},'free'),plan=folkPlan(c),a=plan.list.find(a=>a.type==='haul'),at=(t,shift)=>{plan.shift=shift;const {x,d}=place(plan,a,t,c,{});return [x,d]}
  const [here,there]=[at(5,95),at(80,20)]
  assert.ok(Math.hypot(here[0]-there[0],here[1]-there[1])<1e-9)
  assert.notDeepEqual(at(5,107),here) // 12 s on: longer than its rest
})
test('standing, walking and queuing people stay off the piste and out of the lifts',()=>{
  for(const c of courses()){
    const plan=folkPlan(c),{nodes}=cable(c),line=dragLine(c),{hut,bench,sign}=crowdSpots(c),props=[hut,bench,sign]
    for(const a of plan.list){
      if(a.type==='cruise')continue
      for(let t=0;t<400;t+=2.3){
        const o=place(plan,a,t,c)
        // On a bar, or on the way to it.
        if(!o.show||o.off===2)continue
        // On a balcony they are as far from the run as the house is.
        if(a.id==null||a.y==null)assert.ok(Math.abs(o.x-c.center(o.d))>c.half(o.d)+1.5,`${c.name} ${a.type} on the piste`)
        for(const p of [nodes[0],nodes.at(-1)])assert.ok(Math.hypot(o.x-p.x,o.d+p.z)>4,`${c.name} ${a.type} in the bullwheel`)
        // The towed track runs at at(d)+.9 between d0 and the bottom wheel at d1.
        if(line&&o.d>line.d0-2&&o.d<line.d1+1.5)assert.ok(Math.abs(o.x-line.at(o.d)-.9)>1.2,`${c.name} ${a.type} on the tow track ${o.x-line.at(o.d)} ${o.d-line.d0} ${line.d1-o.d}`)
        if(!a.seat)for(const p of props)assert.ok(Math.hypot(o.x-p.x,o.d-p.d)>1.6,`${c.name} ${a.type} inside a hut, bench or board`)
        if(a.type==='stroll'){const h=operatorHut(c);assert.ok(Math.abs(o.x-h.x)>1.3||Math.abs(o.d-h.d)>1.3)}
      }
    }
  }
})
test('the attendants, the people at the finish and the ski school are the crowd\'s own, each with room',()=>{
  for(const c of courses()){
    const plan=folkPlan(c),{list}=plan,{spots}=crowdSpots(c),still=list.filter(a=>a.type==='stand'),of=k=>spots.filter(k)
    for(const s of of(p=>p.kind==='attendant'))assert.ok(still.some(a=>a.tool===1&&a.x===s.x&&a.d===s.d),c.name)
    for(const s of of(p=>p.d>c.length&&p.kind!=='attendant'&&p.kind!=='groomer'&&p.kind!=='cannon'))assert.ok(still.some(a=>a.base&&Math.hypot(a.x-s.x,a.d-s.d)<6.1),c.name)
    still.forEach((a,i)=>still.slice(i+1).forEach(b=>assert.ok(!a.base&&!b.base||Math.hypot(a.x-b.x,a.d-b.d)>.6,`${c.name} ${a.x-b.x} ${a.d-b.d}`)))
    // At work: the tool in both hands, digging at one time and looking about at another.
    const at=still.find(a=>a.tool===1),busy=Array.from({length:120},(_,t)=>place(plan,at,t,c).work)
    assert.ok(Math.max(...busy)===1&&Math.min(...busy)===0)
  }
})
test('the drag-lift queue moves up one place for each taken hanger and its maze stays clear',()=>{
  for(let n=0;n<mountains.length;n++){
    const c=makeCourse(n,0,{},'free'),plan=folkPlan(c),line=dragLine(c),{step,per}=dragStep(c,line),q=plan.list.filter(a=>a.type==='queue'&&a.top==null)
    // Everybody has a number and keeps it, the strangers from behind the hut and those who ski up to it from the run, through
    // the maze and the gate to the bar. Nobody jumps, and for an empty hanger the queue stays where it is.
    let last=new Map(),went=0
    for(let t=600;t<700;t+=.1){
      const now=new Map(),k=Math.floor((t+LEAD)/step)
      for(const a of plan.list){
        if(a.type!=='cruise'&&!q.includes(a))continue
        const o=place(plan,a,t,c,{}),own=a.on?.l.kind==='tow',id=own?a.on.l.id+a.m:a.type==='queue'?o.who:null
        if(id!=null&&o.show){assert.ok(!now.has(id),`${n} two people with number ${id}`);now.set(id,{x:o.x,d:o.d,own,in:id-boarded(k,per)})}
      }
      assert.ok([...now.values()].filter(o=>o.in>=0&&Math.abs(o.d-line.d1)<13).length>=9,`${n} hardly a queue at ${t}`)
      for(const [id,o] of now){
        const b=last.get(id);if(!b)continue
        const moved=Math.hypot(o.x-b.x,o.d-b.d);if(moved>.01)went++
        assert.ok(moved<(o.own?.75:.35),`${n} number ${id} jumped ${moved.toFixed(2)} m at ${t.toFixed(1)}`)
        // The last ones are still coming.
        if(o.in>=0&&o.in<7&&!taken(k)&&(t+LEAD)%step>.2&&Math.abs(o.d-line.d1)<6)assert.ok(moved<1e-6||o.own,`${n} queue moved for an empty hanger ${k}`)
      }
      last=now
    }
    assert.ok(went>100)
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
  // At most 4.3k, 11.9k and 22.1k triangles of people a frame, three instanced draws (plus shadows above level 0).
  const budget=caps.map(c=>c.reduce((s,k,i)=>s+k*per[i],0))
  assert.ok(budget[0]<4500&&budget[1]<12000&&budget[2]<22500,String(budget))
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
    const mid=tr.down.path[40].y-tr.up.path[40].y // from the first tower to the second
    assert.ok(Math.abs(mid-(sag.loaded-sag.slack)/4)<.01,String(mid))
    // Chairs pass clear of the operator's hut, and of whoever waits at the red line.
    const hut=operatorHut(c),low=tr.nodes.at(-1)
    const roof=hut.y+2.45
    for(let s=0;s<total;s+=.5){
      const {point:p}=tr.sample(s)
      if(Math.abs(p.x-hut.x)<2.8&&Math.abs(-p.z-hut.d)<2.8)assert.ok(p.y-2.7>roof,`${n}/${r} chair through the hut`)
      assert.ok(Math.hypot(p.x-low.x-tr.side*(wait.x+.25),-p.z+low.z+wait.d)>1.25+.35,`${n}/${r} chair through the queue`)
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
test('the original resorts retain their unique gondola liveries',async()=>{
  const {liveries}=await import('../src/gondola-view.js')
  for(const id of mountains.slice(0,9).map(m=>m.id))assert.ok(liveries[id]?.length===2,`${id} has a gondola livery`)
  assert.equal(new Set(mountains.slice(0,9).map(m=>liveries[m.id].join())).size,9,'no two resorts share a livery')
})
test('the chair queue: whoever goes through the gate is on the next chair, nobody jumps or stands in another, no rider comes near',async()=>{
  const T=await import('three'),{Chairlift}=await import('../src/chairlift.js')
  for(const [m,r] of [[0,4],[3,1],[8,2]]){
    const c=makeCourse(m,r,{},'free'),lift=new Chairlift(new T.Group(),c),other=folkPlan(makeCourse(m,r,{},'free')),plan=lift.crowd.plan,W=plan.waiting,low=cable(c).nodes.at(-1),left=new Map()
    let was=null,seated=lift.chairs.map(()=>0),sat=0
    for(let i=0;i<20*150;i++){
      const t=300+i/20,now=W.map((a,k)=>{const q=place(plan,a,t,c,{});return {x:q.x,d:q.d,show:q.show,look:a.look.slice(0,3).join()}})
      // Another device that has only just come by has them at the same places.
      if(i%500===0)other.waiting.forEach((a,k)=>{const q=place(other,a,t,c,{});assert.deepEqual([q.x,q.d,a.look.slice(0,3).join()],[now[k].x,now[k].d,now[k].look])})
      const here=now.filter(q=>q.show)
      here.forEach((q,k)=>{
        assert.ok(Math.abs(q.x-c.center(q.d))-c.half(q.d)>3.45,'out of a rider\'s reach (offpiste.js edge)')
        for(const o of here.slice(0,k))assert.ok(Math.hypot(o.x-q.x,o.d-q.d)>.6,`${m}/${r} two in one place at ${t}`)
        if(was){const e=Math.min(...was.map(o=>Math.hypot(o.x-q.x,o.d-q.d)));assert.ok(e<.2||Math.abs(q.x-low.x)>11,`${m}/${r} a jump of ${e} at ${t}`)}
      })
      // The last moment each was seen on the loading line.
      for(const q of here)if(Math.hypot(q.x-low.x-cable(c).side*load.x,q.d+low.z+load.d)<1)left.set(q.look,t)
      lift.update(t,-low.z-20)
      lift.chairs.forEach((ch,k)=>{
        if(t>308&&ch.mask&&!seated[k]&&ch.at.distanceTo(low)<6)for(let j=0;j<3;j++)if(ch.mask&1<<j){
          const id=k*3+j,look=[(ch.look[0]+j*3)%10,(ch.look[1]+id)%10,12+id%4].join()
          // They are where the chair is when they become its own.
          assert.ok(t-left.get(look)<.11,`${m}/${r} a stranger on the chair at ${t}`);sat++
        }
        seated[k]=ch.mask
      })
      was=here
    }
    assert.ok(sat>15)
    lift.dispose()
  }
})
test('at the base they read, stamp, wave, carry skis and get in and out of them; people on foot cost Medium no batch of their own',async()=>{
  const T=await import('three'),c=makeCourse(0,4,{},'free'),plan=folkPlan(c),seen={},s=plan.list.find(a=>a.type==='stroll')
  for(let t=0;t<200;t+=.25)for(const a of [...plan.list.filter(a=>a.type==='queue'||a.base||a===s),...plan.waiting]){
    const q=place(plan,a,t,c,{})
    for(const k of ['read','stamp','wave','shuffle','foot','left','right'])if(q[k]>.9)seen[k]=(seen[k]||0)+1
    if(q.foot>.99&&q.speed>.5)assert.ok(!q.left||q.left===1,'walks with both boots out')
  }
  for(const k of ['read','stamp','wave','shuffle','foot','left','right'])assert.ok(seen[k]>3,k)
  const crowd=new Crowd(new T.Group(),c),low=cable(c).nodes.at(-1),cam=new T.PerspectiveCamera()
  for(const level of [0,1]){
    crowd.setDetail(level)
    for(let t=0;t<60;t+=5){crowd.update(t,-low.z-12);crowd.eye=low;crowd.draw(null);assert.equal(crowd.meshes[3].count,0)}
  }
})
test('life at the chalets: off the racing line, on level snow, another mix for every weather and hour, and after dark only staff',()=>{
  const seen=new Set(),day=makeCourse(0,0,{},'free',{hour:2,sky:0})
  for(let m=0;m<12;m++){
    const c=makeCourse(m,m%5,{},'free'),plan=folkPlan(c),there=plan.list.filter(a=>a.id!=null&&(a.prop>4||a.seat)),kind=mood(c.m)
    seen.add(kind+there.map(a=>a.prop).join())
    if(kind==='staff')assert.ok(there.every(a=>a.prop===9),`${c.m.id} ${there.map(a=>a.prop)}`)
    else assert.ok(there.length>3,c.m.id)
    for(const a of plan.list.filter(a=>a.id!=null&&a.y==null&&!a.tool))for(let t=0;t<(a.type==='haul'?40:1);t+=1.7){
      const p=place(plan,a,t,c)
      assert.ok(Math.abs(p.x-c.center(p.d))>c.half(p.d)+1.4,`${c.m.id} ${a.type} ${a.prop} on the piste`)
    }
  }
  assert.ok(seen.size>9)
  assert.equal(mood(day.m),'sun')
  day.m.dark=true
  assert.deepEqual(folkPlan(day).list.filter(a=>a.id!=null),[])
})
test('a full crowd fits its batches, with those on foot in the skiers\' one',async()=>{
  const T=await import('three'),{Chairlift}=await import('../src/chairlift.js'),c=makeCourse(9,3,{},'free'),L=new Chairlift(new T.Group(),c)
  L.crowd.setDetail(2)
  for(let d=20;d<c.length+30;d+=60){L.crowd.update(50,d);L.crowd.draw(null)}
  for(const [i,m] of L.crowd.meshes.entries())assert.ok(m.instanceMatrix.count>=caps[2][Math.max(0,i-1)])
})
