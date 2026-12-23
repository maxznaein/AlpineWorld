import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains,isNewMountain} from '../src/trails.js'
import {levelOf} from '../src/identity.js'
import {Signage,arch,plates,solidsOf,paint,poleColor,poleTop,runCard,announce,cardText} from '../src/signage.js'
import {mapLine,laneOf,fan} from '../src/relief.js'

// A canvas that remembers what was written on it and in which colours.
function withCanvas(f){
  const had=globalThis.document,seen={text:[],fills:new Set()}
  const ctx=new Proxy({},{get:(o,k)=>k==='fillText'?t=>seen.text.push(String(t)):k.startsWith('create')?()=>({addColorStop(){}}):k==='measureText'?()=>({width:1}):k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;if(k==='fillStyle')seen.fills.add(v);return true}})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return f(seen)}finally{globalThis.document=had}
}
const assets=()=>{const t=()=>{const x=new T.Texture();x.userData.shared=true;return x};return {spruce:t(),boughs:t()}}
const every=f=>{for(let m=0;m<mountains.length;m++)for(let r=0;r<5;r++)f(m,r)}

test('every run has its own start arch: number, name, grade colour and mountain on the banner',()=>{
  every((m,r)=>withCanvas(seen=>{
    const c=makeCourse(m,r),s=new Signage(new T.Group(),c)
    assert.ok(seen.text.includes(String(r+1)),`${c.name}: number`)
    assert.ok(seen.text.includes(c.name.toUpperCase()),`${c.name}: name`)
    assert.ok(seen.text.some(t=>t.startsWith(c.m.name.toUpperCase())),`${c.name}: mountain`)
    // The run's own grade (identity.js), measured from its steepness.
    assert.ok(seen.fills.has(poleColor(c))&&poleColor(c)===levelOf(m,r).paint,`${c.name}: grade colour`)
    // One mesh, one texture: the arch, the banner and every plate in a single draw.
    let meshes=0
    s.mesh.parent.traverse(o=>{if(o.isMesh)meshes++})
    assert.equal(meshes,1)
    s.dispose()
  }))
  assert.equal(new Set(paint).size,5,'five colours for five grades')
  assert.equal(new Set([0,1,2,3,4].map(r=>poleColor({route:r}))).size,5)
  // The right-hand pole keeps its orange top; on yellow-orange itinerary poles it is black.
  assert.equal(poleTop({route:1}),'#ff451c')
  assert.notEqual(poleTop({route:3}),poleColor({route:3}))
})

test('arch posts stand outside the reach of a rider, or are listed as solids, and the banner clears the piste',()=>{
  for(const tune of [{},{pitch:125,bends:135}])every((m,r)=>{
    for(const mode of ['race','free','park']){
      const c=makeCourse(m,r,tune,mode),a=arch(c),solid=solidsOf(c)
      for(const p of a.posts){
        const clear=Math.abs(p.x-c.center(p.d))-p.r>c.half(p.d)+3.45
        assert.ok(clear||solid.some(q=>q.x===p.x&&q.d===p.d&&q.kind==='sign'),`${c.name} post in reach`)
        assert.ok(a.top>p.y+3,'the beam stands on its posts')
      }
      for(let x=-c.half(a.d)-3.45;x<=c.half(a.d)+3.45;x+=.5){
        const y=c.heightAt(c.center(a.d)+x,a.d)
        // Under the banner, and under the pennants on the beam either side of it.
        if(Math.abs(x)<a.banner.w/2+.2)assert.ok(a.banner.y-a.banner.h/2-y>3.2,`${c.name}: the banner is low ${x.toFixed(1)} m out`)
        else assert.ok(a.top-.7-y>2.5,`${c.name}: the pennants are low ${x.toFixed(1)} m out: ${(a.top-.7-y).toFixed(2)}`)
      }
      assert.ok(a.banner.w>=4&&a.banner.w<=2*a.w-3,'the banner fits between the posts')
    }
  })
  assert.deepEqual(solidsOf(makeCourse(0,0)),[],'nothing to collide with on a plain course')
})

test('a numbered plate on the right-hand edge pole about every 100 m, with the distance left',()=>{
  every((m,r)=>{
    const c=makeCourse(m,r),list=plates(c)
    assert.ok(list.length>=Math.floor(c.length/100)-1&&list.length<=(isNewMountain(m)&&c.length>3100?45:30),`${c.name}: ${list.length} plates`)
    list.forEach((p,i)=>{
      // On a pole: scenery.js plants one every 18 m from d=-24, just inside the right edge.
      assert.ok(Math.abs((p.d+24)/18-Math.round((p.d+24)/18))<1e-9)
      assert.ok(Math.abs(p.x-(c.center(p.d)+c.half(p.d)-.38))<1e-9)
      assert.ok(p.d>=100*(i+1)&&p.d<100*(i+1)+18)
      assert.equal(p.left,c.length-p.d)
      if(i)assert.ok(p.d-list[i-1].d>=82&&p.d-list[i-1].d<=118)
    })
  })
})

