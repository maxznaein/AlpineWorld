// The hour and the weather of a day on the mountain, and what they do to
// the snow. Pure: no DOM, no Three.js, the same on the server and in tests.
//
// With no day chosen every mountain keeps its own signature conditions,
// exactly as before, and that is what rooms and old records use.
const {min,max,round,floor}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)}
const mix=(a,b,k)=>a+(b-a)*k

// Sky top, horizon, mist, sky fill, reflected fill, direct light, haze, sun,
// azimuth, altitude, diffuse and directional intensities, forest exposure.
// Sets 2 and 4 are the sunset and sunrise mountains: a warm band on the
// horizon under a blue sky, gold light and blue shade.
export const lights=[
  ['#034486','#bbdbfc','#a0bfdf','#bbd7ff','#d0e3ff','#fff2d9',.0068,'#fff5cf', 24.5,12.6,1.67,3.45,'#ffffff'],
  ['#0a3c87','#c3e3ff','#afcbe7','#bddaff','#c5ddfe','#fff6e5',.0057,'#fff9df',24,19,1.78,3.16,'#f0f6ff'],
  ['#2b5cab','#ffd9a4','#98acd8','#8caef4','#bcc6e8','#ffd08e',.0062,'#fff0b8',28,11,2.1,4.6,'#dcd8e8'],
  ['#657997','#d5e4f0','#c1d2e2','#c4dffa','#b1c6d7','#f3f7ff',.0125,'#fff9f2',-31,17,2.45,1.08,'#dbebff'],
  ['#3a58ad','#ffcbac','#9eaad8','#8dacf2','#b4c3ec','#ffcc98',.0062,'#ffefc4',32,10,2,4.8,'#e4d4e4'],
  ['#031028','#3864a3','#2b4c78','#5e95da','#5e75b4','#93c7ff',.0088,'#d9efff',-27,17,1.28,1.89,'#819ddd']
]

// The ends of a bluebird day in midwinter: no cloud and no haze, a deep
// sky paling to cyan at the horizon, cream light on what the low sun still
// reaches and clear blue skylight on everything else.
const dawn=['#3f69c0','#7ab6fb','#9dbfee','#86aaf0','#a4baf0','#ffe2b0',.0048,'#fff3d0',29,10.5,2.2,4.5,'#c2cff0']
const dusk=['#3a62b8','#80b6f8','#9ab8e8','#80a2ee','#9fb4ea','#ffd094',.005,'#ffeabc',-30,8.5,2.1,4.7,'#b9c6ea']

// Sun strength on the snow, how far the air has warmed since mid-morning
// (degrees under a clear sky) and how many people have been down since
// the groomer. A piste is at its best for about ninety minutes.
export const hours=[
  {id:'first',label:'First chair',clock:'08:40',sun:.22,warm:-3,traffic:0},
  {id:'morning',label:'Mid-morning',clock:'10:30',sun:.7,warm:0,traffic:.3},
  {id:'noon',label:'Midday',clock:'12:30',sun:1,warm:3.5,traffic:.58},
  {id:'afternoon',label:'Afternoon',clock:'14:45',sun:.72,warm:4.5,traffic:.85},
  {id:'last',label:'Last lift',clock:'16:20',sun:.08,warm:-1.5,traffic:1}
]
// Frost is the clear, cold morning after a thaw: yesterday's wet snow has
// set like concrete and only softens where the sun reaches it.
export const skies=[
  {id:'clear',label:'Bluebird',type:'sun',cloud:0,warm:0,wind:1},
  {id:'cloud',label:'Overcast',type:'snow',cloud:.85,warm:.8,wind:1.1},
  {id:'snow',label:'Snowing',type:'snow',cloud:1,warm:-1.5,wind:1.3},
  {id:'thaw',label:'Spring thaw',type:'sun',cloud:.15,warm:7.5,wind:.9},
  {id:'frost',label:'Hard frost',type:'sun',cloud:0,warm:-7,wind:.8}
]
// Keep the original export for existing pickers and scripted rotations.
// An opted-in forecast can present the same five rows, then the three new
// looks. The physical family ID stays Bluebird/Snowing for snow and tracks;
// only the separate visual ID selects the new atmosphere art.
export const forecastSkies=[
  ...skies,
  {...skies[0],label:'Valley fog',visual:'valley-fog'},
  {...skies[2],label:'Alpine storm',visual:'alpine-storm'},
  {...skies[0],label:'Peak glow',visual:'peak-glow'}
]
// New choices have their own weather namespace: no existing valid key
// changes, and formerly invalid legacy codes such as 0-5 stay invalid.
export const dayKey=day=>day?day.hour+'-'+(forecastSkies[day.sky]?.visual?'k':'')+day.sky:''
export function parseDay(text){
  const m=/^([0-4])-(?:([0-4])|k([5-7]))$/.exec(typeof text==='string'?text:'')
  return m?{hour:+m[1],sky:+(m[2]??m[3])}:null
}

