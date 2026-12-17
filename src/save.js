import {colors,defaultSkier,defaultBoard} from './rider.js'
import {modes,peakCount,routeCount} from './config.js'
import {parseDay} from './day.js'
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
  return look
}
export function loadPrefs(){
  const s=read('settings',{}),def={
    quality:'high',camera:'follow',sound:true,controls:true,snow:true,assist:true,ghost:true,learn:true,auto:true,lefty:false,tilt:false,skis:false,
    calm:matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  for(const k in def)if(typeof def[k]==='boolean'&&typeof s[k]==='boolean')def[k]=s[k]
  // Story conversations play as cut scenes unless switched off (cutscene.js).
  def.scenes=s.scenes!==false
  if(['high','ultra','eco'].includes(s.quality))def.quality=s.quality
  // Where automatic graphics settled last time on this device.
  if(Number.isInteger(s.rung)&&s.rung>=1&&s.rung<=5)def.rung=s.rung
  if(['eyes','wide','follow'].includes(s.camera))def.camera=s.camera
  return def
}
export function loadPlayer(){
  const data=read('player',{})
  return {
    board:!!data.board,
    n:Number.isInteger(data.n)&&data.n>=0&&data.n<peakCount?data.n:0,
    r:Number.isInteger(data.r)&&data.r>=0&&data.r<routeCount?data.r:0,
    mode:Object.hasOwn(modes,data.mode)?data.mode:'race',
    // The chosen hour and sky, or '' for each mountain's own conditions.
    day:parseDay(data.day)?data.day:'',
    looks:[loadLook(false),loadLook(true)],prefs:loadPrefs()
  }
}
export function savePlayer({n,r,mode,board,day,looks,prefs}){
  return write('player',{n,r,mode,board,day:day||''})&&write('settings',prefs)&&write('skier',looks[0])&&write('board',looks[1])
}
export const recordKey=(c,mode,player)=>['best',c.m.id,c.route,mode,+player.board,+player.prefs.assist,...Object.values(c.tuning),...(c.dayKey?['day'+c.dayKey]:[])].join('.')
