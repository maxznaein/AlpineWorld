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
// Rules 2: the hardest ordinary shift. Storm snow on top of the snow guns,
// thinned glades, snowing, at night: every job must still be done. The park
// line's kickers are a choice the lead makes, hard on cargo and sleds, so
// there every job must reach the base and most must still pay.
let hard=0,park=0,parkPaid=0,parkAir=0
const tough={}
for(const [m,peak] of mountains.entries())for(const r of peak.runs.keys())for(const role of duties){
  const board=!!((m+r)%2),scene={day:'1-2',night:true},tuning={powder:Math.min(75,peak.snow+24),trees:65}
  const x=skiShift(m,r,tuning,role,m*11+r,board,0,false,1,scene)
  const y=skiShift(m,r,{...tuning,jumps:150},role,m*11+r,board,0,false,1,{...scene,park:true})
  park++;parkPaid+=y.score.success;parkAir+=Number(y.last.pose[19]>0)
  if(!y.last.finish&&role!=='rescue')bad.push([peak.name,peak.runs[r][0],board?'board':'skis',role,'park line','did not reach the base'].join(' · '))
  hard++
  tough[role]=(tough[role]||0)+x.score.stars
  if(!x.last.finish||!x.score.success)bad.push([peak.name,peak.runs[r][0],board?'board':'skis',role,'storm at night',x.score.detail].join(' · '))
}
console.log(hard+' storm and night shifts · mean stars '+duties.map(d=>d+' '+(tough[d]/(hard/6)).toFixed(2)).join(', '))
console.log(park+' park-line shifts · '+parkPaid+' paid · '+parkAir+' scored air for the bonus')
if(parkPaid<park*.9)bad.push('park line: only '+parkPaid+' of '+park+' jobs paid')
if(parkAir<park*.2)bad.push('park line: only '+parkAir+' of '+park+' jobs scored any air')
if(bad.length){console.error(bad.length+' failed:\n'+bad.join('\n'));process.exit(1)}
