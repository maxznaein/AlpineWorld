// Two more runs on every mountain (routes 5 and 6, trails.js `more`): solo
// only, each remembered by its turns, coloured by its own measured steepness,
// and never offered to or sent to the online service, which knows routes 0-4.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeCourse,mountains,runCount,soloRun,shared,reach} from '../src/trails.js'
import {modes,routeCount,validCourse,settingsFor} from '../src/config.js'
import {runOf,levelOf,levelFor,steepness,from,zoneEnd,maxHeading} from '../src/identity.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {pilot,par,medal,classic} from '../src/goals.js'
import {keptMedal,parseBest,addRun,board,jumpRun,jumps,topKey} from '../src/boards.js'
import {bests} from '../src/home.js'
import {laneOf} from '../src/relief.js'
import {roomForm,Session} from '../src/network.js'
import {shiftCourse,startLedger} from '../workspace/resort-ledger.js'

const deg=Math.PI/180,solo=[5,6]
const each=f=>{for(let n=0;n<9;n++)for(const r of solo)f(n,r)}
const free=new Map()
const course=(n,r)=>{const k=n+'-'+r;if(!free.has(k))free.set(k,makeCourse(n,r,{},'free'));return free.get(k)}
const head=(c,d)=>Math.atan((c.center(d+1)-c.center(d-1))/2)/deg
const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
function ride(c,board,assist=false){
  const r=spawn(c,board),u=still()
  for(let i=0;i<60000&&!r.ended;i++){
    const s=assist?null:pilot(c,r)
    u.steer=s??0
    tick(r,c,u,step,s===null,undefined,classic)
    assert.ok(Number.isFinite(r.x+r.y+r.speed+r.yaw))
  }
  return r
}

test('twelve runs a mountain: the five the online service knows and seven solo runs',()=>{
  assert.equal(shared,routeCount)
  for(const [n,m] of mountains.entries()){
    // workspace/ reads `runs` (resort-ledger.js rotates through it, mcp.js lists it): still five.
    assert.equal(m.runs.length,routeCount)
    // The newest four carry their seven in `more`, the others five of them in more-runs.js.
    assert.equal(m.more.length,n<12?2:7)
    assert.equal(runCount(n),12)
    assert.deepEqual(m.all.slice(0,5+m.more.length),[...m.runs,...m.more])
    assert.equal(new Set(m.all.map(r=>r[0])).size,12,m.name+' names')
    for(const [name,length] of m.more){
      assert.ok(name&&!/\d/.test(name))
      // A length that fits the mountain: between its nursery slope and its home run.
      if(n<12)assert.ok(length>=m.runs[0][1]&&length<=m.runs[4][1],name+' '+length)
      else assert.ok(length>=1500&&length<=4000,name+' '+length)
    }
    for(const r of solo){assert.ok(soloRun(r));assert.ok(!validCourse(n+'-'+r),'the service never accepts '+n+'-'+r)}
    for(let r=0;r<5;r++)assert.ok(!soloRun(r))
  }
  assert.equal(runCount(mountains.length),0)
  // One blue and one red on every mountain.
  for(let n=0;n<mountains.length;n++)assert.deepEqual(solo.map(r=>levelOf(n,r).level).sort(),['blue','red'],mountains[n].name)
})

test('each new run has its own row, three sections and the colour its steepness earns',()=>{
  const seen=new Map()
  each((n,r)=>{
    const row=runOf(n,r),c=course(n,r),l=levelOf(n,r),s=steepness(c)
    assert.ok(row&&row.shape&&(row.k===0||row.k===1),`${n}-${r}`)
    assert.equal(c.level,l.level);assert.equal(c.itinerary,false);assert.equal(c.line,2);assert.equal(c.identity.shape,row.shape)
    assert.equal(levelFor(s.steep),l.level,`${c.name}: steepest 60 m ${(100*s.steep).toFixed(1)}%`)
    assert.equal(c.sections.length,3)
    c.sections.forEach((sec,i)=>{
      assert.ok(sec.name&&sec.d>110&&sec.d<c.length-90,c.name+' '+sec.name)
      if(i)assert.ok(sec.d>c.sections[i-1].d+20,c.name+' sections in order')
    })
    // No tow on them (only the nursery slope and the home run have the drag lift).
    assert.equal(c.tow,null)
    // A shape on two mountains is built differently.
    const key=JSON.stringify(row.f)
    for(const other of seen.get(row.shape)||[])assert.notEqual(key,other,row.shape+' twice alike')
    seen.set(row.shape,[...(seen.get(row.shape)||[]),key])
  })
  // Five kinds of turn, each on three or four mountains.
  const kinds=new Map()
  each((n,r)=>{const k=runOf(n,r).shape.replace(/^(larch|birch|burn) /,'');kinds.set(k,(kinds.get(k)||0)+1)})
  assert.deepEqual([...kinds.keys()].sort(),['cutback','fall-aways','giant slalom','shoulder curve','slalom'])
  for(const v of kinds.values())assert.ok(v>=3&&v<=4)
})