test('the title card names the run, holds still when calm, and is read out once through #notify',async()=>{
  const {hud}=await import('../src/ui.js')
  for(const [m,r] of [[0,3],[8,4],[3,0]]){
    const c=makeCourse(m,r),html=hud(c,false,{controls:true,calm:false})
    const card=html.match(/<div class="run-card[^"]*"[^>]*>.*?<\/div>/s)?.[0]
    assert.ok(card,'a title card in the HUD')
    for(const bit of [c.name,c.m.name,String(r+1),levelOf(m,r).color,levelOf(m,r).label])assert.ok(card.includes(bit),bit)
    assert.ok(card.includes('aria-hidden="true"'),'the eye only: #notify speaks')
    assert.ok(!card.includes(' calm'))
    assert.ok(hud(c,false,{calm:true}).includes('run-card calm'))
    assert.ok(html.includes('<div id="notify" role="status">'),'#notify stays the live region')
    assert.ok(html.includes(`<div class="hud-route">`)&&html.includes(c.name))
    // Tuck also pushes a slow or stopped rider along, and the control says so.
    assert.ok(html.includes('<span>Tuck · Push</span>')&&html.includes('aria-label="Tuck, or push off when slow"'))
  }
  const c=makeCourse(0,3),added=[]
  const el={isConnected:true,insertAdjacentHTML:(at,h)=>added.push([at,h])}
  announce(el,c,0)
  assert.equal(added.length,1)
  assert.ok(added[0][1].includes('run-said')&&added[0][1].includes(cardText(c)))
  assert.equal(cardText(c),'Run 4, Canalone. Vento, Itinerary.')
  announce({isConnected:false,insertAdjacentHTML:()=>assert.fail('a HUD that has gone')},c,0)
})

test('signs are disposed with the scenery: geometry, materials and textures back to none',async()=>{
  const {Scenery}=await import('../src/scenery.js')
  withCanvas(()=>{
    let live=0
    const watch=x=>{if(!x||x.userData?.shared||x.userData?.watched)return;x.userData.watched=true;live++;x.addEventListener('dispose',()=>live--)}
    for(let pass=0;pass<2;pass++)for(const [m,r] of [[0,0],[3,3],[8,4],[5,2]]){
      const c=makeCourse(m,r),s=new Scenery(new T.Group(),c,assets())
      assert.ok(s.signs.mesh.material.map,'the atlas')
      s.root.traverse(o=>{
        if(o.isInstancedMesh)return
        watch(o.geometry)
        for(const mat of [].concat(o.material||[])){watch(mat);watch(mat.map)}
      })
      s.dispose()
      assert.equal(live,0,`${c.name}: ${live} left after dispose`)
    }
  })
})

test('the piste map draws each run from its real shape, and the lines keep apart',()=>{
  for(let m=0;m<mountains.length;m++){
    const cs=mountains[m].all.map((_,r)=>makeCourse(m,r)),longest=Math.max(...cs.map(c=>c.distance))
    const lines=cs.map(c=>mapLine(c,longest))
    cs.forEach((c,r)=>{
      // What is left after the lane is the run's own centre line, mirrored (seen
      // from the valley) and scaled: a perfect correlation.
      const a=[],b=[]
      lines[r].forEach((p,i)=>{a.push(p.x-laneOf(r)*fan(i/148));b.push(-c.center(i/148*c.length))})
      const mean=v=>v.reduce((x,y)=>x+y)/v.length,ma=mean(a),mb=mean(b)
      let ab=0,aa=0,bb=0
      for(let i=0;i<a.length;i++){ab+=(a[i]-ma)*(b[i]-mb);aa+=(a[i]-ma)**2;bb+=(b[i]-mb)**2}
      assert.ok(ab/Math.sqrt(aa*bb)>.999,`${c.name}: the map line is its real shape`)
      // and the shape is big enough to see, in lanes narrower than when there were seven.
      assert.ok(Math.max(...a)-Math.min(...a)>.28,`${c.name}: bends too small to see`)
    })
    // Twelve lanes (relief.js laneOf), gentlest on the left.
    const order=[4,7,0,8,5,9,1,6,10,2,11,3]
    let gap=Infinity
    for(let j=0;j+1<order.length;j++)for(const p of lines[order[j]].slice(10))for(const q of lines[order[j+1]].slice(10))gap=Math.min(gap,Math.hypot(p.x-q.x,p.z-q.z))
    assert.ok(gap>.25,`${mountains[m].name}: two runs come within ${gap.toFixed(2)} on the map`)
  }
})
