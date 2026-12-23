import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {PerspectiveCamera,Scene,Vector3} from 'three'
import {Atmosphere,loadSceneAssets,textures} from '../src/alpine.js'
import {chase} from '../src/camera.js'
import {plantings} from '../src/forest.js'
import {spawn} from '../src/physics.js'
import {clearOf,propsOf,sceneryPlan} from '../src/scenery.js'
import {colliders,hard,shape} from '../src/solids.js'
import {solidsOf} from '../src/signage.js'
import {makeCourse,mountains} from '../src/trails.js'

// Rock and adjoining silhouette in skyFS degrees [az, alt], sampled from
// these exact WebPs. Check the fingerprint so an unrelated panorama cannot
// pass the visibility test. Refresh the witnesses when regenerating the art.
const shapes={
  vambril:{name:'Split Crown',rays:[[-3.3,5.48],[.1,4.58],[3.6,4.78]],
    fingerprint:'8bc3e0dad46f40077724520666493636e0a35585d9b9db40529d905cfdbe5172'},
  thimbrake:{name:'Crooked Needle',rays:[[-.4,3.45],[4.5,5.75],[7.1,4.25]],
    fingerprint:'d59fd38a229e2b12920f94a4584af391c5452af3b93c8d5cf193f1461e8f1ae2'},
  purliven:{name:'Apricot Table',rays:[[-8.2,5.05],[-3.8,5.55],[1.8,5.05]],
    fingerprint:'fecee43aca661d1668872d97aa3f9f636a7d0b74a4a7362a4444bad8aaccad27'},
}
const radians=Math.PI/180
const assetURL=src=>new URL('../public/'+src.replace(/^\.\//,''),import.meta.url)

test('the existing WebP loader hands each mountain’s own original panorama to the sky shader',async()=>{
  const document=globalThis.document,window=globalThis.window
  const previousTextures={...textures}
  for(const key of Object.keys(textures))delete textures[key]
  globalThis.document={createElementNS:(ns,tag)=>{
    assert.equal(tag,'img')
    const listeners=new Map()
    return {
      addEventListener:(type,f)=>listeners.set(type,f),
      removeEventListener:type=>listeners.delete(type),
      set src(src){
        this.url=src
        assert.ok(readFileSync(assetURL(src)).length>0)
        queueMicrotask(()=>listeners.get('load').call(this))
      }
    }
  }}
  globalThis.window={}
  try{
    for(const id of Object.keys(shapes)){
      const n=mountains.findIndex(m=>m.id===id),c=makeCourse(n,0)
      const assets=await loadSceneAssets(c.m),sky=new Atmosphere(new Scene(),c,assets,'eco')
      assert.equal(assets.range.image.url,'./assets/'+id+'.webp')
      assert.equal(sky.material.uniforms.rangeMap.value,assets.range)
      const file=readFileSync(assetURL(assets.range.image.url))
      assert.equal(file.toString('ascii',0,4),'RIFF')
      assert.equal(file.toString('ascii',8,16),'WEBPVP8X')
      assert.equal(file[20]&16,16,'transparent sky above the panorama')
      assert.equal(file.readUIntLE(24,3)+1,2048)
      assert.equal(file.readUIntLE(27,3)+1,768)
      assert.equal(createHash('sha256').update(file).digest('hex'),shapes[id].fingerprint)
      sky.dispose()
    }
  }finally{
    for(const [key,pending] of Object.entries(textures)){
      delete textures[key]
      void pending.then(t=>t.dispose(),()=>{})
    }
    Object.assign(textures,previousTextures)
    if(document===undefined)delete globalThis.document
    else globalThis.document=document
    if(window===undefined)delete globalThis.window
    else globalThis.window=window
  }
})

function ray([az,alt]){
  az*=radians;alt*=radians
  return new Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt))
}
function clear(shot,c,blockers,view){
  // Test snow along the ray to the gameplay camera's far plane. The start
  // board is excluded by sampling beyond it. The tree test treats each
  // planted card/crown as a full column, wider than its tapered silhouette.
  for(let t=1;t<560;t+=t<60?1:t<160?3:8){
    if(c.heightAt(shot.x+t*view.x,-shot.z-t*view.z)>shot.y+t*view.y-.10)return false
  }
  const horizontal=view.x*view.x+view.z*view.z
  for(const object of blockers){
    const t=((object.x-shot.x)*view.x+(-object.d-shot.z)*view.z)/horizontal
    if(t<1||t>560)continue
    const dx=shot.x+t*view.x-object.x,dz=shot.z+t*view.z+object.d
    if(Math.hypot(dx,dz)>object.r+.25)continue
    if(shot.y+Math.max(0,t-object.r)*view.y<object.top+.20)return false
  }
  return true
}
function sightline(c,points,blockers,cameraMode,aspect){
  const camera=new PerspectiveCamera(55,aspect,.072,560)
  for(let d=38;d<c.length*.95;d+=17){
    const x=c.center(d),y=c.heightAt(x,d)
    const rider={x,y,ground:y,d,yaw:c.direction(d+5),speed:20,jump:0,tuck:0,land:0,edge:0,time:2}
    const v=chase({cameraMode,anim:0},rider,c,aspect,1/60)
    // The sky vertex shader adds cameraPosition to the world-space ray; only
    // the real gameplay camera's rotation and projection determine its frame.
    camera.fov=v.fov
    camera.rotation.set(v.pitch,v.yaw,v.roll,'YXZ')
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const screen=points.map(p=>p.clone().project(camera))
    if(screen.some(p=>Math.abs(p.x)>.94||Math.abs(p.y)>.96||p.z>1))continue
    if(Math.max(...screen.map(p=>p.x))-Math.min(...screen.map(p=>p.x))<.07)continue
    if(points.every(p=>clear(v,c,blockers,p)))return d
  }
  return null
}

test('every new run has an unobstructed view of its landmark through the actual ride camera',()=>{
  for(const [id,{name,rays}] of Object.entries(shapes)){
    const n=mountains.findIndex(m=>m.id===id)
    const points=rays.map(ray)
    // Both ordinary skiing and the denser tree-run mode; all three stock
    // views at common portrait and landscape aspect ratios. This guarantees
    // a viewpoint on each route, not a permanently on-screen landmark.
    for(let r=0;r<7;r++)for(const mode of ['free','glade']){
      const c=makeCourse(n,r,{},mode),plan=sceneryPlan(c)
      const trees=plantings(c,clearOf(c,plan)),posts=solidsOf(c)
      const props=propsOf(c,plan,trees)
      c.solids=colliders(c,props,posts) // the real camera's near-trunk dodging
      const blockers=trees.map(t=>({x:t.x,d:t.d,r:.31*t.h*t.width,top:t.y+t.h}))
      for(const p of props.concat(posts))if(p.kind!=='tree'&&hard(p.kind)){
        blockers.push({x:p.x,d:p.d,r:shape(p).R,top:c.heightAt(p.x,p.d)+p.h})
      }
      for(const camera of ['follow','wide','eyes'])for(const aspect of [16/9,9/16]){
        assert.notEqual(sightline(c,points,blockers,camera,aspect),null,`${c.name}: ${name} ${mode}/${camera}/${aspect}`)
      }
    }
  }
})
