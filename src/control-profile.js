// Riding controls only. No menu shortcuts, sensor samples or device identifiers are stored.
// The first choice in each row is the unmodified v64 behaviour.
export const controlChoices=Object.freeze(Object.fromEntries(Object.entries({
  keyLayout:['classic','numpad'],padLayout:['classic','swap'],padZone:['normal','fine','wide'],
  touchResponse:['normal','gentle','quick'],tiltResponse:['normal','gentle','quick']
}).map(([key,choices])=>[key,Object.freeze(choices)])))
export const controlDefaults=Object.freeze(Object.fromEntries(Object.entries(controlChoices).map(([key,choices])=>[key,choices[0]])))
const arrows={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'brake',ArrowUp:'tuck',Space:'jump'}
const classic=Object.freeze({...arrows,KeyA:'left',KeyD:'right',KeyW:'tuck',KeyS:'brake'})
const numpad=Object.freeze({...arrows,Numpad4:'left',Numpad6:'right',Numpad8:'tuck',Numpad2:'brake',Numpad5:'brake',Numpad0:'jump'})
export const rideKeys=p=>p?.keyLayout==='numpad'?numpad:classic
export const padDeadzone=p=>p?.padZone==='fine'?.12:p?.padZone==='wide'?.32:.22
export const fullTilt=p=>p?.tiltResponse==='gentle'?34:p?.tiltResponse==='quick'?16:24
// Change the curve, not the end points: a small swipe remains fine control and a full turn is always reachable.
export function touchTurn(x,p){
  if(!x||Math.abs(x)>=1)return x
  const power=p?.touchResponse==='gentle'?1.45:p?.touchResponse==='quick'?.72:1
  return power===1?x:Math.sign(x)*Math.abs(x)**power
}
