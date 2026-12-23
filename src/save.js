import {readAccessPrefs} from './access-settings.js'
import {validTrace} from './goals.js'
import {colors,defaultSkier,defaultBoard} from './rider.js'
import {pick} from './looks.js'
import {modes} from './config.js'
import {parseDay} from './day.js'
import {runCount} from './trails.js'
export const read=(key,backup=null)=>{
  try{return JSON.parse(localStorage.getItem('aw2.'+key))??backup}catch{return backup}
}
export const drop=key=>{try{localStorage.removeItem('aw2.'+key)}catch{}}
export const write=(key,value)=>{
  try{localStorage.setItem('aw2.'+key,JSON.stringify(value));return true}catch{return false}
}
function loadLook(board){
  const look={...(board?defaultBoard:defaultSkier)},cached=read(board?'board':'skier')
  for(const k of Object.keys(look))if(Number.isInteger(cached?.[k])&&colors[k][cached[k]])look[k]=cached[k]
  return pick(look,cached)
}
export function loadPrefs(){
  const s=read('settings',{}),def={
    fps:false,quality:'high',camera:'follow',sound:true,controls:true,snow:true,assist:false,ghost:true,learn:true,auto:true,lefty:false,tilt:false,skis:false,
    calm:matchMedia('(prefers-reduced-motion: reduce)').matches,
    trickassist:false,rumble:true,lastLine:true,
    // Split from the assist in 2.9: no bank or ice falls, lenient lift
    // boarding, and quick recovery after a fall (crash.js).
    gentle:true,boardhelp:true,quickup:false,v29:true
  }
  for(const k in def)if(typeof def[k]==='boolean'&&typeof s[k]==='boolean')def[k]=s[k]
  // Steering is manual from 2.9. Once, for a player from before: the assist
  // goes off, falls and boarding stay as the assist had them, and main.js
  // says so (prefs.told). Nothing else saved changes.
  if(s&&typeof s==='object'&&Object.keys(s).length&&s.v29!==true){
    const was=s.assist!==false
    Object.assign(def,{assist:false,gentle:was,boardhelp:was,v29:true})
    Object.defineProperty(def,'told',{value:true})
    write('settings',{...s,assist:false,gentle:was,boardhelp:was,v29:true})
  }
  // Story conversations play as cut scenes unless switched off (cutscene.js).
  def.scenes=s.scenes!==false
  if(['high','medium','ultra','eco'].includes(s.quality))def.quality=s.quality
  // Where automatic graphics settled last time on this device.
  if(Number.isInteger(s.rung)&&s.rung>=1&&s.rung<=5)def.rung=s.rung
  if(['eyes','wide','follow'].includes(s.camera))def.camera=s.camera
  def.volume=Number.isFinite(s.volume)?Math.max(0,Math.min(1,s.volume)):1
  return Object.assign(def,readAccessPrefs(s))
}
export function loadPlayer(){
  const data=read('player',{})
  const n=Number.isInteger(data.n)&&data.n>=0&&runCount(data.n)>0?data.n:0
  return {
    board:!!data.board,
    n,
    // Routes from 5 on are solo runs (trails.js `all`): kept, though not in config's routeCount.
    r:Number.isInteger(data.r)&&data.r>=0&&data.r<runCount(n)?data.r:0,
    mode:Object.hasOwn(modes,data.mode)?data.mode:'race',
    // The chosen hour and sky, or '' for each mountain's own conditions.
    day:parseDay(data.day)?data.day:'',
    looks:[loadLook(false),loadLook(true)],prefs:loadPrefs()
  }
}
export function savePlayer({n,r,mode,board,day,looks,prefs}){
  return write('player',{n,r,mode,board,day:day||''})&&write('settings',{...read('settings',{}),...prefs})&&write('skier',looks[0])&&write('board',looks[1])
}
// Which shape of a run a course is: 1 for the lines up to 2.9, 2 once the
// runs were reshaped (trails.js sets c.line). Bests on a later line get
// their own key, ending .l2, so the ones from before are never written again.
// A run's line: 2.9 is line 1. A course says its line, and a 2.10 park
// (one with a feature layout) is a new line even before the runs are reshaped.
export const lineOf=c=>Number.isInteger(c?.line)?Math.max(1,c.line):c?.layout?2:1
// Park points scored with Trick assist are kept apart (.trick, before the
// line, on line 2 keys only, so no key from before changes).
export const recordKey=(c,mode,player)=>['best',c.m.id,c.route,mode,+player.board,+player.prefs.assist,...Object.values(c.tuning),...(c.dayKey?['day'+c.dayKey]:[]),...(mode==='park'&&lineOf(c)>1&&player.prefs.trickassist?['trick']:[]),...(lineOf(c)>1?['l'+lineOf(c)]:[])].join('.')

// Independent from timed ghosts and best records. One atomic write, so a
// full storage quota leaves the previous runs and every other save intact.
export const lastLineStore='free.last-line.v1',lastLineLimit=6
export const lastLineKey=(c,board)=>c?.mode==='free'&&!c.park&&c.m?.id&&Number.isInteger(c.route)
  ?JSON.stringify([c.m.id,c.route,!!board,lineOf(c),c.dayKey||'',Object.entries(c.tuning||{}).sort()]):null
function lastLines(get){
  try{
    const rows=get(lastLineStore,[])
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.key==='string'&&validTrace(r.trace)).slice(0,lastLineLimit):[]
  }catch{return []}
}
export function loadLastLine(key,get=read){
  return key?lastLines(get).find(r=>r.key===key)?.trace??null:null
}
export function keepLastLine(key,trace,get=read,set=write){
  if(!key||!validTrace(trace))return false
  try{return set(lastLineStore,[{key,trace},...lastLines(get).filter(r=>r.key!==key)].slice(0,lastLineLimit))!==false}catch{return false}
}
