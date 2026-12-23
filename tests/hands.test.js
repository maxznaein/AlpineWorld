import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {handShape,grips,SIZE} from '../src/hands.js'
const {hypot,min,max}=Math

test('the fingers and the thumb close round a pole: on its handle, not in it, and on both sides of it',()=>{
  for(const s of [-1,1]){
    const p=handShape('#000',s,true,grips.pole,true).attributes.position,palm=8*14+1
    // The handle runs through the origin, up along z and a little back toward the elbow (rider.js), 14.5 to 17 mm thick.
    const off=i=>hypot(p.getX(i),p.getY(i)+.2*p.getZ(i))
    for(let finger=0;finger<5;finger++){
      let near=9,far=-9;for(let i=palm+finger*104+24;i<palm+min(finger*104+104,p.count);i++)if(i<p.count){near=min(near,off(i));far=max(far,s*p.getX(i))}
      assert.ok(near>.0125&&near<.0215,`finger ${finger}: ${(near*1000).toFixed(1)} mm from the middle of the pole`);assert.ok(far>.008,'round the far side of it')
    }
  }
})
test('every grip is whole, a hand is written again only when its grip changes, and it goes back to the pole',()=>{
  for(const k in grips)assert.ok(grips[k].length===SIZE&&grips[k].every(Number.isFinite),k)
  const r=new Rider(new T.Group(),false,defaultSkier,null),p=r.full.attributes.position,was=p.array.slice(),v=p.version
  r.grip(1);r.grip(0);assert.equal(p.version,v,'on the pole from the start')
  r.grip(1,grips.open);assert.equal(p.version,v+1);r.grip(1,grips.open);assert.equal(p.version,v+1)
  for(let i=0;i<p.count;i++)if(r.full.attributes.skinIndex.getX(i)!==r.ids.hand[1])assert.ok(p.getX(i)===was[3*i]&&p.getY(i)===was[3*i+1],'only that hand moves')
  r.showFace(null);assert.deepEqual(p.array,was)
  // Medium keeps the hands it had.
  r.tailor(false);const plain=r.full.attributes.position.version;r.grip(1,grips.open);assert.equal(r.full.attributes.position.version,plain);r.dispose()
})
