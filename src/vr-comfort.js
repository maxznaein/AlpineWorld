// Local-only headset preferences, separate from player saves, sessions and records.
export const vrComfortKey='aw2.vr-comfort.v1'
export const comfortDefaults=Object.freeze({seated:false,seatedHeight:1.27,vignette:'strong',snapDegrees:30,pace:'standard'})
const heights=[1.05,1.15,1.27,1.4,1.5],angles=[0,15,30,45]
const choices={seated:[false,true],seatedHeight:heights,vignette:['off','light','strong'],snapDegrees:angles,pace:['relaxed','standard']}
export function normalizeVRComfort(raw){
  const clean={...comfortDefaults}
  for(const k of Object.keys(clean))if(choices[k].includes(raw?.[k]))clean[k]=raw[k]
  return clean
}
export function vrComfortStore(getStorage=()=>globalThis.localStorage){
  let memory={...comfortDefaults},unsaved=false
  function read(){
    if(!unsaved)try{memory=normalizeVRComfort(JSON.parse(getStorage().getItem(vrComfortKey)))}catch{}
    return {...memory}
  }
  function update(patch){
    const next=read()
    for(const k of Object.keys(next))if(choices[k].includes(patch?.[k]))next[k]=patch[k]
    memory=next
    try{getStorage().setItem(vrComfortKey,JSON.stringify(next));unsaved=false}catch{unsaved=true}
    return {...next}
  }
  return {read,update,get saved(){return !unsaved}}
}
const device=vrComfortStore()
export const readVRComfort=device.read,updateVRComfort=device.update
export const comfortPersistent=()=>device.saved
export function comfortInput(key,value){
  if(key==='seated')return value==='seated'?true:value==='standing'?false:undefined
  if(key==='seatedHeight'||key==='snapDegrees'){
    if(!choices[key].some(n=>String(n)===value))return undefined
    return Number(value)
  }
  return Object.hasOwn(choices,key)&&choices[key].includes(value)?value:undefined
}
export function comfortSummary(p){
  return (p.seated?'Seated · '+p.seatedHeight.toFixed(2)+' m':'Standing · 1.64 m')+' · '+(p.snapDegrees?p.snapDegrees+'° snap':'no snap')+' · '+(p.pace==='relaxed'?'relaxed ride':'normal ride')
}
const field=(id,title,items,p,hint,locked=false)=>'<div class="d6-row"><label for="aw-vr-'+id+'">'+title+'</label><select id="aw-vr-'+id+'" data-vr-key="'+id+'" aria-describedby="aw-vr-note-'+id+'"'+(locked?' disabled':'')+'>'+items.map(([val,name])=>'<option value="'+val+'"'+(String(val)===String(p)?' selected':'')+'>'+name+'</option>').join('')+'</select><small id="aw-vr-note-'+id+'">'+hint+'</small></div>'
export function vrSetup(p){
  return '<div class="scroll d6-scroll"><p class="kicker">SUNCREST / HEADSET PRACTICE</p><p class="d7-support" data-vr-support role="status">Checking headset support…</p>'+
    '<div class="d7-profile"><span>STARTING VIEW</span><strong data-vr-summary>'+comfortSummary(p)+'</strong></div>'+
    '<div class="d6-groups"><fieldset><legend>Rider position</legend>'+
    field('seated','Posture',[['standing','Standing'],['seated','Seated']],p.seated?'seated':'standing','Choose how you will ride. The virtual horizon stays level; you can still turn or lean your head.')+
    field('seatedHeight','Seated eye height',heights.map(n=>[n,n.toFixed(2)+' m']),p.seatedHeight,'Height above the virtual snow. This never changes the scale of your real head movements.',!p.seated)+
    '</fieldset><fieldset><legend>Motion</legend>'+
    field('pace','Practice pace',[['standard','Normal descent'],['relaxed','Relaxed descent']],p.pace,'Relaxed caps the practice speed. Hold either trigger to brake.')+
    field('snapDegrees','Right-stick turning',angles.map(n=>[n,n?n+'° steps':'Physical head turns only']),p.snapDegrees,'Release the stick to centre between steps. Uses two controllers; real head turning always works.')+
    field('vignette','Peripheral shading',[['off','Off'],['light','Light'],['strong','Strong']],p.vignette,'Darkens the sides as you gain speed, not while paused.')+'</fieldset></div>'+
    '<details class="d7-help"><summary>Starting, stopping and centring</summary><p>From the solo main menu choose Enter VR. Get into your riding position facing the direction you want to ride. The practice starts paused.</p><p>Steer with the movement stick, brake with a trigger. A (X if using only a left controller) or a stick-click starts or pauses; B (left-only: Y) exits. Grip to centre your view and pause. With no grip, hold brake and click the stick. Use the headset menu to exit at any time.</p><p>Practice only: no scores, story or normal helmet-camera settings change.</p></details>'+
    '<button type="button" data-do="vr-defaults" class="glass d7-reset">Restore VR defaults</button><p class="d7-status" data-vr-status role="status" aria-live="polite"></p></div>'
}
