import test from 'node:test'
import assert from 'node:assert/strict'
import {layers,ride,needles,rollers,surface,noise,shots,clips,hum,towers,span,asleep} from '../src/audio-mix.js'
import {MountainSound,voiceId} from '../src/audio.js'

const rider=(o={})=>({speed:15,contact:true,edge:.5,load:1.4,slip:.1,skid:0,brake:0,carve:.4,tuck:0,down:0,rough:.2,press:.3,ice:0,soft:0,sink:0,wet:0,pile:0,grab:0,land:0,...o})
const sum=m=>layers.reduce((a,k)=>a+m[k][0],0)
// Gain-weighted mean frequency of the snow layers: a measure of brightness.
const snow=['hiss','carve','scrape','ice','hush','slush']
const bright=m=>snow.reduce((a,k)=>a+m[k][0]*m[k][1],0)/snow.reduce((a,k)=>a+m[k][0],0)

test('snow layers rise with speed, every value finite and bounded',()=>{
  let last=-1
  for(let s=0;s<=40;s+=2){
    const m=ride(rider({speed:s}))
    for(const k of layers){assert.ok(Number.isFinite(m[k][0])&&Number.isFinite(m[k][1]),k);assert.ok(m[k][0]>=0&&m[k][0]<=.5,k+' '+m[k][0]);assert.ok(m[k][1]>20&&m[k][1]<8000,k)}
    const ground=m.hiss[0]+m.carve[0]+m.scrape[0]
    assert.ok(ground>=last-1e-9,'louder with speed at '+s)
    last=ground
    assert.ok(m.hiss[1]>=1300)
  }
  assert.ok(ride(rider({speed:25})).hiss[1]>ride(rider({speed:5})).hiss[1],'hiss climbs in pitch')
  assert.ok(ride(rider({speed:25})).wind[0]>ride(rider({speed:5})).wind[0])
  assert.ok(ride(rider({speed:25,tuck:1})).wind[0]>ride(rider({speed:25})).wind[0],'fuller in a tuck')
})
test('nonsense in, silence or finite numbers out',()=>{
  for(const r of [rider({speed:NaN,edge:undefined,load:Infinity,ice:-3,soft:9}),{},null]){
    const m=ride(r)
    for(const k of layers)assert.ok(Number.isFinite(m[k][0])&&Number.isFinite(m[k][1])&&m[k][0]>=0,k)
  }
})
test('ice is louder and brighter than powder; slush and powder differ',()=>{
  const ice=ride(rider({ice:1})),pow=ride(rider({soft:1,sink:.2})),wet=ride(rider({wet:1}))
  assert.ok(sum(ice)>sum(pow),sum(ice)+' > '+sum(pow))
  assert.ok(bright(ice)>2*bright(pow),bright(ice)+' > '+bright(pow))
  assert.ok(pow.hush[0]>0&&ice.hush[0]===0&&ice.ice[0]>.05)
  assert.ok(wet.slush[0]>0&&wet.ice[0]===0&&wet.hush[0]===0)
  assert.ok(ride(rider({soft:1,sink:.2})).deep>0&&ride(rider()).deep===0,'deep snow thumps, groomed does not')
})
test('a skid scrapes, a clean carve tears',()=>{
  const carve=ride(rider({edge:.8,load:2.2,slip:0,carve:.6})),skid=ride(rider({edge:.2,slip:.9,skid:1,brake:1}))
  assert.ok(carve.carve[0]>skid.carve[0]&&skid.scrape[0]>carve.scrape[0])
  assert.ok(ride(rider({edge:.8,load:2.4})).carve[0]>ride(rider({edge:.8,load:1})).carve[0],'more load, more tear')
})
test('the air is silent under the skis, the wind carries on',()=>{
  const m=ride(rider({contact:false,speed:20}))
  for(const k of snow)assert.equal(m[k][0],0,k)
  assert.ok(m.wind[0]>.05)
  const menu=ride(null,{action:false})
  for(const k of snow)assert.equal(menu[k][0],0)
  assert.ok(menu.wind[0]<=.01)
})
test('surface weights always add up to one',()=>{
  for(const o of [{},{ice:1},{wet:1},{soft:1},{ice:.5,wet:.5,soft:.5},{soft:.3,sink:.1},{wet:.4,pile:1}]){
    const s=surface(rider(o)),t=s.groomed+s.ice+s.slush+s.powder
    assert.ok(Math.abs(t-1)<1e-9&&Object.values(s).every(v=>v>=0),JSON.stringify(o))
  }
})
test('mountain wind follows the gust and steps aside for the rider\'s own',()=>{
  const calm=ride(rider({speed:0}),{wind:{speed:3,gust:0}}).gale[0],storm=ride(rider({speed:0}),{wind:{speed:14,gust:1}}).gale[0]
  assert.ok(storm>4*calm)
  assert.ok(ride(rider({speed:30}),{wind:{speed:14,gust:1}}).gale[0]<storm)
})
test('noise loops without a click and stays in range',()=>{
  for(const kind of ['white','pink']){
    const n=noise(kind,48000,3)
    let step=0,rms=0,peak=0
    for(let i=1;i<n.length;i++){step+=Math.abs(n[i]-n[i-1]);rms+=n[i]*n[i];peak=Math.max(peak,Math.abs(n[i]))}
    step/=n.length;rms=Math.sqrt(rms/n.length)
    assert.ok(Math.abs(n[0]-n.at(-1))<4*step,kind+' seam '+Math.abs(n[0]-n.at(-1))+' vs '+step)
    assert.ok(rms>.4&&rms<.75&&peak<3,kind+' rms '+rms)
  }
  assert.deepEqual(noise('white',100,5),noise('white',100,5),'seeded')
})
test('landings scale with impact; clean and sketchy differ',()=>{
  const soft=shots('land',.3,rider({land:.1})),hard=shots('land',1.5,rider({land:.9}))
  assert.ok(hard[0][3]>soft[0][3]&&hard[1][4]>soft[1][4])
  assert.ok(shots('land',1,rider({soft:1,land:.5})).length>shots('land',1,rider({land:.5})).length,'powder adds a whoomp')
  const clean=shots('style',{clean:true}),sketchy=shots('style',{clean:false})
  assert.notDeepEqual(clean.map(s=>s[0]),sketchy.map(s=>s[0]))
  assert.ok(sketchy.some(s=>s[1]==='knock')&&!clean.some(s=>s[1]==='knock'))
  assert.equal(shots('cue','').length,0)
  assert.ok(shots('cue','GO')[0][1]>shots('cue','2')[0][1])
  for(const n of ['pass','miss','finish','cue','air','land','bank','fall','tree','style','grab','trap','work'])
    for(const s of shots(n,n==='cue'?'3':.5,rider()))for(const x of s.slice(1))if(typeof x==='number')assert.ok(Number.isFinite(x)&&x>=0,n)
})
test('lift towers, station hum and clips',()=>{
  assert.ok(hum(0)>hum(40)&&hum(40)>hum(100)-1e-12&&hum(100)===0)
  const list=towers('drag',{chairs:{drag:{line:{d0:100,d1:400}}}})
  assert.equal(list.length,11)
  assert.equal(span(list,50),0);assert.equal(span(list,205),4);assert.equal(span(list,999),11)
  assert.deepEqual(towers('chair',{chairs:{track:{nodes:[{z:-52},{z:-108}]}}}),[52,108])
  for(const [k,c] of Object.entries(clips(48000))){assert.ok(c.length>1000,k);assert.ok(c.every(Number.isFinite),k);assert.ok(Math.max(...c.map(Math.abs))<=.81,k)}
})

