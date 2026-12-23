import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,budget} from '../src/rider.js'
import {faceParts} from '../src/cabin-clothing.js'
import {faceTags} from '../src/story-acting.js'
import {wardrobe} from '../src/scenes.js'
import {hairShape} from '../src/looks.js'

const drawn=g=>Math.min(g.index.count,g.drawRange.count)/3
test('a whole story person, with face, hair, goggles and skis, stays inside the triangle budget indoors and out',()=>{
  const cast={...wardrobe};for(const cut of [0,1,2,3])cast['you'+cut]={hair:'#c79a55',cut,you:true}
  for(const id in cast)for(const inside of [true,false]){
    const w=cast[id],look=w.you?{...defaultSkier,hair:w.cut}:w.look,bare=!!(inside||w.hat),style=[...w.you?'you':id].reduce((n,c)=>n+c.charCodeAt(0),0)%6
    const r=new Rider(new T.Group(),false,inside?{...look,pack:5,indoor:w.skin||true}:{...look,fingers:true},null);r.tailor(true);r.use(true)
    // As cutscene.js bareFace and hat() dress them.
    const skin=w.skin||r.colors.skin,h=faceParts(['#111','#111',w.hat||'#222',skin,'#fff','#111'],style,0,{...w,...(inside?{bare,indoor:true,hat:null}:w.hat?{bare}:{})});faceTags(h,skin);r.showFace(h,bare,skin,h.hair)
    let n=0;r.root.traverse(o=>{if(o.isMesh&&!(bare&&o===r.lens)&&!(inside&&![r.figure,r.face,r.hair].includes(o)))n+=drawn(o.geometry)})
    if(!w.you&&w.tail&&!(w.tail===2&&bare))n+=hairShape({hair:w.tail===true?1:w.tail,strands:w.hair}).index.count/3
    assert.ok(n>15000&&n<=budget.triangles,`${id} ${inside?'indoors':'outdoors'}: ${n}`);r.dispose()
  }
})
