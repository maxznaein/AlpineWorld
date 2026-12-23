import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {outfitGeometry,worn} from '../src/outfit.js'
import {OUTFIT} from '../src/outfit-mesh.js'
import {grips} from '../src/hands.js'

const dressed=(board,look)=>{const r=new Rider(new T.Group(),board,look,null);r.tailor(2);r.root.updateMatrixWorld(true);return r}
const tris=g=>g.index.count/3
test('the draped clothes are whole and inside their budget, for every body shape, with a pack and without',()=>{
  for(const kind of ['low','lite'])for(let build=0;build<5;build++)for(const pack of ['#203141','#ffffff']){
    const g=outfitGeometry(kind,build,worn({colors:{pack}})),{position,skinWeight,skinIndex,lean}=g.attributes
    assert.equal(outfitGeometry(kind,build,worn({colors:{pack}})),g,'shared by everybody')
    assert.ok(tris(g)<(kind==='low'?36000:14000),`${kind} ${tris(g)}`)
    assert.ok(g.index.array.every(i=>i<position.count)&&[position,lean].every(a=>a.array.every(Number.isFinite)))
    for(let i=0;i<position.count;i++){let sum=0;for(let j=0;j<4;j++)sum+=skinWeight.array[4*i+j];assert.equal(sum,255);assert.ok(skinIndex.array[4*i]<OUTFIT.bones.length)}
  }
})
test('the player on Ultra stays under 45,000 triangles and the old clothes are not drawn under the new ones',()=>{
  for(const [board,look] of [[false,defaultSkier],[true,defaultBoard]]){
    const r=dressed(board,look);let n=0
    r.garb.geometry=outfitGeometry('low',0,worn(r))
    r.root.traverseVisible(o=>{if(o.isMesh)n+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3})
    assert.ok(n<45000,n);assert.ok(tris(r.full)<6000,tris(r.full));r.dispose()
  }
})
test('folds follow the joints: a bent knee is a mix nearer the riding shape than a straight one',()=>{
  const r=dressed(false,defaultSkier),f=r.garb.skeleton,knee=OUTFIT.bones.indexOf('kneeR'),leg=r.parts[1].leg
  leg[2].quaternion.identity();leg[0].quaternion.identity();r.root.updateMatrixWorld(true);f.update();const straight=f.flexion[knee]
  leg[2].quaternion.setFromAxisAngle(new T.Vector3(1,0,0),1.2);r.root.updateMatrixWorld(true);f.update()
  assert.ok(f.flexion[knee]>straight+.5);assert.ok(f.flexion.every(v=>v>=-.25&&v<=1.5));r.dispose()
})
test('gloves have fingers that close with the grip, on either hand',()=>{
  const r=dressed(false,defaultSkier),f=r.garb.skeleton,tip=s=>new T.Vector3().setFromMatrixPosition(f.bones[OUTFIT.bones.indexOf('middle2'+s)].matrixWorld),wrist=s=>new T.Vector3().setFromMatrixPosition(f.bones[OUTFIT.bones.indexOf('hand'+s)].matrixWorld)
  for(const [k,s] of [[0,'L'],[1,'R']]){
    const reach=g=>{r.grip(k,g);f.update();return tip(s).distanceTo(wrist(s))},open=reach(grips.open),fist=reach(grips.fist)
    assert.ok(open>fist+.03,`${open} ${fist}`);r.grip(k);assert.equal(r.held[k],null)
  }
  r.dispose()
})
test('first person, a ghost, people indoors and lower levels keep what they had',()=>{
  const r=dressed(false,defaultSkier);assert.ok(r.garb.visible)
  r.firstPerson(true);assert.ok(!r.garb.visible);r.firstPerson(false);assert.ok(r.garb.visible)
  r.use(false);assert.ok(!r.garb.visible);r.use(true);r.tailor(false);assert.ok(!r.garb.visible);assert.ok(tris(r.full)>8000);r.dispose()
  for(const look of [{...defaultSkier,ghost:true},{...defaultSkier,indoor:true}]){const p=dressed(false,look);assert.equal(p.sewn,1);assert.ok(!p.garb);p.dispose()}
})
test('a bare face in a scene takes the helmet and buff off',()=>{
  const p={colors:{pack:'#ffffff'},face:{},bare:true},has=worn(p)
  for(const k of ['helmet','goggles','pads','face','buff','coat'])assert.ok(!has.includes(k),k)
  assert.ok(worn({colors:p.colors,face:{}}).includes('helmet'))
})
