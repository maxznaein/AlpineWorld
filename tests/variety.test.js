import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains,atlasPeaks,timed,grades,gradeColors} from '../src/trails.js'
import {modes,validCourse,peakCount,routeCount} from '../src/config.js'
import {spawn,step,still,tick,penalty} from '../src/physics.js'
import {pilot,par,targets,medal,validTrace,ghostState,gap,classic} from '../src/goals.js'
import {createTour} from '../src/tour.js'
import {levelOf} from '../src/identity.js'

function ride(c,board=false,steer=pilot){
  const r=spawn(c,board),u=still(),events=[]
  for(let i=0;i<40000&&!r.ended;i++){
    const s=steer(c,r)
    u.steer=s??0
    tick(r,c,u,step,s===null,(name,v)=>events.push([name,v]),classic)
    assert.ok(Number.isFinite(r.x+r.y+r.speed+r.yaw+r.load+r.slip))
  }
  assert.ok(r.ended,c.m.name+' '+c.name+' '+c.mode+' should finish')
  return {r,events}
}
test('the mountain table, the course keys and the story agree',()=>{
  assert.equal(peakCount,9)
  assert.equal(new Set(mountains.map(m=>m.id)).size,mountains.length)
  assert.equal(new Set(mountains.map(m=>m.seed)).size,mountains.length)
  for(const [n,m] of mountains.entries()){
    assert.equal(m.runs.length,routeCount)
    assert.ok(m.weather>=0&&m.weather<=5)
    for(let r=0;r<routeCount;r++)assert.equal(validCourse(n+'-'+r),n<peakCount)
  }
  assert.ok(!validCourse(peakCount+'-0')&&!validCourse('0-'+routeCount)&&!validCourse('00-1'))
  assert.equal(grades.length,routeCount)
  assert.equal(gradeColors.length,routeCount)
  assert.deepEqual(atlasPeaks.map(m=>m.id),['vento','arolla','kestrel','asahi','lumiere','boreal'])
  createTour(atlasPeaks,{getItem:()=>null,setItem:()=>{}})
  assert.deepEqual(Object.keys(modes).slice().sort(),['bumps','cross','downhill','free','glade','park','race','slalom'])
})
test('the original eighteen pistes keep their length and gates; their drop is their own',()=>{
  // Length, drop and gate count of each original time trial, as shipped in 2.1.
  // Since Phase 2 every run has its own shape and an honest gradient
  // (identity.js), so the drops changed on purpose: the owner allowed the
  // runs to be reshaped in every mode. Length and gates (what the online
  // service checks) stay; tests/online-courses.test.js holds every course.
  const shipped={'0-0':[1020,228,15],'0-1':[1490,431,24],'0-2':[1670,591,31],'1-2':[2080,795,39],'3-0':[870,184,12],'4-2':[2280,885,43],'5-1':[1370,399,22]}
  for(const [key,[length,drop,gates]] of Object.entries(shipped)){
    const [n,r]=key.split('-').map(Number),c=makeCourse(n,r)
    assert.deepEqual([c.length,c.gates.length],[length,gates],key)
    assert.equal(c.line,2,key)
    // A sensible drop: a little over half to a little over the old one, by the new grade.
    assert.ok(c.drop>.4*drop&&c.drop<1.1*drop,key+' drop '+c.drop)
  }
})
for(const mode of Object.keys(modes)){
  test(modes[mode]+' · every mountain and route can be finished on skis or a board',()=>{
    for(let n=0;n<mountains.length;n++)for(let i=0;i<routeCount;i++){
      const c=makeCourse(n,i,{},mode)
      const {r}=ride(c,!!((n+i)%2))
      // A green is gentle all the way, so its top speed is lower.
      assert.ok(r.top>(levelOf(n,i).level==='green'?11:14),c.name+' '+mode+' top '+r.top)
      assert.equal(r.index,c.gates.length)
      assert.equal(c.gates.length>0,timed(mode))
      assert.equal(r.result,r.time+penalty*(r.index-r.passes))
    }
  })
}
test('slalom is tighter than a time trial and downhill is faster and more open',()=>{
  for(const [n,i] of [[0,0],[4,1],[7,2]]){
    const race=makeCourse(n,i),slalom=makeCourse(n,i,{},'slalom'),down=makeCourse(n,i,{},'downhill')
    assert.ok(slalom.gates.length>race.gates.length*1.5)
    assert.ok(slalom.gates[0].half<race.gates[0].half)
    assert.ok(down.gates.length<race.gates.length*.7&&down.gates[0].half>race.gates[0].half)
    assert.ok(down.grade>race.grade&&down.width>race.width)
    const a=ride(race).r,b=ride(down)
    assert.ok(b.r.top>a.top)
    assert.ok(down.trap&&down.trap.end-down.trap.start===100&&down.trap.end<down.length)
    const trap=b.events.filter(e=>e[0]==='trap')
    assert.equal(trap.length,1)
    assert.ok(trap[0][1]>12&&trap[0][1]<=43&&b.r.trapSpeed===trap[0][1])
  }
})
test('an easy slalom can be cleaned and its gates alternate',()=>{
  for(const n of [0,3,6]){
    const c=makeCourse(n,0,{},'slalom')
    const {r}=ride(c)
    assert.equal(r.passes,c.gates.length)
    for(let i=1;i<c.gates.length;i++){
      assert.notEqual(c.gates[i].red,c.gates[i-1].red)
      assert.ok(c.gates[i].d-c.gates[i-1].d>20)
    }
  }
})
test('tree run · firs stand on the piste, a lane stays open and a trunk stops the rider',()=>{
  for(const [n,i] of [[2,1],[6,3],[3,0]]){
    const c=makeCourse(n,i,{},'glade')
    assert.ok(c.trees.length>80)
    for(let k=0;k<c.trees.length;k++){
      const t=c.trees[k]
      if(k)assert.ok(t.d>=c.trees[k-1].d)
      assert.ok(Math.abs(t.x-c.center(t.d))<c.half(t.d),'trees stand inside the piste')
      assert.ok(Math.abs(t.x-c.lane(t.d))>t.r+1.9,'the lane is wider than a rider')
      assert.ok(!c.rolls.some(roll=>t.d>roll.d-6&&t.d<roll.d+27),'no tree in a landing')
    }
    assert.equal(ride(c,n%2===0).r.hits,0,'the reference line touches nothing')
    // Aim straight at a trunk.
    const r=spawn(c,false),u=still(),t=c.trees[20],events=[]
    for(let k=0;k<600;k++)tick(r,c,u,step,true)
    Object.assign(r,{d:t.d-8,x:t.x,yaw:0,speed:16,tree:0,contact:true})
    r.y=r.ground=c.heightAt(r.x,r.d)
    for(let k=0;k<240;k++)tick(r,c,u,step,false,name=>events.push(name))
    assert.equal(r.hits,1)
    assert.ok(events.includes('tree')&&events.includes('fall'))
    assert.ok(r.speed<8&&Math.abs(r.x-t.x)>t.r)
  }
  assert.equal(makeCourse(2,1).trees.length,0)
})
test('cross · banked S-bends and rollers that other modes do not have',()=>{
  const c=makeCourse(5,1,{},'cross'),plain=makeCourse(5,1,{},'free')
  assert.ok(c.waves.length>=3&&plain.waves.length===0)
  // A crest stands above the line joining the troughs either side of it.
  const wave=c.waves[0],at=u=>c.heightAt(c.center(wave.d+u),wave.d+u)
  assert.ok(at(4.75+9.5)-(at(9.5+.01)+at(19-.01))/2>wave.size*.6,'a roller stands above the fall line')
  let bends=0,walls=0
  for(let d=200;d<c.length-200;d+=1){
    const turn=c.center(d+1)-2*c.center(d)+c.center(d-1)
    if(Math.abs(turn)>.018){
      bends++
      // The wall is on the outside of the turn.
      const out=-Math.sign(turn)*(c.half(d)-.5)
      walls+=c.heightAt(c.center(d)+out,d)-c.heightAt(c.center(d)-out,d)>.5
    }
  }
  assert.ok(bends>100&&walls>bends*.6,walls+' banked of '+bends)
})
test('medals are ordered and reachable, and free ride has none',()=>{
  for(const mode of ['race','slalom','downhill','cross','glade','bumps']){
    const c=makeCourse(3,0,{},mode),t=targets(c,false),time=par(c,false)
    assert.ok(t[0]<t[1]&&t[1]<t[2]&&t[0]>20)
    assert.equal(par(c,false),time)
    assert.equal(medal(c,false,time),1,'the reference run is worth silver')
    assert.equal(medal(c,false,t[0]-.01),0)
    assert.equal(medal(c,false,t[2]+1),-1)
    assert.equal(medal(c,false,0),-1)
  }
  const park=makeCourse(3,0,{},'park'),p=targets(park,true)
  assert.ok(p[0]>p[1]&&p[1]>p[2]&&p[2]>0)
  assert.equal(medal(park,true,p[0]),0)
  assert.equal(medal(park,true,p[2]-1),-1)
  assert.equal(targets(makeCourse(3,0,{},'free'),false),null)
})
test('a saved run replays as a ghost and gives a running gap',()=>{
  const c=makeCourse(0,0),{r}=ride(c)
  assert.ok(validTrace(r.trace))
  assert.ok(!validTrace([])&&!validTrace(r.trace.map(p=>p.slice(1)))&&!validTrace('x')&&!validTrace([[1,2,3,4,NaN]]))
  let last=-1
  for(let t=1;t<r.time-.3;t+=1.37){
    const g=ghostState(r.trace,t,c)
    assert.ok(g.d>last&&g.jump>=0&&g.y>=c.heightAt(g.x,g.d)-1e-9)
    assert.ok(g.speed>=0&&g.speed<44)
    last=g.d
  }
  assert.equal(ghostState(r.trace,r.time+5,c),null)
  // The same run against itself is level. A slower one falls behind.
  const again=spawn(c,false),u=still(),state={i:0}
  let worst=0
  for(let i=0;i<120*30;i++){
    u.steer=pilot(c,again)??0
    tick(again,c,u,step,false,undefined,classic)
    if(i%60===0&&again.time>2)worst=Math.max(worst,Math.abs(gap(r.trace,again,state)))
  }
  assert.ok(worst<.12,'gap to an identical run was '+worst)
  const slow=spawn(c,false),lag={i:0}
  for(let i=0;i<120*30;i++){
    u.steer=pilot(c,slow)??0;u.brake=i>600&&i<1200
    tick(slow,c,u,step,false,undefined,classic)
  }
  assert.ok(gap(r.trace,slow,lag)>.5)
})

test('tree run · no two trunks trap a rider and a hands-free run always gets down',()=>{
  for(let n=0;n<mountains.length;n++)for(let i=0;i<routeCount;i++){
    const c=makeCourse(n,i,{},'glade'),all=c.trees
    for(let a=0;a<all.length;a++)for(let b=a+1;b<all.length&&all[b].d-all[a].d<4;b++){
      assert.ok(Math.hypot(all[a].x-all[b].x,all[a].d-all[b].d)-all[a].r-all[b].r>1.6,c.m.name+' '+i+' trunks '+a+' and '+b)
    }
    // Hands free, nobody presses to get up after a trunk: Quick recovery
    // (crash.js) is what stands a rider up without input.
    const r=spawn(c,i%2===1),u=still()
    r.quickup=true
    let events=0
    for(let k=0;k<60000&&!r.ended;k++)tick(r,c,u,step,true,()=>events++)
    assert.ok(r.ended&&r.hits<60&&events<600,c.m.name+' '+i+' hits '+r.hits+' events '+events)
  }
})
