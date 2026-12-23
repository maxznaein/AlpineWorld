// Reproduce startup CPU work and measure longest uninterrupted construction.
// D1/D2 comparison: no WebGL renderer, no simulated GPU numbers.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import {setImmediate} from 'node:timers/promises'
const root=resolve(process.argv[2]||'.'),from=p=>import(pathToFileURL(resolve(root,p)))
const {SnowField}=await from('src/alpine.js'),{OpenGround}=await from('src/open-view.js'),{openCourse}=await from('src/open-mountain.js'),{shape}=await from('src/solids.js'),{makeCourse}=await from('src/trails.js'),{loadPacer}=await from('src/governor.js'),T=await from('node_modules/three/build/three.module.js')
const choices=[['Suncrest',()=>makeCourse(0,0,{},'free')],['Falcon Ridge moguls',()=>makeCourse(0,1,{},'bumps')],['Tarnholt',()=>openCourse({hour:2,sky:0},shape)]]
const runs=[]
for(let round=0;round<3;round++)for(const [name,make] of choices){
 globalThis.gc?.()
 const c=make(),scene=new T.Scene(),maps=Object.fromEntries(['noise','sastrugi','cutSnow'].map(k=>[k,new T.Texture()])),times=[]
 let mark=performance.now(),start=mark
 const pause=loadPacer({stage:()=>{},paint:async()=>{times.push(performance.now()-mark);await setImmediate();mark=performance.now()},budget:12})
 const f=c.open?new OpenGround(scene,c,maps,true):new SnowField(scene,c,maps,true)
 const steps=c.open?f.prepareStart?.():f.buildSections?.(true)
 if(steps){for(const row of steps)await pause('Preparing terrain')}
 times.push(performance.now()-mark)
 const elapsed=performance.now()-start
 runs.push({round:round+1,name,method:steps?'paced':'synchronous',ms:+elapsed.toFixed(1),maxUninterruptedMs:+Math.max(...times).toFixed(1),yields:times.length-1})
 f.dispose();for(const t of Object.values(maps))t.dispose()
}
console.log(JSON.stringify({scope:'Terrain only, same 12 ms game budget with Node setImmediate in place of display refresh. Times include descheduling; no GPU or frame-rate inference.',node:process.version,runs},null,2))
