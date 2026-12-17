// Two (then three) real browser seats on the real room service. Run after
// `node tools/build.mjs --test --workspace`. Needs Playwright with Chromium;
// AW_CHROMIUM overrides the binary. `--shots <dir>` keeps screenshots.
// The service runs in this process so its clock can be moved forward past
// a descent that the scripted riders ski faster than real time.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright')
const shots=process.argv.includes('--shots')?process.argv[process.argv.indexOf('--shots')+1]:null
const real=Date.now.bind(Date),jump=900000;let offset=0
Date.now=()=>real()+offset
const {database,seat}=await import('../workspace/local.js')
const db=database(),servers=[4311,4312,4313].map(p=>seat(db,p,'test-build'))
const browser=await chromium.launch({executablePath:process.env.AW_CHROMIUM||undefined,
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist']})
const errors=[]
async function open(port,size={width:1280,height:800}){
  const page=await (await browser.newContext({viewport:size})).newPage()
  page.on('pageerror',e=>errors.push(port+' '+String(e).slice(0,300)))
  await page.goto('http://127.0.0.1:'+port+'/')
  page.ready=()=>page.waitForFunction(()=>window.testGame?.ready,null,{timeout:180000,polling:100})
  page.act=async a=>{await page.evaluate(a=>testGame.action(a),a);await page.ready()}
  page.room=()=>page.evaluate(()=>testGame.session?.room||null)
  page.until=f=>page.waitForFunction(f,null,{timeout:120000,polling:200})
  page.shot=name=>shots?page.screenshot({path:shots+'/'+name+'.jpg',quality:82}):null
  await page.ready()
  return page
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let failed=null
try{
  const A=await open(4311),B=await open(4312)
  await B.evaluate(()=>testGame.action('sport:1'))
  await A.act('rooms');await A.fill('#alias','Anna');await A.shot('online-form')
  await A.act('host-resort');await A.until(()=>testGame.session?.room?.resort)
  const code=(await A.room()).code
  await wait(500);await A.shot('lodge-new')
  await B.act('rooms');await B.fill('#alias','Ben');await B.fill('#code',code);await B.act('join')
  await B.until(()=>testGame.session?.room?.resort)
  assert.equal((await B.room()).players.length,2)
  // The clock jump can hand the lead to whichever seat pings first.
  const lead=async()=>(await A.room()).host?A:B
  const idle=()=>Promise.all([A,B].map(p=>p.until(()=>!testGame.session.room.starts)))
  const next=async()=>{await wait(1200);await (await lead()).act('rematch');await idle()}
  // A story card with choices is the lead's to answer, once.
  async function answer(){
    const p=await lead(),card=(await p.room()).resort.brief
    if(!card?.choices.length)return
    await p.shot('story-'+card.revision)
    await p.act('story-choice:'+card.choices[0].id+':'+card.revision)
    await p.until(()=>testGame.session.room.resort.recent.some(e=>e.type==='story_choice'))
    assert.notEqual((await p.room()).resort.brief?.revision,card.revision)
  }
  async function shift(ra,rb,tag){
    await answer()
    await A.act('role:'+ra);await wait(400);await B.act('role:'+rb);await wait(1200)
    for(const p of [A,B])if(!(await p.room()).host)await p.act('ready')
    await A.until(()=>testGame.session.room.players.every(p=>p.ready))
    await A.shot(tag+'-lodge')
    await (await lead()).act('launch')
    for(const p of [A,B])await p.until(()=>testGame.screen==='ride'&&testGame.r)
    await wait(6500)
    // Real time for a few seconds so each seat sees the other at work.
    await B.evaluate(()=>{for(let i=0;i<120*14;i++)testGame.stepJob()})
    await A.evaluate(()=>{for(let i=0;i<120*9;i++)testGame.stepJob()})
    await wait(2500)
    await A.shot(tag+'-'+ra);await B.shot(tag+'-'+rb)
    // Each seat draws the other rider.
    for(const p of [A,B])await p.until(()=>testGame.world.others.size===1)
    // Move the service clock on, and each seat's estimate of it, which otherwise only catches up slowly.
    offset+=jump
    for(const p of [A,B])await p.evaluate(ms=>{testGame.session.clock+=ms},jump)
    await wait(1500)
    for(const p of [A,B])assert.ok((await p.evaluate(()=>testGame.simulateJob())).ended)
    for(const p of [A,B])await p.until(()=>testGame.session.room.players.find(m=>m.slot===testGame.session.room.self).result)
    await wait(1200);await A.shot(tag+'-result')
    const room=await A.room()
    assert.ok(room.players.every(m=>m.result.success),JSON.stringify(room.players.map(m=>m.result)))
    return room.resort
  }
  let v=await shift('scout','school','1')
  // Roles are listed in the order the two reports reach the service.
  assert.deepEqual([...v.today].sort(),['school','scout'])
  assert.equal(v.opened,0)
  await next()
  v=await shift('rescue','crew','2')
  assert.equal(v.opened,1)
  assert.ok(v.recent.some(e=>e.type==='piste_opened'))
  const credits=v.credits
  await next()
  v=(await B.room()).resort
  assert.equal(v.day,2)
  assert.equal((await B.room()).course.r,1)
  for(const p of [A,B]){await p.act('lodge:works');await p.act('build:workshop');await wait(800)}
  await B.shot('projects')
  v=(await A.room()).resort
  assert.deepEqual(v.built,['workshop'])
  assert.equal(v.credits,credits-80)
  for(const p of [A,B])await p.act('lodge:shift')
  v=await shift('supplies','survey','3')
  assert.deepEqual(Object.values(v.counts),[1,1,1,1,1,1])
  // A third rider on a phone joins late and is offered a free job.
  const C=await open(4313,{width:390,height:844})
  await C.act('rooms');await C.fill('#alias','Cleo');await C.fill('#code',code);await C.act('join')
  await C.until(()=>testGame.session?.room?.resort)
  await wait(600);await C.shot('phone-lodge')
  const late=await C.room()
  assert.ok(late.waiting&&late.players.length===3)
  assert.ok(late.players.find(p=>p.slot===late.self).role)
  await C.act('lodge:mates');await wait(300);await C.shot('phone-crew')
  assert.deepEqual(errors,[])
  console.log('Co-op resort passed: three shifts, six jobs, one piste, one project, a late third rider.')
}catch(e){failed=e}
await browser.close();for(const s of servers)s.close();db.close()
if(failed){console.error(failed);process.exit(1)}
