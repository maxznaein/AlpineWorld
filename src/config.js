// Only these bounded fields can be tuned in the shared workspace. The same
// schema runs in the Worker, the offline editor and the playable client.
export const fields = {
  powder: {label:'Fresh snow', min:0, max:75, step:1, unit:' cm', note:'Deeper powder adds drag and lifts larger plumes.'},
  trees: {label:'Tree density', min:25, max:175, step:5, unit:'%', note:'Changes the number of trees along the trail.'},
  pitch: {label:'Slope', min:80, max:125, step:5, unit:'%', note:'Changes the vertical drop and speed.'},
  bends: {label:'Trail bends', min:55, max:135, step:5, unit:'%', note:'Sets how much the trail meanders.'},
  jumps: {label:'Jump height', min:0, max:150, step:5, unit:'%', note:'Sets the height of snow rollers and park jumps.'},
  moguls: {label:'Mogul height', min:40, max:135, step:5, unit:'%', note:'Sets the height of the staggered bumps on mogul runs.'},
  gates: {label:'Gate width', min:70, max:130, step:5, unit:'%', note:'Sets the width between the race flags.'}
}
export function validValue(field,value){
  if(!Object.hasOwn(fields,field))return false
  const f=fields[field]
  return Number.isInteger(value)&&value>=f.min&&value<=f.max&&(value-f.min)%f.step===0
}
export const defaults=m=>({powder:m.snow,trees:100,pitch:100,bends:100,jumps:100,moguls:100,gates:100})
export function settingsFor(m,patch={}){
  const result=defaults(m)
  for(const key in result)if(validValue(key,patch?.[key]))result[key]=patch[key]
  return result
}
export const courseKey=(n,r)=>n+'-'+r
// Shared multiplayer/Studio catalogue: the original nine mountains and five
// routes per mountain. The local atlas can include additional mountains.
export const peakCount=9, routeCount=5
export const validCourse=k=>typeof k==='string'&&/^[0-8]-[0-4]$/.test(k)
export const modes={race:'Time trial',slalom:'Slalom',downhill:'Downhill',cross:'Cross',glade:'Tree run',bumps:'Moguls',park:'Snow park',free:'Free ride'}
// Set to '1' once the main story is won. Free roam reads it; nothing else does.
export const roamKey='alpineworld.roam.v1'

// Short friend codes: clear this address to show only the manual invite exchange.
// No request is made until a player chooses Host or Join.
export const friendMeetingAddress='wss://0.peerjs.com:443/peerjs'
