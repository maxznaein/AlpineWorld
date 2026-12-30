import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {makeWind,shelter,driftThreshold} from '../src/wind.js'
import {spawn,step,still,tick,grabName} from '../src/physics.js'

test('wind is deterministic, bounded, moves as a front and is sheltered in the forest',()=>{
  for(const m of mountains){
    const a=makeWind(m,m.seed),b=makeWind(m,m.seed)
    let calm=0,gusty=0
    for(let t=0;t<240;t+=.7){
      const p=a.sample(t,12,-340,1,{}),q=b.sample(t,12,-340,1,{})
      assert.deepEqual(p,q)
      assert.ok(p.gust>=0&&p.gust<=1&&p.speed>=0&&p.speed<a.mean+a.amp+.01)
      assert.ok(Math.abs(Math.hypot(p.x,p.z)-1)<1e-9)
      calm+=p.gust<.2;gusty+=p.gust>.7
      const lee=a.sample(t,12,-340,0,{})
      assert.ok(Math.abs(lee.speed-p.speed*shelter)<1e-9)
    }
    assert.ok(calm>8&&gusty>8,m.name+' needs both lulls and gusts')
    // The same gust reaches a point downwind later, at the front's speed.
    const here=a.gust(30,0,0),there=a.gust(30+25/a.travel,25*a.dx,25*a.dz)
    assert.ok(Math.abs(here-there)<1e-9)
  }
  assert.ok(driftThreshold>4&&driftThreshold<9)
})
test('the exposed top of every piste gives way to sheltered forest',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<4;r++){
    const c=makeCourse(n,r)
    assert.equal(c.exposure(0),1)
    let last=1
    for(let d=0;d<=c.length;d+=20){
      const e=c.exposure(d)
      assert.ok(e>=0&&e<=last+1e-12)
      last=e
    }
  }
  assert.ok(makeCourse(3,0).exposure(400)<.01,'Asahi is forested almost to the top')
  assert.ok(makeCourse(8,0).exposure(900)>.3,'Cóndor is above the tree line most of the way')
})
test('snow conditions are bounded, stay off the start and finish, and suit the mountain',()=>{
  const share=(c,key)=>{
    let hit=0,all=0
    const o={}
    for(let d=0;d<c.length;d+=3)for(let k=-1;k<=1;k+=.2){
      const s=c.surface(c.center(d)+k*c.half(d)*.92,d,o)
      for(const v of [s.ice,s.soft,s.crust])assert.ok(v>=0&&v<=1)
      assert.ok(s.grip>.55&&s.grip<=1&&s.glide>.55&&s.glide<1.8)
      if(d<46||d>c.length-22)assert.equal(s.ice,0)
      hit+=s[key]>.5;all++
    }
    return hit/all
  }
  assert.ok(share(makeCourse(1,2,{},'free'),'ice')>.02,'thin cold snow scrapes to ice')
  assert.equal(share(makeCourse(3,2,{},'free'),'ice'),0,'deep fresh snow hides it')
  assert.equal(share(makeCourse(1,3,{},'free'),'ice'),0,'an itinerary is never groomed to ice')
  assert.ok(share(makeCourse(7,1),'crust')>share(makeCourse(3,1),'crust'),'wind crust belongs on the exposed, windy mountain')
  assert.ok(share(makeCourse(3,1),'soft')>.1)
  assert.equal(share(makeCourse(1,2,{},'bumps'),'ice'),0)
})
// Ride straight, then hold a full turn, on a chosen kind of snow.
function carve(patch,board=false,assist=true,seconds=3,[n,route]=[0,0]){
  const base=makeCourse(n,route,{},'free')
  const c={...base,surface:(x,d,o={})=>Object.assign(o,{ice:0,soft:0,crust:0,grip:1,glide:1},patch)}
  const r=spawn(c,board),u=still()
  for(let i=0;i<120*14;i++)tick(r,c,u,step,true)
  r.speed=27
  let peak=0,slip=0,loss=r.speed
  u.steer=1
  for(let i=0;i<120*seconds;i++){
    tick(r,c,u,step,assist)
    peak=Math.max(peak,r.load);slip=Math.max(slip,r.slip)
  }
  return {r,peak,slip,loss:loss-r.speed}
}
test('an edge holds about two g on groomed snow and far less on ice',()=>{
  // On Falcon Ridge, a red: since Phase 2 Suncrest is a gentle green (identity.js).
  const red=[0,1],groomed=carve({},false,true,3,red),ice=carve({ice:1,grip:.6,glide:.6},false,true,3,red)
  assert.ok(groomed.peak>1.6&&groomed.peak<3.3,'groomed peak load '+groomed.peak)
  assert.ok(ice.peak<groomed.peak-.3,'ice '+ice.peak+' against '+groomed.peak)
  assert.ok(ice.slip>groomed.slip)
  assert.ok(ice.r.wobble>0||ice.r.washTime>0||ice.slip>.5)
  const board=carve({},true,true,3,red)
  assert.ok(board.peak<=groomed.peak+.05,'one board edge holds no more than two ski edges')
})
test('ice is fast in a straight line and soft snow is slow',()=>{
  const run=patch=>{
    const base=makeCourse(4,1,{},'free')
    const c={...base,surface:(x,d,o={})=>Object.assign(o,{ice:0,soft:0,crust:0,grip:1,glide:1},patch)}
    const r=spawn(c,false),u=still()
    for(let i=0;i<120*20;i++)tick(r,c,u,step,true)
    return r.d
  }
  const groomed=run({}),ice=run({ice:1,grip:.6,glide:.6}),soft=run({soft:1,grip:.9,glide:1.75})
  assert.ok(ice>groomed&&groomed>soft)
})
test('a headwind costs speed and a tailwind gives it back',()=>{
  const run=push=>{
    const base=makeCourse(0,1,{},'free')
    const c={...base,exposure:()=>1,wind:{sample:(t,x,z,e,o={})=>Object.assign(o,{x:0,z:push,gust:1,speed:12})}}
    const r=spawn(c,false),u=still()
    for(let i=0;i<120*25;i++)tick(r,c,u,step,true)
    return r.d
  }
  // The fall line runs toward negative z, so a wind blowing that way is behind.
  assert.ok(run(-1)>run(0)&&run(0)>run(1))
})
test('only an unassisted rider who forces a turn on ice goes down, and gets back up',()=>{
  const ice={ice:1,grip:.6,glide:.6}
  assert.equal(carve(ice,false,true,4).r.falls,0)
  const {r}=carve(ice,false,false,4)
  assert.ok(r.falls>=1,'forcing full lock on ice at speed should end on the hip')
  // Since 2.9 a fall is not over by itself (crash.js): hands off, the rider
  // stays down; holding a control gets them up, to their skis and away again.
  const base=makeCourse(0,0,{},'free'),u=still()
  for(let i=0;i<120*6;i++)tick(r,base,u,step,true)
  assert.ok(r.down>0&&r.speed===0,'nobody gets up without being asked to')
  u.tuck=true
  for(let i=0;i<120*14&&r.down>0;i++)tick(r,base,u,step,true)
  u.tuck=false
  for(let i=0;i<120*3;i++)tick(r,base,u,step,true)
  assert.equal(r.down,0)
  assert.ok(r.speed>3,'the rider pushes off again')
})
test('a grab is held with the tuck in the air, scored in the park and must be released',()=>{
  const c=makeCourse(2,1,{},'park')
  const ride=hold=>{
    const r=spawn(c,true),u=still(),styles=[]
    for(let i=0;i<40000&&!r.ended;i++){
      u.tuck=hold(r)
      tick(r,c,u,step,true,(name,v)=>{if(name==='style')styles.push(v)})
    }
    return {r,styles}
  }
  const plain=ride(()=>false)
  const held=ride(r=>!r.contact&&r.air>.12&&r.air<.75)
  const late=ride(r=>!r.contact)
  assert.ok(held.r.grabs>=1&&held.styles.some(s=>s.grab==='Indy'))
  assert.ok(held.r.points>plain.r.points)
  assert.ok(late.styles.some(s=>!s.clean&&s.late)&&late.r.falls>=1)
  assert.equal(grabName(false,2),'Japan')
  // The controls drop the tuck while the brake is held, so the brake
  // alone has to reach the tail in the air.
  const tail={r:spawn(c,true),styles:[]},u=still()
  for(let i=0;i<40000&&!tail.r.ended;i++){
    u.brake=!tail.r.contact&&tail.r.air>.12&&tail.r.air<.75
    tick(tail.r,c,u,step,true,(name,v)=>{if(name==='style')tail.styles.push(v)})
  }
  assert.ok(tail.styles.some(s=>s.grab==='Tail grab'))
})
// Level of detail: the quality governor turns the snow down on weak tablets.
const blank2d=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})
const fakeAssets=T=>{
  const tex=()=>{const t=new T.Texture();t.userData.shared=true;t.anisotropy=4;return t}
  return {noise:tex(),sastrugi:tex()}
}
test('the snow field has three levels of detail and lite is the cheapest',async()=>{
  const T=await import('three'),{SnowField,snowDetail}=await import('../src/alpine.js')
  const lite=snowDetail(0),std=snowDetail(1),full=snowDetail(2)
  assert.deepEqual([lite.SNOW_DETAIL,std.SNOW_DETAIL,full.SNOW_DETAIL],[0,1,2])
  assert.ok(lite.SNOW_CARVES<std.SNOW_CARVES&&std.SNOW_CARVES<=full.SNOW_CARVES&&lite.SNOW_CARVES>0,'old tracks stay visible at every level')
  const assets=fakeAssets(T),scene=new T.Scene()
  const field=new SnowField(scene,makeCourse(0,1),assets)
  assert.equal(field.detail,1)
  assert.deepEqual({...field.material.defines},std)
  const v0=field.material.version
  field.setDetail(1);field.setDetail(undefined)
  assert.equal(field.material.version,v0,'the same level again recompiles nothing')
  field.setDetail(0)
  assert.deepEqual({...field.material.defines},lite)
  assert.ok(field.material.version>v0)
  assert.equal(assets.noise.anisotropy,1);assert.equal(assets.sastrugi.anisotropy,1)
  const v1=field.material.version,t1=assets.noise.version
  field.setDetail(0);field.setDetail(-3)
  assert.equal(field.material.version,v1);assert.equal(assets.noise.version,t1)
  field.setDetail(7)
  assert.equal(field.detail,2);assert.equal(assets.noise.anisotropy,4)
  // The shader text carries every level; the defines choose. Lite must not read the two extra maps.
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>#include <normal_fragment_maps>#include <aomap_fragment>#include <opaque_fragment>'}
  field.material.onBeforeCompile(shader)
  const reads=part=>(part.match(/texture2D\(/g)||[]).length
  // The snow's own six; the carved-snow and plume maps are read in helpers above this point (ground.test.js counts those).
  const [head,rest]=shader.fragmentShader.slice(shader.fragmentShader.indexOf('vec2 at=')).split('#if SNOW_DETAIL > 0\n        vec3 macrograin')
  assert.equal(reads(head),3,'three reads at every level')
  assert.equal(reads(rest),4,'two more of grain above lite, one of crumbs near the eye, and one on rock alone')
  assert.ok(/for\(int k=0;k<SNOW_CARVES;k\+\+\)/.test(shader.fragmentShader))
  // A second field on another mountain starts at standard again and puts the shared maps back.
  field.setDetail(0)
  const next=new SnowField(scene,makeCourse(3,3,{},'free'),assets)
  assert.equal(next.detail,1);assert.equal(assets.sastrugi.anisotropy,4)
  // Nothing is left behind: one material, and every geometry is disposed with the field.
  let live=0
  for(const f of [field,next])f.root.traverse(o=>{if(o.geometry){live++;o.geometry.addEventListener('dispose',()=>live--)}})
  assert.ok(live>10)
  field.dispose();next.dispose()
  assert.equal(live,0)
})
test('snow particles keep to their budget at every level of detail',async()=>{
  const T=await import('three'),{SnowFX,fxBudget}=await import('../src/powder.js')
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:blank2d})}
  try{
    const lite=fxBudget(0),std=fxBudget(1),full=fxBudget(2)
    for(const k of ['spray','flakes','grains','clumps']){
      assert.ok(lite[k]*2<=std[k],'lite has at most half the '+k)
      assert.ok(full[k]>=std[k])
    }
    assert.deepEqual([std.spray,std.flakes,std.grains,std.clumps],[860,1800,460,280],'standard is no more than before')
    assert.deepEqual([lite.spray,lite.flakes,lite.grains,lite.clumps,lite.share,lite.cap],[430,900,230,140,.5,.13],'lite is what it was')
    const c=makeCourse(3,3,{},'free'),scene=new T.Scene(),fx=new SnowFX(scene,c,fakeAssets(T))
    assert.equal(fx.detail,1)
    const cam=new T.PerspectiveCamera(55,1.6,.1,900)
    const r=spawn(c)
    Object.assign(r,{d:120,speed:18,contact:true,carve:.8,edge:.7,skid:.5,slip:.6,soft:.8,sink:.1,load:1.6,time:9})
    r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d)
    cam.position.set(r.x,r.y+2,-r.d+5)
    const run=(level,calls=2)=>{
      for(let i=0;i<calls;i++)fx.setDetail(level)
      let most={spray:0,flakes:0,grains:0,clumps:0}
      for(let i=0;i<240;i++){
        r.d+=r.speed/60;r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d);r.land=i===100?.8:0
        cam.position.set(r.x,r.y+2,-r.d+5)
        if(i%20===0)fx.puff(r.x+3,r.y+6,-r.d-8,9)
        fx.tick(1/60,i/60,cam,r,true,0,800,true,true)
        const live=fx.live
        for(const k in most)most[k]=Math.max(most[k],live[k])
      }
      return most
    }
    // A first frame in which no time passes must not leave the snow in the air black.
    fx.setDetail(1);fx.setDetail(1);fx.tick(0,0,cam,r,true,0,800,true,true)
    const one=run(1)
    assert.ok(fx.clouds.uniforms.lit.value.toArray().every(v=>v>.05),'thrown snow has the colour of snow: '+fx.clouds.uniforms.lit.value.toArray())
    assert.ok(one.spray>100&&one.flakes>800&&one.clumps>4,'the effect is there: '+JSON.stringify(one))
    const zero=run(0)
    const b0=fxBudget(0)
    for(const k of Object.keys(zero))assert.ok(zero[k]<=b0[k],`${k} ${zero[k]} within the lite budget ${b0[k]}`)
    assert.ok(zero.spray>40&&zero.flakes>400,'lite still throws snow: '+JSON.stringify(zero))
    assert.equal(fx.flow.live,0,'and none of the standard spray is left flying')
    const two=run(2)
    for(const k of Object.keys(two))assert.ok(two[k]<=fxBudget(2)[k])
    // Before the first frame and after a reset it is still safe.
    fx.reset();fx.setDetail(0);fx.setDetail(0);fx.reset()
    assert.equal(fx.spray.mesh.geometry.drawRange.count,0)
    const fresh=new SnowFX(scene,c,fakeAssets(T))
    fresh.setDetail(0);fresh.setDetail(2);fresh.setDetail(null)
    assert.equal(fresh.detail,1)
    let live=0
    for(const f of [fx,fresh])f.root.traverse(o=>{if(o.geometry){live++;o.geometry.addEventListener('dispose',()=>live--)}})
    fx.dispose();fresh.dispose()
    assert.equal(live,0)
  }finally{globalThis.document=had}
})
test('ice is ragged in the picture alone: the ice that is ridden, and every time won on it, stays',()=>{
  const c=makeCourse(8,1,{},'free'),a={},b={};let moved=0
  for(let d=60;d<c.length-60;d+=2)for(let k=-.8;k<=.8;k+=.2){const x=c.center(d)+k*c.half(d);c.surface(x,d,a);c.surface(x,d,b,undefined,undefined,true);moved+=Math.abs(a.ice-b.ice)>.3}
  assert.ok(moved>20)
})
