import test from 'node:test'
import assert from 'node:assert/strict'
import {FriendMusic,loud,reach} from '../src/friend-music.js'
import {tracks} from '../src/phone-music.js'
import {songs,validSong,protocol,encodeState,poseFields} from '../src/race-protocol.js'
import {database} from '../workspace/local.js'
import {manageRoom} from '../workspace/rooms.js'
import {manageResort} from '../workspace/resorts.js'

const gear={board:false,look:{jacket:0,pants:1,helmet:1,goggles:1,deck:0,pack:0}}
// Two riders on duty in either kind of room, the clock past the start.
async function pair(t,manage){
  const db=database(),seats=[]
  let now=Date.UTC(2026,0,8,10)
  t.after(()=>db.close())
  const op=async(i,name,more={})=>{
    const old=seats[i]??seats[0]
    return seats[i]=await manage(db,{id:'song-'+i,label:'Rider',member:true},{op:name,protocol,alias:'Rider '+i,gear,code:old?.code,ticket:old?.ticket,round:old?.round,seq:(old?.seq??0)+1,...more},now)
  }
  await op(0,'create',{course:{n:0,r:0,mode:'free',tuning:{powder:24}}})
  await op(1,'join')
  await op(0,'ready',{ready:true});await op(1,'ready',{ready:true})
  await op(0,'start')
  now=seats[0].starts+2000
  await op(1,'pulse')
  const pose=encodeState({time:1,d:5,speed:4})
  return {db,seats,op,pose,later:ms=>now+=ms}
}
test('a song number is one of the game’s own songs and nothing else',()=>{
  assert.equal(songs,tracks.length)
  for(const ok of [undefined,null,0,songs-1])assert.ok(validSong(ok))
  for(const bad of [-1,songs,1.5,NaN,'1','https://x.test/a.mp3',true,[1],{song:1}])assert.ok(!validSong(bad),String(bad))
})
test('a race room passes the number on, refuses anything else, and the pose keeps its shape',async t=>{
  const {db,op,pose,later}=await pair(t,manageRoom)
  await op(0,'move',{pose,song:3})
  const seen=async()=>{const r=await op(1,'pulse');return r.players.find(p=>p.slot!==r.self)}
  let friend=await seen()
  assert.equal(friend.song,3)
  assert.equal(friend.pose.length,poseFields.length)
  for(const song of [songs,-1,'0','https://x.test/a.mp3',{},1.5])await assert.rejects(op(0,'move',{pose,song}),/Unknown song/)
  assert.equal((await seen()).song,3,'a refused message changes nothing')
  later(300)
  // Off, and an older page that never heard of songs.
  await op(0,'move',{pose,song:null});assert.equal((await seen()).song,null)
  await op(0,'move',{pose});assert.equal((await seen()).song,null)
  // A row written before this version has no song behind its pose.
  await db.prepare('UPDATE racers SET pose=?').bind(JSON.stringify(pose)).execute()
  friend=await seen()
  assert.deepEqual([friend.pose,friend.song],[pose,null])
})
test('a co-op resort does the same',async t=>{
  const {seats,op,pose}=await pair(t,manageResort)
  const me=seats[0].players.find(p=>p.slot===seats[0].self)
  const {startWork,workFor}=await import('../src/work.js'),{checkpoint}=await import('../src/resort.js')
  const {shiftScene}=await import('../src/resort-ui.js')
  const c=shiftScene(seats[0].course),work=checkpoint(startWork(workFor(me.role),c,{x:0,d:5,time:1,speed:4},false,seats[0].resort.seed))
  const seen=async()=>{const r=await op(1,'pulse');return r.players.find(p=>p.slot!==r.self).song}
  await op(0,'move',{pose,work,song:2});assert.equal(await seen(),2)
  for(const song of [songs,'2','https://x.test/a.mp3'])await assert.rejects(op(0,'move',{pose,work,song}),/Unknown song/)
  await op(0,'move',{pose,work,song:null});assert.equal(await seen(),null)
})
test('a friend is heard by distance and side, never above the listener’s own level, and one at a time',()=>{
  let last=1
  for(let d=0;d<=60;d+=.5){assert.ok(loud(d)<=last&&loud(d)>=0);last=loud(d)}
  assert.equal(loud(0),1);assert.equal(loud(reach),0);assert.equal(loud(90),0)
  const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(v){this.value=v}})
  const node=()=>({gain:param(),pan:param(),frequency:param(),detune:param(),Q:param(),connect(){},disconnect(){},start(){},stop(){}})
  const ctx={currentTime:1,createGain:node,createStereoPanner:node,createOscillator:node,createBiquadFilter:node,createBufferSource:node}
  const own=()=>{},sound={ctx,fx:node(),enabled:true,white:{},heard:own,aim:(k,p,v)=>{p.value=v}},timers=new Set()
  const f=new FriendMusic(sound,{setInterval:()=>{const i={};timers.add(i);return i},clearInterval:i=>timers.delete(i),setTimeout:fn=>fn()})
  assert.equal(sound.heard,own,'the rider’s own phone keeps its place with the game’s sounds')
  const me={x:0,d:100,y:0},eye={matrixWorld:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,2,-94,1]}}
  const friend=(slot,x,d,song)=>({p:{slot,song,active:true},at:{x,d,y:0}})
  const hear=(list,volume=.5,on)=>f.update({room:{self:'me',players:[{slot:'me',song:1,active:true},...list.map(q=>q.p)]},samples:new Map(list.map(q=>[q.p.slot,[q.at]]))},me,eye,volume,on)
  hear([friend('a',10,100,2)])
  assert.deepEqual([f.player.playing,f.player.track],[true,2])
  assert.ok(f.out.gain.value>0&&f.out.gain.value<=.5)
  assert.ok(f.side.pan.value>.3,'right of the picture')
  hear([friend('a',-10,100,2)]);assert.ok(f.side.pan.value<-.3,'left of the picture')
  hear([friend('a',0,100,2)],.2);assert.equal(f.out.gain.value,.2,'beside you it is as loud as your own music, no louder')
  // The nearer of two plays, and a near tie does not swap to and fro.
  hear([friend('a',12,100,2),friend('b',10,100,4)]);assert.equal(f.player.track,2)
  hear([friend('a',30,100,2),friend('b',10,100,4)]);assert.equal(f.player.track,4)
  assert.equal(timers.size,1)
  // Out of reach, off, muted, own volume at nothing, or no room at all: silent, and no work left running.
  const near=[friend('a',5,100,2)]
  for(const stop of [()=>hear([friend('a',0,150,2)]),()=>hear([friend('a',5,100,null)]),()=>hear(near,.5,false),()=>hear(near,0),()=>f.update(null,null)]){
    hear(near);assert.equal(f.player.playing,true)
    stop();assert.deepEqual([f.player.playing,f.out.gain.value,timers.size],[false,0,0])
  }
})
