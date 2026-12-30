import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// The placing code itself, run on boxes that stand where the page puts them.
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').match(/function placeNotify\(\)\{[\s\S]*?\n\}/)[0]
function place({label,corner,message}){
  const el={style:{top:''},getBoundingClientRect(){const top=this.style.top?parseFloat(this.style.top):label[1];return {left:label[0],right:label[0]+label[2],top,bottom:top+30}}}
  const box=b=>b&&{getBoundingClientRect:()=>({left:b[0],top:b[1],right:b[2],bottom:b[3]}),classList:{contains:()=>true}}
  const notice=box(message)||{classList:{contains:()=>false}}
  new Function('$','notice',source+';placeNotify()')(q=>q==='#notify'?el:box(corner),notice)
  return parseFloat(el.style.top)||label[1]
}
test('the short label of a ride stands clear of the corner box and of a message',()=>{
  const label=[350,53,90]
  assert.equal(place({label,corner:[20,14,185,85]}),53,'nothing in the way: it stays')
  assert.ok(place({label,corner:[20,14,185,85],message:[218,4,582,66]})>=78+8,'under a message that is still sliding down 12 px')
  assert.ok(place({label,corner:[20,14,360,85]})>=85+8,'under a wide corner box')
  assert.ok(place({label,corner:[20,14,360,85],message:[218,90,582,150]})>=162+8,'and under a message that lies below the corner box')
  assert.equal(place({label,message:[460,4,582,66]}),53,'a message beside it is not in the way')
})
