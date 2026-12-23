import test from 'node:test'
import assert from 'node:assert/strict'
import {who,carry,habit,pastime,idle} from '../src/crowd-people.js'
import {pose,at,WIDTH,BONES,PELVIS,CHEST,HAND,HEAD} from '../src/crowd-pose.js'
import {folkPlan,place,onHill} from '../src/folk.js'
import {makeCourse} from '../src/trails.js'
import '../src/scenery.js' // the plan the game has, whichever test file came before

test('no two people beside each other are the same, on any mountain',()=>{
  for(let m=0;m<9;m++)for(let r=0;r<5;r++){
    const list=folkPlan(makeCourse(m,r,{},'free')).list.filter(a=>a.look&&a.look[0]<10)
    // Their clothes and body come from these alone (who(), and the shader's sum of the same name).
    const seen=list.map(a=>{carry(a.look,0,0);const {same}=carry(a.look,0,0);return [...a.look.slice(0,3),same].join()})
    seen.forEach((a,i)=>assert.notEqual(a,seen[i+1],`mountain ${m} run ${r}, person ${i}`))
  }
  assert.notDeepEqual({...who([1,2,12])},{...who([1,2,12],false,1)})
})
test('women, men, teenagers and old people, slim and heavy, are all about; children have a child\'s proportions',()=>{
  const all=[];for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(const c of [12,13,14,15])all.push({...who([a,b,c])})
  const share=f=>all.filter(f).length/all.length
  assert.ok(share(p=>p.woman===1)>.3&&share(p=>p.woman===0)>.3)
  assert.ok(share(p=>p.grey)>.1&&share(p=>p.height<.95&&p.head>1.05)>.06)
  assert.ok(share(p=>p.deep<.93)>.1&&share(p=>p.deep>1.08)>.05)
  for(const p of all)assert.ok(p.height>.85&&p.height<1.08&&p.wide>.8&&p.wide<1.2)
  const child=who([1,2,12],true)
  assert.ok(child.head/child.leg>1.35)
})
test('no two turns of one skier are alike, and nothing jerks as one becomes the next',()=>{
  const c=makeCourse(0,4,{},'free'),plan=folkPlan(c),a=plan.list.find(a=>a.type==='cruise'&&a.v>8&&a.pose==='ski'&&!a.fast)
  const row=new Float32Array(4*WIDTH),size={...who(a.look)},leans=[],plants=[]
  let seen=0
  let last,before,peak=0,sign=0,plant=0
  for(let i=0;i<3600;i++){
    const time=i/60,q=place(plan,a,onHill+time,c),s=habit(carry(a.look,time*2.42,q.roll),size.seed,q.turn)
    if(!q.show||q.speed<1){last=before=null;peak=seen=0;continue}
    pose(row,0,0,time*2.42,q.speed,q.roll,0,0,0,size,s.rate,s.late,s)
    const now=Array.from(row.subarray(0,8*BONES))
    if(++seen>30)for(let k=0;k<now.length;k++)assert.ok(Math.abs(now[k]-2*last[k]+before[k])<.06,`frame ${i} bone ${k>>3}: jerked ${now[k]-2*last[k]+before[k]}`)
    before=last;last=now
    if(Math.sign(q.roll)!==sign){if(peak>.05){leans.push(peak);plants.push(plant)}peak=plant=0;sign=Math.sign(q.roll)}
    if(Math.abs(q.roll)>peak){peak=Math.abs(q.roll);plant=s.plant}
  }
  assert.ok(leans.length>12,leans.length+' turns')
  assert.ok(Math.max(...leans)>1.2*Math.min(...leans),'some turns are leaned into more: '+leans.map(x=>x.toFixed(2)))
  assert.ok(Math.max(...plants)-Math.min(...plants)>.5,'some poles go in harder')
})
test('linked turns: nothing snaps at the change of edge, the hips lead, the shoulders follow, and a pole is planted',()=>{
  const look=[3,4,12,15],row=new Float32Array(4*WIDTH),dt=1/60,turn=2*Math.PI/2.6,size={...who(look)}
  let last,before,hip=0,chest=0,plants=0
  const roll=k=>2*Math.asin(row[8*k+2])
  for(let i=0;i<900;i++){
    const time=i*dt,edge=.5*Math.sin(turn*time),s=carry(look,time*2.42,edge)
    pose(row,0,0,time*2.42,1,edge,0,0,0,size,s.rate,s.late)
    const now=Array.from(row.subarray(0,8*BONES))
    if(before)for(let k=0;k<now.length;k++){
      const step=Math.abs(now[k]-last[k]),jerk=Math.abs(now[k]-2*last[k]+before[k])
      if(i>30){assert.ok(step<.05,`frame ${i} bone ${k>>3}: moved ${step}`);assert.ok(jerk<.008,`frame ${i} bone ${k>>3}: jerked ${jerk}`)}
    }
    before=last;last=now
    // At the change of edge toward +: hips already across, shoulders still finishing the old turn.
    if(i>200&&Math.abs(edge)<.03&&s.rate>.5){hip+=row[8*PELVIS+4];chest+=roll(CHEST)}
    if(i>200&&s.rate>.5&&Math.abs(edge)<.03&&row[8*at(HAND,-1)+6]>row[8*at(HAND,1)+6]+.05)plants++
  }
  assert.ok(hip<0,'hips lead');assert.ok(chest>0,'shoulders follow');assert.ok(plants>5,'the inside pole goes in')
})
test('people who stand shift their weight, look round, see to goggles and gloves, and friends take turns to talk',()=>{
  const c=makeCourse(0,4,{},'free'),plan=folkPlan(c),pairs=plan.list.filter(a=>a.say===1)
  assert.ok(pairs.length>2)
  for(const a of pairs){
    const b=plan.list[a.i+1];assert.equal(b.say,-1)
    let both=0,first=0,second=0,cup=0
    for(let t=0;t<60;t+=.5){
      const p={...place(plan,a,t,c)},q=place(plan,b,t,c)
      if(p.talk>.1&&q.talk>.1)both++;first+=p.talk>.3;second+=q.talk>.3;cup+=(p.drink||q.drink||0)
      // Turned toward each other.
      assert.ok(Math.sin(p.yaw)*(q.x-p.x)-Math.cos(p.yaw)*(q.d-p.d)>.7*Math.hypot(q.x-p.x,q.d-p.d))
    }
    assert.ok(!both&&(cup?first+second:Math.min(first,second))>10) // with a drink one may only listen
  }
  const row=new Float32Array(4*WIDTH),did={goggles:0,gloves:0,look:0,shift:0},hand=i=>[4,5,6].map(j=>row[8*i+j])
  for(let p=0;p<8;p++){
    const look=[p,p+1,12,15],size=who(look)
    let last
    for(let i=0;i<3600;i++){
      const t=i/60*1.62,s=pastime(carry(look,t,0),size.seed,t,0,2,null)
      pose(row,0,2,t,0,0,0,0,0,size,0,0,s)
      for(const k in did)did[k]=Math.max(did[k],Math.abs(s[k]))
      if(s.goggles>.99){const g=hand(at(HAND,s.hand)),h=hand(HEAD);assert.ok(Math.hypot(...g.map((x,j)=>x-h[j]))<.24,'hand at the goggles')}
      const now=Array.from(row.subarray(0,8*BONES))
      if(last)now.forEach((x,k)=>k%8>3&&assert.ok(Math.abs(x-last[k])<.03,`person ${p} frame ${i} bone ${k>>3}: moved ${x-last[k]}`))
      last=now
    }
  }
  for(const k in did)assert.ok(did[k]>.9,k)
  // Nobody fiddles with anything while they ski.
  const s=pastime(idle(),3,50,1,0,null);assert.ok(!s.goggles&&!s.gloves&&!s.look&&!s.shift)
})
test('skill shows: beginners stop often and keep to the heel edge of a board, the middling skid each turn out, experts carve',()=>{
  const c=makeCourse(0,0,{},'free'),plan=folkPlan(c),slip=[0,0,0,0],seen=[0,0,0,0],heel={},pause={}
  for(const a of plan.list.filter(a=>a.type==='cruise')){
    const style=a.look[3]>>4
    if(style===1&&!a.lag&&a.v<3.2)pause[a.i]=a.ride
    let was=null
    for(let t=600;t<680;t+=1/30){
      const q={...place(plan,a,t,c)}
      if(was&&q.show&&was.show&&q.k===0&&q.speed>.5&&Math.abs(q.d-was.d)<2){
        // How far the skis point away from where they go; a teacher may go backwards on them.
        const off=q.yaw-Math.atan2(q.x-was.x,was.d-q.d),w=Math.abs(a.tutor?Math.asin(Math.sin(off)):Math.atan2(Math.sin(off),Math.cos(off)))
        if(a.pose==='ski'){seen[style]++;slip[style]+=w>.15}
        else if(style===1)heel[a.i]=Math.min(heel[a.i]??1,q.roll)
      }
      was=q
    }
  }
  // Making room for others turns an expert too, now and then.
  assert.ok(slip[0]>.2*seen[0]&&slip[3]<.15*seen[3],slip+' of '+seen)
  assert.ok(Object.values(heel).length>0&&Object.values(heel).every(r=>r>0),JSON.stringify(heel))
  assert.ok(Object.values(pause).length>4&&Object.values(pause).every(m=>m<=60),JSON.stringify(pause))
})
test('traffic: groups rest apart, the quicker one eases off and goes by with room, the same whoever asks and in whatever order',()=>{
  let near=0,moments=0,eased=0,checked=0
  for(const [m,r] of [[0,4],[3,2]]){
    const c=makeCourse(m,r,{},'free'),plan=folkPlan(c),other=folkPlan(makeCourse(m,r,{},'free')),list=plan.list.filter(a=>a.type==='cruise')
    for(let t=600;t<700;t+=.5){
      const spots=list.map(a=>({...place(plan,a,t,c)}))
      if(t%10===0)for(const [i,a] of [...list.entries()].reverse()){assert.deepEqual(place(other,other.list[a.i],t,c,{}),spots[i]);checked++}
      list.forEach((a,i)=>{
        const p=spots[i]
        if(!p.show||p.d<50||p.d>c.length-45)return
        for(let j=0;j<i;j++){
          const q=spots[j],b=list[j]
          if(!q.show||b.d0===a.d0||Math.abs(q.d-p.d)>14)continue
          const gap=Math.hypot(q.x-p.x,q.d-p.d);moments++
          if(gap<.8)near++
          if(p.k===1&&q.k===1&&a.lag==null&&b.lag==null)assert.ok(gap>.8,`${m}/${r}: ${a.i} and ${b.i} rest ${gap.toFixed(2)} m apart`)
        }
        // On a clear hill they would be further down.
        const on={...place({...plan,now:null},{...a,others:[],who:[]},t,c)}
        if(on.d-p.d>1)eased++
      })
    }
  }
  assert.ok(checked>500&&eased>100&&near<.01*moments,`${near} of ${moments} too close, ${eased} eased off`)
})
test('a look up the hill before setting off, and room for a rider coming from above without a jump sideways',()=>{
  const c=makeCourse(0,4,{},'free'),alone=makeCourse(0,4,{},'free'),plan=folkPlan(c),clear=folkPlan(alone);let looked=0,passed=0
  for(const a of plan.list.filter(a=>a.type==='cruise'&&!a.fast&&a.v>5)){
    let was=null,least=9
    c.skier=null;place(plan,a,600,c)
    // A rider at 15 m/s on this skier's own track, catching them up.
    for(let t=600;t<616;t+=1/30){
      const own={...place(clear,clear.list[a.i],t,alone)}
      const d=own.d+(t-606)*8
      c.skier={d,x:own.x-c.center(own.d)+c.center(d)}
      const q={...place(plan,a,t,c)},aside=q.x-own.x
      if(q.glance&&Math.abs(Math.atan2(Math.sin(q.yaw+q.glance),Math.cos(q.yaw+q.glance)))<.9)looked++
      if(was!=null&&own.show)assert.ok(Math.abs(aside-was)<.2,`${a.i} jumped ${aside-was}`)
      if(own.show&&own.k===0&&Math.abs(own.d-c.skier.d)<1.5)least=Math.min(least,Math.abs(aside))
      was=own.show?aside:null
    }
    if(least<9){passed++;assert.ok(least>1.2,`${a.i} left ${least.toFixed(2)} m`)}
  }
  assert.ok(looked>50&&passed>5,`${looked} looks, ${passed} passes`)
})
test('groups: a family waits for its last one, friends talk, point and film each other, a class copies its teacher',()=>{
  const c=makeCourse(0,4,{},'free'),plan=folkPlan(c),groups=new Map(),did={waited:0,talk:0,point:0,film:0,copied:0,teach:0}
  for(const a of plan.list.filter(a=>a.type==='cruise'))groups.get(a.like)?.push(a)??groups.set(a.like,[a])
  assert.ok([...groups.values()].some(g=>g.length===3&&!g[0].school&&g[2].scale<1),'a family with a child')
  for(const g of groups.values()){
    if(g.length<2)continue
    let before=null
    for(let t=600;t<760;t+=.1){
      const q=g.map(a=>({...place(plan,a,t,c)}))
      if(q.every(p=>p.show)&&before?.every(p=>p.show)){
        const there=q.filter(p=>p.k===1&&p.speed===0).length
        if(!g[0].school&&there&&there<g.length)did.waited++
        // Nobody sets off while one of them is still on the way.
        q.forEach((p,i)=>{if(before[i].k===1&&before[i].speed===0&&p.speed>0)assert.ok(before.every(b=>b.k===1),`${g[i].i} left at ${t.toFixed(1)} s without the others`)})
        if(q[0].talk>.8&&q[1].talk<-.3)g[0].school?did.teach++:did.talk++
        if(q.some(p=>p.point>.9)&&q.filter(p=>p.point>.9).length===1)did.point++
        if(q[0].film>.9)did.film++
        // The same lean in the same place on the hill, but for a teacher who skis backwards.
        if(g[0].school&&!q[0].k&&!q[1].k){
          const lead=place(plan,g[0],t-g[1].back/(g[0].v*1.136),c)
          if(!lead.drill&&Math.abs(lead.d-q[1].d)<.05&&lead.speed>.79&&q[1].speed>.79){assert.ok(Math.abs(lead.roll-q[1].roll)<.03,`pupil leans ${q[1].roll}, teacher ${lead.roll}`);did.copied++}
        }
      }
      before=q
    }
  }
  for(const k in did)assert.ok(did[k]>10,JSON.stringify(did))
})
test('skiers now and then go down, slide on, get up, brush off the snow and go on, with their friend beside them all the while',()=>{
  const c=makeCourse(0,4,{},'free'),plan=folkPlan(c),seen={sat:0,lay:0,brushed:0,friend:0,slid:0,on:0}
  for(const a of plan.list.filter(a=>a.type==='cruise'&&a.pose==='ski')){ // boarders sit at every stop: skiers.test.js
    let was=null,from=null,brushed=false
    for(let t=600;t<800;t+=1/20){
      const q={...place(plan,a,t,c)},f=q.sit+Math.abs(q.lie)/(Math.PI/2)
      if(q.show&&was?.show){
        // Only beginners end up out on the run; a good skier goes down at the side, where they were going to stop.
        if(f>.999&&q.k===1&&!a.green)assert.ok(Math.abs(q.x-c.center(q.d))>.8*c.half(q.d))
        assert.ok(Math.abs(f-(was.sit+Math.abs(was.lie)/(Math.PI/2)))<.25,'nobody drops in a single frame')
        if(f&&from===null){from=q.d;brushed=false}
        if(f>.999){
          q.sit>.5?seen.sat++:seen.lay++
          if(q.d-from>1.5)seen.slid++
          assert.ok(q.d-from<8,`slides ${q.d-from} m`)
          if(q.k===1)for(const b of plan.list)if(b.like===a.like&&b!==a&&b.m<2){
            const p=place(plan,b,t,c)
            if(p.k===1){seen.friend++;assert.ok(Math.hypot(p.x-q.x,p.d-q.d)<(a.green?6:7)&&(b.pose==='board'||!p.sit)&&!p.lie,`${b.i} is ${Math.hypot(p.x-q.x,p.d-q.d).toFixed(1)} m from ${a.i}, sits ${p.sit}, ${p.x} ${p.d} ${q.x} ${q.d}`)}
          }
        }
        if(q.brush>.9){seen.brushed++;brushed=true;assert.ok(!q.lie)}
        if(from!==null&&!f&&q.speed===1*Math.min(1,a.v/4)&&brushed){seen.on++;from=null}
      }else from=null
      was=q
    }
  }
  for(const k in seen)assert.ok(seen[k]>0,JSON.stringify(seen))
})