// A stand-in for the Web Audio API: records every parameter value it is
// given, and the state changes Safari puts a context through.
function fakeEnv({hidden=false,state='suspended',session=true}={}){
  const values=[],made=[]
  const param=v=>({value:v,setTargetAtTime(x){values.push(x);this.value=x},setValueAtTime(x){values.push(x)},linearRampToValueAtTime(x){values.push(x)},exponentialRampToValueAtTime(x){assert.ok(x>0);values.push(x)},cancelScheduledValues(){}})
  const node=extra=>({connections:0,connect(n){this.connections++;return undefined},disconnect(){this.connections--},...extra})
  class Ctx{
    constructor(){this.state=state;this.sampleRate=8000;this.currentTime=0;this.destination=node();this.resumes=0;this.suspends=0;made.push(this)}
    resume(){this.resumes++;this.state='running';return Promise.resolve()}
    suspend(){this.suspends++;this.state='suspended';return Promise.resolve()}
    createGain(){return node({gain:param(1)})}
    createBiquadFilter(){return node({frequency:param(350),Q:param(1),type:''})}
    createDynamicsCompressor(){return node({threshold:param(0),knee:param(0),ratio:param(1),attack:param(0),release:param(0)})}
    createOscillator(){return node({frequency:param(440),type:'',start(){},stop(){}})}
    createBufferSource(){return node({playbackRate:param(1),buffer:null,loop:false,start(){},stop(){}})}
    createBuffer(c,n,rate){const d=new Float32Array(n);return {length:n,sampleRate:rate,getChannelData:()=>d}}
  }
  const handlers={}
  const document={hidden,addEventListener:(k,f)=>(handlers[k]??=[]).push(f)}
  const env={webkitAudioContext:Ctx,document,navigator:session?{audioSession:{type:'auto'}}:{},addEventListener:(k,f)=>(handlers[k]??=[]).push(f)}
  const fire=(k,e)=>(handlers[k]||[]).forEach(f=>f(e))
  return {env,values,made,fire,document,handlers}
}
test('unlock on a finished touch, playback session, resume after an interruption',async()=>{
  const {env,made,fire,document}=fakeEnv()
  const s=new MountainSound(true,env)
  assert.equal(made.length,0,'nothing before a gesture')
  fire('touchend')
  assert.equal(made.length,1,'made inside the gesture, with the webkit fallback')
  const ctx=made[0]
  assert.equal(ctx.state,'running')
  assert.equal(env.navigator.audioSession.type,'playback','plays through the silent switch')
  fire('pointerup');fire('click')
  assert.equal(made.length,1,'one context only')
  // A phone call: iOS marks the context interrupted; the next touch resumes it.
  ctx.state='interrupted'
  fire('touchend')
  assert.equal(ctx.state,'running')
  // Hidden tab: suspended and silent; back: running again.
  document.hidden=true;fire('visibilitychange')
  assert.equal(ctx.state,'suspended')
  fire('touchend')
  assert.equal(ctx.state,'suspended','never resumed while hidden')
  document.hidden=false;fire('visibilitychange')
  assert.equal(ctx.state,'running')
  ctx.state='suspended';fire('pageshow',{persisted:true})
  assert.equal(ctx.state,'running','back from the page cache')
  assert.ok(asleep({state:'interrupted'})&&asleep({state:'suspended'})&&!asleep({state:'running'})&&!asleep({state:'closed'})&&!asleep(null))
})
test('sound off: no context, no resume; no audio API: nothing breaks',()=>{
  const {env,made,fire}=fakeEnv()
  const s=new MountainSound(false,env)
  fire('touchend');s.unlock();s.update(rider(),true);s.event('land',1);s.scene({},'ride')
  assert.equal(made.length,0)
  const bare=new MountainSound(true,{document:{addEventListener(){}}})
  bare.unlock();bare.update(rider(),true);bare.event('fall');bare.cue('GO');bare.tone(440)
  assert.equal(bare.ctx,undefined)
  const old=fakeEnv({session:false})
  new MountainSound(true,old.env).unlock()
  assert.equal(old.made.length,1,'works without audioSession')
})
test('driving the graph: every value finite, lite drops the extras',()=>{
  const {env,values,made}=fakeEnv({state:'running'})
  const s=new MountainSound(true,env)
  s.unlock()
  const ctx=made[0]
  const lift={chairs:{track:{nodes:[{x:30,z:-52},{x:40,z:-388}]},drag:null}}
  const world={rung:1,lift,mode:'lift',liftRide:'chair',boarding:null,camera:{position:{z:-100}},rider:{root:{position:{z:0}}},fx:{air:{gust:.5,speed:8}}}
  for(let i=0;i<300;i++){
    ctx.currentTime=i/60
    const r=rider({speed:i/10,ice:i>100?1:0,soft:i>200?1:0,contact:i%50>5,grab:i%50<5?1:0,down:i>280?1:0})
    s.wind={speed:6,gust:(i%30)/30};s.temp=-12
    s.update(r,true)
    s.scene({...world,camera:{position:{z:-60-i}}},i<150?'lift':'ride')
    if(i%40===0)for(const n of ['land','fall','style','bank','tree','pass','finish'])s.event(n,n==='style'?{clean:i%80===0}:1)
  }
  s.cue('3');s.cue('GO');s.scene({rung:1,cut:{}},'menu')
  assert.ok(values.length>200)
  assert.ok(values.every(Number.isFinite),'no NaN reaches the audio graph')
  s.update(null,false)
  assert.ok(s.layers.ice.mod.on&&s.layers.squeak.on)
  s.scene({rung:4},'menu')
  assert.equal(s.level,0,'lite follows the graphics rung')
  assert.ok(!s.layers.ice.mod.on&&!s.layers.slush.mod.on&&!s.layers.squeak.on)
  s.setDetail(2)
  assert.ok(s.layers.ice.mod.on&&s.layers.squeak.on)
  s.set(false)
  assert.equal(s.master.gain.value,0)
})
test('iOS 16 (no audioSession): a silent looping <audio> started in the gesture keeps sound past the silent switch',()=>{
  const {env,made,fire,document}=fakeEnv({session:false})
  env.GestureEvent=function(){}
  const els=[]
  document.createElement=tag=>{const a={tag,attrs:{},paused:true,plays:0,setAttribute(k,v){this.attrs[k]=v},play(){this.plays++;this.paused=false;return Promise.resolve()},pause(){this.paused=true}};els.push(a);return a}
  const s=new MountainSound(true,env)
  assert.equal(els.length,0,'nothing before a gesture')
  fire('touchend')
  assert.equal(made.length,1)
  assert.equal(els.length,1,'one element, made inside the gesture')
  const a=els[0]
  assert.equal(a.tag,'audio');assert.equal(a.loop,true);assert.ok('playsinline' in a.attrs)
  assert.match(a.src,/^data:audio\/wav;base64,UklGR/)
  const wav=Buffer.from(a.src.split(',')[1],'base64')
  assert.equal(wav.toString('latin1',8,12),'WAVE');assert.equal(wav.readUInt32LE(4),wav.length-8,'a well-formed RIFF')
  assert.ok(wav.subarray(44).every(b=>b===128),'silence')
  assert.equal(a.paused,false,'playing')
  fire('touchend');fire('click')
  assert.equal(els.length,1);assert.equal(a.plays,1,'not restarted on every tap')
  document.hidden=true;fire('visibilitychange')
  assert.equal(a.paused,true,'paused while hidden')
  fire('touchend');assert.equal(a.paused,true)
  document.hidden=false;fire('visibilitychange')
  assert.equal(a.paused,false,'back on return')
  s.set(false)
  assert.equal(a.paused,true,'sound off: paused at once')
  fire('touchend');assert.equal(a.paused,true)
  s.set(true)
  assert.equal(a.paused,false)
  // Safari 17 and later: the session does it, no element.
  const now=fakeEnv()
  now.document.createElement=()=>assert.fail('no element where audioSession exists')
  new MountainSound(true,now.env);now.fire('touchend')
  assert.equal(now.made.length,1)
})
test('the page load and a tab shown for the first time start nothing: only a gesture does',()=>{
  const {env,made,fire,document}=fakeEnv({session:false})
  env.GestureEvent=function(){}
  const els=[]
  document.createElement=()=>{const a={paused:true,setAttribute(){},play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true}};els.push(a);return a}
  const s=new MountainSound(true,env)
  // Every page load fires pageshow (not persisted); a tab opened behind and then shown fires visibilitychange.
  fire('pageshow',{persisted:false});fire('visibilitychange')
  document.hidden=true;fire('visibilitychange');document.hidden=false;fire('visibilitychange')
  assert.equal(made.length,0,'no context before a gesture')
  assert.equal(els.length,0,'no element before a gesture')
  assert.ok(!s.primed,'the one-time primer is kept for the gesture')
  fire('touchend')
  assert.equal(made.length,1);assert.equal(s.primed,true);assert.equal(els[0].paused,false)
})
test('the silent <audio> is only for WebKit without audioSession, not Chrome or Firefox',()=>{
  const {env,made,fire,document}=fakeEnv({session:false})
  let els=0
  document.createElement=()=>({setAttribute(){},play(){els++;return Promise.resolve()},pause(){}})
  new MountainSound(true,env);fire('touchend');fire('click')
  assert.equal(made.length,1,'Web Audio still starts')
  assert.equal(els,0,'no media element plays outside WebKit')
})
test('muted during a run, unmuted on the menu: the ride\'s snow and wind do not come back',()=>{
  const {env,made}=fakeEnv({state:'running'})
  const s=new MountainSound(true,env),L=()=>s.layers
  s.unlock()
  for(let i=0;i<30;i++){made[0].currentTime=i/60;s.update(rider({speed:28}),true)}
  assert.ok(L().hiss.g.gain.value>.05&&L().wind.g.gain.value>.01,'riding is heard')
  s.set(false)
  s.update(null,false)
  for(let i=0;i<5;i++)s.scene({rung:0},'menu')
  s.set(true)
  for(let i=0;i<5;i++)s.scene({rung:0},'menu')
  assert.equal(s.master.gain.value,.55)
  for(const k of ['hiss','carve','scrape','ice','slush'])assert.equal(L()[k].g.gain.value,0,k)
  assert.ok(L().wind.g.gain.value<=.01,'wind '+L().wind.g.gain.value)
  // Unmuted again mid-run: the next ride frame brings the snow straight back.
  s.set(false);s.update(rider({speed:28}),true);s.set(true);s.update(rider({speed:28}),true)
  assert.ok(L().hiss.g.gain.value>.05)
})

