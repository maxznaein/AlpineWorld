import {readdir,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import worker from '../dist/server/index.js'
import {protocol} from '../src/race-protocol.js'
const origin='https://alpine.test',env={DB:database()}
const headers={'oai-authenticated-user-id':'test-seat',origin,'content-type':'application/json'}
const fetch=(path,init={})=>worker.fetch(new Request(origin+path,{headers,...init}),env)
const page=await fetch('/?room=ABC234')
assert.equal(page.status,200)
const html=await page.text()
assert.ok(html.includes('window.ALPINE_WORKSPACE=true'))
assert.equal(html,await readFile('build/index.html','utf8'))
let count=0
for(const folder of ['assets','fonts']){
  for(const name of await readdir('public/'+folder)){
    if(!/\.(webp|woff2|bin)$/.test(name))continue
    const path='/'+folder+'/'+name
    const asset=await fetch(path)
    assert.equal(asset.status,200)
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),await readFile('public'+path))
    assert.equal((await fetch(path,{headers:{...headers,'if-none-match':asset.headers.get('etag')}})).status,304)
    count++
  }
}
assert.equal((await fetch('/assets/missing.webp')).status,404)
const rpc=async(name,args)=>await (await fetch('/mcp',{method:'POST',
  body:JSON.stringify({jsonrpc:'2.0',id:4,method:'tools/call',params:{name,arguments:args}})})).json()
const runs=(await rpc('list_runs',{})).result.structuredContent.runs
assert.equal(runs.length,45)
assert.ok((await rpc('tune_course',{course:'0-2',field:'powder',value:72,revision:0})).result.structuredContent)
const app=await (await fetch('/api/studio',{method:'POST',body:JSON.stringify({course:'0-2',op:'read'})})).json()
assert.ok(app.fields.find(f=>f.field==='powder'&&f.value===72))
const join=async(seat,path,op,s={},fields={})=>{
  const gear={board:seat===1,look:{jacket:0,pants:0,helmet:0,goggles:1,deck:0,pack:0}}
  const req={op,protocol,gear,code:s.code,ticket:s.ticket,seq:(s.seq||0)+1,round:s.round,...fields}
  const resp=await fetch('/api/'+path,{method:'POST',headers:{...headers,'oai-authenticated-user-id':'local-'+seat},body:JSON.stringify(req)})
  const value=await resp.json()
  assert.equal(resp.status,200,value.error)
  return value
}
let first=await join(0,'resort','create',{}, {course:{n:8,r:4,mode:'free',tuning:{powder:42}}})
let second=await join(1,'room','join',{code:first.code})
assert.ok(second.resort&&second.players.length===2)
assert.equal(second.course.tuning.powder,42)
assert.ok(!JSON.stringify(second).includes(first.ticket))
second=await join(1,'resort','ready',second,{ready:true})
first=await join(0,'resort','start',first)
second=await join(1,'resort','pulse',second)
assert.ok(first.starts&&first.starts===second.starts)
const story=await join(1,'resort','history',second,{after:0})
assert.deepEqual(story.events.map(e=>e.type),['resort_created','member_joined','shift_started'])
await join(1,'resort','leave',second)
await join(0,'resort','leave',first)
const returning=await join(0,'room','join',{code:first.code})
assert.ok(returning.host&&returning.resort&&returning.round===2)
console.log('Two members shared a co-op code, shift clock, persisted lodge and ordered story events.')
env.DB.close()
console.log('Verified the compiled game, '+count+' embedded files, 45 courses and Studio sync with agent tools.')
