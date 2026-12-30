import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {SnowFlow,limits,loading,looseness,edgeOrigin,gearOf,groundCache,MIST,GRAIN,CLOD} from '../src/snow-flow.js'
import {SnowClouds} from '../src/snow-clouds.js'
import {PowderShade} from '../src/snow-shade.js'
import {SnowFX,fxBudget} from '../src/powder.js'
import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'

const firm=makeCourse(0,1,{},'free'),deepRun=makeCourse(3,3,{},'free')
const flat=()=>0
// A rider at speed on a hard edge. `loose` is what advance() would work out.
const rider=(patch={},c=firm)=>{
  const r={...spawn(c),d:5,speed:21,edge:.84,press:.86,carve:.8,pitch:0,...patch}
  r.loose=patch.loose??looseness(r,c)
  return r
}
const active=(flow,i)=>flow.pools[i].items.slice(0,flow.pools[i].count)
function simulate(r,seconds=1,hz=60,high=true,c=firm,options={surface:flat}){
  const f=new SnowFlow(c,options)
  for(let i=0;i<seconds*hz;i++){
    r.d+=r.speed/hz
    f.advance(r,1/hz,high)
  }
  return f
}
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]

test('a loaded edge throws to the outside, a skid follows the sideways blade',()=>{
  const right=loading(rider()),left=loading(rider({edge:-.84}))
  assert.ok(right.dominant<-.7&&left.dominant>.7)
  assert.ok(loading(rider({skid:-1.04})).dominant>.65)
  const grains=active(simulate(rider()),GRAIN)
  assert.ok(grains.filter(p=>p.vx<0).length>grains.length*.78)
  assert.ok(loading(rider({board:true})).mist>right.mist)
  assert.equal(loading(rider({speed:0})).grains,0)
  assert.equal(loading(rider({contact:false})).mist,0)
  assert.ok(loading(rider({terrainLoad:-.9})).force<right.force)
  // Sliding on the hip after a fall ploughs more than standing on the skis.
  assert.ok(loading(rider({edge:0,carve:0,press:0,fallen:1})).grains>loading(rider({edge:0,carve:0,press:0})).grains*1.5)
})

test('ice gives chips and little dust, wet snow clots and no cloud, deep snow a plume that hangs',()=>{
  const state={soft:0,sink:0,ice:0,wet:0}
  const packed=rider(state),ice=rider({...state,ice:1}),wet=rider({...state,wet:.9})
  const deep=rider({...state,soft:.9,sink:.08},deepRun)
  assert.ok(looseness(ice,firm)<.08&&looseness(packed,firm)<.35&&looseness(deep,deepRun)>.9)
  assert.ok(looseness({...packed,off:1},firm)>looseness(packed,firm))
  const p=loading(packed),i=loading(ice),w=loading(wet),d=loading(deep)
  assert.ok(i.mist<p.mist*.2,'next to no dust off ice')
  assert.ok(i.grains>p.grains*.6,'but the chips still fly')
  assert.ok(i.clods<p.clods*.5)
  assert.ok(w.mist<p.mist*.25,'wet snow does not hang in the air')
  assert.ok(w.clods>p.clods*2,'it leaves in clots')
  assert.ok(d.mist>p.mist*1.6,'deep snow is where the cloud comes from')
  // The same turn flown for a second and a half on each surface.
  const fly=(r,c)=>simulate({...r},1.5,60,true,c)
  const onPacked=fly(packed,firm),onIce=fly(ice,firm),onWet=fly(wet,firm),onDeep=fly(deep,deepRun)
  const mist=f=>f.pools[MIST].count
  assert.ok(mist(onDeep)>mist(onPacked)*2&&mist(onPacked)>mist(onIce)*3&&mist(onPacked)>mist(onWet)*3)
  assert.ok(onIce.pools[GRAIN].count>100)
  const life=f=>median(active(f,MIST).map(q=>q.ttl)),height=f=>Math.max(...active(f,MIST).map(q=>q.y))
  assert.ok(life(onDeep)>life(onPacked)*1.5,'the deep cloud lingers')
  assert.ok(height(onDeep)>1.2&&height(onDeep)>height(onPacked),'and climbs past the hip')
  const lump=f=>median(active(f,CLOD).map(q=>q.size))
  assert.ok(lump(onWet)>lump(onPacked)*1.3&&lump(onIce)<lump(onPacked))
  assert.ok(onWet.pools[CLOD].count>onPacked.pools[CLOD].count*1.2)
})

