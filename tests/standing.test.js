import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Parts} from '../src/mesh.js'
import {Scenery} from '../src/scenery.js'
import {Chairlift} from '../src/chairlift.js'
import {makeCourse,mountains} from '../src/trails.js'
import {homesteads,drawnGround} from '../src/homestead.js'

const fauxCanvas=new Proxy({},{get:(_,name)=>name==='measureText'?()=>({width:50}):name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true})
// How far the lowest point of a form is over the snow as it is drawn.
const gap=(g,ground)=>{const p=g.attributes.position;let low=1e9;for(let i=0;i<p.count;i++)low=Math.min(low,p.getY(i)-ground(p.getX(i),p.getZ(i)));return low}

test('whatever is set down on the snow touches it: people, machines, huts, racks, tools, tower feet, on every mountain',()=>{
  const document=globalThis.document,add=Parts.prototype.add
  globalThis.document={createElement:()=>({getContext:()=>fauxCanvas})}
  let seen=null
  // A form with its own colours is set down whole: note each one as it lands.
  Parts.prototype.add=function(g,colour,...at){const out=add.call(this,g,colour,...at);if(seen&&colour===null&&Math.abs(at[2])>5)seen.push(this.parts.at(-1));return out}
  let counted=0
  try{
    for(let n=0;n<mountains.length;n++){
      const c=makeCourse(n,n%5,{},'free'),root=new T.Scene(),ground=drawnGround(c),texture=()=>{const t=new T.Texture();t.userData.shared=true;return t}
      const check=what=>{for(const g of seen){const e=gap(g,ground);assert.ok(e<.06,`${c.m.id} ${c.route} ${what} at ${-g.attributes.position.getZ(0).toFixed(0)} m: ${e.toFixed(2)} m over the snow`);counted++}seen=[]}
      seen=[]
      const s=new Scenery(root,c,{spruce:texture(),boughs:texture(),noise:texture()});check('scenery')
      for(const q of s.sections)if(q.homes.length)for(const step of homesteads(q.homes,c));check('homestead')
      seen=null
      const lift=new Chairlift(root,c),p=lift.steel.geometry.attributes.position
      for(const e of lift.track.nodes){
        let low=1e9
        for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i)-e.x)<.9&&Math.abs(p.getZ(i)-e.z)<.9)low=Math.min(low,p.getY(i))
        for(const u of [-.8,.8])for(const w of [-.8,.8])assert.ok(low<ground(e.x+u,e.z+w),`${c.m.id}: a tower foot in the air`)
      }
      lift.dispose();s.dispose()
    }
  }finally{Parts.prototype.add=add;globalThis.document=document}
  assert.ok(counted>400,String(counted))
})
