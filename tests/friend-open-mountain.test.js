import test from 'node:test'
import assert from 'node:assert/strict'
import {createPeerRoom} from '../src/peer-room.js'
import {friendPiste,privateCourse,catchups,catchupPoint,friendPose,openLanding} from '../src/friend-round.js'
import {checkedRoom,friendVersion,hostTransport,guestTransport} from '../src/friend-wire.js'
import {encodeState,protocol,validPose} from '../src/race-protocol.js'
import {openCourse,tarnholt} from '../src/open-mountain.js'
import {roomTransition} from '../src/room-rules.js'
import {challengeSites} from '../src/tarnholt-challenges.js'
import {onFriendMap} from '../src/friend-navigation.js'
import {contact} from '../src/solids.js'
const gear={board:false,look:{jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0}}
const open={open:'tarnholt',n:0,r:0,mode:'free',day:''}
function arrange(t){
 let at=100000;const host=createPeerRoom({now:()=>at}),states={};t.after(()=>host.close())
 const post=async(id,op,x={})=>{
 const old=states[id];const r=await host.request(id,'room',{protocol,op,code:(old||states.host)?.code,ticket:old?.ticket,round:old?.round,seq:(old?.seq||0)+1,alias:id,gear,...x})
 states[id]=r;return r
 };const advance=v=>at+=v
 return {post,advance,states,start:async()=>{await post('host','create',{course:open});await post('guest','join');await post('guest','ready',{ready:true});await post('host','start');advance(6000);await post('guest','pulse')}}
}
test('Tarnholt has a distinct descriptor: no alternate Vento terrain or false race mode',()=>{
 const c=privateCourse(open,true)
 assert.equal(c.open,'tarnholt');assert.equal(c.length,3800);assert.equal(c.gates,0)
 for(const invalid of [{n:1},{mode:'race'},{open:true},{day:'bad'},{r:1}])assert.throws(()=>privateCourse({...open,...invalid},true))
 assert.throws(()=>privateCourse(open))
})
test('the now-matched private atlas admits all twenty later pistes, the old catalogue and workspace stay closed',()=>{
 for(let n=12;n<16;n++)for(let r=7;r<=11;r++){
 const raw={n,r,mode:'free'}
 assert.equal(friendPiste(n,r),false);assert.ok(friendPiste(n,r,true));assert.equal(privateCourse(raw,true).r,r)
 assert.throws(()=>roomTransition(null,{id:'h',label:'Host'},{protocol,op:'create',gear,course:raw},1))
 }
})
test('private mountain width, village runout and longer unscored clock are explicitly bounded',()=>{
 const c=privateCourse(open,true),p=encodeState({time:3601,x:-428,d:3810})
 assert.equal(validPose(p,c.length),false);assert.ok(friendPose(p,c))
 for(const [i,v] of [[0,-1],[1,900],[2,4020],[1,NaN],[5,99]]){const a=[...p];a[i]=v;assert.equal(friendPose(a,c),false)}
})
test('two skiers choose separate branches, both see the other on their map; uphill and across-hill one-tap regroup work',async t=>{
 const {post,start}=arrange(t);await start()
 const h=await post('host','move',{pose:encodeState({time:6,x:-400,d:412})})
 const g=await post('guest','move',{pose:encodeState({time:7,x:300,d:655})})
 assert.deepEqual(onFriendMap({room:checkedRoom(g,g.code),transport:true}),[{name:'host',x:-400,d:412}])
 const t1=await post('guest','regroup',{slot:h.self});assert.equal(t1.regroup,h.self);assert.ok(catchups(g,655).some(p=>p.slot===h.self))
 const c=openCourse(),land=catchupPoint(c,h.players.find(p=>p.host).pose)
 assert.ok(Math.abs(land.x+400)<3&&Math.abs(land.d-412)<2);assert.equal(land.y,c.heightAt(land.x,land.d))
 assert.ok(Object.values(land).every(Number.isFinite))
 const after=await post('host','pulse');assert.deepEqual(onFriendMap({room:after,transport:true}),[{name:'guest',x:300,d:655}])
})
test('joint challenge starts on one host clock only after a friend explicitly joins; snapshot and pole remain locally checked',async t=>{
 const {post,start,advance}=arrange(t);await start()
 const site=challengeSites()[0],move=(x,d)=>({pose:encodeState({time:6,x,d})})
 await post('host','move',move(-412,444))
 await assert.rejects(post('host','poleOffer',{id:site.id}),{tag:'wait'})
 await post('host','move',move(site.start.x,site.start.d))
 await assert.rejects(post('host','poleOffer',{id:'invented'}),{tag:'wait'})
 let h=await post('host','poleOffer',{id:site.id});assert.equal(h.pole.go,0)
 let g=await post('guest','pulse');assert.deepEqual(checkedRoom(g,g.code).pole,h.pole)
 await assert.rejects(post('guest','poleCancel',{key:h.pole.key}),{tag:'wait'})
 g=await post('guest','poleAccept',{key:h.pole.key});h=await post('host','pulse')
 assert.ok(g.pole.go>g.clock);assert.equal(g.pole.go,h.pole.go);assert.equal(new Set(h.pole.joined).size,2);assert.equal(checkedRoom(h,h.code).pole.id,site.id)
 assert.throws(()=>checkedRoom({...h,pole:{...h.pole,id:'bogus'}},h.code))
 advance(15000);assert.equal((await post('guest','pulse')).pole,undefined)
})
test('host can exit endless Tarnholt as a group, with seats unchanged, guests must ready up again',async t=>{
 const {post,start,states}=arrange(t);await start();const before=states.guest
 await assert.rejects(post('guest','nextCourse',{course:{n:12,r:11,mode:'free'}}),{tag:'wait'})
 const h=await post('host','nextCourse',{course:{n:12,r:11,mode:'free'}})
 assert.equal(h.starts,0);assert.equal(h.course.n,12);assert.equal(h.course.r,11);assert.equal(h.course.open,undefined)
 const g=await post('guest','pulse');assert.equal(g.self,before.self);assert.ok(!g.players.find(p=>p.slot===g.self).ready)
})
test('old build hears a plain version mismatch before seats, ready or ride',async t=>{
 class Ch extends EventTarget{readyState='open';bufferedAmount=0;send(x){queueMicrotask(()=>this.other.dispatchEvent(new MessageEvent('message',{data:x})))}close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));this.other?.close()}}
 const a=new Ch,b=new Ch;a.other=b;b.other=a;let text='';const h=hostTransport({onVersionMismatch:m=>text=m});t.after(()=>h.close())
 const r=await h.post('room',{protocol,op:'create',alias:'Host',gear,course:open});h.acceptChannel(a,'Guest')
 const recv=()=>new Promise(ok=>b.addEventListener('message',e=>ok(JSON.parse(e.data)),{once:true}))
 let m=recv();b.send(JSON.stringify({v:1,hello:true,friendVersion:4}));assert.equal((await m).friendVersion,friendVersion)
 m=recv();b.send(JSON.stringify({v:1,id:1,p:{op:'join',protocol,code:r.code,alias:'Guest',gear}}));assert.equal((await m).tag,'upgrade')
 assert.match(text,/Both friends need the same AlpineWorld version/)
 b.close()
})


