// What the mountain sounds like, as numbers: the rider's state in, the level
// and filter frequency of every layer in audio.js out, and the one-shot
// sounds each game event plays. No Web Audio here, so all of it is tested
// in node. Levels are linear gains before the master (.55) and limiter.
const {abs,max,min,sqrt,pow,exp,sin,cos,PI,round}=Math
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
const num=v=>Number.isFinite(v)?v:0
// The continuous layers, each a band of shared noise with its own gain.
export const layers=Object.freeze(['hiss','carve','scrape','ice','hush','slush','squeak','body','wind','gale','trees','motor'])
// A small seeded generator, so the noise and the powder thumps are the same every session.
export function rnd(seed=1){let s=seed>>>0||1;return ()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296}
// Looping noise whose end runs straight on into its start (an equal-power
// overlap of the last stretch), so the loop point never clicks. Pink is
// scaled to the loudness of white. Grit is white noise in thousands of tiny
// grains, the crushing of snow crystals, where plain white is only a hiss.
export function noise(kind,length,seed=1){
  const fade=min(4096,length>>2),n=length+fade,x=new Float32Array(n),r=rnd(seed)
  let b0=0,b1=0,b2=0,sum=0,grain=0
  for(let i=0;i<n;i++){
    const w=r()*2-1
    if(kind==='pink'){b0=.99765*b0+w*.099046;b1=.963*b1+w*.2965164;b2=.57*b2+w*1.0526913;x[i]=b0+b1+b2+w*.1848}
    else if(kind==='grit'){grain*=.985;if(r()<.012)grain-=Math.log(1-r());x[i]=w*(.3+grain)}
    else x[i]=w
    sum+=x[i]*x[i]
  }
  const k=kind!=='white'?sqrt(1/3)/sqrt(sum/n):1,out=new Float32Array(length)
  for(let i=0;i<length;i++){
    const a=i<fade?sin(PI/2*i/fade):1,b=i<fade?cos(PI/2*i/fade):0
    out[i]=(x[i]*a+(i<fade?x[length+i]*b:0))*k
  }
  return out
}
// What is under the skis, as weights that always add up to one, so a
// cross-fade between two snows keeps the same power and never pumps.
export function surface(r){
  if(!r)return {groomed:1,ice:0,slush:0,powder:0}
  const ice=clamp(num(r.ice)),slush=clamp(num(r.wet))*(1-ice)
  const powder=clamp(num(r.soft)*.8+num(r.sink)*5+num(r.pile)*.5)*(1-ice-slush)
  return {groomed:max(0,1-ice-slush-powder),ice,slush,powder}
}
// Feedback for a genuinely loaded, tracking edge; not a brake or skid.
export function cleanCarve(r){
  if(!r?.contact||r.down||r.crash||num(r.speed)<7||num(r.brake)>.12||num(r.slip)>.19||abs(num(r.skid))>.17)return 0
  if(num(r.snowFeel?.groomed)<.45||abs(num(r.edge))<.24||num(r.load)<1.04||num(r.carve)<.25)return 0
  return clamp((abs(r.edge)-.16)*1.4)*clamp(r.snowFeel.groomed)
}
// Wind in the trees. A needle sings at about .2 U/d: 1.2 mm of spruce makes
// 170 Hz for every metre a second. `air` is felt on the piste, which the forest
// shelters (wind.js); the tree tops stand in the open wind.
export function needles(air,wood=0){
  const u=max(0,num(air?.speed))/(1-.66*clamp(wood))
  return [.2*clamp(wood)*pow(clamp(u/14),1.5)*(.35+.65*clamp(num(air?.gust))),clamp(170*u,450,2200)]
}
// Every layer's [gain, filter Hz] for one frame. `action` is false in the
// menus and on pause: then only a faint air bed is left.
export function ride(r,{action=true,wind=null,temp=0,cut=false,wood=0}={},out={}){
  const live=action&&!!r,on=live&&r.contact?1:0
  const v=live?clamp(num(r.speed)/30):0,s=surface(live?r:null)
  const edge=live?clamp(abs(num(r.edge))/.8):0,load=live?clamp((num(r.load)-.8)/1.6):0
  const slip=live?clamp(max(num(r.slip),abs(num(r.skid))*.9,num(r.brake)*.8)):0
  const carve=live?clamp(num(r.carve)):0,tuck=live?clamp(num(r.tuck)):0,down=live?clamp(num(r.down)):0
  const rough=live?clamp(num(r.rough)):0,press=live?clamp(num(r.press)):0
  // A wind slab breaks up under the loaded edge. Once a ski has compacted
  // that line it has fewer brittle grains left. Wet snow damps the crackle.
  const crust=live?clamp(num(r.crust))*(1-s.slush)*(1-s.ice)*(1-.8*clamp(num(r.packed))):0
  const crunch=crust*(.23+.42*press+.35*load)
  // Corduroy: a soft hiss that climbs in pitch and level with speed.
  out.hiss=[on*.13*sqrt(s.groomed)*pow(v,.8)*(1+.6*rough)*(1-.45*slip),1300+1700*v]
  // The tearing note of a clean carve, from edge angle and the load on it.
  const tear=edge*(1-.75*slip)*(.55+.45*load)*(.6+.4*carve)
  out.carve=[on*.17*tear*pow(v,.7)*(1-.65*s.powder)*(1-.7*s.ice)*(1-.4*s.slush),650+700*edge+900*v+460*crunch]
  // Skid, side slip and hockey stop: a broad rough scrape.
  const skid=.2*slip*(1-.6*s.powder)*(1-.5*s.slush)*(1-.3*s.ice)
  out.scrape=[on*(skid+.082*crunch)*pow(v,.6),700+1600*v+400*load+780*crunch]
  // Ice: a loud bright rasp that chatters (the chatter rate is out.chatter).
  out.ice=[on*s.ice*(.14+.2*slip+.12*edge)*pow(v,.65),2400+1900*v]
  // Deep snow is muffled; sliding on the hip after a fall is too.
  out.hush=[on*max(.11*sqrt(s.powder)*pow(v,.6),.24*down*pow(v,.5)),260+650*v+500*down*(1-s.powder)]
  // The ski itself shakes on hard snow: a low rumble felt in the boots.
  out.body=[on*(.1+.06*s.ice+.1*rough+.06*slip)*(1-s.powder)*(1-.6*s.slush)*pow(v,.8),110+110*v]
  // Afternoon slush: a wet slap, pulsing (out.slap is its rate).
  out.slush=[on*.2*sqrt(s.slush)*pow(v,.7)*(.55+.45*max(slip,carve)),480+520*v]
  // Properly cold snow squeaks under a slow, pressed edge.
  const cold=clamp((-num(temp)-8.5)/4)
  out.squeak=[on*cold*(.05*carve+.035*press)*(1-s.ice-s.slush)*clamp(1.4-v*1.5)*clamp(v*24),1900+500*carve]
  // Air past the helmet: grows with speed, lower and fuller in a tuck, and
  // carries on in the air when the snow sounds stop.
  // Relative airspeed, using the same unit wind vector as the drifting snow.
  // Downhill is -Z. A crosswind still rushes past a rider matching its speed.
  let rush=v
  if(live&&wind&&Number.isFinite(wind.x)&&Number.isFinite(wind.z)){
    const yaw=num(r.yaw),speed=max(0,num(r.speed)),flow=max(0,num(wind.speed))
    rush=clamp(Math.hypot(speed*sin(yaw)-wind.x*flow,-speed*cos(yaw)-wind.z*flow)/30)
  }
  // Measured at the ear it gains 14 to 15 dB each time the speed doubles.
  out.wind=[.003+(live?.3*pow(rush,2.4)*(1+.35*tuck):0),150+400*rush-50*tuck]
  // The mountain's own wind, rising and falling with the gust that moves the trees.
  const gust=wind?clamp(num(wind.gust)):0,blow=wind?clamp(num(wind.speed)/16):0
  out.gale=cut?[.045,230]:[blow*blow*(.1+.3*gust)*(1-.45*v)*(action?1:.3),170+260*blow+90*gust]
  const [sway,sing]=needles(wind,wood)
  // Branch tips flutter in short ripples within the slower whole-tree gust.
  const w=num(r?.time),flutter=.84+.16*sin(5.2*w+1.7*sin(2.3*w))
  out.trees=[sway*flutter*(1-.7*v)*(action?1:.3),sing]
  // The snowcat's diesel on a grooming shift.
  const rev=live&&r.engine!=null?num(r.engine):-1
  out.motor=[rev<0?0:.34+.4*rev,62+46*max(0,rev)]
  out.chatter=14+70*v
  out.slap=6+10*v
  const bite=on?cleanCarve(r):0
  if(bite){
    out.carve[0]+=.087*bite*v
    out.carve[1]+=1250*bite
  }
  if(on&&r.snowFeel){
    const {groomed,ice,soft}=r.snowFeel
    out.hiss[0]+=.07*groomed*v*(1-.5*slip)
    out.hiss[1]+=550*groomed
    out.ice[0]+=.11*ice*v*(.6+.4*slip)
    out.chatter+=18*ice
    out.hush[0]+=.095*soft*v
    out.hush[1]-=115*soft
  }
  // Two narrow steel edges buzz under pressure; one broad board pushes
  // pockets of loose snow aside. Distance sets the texture, not frame rate.
  if(on&&v&&!down){
    const d=num(r.d),ridges=.5+.5*sin(d*.87+.52*sin(d*.29)),
      hard=s.ice*(1-slip)*edge,soft=s.powder*(.3+.7*edge),board=!!r.board
    out.chatter*=1+hard*(board?-.21:.22)*(1+ridges)
    out.ice[0]*=1+hard*(ridges-.5)*.55
    out.carve[1]+=hard*(board?180:490)
    out.hush[0]*=1+soft*((board?1.65:.77)*ridges+.50)
    out.hush[1]*=1-soft*(board?.36:.16)
    out.scrape[0]+=soft*v*slip*(board?.071:.035)
  }
  // A body on the snow, not an edge.
  if(down)for(const k of ['hiss','carve','scrape','ice'])out[k][0]*=1-.6*down
  // One wide plank for two narrow ones: lower, and louder pushed sideways.
  if(live&&r.board){
    for(const k of ['hiss','carve','scrape','ice','slush','body'])out[k][1]*=k==='body'?.65:.78
    out.scrape[0]*=1.3;out.body[0]*=1.3
  }
  // How strongly deep snow thumps under the skis, 0 when it does not.
  out.deep=on*s.powder*v
  out.v=v
  return out
}
// Lifts. A drive station hums, louder the closer it is; a tower passes with
// the clatter of its sheave train. `towers` are the downhill distances of
// every tower and station on the line the rider is on.
export const hum=dist=>.06*clamp(1-num(dist)/80)**2
export function towers(kind,lift){
  const chairs=lift?.chairs
  if(kind==='chair'&&chairs?.track?.nodes)return chairs.track.nodes.map(p=>-p.z)
  if(kind==='drag'&&chairs?.drag?.line){
    const {d0,d1}=chairs.drag.line,n=max(1,round((d1-d0)/30))
    return Array.from({length:n+1},(_,k)=>d0+(d1-d0)*k/n)
  }
  // The gondola's towers and both station mouths (gondola.js); one every 64 m if there is no line.
  if(kind==='gondola'&&chairs?.gondola?.line){const g=chairs.gondola.line;return [g.at(18).d,...g.towers.map(t=>t.d),g.at(g.length-18).d]}
  if(kind==='gondola')return Array.from({length:12},(_,k)=>96+64*k)
  return []
}
// How many towers lie below `d`: it changes as a tower is passed.
export const span=(list,d)=>{let k=0;for(const t of list)if(t<d)k++;return k}
// Rollers whirr as a tower goes by: 1 under it, 0 from 12 m away.
export const rollers=(list,d)=>{let near=12;for(const t of list)near=min(near,abs(t-d));return (1-near/12)**2}
export const machine={station:[.07,420],chair:[.03,115],gondola:[.045,170],drag:[.035,130],cut:[.012,95]}
// Gain and colour of the OUTSIDE world at a seated listener's ear. An
// open door is a real aperture, not an on/off switch. Missing pose
// information is treated as open, never as a silent station.
export function aperture(aboard,opening){
  return aboard&&Number.isFinite(opening)?clamp(opening):1
}
// The one-shot sounds of a game event, as a list of
// ['tone',hz,seconds,gain,delay], ['thump',fromHz,toHz,gain,seconds,delay],
// ['burst',filter,hz,q,gain,seconds,delay] (shaped noise) and
// ['clip',name,gain,rate,delay] (a short sound made once, see clips()).
export function shots(name,v,r){
  const s=surface(r)
  switch(name){
    case 'pass':return [['tone',720,.24,.09,0],['tone',1080,.34,.063,.074]]
    case 'miss':return [['tone',225,.2,.09,0]]
    case 'finish':return [493,624,739,989].map((f,i)=>['tone',f,.72,.092,i*.124]).concat([['burst','bandpass',1400,.7,.12,.7,0]])
    case 'cue':return v==='GO'?[['tone',990,.32,.085,0],['clip','knock',.12,1,.02]]:v?[['tone',660,.12,.07,0]]:[]
    case 'air':return [['burst','bandpass',1500,.8,.03,.12,0]]
    case 'land':{
      // Silence in the air, then a thump and spray sized by the impact.
      const k=clamp(num(r?.land)||num(v)/1.2)
      const hz=s.powder>.5?650:s.ice>.5?3400:1700
      const out=[['thump',72+20*s.ice,38,.1+.3*k,.2+.2*k,0],['burst','bandpass',hz,.7,(.04+.2*k)*(1-.4*s.powder),.2+.45*k,.01]]
      if(s.powder>.3)out.push(['burst','lowpass',420,.5,.08+.2*k*s.powder,.5+.4*k,.02])
      return out
    }
    case 'snow-puff':return [['burst','lowpass',620,.62,.095*clamp(num(v)),.34,0]]
    case 'bank':return [['thump',60,34,.24,.3,0],['burst','lowpass',520,.5,.18,.6,.01]]
    // A fall (crash.js) starts with a grab for balance: 'fall' is only the
    // edges letting go, and the body hits the snow a moment after 'down'.
    // Without one (the medal pilot, or no rider) it all comes at once.
    case 'fall':
    case 'down':{
      if(name==='fall'&&(r?.crash||r?.cut))return [['burst','bandpass',2400,.8,.07,.3,0]]
      // First contact, then jacket and equipment sliding to a stop. The
      // individual rotations already have 'roll' events: don't play three
      // identical body blows even for a slow tip-over.
      const w=name==='down'?.3:0
      const v=clamp(num(r?.speed)/24),k=.55+.7*v,soft=s.powder+.4*s.slush,
        hz=1250+1150*s.ice-850*soft
      const out=[['thump',72-18*soft,36-8*soft,.29*k,.18+.12*soft,w],
        ['burst','lowpass',hz,.65,(.12+.16*v)*(1-.24*soft),.22+.48*v,w+.013],
        ['clip','rustle',(.06+.06*v),.86+.22*v,w+.056]]
      if(v>.22&&soft<.65)out.push(['clip','knock',(.04+.08*v)*(1-soft),r?.board?.85:1.46,w+.084])
      if(v>.5&&!r?.board&&soft<.48)out.push(['clip','knock',.045*v,1.14,w+.137])
      // After a grab the body goes down in its own time: two lighter, lower
      // blows as the rest of it follows the first onto the snow.
      if(name==='down')out.push(['thump',56,36,.15,.2,w+.17],['thump',50,32,.1,.2,w+.4])
      return out
    }
    // Each time the body comes round in a tumble.
    case 'roll':return [['thump',62,38,.16,.17,0],['burst','lowpass',s.powder>.5?550:1300,.6,.12,.28,.01],['clip','rustle',.05,.9,.03]]
    // On foot: the heel then the toe crunch into the snow. A ski boot is a
    // hard shell that knocks and creaks, a snowboard boot is soft.
    case 'step':{
      const hz=r?.board?800:1300,even=v%2?1:.94
      return [['thump',90*even,55,.05,.08,0],['burst','bandpass',hz*even,.7,.16,.1,0],['burst','bandpass',1.5*hz*even,.8,.12,.13,.09]].concat(r?.board?[]:[['clip','knock',.045,1.7*even,.01],['clip','rustle',.02,.7,.05]])
    }
    // The same boots on the steel steps of a lift station.
    case 'stair':return [['clip','knock',r?.board?.05:.13,(r?.board?.7:1.15)*(v%2?1:.95),0],['clip','clack',r?.board?.01:.025,2.2,.004],['clip','rustle',.02,.7,.06]]
    // Brushing the side of a rail or box, or glancing off its top (park.js):
    // a knock on it, a metal rail ringing higher, and a soft thump.
    case 'jib':return [['clip','knock',.16,v?.jib==='rail'?1.6:v?.jib==='tube'?1.3:1,0],['thump',80,45,.14,.16,0]]
    case 'tree':return [['clip','knock',.22,.8,0],['thump',110,60,.2,.18,0],['burst','bandpass',1900,.6,.07,.9,.06]]
    case 'style':{
      // Plain air outside the park already has its landing thump.
      if(v&&!v.scored&&v.landing==='clean'&&!v.grab)return []
      // A clean landing is one crisp bite of the edges; a sketchy one
      // scrapes and the skis or board clatter. The grade, when it is sent,
      // says which (`clean` only means the rider stayed up).
      if(v&&(v.landing?v.landing==='clean':v.clean&&!v.late))return [['burst','highpass',4200,.7,.07,.08,0],['thump',95,55,.06,.1,0]]
      return [['burst','bandpass',900,.8,.14,.5,0],['clip','knock',.12,1.3,.06],['clip','knock',.07,1.1,.17]]
    }
    case 'grab':return [['clip','rustle',.05,1,0]]
    // After a fall (crash.js): a ski knocked off, a jacket in the snow
    // getting up, and the snap of a binding or a strap closing.
    // The knock of a binding, when the first ski lets go (crash.js gear[].at).
    case 'skioff':{const w=max(0,(r?.crash?.gear?.[0]?.at||0)-(r?.crash?.age||0));return [['clip','knock',.1,1.5,w+.05],['clip','knock',.06,1.2,w+.19]]}
    case 'getup':return [['clip','rustle',.06,.8,0],['burst','lowpass',600,.5,.05,.35,.05]]
    case 'clickin':return [['clip','knock',.13,1.9,0],['tone',1900,.03,.03,.01]]
  }
  return []
}
// Short sounds made once as samples: a tower's sheave train, a knock of
// wood or a start wand, a rustle of jacket cloth.
export function clips(rate){
  const make=(seconds,f)=>{const n=round(rate*seconds),o=new Float32Array(n),g=rnd(seconds*1e4);let peak=0
    for(let i=0;i<n;i++){o[i]=f(i/rate,g()*2-1);peak=max(peak,abs(o[i]))}
    for(let i=0;i<n;i++)o[i]*=.8/(peak||1)
    return o}
  const ping=(t,hz,tau)=>t<0?0:sin(2*PI*hz*t)*exp(-t/tau)
  let last=0
  return {
    clack:make(.6,(t,w)=>{let o=ping(t,85,.08)*.8
      for(let k=0;k<5;k++){const u=t-k*.058,amp=1-k*.13;if(u>=0)o+=amp*(ping(u,920,.012)*.5+ping(u,2300,.008)*.3+w*exp(-u/.004)*.6)}
      return o}),
    knock:make(.25,(t,w)=>ping(t,180,.05)+.6*ping(t,410,.03)+.5*w*exp(-t/.003)),
    rustle:make(.35,(t,w)=>{const d=w-last;last=w;return d*sin(PI*t/.35)**2*(.6+.4*sin(t*90))})
  }
}
// Whether the context has to be woken: 'suspended' after a tab switch or
// before the first touch, 'interrupted' on iOS after a call, Siri or
// another app took the audio. Only a running context is left alone.
export const asleep=ctx=>!!ctx&&ctx.state!=='running'&&ctx.state!=='closed'
