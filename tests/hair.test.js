import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {faceParts} from '../src/cabin-clothing.js'

const palette=['#209cde','#243040','#1c2634','#d39b78','#c3d7ef','#243040'],triangles=g=>(g.index?.count??g.attributes.position.count)/3
test('every hair says which hair it is, and nothing else does',()=>{
  for(const tail of [undefined,1,2,3])for(const look of [{bare:true},{bare:true,moustache:true},{hat:'#ffffff'}]){
    const parts=faceParts(palette,1,0,{hair:'#c8a878',tail,indoor:true,...look}).parts
    const marked=parts.filter(g=>g.attributes.color.getX(0)>1.5)
    assert.ok(marked.length,'there is hair')
    for(const g of parts){
      const c=g.attributes.color,on=c.getX(0)>1.5
      for(let i=0;i<c.count;i++){
        assert.equal(c.getX(i)>1.5,on);if(!on)continue
        // Across 0 to 1, along 0 to 1, whole hairs, and a seed that stays clear of the next whole number.
        assert.ok(c.getX(i)>=2&&c.getX(i)<=3&&c.getY(i)>=0&&c.getY(i)<=1.0001&&c.getZ(i)>=1&&c.getZ(i)%1>.03&&c.getZ(i)%1<.95)
      }
    }
  }
})
test('single hairs are for High and Ultra: the plain figure keeps its plain hair',()=>{
  const r=new Rider(new T.Group(),false,{...defaultSkier,hair:1},null),read=()=>({n:triangles(r.hair.geometry),soft:r.hair.material.alphaToCoverage})
  r.tailor(true);const fine=read();r.tailor(false);const plain=read()
  assert.ok(fine.soft&&!plain.soft);assert.ok(plain.n<1000&&fine.n<1100)
  r.dispose()
})
