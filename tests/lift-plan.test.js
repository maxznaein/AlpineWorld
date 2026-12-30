// The chairlift placed per run (lift-plan.js): its side, its extent and its
// towers come from the run's own shape, on every run and in every mode, and
// from nothing indexed by route.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains,reach} from '../src/trails.js'
import {modes} from '../src/config.js'
import {liftPlan,limits,eased,legacy,radius,spanLength,height,loading,unloading,tiptoe} from '../src/lift-plan.js'
import {cable,operatorHut,dragLine,dragMaze} from '../src/chairlift.js'
import {crowdSpots} from '../src/scenery.js'
import {archAt} from '../src/signage.js'
import {gondolaClear} from '../src/gondola.js'

const off=(c,x,d)=>Math.abs(x-c.center(d))-c.half(d)
// A plane through the ground, outward (u, from x on side s) and down the run (w): its slopes and the largest miss.
function plane(c,s,x,d,us,ws){
  const P=[]
  for(const u of us)for(const w of ws)P.push([u,w,c.heightAt.bare(x+s*u,d+w)])
  const n=P.length,m=[0,0,0]
  for(const p of P)for(let i=0;i<3;i++)m[i]+=p[i]/n
  let uu=0,ww=0,uw=0,uy=0,wy=0
  for(const [u,w,y] of P){uu+=(u-m[0])**2;ww+=(w-m[1])**2;uw+=(u-m[0])*(w-m[1]);uy+=(u-m[0])*(y-m[2]);wy+=(w-m[1])*(y-m[2])}
  const a=(uy*ww-wy*uw)/(uu*ww-uw*uw),b=(wy*uu-uy*uw)/(uu*ww-uw*uw)
  return {a,b,res:Math.max(...P.map(([u,w,y])=>Math.abs(y-m[2]-a*(u-m[0])-b*(w-m[1]))))}
}
// Every constraint the plan promises, measured on the course as built.
function constraints(c,at){
  const p=liftPlan(c),tr=cable(c),{nodes,side:s}=tr,k=p.eased?eased:1,F=limits.foot,top=-nodes[0].z,bottom=-nodes.at(-1).z
  assert.ok(!/nothing/.test(p.why),`${at}: no line fits`)
  assert.ok(s===1||s===-1)
  assert.equal(p.from,top);assert.equal(p.to,bottom)
  assert.ok(bottom-top>=5*spanLength&&bottom-top<=7*spanLength,`${at}: ${top}-${bottom} is not a sensible length`)
  // Towers stand on snow: not up a rock wall, not over a drop, not on a heap.
  for(const q of nodes){
    if(q.stub)continue
    const x=q.x,d=-q.z,h=u=>c.heightAt.bare(x+s*u,d),sl=(h(2.5)-h(-2.5))/5,f=[h(0),h(-1),h(1),c.heightAt.bare(x,d-1),c.heightAt.bare(x,d+1)]
    assert.ok(sl>=F.low*k&&sl<=F.high*k,`${at}: tower at ${d} on a slope of ${sl.toFixed(2)}`)
    assert.ok(Math.max(...f)-Math.min(...f)<=F.range*k,`${at}: tower at ${d} on uneven ground`)
    // Its foot, plinth and all, outside the band a rider can reach.
    assert.ok(off(c,x,d)-.83>=reach,`${at}: tower at ${d} in reach`)
    const over=q.y-c.heightAt.bare(x,d),end=nodes.indexOf(q)%(nodes.length-1)===0
    // A tower beside a station may stand up to where the rope has to clear a steep bank.
    assert.ok(end?q.y-c.heightAt(x,d)<4.5:over<=height+limits.rise*k+tiptoe,`${at}: ${over.toFixed(1)} m at ${d} too tall`)
  }
  // Both chair tracks, all the way down and up, outside the band, and the chairs over the snow.
  for(let i=0;i<=600;i++){
    const u=tr.total*i/600,{point:q}=tr.sample(u),d=-q.z
    const out=Math.min(d-top,bottom-d)
    if(u<tr.length||u>tr.length+Math.PI*radius&&u<tr.total-Math.PI*radius)assert.ok(off(c,q.x,d)>=reach-1e-6,`${at}: a chair track in reach at ${d|0}`)
    // Its skis hang 2.5 m under the rope: just over the snow where people get on and off, well over it out on the line.
    assert.ok(q.y-c.heightAt(q.x,d)>(out>26?4.7:2.4),`${at}: a chair through the snow at ${d|0}`)
  }
  // The stations, the queue, the gates and both huts on ground flat enough to build on.
  const wheels=[[nodes[0],unloading],[nodes.at(-1),loading]]
  for(const [q,hang] of wheels){
    // People get on and off standing on the snow: no wheel up a mast, and level enough under the chairs all the way round it.
    assert.ok(Math.abs(q.y-c.heightAt(q.x,-q.z)-hang)<.25,`${at}: a wheel ${(q.y-c.heightAt(q.x,-q.z)).toFixed(1)} m up`)
    assert.ok(off(c,q.x,-q.z)>=reach+radius+1.25,`${at}: a chair turns over a rider`)
  }
  const S=limits.station,Q=limits.queue,low=nodes.at(-1),hi=nodes[0]
  for(const [g,L] of [[plane(c,s,hi.x,top,[-3,0,2,4.5],[-4,0,4]),S],[plane(c,s,low.x,bottom,[-3,0,3],[-3,0,3]),S],[plane(c,s,low.x,bottom,[2,5,8,11,14],[-8,-2,4]),Q]]){
    assert.ok(g.a>=L.across[0]*k&&g.a<=L.across[1]*k&&g.res<=L.res*k&&Math.abs(g.b)<=(L.along??9)*k,`${at}: a station on rough ground ${JSON.stringify(g)}`)
  }
  // And on the snow as dug, where they really stand: the queue lane and the walker's path can be walked, the hut has no tower under it.
  const dug=(u,w)=>c.heightAt(low.x+s*u,bottom+w)
  for(const [name,w,from,to] of [['queue lane',-2.25,4.5,11],["walker's path",1.25,5.2,12.4]])for(let u=from;u<=to-1;u+=.2){
    const k=Math.abs(dug(u+1,w)-dug(u,w))
    assert.ok(k<.6,`${at}: the ${name} climbs ${k.toFixed(2)} m in a metre, ${u.toFixed(1)} m out`)
  }
  const h=operatorHut(c),under=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([u,w])=>c.heightAt(h.x+u,h.d+w)),uneven=Math.max(...under)-Math.min(...under)
  assert.ok(uneven<1,`${at}: the ground under the hut differs by ${uneven.toFixed(2)} m`)
  // Clear of the start arch and the trail board, the finish area, the gondola and the drag lift.
  assert.ok(top-radius-3.2>archAt+20,`${at}: top station on the start`)
  const {sign,hut}=crowdSpots(c)
  for(const q of nodes)assert.ok(Math.hypot(sign.x-q.x,sign.d+q.z)>8,`${at}: the trail board under the lift`)
  assert.ok(bottom+8<c.length-40,`${at}: bottom station in the finish area`)
  for(const q of nodes)assert.ok(!gondolaClear(c,q.x,-q.z,q.y-c.heightAt(q.x,-q.z)+2.5,3.5),`${at}: tower in the gondola`)
  for(const [x,d] of [[operatorHut(c).x,operatorHut(c).d],[hut.x,hut.d],[low.x+s*14,bottom]])assert.ok(!gondolaClear(c,x,d,3,3),`${at}: bottom station in the gondola`)
  const line=dragLine(c)
  if(line){
    // The drag lift's track is groomed 5 m beside its sheave line; its maze sits below its bottom wheel.
    for(let d=top-6;d<=bottom+8;d+=2)if(d>line.d0-22&&d<line.d1+24){
      const x=nodes[0].x+(low.x-nodes[0].x)*(d-top)/(bottom-top)
      assert.ok(Math.abs(x-line.at(d))>14,`${at}: chairlift over the drag lift at ${d}`)
    }
    const m=dragMaze(c,line)
    for(const [x,d] of m.path)assert.ok(Math.hypot(x-low.x,d-bottom)>16,`${at}: chairlift queue in the drag maze`)
  }
  return p
}

