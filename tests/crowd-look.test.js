import test from 'node:test'
import assert from 'node:assert/strict'
import {figure} from '../src/crowd-rig.js'

// Triangles of the figures before the look pass (ski, board, walk, seat): the far ones are what a phone draws.
const was={lite:[308,264,236,276],fine:[3308,3144,3156,2740]}
test('the dressed figures cost about what the plain ones did: far within 10%, near within 20% (at most 12 are near)',()=>{
  for(const fine of [false,true])for(let kind=0;kind<4;kind++){
    const g=figure(kind,fine),tris=g.index.count/3,old=was[fine?'fine':'lite'][kind]
    assert.ok(tris<=old*(fine?1.2:1.1),`${fine?'near':'far'} figure ${kind}: ${tris} triangles, was ${old}`)
    // Every vertex says where it sits on its garment, and which part of the body it moves with.
    const n=g.attributes.position.count
    assert.equal(g.attributes.cut.count,n)
    assert.equal(g.attributes.joint.count,n)
    assert.ok(Array.from(g.attributes.cut.array).every(Number.isFinite))
  }
})
test('skiers, boarders and walkers can carry a pack; chair passengers have none on their backs',()=>{
  const packs=g=>{let k=0;const j=g.attributes.joint,c=g.attributes.cut;for(let i=0;i<j.count;i++)if(j.getX(i)===7&&j.getZ(i)===8&&c.getZ(i)>-.5)k++;return k}
  for(const fine of [false,true]){
    for(const kind of [0,1,2])assert.ok(packs(figure(kind,fine))>0)
    assert.equal(packs(figure(3,fine)),0)
  }
})
test('skis and boards turn up at the tip',()=>{
  for(const fine of [false,true])for(const kind of [0,1]){
    const g=figure(kind,fine),j=g.attributes.joint,p=g.attributes.position,c=g.attributes.cut
    let tip=-1,flat=1
    for(let i=0;i<j.count;i++)if(j.getZ(i)===4&&c.getY(i)===0){if(c.getZ(i)===1)tip=Math.max(tip,p.getY(i));if(Math.abs(c.getZ(i)-.5)<.4)flat=Math.min(flat,p.getY(i))}
    assert.ok(tip>flat+.04,`${kind} ${fine}`)
  }
})
