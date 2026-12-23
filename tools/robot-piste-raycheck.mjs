// Independently check saved scenic-anchor findings against an actual Three.js SnowField mesh.
// node tools/robot-piste-raycheck.mjs /path/to/game ride-report.json > mesh-checks.json
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
const [base,input]=process.argv.slice(2)
if(!base||!input)throw Error('Pass game checkout and primary ride report')
const load=name=>import(pathToFileURL(resolve(base,name)))
const {makeCourse,mountains}=await load('src/trails.js'),{SnowField}=await load('src/alpine.js')
const {plantings}=await load('src/forest.js'),{sceneryPlan,clearOf}=await load('src/scenery.js')
const T=await load('node_modules/three/build/three.module.js'),ray=new T.Raycaster(),results=[]
for(const r of JSON.parse(readFileSync(input,'utf8')).rides){
  const requests=Object.entries(r.scenery||{}).flatMap(([kind,v])=>v.examples.map(s=>({...s,kind})))
  if(!requests.length||r.mountain==='tarnholt')continue // OpenGround uses a streamed tile tree; not the static SnowField mesh.
  const c=makeCourse(mountains.findIndex(m=>m.id===r.mountain),r.route,{},'race'),plan=sceneryPlan(c)
  const trees=plantings(c,clearOf(c,plan)),huts=plan.sections.flatMap(s=>s.chalets),scene=new T.Scene()
  const noise=new T.Texture(),sastrugi=new T.Texture(),field=new SnowField(scene,c,{noise,sastrugi})
  scene.updateMatrixWorld(true)
  for(const v of requests){
    const found=(v.kind==='treeRoots'?trees:huts).find(p=>Math.hypot(p.x-v.x,p.d-v.d)<.001)
    if(!found)throw Error('Reported anchor not found for '+r.name+' '+JSON.stringify(v))
    const {x,d}=found,h=found.y+(v.kind==='treeRoots'?Math.max(found.h*.044,.17):.2)
    const piece=field.sections.find(s=>d>=s.d&&d<s.d+90),mesh=piece?.g.children[0]
    ray.set(new T.Vector3(x,h+1000,-d),new T.Vector3(0,-1,0))
    const hit=mesh&&ray.intersectObject(mesh,false)[0],delta=hit?+(h-hit.point.y).toFixed(4):null
    results.push({mountain:r.mountain,route:r.route,name:r.name,kind:v.kind,x:v.x,d:v.d,reportedDeltaM:v.deltaM,actualMeshDeltaM:delta,intendedSinkM:+(h-found.y).toFixed(4),rawOriginRelativeToSnowM:hit?+(found.y-hit.point.y).toFixed(4):null,triangle:hit?.faceIndex??null,within1mm:v.deltaM===null?delta===null:delta!==null&&Math.abs(delta-v.deltaM)<=.001})
  }
  field.dispose();noise.dispose();sastrugi.dispose()
}
console.log(JSON.stringify({method:'Raycast vertically at the exact planned object into the resident indexed geometry from SnowField. Delta excludes the root/foundation intentional sink. Negative means below the top face. Generated pistes only, not a WebGL screenshot.',results},null,2))
if(results.some(r=>!r.within1mm))process.exitCode=1