test('every run in every mode gets a chairlift line that fits it',()=>{
  const sides={free:[0,0]},spread=[],seen=new Set(),peaks=mountains.map(()=>new Set())
  let park=0,easedCount=0
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].runs.length;r++)for(const mode of Object.keys(modes)){
    const c=makeCourse(n,r,{},mode),p=constraints(c,`${n}/${r} ${mode}`)
    if(p.eased)easedCount++
    if(mode==='free'){sides.free[p.side>0?1:0]++;spread.push(p.from);seen.add(p.from+'|'+p.side);peaks[n].add(p.side)}
    if(mode==='park'&&p.side===legacy.side&&p.from===legacy.from&&p.spans===legacy.spans&&p.out===legacy.out)park++
  }
  // Both sides across the resort, and the extent spread down the runs.
  assert.ok(sides.free[0]>=12&&sides.free[1]>=12,String(sides.free))
  // and on every mountain.
  peaks.forEach((s,n)=>assert.equal(s.size,2,`${mountains[n].name} has its lifts all on one side`))
  assert.ok(Math.max(...spread)-Math.min(...spread)>600,String(spread))
  assert.ok(seen.size>=30,'lifts differ from run to run')
  // The park keeps the 2.9 line where it fits.
  assert.ok(park>=30,`${park} parks keep the 2.9 lift`)
  assert.ok(easedCount<=6,`${easedCount} lines with eased limits`)
})

test('Studio tunings get a line that fits as well',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++)for(const [tuning,mode] of [[{pitch:125,bends:135},'cross'],[{pitch:150,bends:150},'race'],[{pitch:75,bends:50},'free']])
    constraints(makeCourse(n,r,tuning,mode),`${n}/${r} ${JSON.stringify(tuning)} ${mode}`)
})

