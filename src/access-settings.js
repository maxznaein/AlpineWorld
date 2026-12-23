// Display and control preferences share the original device-local save; never store device or sensor readings.
import {controlChoices,controlDefaults} from './control-profile.js'
const names={
 keyLayout:{classic:'WASD + arrows',numpad:'Number pad + arrows'},padLayout:{classic:'South jumps · East brakes',swap:'East jumps · South brakes'},
 padZone:{normal:'Standard · 22%',fine:'Small · 12%',wide:'Wide · 32%'},
 touchResponse:{normal:'Standard',gentle:'Gentle',quick:'Quick'},tiltResponse:{normal:'Standard · 24°',gentle:'Gentle · 34°',quick:'Quick · 16°'},
 textSize:{standard:'Standard',large:'Large',largest:'Largest'},mapClarity:{off:'Standard colours',on:'Shapes, lines & labels'},
 controls:{on:'Show controls',off:'Hide controls'},skis:{off:'One steering pad',on:'Two ski columns'},lefty:{off:'Standard',on:'Left-handed'},
 tilt:{off:'Off',on:'On'}
}
const binary=new Set(['controls','skis','lefty','tilt','mapClarity'])
export const accessDefaults=Object.freeze({...controlDefaults,textSize:'standard',mapClarity:false})
export function readAccessPrefs(saved={}){
 const p={...accessDefaults}
 for(const [k,v] of Object.entries(controlChoices))if(v.includes(saved?.[k]))p[k]=saved[k]
 if(Object.hasOwn(names.textSize,saved?.textSize))p.textSize=saved.textSize
 p.mapClarity=saved?.mapClarity===true
 return p
}
export function accessValue(key,raw,seat=false){
 if(!Object.hasOwn(names,key)||!Object.hasOwn(names[key],raw)||seat&&['keyLayout','tilt'].includes(key))return undefined
 return binary.has(key)?raw==='on':raw
}
export function applyAccess(el,p){
 const val=Object.hasOwn(names.textSize,p.textSize)?p.textSize:'standard',style=p.mapClarity===true?'symbols':'standard'
 if(el.dataset.textSize!==val)el.dataset.textSize=val
 if(el.dataset.mapClarity!==style)el.dataset.mapClarity=style
}
export function accessForm(p){
 const row=(k,label,hint='')=>{
  const val=binary.has(k)?(p[k]?'on':'off'):(p[k]??accessDefaults[k]),locked=p.localSeat&&['keyLayout','tilt'].includes(k)
  return '<div class="d6-row"><label for="aw-access-'+k+'">'+label+'</label><select data-access-key="'+k+'" id="aw-access-'+k+'"'+(hint?' aria-describedby="aw-hint-'+k+'"':'')+(locked?' disabled':'')+'>'+Object.entries(names[k]).map(([v,n])=>'<option value="'+v+'"'+(val===v?' selected':'')+'>'+n+'</option>').join('')+'</select>'+(hint?'<small id="aw-hint-'+k+'">'+hint+'</small>':'')+'</div>'
 }
 const group=(title,rows)=>'<fieldset><legend>'+title+'</legend>'+rows+'</fieldset>'
 return '<div class="scroll d6-scroll"><p class="d6-intro">Choose how you read the mountain and steer on it.</p><div class="d6-groups">'+
 group('Reading the mountain',row('textSize','Text size','Enlarges menus, instructions and ride readouts.')+row('mapClarity','Map markings','Follow a shape and a line pattern instead of a colour. Open the map key for their names.'))+
 group('Keyboard',row('keyLayout','Riding keys',p.localSeat?'Side-by-side uses fixed keys for each seat.':'Arrows work in both layouts. On the number pad, 4 and 6 steer, 8 tucks, 2 or 5 brakes, and 0 jumps. Space also jumps.'))+
 group('Controller',row('padLayout','Face buttons','South is the bottom face button; East is the right one. Triggers and directional pad stay the same.')+row('padZone','Stick dead zone','Choose Wide if your stick drifts; Small responds to a lighter movement.'))+
 group('Touch',row('controls','On-screen controls')+row('lefty','Handedness','Left-handed swaps the single steering pad and action buttons.')+row('skis','Steering layout')+row('touchResponse','Steering response','Gentle makes small swipes turn less; full turns are still available.'))+
 group('Tilt',row('tilt','Tilt to steer',p.localSeat?'Tilt is off in side-by-side.':'Optional. If your device asks, allow motion to steer. Sensor readings stay on this device and are not saved.')+row('tiltResponse','Full turn angle')+'<button type="button" class="glass d6-center" data-do="access-recenter"'+(p.tilt?'':' disabled')+'>Recenter tilt</button><small>Hold your device in a comfortable position as you return to the slope.</small><span role="status" class="d6-status"></span>')+
 '</div></div>'
}
