import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {Chairlift} from '../src/chairlift.js'
import {gauge,hang,wheel,mouth} from '../src/gondola.js'
import {drawnGround,lamps} from '../src/homestead.js'
import {hutDesigns,hutGeometry} from '../src/expansion-huts.js'
import {GondolaLift} from '../src/gondola-view.js'
import {glazing,snowLoad,stationForm} from '../src/winter-buildings.js'
import {Parts} from '../src/mesh.js'

test('roof snow has a shaped lip and stays inside the slab it replaces',()=>{
  const b=new Parts();snowLoad(b,'#edf3ff',0,0,0,5,.24,6)
  const g=b.geo();g.computeBoundingBox()
  const {min,max}=g.boundingBox,p=g.attributes.position,n=g.attributes.normal
  assert.ok(min.x>=-2.5&&max.x<=2.5&&min.z>=-3&&max.z<=3&&max.y<=.12)
  const crown=[],edges=[]
  for(let i=0;i<p.count;i++){
    assert.ok(Number.isFinite(n.getY(i)))
    if(p.getX(i)===0)crown.push(p.getY(i))
    if(Math.abs(p.getX(i))>2)edges.push(p.getY(i))
  }
  assert.ok(Math.max(...crown)>Math.max(...edges))
  assert.ok(new Set(crown).size>2,'the upper edge is not a straight white bar')
  g.dispose()
})

test('lit glass warms its base but preserves the cool sky on top, in one baked panel',()=>{
  const b=new Parts()
  glazing(b,0,0,0,2,1,0,false,3)
  glazing(b,0,0,.1,2,1,0,true,3)
  const g=b.geo(),p=g.attributes.position,c=g.attributes.color
  assert.equal(g.index.count/3,8)
  for(let i=0;i<6;i++){
    assert.equal(p.getY(i),p.getY(i+6))
    assert.ok(p.getY(i)>0?c.getX(i)===c.getX(i+6):c.getX(i+6)>c.getX(i))
  }
  g.dispose()
})

test('decorated huts stay within the old footprint and use fewer faces in the scenery batch',()=>{
  // Preserve the existing budgets; the new refuges have their own bounded meshes.
  const prior={vambril:1884,thimbrake:1276,purliven:1884,isvel:1024,karnvoss:1600,ildervale:1600,sereclast:1400}
  for(const [id,e] of Object.entries(hutDesigns)){
    const g=hutGeometry(id);g.computeBoundingBox()
    const {min,max}=g.boundingBox
    // New mesh vertices are Float32: compare their new design edges in
    // that same representation, without a tolerance on the legacy huts.
    const edge=['isvel','karnvoss','ildervale','sereclast'].includes(id)?Math.fround:x=>x
    assert.ok(min.x>=edge(-e.hx)&&max.x<=edge(e.hx)&&min.z>=edge(e.z0)&&max.z<=edge(e.z1)&&max.y<=edge(e.h),id+' footprint')
    assert.ok(g.index.count/3<=prior[id],id)
    g.dispose()
  }
})

test('exterior finish does not increase station draw or geometry budget on Eco or Medium',()=>{
  const lift=new GondolaLift(new T.Group(),makeCourse())
  for(const level of [0,1]){
    lift.setDetail(level)
    const visible=lift.root.children.filter(m=>m.isMesh&&m.visible)
    assert.equal(visible.length,level?5:2)
    assert.equal(visible.filter(m=>m.castShadow).length,0)
    const shellFaces=lift.cabins.geometry.index.count/3
    const count=(level?[lift.static,lift.detail,lift.names]:[lift.static]).reduce((n,m)=>n+m.geometry.index.count/3,0)
    assert.ok(count<=(level?12422:8750))
    assert.ok(shellFaces<=(level?3700:748),'cabins reused')
  }
  lift.dispose()
})