test('the plan comes from the course, not the route number, and is the same every time',()=>{
  for(const [n,r] of [[0,0],[1,1],[3,2],[4,3],[8,4]]){
    const c=makeCourse(n,r,{},'free'),p=liftPlan(c)
    assert.deepEqual(liftPlan(makeCourse(n,r,{},'free')),p)
    // A run the menus would call route 5 or 6, on this ground: the same lift.
    for(const route of [5,6,17]){
      const copy={...c,route,name:'New run '+route}
      assert.deepEqual(liftPlan(copy),p)
      assert.deepEqual(cable(copy).nodes.map(v=>v.toArray()),cable(c).nodes.map(v=>v.toArray()))
    }
  }
})

test('what the run asks for: a traverse its uphill side, a couloir its run-out, a lake its dam',()=>{
  // Arolla's traverse falls away to the right: the lift stands on the left, the uphill side.
  const trav=makeCourse(1,0,{},'free'),t=liftPlan(trav)
  assert.equal(t.side,-1);assert.match(t.why,/uphill/)
  // Vento's couloir: walled in through its middle; the lift runs below the walls.
  const coul=makeCourse(0,3,{},'free'),k=liftPlan(coul)
  assert.match(k.why,/run-out/)
  assert.ok(k.from>coul.identity.from+.45*(coul.identity.to-coul.identity.from),String(k.from))
  // Arolla's lake: the lift runs beside the dam and the frozen lake.
  const lake=makeCourse(1,1,{},'free'),l=liftPlan(lake)
  assert.match(l.why,/dam/)
  const dam=lake.sections[0].d
  assert.ok(l.from<dam+60&&l.to>dam,`${l.from}-${l.to} beside the dam at ${dam}`)
})

test('the forest, the rocks, the chalets and the queue follow the lift to its side',async()=>{
  const T=await import('three'),{Scenery,sceneryPlan,underLift}=await import('../src/scenery.js'),{keepClear,folkPlan}=await import('../src/folk.js')
  const {plantings}=await import('../src/forest.js')
  for(const [n,r] of [[0,0],[1,0],[2,1],[5,0],[8,2]]){
    const c=makeCourse(n,r,{},'free'),{nodes,side}=cable(c),low=nodes.at(-1),at=`${n}/${r}`
    // The queue and the people at the bottom station stand outside it, on the lift's side.
    const {spots,hut}=crowdSpots(c)
    for(const q of spots.filter(q=>q.kind!=='groomer'&&q.kind!=='cannon'&&Math.abs(q.d-(-low.z))<6))assert.ok(side*(q.x-low.x)>2,`${at}: ${q.kind} on the wrong side`)
    assert.ok(side*(hut.x-low.x)>2&&side*(operatorHut(c).x-low.x)>2)
    const stroll=folkPlan(c).list.find(a=>a.type==='stroll')
    assert.ok(side*(stroll.a[0]-low.x)>0&&side*(stroll.b[0]-low.x)>0)
    // No chalet under the line, no rock on a tower's foot.
    const plan=sceneryPlan(c)
    for(const q of plan.sections){
      for(const h of q.chalets)assert.ok(!underLift(c,h.x,h.d,4.4*h.scale),`${at}: a chalet under the lift`)
      for(const k of q.rocks)for(const t of nodes)assert.ok(Math.hypot(k.x-t.x,k.d+t.z)>1.2+1.8*k.r*.5,`${at}: a rock on a tower foot`)
    }
    assert.ok(keepClear(c).boxes.length>=nodes.length+2)
    // A break in the forest along the line, on its side only, from station to station.
    const top=-nodes[0].z,bottom=-low.z,lineX=d=>{let i=1;while(i<nodes.length-1&&-nodes[i].z<d)i++;const a=nodes[i-1],b=nodes[i];return a.x+(b.x-a.x)*(d+a.z)/(a.z-b.z)}
    let across=0
    for(const t of plantings(c)){
      if(t.solid||t.d<top||t.d>bottom)continue
      assert.ok(Math.abs(t.x-lineX(t.d))>radius+1.75,`${at}: a tree in the lift's way at ${t.d|0}`)
      const u=-side*(t.x-c.center(t.d))-c.half(t.d)
      if(u>.5&&u<13.4)across++
    }
    if(c.m.forest>=.8)assert.ok(across>10,`${at}: the forest across the run is left standing (${across})`)
  }
})

test('the last resort always gives a surveyed line, even where nothing fits',()=>{
  // A made-up course: a wall beside the piste everywhere, so no candidate
  // fits, and a zigzag that brings the 2.9 line's tracks within reach.
  const c=makeCourse(0,0,{},'free'),center=d=>40*Math.sin(d/25),half=()=>10
  const fake={...c,center,half,heightAt:(x,d)=>-d*.3+Math.max(0,Math.abs(x-center(d))-half(d))*1.6,mode:'free'}
  for(const f of [fake,{...fake,center:()=>0}]){
    const p=liftPlan(f)
    assert.match(p.why,/nothing else fits/)
    assert.ok(p.nodes.length>2&&p.nodes.every(n=>Number.isFinite(n.y)))
  }
})
