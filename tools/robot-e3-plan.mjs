// Compare the live generated mountains from two actual source trees. No baked fixtures.
// Usage: node tools/robot-e3-plan.mjs /path/to/frozen-E2/AlpineWorld [candidate root]
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
const file=fileURLToPath(import.meta.url)
const args=process.argv.slice(2)
if(args[0]!=='--one'){
  if(!args[0])throw Error('Provide frozen E2 checkout path')
  const out={}
  for(const m of ['firnhallow','tarnholt']){
    const pair=[args[0],args[1]||'.'].map((dir,i)=>{
      const run=spawnSync(process.execPath,[file,'--one',dir,m,i?'candidate':'baseline'],{encoding:'utf8'})
      if(run.status!==0)throw Error(run.stderr||('child exit '+run.status))
      return JSON.parse(run.stdout)
    })
    assert.deepEqual(pair[1].data,pair[0].data,m+' changed')
    out[m]={hashes:pair[0].data,baseline:pair[0].timing,candidate:pair[1].timing}
  }
  console.log(JSON.stringify(out,null,2))
}else{
  const [,root,name,mode]=args,imp=p=>import(pathToFileURL(resolve(root,'src',p)))
  const {shape}=await imp('solids.js'),hash=()=>createHash('sha256')
  const digest=list=>{const h=hash();for(const o of list)h.update(JSON.stringify(o)+'\n');return h.digest('hex')}
  const now=()=>performance.now(),t0=now()
  const {openMountains}=await imp('open-firnhallow.js'),map=openMountains.find(m=>m.id===name)
  const imported=now(),colliders=[],capture=p=>{const o=shape(p);colliders.push(o);return o}
  const chunks={},began=now()
  if(mode==='candidate'){
    let iter=map.prepareOpen(capture),i=0
    // Cancel in survey, forest and collider phases, then resume through a new
    // reader. Also interleave two live readers; neither may reset the RNG.
    const interrupted=new Set()
    for(;;){
      const a=now(),it=iter.next(),b=now();if(it.done)break
      const o=chunks[it.value]??={count:0,cpuMs:0,maxMs:0}
      o.count++;o.cpuMs+=b-a;o.maxMs=Math.max(o.maxMs,b-a)
      if(!interrupted.has(it.value)){interrupted.add(it.value);iter.return();iter=map.prepareOpen(capture)}
      if(++i===7){const other=map.prepareOpen(capture);other.next();other.return()}
    }
    assert.equal(map.prepareOpen(capture).next().done,true)
  }
  const c=map.openCourse({hour:2,sky:0},capture),done=now(),p=c.plan()
  // Hash all plan lists in order, including original Float64 grid bits.
  const lines=hash()
  for(const q of c.lines){
    for(const k of ['cx','m','y','tilt'])lines.update(Buffer.from(q[k].buffer,q[k].byteOffset,q[k].byteLength))
    lines.update(JSON.stringify(q.legs.map(l=>[l.lo,l.hi])))
  }
  const plan=Object.fromEntries(Object.entries(p).map(([k,v])=>[k,digest(k==='arches'?v.map(a=>({...a,q:a.q.n})):v)]))
  // Capture full shape callback input order, exact tops and footprints, plus
  // sorted active collider windows all along the mountain, on and off piste.
  const windows=hash(),sample=hash(),double=Buffer.allocUnsafe(8)
  for(let d=-17;d<=c.length+301;d+=23)for(let x=-c.map.wide-30;x<c.map.wide+30;x+=43){
    c.follow({x,d,time:d+27});windows.update(JSON.stringify(c.solids.map(o=>[o.kind,o.x,o.d,o.top]))+'\n')
    const n=c.nearest(x,d),s=c.surface(x,d)
    for(const v of [c.heightAt(x,d),c.terrain(x,d),c.canopy(x,d),n.q?.n||0,n.own,n.next,n.edge,n.half,n.hard,...Object.values(s)]){double.writeDoubleLE(v);sample.update(double)}
  }
  if(mode==='candidate'){
    // The optional renderer-only cache must not affect serialization or return
    // an approximation to the mountain, even below sparsely planted trees.
    for(const t of p.trees){assert.equal(t.terrainY,c.terrain(t.x,t.d));assert.ok(!Object.keys(t).includes('terrainY'))}
  }
  console.log(JSON.stringify({data:{pistes:c.lines.length,trees:p.trees.length,colliders:colliders.length,lines:lines.digest('hex'),plan,shapes:digest(colliders),windows:windows.digest('hex'),samples:sample.digest('hex')},timing:{moduleMs:imported-t0,openCpuWallMs:done-began,chunks}}))
}
