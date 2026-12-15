import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import {manageRoom} from '../workspace/rooms.js'
import {api} from '../workspace/api.js'
import {collaborate} from '../workspace/studio.js'
import {spawn,step,tick,still} from '../src/physics.js'
import {encodeState,protocol} from '../src/race-protocol.js'
import {makeCourse} from '../src/trails.js'
const alice={id:'a',label:'Alice'},bob={id:'b',label:'Bob'}
test('membership required even with browser-supplied identity headers',async()=>{
  const request=new Request('https://example.org/api/room',{method:'POST',headers:{origin:'https://example.org','content-type':'application/json','oai-authenticated-user-id':'a'},body:'{}'})
  assert.equal((await api(request,null,()=>null)).status,403)
})
test('simultaneous fields merge, same-field stale write conflicts, shared task persists',async()=>{
  const db=database()
  const patch={course:'0-1',op:'field',revision:0,value:100,field:'pitch'}
  await Promise.all([collaborate(db,alice,patch),collaborate(db,bob,{...patch,field:'trees'})])
  await assert.rejects(collaborate(db,bob,patch),{tag:'conflict'})
  const s=await collaborate(db,alice,{...patch,op:'add',label:'Check new slopes'})
  assert.equal(s.fields.length,2)
  const done=await collaborate(db,bob,{...patch,op:'check',...s.tasks[0],done:true})
  assert.equal(done.tasks[0].done,1)
  db.close()
})
for(const mode of ['bumps','race','park','free'])test(mode+' · two riders, reconnect, shared start, results, rematch',async()=>{
  const db=database()
  let now=1000000
  const gear={board:false,look:{jacket:0,pants:0,deck:0,goggles:0,pack:0,helmet:0}}
  const call=(user,op,state={},data={})=>manageRoom(db,user,{op,protocol,gear,code:state.code,ticket:state.ticket,round:state.round,seq:(state.seq||0)+1,...data},now)
  let a=await call(alice,'create',{},{course:{n:0,r:0,mode,tuning:{powder:40}}})
  let b=await call(bob,'join',a,{gear:{...gear,board:true}})
  assert.deepEqual(a.course,b.course)
  await assert.rejects(call(alice,'start',a),{tag:'wait'})
  b=await call(bob,'ready',b,{ready:true})
  a=await call(alice,'start',a)
  const old=b
  b=await call(bob,'join',a)
  assert.equal(b.starts,a.starts)
  await assert.rejects(call(bob,'pulse',old),{tag:'lost'})
  const c=makeCourse(0,0,a.course.tuning,mode)
  const racers=[spawn(c),spawn(c,true)]
  for(let n=1;n<1200;n++){
    now=a.starts+n*250
    for(const r of racers)for(let i=0;i<30;i++)tick(r,c,still(),step)
    const move=(u,s,r)=>call(u,'move',s,{pose:encodeState(r),finish:r.ended?{top:r.top,air:r.maxAir}:null})
    a=await move(alice,a,racers[0]);b=await move(bob,b,racers[1])
    if(racers.every(r=>r.ended))break
  }
  assert.equal(b.players.filter(p=>p.result).length,2)
  a=await call(alice,'rematch',a)
  assert.equal(a.round,2)
  assert.ok(a.players.every(p=>!p.pose&&!p.result))
  db.close()
})