test('no source in the air, one two-sided burst on landing, nothing moves while paused',()=>{
  const r=rider({contact:false})
  const f=simulate(r,.75)
  assert.deepEqual(f.pools.map(p=>p.count),[0,0,0])
  r.contact=true;r.land=.88
  f.advance(r,1/60)
  assert.equal(f.landings,1)
  const a=active(f,MIST)
  assert.ok(a.length>12&&a.some(p=>p.side===-1)&&a.some(p=>p.side===1))
  const snapshot=structuredClone(a)
  f.advance(r,0)
  assert.deepEqual(active(f,MIST),snapshot)
  f.advance(r,1/60)
  assert.equal(f.landings,1)
  f.reset()
  assert.deepEqual(f.pools.map(p=>p.count),[0,0,0])
  assert.equal(f.valid,false)
  assert.deepEqual(simulate(rider({speed:0,land:1}),1).pools.map(p=>p.count),[0,0,0])
})

test('the same snow leaves the edge whatever the frame rate, and the same every time',()=>{
  const runs=[24,30,40,60,120].map(hz=>simulate(rider(),.5,hz))
  for(const f of runs){
    assert.ok(f.pools[MIST].count>12)
    assert.deepEqual(f.carry.map(x=>+x.toFixed(6)),runs[0].carry.map(x=>+x.toFixed(6)))
    assert.deepEqual(active(f,MIST).map(p=>p.seed),active(runs[0],MIST).map(p=>p.seed))
  }
  // Sub-frame sources: at 24 frames a second the grains are still strung
  // along the 44 cm travelled in a frame, not bunched where the frames fell.
  const born=active(simulate(rider(),.5,24),GRAIN).filter(p=>p.age<1/24).map(p=>p.age).sort((x,y)=>x-y)
  assert.ok(born.length>20)
  let gap=0
  for(let i=1;i<born.length;i++)gap=Math.max(gap,born[i]-born[i-1])
  assert.ok(gap<=1/120+1e-9,'one source every 120th of a second')
  const state=f=>f.pools.map((p,i)=>active(f,i).map(q=>[q.x,q.y,q.z,q.vx,q.vy,q.vz,q.age,q.size,q.seed]))
  assert.deepEqual(state(simulate(rider(),1,50)),state(simulate(rider(),1,50)))
  const eco=simulate(rider(),.5,30,false)
  for(const i of [MIST,GRAIN,CLOD])assert.ok(eco.pools[i].count<runs[0].pools[i].count)
})

test('the snow never changes the rider it came from',()=>{
  const r=rider({skid:.5,brake:.7,slip:.6,land:.4}),before=structuredClone(r)
  const f=new SnowFlow(firm)
  for(let i=0;i<90;i++)f.advance(r,1/45)
  assert.ok(f.live>200)
  assert.deepEqual(r,before)
})

test('the height grid answers for the mountain cheaply and closely',()=>{
  for(const c of [firm,deepRun,makeCourse(0,1,{},'bumps'),makeCourse(5,2,{},'park')]){
    let calls=0
    const at=groundCache((x,d)=>{calls++;return c.heightAt(x,d)})
    assert.ok(Math.abs(at(3,200)-c.heightAt(3,200))<1e-4,'exact on a post')
    let worst=0,n=0
    for(let d=180;d<260;d+=.37)for(let x=-6;x<6;x+=.41){n++;worst=Math.max(worst,Math.abs(at(c.center(d)+x,d)-c.heightAt(c.center(d)+x,d)))}
    // The park's ramps, decks and kickers (park.js) have sharper sides than any mogul.
    assert.ok(worst<(c.moguls?.09:c.layout?.26:.04),c.mode+' is within '+worst.toFixed(3)+' m')
    const first=calls
    for(let d=200;d<206;d+=.01)at(c.center(d)+1,d)
    assert.ok(calls-first<80&&first<n,'only new posts are worked out')
  }
  assert.ok(Number.isNaN(groundCache(firm.heightAt)(NaN,3)))
})