const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
const blend=(a,b,k)=>a.map((v,i)=>typeof v==='string'?'#'+hex(v).map((n,j)=>round(mix(n,hex(b[i])[j],k)).toString(16).padStart(2,'0')).join(''):mix(v,b[i],k))
// The light for an hour under a given sky. The sun rises on one side of
// the piste and sets on the other, low and warm at both ends of the day.
function light(m,hour,sky){
  if(m.weather===5)return {set:lights[5],look:5}
  const noon=lights[m.weather<2?m.weather:m.summit>3000?1:0]
  if(sky.cloud>.5){
    const dim=[.8,.95,1,.93,.7][hour]
    const set=[...lights[3]]
    set[6]=sky.id==='snow'?.0135:.0092
    set[10]*=dim;set[11]*=dim*(sky.id==='snow'?1:1.3)
    return {set,look:3}
  }
  let set,look=0
  if(hour===0){set=[...dawn];look=4}
  else if(hour===1)set=[...noon]
  else if(hour===2){set=[...noon];set[8]=7;set[9]=27;set[11]*=1.06}
  else if(hour===3){set=blend(noon,dusk,.3);set[8]=-26;set[9]=15}
  else{set=[...dusk];look=2}
  // Meltwater in the air on a thaw, hard clarity in a frost.
  if(sky.id==='thaw')set[6]*=1.18
  if(sky.id==='frost')set[6]*=.82
  return {set,look}
}

// The hour each piste of a mountain is seen at while no day is chosen (null: the mountain's own light), so that neighbours in the
// list never share theirs. Light only: snow, wind, records and rooms keep the mountain's conditions.
const pisteHours=[null,3,.5,2,3.5,1.2,2.9,.3,1.8,3.4,.7,2.6]
export function pisteLight(m,route){
  const hour=pisteHours[route]??null
  if(hour===null||m.weather===5)return null
  const h=floor(hour),near=round(hour)
  if(m.weather!==3)return {hour,set:blend(light(m,h,skies[0]).set,light(m,min(4,h+1),skies[0]).set,hour-h)}
  // Under a grey sky it is how bright and how thick the air is, and a little of the hour's colour.
  const set=blend(lights[3],near>2?dusk:near<1?dawn:lights[0],[.2,0,.12,.1,.24][near]),k=[.9,1,1.1,.96,.82][near]
  set[6]=[.0105,.0135,.0088,.0115,.012][near];set[8]=lights[3][8];set[9]=lights[3][9];set[10]=lights[3][10]*k;set[11]=lights[3][11]*k
  return {hour,set}
}

// The hour the sky, the shade line and the far mountains show. Off the first piste of a sunrise or sunset mountain the sun already
// stands at the piste's own hour (pisteLight): with the mountain's red sky over it the snow came out yellow.
export const skyHour=c=>c.day?.day?.hour??(c.m.hour!=null&&(c.m.weather===2||c.m.weather===4)?clamp(round(c.m.hour),1,3):undefined)

// A visual-only clock. It never calls conditions(), touches a course's
// chosen day, or writes the weather, snow, records or shared-room time.
export const livingDaySeconds=1320
export const livingLightAllowed=({mode,screen,roam=false,locked=false})=>
  !locked&&mode==='free'&&(screen==='ride'||(roam&&screen==='lift'))

