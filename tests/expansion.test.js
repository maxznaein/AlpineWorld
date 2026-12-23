import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {expansion} from '../src/expansion.js'
import {expansion2} from '../src/expansion-2.js'
import {mountains,makeCourse,runCount,soloRun} from '../src/trails.js'
import {modes,peakCount,validCourse} from '../src/config.js'
import {from,levelFor,levelOf,runOf,steepness,zoneEnd} from '../src/identity.js'
import {liftPlan,spanLength} from '../src/lift-plan.js'
import {recordKey,loadPlayer} from '../src/save.js'
import {keptKnown,keptMedal} from '../src/boards.js'
import {Session,roomForm} from '../src/network.js'

const names=['vambril','thimbrake','purliven']
const course=(n,r,mode='free')=>makeCourse(peakCount+n,r,{},mode)

test('the local atlas appends three distinct peaks without changing the shared catalogue',()=>{
  assert.equal(peakCount,9)
  assert.deepEqual(mountains.slice(0,peakCount).map(m=>m.id),['vento','arolla','kestrel','asahi','lumiere','boreal','tasman','cairn','condor'])
  assert.deepEqual(mountains.slice(peakCount,peakCount+names.length).map(m=>m.id),names)
  assert.deepEqual(mountains.slice(peakCount+names.length).map(m=>m.id),expansion2.map(({mountain})=>mountain.id))
  assert.equal(mountains.slice(0,12).reduce((a,m)=>a+m.all.length,0),144)
  assert.equal(mountains.reduce((a,m)=>a+m.all.length,0),12*mountains.length)
  for(const [i,{mountain:m}] of expansion.entries()){
    const n=peakCount+i
    assert.equal(runCount(n),12)
    assert.equal(new Set(m.all.map(([name])=>name)).size,12)
    assert.equal(m.light.length,13)
    assert.equal(new Set(expansion.map(e=>e.mountain.light[0])).size,3)
    for(let r=0;r<12;r++){
      assert.ok(soloRun(r,n))
      assert.ok(!validCourse(n+'-'+r))
    }
  }
  assert.ok(validCourse('8-4'))
})

test('all 21 runs have unique signatures, measured colours, and their own workable chairlift',()=>{
  const signatures=new Set(),sections=new Set()
  for(let n=0;n<3;n++)for(let r=0;r<7;r++){
    const c=course(n,r),spec=runOf(c.mountain,r),s=steepness(c)
    assert.equal(c.name,c.m.all[r][0])
    assert.equal(c.identity.shape,spec.shape)
    assert.ok(!signatures.has(spec.shape),c.name)
    signatures.add(spec.shape)
    assert.equal(c.level,levelOf(c.mountain,r).level,c.name)
    if(r===3){
      assert.ok(c.itinerary&&c.wild&&s.steep>.4&&s.narrow<=7,c.name)
    }else assert.equal(c.level,levelFor(s.steep),c.name)
    for(let d=from;d<zoneEnd(r,c.length);d+=2){
      const bend=Math.abs(c.center(d-6)-2*c.center(d)+c.center(d+6))/36
      const slope=(c.center(d+1)-c.center(d-1))/2
      assert.ok(bend<1e-9||(1+slope*slope)**1.5/bend>=30,c.name+' turn at '+d+' m')
    }
    assert.equal(c.sections.length,3)
    let last=from
    for(const section of c.sections){
      assert.ok(section.d>last&&section.d<zoneEnd(r,c.length)+1)
      assert.ok(!sections.has(section.name),section.name)
      sections.add(section.name)
      last=section.d
    }
    for(const mode of Object.keys(modes)){
      const selected=mode==='free'?c:course(n,r,mode),p=liftPlan(selected)
      assert.ok(!p.why.includes("nothing else fits"),selected.name+' '+mode+' needs a fitted lift')
      assert.ok(Math.abs(p.side)===1&&p.from>=0&&p.to<c.length)
      assert.equal(p.to-p.from,p.spans*spanLength)
      assert.ok(selected.lift.M.d>selected.lift.T.d)
    }
  }
})