test('nothing sinks under the snow, clods skip once, and the budget holds on a crowded slope',()=>{
  for(const [c,budget] of [[firm,limits],[makeCourse(0,1,{},'bumps'),fxBudget(1).flow]]){
    const f=new SnowFlow(c,{budget}),r=rider({speed:30,brake:.86,skid:.76,slip:.8},c)
    r.d=200
    let skipped=false,most=[0,0,0]
    for(let j=0;j<150;j++){
      r.d+=.75;r.x=c.center(r.d)+2*Math.sin(j*.2)
      r.y=r.ground=c.heightAt(r.x,r.d);r.pitch=Math.atan(c.heightAt(r.x,r.d+.5)-c.heightAt(r.x,r.d-.5)) // the skis lie on the hill
      for(let k=0;k<8;k++)f.scatter({x:r.x+2*k-8,d:r.d+3,y:r.y,yaw:.2,speed:16,edge:.7,carve:.6,slip:.4,land:k===3&&j%40===0?.8:0,contact:true},.025,true,k%2===1)
      f.advance(r,.025)
      for(const [i,pool] of f.pools.entries()){
        most[i]=Math.max(most[i],pool.count)
        assert.ok(pool.count<=budget[i])
        for(let k=0;k<pool.count;k++){
          const p=pool.items[k]
          assert.ok(Number.isFinite(p.x+p.y+p.z+p.age+p.vx+p.vy+p.vz))
          assert.ok(p.y>=f.surface(p.x,-p.z)-1e-4,'on or above the snow it flies over')
          assert.ok(p.y>=c.heightAt(p.x,-p.z)-(c.moguls?.09:.04),'and above the real mountain')
          if(i===CLOD&&p.bounce===1)skipped=true
        }
      }
    }
    assert.ok(skipped)
    assert.ok(most.every((n,i)=>n>budget[i]*.2),'the stop fills the air: '+most)
    r.contact=false
    for(let j=0;j<26;j++)f.advance(r,.12)
    assert.deepEqual(f.pools.map(p=>p.count),[0,0,0])
  }
})

test('a smaller budget throws less snow, never the same snow cut short',()=>{
  const b1=fxBudget(1).flow,b2=fxBudget(2).flow
  assert.deepEqual(b2,limits)
  assert.ok(b1.every((n,i)=>n<limits[i]*.65&&n>=limits[i]*.4),'standard is about half of full')
  assert.equal(fxBudget(1).spray,b1[0]+b1[1]+b1[2])
  assert.ok(fxBudget(1).spray<=860,'no more spray particles than the old standard')
  assert.equal(fxBudget(0).flow,undefined)
  const stop=()=>rider({speed:26,brake:.9,skid:.8,slip:.8,soft:.8,sink:.05},deepRun)
  const full=simulate(stop(),2,60,true,deepRun,{surface:flat,budget:b2})
  const std=simulate(stop(),2,60,true,deepRun,{surface:flat,budget:b1})
  for(const i of [MIST,GRAIN,CLOD]){
    assert.ok(std.pools[i].count<=b1[i]&&std.pools[i].count<full.pools[i].count*.75)
    // The newest snow is still there: something left the edge in the last frame.
    assert.ok(active(std,i).some(p=>p.age<1/30),'kind '+i+' is still joined to the edge')
  }
  // Fewer puffs, each a little larger and denser.
  assert.ok(median(active(std,MIST).map(p=>p.alpha))>median(active(full,MIST).map(p=>p.alpha)))
  // Changing the budget in flight keeps what fits and drops the rest.
  full.setBudget(b1)
  assert.ok(full.pools.every((p,i)=>p.count<=b1[i]))
  full.setBudget(b2)
  assert.equal(full.pools[MIST].cap,limits[MIST])
})

