// Only for direct, page-hosted rooms. Workspace race protocol and solo saves
// retain their original mountain/piste catalogue and signature snow.
import {mountains,makeCourse} from './trails.js'
import {modes,settingsFor} from './config.js'
import {dayKey,parseDay} from './day.js'

import {expansion2,firstSoloExpansionRoute} from './expansion-2.js'
import {friendMountain,courseMountain} from './friend-mountains.js'
import {validPose} from './race-protocol.js'
import {contact} from './solids.js'
import {baseRunout} from './roam.js'
export function friendPose(p,c){
 if(!c.open)return validPose(p,c.length)
 const map=courseMountain(c)
 if(!map||!Array.isArray(p)||!Number.isFinite(p[1])||Math.abs(p[1])>map.wide+2||!Number.isFinite(p[0])||p[0]<0||p[0]>=1e6)return false
 const a=p.slice();a[1]=a[0]=0;return validPose(a,c.length+baseRunout)
}
const expandedAtlas=new Set(expansion2.map(({mountain})=>mountain))

export const friendPiste=(n,r,matched=false)=>Number.isInteger(n)&&Number.isInteger(r)&&n>=0&&r>=0&&n<mountains.length&&r<mountains[n].all.length&&(matched||!expandedAtlas.has(mountains[n])||r<firstSoloExpansionRoute)
export const friendDay=k=>k===''||typeof k==='string'&&k.length<=4&&!!parseDay(k)&&dayKey(parseDay(k))===k
export function privateCourse(raw,matched=false){
  if(raw?.open!==undefined){
    const map=friendMountain(raw.open)
    if(!matched||!map||raw.n!==0||raw.r!==0||raw.mode!=='free'||!friendDay(raw.day??''))throw Object.assign(Error('Choose Tarnholt or Firnhallow in a matching friend room.'),{tag:'invalid'})
    return {open:map.id,n:0,r:0,mode:'free',day:raw.day??'',tuning:settingsFor(map),length:map.length,gates:0}
  }
  if(!raw||!friendPiste(raw.n,raw.r,matched)||typeof raw.mode!=='string'||!Object.hasOwn(modes,raw.mode)||!friendDay(raw.day??''))throw Object.assign(Error('Choose a mountain, piste and forecast from this game.'),{tag:'invalid'})
  const {n,r,mode}=raw,day=raw.day??'',tuning=settingsFor(mountains[n],raw.tuning),c=makeCourse(n,r,tuning,mode,parseDay(day))
  return {n,r,mode,tuning,length:c.length,gates:c.gates.length,day}
}
export const canChooseNext=r=>!!r?.host&&(!r.starts||r.course?.open||r.players.filter(p=>p.active).every(p=>!!p.result))
export const catchups=(r,selfD)=>!r?.starts||r.course.mode!=='free'||r.players.find(p=>p.slot===r.self)?.result?[]:
  r.players.filter(p=>p.active&&!p.result&&p.slot!==r.self&&p.pose&&(r.course.open?Math.hypot(p.pose[1]-(r.players.find(me=>me.slot===r.self)?.pose?.[1]??0),p.pose[2]-selfD)>8:p.pose[2]>=selfD+35&&p.pose[2]<r.course.length-4))
// Build the landing from this game's terrain. Never copy a peer's altitude,
// momentum, trick state, clock or score. Restart stationary inside the piste.
// Re-centre the local collision window before choosing a safe piece of snow.
// Try either side and a little upslope; do not materialise inside a trunk/hut.
export function openLanding(c,x,d){
 const map=courseMountain(c);if(!map)return null
 const {wide}=map
 c.follow?.({x,d,time:1})
 for(const [dx,dd] of [[0,0],[1.5,0],[-1.5,0],[0,-2],[3,-2],[-3,-2],[0,-5],[5,-4],[-5,-4],[8,-8],[-8,-8]]){
   const X=Math.max(1-wide,Math.min(wide-1,x+dx)),D=Math.max(0,Math.min(c.length+baseRunout,d+dd))
   if(!c.solids?.some(o=>Math.abs(X-o.x)<=o.R+1&&Math.abs(D-o.d)<=o.R+1&&contact(o,X,D,.7)))
     return {x:X,d:D,y:c.heightAt(X,D)}
 }
 return null
}
export function catchupPoint(c,pose){
  if(c.open){
    const map=courseMountain(c);if(!map)return null
    const {wide}=map
    const d=Math.max(0,Math.min(c.length-1,pose[2]-1)),x=Math.max(-wide+1,Math.min(wide-1,pose[1]+(pose[1]>0?-1.8:1.8)))
    return {d,x,y:c.heightAt(x,d)}
  }
  const d=Math.min(c.length-4,Math.max(0,pose[2]-2)),mid=c.center(d),half=Math.max(0,c.half(d)-1.4),x=Math.max(mid-half,Math.min(mid+half,pose[1]+(pose[1]>mid?-1.6:1.6)))
  return {d,x,y:c.heightAt(x,d)}
}