// Alternate peaks of the heading past `min` degrees, in metres down the run.
function swings(c,min){
  const out=[];let sign=0,best=0,at=0
  for(let d=from;d<zoneEnd(c.route,c.length);d++){
    const h=head(c,d)
    if(Math.abs(h)>=min&&Math.sign(h)!==sign){if(sign)out.push(at);sign=Math.sign(h);best=0}
    if(sign&&Math.sign(h)===sign&&Math.abs(h)>best){best=Math.abs(h);at=d}
  }
  if(sign)out.push(at)
  return out
}
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]}
const gaps=a=>a.slice(1).map((d,i)=>d-a[i])

test('the turns are what each new run is remembered by, and they can be measured',()=>{
  each((n,r)=>{
    const c=course(n,r),shape=runOf(n,r).shape,end=zoneEnd(r,c.length)
    if(shape==='giant slalom'){
      // Long, even sweeps: a dozen and more past 25 degrees, 80 to 130 m apart.
      const s=swings(c,25)
      assert.ok(s.length>=12,c.name+' '+s.length);assert.ok(median(gaps(s))>=80&&median(gaps(s))<=130,c.name+' '+median(gaps(s)))
    }else if(/slalom$/.test(shape)){
      // Short linked S-bends: fourteen and more past 20 degrees, 55 to 75 m apart, on a narrow piste.
      const s=swings(c,20)
      assert.ok(s.length>=14,c.name+' '+s.length);assert.ok(median(gaps(s))>=55&&median(gaps(s))<=75,c.name+' '+median(gaps(s)))
      assert.ok(runOf(n,r).half<=10)
    }else if(shape==='cutback'){
      // A traverse of 200 m and more at 8 degrees and more one way, then a cut back at 35 and more the other.
      let peak=0,at=0
      for(let d=from;d<end;d++)if(Math.abs(head(c,d))>Math.abs(peak)){peak=head(c,d);at=d}
      assert.ok(Math.abs(peak)>=35,c.name+' cut '+peak)
      let run=0,best=0
      for(let d=at-400;d<at;d++){run=-Math.sign(peak)*head(c,d)>=8?run+1:0;best=Math.max(best,run)}
      assert.ok(best>=200,c.name+' traverse '+best)
    }else if(shape==='shoulder curve'){
      // One long curve: the heading swings steadily from 18 degrees one way to 18 the other over 500 m and more.
      const H=[];for(let d=from;d<end;d+=5)H.push([d,head(c,d)])
      let best=null
      for(let i=0;i<H.length;i++)if(Math.abs(H[i][1])>=18)for(let j=i+1;j<H.length&&H[j][0]-H[i][0]<=800;j++){
        if(Math.abs(H[j][1])<18||Math.sign(H[j][1])===Math.sign(H[i][1]))continue
        let tv=0;for(let k=i+1;k<=j;k++)tv+=Math.abs(H[k][1]-H[k-1][1])
        const net=Math.abs(H[j][1]-H[i][1])
        if(tv<=1.15*net&&(!best||H[j][0]-H[i][0]>best.len))best={len:H[j][0]-H[i][0],a:H[i][0],b:H[j][0],net,turn:Math.sign(H[j][1]-H[i][1])}
      }
      assert.ok(best&&best.len>=500&&best.net>=40,c.name+' '+JSON.stringify(best))
      // Banked: through the middle of the curve its outside edge stands higher than the inside one.
      const d=(best.a+best.b)/2,x=c.center(d),w=.8*c.half(d),out=-best.turn
      assert.ok(c.heightAt(x+out*w,d)-c.heightAt(x-out*w,d)>=.5,c.name+' bank')
      // And the shoulder rises on the inside.
      const edge=x-out*c.half(d)
      assert.ok(c.heightAt(edge-out*18,d)-c.heightAt(edge,d)>=3,c.name+' shoulder')
    }else if(shape==='fall-aways'){
      // A cruiser: nearly straight, and twice a bench then a drop at a quarter steeper than the run.
      const mean=steepness(c).mean,g=d=>(c.middle(d-15)-c.middle(d+15))/30/mean,H=[]
      for(let d=from;d<end;d+=3)H.push(Math.abs(head(c,d)))
      assert.ok(H.sort((a,b)=>a-b)[Math.floor(.9*(H.length-1))]<12,c.name+' straight')
      const drops=[];let steep=0,bench=0,last=-1e9
      for(let d=from;d<end;d++){
        const v=g(d)
        bench=v<=.75?bench+1:0;if(bench>=60)last=d
        steep=v>=1.25?steep+1:0
        if(steep===40&&d-last<200&&(!drops.length||d-drops.at(-1)>200))drops.push(d)
      }
      assert.ok(drops.length>=2,c.name+' '+drops)
    }else assert.fail('unknown shape '+shape)
  })
})