test('the first hard landing of a clod sheds chips without changing the cuts that follow',()=>{
  const f=new SnowFlow(firm,{surface:flat}),other=new SnowFlow(firm,{surface:flat})
  const p={size:.044,x:0,z:-3,y:.021,ground:0,vx:1,vy:1,vz:2,cover:.38,loose:.7,side:-1}
  f.breakUp(p,.65,0)
  assert.equal(f.pools[GRAIN].count,0)
  f.breakUp(p,3,.013)
  const chips=active(f,GRAIN)
  assert.ok(chips.length>=3&&chips.length<=7)
  assert.ok(chips.every(q=>q.size<p.size&&q.cover===p.cover&&q.source===3&&q.age===-.013))
  assert.ok(p.size<.044)
  f.advance(rider(),1/30)
  other.advance(rider(),1/30)
  const primary=flow=>active(flow,GRAIN).filter(q=>!q.source).map(q=>q.seed)
  assert.deepEqual(primary(f),primary(other))
})

test('the wind carries the mist and leaves the grains and clods alone',()=>{
  const blow=(x,z)=>{
    const f=new SnowFlow(deepRun,{surface:flat}),r=rider({soft:.9,sink:.06,edge:0,carve:0,press:0,speed:14},deepRun)
    f.wind.x=x;f.wind.z=z
    for(let i=0;i<90;i++){r.d+=r.speed/60;f.advance(r,1/60)}
    const mean=(i,k)=>active(f,i).reduce((a,p)=>a+p[k],0)/f.pools[i].count
    return {mist:mean(MIST,'vx'),grain:mean(GRAIN,'vx'),clod:mean(CLOD,'vx')}
  }
  const calm=blow(0,0),east=blow(9,0),west=blow(-9,0)
  assert.ok(east.mist>calm.mist+1.2&&west.mist<calm.mist-1.2)
  assert.ok(east.mist<5,'weaker at boot height than the wind aloft')
  assert.ok(Math.abs(east.grain-calm.grain)<.01&&Math.abs(east.clod-calm.clod)<.01)
})

test('snow leaves the skis where they really are',()=>withDocument(()=>{
  const r=rider({yaw:0,skid:0,x:0,d:50,speed:12,lean:0})
  // Both edges of both skis by the rider's state alone.
  const o=edgeOrigin(r,1,0),l=edgeOrigin(r,-1,0),ski=gearOf(false)
  assert.ok(o.x>.2&&o.x<.3&&Math.abs(o.x+l.x)<1e-9)
  assert.ok(edgeOrigin(r,1,1).z>edgeOrigin(r,1,-1).z+1.7,'the tail is behind the tip')
  assert.ok(Math.abs(edgeOrigin(r,1,0,{},.1).x-o.x-.1)<1e-9)
  // Skis turned to point right across the hill: their left edge is the downhill one.
  assert.ok(edgeOrigin({...r,skid:Math.PI/2},-1,0).z<-50.2&&edgeOrigin({...r,skid:Math.PI/2},1,0).z>-49.8)
  // A board has one deck under the rider and its edges are wider apart.
  const b=edgeOrigin({...r,board:true},1,0)
  assert.ok(Math.abs(b.x-gearOf(true).waist)<1e-9&&b.x<o.x)
  // The drawn model's stance wins: a wide wedge moves the source with it.
  const wide={spread:.45,lead:[0,0],toe:[-.3,.3]}
  const w=edgeOrigin({...r,stance:wide},1,0)
  assert.ok(Math.abs(w.x-(.45+ski.waist+Math.sin(.3)*-ski.mount))<1e-9)
  assert.ok(edgeOrigin({...r,stance:wide},1,1).x>edgeOrigin({...r,stance:wide},1,-1).x+.4,'toed in: the tail swings out')
  const spread=stance=>{
    const f=new SnowFlow(firm,{surface:flat}),q={...r,edge:0}
    for(let i=0;i<30;i++){q.d+=.2;f.advance(q,1/60,true,stance)}
    return median(active(f,GRAIN).filter(p=>p.age<.02).map(p=>Math.abs(p.x)))
  }
  assert.ok(spread(wide)>spread(null)+.15)
  // The model is read each frame: SnowFX turns it into a stance.
  const c=firm,part=(s,x,z,toe)=>({s,base:{position:{x,z},rotation:{y:toe}}})
  const hero={board:false,root:{scale:{x:1}},parts:[part(-1,-.4,.05,-.2),part(1,.4,-.07,.2)]}
  const fx=new SnowFX(new T.Group(),c,{noise:new T.Texture()},null,{hero:()=>hero})
  assert.deepEqual(fx.feet({switch:false}),{spread:.4,lead:[-.05,.07],toe:[-.2,.2]})
  assert.deepEqual(fx.feet({switch:true}),{spread:.4,lead:[-.07,.05],toe:[.2,-.2]})
  hero.board=true
  assert.equal(fx.feet({}),null)
  fx.dispose()
}))

