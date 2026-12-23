import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {script} from '../src/saga.js'
import {MountainSound,voiceId} from '../src/audio.js'

test('every spoken line of the story has its recording, and no recording is left over',()=>{
  const said=script.flatMap(i=>[i.brief,...Object.values(i.after||{}),...(i.options||[]).map(o=>o.reply)]).flatMap(l=>l||[])
  const want=new Set(said.filter(([who])=>who!=='note'&&who!=='text').map(([who,text])=>voiceId(who,text)+'.mp3'))
  assert.ok(want.size>400)
  assert.deepEqual(readdirSync(new URL('../public/assets/voices/',import.meta.url)).sort(),[...want].sort())
})
test('a new line cuts off the last one, and a muted game says nothing',async()=>{
  const log=[],node=()=>({connect(){},gain:{},frequency:{},Q:{},start(){log.push('start')},stop(){log.push('stop')}})
  const s=new MountainSound(true,{ALPINE_ASSETS:new Proxy({},{get:()=>'data:audio/mpeg;base64,AAAA'})})
  s.master={};s.fx={gain:{setTargetAtTime(){}}}
  s.ctx={currentTime:0,createBufferSource:node,createGain:node,createBiquadFilter:node,decodeAudioData:async()=>({duration:2,sampleRate:100,getChannelData:()=>new Float32Array(200).fill(.2)})}
  const cut=s.say('dad','One');await s.say('dad','Two','radio');await cut
  assert.deepEqual(log,['start'],'a line that was passed before it loaded never starts')
  assert.ok(s.speech.length===2&&s.mouth()>.5)
  s.speech.over=true
  assert.equal(s.mouth(),0)
  s.say()
  assert.deepEqual([log.at(-1),s.speech],['stop',null])
  s.enabled=false
  await s.say('dad','One')
  assert.deepEqual([log.length,s.speech.length],[2,undefined])
})