test('the new runs stay inside what the physics accepts, in every mode and tuning',()=>{
  for(const tuning of [{},{bends:135},{bends:135,pitch:125},{pitch:80}])for(const mode of Object.keys(modes))each((n,r)=>{
    const c=makeCourse(n,r,tuning,mode)
    let h=0,wide=0
    for(let d=-20;d<c.length+40;d+=3){h=Math.max(h,Math.abs(head(c,d))*deg);wide=Math.max(wide,Math.abs(c.center(d))+c.half(d)+reach)}
    assert.ok(h<=maxHeading+.01,`${mode} ${n}-${r} heading ${(h/deg).toFixed(1)}`)
    assert.ok(wide<116,`${mode} ${n}-${r} reaches ${wide.toFixed(1)} m across`)
    assert.ok(Number.isFinite(c.drop)&&c.drop>40&&c.drop<1500)
  })
  each((n,r)=>{
    const c=course(n,r),p=makeCourse(n,r,{},'park')
    // No bend on the centre line tighter than 30 m.
    for(let d=from;d<zoneEnd(r,c.length);d+=2){
      const k=Math.abs(c.center(d-6)-2*c.center(d)+c.center(d+6))/36,slope=(c.center(d+1)-c.center(d-1))/2
      assert.ok(k<1e-9||Math.pow(1+slope*slope,1.5)/k>=30,`${c.name} bends at ${d}`)
    }
    // The start area is the mountain's own (the arch, the board, the gondola's top station).
    for(let d=-10;d<=55;d+=2.5)for(const key of ['center','half','middle'])assert.equal(c[key](d),p[key](d),`${c.name} ${key} at ${d}`)
  })
})

test('every new run can be finished in every mode on skis and on a board, and hands free with the aid',()=>{
  each((n,r)=>{
    for(const mode of Object.keys(modes))for(const b of [false,true]){
      const c=makeCourse(n,r,{},mode),q=ride(c,b)
      assert.ok(q.ended,`${c.name} ${mode} ${b?'board':'skis'} at ${Math.round(q.d)} of ${c.length}`)
      assert.equal(q.index,c.gates.length)
      assert.equal(c.gates.length>0,mode==='race'||mode==='slalom'||mode==='downhill')
      if(mode!=='park'&&mode!=='bumps')assert.ok(q.top>14,c.name+' '+mode+' top '+q.top)
    }
    // Nobody steering, the steering aid on: it still gets to the bottom.
    for(const b of [false,true]){
      const c=course(n,r),q=spawn(c,b),u=still()
      q.quickup=true
      for(let i=0;i<90000&&!q.ended;i++)tick(q,c,u,step,true)
      assert.ok(q.ended,`${c.name} hands free ${b?'board':'skis'}`)
    }
  })
})

test('routes 0-4 keep the line they had (free mode, as 9e8a6f5 built it)',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/runs-0-4.json',import.meta.url)))
  assert.equal(fixture.courses.length,45)
  for(const {n,r,name,level,steep,drop,points} of fixture.courses){
    const c=makeCourse(n,r,{},'free')
    assert.equal(c.name,name);assert.equal(levelOf(n,r).level,level);assert.equal(c.drop,drop)
    assert.equal(+steepness(c).steep.toFixed(9),steep)
    points.forEach((v,i)=>{const d=c.length*i/20;assert.deepEqual([c.center(d),c.half(d),c.middle(d)].map(x=>+x.toFixed(9)),v,`${n}-${r} at ${d}`)})
  }
})

test('a saved route 5 or 6 comes back; old saves read as before',async()=>{
  const s={}
  globalThis.localStorage={getItem:k=>s[k]??null,setItem(k,v){s[k]=v},removeItem(k){delete s[k]}}
  globalThis.matchMedia??=()=>({matches:false})
  const {loadPlayer,savePlayer}=await import('../src/save.js')
  for(const [n,r] of [[0,5],[8,6],[3,4],[6,0]]){
    const p=loadPlayer()
    assert.ok(savePlayer({...p,n,r,mode:'race'}))
    const back=loadPlayer()
    assert.deepEqual([back.n,back.r],[n,r])
  }
  for(const [saved,want] of [[{n:2,r:3},3],[{n:2,r:11},11],[{n:2,r:12},0],[{n:2,r:-1},0],[{n:2,r:'5'},0],[{n:12,r:6},6],[{n:2,r:6.5},0]]){
    s['aw2.player']=JSON.stringify({...saved,mode:'race'})
    assert.equal(loadPlayer().r,want,JSON.stringify(saved))
  }
})

