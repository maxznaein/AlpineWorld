import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {layout,lines,kinds,pipeSize,entrance,across,wall,pilot,pilotSpeed,topAt} from '../src/park.js'
import {ParkView} from '../src/park-view.js'

const all=[]
for(let n=0;n<mountains.length;n++)for(let i=0;i<5;i++)all.push([n,i])
const parks=new Map()
const park=(n,i)=>{const k=n*5+i;if(!parks.has(k))parks.set(k,makeCourse(n,i,{},'park'));return parks.get(k)}
// Footprints with the room layout() keeps between them.
const clash=(a,b)=>a.from<b.to+2&&b.from<a.to+2&&a.lo<b.hi+.6&&b.lo<a.hi+.6

test('the park keeps every course as long as 2.9 had it, with no gates',()=>{
  // Lengths of the 45 park runs in 2.9.0, mountain by mountain.
  const was=[1020,1490,1670,1760,2620,1190,1380,2080,2240,2840,1530,1820,1910,2050,2760,870,1470,1660,1790,2480,
    940,1720,2280,2360,2900,1130,1370,1700,1880,2540,1210,1640,2150,2420,2700,980,1350,1580,1690,2380,1360,1810,2190,2480,3100]
  for(const [n,i] of all){
    const c=park(n,i)
    if(n*5+i<was.length)assert.equal(c.length,was[n*5+i],c.name)
    else assert.equal(c.length,mountains[n].runs[i][1],c.name)
    assert.equal(c.gates.length,0)
    assert.ok(c.layout,'a park layout')
    for(const patch of [{jumps:0},{jumps:200}]){
      const t=makeCourse(n,i,patch,'park')
      assert.equal(t.length,c.length);assert.equal(t.gates.length,0)
    }
  }
  for(const mode of ['race','free','bumps','cross','glade','slalom','downhill'])assert.ok(!makeCourse(0,1,{},mode).layout)
})

test('three lines, each signed at the entrance, with features inside the run that never share snow',()=>{
  let thin=0
  for(const [n,i] of all){
    const c=park(n,i),P=c.layout,name=`${c.m.name} ${i}`
    if(P.thin)thin++
    assert.deepEqual(P.boards.map(b=>b.id),['S','M','L'])
    assert.deepEqual(P.boards.map(b=>b.color),lines.map(l=>l.color))
    for(const b of P.boards)assert.ok(b.d===entrance&&Math.abs(b.x-c.center(b.d))<c.half(b.d),name)
    for(let line=0;line<3;line++){
      const own=P.items.filter(it=>it.line===line)
      assert.ok(P.features.filter(f=>f.line===line).length>=2,`${name} line ${line} has rails or boxes`)
      // In order down the lane, one after another, so each can be ridden.
      for(let k=1;k<own.length;k++)assert.ok(own[k].from>=own[k-1].to,`${name} line ${line} in order`)
    }
    for(const it of P.items){
      assert.ok(it.from>entrance&&it.to<=P.linesEnd&&it.to<P.pipe.a,name+' before the pipe')
      for(const d of [it.from,(it.from+it.to)/2,it.to]){
        const h=c.half(d)
        assert.ok(it.lo>-h&&it.hi<h,`${name} ${it.name} inside the run at ${d.toFixed(0)} m`)
      }
      for(const o of P.items)if(o!==it)assert.ok(!clash(it,o),`${name} ${it.name} and ${o.name} overlap`)
    }
    // Every rail, box and jib has a lead-in ramp up to its start.
    for(const f of P.features){
      const q=-.15,x=f.xa+f.ex*q,d=f.d0+f.ed*q
      assert.ok(Math.abs(c.heightAt(x,d)-topAt(f,0))<.1,`${name} ${f.name} ramp meets its top`)
      assert.ok(f.ramp.len>=4)
    }
    // The big air is still there at the end for the large line.
    assert.ok(c.kicker&&c.kicker.d+c.kicker.from>P.pipe.b,name)
  }
  // Every kind of feature is built somewhere.
  const seen=new Set(all.flatMap(([n,i])=>park(n,i).layout.items.map(it=>it.kind)))
  assert.deepEqual([...seen].sort(),Object.keys(kinds).sort())
  // And where the run is too narrow, the lines follow each other down the middle.
  const c=park(3,0),P=layout(c,(x,d)=>c.heightAt(x,d),{narrow:true})
  assert.ok(P.thin)
  for(const f of P.features)assert.ok(Math.abs(f.oa)<1e-9&&Math.abs(f.ob)<1e-9)
  for(const it of P.items)for(const o of P.items)if(o!==it)assert.ok(!clash(it,o))
  assert.ok(thin<all.length,'most runs are wide enough for the lines side by side')
})

