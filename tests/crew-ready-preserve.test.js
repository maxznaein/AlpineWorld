import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import {manageResort} from '../workspace/resorts.js'
import {protocol} from '../src/race-protocol.js'
import {duties} from '../src/resort.js'

function crew(t){
  const db=database(),now=Date.UTC(2026,0,8,10)
  t.after(()=>db.close())
  const state=[]
  const gear={board:false,look:{jacket:0,pants:1,helmet:1,goggles:1,deck:0,pack:0}}
  const me=room=>room.players.find(member=>member.slot===room.self)
  async function teamOp(i,op,data={}){
    const current=state[i]??state[0]
    const room=await manageResort(db,{id:'ready-playtest-'+i,label:'Skier '+i,member:true},{
      op,protocol,alias:'Skier '+i,gear,code:current?.code,ticket:current?.ticket,
      round:current?.round,seq:(current?.seq??0)+1,...data
    },now)
    if(room.ticket)state[i]=room
    return room
  }
  return {teamOp,me}
}
async function lodge(teamOp){
  await teamOp(0,'create',{course:{n:0,r:0,mode:'free',tuning:{powder:24}}})
  const guest=await teamOp(1,'join')
  return guest
}
test('selecting your existing duty after ready is a no-op and the crew can still start',async t=>{
  const {teamOp,me}=crew(t)
  const original=me(await lodge(teamOp))
  assert.equal(original.ready,false)
  const before=me(await teamOp(1,'ready',{ready:true}))
  assert.equal(before.ready,true)
  const chosen=me(await teamOp(1,'role',{role:before.role}))
  assert.equal(chosen.role,before.role)
  assert.equal(chosen.ready,true)
  assert.equal(chosen.slot,before.slot)
  const started=await teamOp(0,'start')
  assert.ok(started.starts>0)
  const guest=await teamOp(1,'pulse')
  assert.equal(me(guest).playing,true)
  assert.equal(guest.starts,started.starts)
})

test('choosing a different free duty still clears guest readiness, and explicit undo still works',async t=>{
  const {teamOp,me}=crew(t)
  const guest=await lodge(teamOp),member=me(guest)
  const newRole=duties.find(role=>!guest.players.some(p=>p.role===role))
  const untouched=me(await teamOp(1,'role',{role:member.role}))
  assert.equal(untouched.ready,false)
  assert.equal(me(await teamOp(1,'ready',{ready:true})).ready,true)
  const changed=me(await teamOp(1,'role',{role:newRole}))
  assert.equal(changed.role,newRole)
  assert.equal(changed.ready,false)
  assert.equal(me(await teamOp(1,'ready',{ready:true})).ready,true)
  assert.equal(me(await teamOp(1,'ready',{ready:false})).ready,false)
})