test('helmet wind follows relative motion through a turn without changing ski speed',()=>{
  const mix=(x,z,yaw=0)=>ride(rider({yaw}),{wind:{speed:10,x,z}})
  const tail=mix(0,-1),cross=mix(1,0),head=mix(0,1)
  assert.ok(tail.wind[0]<cross.wind[0]&&cross.wind[0]<head.wind[0])
  assert.ok(tail.wind[1]<cross.wind[1]&&cross.wind[1]<head.wind[1])
  assert.equal(mix(1,0,Math.PI/2).wind[0],tail.wind[0])
  assert.deepEqual(tail.hiss,head.hiss)
  assert.equal(ride(null,{action:false,wind:{x:0,z:1,speed:20}}).wind[0],.003)
})
test('crust crackles under pressure, quiets on a repeat line and stops in air',()=>{
  const mix=o=>ride(rider({crust:1,slip:0,press:1,load:2.4,...o}),{temp:-15})
  const dry=mix({})
  assert.ok(dry.scrape[0]>mix({load:1,press:0}).scrape[0])
  assert.ok(dry.scrape[0]>mix({packed:1}).scrape[0])
  assert.ok(dry.carve[1]>mix({crust:0}).carve[1])
  for(const o of [{wet:1},{speed:0},{contact:false}]){
    assert.equal(mix(o).scrape[0],0)
    assert.equal(mix(o).squeak[0],0)
  }
})
test('a board sounds lower than skis; wind gains 13 to 16 dB per doubling; hard snow rumbles, powder does not',()=>{
  const ski=ride(rider({slip:.8})),board={...ride(rider({slip:.8,board:true}))}
  assert.ok(board.scrape[1]<ski.scrape[1]&&board.scrape[0]>ski.scrape[0]&&board.body[1]<ski.body[1])
  const wind=v=>ride(rider({speed:v})).wind[0],db=20*Math.log10(wind(24)/wind(12))
  assert.ok(db>13&&db<16,'wind '+db)
  assert.ok(ski.body[0]>0&&ride(rider({soft:1,sink:.2})).body[0]===0)
  assert.equal(needles({speed:8,gust:1},0)[0],0,'no trees, no needles')
  assert.ok(needles({speed:4,gust:1},1)[1]>needles({speed:2,gust:1},1)[1])
  assert.deepEqual(needles(null,1),[0,450])
  assert.equal(rollers([10,50],50),1);assert.equal(rollers([10,50],30),0)
})
test('on foot each step is heard once, a tumble thumps, and the effects step back under a voice line',async()=>{
  const {env,made}=fakeEnv({state:'running'}),s=new MountainSound(true,env)
  s.unlock()
  const heard=[];s.fire=l=>heard.push(l[0][0])
  const crash={phase:'walk',stride:0,roll:0}
  for(let i=0;i<=40;i++){crash.stride=i*Math.PI/10;s.update(rider({speed:0,crash}),true)}
  assert.equal(heard.length,4)
  s.update(rider({speed:0}),true);s.update(rider({speed:0}),true,0);s.update(rider({speed:0}),true,0);s.update(rider({speed:0}),true,1)
  assert.equal(heard.length,5)
  s.update(rider(),true)
  crash.phase='roll';for(let i=0;i<=20;i++){crash.roll=i*Math.PI/10;s.update(rider({crash}),true)}
  assert.equal(heard.length,7)
  env.ALPINE_ASSETS={['voices/'+voiceId('a','b')+'.mp3']:'data:audio/mpeg;base64,AAAA'}
  made[0].decodeAudioData=async()=>({duration:1,sampleRate:8000,getChannelData:()=>new Float32Array(8000).fill(.2)})
  await s.say('a','b')
  assert.ok(s.fx.gain.value<=.15&&s.mouth()>.5)
  s.speech.src.onended()
  assert.equal(s.fx.gain.value,1);assert.equal(s.speech.over,true)
  await s.say('a','b');s.say()
  assert.equal(s.fx.gain.value,1,'skipped: back at once')
})
