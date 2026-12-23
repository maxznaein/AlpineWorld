import {clamp,mix} from './trails.js'
export const maxRiders=6
export const activeMs=28000
export const pulseMs=265
// 4: this build's poses and co-op job reports. 2 was the 2.1 game, 3 the separate 2.5 edition.
export const protocol=4
export const roomCode=s=>String(s||'').trim().toUpperCase()
export const validCode=s=>typeof s==='string'&&/^[A-HJ-NP-Z2-9]{6}$/.test(s)
// The service takes headings within ±1.2 rad (validPose). A rider turned further
// across the hill, or walking to a ski, is sent at that limit.
export const encodeState=r=>[
  r.time,r.x,r.d,r.y,Math.max(-1.2,Math.min(1.2,r.yaw||0)),r.speed,r.edge,r.lean,r.pitch,r.bank,r.spin,+r.switch,r.brake,r.tuck,r.land,
  r.jump,r.skid,r.index,r.passes,r.points,r.press,r.gaze,r.bump,r.air,r.carve
].map(v=>Math.round((v||0)*1000)/1000)
export const poseFields=['time','x','d','y','yaw','speed','edge','lean','pitch','bank','spin','switch','brake','tuck','land','jump','skid','index','passes','points','press','gaze','bump','air','carve']
export const decodeState=values=>Object.fromEntries(poseFields.map((name,i)=>[name,values[i]]))
export function validPose(p,length){
  if(!Array.isArray(p)||p.length!==poseFields.length||!p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6))return false
  return p[0]>=0&&p[0]<3600&&Math.abs(p[1])<120&&p[2]>=0&&p[2]<=length+1&&Math.abs(p[3])<2000&&
    Math.abs(p[4])<=1.2&&p[5]>=0&&p[5]<=43.001&&p[18]>=0&&p[18]<=p[17]&&p[19]>=0
}
// What a rider plays on the phone's speaker: a song of the game by its number
// (phone-music.js has the list, a test holds the two together), or null for
// off. An older page sends nothing, which is off.
export const songs=12
export const validSong=s=>s==null||Number.isInteger(s)&&s>=0&&s<songs
export const gearKeys=['jacket','pants','helmet','goggles','deck','pack']
export function gearFor(player){
  return {board:player.board,look:{...player.looks[+player.board]}}
}
export function ranking(room){
  const mode=room.course.mode
  const points=e=>e.result?.points??e.pose?.[19]??0
  const distance=e=>e.pose?.[2]||0
  return [...room.players].sort((a,b)=>{
    if(mode==='park'&&points(a)!==points(b))return points(b)-points(a)
    if(a.result&&b.result)return a.result.time-b.result.time
    if(a.result||b.result)return a.result?-1:1
    return distance(b)-distance(a)
  })
}
// Interpolate between received samples. Dead reckon briefly only if the
// next one is late. After a network gap, keep the last safe location.
// Each rider keeps their own lane on the start line until movement arrives.
export function startOffset(room,slot=room.self){
  const index=room.players.findIndex(p=>p.slot===slot)
  return index<0?0:(index-(room.players.length-1)/2)*1.38
}
export function samplePose(samples,at,course){
  if(!samples.length)return null
  const newest=samples[samples.length-1]
  let a=newest,b=newest
  for(let i=0;i<samples.length;i++)if(samples[i].time>=at){b=samples[i];a=samples[Math.max(0,i-1)];break}
  const k=clamp((at-a.time)/(b.time-a.time||1))
  const out={}
  for(const key of poseFields)out[key]=mix(a[key],b[key],k)
  out.switch=k<.5?!!a.switch:!!b.switch
  if(a.switch!==b.switch||Math.abs(a.spin-b.spin)>Math.PI*.9){
    const angle=a.spin+Math.PI*a.switch
    const delta=b.spin+Math.PI*b.switch-angle
    out.spin=angle+k*Math.atan2(Math.sin(delta),Math.cos(delta))-Math.PI*out.switch
  }
  if(at>newest.time){
    const extra=clamp(at-newest.time,0,.35)
    out.x+=Math.sin(out.yaw)*out.speed*extra
    out.d=Math.min(course.length,out.d+Math.cos(out.yaw)*out.speed*extra)
  }
  out.ground=course.heightAt(out.x,out.d)
  out.y=out.ground+out.jump
  out.contact=out.jump<.035
  return out
}