// ---- the stations from close by, High and Ultra ----
const lifted=(n,r=1)=>{const c=makeCourse(n,r,{},'free');return {c,lift:new Chairlift(new T.Group(),c)}}
const shown=lift=>[lift.root,lift.gondola.root].flatMap(g=>g.children.filter(m=>m.isMesh&&m.visible))
test('Medium, Light and Eco keep the plain stations; High and Ultra swap them inside the same meshes',()=>{
  const {c,lift}=lifted(0),g=lift.gondola
  lift.setDetail(1)
  const plain=[lift.steel,g.static,g.detail].map(m=>[m.geometry,m.material,m.castShadow]),count=shown(lift).length
  c.decor=0;lift.setDetail(1);assert.equal(g.close,undefined);assert.equal(lift.close,undefined,'nothing is built below High')
  c.decor=1;lift.setDetail(1)
  assert.equal(shown(lift).length,count,'no mesh more')
  const close=[lift.steel,g.static,g.detail].map(m=>m.geometry)
  close.forEach((g,i)=>{assert.notEqual(g,plain[i][0]);for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))})
  // Behind the triangles that are seen lies the shorter list for the shadow map (shadowList), of the same corners.
  assert.ok(close.reduce((n,g)=>n+(g.userData.seen??g.index.count)/3,0)<115000)
  for(const g of [close[0],close[2]]){const [at,n]=g.userData.dark;assert.equal(at,g.userData.seen);assert.equal(at+n,g.index.count);assert.ok(n>6000&&n<at*.6)}
  // Light and Battery, whatever the scenery last said; then back down to Medium.
  lift.setDetail(0);assert.equal(lift.steel.geometry,plain[0][0]);assert.equal(g.static.geometry,plain[1][0])
  c.decor=0;lift.setDetail(1)
  ;[lift.steel,g.static,g.detail].forEach((m,i)=>assert.deepEqual([m.geometry,m.material,m.castShadow],plain[i]))
  let freed=0;for(const g of [...close,...plain.map(p=>p[0])])g.addEventListener('dispose',()=>freed++)
  lift.dispose();assert.ok(freed>=6)
})
test('the close gondola station keeps the pad, leaves the way in and the cabins their room, and its snow under the summit line',()=>{
  const u0=-wheel-2,u1=mouth+.5,W=gauge+6.4
  for(const dir of [1,-1]){
    const form=stationForm({W,L:u1-u0,mid:(u0+u1)/2,u0,u1,dir,hang,wheel,half:gauge/2,mouth,paint:'#186680',gate:3,seed:5}),p=form.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),u=-dir*p.getZ(i)
      assert.ok(y<hang+2.65,`snow at ${y}`)
      assert.ok(Math.abs(x)<W/2+1.15&&u>u0-1.3&&u<u1+1)
      if(y<2.2&&y>.13)assert.ok(Math.abs(x)<=W/2+.26,'at the height of a rider it is no wider than its columns were')
      if(y>.1&&y<2.1)assert.ok(!(x>4.2&&u>1.45&&u<4.55),`in the doorway: ${[x,y,u]}`)
      if(y>.72&&y<hang-.13)assert.ok(!(Math.abs(Math.abs(x)-gauge/2)<1.12&&u>0&&u<mouth-.2),`in a cabin's way: ${[x,y,u]}`)
      // Where the passengers stand (station-traffic.js) and walk to a cabin.
      if(y>.1&&y<1.9)assert.ok(!(x>4.2&&x<5.8&&u>-3.4&&u<4.5),`on the platform: ${[x,y,u]}`)
    }
    form.dispose()
  }
})
test('the chairlift housing stays in its place on foundations that reach the snow, on every mountain',()=>{
  for(let n=0;n<mountains.length;n++)for(const r of [0,2]){
    const {c,lift}=lifted(n,r),{nodes}=lift.track,ground=drawnGround(c)
    c.decor=2;lift.setDetail(2)
    const p=lift.steel.geometry.attributes.position
    for(const e of [nodes[0],nodes.at(-1)]){
      let low=1e9
      for(let i=0;i<p.count;i++){
        const x=p.getX(i)-e.x,y=p.getY(i)-e.y,z=p.getZ(i)-e.z
        if(Math.abs(x)<.84&&Math.abs(z)<.83&&y<-2.5)low=Math.min(low,p.getY(i))
        // The block it stands on is wider, and lies between the two tracks.
        const block=y<-1.2
        if(Math.hypot(x,z)<3.2&&y>-2.4&&y<-.12&&Math.hypot(x,z)>1)assert.ok(Math.abs(x)<=(block?.83:.72)&&z>(block?-.82:-.5),`in the way of the chairs: ${[x,y,z]}`)
      }
      for(const [u,w] of [[-.82,-.81],[.82,-.81],[.82,.81],[-.82,.81]])assert.ok(low<ground(e.x+u,e.z+w),`${c.m.id}: its foot hangs in the air`)
    }
    lift.dispose()
  }
})

test('lamps are full in the polar night and low at noon',()=>{
  assert.equal(lamps(makeCourse(5)),1)
  assert.equal(lamps(makeCourse(0)),.2)
})
