import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {workView} from '../src/work.js'
import {body} from '../src/crowd-body.js'
import {at as bone,skinned,WIDTH,SIZES,FOOT,HEAD,PELVIS} from '../src/crowd-pose.js'
import {Children} from '../src/lesson-view.js'
import {drills,layout,Drill,LessonRun,startLesson,tries,liftResult,movedOn,moveOn,liftDone} from '../src/lesson.js'
import {script,people,sagaKey,createSaga,stageAt,firstLesson,firstLessonPassed} from '../src/saga.js'
import {judge} from '../src/career.js'
import {byAge,full} from '../src/technique.js'
import {makeCourse} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {spawn,step} from '../src/physics.js'
const {sin,sign}=Math

const memory=(seed={})=>{
  const data=new Map(Object.entries(seed))
  return {getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),data}
}
const lessons=script.filter(i=>i.lesson),drilled=lessons.filter(i=>i.lesson!=='lift')
const item=id=>script.find(i=>i.id===id)
// One story lesson ridden with the ordinary physics at the stage and form
// the story gives it. `bad` bends the scripted rider's input into a fault.
function ride(it,{board=false,form=.6,bad=null}={}){
  const c=makeCourse(it.n,it.r,{},it.mode,parseDay(it.day)),r=spawn(c,board)
  r.form=form;r.tech=stageAt(script.indexOf(it))
  const run=startLesson(it,c,r,board),said=[]
  for(let i=0;i<120*300&&!r.ended;i++){
    let u=run.pilot(r,1)
    if(bad)u=bad(u,r,run)
    run.tick(r,c,u,step,true,(name,v)=>{if(name==='work')said.push(v.text)})
  }
  return {run,r,said,pass:run.passed,fails:run.drill.fails,fault:run.drill.fault,result:run.result()}
}
// A line the story gives for a key, in every version it has.
const lines=(it,key,board=false)=>[(board?it.board?.[key]:null)??it.say[key]].flat().map(t=>it.who+': '+t)

