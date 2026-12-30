// Merrowfell, the third open mountain (open-merrowfell.js): all that Tarnholt keeps, and what is its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {merrowfell} from '../src/open-merrowfell.js'
import {openMountains} from '../src/open-firnhallow.js'
import {mountains} from '../src/trails.js'
import {contact,shape} from '../src/solids.js'
import {marks} from '../src/open-marks.js'
import {baseRunout} from '../src/roam.js'
import {checks,mid} from './open-checks.js'
const {abs,max}=Math

const c=merrowfell.openCourse(null,shape),plan=c.plan(),{lines}=c,sea=plan.sea.level
checks(c,{levels:[5,4,5,2],lifts:['button','chair','chair','chair','gondola'],end:20,starts:[[-660,700],[-420,1500],[592,470],[430,440],[500,440],[-230,420],[180,1040],[565,1300],[560,1640],[660,2300],[240,2700],[600,3300],[-600,3600]]})

test('Merrowfell is a mountain of its own, with nothing of the others in its list',()=>{
  const names=m=>[m.id,m.name,m.area,...[m.pistes,m.lifts,m.finds,m.areas].flat().map(o=>o.name)],others=openMountains.filter(m=>m!==merrowfell)
  const taken=[...mountains.flatMap(m=>[m.id,m.name,m.area,...m.all.map(p=>p[0])]),...others.flatMap(names)]
  for(const n of names(merrowfell))assert.ok(!taken.includes(n),n)
  assert.equal(openMountains.at(-1),merrowfell);assert.deepEqual(Object.keys(merrowfell),Object.keys(openMountains[0]))
})

test('nobody can get wet: the snow lies above the sea wherever a rider can stand, and the fjord is deep enough for its boats',()=>{
  for(let x=-merrowfell.wide;x<=merrowfell.wide;x+=6)for(let d=c.length-300;d<=c.length+baseRunout;d+=5)assert.ok(c.terrain(x,d)>sea+.8,`${x}, ${d}: ${(c.terrain(x,d)-sea).toFixed(1)} m`)
  for(const b of plan.blocks.filter(b=>b.form==='boat'))for(const u of [-1,1])for(const v of [-1,1])assert.ok(c.terrain(b.x+u*b.hz,b.d+v*b.hz)<sea-1.2,`a boat aground at ${b.x}, ${b.d}`)
  for(const h of plan.huts)assert.ok(c.terrain(h.x,h.d)>sea+.5,`a house in the water at ${h.x}, ${h.d}`)
})

test('every chute of the comb can be skied: a way down with 1.2 m of room to either side, and never a wall across it',()=>{
  // From the slope above to the foot of the rock, followed down the bed of each from metre to metre.
  for(const from of [428,492,592,655]){
    let x=from,low=c.terrain(from,300)
    for(let d=400;d<700;d++){
      let best=x;for(let k=-1.5;k<=1.5;k+=.25)if(c.terrain(x+k,d)<c.terrain(best,d))best=x+k
      x=best;const y=c.terrain(x,d);assert.ok(y<low+.1,`${from}: climbs at ${x.toFixed(0)}, ${d}`);low=y
      c.follow({x,d,time:1});assert.ok(!c.solids.some(o=>abs(o.d-d)<o.R+2&&contact(o,x,d,1.2)),`${from}: blocked at ${x.toFixed(0)}, ${d}`)
    }
    assert.ok(c.terrain(from,400)-c.terrain(x,700)>85)
  }
})

test('one can ride through the Needle\u2019s Eye, and what is drawn of the arch near the snow is what stops you',()=>{
  const legs=plan.blocks.filter(b=>b.kind==='rock'&&!b.form).map(shape),[d0,x0]=merrowfell.finds.find(f=>f.id==='eye').at
  assert.equal(legs.length,2)
  for(let d=d0-12;d<d0+12;d+=.5)assert.ok(legs.every(o=>!contact(o,x0,d,2.5)))
  const root=new T.Group();marks(root,plan.blocks.filter(b=>b.form==='arch'),(x,z)=>c.heightAt(x,-z),null,c)
  // Along every drawn edge, not only at its corners: the feet are steep and have few of those at a rider's height.
  const {attributes:{position:p},index}=root.children[0].children[0].geometry,a=new T.Vector3(),b=new T.Vector3();let seen=0
  for(let i=0;i<index.count;i++){
    a.fromBufferAttribute(p,index.getX(i));b.fromBufferAttribute(p,index.getX(i%3<2?i+1:i-2))
    for(let k=0;k<=10;k++){
      const {x,y,z}=a.clone().lerp(b,k/10),d=-z,h=y-c.heightAt(x,d);if(h<.2)continue
      if(h<1.6){seen++;assert.ok(legs.some(o=>contact(o,x,d,.8)),`rock at ${x.toFixed(1)}, ${d.toFixed(1)} nobody runs into`)}
      assert.ok(abs(x-x0)>2.2||h>5,'it hangs too low')
    }
  }
  assert.ok(seen>200)
})

test('the headland has its own chair, and its pistes meet the others only below it',()=>{
  const cape=lines.filter(q=>['Beachcomber','Stormglass'].includes(q.name)),top=merrowfell.lifts.find(l=>l.id==='cape').to
  for(const q of cape){assert.ok(q.from>=top[0]);assert.equal(q.lift,'cape')}
  // It is a hill: the ground falls away to every side of its top but the one it hangs on.
  const y=c.terrain(top[1],top[0]);for(const [x,d] of [[-190,0],[190,0],[0,200]])assert.ok(c.terrain(top[1]+x,top[0]+d)<y-20)
  assert.ok(max(...cape.map(q=>mid(q,q.to)))<420)
})

test('the jetty reaches the land, past where any rider can go',()=>{
  const q=plan.blocks.find(b=>b.form==='jetty'),root=new T.Group();marks(root,[q],(x,z)=>c.heightAt(x,-z),plan.sea,c)
  const g=root.children[0].children[0].geometry;g.computeBoundingBox();const d=-g.boundingBox.max.z
  assert.ok(c.heightAt(q.x,d)>sea+.7,'it ends on the ice');assert.ok(d>c.length+baseRunout+2,'a rider would ride into it')
})

test('the tarn is drawn as ice where it rides as ice, and nothing else is',()=>{
  const [x,d]=[180,1085],s={};c.surface(x,d,s);assert.ok(c.lake(x,d)>.9);assert.ok(s.ice>.9)
  for(const [x,d] of [[-20,300],[180,980],[32,4400]])assert.ok(c.lake(x,d)<.01,`a lake at ${x}, ${d}`)
})