test('the park is the same every time and leaves every other mode alone',()=>{
  const strip=P=>JSON.stringify({items:P.items.map(({s,pts,...it})=>it),pts:P.features.map(f=>f.pts),pipe:P.pipe})
  for(const [n,i] of [[0,1],[5,2],[8,4]]){
    const a=makeCourse(n,i,{},'park'),b=makeCourse(n,i,{},'park')
    assert.equal(strip(a.layout),strip(b.layout))
    for(let d=0;d<a.length;d+=7.3)assert.equal(a.heightAt(a.center(d)+2,d),b.heightAt(b.center(d)+2,d))
  }
})

test('the halfpipe: vertical walls on a flat bottom, a drop-in deck and the line on to the big air',()=>{
  for(const [n,i] of all){
    const c=park(n,i),p=c.layout.pipe,name=`${c.m.name} ${i}`
    assert.ok(p.length>=pipeSize.min&&p.length<=pipeSize.max,name)
    assert.ok(p.H>=4.5&&p.H<=6,`${name} wall ${p.H.toFixed(2)} m`)
    assert.ok(p.edge<c.half((p.p0+p.p1)/2)-1,name+' the decks are on the run')
    for(const d of [p.p0+5,(p.p0+p.p1)/2,p.p1-5]){
      const m=c.center(d),base=p.base(d)
      // Flat across the bottom, the whole wall height below the deck.
      for(const u of [-p.F+.05,0,p.F-.05])assert.ok(Math.abs(c.heightAt(m+u,d)-(base-p.H))<1e-6,name)
      for(const side of [-1,1]){
        // The deck either side, and the vertical: from the top of the
        // transition to the deck in a hand's width.
        assert.ok(Math.abs(c.heightAt(m+side*(p.edge+.5),d)-base)<1e-6,name+' deck')
        assert.ok(base-c.heightAt(m+side*(p.lip-.01),d)>p.V-.02,name+' vertical')
        assert.ok(c.heightAt(m+side*(p.lip-1),d)<c.heightAt(m+side*(p.lip-.5),d))
      }
    }
    // The arc model the rider is held on is the same shape as the snow.
    for(let s=0;s<p.S;s+=.37){const w=across(p,s);assert.ok(Math.abs(w.y-wall(p,Math.abs(w.u)))<1e-6||w.th===Math.PI/2)}
    assert.equal(across(p,p.S-.1).th,Math.PI/2)
    // In from the drop-in deck at the run's own height, out at the bottom.
    assert.ok(Math.abs(c.heightAt(c.center(p.d0),p.d0)-p.base(p.d0))<1e-6)
    assert.ok(p.b<c.kicker.d+c.kicker.from)
  }
})