test('every lesson in the story is set out on its piste and passed by a rider who does it properly, on skis and on a board',()=>{
  assert.ok(drilled.length>=12)
  for(const it of lessons){
    assert.ok(drills[it.lesson]||it.lesson==='lift',it.id)
    assert.ok(people[it.coach]&&it.who===people[it.coach][0],it.id)
    assert.ok(it.teach>=0&&it.teach<=full,it.id)
  }
  for(const it of drilled)for(const board of [false,true])for(const form of [.35,1]){
    const {pass,fails,r,result,said}=ride(it,{board,form}),who=it.id+(board?' on a board':' on skis')+' at '+form
    assert.ok(pass,who+' passes')
    assert.ok(fails<=1,who+' first or second time')
    assert.ok(r.ended&&r.time<150,who+' ends in '+r.time.toFixed(0)+' s')
    assert.ok(r.tech>=drills[it.lesson].at,who+' rides the stage it teaches')
    assert.equal(judge(it,result),'good',who)
    // The first thing said is the story's own opening line, in the coach's name.
    assert.ok(lines(it,'open',board).includes(said[0]),who+': '+said[0])
  }
})
test('each drill fails on the fault it is about, and the coach says so in the story’s words',()=>{
  const faults=[
    ['box','over',u=>({...u,brake:false})],
    ['cones','inside',u=>({...u,steer:0})],
    ['snake','stop',(u,r,run)=>({...u,brake:r.d>run.drill.station?.d0&&r.time%4<1.6})],
    ['roller','fast',u=>({...u,brake:false,tuck:true})],
    ['roller','ground',u=>({...u,jump:false})],
    ['spray','early',(u,r,run)=>({...u,brake:r.d>run.drill.station?.d0+30&&r.d<run.drill.station?.box0||u.brake})],
    ['corridor',['late','out'],(u,r)=>({...u,steer:sign(sin(r.time*Math.PI/1.9))})],
    // Pushing the tails round: every turn skidded, as on the stage below.
    ['arcs','skid',(u,r)=>{r.tech=2;return u}],
    ['pitch','fast',u=>({...u,brake:false,steer:0})],
    ['stopagain','early',(u,r,run)=>({...u,brake:r.d>run.drill.station?.d0+30&&r.d<run.drill.station?.box0||u.brake})],
    ['edges','skid',(u,r)=>{r.tech=2;return u}],
    ['trap','stood',(u,r)=>({...u,tuck:sin(r.time*.8)>-.3})]]
  for(const [id,fault,bad] of faults)for(const board of [false,true]){
    const it=item(id),{pass,fails,fault:got,said}=ride(it,{board,bad}),who=id+(board?' on a board':' on skis')
    assert.ok(!pass,who+' is not passed')
    assert.equal(fails,tries,who+' uses its three tries')
    assert.ok([fault].flat().includes(got),who+': '+got)
    assert.ok(said.some(t=>lines(it,got,board).includes(t)),who+' hears about '+got+': '+said.join(' / '))
    // Each miss is followed by a different word for the next try.
    const again=said.filter(t=>lines(it,'again',board).includes(t))
    assert.equal(again.length,tries-1,who)
    assert.notEqual(again[0],again[1],who)
  }
  // Braking through the parallel turns, and a lesson ridden too fast, are named while they happen.
  for(const [id,key,bad] of [['together','brake',(u,r)=>({...u,brake:r.time%2<.7})],['same','fast',u=>({...u,steer:0,brake:false})]]){
    const {pass,said}=ride(item(id),{bad})
    assert.ok(!pass&&said.some(t=>lines(item(id),key).includes(t)),id+': '+said.join(' / '))
  }
})
test('the drills measure what they say: the box, the cones, the corridor, the rhythm, the skid and the two sides',()=>{
  const c=makeCourse(0,4,{},'free',parseDay('3-0'))
  // Three tries down the hill, each above the last, and nothing past the end asked for.
  for(const [id,def] of Object.entries(drills)){
    const s=layout(def,c)
    assert.ok(s.length>=1&&s.length<=tries,id)
    for(let i=1;i<s.length;i++)assert.ok(s[i].d0>=s[i-1].d1,id)
    assert.ok(s.every(t=>t.marks.some(m=>m.type==='coach')),id+' has its coach')
    assert.ok(layout(def,c,c.length*.3).every(t=>t.d1<=c.length*.3),id)
  }
  const stop=layout(drills.stop,c)[0]
  assert.equal(stop.box1-stop.box0,drills.stop.box)
  assert.ok(stop.marks.some(m=>m.type==='box')&&stop.marks.filter(m=>m.type==='pole').length===4)
  const cones=layout(drills.cones,c)[0]
  assert.deepEqual(cones.gates.map(g=>g.side),[-1,1,-1,1],'one each way')
  assert.ok(layout(drills.short,c)[0].marks.filter(m=>m.type==='pole').length>=20,'a corridor of poles')
  // The two sides, fed arc by arc: a guarded side is hurried and shallow.
  const feed=(arcs,def=drills.even)=>{
    const d=new Drill(def,c)
    for(const a of arcs){d.judge({bad:'',braked:false,out:false,v:a[1]*8,slip:a[1]*.2,...a[0]});if(d.state!=='run')break}
    return d
  }
  const arc=(side,t,peak)=>[{side,t,peak},t]
  const same=feed([1,-1,1,-1,1,-1].map(s=>arc(s,2.1,.62)))
  assert.equal(same.state,'pass')
  const guarded=feed([1,-1,1,-1,1,-1].map(s=>s>0?arc(s,2.2,.66):arc(s,1.3,.4)))
  assert.equal(guarded.state,'run')
  assert.equal(guarded.say.key,'uneven')
  assert.equal(guarded.weak,-1,'the left side is the guarded one')
  // A carved arc counts, a skidded one starts the count again, a shallow one is not a turn.
  const carve=new Drill(drills.carve,c)
  carve.judge({side:1,t:3,peak:.5,slip:.2,v:30,bad:'',braked:false,out:false})
  assert.equal(carve.count,1)
  carve.judge({side:-1,t:3,peak:.5,slip:.9,v:30,bad:'',braked:false,out:false})
  assert.deepEqual([carve.count,carve.say.key],[0,'skid'])
  carve.judge({side:1,t:3,peak:.1,slip:.1,v:30,bad:'',braked:false,out:false})
  assert.equal(carve.count,0)
  // The rhythm of short turns: too slow is late, snatched is rushed.
  const short=new Drill(drills.short,c)
  short.judge({side:1,t:2.2,peak:.4,slip:.5,v:20,bad:'',braked:false,out:false})
  assert.equal(short.say.key,'late')
  short.clock=9
  short.judge({side:-1,t:.3,peak:.4,slip:.1,v:3,bad:'',braked:false,out:false})
  assert.equal(short.say.key,'rush')
})
test('stood in the deep snow beside the piste, the coach says how to get out and the try waits',()=>{
  const it=item('box'),c=makeCourse(it.n,it.r,{},it.mode,parseDay(it.day)),r=spawn(c,true),run=startLesson(it,c,r,true),d=run.drill,said=[]
  r.d=d.station.d0+4;r.x=c.center(r.d)-c.half(r.d)-2;r.speed=0;r.contact=true
  for(let i=0;i<120*12;i++){const {say}=d.feed(r,{},step);if(say)said.push(say.key)}
  assert.deepEqual([said,d.fails],[['deep'],0])
  assert.match(run.line('deep'),/deep snow/)
  assert.notEqual(run.line('over',0),run.line('over',2),'the last box does not promise another')
})
test('the counter beside the clock follows the drill',()=>{
  const it=item('snake'),c=makeCourse(it.n,it.r,{},it.mode,parseDay(it.day)),r=spawn(c,false)
  r.tech=stageAt(script.indexOf(it));r.form=.6
  const run=startLesson(it,c,r,false),seen=new Set()
  assert.match(run.hud(r),/^Flags in \d+ m$/)
  for(let i=0;i<120*120&&!r.ended;i++){run.tick(r,c,run.pilot(r),step,true);seen.add(run.hud(r))}
  for(const n of [1,3,6])assert.ok(seen.has('Turn '+n+' of 6'),'Turn '+n+' of 6')
  assert.ok(seen.has('Passed'))
  const box=item('box'),b=startLesson(box,makeCourse(0,4,{},'free',parseDay('3-0')),spawn(c,false),false)
  assert.match(b.hud(b.r),/^Box in \d+ m$/)
  assert.equal(startLesson(item('road'),c,spawn(c,false),false),null,'a race is not a lesson')
})
test('the story’s technique comes from the lessons, the knee takes some of it, and old saves keep what they had',()=>{
  // Every stage is first ridden in a lesson, in order, and never ahead of the lessons.
  for(const [i,it] of script.entries()){
    assert.ok(stageAt(i)>=0&&stageAt(i)<=4)
    if(it.lesson&&it.lesson!=='lift')assert.ok(drills[it.lesson].at<=Math.max(stageAt(i),it.teach),it.id+' is ridden at a stage it teaches or has')
    if(!it.lesson&&i)assert.ok(stageAt(i)>=stageAt(i-1)||script[i-1].drop!=null,it.id+': only the knee takes a stage away')
  }
  const at=id=>stageAt(script.findIndex(i=>i.id===id))
  assert.deepEqual(['road','poles','befana','club','cairn','lumiere'].map(at),[0,1,2,3,4,4])
  assert.ok(at('barn')<at('lumiere')&&at('barn')>=2,'the knee costs two stages and not the lot')
  assert.deepEqual([at('sides'),at('sled2'),at('coppa'),at('games')],[2,3,4,4])
  // The story view carries it, and the start uses it.
  const store=memory(),saga=createSaga(store)
  const tech=[]
  for(let i=0;i<400&&saga.view().item.type!=='end';i++){
    const v=saga.view()
    if(v.item.type==='job'&&v.stage!=='debrief'){tech.push([v.item.id,v.tech]);saga.finish(saga.begin(v.item),{finished:true,misses:0,hits:0,falls:0,top:5,trap:40,points:5000,landings:5,medal:0,cover:100,jolts:0,time:60})}
    else if(v.item.type==='choice'&&v.stage==='brief')saga.choose(0)
    else saga.advance()
  }
  for(const [id,t] of tech)assert.equal(t,at(id),id)
  // Each step is saved with the id it stands at.
  assert.equal(JSON.parse(store.getItem(sagaKey)).at,'end')
  // A save from before the lessons: same item by id, the stage its age gave it, kept for good.
  const old=n=>({step:n,stage:'brief',tier:'',pick:-1,form:60,points:0,picks:{},tiers:{}})
  for(const [n,id] of [[0,'road'],[3,'club'],[20,'barn'],[21,'sides'],[33,'end']]){
    const store=memory({[sagaKey]:JSON.stringify(old(n))}),v=createSaga(store).view()
    assert.equal(v.item.id,id,'old step '+n)
    assert.equal(v.tech,Math.max(at(id),byAge(v.item.age)),id)
  }
  const back=memory({[sagaKey]:JSON.stringify({...old(21),tiers:{road:'good'}})}),a=createSaga(back)
  assert.equal(a.view().tech,4)
  a.finish(a.begin(a.view().item),{finished:true,misses:0,hits:0,falls:0,top:5})
  a.advance()
  const again=createSaga(back).view()
  assert.equal(again.item.id,'stopagain')
  assert.equal(again.tech,4,'a stage once had is not lost on the next save')
  assert.equal(JSON.parse(back.getItem(sagaKey)).tiers.road,'good')
  // Starting over starts from nothing.
  a.reset()
  assert.equal(createSaga(back).view().tech,0)
  // An old save in the middle of a decision keeps the decision.
  const choice=memory({[sagaKey]:JSON.stringify({...old(18),stage:'debrief',pick:2,picks:{knee:2,school:1}})})
  const c=createSaga(choice).view()
  assert.deepEqual([c.item.id,c.stage,c.pick],['knee','debrief',2])
})
test('the first lesson opens free ski, and a lesson that will not go can be moved on from',()=>{
  const store=memory(),saga=createSaga(store)
  assert.equal(firstLesson,script[0].id)
  assert.ok(!firstLessonPassed(store)&&!firstLessonPassed(memory()))
  let heard=0
  const was=globalThis.dispatchEvent
  globalThis.dispatchEvent=e=>{if(e.type==='alpineworld:first-lesson')heard++}
  try{
    const first=saga.view().item
    assert.equal(saga.finish(saga.begin(first),{finished:false,misses:3}).status,'retry')
    assert.ok(!firstLessonPassed(store))
    // Three tries gone: moving on counts, as scraped through, and can be done properly later.
    assert.ok(moveOn(saga))
    assert.deepEqual([saga.view().stage,saga.view().tier],['debrief','ok'])
    assert.ok(firstLessonPassed(store))
    assert.equal(heard,1)
    assert.ok(!moveOn(saga),'only from a failed lesson')
    assert.equal(saga.finish(saga.begin(first),{finished:true,misses:0}).tier,'good')
    saga.advance()
    assert.equal(heard,1,'said once')
  }finally{globalThis.dispatchEvent=was}
  // An older save that had started the story is past the first lesson.
  assert.ok(firstLessonPassed(memory({[sagaKey]:JSON.stringify({step:2,stage:'brief',tier:'',pick:-1,form:50,points:0,picks:{},tiers:{}})})))
  assert.ok(!firstLessonPassed(memory({[sagaKey]:'{'})))
  // The lift lesson is the boarding from boarding.js: always passed, properly only when clean.
  assert.equal(saga.view().item.lesson,'lift')
  assert.ok(!moveOn(saga))
  assert.ok(liftDone(saga,{grade:'late',misses:1,slowed:false}))
  assert.equal(saga.view().tier,'ok')
  assert.ok(liftDone(saga,{grade:'perfect',misses:0,slowed:false}))
  assert.equal(saga.view().tier,'good')
  assert.ok(!liftDone(createSaga(memory()),{grade:'perfect'}),'not on another item')
  assert.equal(judge(item('button'),liftResult(null)),'ok','a skipped boarding still goes up')
  assert.equal(judge(item('box'),movedOn()),'ok')
  // A lesson run, scored the way the finish panel shows it.
  const it=item('box'),c=makeCourse(0,4,{},'free',parseDay('3-0')),run=new LessonRun(c,it,{board:false}).begin(spawn(c,false))
  assert.equal(run.who,'Dad')
  assert.equal(run.line('again',1),it.say.again[1])
  assert.equal(run.line('over',0),it.say.over[0])
  assert.equal(new LessonRun(c,it,{board:true}).line('open'),it.board.open)
  assert.equal(new LessonRun(c,it,{board:true}).line('over'),it.say.over[0],'the board falls back on the ski line')
})
test('what a lesson sets out is a few meshes, stands the coach at the try being ridden, and leaves nothing behind',()=>{
  for(const id of ['box','cones','corridor','roller','trap']){
    const it=item(id),c=makeCourse(it.n,it.r,{},it.mode,parseDay(it.day)),r=spawn(c,false)
    r.tech=stageAt(script.indexOf(it))
    const run=startLesson(it,c,r,false),scene=new T.Scene(),view=workView(scene,c,run)
    assert.equal(scene.children.length,1,id)
    const meshes=[],made=new Set(),gone=new Set()
    view.root.traverse(o=>{if(o.isMesh){meshes.push(o);made.add(o.geometry);made.add(o.material)}})
    view.frame({},1/60,r)
    assert.ok(meshes.filter(m=>m.count!==0).length<=3,id+': the markers, the coach and the club')
    const tris=meshes[0].geometry.index.count/3
    assert.ok(tris>20&&tris<30000,id+': '+tris+' triangles')
    for(const o of made)o.addEventListener('dispose',()=>gone.add(o))
    // The coach moves on with the tries.
    const at=k=>run.drill.stations[k].marks.find(m=>m.type==='coach')
    assert.ok(Math.abs(view.coach.position.z+at(0).d)<1e-9)
    if(run.drill.stations.length>1){
      run.drill.k=1
      assert.equal(view.frame({},1/60,r),false,'the ordinary camera keeps the picture')
      assert.ok(Math.abs(view.coach.position.z+at(1).d)<1e-9&&Math.abs(view.coach.position.x-at(1).x)<1e-9)
    }
    view.dispose()
    assert.equal(scene.children.length,0)
    assert.equal(gone.size,made.size,id+': everything disposed')
  }
})

