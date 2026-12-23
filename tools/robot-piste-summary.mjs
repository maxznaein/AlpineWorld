// Pipe this report to a file: node tools/robot-piste-summary.mjs first.json retry.json > summary.json
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const fmt=n=>+n.toFixed(3)
export function summarize(attempts){
  const sets=new Map(),subjects={},spikes=[],placementIssues=[],unfinishedFirst=[],forced=[],underground=[]
  let pairs=0,over16=0,over33=0,nonfinite=0,gameSeconds=0,airSamples=0
  for(const [pass,a] of attempts.entries())for(const r of a.rides){
    const key=r.mountain+':'+r.route,where={mountain:r.mountain,route:r.route,name:r.name,pass:pass+1}
    if(!sets.has(key))sets.set(key,[]);sets.get(key).push(r)
    if(!r.finished&&!pass)unfinishedFirst.push({...where,atD:r.endD,simSeconds:r.simSeconds})
    if(r.forced)forced.push({...where,count:r.forced})
    if(r.physicsUndergroundPairs)underground.push({...where,pairs:r.physicsUndergroundPairs})
    if(r.nonfinite)nonfinite++
    gameSeconds+=r.simSeconds;airSamples+=r.airSamples
    pairs+=r.cpuPair.pairs;over16+=r.cpuPair.over16_67;over33+=r.cpuPair.over33_33
    spikes.push(...r.cpuPair.worst.map(s=>({...where,...s})))
    for(const [k,v] of Object.entries({feet:r.feet,...r.scenery})){
      // Shared static scenery was already sampled on pass one: don't count it twice.
      if(pass&&k!=='feet')continue
      const o=subjects[k]??={samples:0,noTriangle:0,buried:0,floating:0,maxAboveM:0,maxBelowM:0}
      for(const q of ['samples','noTriangle','buried','floating'])o[q]+=v[q]
      for(const q of ['maxAboveM','maxBelowM'])o[q]=Math.max(o[q],v[q])
      if(v.noTriangle||v.buried||v.floating)placementIssues.push({...where,subject:k,counts:[v.noTriangle,v.buried,v.floating],examples:v.examples})
    }
  }
  const entries=[...sets],done=entries.filter(([,rows])=>rows.some(r=>r.finished)),open=done.filter(([,rows])=>rows[0].mountain==='tarnholt')
  return {uniqueRoutes:sets.size,completedRoutes:done.length,completedGeneratedPistes:done.length-open.length,completedTarnholtPistes:open.length,attempts:attempts.reduce((n,a)=>n+a.rides.length,0),firstAttemptTimeouts:unfinishedFirst,remainingIncomplete:entries.filter(([,a])=>!a.some(r=>r.finished)).map(([,a])=>({mountain:a[0].mountain,route:a[0].route,name:a[0].name})),totalSimHours:fmt(gameSeconds/3600),nonfinite,forced,physicsUndergroundPairs:underground,airSamples,subjects,placementIssues,cpuPhysicsPairs:{pairs,over16_67:over16,over33_33:over33,worst:spikes.sort((a,b)=>b.ms-a.ms).slice(0,10)},interpretation:'Attempts are sequential fixed-step CPU simulations; total simulation time includes stalls. Camera/render findings require separate browser measurements. A no-triangle at a scenic anchor outside the ribbon does not imply a hole under a rider. Examples are capped per route and category.'}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const files=process.argv.slice(2);if(!files.length)throw Error('Pass first.json then optional retry.json')
  console.log(JSON.stringify(summarize(files.map(f=>JSON.parse(readFileSync(f,'utf8')))),null,2))
}