test('the cloud is drawn back to front, culled at the lens and capped in the shader',()=>{
  const r=rider({soft:.9,sink:.06},deepRun),f=simulate(r,.6,60,true,deepRun)
  const g=new T.Group(),cam=new T.PerspectiveCamera(54,1,.07,120)
  cam.position.set(0,1.4,-r.d+5)
  cam.updateMatrixWorld()
  const clouds=new SnowClouds(g,{})
  clouds.draw(f,cam,null)
  const view=clouds.visible,ahead=view.length
  assert.ok(view.length>20&&view.length<=f.pools[MIST].count)
  for(let i=1;i<view.length;i++)assert.ok(view[i-1].sortDepth>=view[i].sortDepth)
  assert.ok(view.every(p=>p.sortDepth>.58&&p.opacity>=0&&p.opacity<=2))
  assert.equal(clouds.mist.mesh.geometry.instanceCount,view.length)
  assert.equal(clouds.clods.mesh.geometry.instanceCount,f.pools[CLOD].count)
  assert.equal(clouds.grains.mesh.geometry.drawRange.count,f.pools[GRAIN].count)
  assert.ok(clouds.mist.buffer.array.slice(0,view.length*12).every(Number.isFinite))
  // Looking the other way only what was behind the lens is drawn.
  cam.rotation.y=Math.PI;cam.updateMatrixWorld()
  clouds.draw(f,cam,null)
  assert.ok(clouds.visible.length+ahead<=f.pools[MIST].count)
  assert.equal(clouds.mist.mesh.geometry.instanceCount,clouds.visible.length)
  assert.match(clouds.mist.material.vertexShader,/min\(centre\.w,cap\*/)
  assert.match(clouds.grains.material.vertexShader,/clamp\(size\+smear,1\.08,cap\)/)
  clouds.setFull(false)
  assert.equal(clouds.mist.material.defines.SNOW_MIST,1)
  const memory=clouds.mist.buffer
  clouds.clear()
  assert.equal(clouds.mist.mesh.visible||clouds.clods.mesh.visible||clouds.grains.mesh.visible,false)
  assert.equal(clouds.mist.buffer,memory)
  g.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
})

test('the plume shades the snow the same looking back or ahead, and the shade goes with the cloud',()=>{
  const s=new PowderShade(new T.Vector3(.35,.48,-.45),.22)
  const r=rider({soft:.8},deepRun),f=simulate(r,.25,60,true,deepRun)
  const g=new T.Group(),cam=new T.PerspectiveCamera(),clouds=new SnowClouds(g,{})
  const draw=()=>{
    s.begin(r)
    clouds.draw(f,cam,s)
    s.finish()
    return new Uint8Array(s.data)
  }
  cam.position.set(r.x,1.35,-r.d+4)
  cam.updateMatrixWorld()
  const ahead=draw(),n=clouds.visible.length
  cam.rotation.y=Math.PI;cam.updateMatrixWorld()
  const back=draw()
  assert.ok(n>clouds.visible.length&&ahead.some(v=>v>0)&&s.uv.w===1)
  assert.deepEqual(ahead,back)
  f.reset()
  s.begin(r);clouds.draw(f,cam,s);s.finish()
  assert.ok(s.data.every(x=>!x)&&s.uv.w===0)
  s.dispose()
  g.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
})

// SnowFX builds a canvas texture or two. Give it a blank one outside a browser.
const blank2d=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})
const assets=()=>{const t=new T.Texture();t.userData.shared=true;return {noise:t}}
function stage(c,field){
  const scene=new T.Scene(),fx=new SnowFX(scene,c,assets(),field)
  const cam=new T.PerspectiveCamera(55,1.6,.1,900),r=spawn(c)
  Object.assign(r,{d:120,speed:18,contact:true,carve:.8,edge:.7,skid:.4,slip:.5,soft:.8,sink:.08,load:1.6,time:9})
  const go=(frames,ride=true,enabled=true,dt=1/60)=>{
    for(let i=0;i<frames;i++){
      if(ride&&dt){r.d+=r.speed*dt;r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d)}
      cam.position.set(r.x,r.y+2,-r.d+5);cam.updateMatrixWorld()
      fx.tick(dt,r.d/18,cam,r,ride,0,800,true,enabled)
    }
  }
  return {scene,fx,cam,r,go}
}
const withDocument=async run=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:blank2d})}
  try{await run()}finally{globalThis.document=had}
}

