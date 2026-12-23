import test from 'node:test'
import assert from 'node:assert/strict'
import {boughArt,crownForm} from '../src/tree-forms.js'

test('branch snow has rounded shoulders, a closed underside and the v61 triangle ceiling',()=>{
  const ceilings=[1650,1464,1818,1290]
  for(let type=0;type<4;type++){
    const g=crownForm(type)
    try{
      assert.ok(g.index.count/3<=ceilings[type])
      const {position:p,uv,treeSurface:s}=g.attributes
      const start=s.array.indexOf(1)
      assert.ok(start>0&&(s.count-start)%26===0)
      for(let k=start;k<s.count;k+=26){
        for(const offset of [1,9,17]){
          const roof=[],points=new Set()
          for(let j=offset;j<offset+8;j++){
            const i=k+j
            assert.equal(s.getX(i),1)
            roof.push(uv.getX(i))
            points.add([p.getX(i),p.getY(i),p.getZ(i)].join(':'))
          }
          assert.equal(points.size,8,'the display uses eight shell vertices rather than a diamond plate')
          assert.equal(new Set(roof).size,5,'rounded top and belly have interpolated light levels')
          assert.ok(Math.max(...roof)-Math.min(...roof)>.20,'shade ranges from a dark underside to full roof')
        }
      }
    }finally{g.dispose()}
  }
})
test('sharper premium sprays keep the original single atlas dimensions and manual mip chain',()=>{
  const atlas=boughArt()
  assert.equal(atlas.image.width,1536);assert.equal(atlas.image.height,512)
  assert.equal(atlas.mipmaps.at(-1).width,1);assert.equal(atlas.mipmaps.at(-1).height,1)
  assert.equal(atlas.generateMipmaps,false)
  assert.equal(atlas,boughArt())
})
