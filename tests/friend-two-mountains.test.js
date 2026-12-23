// No accounts, keys, meeting service or sockets. Exercise the same ordered
// transports a real connection uses; the host alone advances its room clock.
import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {friendVersion,checkedRoom,hostTransport,guestTransport} from '../src/friend-wire.js'
import {openMountains,openCourse as openFirn} from '../src/open-firnhallow.js'
import {openCourse as openMerrow} from '../src/open-merrowfell.js'
import {openCourse as openTarn} from '../src/open-mountain.js'
import {privateCourse,friendPose,openLanding,catchupPoint} from '../src/friend-round.js'
import {onFriendMap} from '../src/friend-navigation.js'
import {liftStops,summitSeat,nearFriendLift} from '../src/friend-lift.js'
import {protocol,encodeState} from '../src/race-protocol.js'
import {snapshot} from '../src/room-rules.js'
import {shape,contact} from '../src/solids.js'
import {dayKey} from '../src/day.js'

class Endpoint extends EventTarget{
  readyState='open';bufferedAmount=0
  send(data){queueMicrotask(()=>{if(this.peer.readyState==='open')this.peer.dispatchEvent(new MessageEvent('message',{data}))})}
  close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));this.peer.close()}
}
function pair(){const a=new Endpoint(),b=new Endpoint();a.peer=b;b.peer=a;return [a,b]}
const gear={board:false,look:{jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0}}
const descriptor=(id,day='')=>({open:id,n:0,r:0,mode:'free',day})
const forecast=dayKey({hour:1,sky:2})
function options(clock){return {now:()=>clock.ms}}
async function room(t,id){
  const clock={ms:1e6},host=hostTransport(options(clock)),views={}
  function attach(){const [a,b]=pair();assert.ok(host.acceptChannel(a,'guest'));return b}
  let guest,link
  async function post(who,op,x={}){
    clock.ms+=135
    const old=views[who],req={op,protocol,round:old?.round,seq:(old?.seq||0)+1,ticket:old?.ticket,code:(old||views.host)?.code,alias:who,gear,...x}
    const raw=await (who==='host'?host:guest).post('room',req)
    return views[who]=checkedRoom(raw,raw.code)
  }
  await post('host','create',{course:descriptor(id,forecast)})
  guest=guestTransport(link=attach(),options(clock));t.after(()=>{guest.close();host.close()})
  assert.equal(await guest.hello,views.host.code)
  await post('guest','join')
  async function start(){
    await post('guest','ready',{ready:true});clock.ms=(await post('host','start')).starts;await post('guest','pulse')
  }
  async function reconnect(){
    const before=views.guest;link.close();clock.ms+=2900
    assert.equal(await guest.resume(link=attach()),before.code)
    const after=await post('guest','pulse')
    assert.equal(after.self,before.self);assert.equal(after.ticket,before.ticket);assert.deepEqual(after.course,views.host.course)
    return after
  }
  return {post,start,reconnect,views,clock}
}
test('native ID decides geometry and station family; workspace and unknown map never turn into piste zero',()=>{
  for(const map of openMountains){
    const raw=descriptor(map.id),c=privateCourse(raw,true)
    assert.equal(c.open,map.id);assert.equal(c.length,map.length);assert.equal(c.tuning.powder,map.snow)
    assert.deepEqual(Object.keys(liftStops(c)),map.lifts.map(l=>l.id))
    for(const bad of [{n:1},{r:1},{mode:'race'},{open:'unknown'},{open:true},{open:null}])assert.throws(()=>privateCourse({...raw,...bad},true))
    assert.throws(()=>snapshot(raw));assert.throws(()=>privateCourse(raw,false))
    assert.ok(friendPose(encodeState({x:map.wide,d:map.length+19}),c))
    assert.equal(friendPose(encodeState({x:map.wide+3,d:map.length}),c),false)
  }
  assert.deepEqual(liftStops({open:'unknown'}),{})
})
for(const [i,map] of openMountains.entries())test(map.name+': two endpoints choose, start, use every native station and rejoin the same seat mid-lift',async t=>{
  const {post,start,reconnect,views,clock}=await room(t,map.id),c=[openTarn,openFirn,openMerrow][i](null,shape)
  const other=openMountains[(i+1)%openMountains.length],stops=liftStops(c)
  assert.deepEqual(views.guest.course,views.host.course);assert.equal(views.guest.course.open,map.id)
  const next=async id=>{await post('host','nextCourse',{course:descriptor(id,forecast)});await post('guest','pulse');assert.deepEqual(views.guest.course,views.host.course);assert.equal(views.guest.course.open,id)}
  await start()
  const move=(who,x,d)=>post(who,'move',{pose:encodeState({time:clock.ms/1000,x,d,speed:0,y:c.heightAt(x,d)})})
  for(const l of map.lifts){
    const [d,x]=l.board,s=stops[l.id]
    assert.equal(s.name,l.name);assert.equal(s.kind,l.kind);assert.deepEqual([s.at,s.x],l.board)
    for(const [who,dx] of [['host',0],['guest',.5]])await move(who,x+dx,d)
    assert.equal(nearFriendLift(views.guest.players.find(p=>p.host).pose,s),true)
    assert.deepEqual(onFriendMap({transport:true,room:views.guest}),[{name:'host',x,d}])
    const queue=(await post('host','liftBoard',{kind:l.id})).friendLift;assert.equal(queue.seats.length,1)
    const ride=(await post('guest','liftBoard',{kind:l.id})).friendLift
    assert.equal(ride.kind,l.id);assert.equal(ride.seats.length,2);assert.ok(ride.until>ride.started)
    assert.deepEqual((await post('host','pulse')).friendLift,ride)
    assert.deepEqual((await reconnect()).friendLift,ride)
    // Never simulate a disconnect with 45 s of missing heartbeat.
    while(clock.ms<ride.until){clock.ms=Math.min(clock.ms+9000,ride.until);await post('host','pulse');await post('guest','pulse')}
    for(const [seat,who] of ['host','guest'].entries()){
      const exit=(await post(who,'liftUnload',{rideId:ride.id})).liftExit
      assert.deepEqual(exit,{id:ride.id,kind:l.id,seat})
      const p=summitSeat(c,l.id,seat);assert.equal(p.d,l.leave[0]);assert.ok(Math.abs(p.x-l.leave[1])<.5);assert.equal(p.y,c.heightAt(p.x,p.d))
      c.follow({...p,time:1})
      assert.ok(c.solids.every(o=>Math.abs(p.x-o.x)>o.R+1||Math.abs(p.d-o.d)>o.R+1||!contact(o,p.x,p.d,.7)),l.name+' dismount is on unobstructed native terrain')
      await move(who,p.x,p.d)
    }
  }
  const self=views.guest.self
  await next(other.id);assert.equal(views.guest.self,self);assert.equal(views.guest.starts,0)
  assert.ok(views.guest.players.every(p=>p.pose===null));assert.equal(views.guest.friendLift,null)
  await start();await reconnect();await next(map.id)
})
test('west Firnhallow regroups on its own snow beyond the Tarnholt boundary; Tarnholt trial invites stay on Tarnholt',async t=>{
  const {post,start}=await room(t,'firnhallow');await start()
  const c=openFirn(),x=-621,d=1031
  const h=await post('host','move',{pose:encodeState({time:8,x,d})})
  await post('guest','move',{pose:encodeState({time:8,x:10,d:1200})})
  const reunion=await post('guest','regroup',{slot:h.self});assert.equal(reunion.regroup,h.self)
  const pose=reunion.players.find(p=>p.slot===h.self).pose
  const p=catchupPoint(c,pose),land=openLanding(c,p.x,p.d)
  assert.ok(Math.abs(land.x-x)<3);assert.equal(land.y,c.heightAt(land.x,land.d))
  await assert.rejects(post('host','poleOffer',{id:'village-slalom'}),/Tarnholt/)
  await assert.rejects(post('host','liftBoard',{kind:'crest'}),/Invalid shared lift/)
})
// Optional, independent old game, no copied legacy wire implementation in the patch.
// E1_V69_TREE=/path/to/unpatched-v69 node --test tests/friend-two-mountains.test.js
test('actual pre-E1 guest and host both receive version guidance before entering a room',{skip:!process.env.E1_V69_TREE},async t=>{
  const legacy=await import(pathToFileURL(resolve(process.env.E1_V69_TREE,'src/friend-wire.js')).href)
  assert.notEqual(legacy.friendVersion,friendVersion)
  for(const [oldHost,startHost,startGuest] of [[false,hostTransport,legacy.guestTransport],[true,legacy.hostTransport,guestTransport]]){
    let warning='';const host=startHost({onVersionMismatch:s=>warning=s}),[a,b]=pair()
    const r=await host.post('room',{op:'create',protocol,alias:'host',gear,course:descriptor(oldHost?'tarnholt':'firnhallow')})
    assert.ok(host.acceptChannel(a,'guest'));const guest=startGuest(b)
    t.after(()=>{guest.close();host.close()})
    await assert.rejects(guest.hello,e=>e.tag==='upgrade'&&/same AlpineWorld version/i.test(e.message))
    assert.match(warning,/same AlpineWorld version/i)
    const after=await host.post('room',{op:'pulse',protocol,code:r.code,ticket:r.ticket,round:r.round,seq:1})
    assert.equal(after.players.length,1);assert.equal(after.starts,0);assert.equal(after.course.open,r.course.open)
  }
})