test('records, medals, boards and jumps work on the new runs, with no 2.9 reference',()=>{
  const st=memory()
  each((n,r)=>{
    const c=makeCourse(n,r,{},'race'),t=par(c,false)
    assert.ok(t>0)
    // No 2.9 time to keep a medal from: the medal is the one this time earns now.
    assert.equal(keptMedal(c,false,t),medal(c,false,t))
    assert.equal(keptMedal(c,false,t*2),medal(c,false,t*2))
    assert.equal(keptMedal({m:c.m,mode:'race',route:r},false,t,-1),-1)
    assert.equal(keptMedal(makeCourse(n,r,{},'park'),true,500,-1),-1)
    const key=['aw2.best',c.m.id,r,'race',0,0,...Object.values(c.tuning),'l2'].join('.')
    const p=parseBest(key)
    assert.ok(p&&p.route===r&&p.n===n&&p.line===2&&p.stock,key)
    st.setItem(key,JSON.stringify(t))
    assert.ok(addRun(st,{c,mode:'race',board:false,assist:false,value:t,date:'2026-12-18',name:'Ana'})>=1)
    assert.ok(st.getItem(topKey(n,r,'race',false)))
    assert.equal(board(st,{n,route:r,mode:'race',board:false}).now[0].v,t)
  })
  const rows=bests(st)
  assert.equal(rows.length,18)
  assert.deepEqual(rows.map(w=>w.route).sort(),[...Array(9).fill(5),...Array(9).fill(6)])
  assert.ok(rows.every(w=>w.name===mountains[w.n].all[w.route][0]))
  // A jump on a new run is kept on the Highest Jump board.
  const j=memory(),c=makeCourse(2,6,{},'free')
  jumpRun(j,{c,board:false,date:'2026-12-18',id:'a',name:'Ana'}).land({peak:4.2},{landing:'clean'})
  assert.deepEqual(jumps(j,{n:2,board:false}).map(e=>[e.h,e.r]),[[4.2,6]])
  assert.deepEqual(jumps(j,{board:false}).map(e=>[e.h,e.r,e.mountain]),[[4.2,6,2]])
})

test('the piste map draws twelve lanes apart, gentlest on the left',()=>{
  const lanes=Array.from({length:12},(_,r)=>laneOf(r))
  assert.equal(new Set(lanes).size,12)
  const order=[...lanes.keys()].sort((a,b)=>lanes[a]-lanes[b])
  assert.deepEqual(order,[4,7,0,8,5,9,1,6,10,2,11,3])
  for(let i=1;i<12;i++)assert.ok(lanes[order[i]]-lanes[order[i-1]]>=.65)
})

test('co-op and rooms only ever get routes 0-4: a solo run says so',async()=>{
  // The shared resort's piste of the day rotates through the five the service knows.
  for(let n=0;n<9;n++)for(let r=0;r<5;r++){
    const s={base:{n,r,tuning:settingsFor(mountains[n],{})},round:1,progress:startLedger(),plan:{}}
    for(let day=1;day<=16;day++){s.progress.day=day;const c=shiftCourse(s);assert.ok(validCourse(c.n+'-'+c.r)&&c.r<5,`${n}-${r} day ${day}: ${c.r}`)}
  }
  // The online sheet: a solo run cannot host, and says why; the five can.
  const solo=makeCourse(1,5,{},'race'),plain=makeCourse(1,1,{},'race')
  const a=roomForm(solo),b=roomForm(plain)
  assert.ok(a.includes('Solo run')&&a.includes(solo.name))
  assert.ok(!a.includes('data-do="host"')&&!a.includes('data-do="host-resort"'))
  assert.ok(a.includes('data-do="join"'),'joining a friend is still offered')
  assert.ok(b.includes('data-do="host"')&&b.includes('data-do="host-resort"')&&!b.includes('Solo run'))
  // And nothing with a route over 4 is ever sent.
  const sent=[],was=globalThis.fetch
  globalThis.fetch=async(url,o)=>{sent.push(JSON.parse(o.body));throw Error('offline')}
  try{
    for(const resort of [false,true]){
      const host=new Session({receive(){}})
      await assert.rejects(host.connect(null,'Ana',{board:false,looks:[{},{}]},solo,resort),e=>e.tag==='solo')
    }
    assert.equal(sent.length,0)
    const guest=new Session({receive(){}})
    await assert.rejects(guest.connect('ABC234','Ana',{board:false,looks:[{},{}]},solo))
    assert.equal(sent.length,1)
    assert.equal(sent[0].op,'join')
    assert.ok(sent[0].course.r<5&&validCourse(sent[0].course.n+'-'+sent[0].course.r))
  }finally{globalThis.fetch=was}
})
