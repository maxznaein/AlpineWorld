// Local CPU-side benchmark only. Optionally point at a second checkout.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
const root=resolve(process.argv[2]||'.')
const from=path=>import(pathToFileURL(resolve(root,path)))
const {SnowField}=await from('src/alpine.js'),{makeCourse}=await from('src/trails.js'),T=await from('node_modules/three/build/three.module.js')
const suites=[[0,0,'free'],[6,4,'free'],[0,1,'bumps']]
const results=[]
for(const [mountain,route,mode] of suites){
  globalThis.gc?.()
  const c=makeCourse(mountain,route,{},mode),scene=new T.Scene()
  const noise=new T.Texture(),sastrugi=new T.Texture()
  const start=performance.now(),field=new SnowField(scene,c,{noise,sastrugi})
  const buildMs=+(performance.now()-start).toFixed(1)
  const hash=createHash('sha256')
  let bytes=0,vertices=0,triangles=0
  for(const {g} of field.sections){
    const geo=g.children[0].geometry
    vertices+=geo.attributes.position.count;triangles+=geo.index.count/3
    for(const buf of [geo.index,...['position','normal','uv','cond'].map(k=>geo.attributes[k])]){
      const a=buf.array;bytes+=a.byteLength
      hash.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength))
    }
  }
  results.push({mountain:c.m.name,course:c.name,mode,sections:field.sections.length,vertices,triangles,bytes,sha256:hash.digest('hex'),buildMs})
  field.dispose();noise.dispose();sastrugi.dispose()
}
console.log(JSON.stringify({metric:'wall ms: synchronous SnowField construction; excludes renderer/GL, includes GC interruptions',node:process.version,results},null,2))
