// D8. A portable, local practice line. The file has only the public course
// configuration, race-relevant settings, official time and five integer channels
// per 10 Hz sample; never read/write account, room, profile or legacy PB data.
import {fields,validValue} from './config.js'
import {mountains,timed,makeCourse} from './trails.js'
import {parseDay} from './day.js'
import {lineVersion} from './identity.js'
import {validTrace} from './goals.js'
import {penalty} from './physics.js'

const format='alpineworld.friend-ghost', version=1
export const maxGhostBytes=384*1024, ownLimit=6
const ownKey='friend-ghost.own.v1', importKey='friend-ghost.import.v1', ownChars=640*1024
const keys=Object.keys(fields), kinds=['race','slalom','downhill','cross','glade','bumps']
const flags=['board','assist','gentle','quickup','learn']
const specKeys=['mountain','peak','route','mode','line','seed','length','tuning','day',...flags,'tech']
const exact=(a,ks)=>a!==null&&typeof a==='object'&&!Array.isArray(a)&&
  Object.keys(a).length===ks.length&&ks.every(k=>Object.hasOwn(a,k))
const within=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max
function normalize(s){
  if(!exact(s,specKeys)||!within(s.mountain,0,mountains.length-1))return null
  const m=mountains[s.mountain]
  if(!within(s.route,0,m.all.length-1)||s.peak!==m.id||s.length!==m.all[s.route][1]||
    !kinds.includes(s.mode)||s.line!==lineVersion||s.seed!==m.seed+123*s.route||
    !(s.day===''||typeof s.day==='string'&&s.day.length<=4&&parseDay(s.day))||
    !flags.every(k=>typeof s[k]==='boolean')||!within(s.tech,0,4)||(!s.learn&&s.tech!==4)||
    !exact(s.tuning,keys)||!keys.every(k=>validValue(k,s.tuning[k])))return null
  return {mountain:s.mountain,peak:s.peak,route:s.route,mode:s.mode,line:s.line,seed:s.seed,length:s.length,
    tuning:Object.fromEntries(keys.map(k=>[k,s.tuning[k]])),day:s.day,board:s.board,assist:s.assist,
    gentle:s.gentle,quickup:s.quickup,learn:s.learn,tech:s.tech}
}
export function makeGhostSpec(c,p,tech){
  if(!c||!p?.prefs||c.open||c.park||c.m?.dark)return null
  const {board,prefs:{assist,gentle,quickup,learn}}=p
  return normalize({mountain:c.mountain,peak:c.m?.id,route:c.route,mode:c.mode,line:c.line,seed:c.seed,
    length:c.length,tuning:c.tuning,day:c.dayKey??'',board,assist,gentle,quickup,learn,tech:tech??(!learn?4:null)})
}
export function sameGhostSpec(a,b){
  const left=normalize(a),right=normalize(b)
  return !!left&&!!right&&JSON.stringify(left)===JSON.stringify(right)
}
export function buildFriendGhost(spec,result,trace){
  spec=normalize(spec)
  if(!spec||!Number.isFinite(result)||result<=0||!validTrace(trace))return null
  // At 10 Hz the finish is at most one sample beyond the last stored point;
  // the official time additionally includes 2s per missed gate. The 43 m/s
  // cap allows ~4.3m between samples. Keep modest leeway for collisions.
  const finish=spec.length*100, first=trace[0],last=trace[trace.length-1]
  if(Math.abs(first[0])>100||Math.abs(first[1])>100||Math.abs(last[1]-finish)>600)return null
  const raw=(trace.length-1)/10, misses=Math.round((result-raw)/penalty), slack=result-raw-penalty*misses
  if(misses<0||misses>(timed(spec.mode)?Math.ceil(spec.length/20):0)||slack<-.012||slack>.112)return null
  let prev=null
  for(const row of trace){
    const [x,d,y,yaw,edge]=row
    if(!row.every(Number.isSafeInteger)||Math.abs(x)>100000||d< -100||d>finish+600||
      Math.abs(y)>(spec.length*2+120)*100||Math.abs(yaw)>700||Math.abs(edge)>300)return null
    // A genuine stuck-rider reposition may snap back up to 18m and laterally
    // to the centreline. It is not equivalent to a jump forward down the run.
    if(prev&&(d-prev[1]>800||d-prev[1]<-2100||Math.abs(x-prev[0])>9000||Math.abs(y-prev[2])>9000))return null
    prev=row
  }
  return {format,version,spec,result,trace}
}
function validate(g){
  return exact(g,['format','version','spec','result','trace'])&&g.format===format&&g.version===version
    ?buildFriendGhost(g.spec,g.result,g.trace):null
}
export function parseFriendGhost(text){
  // The canonical file is ASCII. Limit both UTF-16 input length and actual
  // file bytes (before loading at the UI boundary as well as here).
  if(typeof text!=='string'||text.length>maxGhostBytes||new TextEncoder().encode(text).length>maxGhostBytes)return null
  try{
    const g=validate(JSON.parse(text));if(!g)return null
    // Rebuild only at the untrusted file boundary, never per frame. Check the
    // whole line against this actual course, not merely global numeric ranges.
    const s=g.spec,c=makeCourse(s.mountain,s.route,s.tuning,s.mode,parseDay(s.day),s.line)
    if(Math.round((g.result-(g.trace.length-1)/10)/penalty)>c.gates.length)return null
    for(const row of g.trace){
      const x=row[0]/100,d=row[1]/100,y=row[2]/100,ground=c.heightAt(x,d)
      if(Math.abs(x-c.center(d))>c.half(d)+12||y<ground-3||y>ground+65)return null
    }
    return g
  }catch{return null}
}
export function listOwnGhosts(get){
  try{
    const rows=get(ownKey,[])
    return Array.isArray(rows)?rows.slice(0,ownLimit).map(validate).filter(Boolean):[]
  }catch{return []}
}
export function keepOwnGhost(g,get,set){
  g=validate(g);if(!g)return false
  try{
    const rows=listOwnGhosts(get),same=rows.find(r=>sameGhostSpec(g.spec,r.spec))
    if(same&&same.result<=g.result)return false
    const next=[g,...rows.filter(r=>!sameGhostSpec(g.spec,r.spec))].slice(0,ownLimit)
    while(next.length>1&&JSON.stringify(next).length>ownChars)next.pop()
    return set(ownKey,next)!==false
  }catch{return false}
}
export function loadImportedGhost(get){try{return validate(get(importKey,null))}catch{return null}}
export function keepImportedGhost(g,set){try{const v=validate(g);return !!v&&set(importKey,v)!==false}catch{return false}}
export function clearImportedGhost(remove){try{return remove(importKey)!==false}catch{return false}}