// Ride one feature: put on its lane in front of its ramp at its line's
// speed, then ridden by the pilot, or with `steer` held once on it.
function feature(c,f,board,{assist=true,steer=null,jump=false}={}){
  const r=spawn(c,board),u=still(),events=[],d=f.from-14
  r.d=d;r.x=f.xa+f.ex*(d-f.d0)/f.ed;r.y=r.ground=c.heightAt(r.x,d);r.yaw=f.dir;r.speed=pilotSpeed[f.line]
  for(let k=0;k<1500&&!events.some(e=>e.grind);k++){
    pilot(c,r,f.line,u)
    if(r.grind?.armed&&steer!==null)u.steer=steer
    if(jump&&r.grind?.t>.4)u.jump=true
    tick(r,c,u,step,false,(e,v)=>{if(e==='style')events.push(v);if(e==='fall')events.push({fall:true})},{trickassist:assist})
  }
  return {r,style:events.find(e=>e.grind),fell:events.some(e=>e.fall)||r.falls>0}
}
const each=(()=>{
  const out=new Map()
  for(const [n,i] of all){const c=park(n,i);for(const f of c.layout.features)if(!out.has(f.kind))out.set(f.kind,[c,f])}
  return out
})()

test('every rail, box, jib and the wall is ridden end to end on skis and a board',()=>{
  assert.equal(each.size,10)
  for(const [kind,[c,f]] of each)for(const board of [false,true]){
    const {style,fell}=feature(c,f,board)
    assert.ok(style,`${kind} ${board?'board':'skis'} gets on`)
    assert.equal(style.grind.kind,kind)
    assert.equal(style.grind.how,'end')
    assert.ok(!fell)
    assert.ok(style.points>0&&style.grind.length>f.len*.8,kind)
    // The style event still carries everything the old one did.
    for(const k of ['name','points','landing','combo','degrees','flips','grab'])assert.ok(k in style,k)
  }
})

test('a lean that is not steered back slips the rider off; Trick assist holds a small one',()=>{
  const [c,f]=each.get('rail')
  for(const board of [false,true]){
    // Leaned hard: off either way.
    assert.equal(feature(c,f,board,{steer:1,assist:false}).style.grind.how,'slip')
    assert.equal(feature(c,f,board,{steer:1,assist:true}).style.grind.how,'slip')
    // Leaned a little: Trick assist keeps the rider on, without it they slip.
    const on=feature(c,f,board,{steer:.5,assist:true}).style,off=feature(c,f,board,{steer:.5,assist:false}).style
    assert.equal(on.grind.how,'end')
    assert.equal(off.grind.how,'slip')
    assert.ok(off.grind.balance>on.grind.balance)
    // A pop off the rail with jump.
    assert.equal(feature(c,f,board,{jump:true}).style.grind.how,'pop')
  }
})

test('into the side of a rail at speed is a fall, slowly a push off it',()=>{
  const [c,f]=each.get('rail')
  for(const fast of [false,true]){
    const r=spawn(c,false),u=still(),events=[]
    // Across the rail's middle, from its left, at right angles to it.
    const q=f.len/2,side=-1.2
    r.d=f.d0+f.ed*q-f.ex*side;r.x=f.xa+f.ex*q+f.ed*side
    r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=f.dir+Math.PI/2*.9;r.speed=fast?9:3
    for(let k=0;k<120;k++)tick(r,c,u,step,false,(e,v)=>events.push([e,v]),{trickassist:true})
    assert.ok(events.some(([e,v])=>e==='jib'&&v===f),'it hits the side')
    assert.ok(!events.some(([e])=>e==='bank'),'a rail is not the deep snow at the edge')
    assert.ok(!events.some(([e])=>e==='grind'),'not on it')
    if(fast)assert.ok(events.some(([e,v])=>e==='fall'&&v==='solid')||r.crash||r.falls>0,'a fall')
    else assert.equal(r.falls,0)
  }
})

