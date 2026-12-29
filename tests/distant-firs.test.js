import test from 'node:test'
import assert from 'node:assert/strict'
import {cardArt} from '../src/tree-forms.js'

test('from far off a fir is still a cone with a tip, not a stick',()=>{
  const art=cardArt()
  for(const l of [5,6]){
    const m=art.mipmaps[l],w=m.width/3,h=m.height/2
    for(let k=0;k<6;k++){
      const row=f=>{let n=0;for(let x=0;x<w;x++)n+=m.data[4*(((k/3|0)*h+Math.floor(f*h))*m.width+(k%3)*w+x)+3]>79;return n}
      const wide=row(.3),high=row(.62)
      assert.ok(high>0,`size ${l}, tree ${k} is cut off`)
      assert.ok(wide>=high,`size ${l}, tree ${k} stands on its tip`)
      if(l===5)assert.ok(wide>high,`tree ${k} does not taper`)
    }
  }
})