test('regroup chooses clear local terrain even beside a hut; a completely blocked landing is declined',()=>{
 const hut={x:20,d:22,a:0,ex:2,ez:1.5,rr:.4,R:3.1}
 const c={open:true,map:tarnholt,length:3800,solids:[hut],heightAt:(x,d)=>-d/4,follow(){this.followed=true}}
 const p=openLanding(c,20,22);assert.ok(p&&c.followed);assert.equal(contact(hut,p.x,p.d,.7),null);assert.equal(p.y,c.heightAt(p.x,p.d))
 c.solids=[{...hut,ex:30,ez:30,R:50}];assert.equal(openLanding(c,20,22),null)
})
test('different game code with the current friend protocol is also rejected before room admission',async t=>{
 class Ch extends EventTarget{readyState='open';bufferedAmount=0;send(x){this.last=JSON.parse(x)}close(){this.readyState='closed';this.dispatchEvent(new Event('close'))}}
 const c=new Ch,h=hostTransport();t.after(()=>{c.close();h.close()})
 const r=await h.post('room',{op:'create',protocol,course:open,alias:'Host',gear});h.acceptChannel(c)
 const incoming=x=>c.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({v:1,...x})}))
 incoming({hello:true,friendVersion,build:'v61-some-other-source'});assert.equal(c.last.hello,r.code)
 incoming({id:1,p:{op:'join',protocol,code:r.code,gear,alias:'Guest'}})
 assert.equal(c.last.tag,'upgrade');assert.match(c.last.error,/same AlpineWorld version/)
})