test('children stand with Lena and with nobody else: about 1.2 m, big heads, their own clothes, in a snowplough, looking at her',()=>{
  const kids=[]
  for(const it of drilled){
    const c=makeCourse(it.n,it.r,{},it.mode,parseDay(it.day)),r=spawn(c,false),run=startLesson(it,c,r,false),view=workView(new T.Scene(),c,run)
    const m=run.drill.stations[0].marks.find(m=>m.type==='coach')
    r.d=m.d-20;r.x=c.center(r.d);r.y=c.heightAt(r.x,r.d)
    view.frame({},1/60,r)
    assert.equal(view.folk.count,1)
    assert.equal(!!view.club,it.coach==='lena',it.id)
    if(view.club&&!kids.length){
      const {mesh}=view.club,row=mesh.userData.crowd.bones.image.data,g=body(0,1),z=new T.Matrix4(),p=new T.Vector3(),n=new T.Vector3(),jackets=new Set()
      assert.equal(mesh.count,3)
      for(let i=0;i<3;i++){
        const o=4*WIDTH*i;mesh.getMatrixAt(i,z)
        let top=0,low=9
        const a=g.attributes,at=new T.Vector3().setFromMatrixPosition(z)
        for(let k=0;k<a.position.count;k++){
          const zone=a.joint.getX(k);if(zone>5||zone===3)continue
          skinned(row,o,zone,a.skin.getX(k),a.skin.getY(k),a.skin.getZ(k),p.fromBufferAttribute(a.position,k),n.set(0,1,0));p.applyMatrix4(z)
          if(zone===2)top=Math.max(top,p.y-at.y)
        }
        assert.ok(top>1.05&&top<1.32,'height '+top)
        assert.ok(row[o+SIZES+3]>1.2,'a child’s head')
        jackets.add(row.slice(o+SIZES+16,o+SIZES+19).join())
        // Tips together: the feet turn toward each other.
        const foot=s=>new T.Vector3(0,0,1).applyQuaternion(new T.Quaternion().fromArray(row,o+8*bone(FOOT,s)))
        assert.ok(foot(1).x<-.1&&foot(-1).x>.1,'snowplough')
        const eyes=new T.Vector3(0,0,1).applyQuaternion(new T.Quaternion().fromArray(row,o+8*HEAD)).transformDirection(z),want=view.coach.position.clone().add(new T.Vector3(0,1.55,0)).sub(at.add(new T.Vector3(0,1.1,0))).normalize()
        assert.ok(eyes.angleTo(want)<.25,'looks at the teacher: '+eyes.angleTo(want))
        kids.push(i)
      }
      assert.equal(jackets.size,3,'three jackets')
    }
    view.dispose()
  }
  assert.equal(kids.length,3)
})

test('a class on the move stays on its feet: the hips are as high at riding speed as at a crawl, give or take a knee bend',()=>{
  const scene=new T.Scene(),view=new Children(scene),hips=speed=>{
    view.begin();view.add(0,0,0,0,Math.PI,.15,0,1.5,20,1,speed);view.end()
    return view.mesh.userData.crowd.bones.image.data[8*bone(PELVIS)+5]
  }
  assert.ok(hips(1)-hips(12)<.12,'at 12 m/s '+hips(12))
  view.mesh.dispose()
})