test('the terrain has three distinct ride profiles and the playful peak has working park jumps',()=>{
  const steep=course(0,2),wood=course(1,5,'glade'),wide=course(2,1),park=course(2,1,'park')
  assert.ok(steep.length>2750&&steep.drop>950)
  assert.ok(steepness(steep).steep>.5)
  assert.ok(wood.m.forest>1.3&&wood.trees.length>60)
  const switches=[]
  for(let d=200;d<1400;d+=5)if(Math.abs(wood.direction(d))>.22){
    const sign=Math.sign(wood.direction(d))
    if(sign!==switches.at(-1))switches.push(sign)
  }
  assert.ok(switches.length>=15,'the wooded line links frequent opposing turns')
  assert.ok(wide.half(wide.length*.50)>=29)
  assert.ok(runOf(wide.mountain,wide.route).f.some(([type, , , ,size])=>type==='roll'&&size>1))
  assert.ok(park.layout&&park.kicker&&park.kicker.on(0,park.half(park.kicker.d)))
  assert.ok(park.kicker.rise(0,0,park.half(park.kicker.d),park.kicker.d,park.middle(park.kicker.d))>0)
})

test('the three original panorama assets are distinct 2048 by 768 WebPs with alpha',()=>{
  const files=names.map(id=>readFileSync(new URL('../public/assets/'+id+'.webp',import.meta.url)))
  for(const file of files){
    assert.equal(file.toString('ascii',0,4),'RIFF')
    assert.equal(file.toString('ascii',8,16),'WEBPVP8X')
    assert.ok(file[20]&16,'sky pixels require an alpha channel')
    assert.equal(file.readUIntLE(24,3)+1,2048)
    assert.equal(file.readUIntLE(27,3)+1,768)
  }
  for(let i=0;i<files.length;i++)for(let j=0;j<i;j++)assert.ok(!files[i].equals(files[j]))
})

test('new saved selections restore while legacy record keys stay separate',()=>{
  const original=[globalThis.localStorage,globalThis.matchMedia]
  let data={n:11,r:6,mode:'free'}
  globalThis.localStorage={getItem:k=>k==='aw2.player'?JSON.stringify(data):null}
  globalThis.matchMedia=()=>({matches:false})
  try{
    assert.deepEqual([loadPlayer().n,loadPlayer().r],[11,6])
    data={n:4,r:5,mode:'race'}
    assert.deepEqual([loadPlayer().n,loadPlayer().r],[4,5])
    data={n:12,r:0,mode:'race'}
    assert.deepEqual([loadPlayer().n,loadPlayer().r],[12,0])
    data={n:mountains.length,r:0,mode:'race'}
    assert.equal(loadPlayer().n,0)
    const player={board:false,prefs:{assist:false}}
    assert.equal(recordKey(makeCourse(0,0),'race',player),'best.vento.0.race.0.0.19.100.100.100.100.100.100.l2')
    assert.match(recordKey(course(2,6),'free',player),/^best\.purliven\.6\.free\..*\.l2$/)
  }finally{[globalThis.localStorage,globalThis.matchMedia]=original}
})

test('local-only runs do not host network games, but players can still join a friend',async()=>{
  const c=course(1,2,'race'),player={board:false,looks:[{},{}]},session=new Session({})
  const html=roomForm(c)
  assert.ok(html.includes('Solo run')&&html.includes('data-do="join"')&&!html.includes('data-do="host"'))
  await assert.rejects(session.connect(null,'Skier',player,c),e=>e.tag==='solo')
  session.send=async(op,{course})=>{
    assert.equal(op,'join')
    assert.ok(validCourse(course.n+'-'+course.r))
  }
  await session.connect('ABC234','Skier',player,c)
})

// The new slopes never had a 2.9 line, even with a snow report or Studio tune.
test('new race and park medals do not consult absent historical tables',()=>{
  for(let n=0;n<3;n++)for(const mode of ['race','park']){
    const plain=course(n,0,mode),tuned=makeCourse(peakCount+n,0,{pitch:110},mode,{hour:1,sky:1})
    for(const c of [plain,tuned]){
      assert.ok(keptKnown(c,false))
      assert.equal(keptMedal(c,false,90,-1),-1)
      assert.equal(keptMedal(c,false,90,1),1)
    }
  }
})
