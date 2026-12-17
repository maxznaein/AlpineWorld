// Every piste, both sports and all six co-op jobs, worked by the scripted
// riders through the same packets and checks the room service applies.
import {mountains} from '../src/trails.js'
import {duties} from '../src/resort.js'
import {skiShift} from './resort-pilot.js'
let n=0,bad=[]
const stars={}
for(const [m,peak] of mountains.entries())for(const r of peak.runs.keys())for(const board of [false,true])for(const role of duties){
  const x=skiShift(m,r,{},role,m*7+r,board)
  n++
  stars[role]=(stars[role]||0)+x.score.stars
  if(!x.last.finish||!x.score.success)bad.push([peak.name,peak.runs[r][0],board?'board':'skis',role,x.score.detail].join(' · '))
}
console.log(n+' shifts · mean stars '+duties.map(d=>d+' '+(stars[d]/(n/6)).toFixed(2)).join(', '))
if(bad.length){console.error(bad.length+' failed:\n'+bad.join('\n'));process.exit(1)}