test('lite keeps the old spray and never builds the new one; a change of level empties the engine left behind',()=>withDocument(()=>{
  const {fx,go,r}=stage(deepRun)
  const legacy=()=>fx.data.filter(v=>v.life>0).length
  fx.setDetail(0)
  go(90)
  assert.equal(fx.flow,undefined,'lite never builds the source model')
  assert.equal(fx.clouds,undefined)
  assert.ok(legacy()>40&&legacy()<=fxBudget(0).spray&&fx.spray.mesh.visible)
  assert.equal(fx.live.spray,fx.spray.mesh.geometry.drawRange.count)
  // Up to standard: the old sprites are gone at once and the model takes over.
  fx.setDetail(1)
  assert.equal(legacy(),0)
  assert.equal(fx.spray.mesh.geometry.drawRange.count,0)
  go(90)
  assert.equal(legacy(),0)
  assert.equal(fx.spray.mesh.visible,false)
  assert.ok(fx.flow.live>150&&fx.live.spray===fx.flow.live)
  assert.ok(fx.flow.pools.every((p,i)=>p.count<=fxBudget(1).flow[i]))
  assert.ok(fx.clouds.mist.mesh.visible&&fx.clouds.grains.mesh.visible&&fx.clouds.clods.mesh.visible)
  assert.equal(fx.clouds.mist.material.defines.SNOW_MIST,1)
  // Full: the same engine with the whole budget and the whole shader.
  fx.setDetail(2)
  assert.ok(fx.flow.live>0,'snow in the air keeps flying between standard and full')
  go(120)
  assert.equal(fx.clouds.mist.material.defines.SNOW_MIST,2)
  assert.deepEqual(fx.flow.pools.map(p=>p.cap),limits)
  const two=fx.flow.live
  assert.ok(fx.flow.pools.every((p,i)=>p.count<=limits[i]))
  // Back to lite: nothing of the model is left alive or drawn.
  fx.setDetail(0)
  assert.equal(fx.flow.live,0)
  assert.equal(fx.clouds.mist.mesh.visible||fx.clouds.grains.mesh.visible||fx.clouds.clods.mesh.visible,false)
  go(60)
  assert.equal(fx.flow.live,0)
  assert.ok(legacy()>40&&fx.spray.mesh.visible)
  fx.setDetail(1);go(120)
  assert.ok(fx.flow.live<two*.8,'standard flies clearly less than full')
  // Effects off, a pause, leaving the ride and a restart.
  const held=fx.flow.live
  go(3,true,true,0)
  assert.equal(fx.flow.live,held,'a paused frame moves nothing')
  go(1,true,false)
  assert.equal(fx.flow.live,0,'the Powder effects setting turns the spray off')
  go(30);assert.ok(fx.flow.live>0)
  go(1,false)
  assert.equal(fx.flow.live,0)
  go(30);fx.reset()
  assert.equal(fx.flow.live,0)
  let live=0
  fx.root.traverse(o=>{if(o.geometry){live++;o.geometry.addEventListener('dispose',()=>live--)}})
  assert.ok(live>=9)
  fx.dispose()
  assert.equal(live,0)
}))