// The pilot down a line, then through the pipe and over the big air.
function line(n,i,which,board,steerAir=null){
  const c=park(n,i),r=spawn(c,board),u={steer:0},got=new Set(),pipe=[]
  let air=null
  for(let k=0;k<200000&&!r.ended;k++){
    pilot(c,r,which,u)
    if(steerAir&&r.pipeAir&&!pipe.length){air??=r.time;u.steer=r.time-air<steerAir?1:0}
    const last=pipe.at(-1)
    if(last&&last.back===undefined)last.back=!!r.pipe
    tick(r,c,u,step,false,(e,v)=>{
      if(e==='grind')got.add(v.fi)
      if(e==='style'&&v.pipe)pipe.push({...v,back:undefined})
    },{trickassist:true,gentle:true})
  }
  return {c,r,got,pipe}
}
test('scripted riders take every line end to end, through the pipe and over the big air, on every park route',()=>{
  let rides=0,airs=0
  for(const [n,i] of all)for(const which of [0,1,2]){
    const board=(n+i+which)%2===1,{c,r,got,pipe}=line(n,i,which,board)
    const name=`${c.m.name} ${i} line ${which}`
    assert.ok(r.ended,name+' ends')
    assert.equal(r.falls,0,name+' falls')
    assert.equal(got.size,c.layout.features.filter(f=>f.line===which).length,name+' every feature')
    assert.ok(pipe.length>=2,name+' airs out of the pipe')
    rides++;airs+=pipe.length
  }
  assert.equal(rides,all.length*3)
  assert.ok(airs>400)
})

test('up the wall, straight up off the vertical lip, a spin, and back into the pipe',()=>{
  for(const board of [false,true]){
    const {r,pipe}=line(5,2,1,board,.32)
    const first=pipe[0]
    assert.ok(first.degrees>=180,`spun ${first.degrees}`)
    assert.equal(first.landing,'clean')
    assert.ok(first.back,'lands back in the pipe')
    assert.equal(r.falls,0)
  }
})

test('Trick assist finishes a spin on a landable turn; without it the spin is the rider\'s own',()=>{
  // Off the big air with a burst of spin, then hands off: the spin runs on
  // past the half-turn by itself without assist.
  const spun=(assist,hold)=>{
    const c=park(0,1),K=c.kicker,r=spawn(c,false),u=still()
    let air=null,style=null
    for(let k=0;k<90000&&!r.ended&&!style;k++){
      const before=K.d-r.d
      u.tuck=before>3&&before<120;u.steer=0
      if(air!==null&&!r.contact)u.steer=r.time-air<hold?1:0
      const was=r.contact
      tick(r,c,u,step,true,(e,v)=>{if(e==='style'&&air!==null)style=v},{trickassist:assist})
      if(was&&!r.contact&&r.d>K.d-1&&r.d<K.d+3)air=r.time
    }
    return style
  }
  for(const hold of [.2,.45]){
    const on=spun(true,hold),off=spun(false,hold)
    assert.equal(on.name,'180');assert.equal(on.landing,'clean')
    assert.notEqual(off.landing,'clean',`held ${hold} s`)
  }
})

test('the park\'s look stays inside its budget and goes with the course',()=>{
  let most=0
  for(const [n,i] of [[0,0],[3,4],[8,4],[5,2],[2,3]]){
    const c=park(n,i),s=new Scene(),v=new ParkView(s,c)
    most=Math.max(most,v.cost.tris)
    assert.ok(v.cost.tris<20000,`${n} ${i}: ${v.cost.tris} triangles`)
    // Riding: two stretches drawn, one with its shadow, and the sparks
    // under a rider on a rail: four draw calls at most.
    const rail=c.layout.features.find(f=>f.jib==='rail')
    for(let d=0;d<c.length;d+=3){
      const g=d>rail.d0&&d<rail.d1?{fi:rail.fi}:null
      v.update({d,x:c.center(d),y:c.middle(d),speed:10,grind:g},1/60,c)
      const k=v.cost
      assert.ok(k.drawn<=4&&k.shown<20000,`${n} ${i} at ${d} m: ${k.drawn} calls, ${k.shown} triangles`)
    }
    // Off the run (menus, lifts) it is all there.
    v.update(null,0,c)
    assert.ok(v.meshes.every(m=>m.visible))
    v.dispose()
    assert.equal(s.children.length,0)
  }
  assert.ok(most>2000)
})
