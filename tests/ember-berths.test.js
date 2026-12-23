import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {mountains,makeCourse} from '../src/trails.js'
import {crowdSpots,propsOf,underLift} from '../src/scenery.js'
import {shape,contact} from '../src/solids.js'
import {gondolaClear} from '../src/gondola.js'
import {berthGround,shoePlane} from '../src/parking-berth.js'
import {Atmosphere} from '../src/alpine.js'

test('stock parking supports both tracks on the drawn bank and stays clear of lifts and solid props',()=>{
  for(const [id,routes] of [['isvel',[8]],['sereclast',Array.from({length:12},(_,i)=>i)],['vento',[0]],['cairn',[1]],['ildervale',[9]],['vambril',[2]],['thimbrake',[3]],['condor',[3]]])for(const r of routes){
    const c=makeCourse(mountains.findIndex(m=>m.id===id),r,{},'free',null,3),s=crowdSpots(c).spots.find(s=>s.kind==='groomer'),G=berthGround(c)
    const {y,lean:[gx,gz]}=s.shoe,co=Math.cos(s.ry),sn=Math.sin(s.ry)
    let gap=0
    for(const a of [-1.82,-1.45,-1.08,1.08,1.45,1.82])for(const b of [-1.18,-.6,0,.6,1.18]){
      const X=a*co+b*sn,Z=b*co-a*sn
      gap=Math.max(gap,Math.abs(y+.025+gx*X+gz*Z-G(s.x+X,s.d-Z)))}
    assert.ok(gap<.33&&Math.hypot(gx,gz)<.4,id+'/'+r+' support '+gap+' lean '+Math.hypot(gx,gz))
    assert.ok(!underLift(c,s.x,s.d,4.4)&&!gondolaClear(c,s.x,s.d,4,4.4))
    const all=propsOf(c),machine=all.find(p=>p.kind==='machine')
    assert.ok(Math.hypot(machine.x-s.x,machine.d-s.d)<1)
    assert.equal(machine.a,s.ry);assert.ok(Math.abs(s.x-c.center(s.d))>c.half(s.d)+5)
    assert.ok(!all.some(p=>p!==machine&&p.kind!=='person'&&Math.abs(p.d-s.d)<15&&contact(shape(p),s.x,s.d,2)),id+' '+r+' occupied bay')
  }
})
test('a level or tilted plane is met exactly, whichever way the machine faces',()=>{
  for(const turn of [-1,.2,1.5]){const p=shoePlane((x,d)=>7+.18*x-.14*d,2,3,turn)
    assert.ok(Math.abs(p.y-(7+.36-.42-.025))<1e-7)
    assert.ok(Math.abs(p.lean[0]-.18)+Math.abs(p.lean[1]-.14)<1e-7)}
})
test('the Karnvoss vent grows out of the actual distant breached rim; no extra geometry or low-quality scene residency',()=>{
 const c=makeCourse(mountains.findIndex(m=>m.id==='karnvoss'),0,{},'free'),scene=new T.Scene(),assets={range:new T.Texture(),noise:new T.Texture()};assets.range.image={width:64,height:32}
 const a=new Atmosphere(scene,c,assets,'ultra');try{
   a.setDecorDetail(0);assert.equal(a.caldera,undefined)
   a.setDecorDetail(2);const m=a.caldera,u=m.material.uniforms.calderaVent,p=m.geometry.attributes.position
   assert.ok(m.visible);assert.equal(m.geometry.index.count/3,2208);assert.equal(m.geometry.groups.length,0)
   assert.equal(a.material.uniforms.calderaVent,u);assert.ok(!m.castShadow);assert.ok(-u.value.z>c.length)
   let near=Infinity;for(let i=0;i<p.count;i++)near=Math.min(near,u.value.distanceTo(new T.Vector3().fromBufferAttribute(p,i)))
   assert.equal(near,0);a.setDecorDetail(0);assert.equal(m.visible,false)
 }finally{a.dispose();assets.range.dispose();assets.noise.dispose()}
})
