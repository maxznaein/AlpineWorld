import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {choices,names,pick,reshape,hairShape} from '../src/looks.js'
import {editor} from '../src/ui.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'

test('a save from before loads the same, and a bad one is ignored',()=>{
  for(const old of [defaultSkier,defaultBoard,null])assert.deepEqual(pick({...defaultSkier},old),defaultSkier)
  assert.deepEqual(pick({...defaultSkier},{hair:0,build:0,hairColour:0}),defaultSkier)
  assert.deepEqual(pick({...defaultSkier},{hair:99,build:-1,hairColour:'2',other:1}),defaultSkier)
  assert.deepEqual(pick({...defaultSkier},{hair:2,build:3}),{...defaultSkier,hair:2,build:3})
  assert.deepEqual(Object.keys(names),Object.keys(choices))
})
test('body shapes change the girth and leave the joints, hands, boots, head and the regular figure alone',()=>{
  const a=new Rider(null,false,defaultSkier,null),g=a.full,was=g.attributes.position.array.slice(),bone=g.attributes.skinIndex,ids=a.ids
  assert.equal(reshape(g,ids,0),g);assert.deepEqual(g.attributes.position.array,was)
  const still=new Set([ids.head,...ids.base,...ids.hand,...ids.pole])
  for(let k=1;k<choices.build.length;k++){
    g.attributes.position.array.set(was);reshape(g,ids,k)
    let moved=0
    for(let i=0;i<bone.count;i++){
      const d=Math.hypot(...[0,1,2].map(j=>g.attributes.position.array[3*i+j]-was[3*i+j]))
      if(still.has(bone.getX(i)))assert.equal(d,0)
      assert.ok(Number.isFinite(d)&&d<.06);if(d>.002)moved++
      assert.equal(g.attributes.position.array[3*i+1],was[3*i+1],'heights stay')
    }
    assert.ok(moved>1000,choices.build[k][0])
  }
})
test('hair hangs below the helmet, and choice 0 draws nothing',()=>{
  assert.equal(hairShape(defaultSkier),null)
  for(let hair=1;hair<choices.hair.length;hair++){
    const g=hairShape({hair,hairColour:3});g.computeBoundingBox()
    assert.ok(g.boundingBox.min.y<-.2&&g.boundingBox.max.y<.01&&g.index.count/3<1000)
    assert.ok(g.attributes.color.count===g.attributes.position.count)
  }
})
test('the chosen hair and body are on the rider, in the wardrobe, and out of the helmet view',()=>{
  const plain=new Rider(null,false,defaultSkier,null),r=new Rider(null,false,{...defaultSkier,hair:2,hairColour:3,build:4},null)
  assert.equal(plain.hair,null);assert.equal(r.hair.parent,r.head)
  assert.notDeepEqual(r.full.attributes.position.array,plain.full.attributes.position.array)
  r.use(false);assert.notDeepEqual(r.lite.attributes.position.array,(plain.use(false),plain.lite.attributes.position.array))
  r.firstPerson(true);assert.equal(r.hair.visible,false)
  r.firstPerson(false);assert.equal(r.hair.visible,true)
  const page=editor(false,{...defaultSkier,hair:2})
  for(const k in choices)assert.ok(page.includes(`color:${k}:1`))
  assert.match(page,/data-do="color:hair:2"[^>]*aria-pressed="true"/)
  assert.match(page,/data-do="color:build:0"[^>]*aria-pressed="true"/,'an old save shows the regular body')
  plain.dispose();r.dispose()
})