test('the plume is cast into the snow field\'s shade map at standard and full, and never at lite',()=>withDocument(()=>{
  const shade=new PowderShade(new T.Vector3(.3,.54,-.6),.23)
  let begun=0
  const begin=shade.begin.bind(shade)
  shade.begin=r=>{begun++;begin(r)}
  const field={powderShade:shade}
  const {fx,go}=stage(deepRun,field)
  go(60)
  assert.ok(begun===60&&shade.uv.w===1&&shade.data.some(x=>x>0))
  go(1,true,false)
  assert.equal(shade.uv.w,0,'cleared with the effects off')
  go(20);assert.equal(shade.uv.w,1)
  go(1,false);assert.equal(shade.uv.w,0,'and when the ride is left')
  go(20);fx.reset();assert.equal(shade.uv.w,0)
  // Lite never touches it, whether or not the field still has one.
  fx.setDetail(0)
  const before=begun
  shade.data.fill(0)
  go(60)
  assert.ok(begun===before&&shade.uv.w===0&&shade.data.every(x=>!x))
  // A field without a shade map (the ground agent's lite, or an old field) is fine.
  field.powderShade=null
  fx.setDetail(2);go(30)
  assert.ok(fx.flow.live>0)
  fx.dispose();shade.dispose()
}))

test('a lip of snow rides both rails of each ski, or of the board, and lets go in the air',async()=>{
  const {SnowCurl}=await import('../src/snow-curl.js')
  for(const board of [false,true]){
    const root=new T.Group(),curl=new SnowCurl(root,{})
    const f=new SnowFlow(deepRun,{surface:flat})
    const r=rider({board,speed:20,edge:.68,carve:.75,soft:.9,sink:.05,x:0,d:60},deepRun)
    const step=(patch={},high=true,dt=1/60)=>{Object.assign(r,patch);r.d+=r.speed*dt;f.advance(r,dt);curl.draw(f,high)}
    step()
    const pos=curl.mesh.geometry.attributes.position,memory=curl.buffer
    assert.ok(curl.mesh.visible)
    assert.equal(curl.strips,board?2:4)
    assert.equal(curl.mesh.geometry.drawRange.count,curl.strips*28*5*6)
    // The first strip starts on the left rail, on the snow, within reach of the rider.
    const first={x:pos.getX(0),y:pos.getY(0),z:pos.getZ(0)},edge=edgeOrigin(f.current,-1,-1)
    assert.ok(Math.abs(first.x-edge.x)<.03&&Math.abs(first.z-edge.z)<.03&&Math.abs(first.y)<.05)
    // It moves with the edge, and turns round when the rider rides switch.
    step({x:2})
    assert.ok(Math.abs(pos.getX(0)-first.x-2)<1e-4)
    const z=pos.getZ(0)
    step({switch:true})
    assert.ok(pos.getZ(0)>z+1.2)
    assert.ok(curl.buffer===memory&&memory.array.every(Number.isFinite))
    // The outside of the turn carries the taller lip.
    step({switch:false,edge:.9})
    const crest=strip=>{let m=0;for(let i=0;i<29*6;i++)m=Math.max(m,pos.getY(strip*29*6+i));return m}
    assert.ok(crest(0)>crest(curl.strips-1)*1.2,'edge to the right throws to the left')
    // Ice hardly curls; deep snow does.
    const tall=crest(0)
    step({ice:1,soft:0,sink:0})
    assert.ok(!curl.mesh.visible||crest(0)<tall*.4)
    step({ice:0,soft:.9,sink:.05})
    step({},false);assert.equal(curl.mesh.visible,false)
    step({contact:false});assert.equal(curl.mesh.visible,false)
    step({contact:true,speed:0});assert.equal(curl.mesh.visible,false)
    step({speed:20});assert.ok(curl.mesh.visible)
    f.surface=()=>-Infinity
    curl.draw(f);assert.equal(curl.mesh.visible,false)
    root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
  }
})

