import test from 'node:test'
import assert from 'node:assert/strict'
import {createMeeting,validFriendCode,cleanFriendAlias,friendIce,validSignal,allowAttempt,randomId,hostFingerprint} from '../src/friend-code.js'
import {friendMeetingAddress} from '../src/config.js'
const address='ws://127.0.0.1/peerjs'
const wait=()=>new Promise(r=>setTimeout(r,0))
class Socket{
 static all=[]
 constructor(url){this.url=new URL(url);this.readyState=1;this.sent=[];Socket.all.push(this)}
 send(s){this.sent.push(JSON.parse(s))}
 close(){this.readyState=3}
 recv(o){this.onmessage?.({data:JSON.stringify(o)})}
}
const desc=type=>({type,sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n',toJSON(){return {type:this.type,sdp:this.sdp}}})
class PC extends EventTarget{
 constructor(c){super();this.config=c;this.iceGatheringState='complete';this.signalingState='stable'}
 async createOffer(){return desc('offer')} async createAnswer(){return desc('answer')}
 async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable'}
 async setRemoteDescription(d){this.remoteDescription=d;this.signalingState=d.type==='offer'?'have-remote-offer':'stable'}
 createDataChannel(label){const c=new Channel(label);c.readyState='connecting';this.channel=c;return c}
 close(){this.signalingState='closed'}
}
class Channel extends EventTarget{
 constructor(label='alpine-friend'){super();this.label=label;this.readyState='open';this.sent=[]}
 send(s){this.sent.push(JSON.parse(s))}
 close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'))}
 recv(x){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(x)}))}
}
const setup=extra=>{Socket.all=[];const pcs=[];const m=createMeeting({address,makeSocket:u=>new Socket(u),makePC:c=>{const pc=new PC(c);pcs.push(pc);return pc},...extra});return {m,pcs}}
const hostOpen=async m=>{const res=m.host('Cedar');const sock=Socket.all.at(-1);sock.recv({type:'OPEN'});await res;return sock}
const offer=(k='aw-AAAAAAAAAAAAAAAA')=>({type:'OFFER',src:'alpineworld-f4-g-AAAAAAAAAAAAAAAAAA',payload:{type:'data',connectionId:k,sdp:desc('offer').toJSON()}})
const supplyChannel=(pc)=>{const ch=new Channel();pc.dispatchEvent(Object.assign(new Event('datachannel'),{channel:ch}));return ch}
test('short codes: native secure randomness and separate PeerServer namespace',()=>{
 assert.equal(friendMeetingAddress,'wss://0.peerjs.com:443/peerjs')
 assert.deepEqual(friendIce,[{urls:'stun:stun.l.google.com:19302'}])
 for(let i=0;i<100;i++)assert.ok(validFriendCode(randomId(6)))
 for(const s of ['I12345','O33333','L33333','123456','6','45@ABC',null])assert.equal(validFriendCode(s),false)
})
test('no sockets or ICE before the actual request; empty address creates nothing',async()=>{
 let calls=0;const m=createMeeting({address:'',makeSocket(){calls++},makePC(){calls++}});assert.equal(calls,0)
 await assert.rejects(m.host('Cedar'),{reason:'service'});assert.equal(calls,0);m.close()
})
test('host collision retries a fresh ID, with no rider or room payload',async()=>{
 const {m}=setup();let r=m.host('Cedar');const a=Socket.all[0];a.recv({type:'ID-TAKEN'});await wait()
 const b=Socket.all[1];assert.notEqual(a.url.searchParams.get('id'),b.url.searchParams.get('id'));assert.equal(a.readyState,3)
 assert.equal(b.url.searchParams.get('key'),'peerjs');assert.equal(b.url.searchParams.get('version'),'1.5.5')
 assert.ok(!b.url.href.includes('Cedar'));b.recv({type:'OPEN'});assert.ok(validFriendCode(await r));m.close();assert.equal(b.readyState,3)
})
test('advance access: no host room channel until named knock, Let in, and ready',async()=>{
 let accepted=[];const {m,pcs}=setup({onHostChannel:(ch,name)=>accepted.push(name),capacity:1})
 const s=await hostOpen(m);s.recv(offer());await wait()
 assert.equal(s.sent[0].type,'ANSWER');assert.equal(pcs.length,1)
 const ch=supplyChannel(pcs[0]);ch.recv({type:'knock',name:'Maple'});const p=m.snapshot().pending
 assert.deepEqual(p,[{key:'aw-AAAAAAAAAAAAAAAA',name:'Maple'}]);assert.deepEqual(accepted,[]);assert.deepEqual(ch.sent,[])
 assert.ok(m.decide(p[0].key,true));assert.deepEqual(ch.sent,[{type:'allow'}]);assert.deepEqual(accepted,[])
 ch.recv({type:'ready'});assert.deepEqual(accepted,['Maple']);assert.equal(s.readyState,3);assert.equal(m.snapshot().phase,'full');m.close()
})
test('decline and out-of-order hands never reach room handling',async()=>{
 let admitted=0;const {m,pcs}=setup({onHostChannel:()=>admitted++});const s=await hostOpen(m)
 s.recv(offer());await wait();const ch=supplyChannel(pcs[0]);ch.recv({type:'knock',name:'Birch'});m.decide(offer().payload.connectionId,false)
 assert.deepEqual(ch.sent,[{type:'deny'}]);s.recv(offer('aw-BBBBBBBBBBBBBBBB'));await wait()
 const other=supplyChannel(pcs[1]);other.recv({type:'ready'});assert.equal(other.readyState,'closed');assert.equal(admitted,0);m.close()
})
test('bounded signal, plain nickname and minute windows',()=>{
 assert.equal(cleanFriendAlias(' Pine '),'Pine');for(const v of ['@','<b>','\0','A'.repeat(22),null])assert.equal(cleanFriendAlias(v),'')
 assert.equal(validSignal('x'.repeat(22001)),null);assert.equal(validSignal('{}'),null);assert.equal(validSignal('null'),null);assert.equal(validSignal('{"type":"OPEN"}').type,'OPEN')
 const a=[];for(let i=0;i<6;i++)assert.equal(allowAttempt(a,6,0),true);assert.equal(allowAttempt(a,6,59999),false);assert.equal(allowAttempt(a,6,60000),true)
})
test('refuses unrelated offers, bounds outstanding handshakes and duplicate IDs',async()=>{
 const {m,pcs}=setup({capacity:1});const s=await hostOpen(m)
 s.recv({...offer(),src:'other'});s.recv({...offer(),payload:{...offer().payload,sdp:desc('answer')}})
 s.recv({...offer(),payload:{...offer().payload,sdp:{type:'offer',sdp:'m=video 0 RTP/AVP 0\r\n'}}});assert.equal(pcs.length,0)
 for(const x of 'ABCDE')s.recv(offer('aw-'+x.repeat(16)));await wait()
 assert.equal(pcs.length,3);s.recv(offer());await wait();assert.equal(pcs.length,3);m.close()
})
test('wrong code, signaling service failure, direct-link failure have distinct reasons',async()=>{
 let {m}=setup();let r=m.host('Cedar');Socket.all[0].onerror();await assert.rejects(r,{reason:'service'});assert.equal(m.snapshot().reason,'service');m.close()
 ;({m}=setup());await assert.rejects(m.join('1?','Cedar'),{reason:'missing'});assert.equal(Socket.all.length,0)
 let setup2=setup();m=setup2.m;r=m.join('ABC234','Maple');let s=Socket.all[0];s.recv({type:'OPEN'});await r
 assert.equal(s.sent[0].type,'OFFER');s.recv({type:'EXPIRE',src:'alpineworld-f4-h-ABC234'});assert.equal(m.snapshot().reason,'missing');m.close()
 ;({m}=setup());r=m.join('ABC234','Maple');s=Socket.all[0];s.recv({type:'OPEN'});await r;s.recv({type:'LEAVE',src:'alpineworld-f4-h-ABC234'});assert.equal(m.snapshot().reason,'blocked');m.close()
})
test('mixed manual/code capacity stops advertising and keeps admitted link to drain final goodbye',async()=>{
 let accepted=0;const {m,pcs}=setup({onHostChannel:()=>accepted++}),s=await hostOpen(m);s.recv(offer());await wait()
 const a=supplyChannel(pcs[0]);a.recv({type:'knock',name:'Rowan'});m.decide(offer().payload.connectionId,true);a.recv({type:'ready'});assert.equal(accepted,1)
 s.recv(offer('aw-BBBBBBBBBBBBBBBB'));await wait();const b=supplyChannel(pcs[1]);b.recv({type:'knock',name:'Spruce'})
 m.full();assert.equal(s.readyState,3);assert.equal(m.snapshot().phase,'full');assert.equal(m.snapshot().active,1);assert.equal(b.readyState,'closed');assert.equal(a.readyState,'open')
 m.close(true);assert.equal(a.readyState,'open');await new Promise(r=>setTimeout(r,175));assert.equal(a.readyState,'closed')
})
test('private resume knock stays on the data channel and skips a second approval only after proof verification',async()=>{
 const proof='a'.repeat(32),calls=[]
 const {m,pcs}=setup({canResume:(token,name)=>token===proof&&name==='Rowan',onHostChannel:(ch,name)=>calls.push(name)})
 const s=await hostOpen(m);s.recv(offer());await wait()
 const a=supplyChannel(pcs[0]);a.recv({type:'knock',name:'Rowan',reclaim:'b'.repeat(32)})
 assert.deepEqual(a.sent,[{type:'retry'}]);assert.equal(m.snapshot().pending.length,0);assert.deepEqual(calls,[])
 s.recv(offer('aw-BBBBBBBBBBBBBBBB'));await wait()
 const b=supplyChannel(pcs[1]);b.recv({type:'knock',name:'Rowan',reclaim:proof})
 assert.deepEqual(b.sent,[{type:'allow'}]);assert.deepEqual(calls,[]);b.recv({type:'ready'})
 assert.deepEqual(calls,['Rowan']);assert.ok(!JSON.stringify(s.sent).includes(proof))
 m.close()
})
test('a full X1 room reserves its original six-character meeting code for returning friends',async()=>{
 const {m,pcs}=setup({keepCode:true,capacity:1}),s=await hostOpen(m),code=m.snapshot().code
 s.recv(offer());await wait();const a=supplyChannel(pcs[0])
 a.recv({type:'knock',name:'Rowan'});m.decide(offer().payload.connectionId,true);a.recv({type:'ready'})
 assert.equal(s.readyState,1);assert.equal(m.snapshot().phase,'full')
 a.close();m.vacancy();assert.equal(m.snapshot().phase,'hosting');assert.equal(m.snapshot().code,code)
 assert.equal(Socket.all.length,1);m.close()
})
test('returning client pins the original DTLS peer before sending a private knock',async()=>{
 const print='AB:'.repeat(31)+'AB',other='CD:'.repeat(31)+'CD',proof='a'.repeat(32)
 const line='a=fingerprint:sha-256 '+print+'\r\n'
 assert.equal(hostFingerprint(line),print);assert.equal(hostFingerprint(line+'a=fingerprint:sha-256 '+other+'\r\n'),'')
 for(const actual of [print,other]){
  const {m,pcs}=setup(),r=m.join('ABC234','Rowan',proof,print),s=Socket.all.at(-1);s.recv({type:'OPEN'});await r
  const offer=s.sent.find(x=>x.type==='OFFER')
  s.recv({type:'ANSWER',src:'alpineworld-f4-h-ABC234',payload:{type:'data',connectionId:offer.payload.connectionId,sdp:{type:'answer',sdp:desc('answer').sdp+'a=fingerprint:sha-256 '+actual+'\r\n'}}})
  await wait();const ch=pcs[0].channel;ch.readyState='open';ch.dispatchEvent(new Event('open'))
  assert.ok(!JSON.stringify(s.sent).includes(proof))
  if(actual===print)assert.deepEqual(ch.sent,[{type:'knock',name:'Rowan',reclaim:proof}])
  else{assert.equal(m.snapshot().reason,'hostChanged');assert.deepEqual(ch.sent,[])}
  m.close()
 }
})
test('host socket recovery after a short outage uses the exact original meeting ID and cancels on manual mode',async()=>{
 const {m}=setup({keepCode:true,hostRetryMs:10}),first=await hostOpen(m),code=m.snapshot().code
 first.onclose();assert.equal(m.snapshot().reason,'service')
 await new Promise(r=>setTimeout(r,20))
 const next=Socket.all.at(-1);assert.notEqual(next,first);assert.equal(next.url.searchParams.get('id'),first.url.searchParams.get('id'))
 next.recv({type:'OPEN'});await wait();assert.equal(m.snapshot().phase,'hosting');assert.equal(m.snapshot().code,code)
 next.onclose();m.manual();await new Promise(r=>setTimeout(r,20));assert.equal(Socket.all.length,2);m.close()
})
