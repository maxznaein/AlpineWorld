// Compare actual Three.js geometry bytes, not thumbnail similarity. The tiny
// canvas shim is ONLY for sign labels in the CPU probe; the separate browser
// benchmark exercises live images, shaders, textures and normal controls.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
if(process.argv[2]!=='--measure'){
 const [baseline,candidate]=process.argv.slice(2)
 assert(baseline&&candidate,'usage: node tools/robot-e3-mesh.mjs ../E2/AlpineWorld .')
 const profiles=[]
 for(const base of [baseline,candidate]){
  const p=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--measure',resolve(base)],{encoding:'utf8',maxBuffer:3e6})
  if(p.status!==0)throw Error(p.stderr||p.stdout)
  profiles.push(JSON.parse(p.stdout))
 }
 const [a,b]=profiles;console.log(JSON.stringify({scope:'CPU only, no GPU. Geometry is hashed after timing, before exit. Times are one cold Node sample each, with no deliberate display sleeps; patched iterator timing excludes paint waits.',baseline:a,candidate:b},null,2))
 assert.deepEqual(b.geometry,a.geometry,'geometry mismatch')
}else{
 const root=process.argv[3],mod=p=>import(pathToFileURL(resolve(root,p)))
 const T=await mod('node_modules/three/build/three.module.js'),{OpenScenery,OpenGround}=await mod('src/open-view.js'),{OpenLifts}=await mod('src/open-lifts.js'),{firnhallow:map}=await mod('src/open-firnhallow.js'),{shape}=await mod('src/solids.js')
 const paint=new Proxy({},{get:(_,n)=>n.startsWith('create')?()=>({addColorStop(){}}):n==='measureText'?()=>({width:50}):n==='getImageData'?()=>({data:new Uint8ClampedArray(4)}):()=>{},set:()=>true})
 globalThis.document={createElement:()=>({getContext:()=>paint,width:0,height:0})};globalThis.addEventListener=()=>{}
 const times={},geometry={},summarize=(name,group)=>{
  const h=createHash('sha256'),unique=new Set();let meshes=0,bytes=0
  const arr=a=>{if(!a)return;h.update(a.constructor.name);h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));bytes+=a.byteLength}
  group.traverse(o=>{
   const g=o.geometry;if(!g)return
   meshes++;h.update(o.type);h.update(JSON.stringify(o.position.toArray()));h.update(JSON.stringify(o.quaternion.toArray()));h.update(JSON.stringify(o.scale.toArray()))
   if(o.isInstancedMesh){arr(o.instanceMatrix.array);if(o.instanceColor)arr(o.instanceColor.array)}
   if(unique.has(g))return
   unique.add(g);if(g.index)arr(g.index.array)
   for(const k of Object.keys(g.attributes).sort()){h.update(k);arr(g.attributes[k].array)}
  })
  geometry[name]={meshes,geometries:unique.size,bytes,sha256:h.digest('hex')}
 }
 const time=(name,f)=>{const t=performance.now(),value=f();times[name]=+(performance.now()-t).toFixed(1);return value}
 const drain=(name,gen)=>{let t=performance.now(),ms=0,max=0,n=0;for(;;){const r=gen.next(),now=performance.now(),step=now-t;ms+=step;max=Math.max(max,step);t=now;if(r.done)break;n++}times[name]={ms:+ms.toFixed(1),maxStep:+max.toFixed(1),yields:n}}
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),assets=Object.fromEntries(['range','spruce','noise','sastrugi','boughs','cutSnow'].map(k=>[k,new T.Texture()]))
 scene.userData.drawHooks=new Set()
 if(map.prepareOpen)drain('plan',map.prepareOpen(shape))
 const c=time('course',()=>map.openCourse({hour:2,sky:0},shape)),f=new OpenGround(scene,c,assets,true)
 // Compare the same final full-detail quadtree, not a lower-tier intermediate.
 f.setDetail(2);drain('ground',f.prepareStart());summarize('ground',f.root)
 const v=time('sceneryConstructor',()=>new OpenScenery(scene,c,assets,camera,true))
 if(v.prepare)drain('scenery',v.prepare(c,assets,camera))
 summarize('scenery',v.root)
 const w={c,scene,time:3,wind:0,idle:{},mode:'ride',liftSeat:null,liftDone:false,camera,field:f,scenery:v}
 const l=time('liftConstructor',()=>new OpenLifts(w,c,true))
 if(l.prepare)drain('lifts',l.prepare())
 summarize('wholeScene',scene)
 time('sceneryDetail',()=>v.setDecorDetail(2));time('forestDetail',()=>v.forest.setDecorDetail(2))
 if(l.detailRows)drain('liftDetail',l.detailRows(2));else time('liftDetail',()=>l.setDetail(2))
 summarize('wholeDetailedScene',scene)
 // A tree-lined position exercises lazy trunk transforms and instanced drawing
 // without changing any placement. Use a real tree rather than an arbitrary point.
 const tree=c.plan().trees.find(t=>t.h>7&&t.d>2200&&t.d<3000)
 c.at.x=tree.x;c.at.d=tree.d;camera.lookAt(tree.x,0,-tree.d)
 v.forest.update(0,c.at.d,'ultra');summarize('ultraForest',v.forest.root)
 console.log(JSON.stringify({geometry,times,node:process.version}))
}