test('banks rise outside the rails, settle with time and stay in the patch round the rider',async()=>{
  const {SnowBanks}=await import('../src/snow-banks.js')
  const s=new PowderShade(new T.Vector3(.5,.63,-.5),.25)
  const f=new SnowFlow(deepRun,{surface:flat})
  f.banks=new SnowBanks()
  const r=rider({skid:0,board:false,edge:-.94,soft:.8,x:0,d:40},deepRun)
  // What is piled left and right of the rider's line.
  const relief=()=>{
    s.begin(r)
    f.banks.paint(s,f.current,f.clock)
    s.finish()
    const total=[0,0],w=s.texture.image.width
    for(let i=0;i<s.data.length/4;i++){
      const x=((i%w+.5)/w-s.uv.x)/s.uv.z
      total[Number(x>0)]+=s.data[4*i+2]
    }
    return total
  }
  for(let i=0;i<14;i++){r.d+=.26;f.advance(r,1/60)}
  assert.ok(f.banks.written>20)
  const [inside,outside]=relief()
  assert.ok(inside>0&&outside>1.4*inside,'edge to the left banks to the right: '+inside+' '+outside)
  assert.ok(s.data.some((v,i)=>i%4===3&&v>0),'and the snow under the skis is pressed')
  assert.deepEqual(relief(),[inside,outside])
  // The rider takes off: the bow wave goes and the banks settle, then are gone.
  r.contact=false
  f.current.contact=false
  f.clock+=1
  const rear=relief()
  assert.ok(rear[1]>0&&rear[1]<outside)
  f.clock+=1
  assert.deepEqual(relief(),[0,0])
  // Hard ice leaves none.
  f.reset()
  assert.equal(f.banks.written,0)
  Object.assign(r,{contact:true,ice:1,soft:0})
  for(let i=0;i<14;i++){r.d+=.26;f.advance(r,1/60)}
  const icy=relief()
  assert.ok(icy[0]+icy[1]<(inside+outside)*.2)
  s.dispose()
})

test('a hockey stop on a groomed run throws a low wall of snow, denser and coarser than a carve',()=>{
  const carve=rider({soft:0,sink:0}),stop=rider({soft:0,sink:0,edge:.6,skid:1.05,slip:.8,brake:1,carve:.4})
  const c=loading(carve),s=loading(stop)
  assert.ok(s.mist>c.mist*1.8&&s.grains>c.grains*1.3,'more of everything: '+[c.mist,s.mist,c.grains,s.grains].map(Math.round))
  const fc=simulate({...carve},1.2),fs=simulate({...stop},1.2)
  const mean=(f,k,key)=>{const a=active(f,k);return a.reduce((n,p)=>n+p[key],0)/Math.max(1,a.length)}
  assert.ok(mean(fs,GRAIN,'size')>mean(fc,GRAIN,'size')*1.25,'the flecks off a sideways blade are coarser')
  assert.ok(mean(fs,MIST,'alpha')>mean(fc,MIST,'alpha')*1.1,'and the dust at its foot is denser')
  // Still within the standard budget, and still hardly any cloud off ice.
  const f=simulate({...stop},2,60,true,firm,{surface:flat,budget:fxBudget(1).flow})
  for(const [i,pool] of f.pools.entries())assert.ok(pool.count<=fxBudget(1).flow[i])
  assert.ok(loading({...stop,ice:1}).mist<s.mist*.2)
})