export function liveDayLight(m,day,seconds,startHour=day?.day.hour??m.hour??.65){
  const elapsed=max(0,Number.isFinite(seconds)?seconds:0)
  const sky=day?.sky??skies[m.weather===3?1:0]
  const native=m.light||lights[m.weather]
  const phase=clamp(startHour+4*elapsed/livingDaySeconds,0,4)
  const hour=Math.floor(phase),part=phase-hour
  const night=m.weather===5
  const set=night||!elapsed?native:blend(native,blend(light(m,hour,sky).set,
    light(m,min(4,hour+1),sky).set,part),smooth(0,48,elapsed))
  const mixIn=smooth(0,48,elapsed),clear=!night&&sky.cloud<.5
  return {phase,set,
    // The late shadow line climbs gently from below the valley floor to
    // above the course. The distant high crown receives the last red sun.
    late:clear?mixIn*smooth(2.55,3.84,phase):0,
    last:clear?mixIn*smooth(3.57,4,phase):0,
    morning:clear?mixIn*(1-smooth(.36,1.18,phase)):0,
    // Thin cloud still throws broad shadows in the selected atmosphere;
    // solid overcast and falling snow don't suddenly grow little shadows.
    shadow:clear?(.27-.28*sky.cloud)*(1-.59*smooth(3.14,4,phase)):0,
    air:clear?mixIn:0
  }
}

// How warm the snow surface runs: air temperature plus what the sun adds.
const feel=(m,sky,h)=>m.temp+sky.warm+h.warm*(1-.6*sky.cloud)+3.5*h.sun*(1-.85*sky.cloud)

export function conditions(m,day,drop=400){
  if(!day)return null
  const h=hours[day.hour],sky=forecastSkies[day.sky]
  if(!h||!sky)return null
  const air=round(m.temp+sky.warm+h.warm*(1-.6*sky.cloud))
  const now=feel(m,sky,h)
  let peak=-99
  for(let i=0;i<=day.hour;i++)peak=max(peak,feel(m,sky,hours[i]))
  // The valley end of a run is about two thirds of a degree warmer for
  // every hundred metres it drops.
  const lapse=drop*.0065
  // k runs from 0 at the top station to 1 at the bottom.
  function at(k,out={}){
    const shift=(k-.5)*lapse,t=now+shift
    const wet=smooth(0,5,t)
    const thawed=sky.id==='frost'?1:smooth(0,5,peak+shift)
    out.wet=wet
    // Snow that was wet and has dropped back below freezing sets hard.
    out.refrozen=clamp(thawed-wet)*smooth(2.5,-2.5,t)*(sky.id==='frost'?1-.55*h.sun:1)
    return out
  }
  const fresh=sky.id==='snow'?8+4*day.hour:0
  const traffic=h.traffic*(sky.id==='snow'?.6:1)
  const mid=at(.5),low=at(1),high=at(0)
  const {set,look}=light(m,day.hour,sky)
  // What a piste report would say, worst news first.
  const notes=[]
  if(fresh)notes.push(fresh+' cm of new snow and still falling')
  if(low.refrozen>.45&&high.refrozen>.45)notes.push('Refrozen and rock hard from top to bottom')
  else if(low.refrozen>.45)notes.push('Refrozen and icy low down')
  else if(high.refrozen>.45)notes.push('Refrozen and icy up top')
  if(low.wet>.5&&high.wet>.5)notes.push('Wet, heavy snow all the way down')
  else if(low.wet>.5)notes.push('Slush on the lower piste')
  if(!fresh&&traffic>.7&&m.snow<30&&mid.wet<.4)notes.push('Scraped to ice on the steeps')
  else if(!fresh&&traffic>.5)notes.push('Chopped up, with soft piles at the sides')
  if(traffic<.1&&!fresh&&mid.refrozen<.3)notes.push('Fresh corduroy, nobody on it yet')
  if(air<=-14)notes.push('Cold, dry and slow')
  if(sky.cloud>.5&&!fresh)notes.push('Flat light')
  if(!notes.length)notes.push('Packed and grippy')
  return {day,key:dayKey(day),hour:h,sky,air,sun:h.sun*(1-.85*sky.cloud),cloud:sky.cloud,fresh,traffic,
    snowing:sky.id==='snow',at,wet:mid.wet,refrozen:mid.refrozen,wetTop:high.wet,wetBottom:low.wet,
    cold:smooth(-11,-18,air),wind:sky.wind*(day.hour===3?1.1:1),set,look,
    label:h.label+' · '+sky.label,clock:h.clock,notes}
}
