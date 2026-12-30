// Who each person is: man or woman, age, build and height, all from the clothes the crowd gives them (folk.js `look`),
// so the same person looks the same at every level of detail and on every device.
import * as T from 'three'
import {sized} from './crowd-pose.js'
import {smooth} from './trails.js'
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const {sin,floor,abs}=Math
// Steady numbers 0..1.
export const trait=(seed,k)=>{const x=sin(seed+k*4.31)*4375.85;return x-floor(x)}
export const seedOf=look=>look[0]*1.29898+look[1]*7.8233+look[2]*3.7719
// Steady for one turn, -1..1, easing over to the next at the change of edge. `turn` counts the turns of a track.
export function vary(seed,turn,k){
  const n=floor(turn),f=turn-n-.5,a=trait(n+.137*seed,k)
  return 2*(a+(trait(n+(f<0?-1:1)+.137*seed,k)-a)*2*f*f)-1
}
const blank=()=>({leg:1,arm:1,torso:1,head:1,legs:1,arms:1,wide:1,deep:1,stoop:0,height:1,woman:0,belly:0,grey:0,beard:0,seed:0})
// `same` counts others dressed alike (carry()).
export function who(look,child=false,same=0){
  const seed=seedOf(look)+1.7*same,t=k=>trait(seed,k),woman=t(20)<.5?1:0,age=t(21),teen=!child&&age<.16,old=!child&&age>.8
  // -1 slight .. 1 heavy, most in the middle.
  const build=child?.3*(t(22)-.5):(t(22)+t(23)-1)*(teen?.6:1)-(teen?.45:0)+(old?.2:0),heavy=Math.max(0,build)
  const p=blank()
  p.seed=seed
  p.woman=child?0:woman*(teen?.6:1)
  p.height=child?.96+.08*t(24):teen?.88+.06*t(24):(woman?.935:1.005)+.07*(t(24)-.5)-(old?.02:0)
  p.leg=child?.9:teen?1.02:1+.03*(t(25)-.5)
  p.arm=child?.9:teen?1.02:woman?.97:1
  p.torso=child?.97:1+.04*(t(26)-.5)
  p.head=child?1.27:teen?1.06:woman?1.0:1
  p.legs=clamp((child?1.02:woman?1:.99)+.17*build,.86,1.18)
  p.arms=clamp((child?1.0:woman?.91:1.01)+.15*build,.82,1.16)
  p.wide=clamp((child?.94:woman?.905:1.02)+.13*build,.84,1.15)
  p.deep=clamp((child?1.03:woman?.93:1)+.2*build,.84,1.2)
  p.belly=heavy*(woman?.03:.06)+(old?.012:0)
  p.stoop=old?.09:0
  p.grey=old?1:0
  p.beard=!child&&!teen&&!woman&&t(27)<.4?1:0
  return p
}

// What the crowd remembers of a person from frame to frame, by their own `look` array: how fast they are rolling from edge
// to edge, an edge that follows a little late for the upper body, and which of several people in the same clothes they are.
// What somebody is doing besides skiing: see habit() and pastime().
export const idle=()=>({plant:1,reach:0,low:0,both:0,hand:1,...calm})
const calm={laugh:0,crouch:0,drill:0,haul:0,fuss:0,how:'',bowl:0,bask:0,toast:0,to:0,tray:0,kneel:0,shift:0,look:0,goggles:0,gloves:0,talk:0,listen:0,point:0,film:0,sit:0,brush:0,stamp:0,read:0,pocket:0,prop:0,wave:0,shuffle:0,carry:0,apart:0,left:0,right:0,clock:0,easy:0,tilt:0,tool:0,work:0,drink:0,sip:0,seat:0,cam:0,tow:0,bed:null,loose:0,floor:0,hold:0,duck:0,strap:0,clap:0,bell:0,cheer:0,woe:0,thumb:0,fright:0,twist:0,nod:0,back:0,from:0,nerve:0,guard:0,whistle:0,call:0}
const memory=new WeakMap(),worn=new Map()
export function carry(look,phase,edge){
  const key=look[0]*256+look[1]*16+look[2]
  let s=memory.get(look)
  if(!s){memory.set(look,s={key:-1,same:0,phase,edge,rate:0,late:edge,...idle()});return s}
  // Seen again, so not one of the arrays made afresh each frame.
  if(s.key!==key){s.key=key;s.same=worn.get(key)??0;worn.set(key,s.same+1)}
  // folk.js runs a skier's phase at 2.42 a second.
  const dt=(phase-s.phase)/2.42
  if(dt<0||dt>.25){s.rate=0;s.late=edge}
  else if(dt>0){
    s.rate+=((edge-s.edge)/dt-s.rate)*(1-Math.exp(-dt*12))
    s.late+=(edge-s.late)*(1-Math.exp(-dt*7))
  }
  s.phase=phase;s.edge=edge
  return s
}
export const isWoman=(look,child)=>who(look,child,memory.get(look)?.same).woman>.5
// How this person takes this turn: how firmly the pole goes in (now and then not at all), how far forward the hands are
// and how low they are. pose() reads it from what the crowd remembers of them.
export function habit(s,seed,turn){
  s.plant=clamp(.6+.8*vary(seed,turn,31),0,1)
  s.reach=vary(seed,turn,32)
  s.low=vary(seed,turn,33)
  return s
}

// What they do while they stand: their weight goes from leg to leg, and now and then they look round, see to their goggles
// or pull at a glove. `talk` is null, or for one of two friends who has the word: 1 they do, -1 the other.
export function pastime(s,seed,phase,speed,kind,talk){
  if(speed>.34)return s.shift?Object.assign(s,calm):s
  const still=clamp(1-3*speed,0,1),x=sin(phase*.31+seed),long=kind===2?11:16,u=phase/long+trait(seed,50),n=floor(u),f=u-n
  const w=still*smooth(.06,.24,f)*(1-smooth(.74,.92,f)),r=trait(seed+.71*n,51),chat=talk==null?0:1
  s.shift=still*x*(1.5-.5*x*x)
  s.goggles=r<.17?w:0
  s.gloves=r>.17&&r<.36?w:0
  // Friends look at each other, others about them.
  s.look=r>.36&&r<(chat?.45:.8)?w*(trait(seed+n,52)<.5?-1:1):0
  s.both=trait(seed,53)<.5?1:0
  s.hand=trait(seed,54)<.8?1:-1
  s.talk=chat*still*smooth(.1,.6,talk)*(1-Math.max(s.goggles,s.gloves))
  s.listen=chat*still*smooth(.1,.6,-talk)
  return s
}
// On a chair or in a cabin: out over the valley, to a neighbour, something to point at, a phone, the gloves. Those with an
// `act` talk to whoever they really sit with (crowd-talk.js), the others, from afar, to either side.
export function ride(s,seed,phase,act){
  const u=phase/34+trait(seed,60),n=floor(u),f=u-n,w=smooth(.06,.18,f)*(1-smooth(.82,.94,f)),r=trait(seed+.71*n,61),way=trait(seed+n,62)<.5?-1:1
  Object.assign(s,calm)
  s.clock=phase/1.85;s.loose=trait(seed,63);s.floor=act&&!act.chair?1:0;s.hand=way;s.both=0
  s.look=.3*sin(phase*.13+seed*3)*(1-w)
  if(r<.2){s.read=w;s.prop=1}
  else if(r<.5)s.look+=way*(.5+.5*trait(seed+n,64))*w
  else if(r<.62){s.point=w;s.look+=way*.8*w}
  else if(r<.86){if(!act){s.talk=w*smooth(-.2,.5,sin(phase*.45));s.listen=w-s.talk;s.look+=way*.72*w}}
  else if(r<.94)s.gloves=w
  s.look+=.05*sin(phase*.4+seed) // never quite still
  return s
}
// Whether they have their goggles up on the helmet: about half of those on foot, but nobody at work.
export const goggled=(look,seed)=>look[0]<9.5&&trait(seed,55)<.5
// ---- clothes
const rgb=(r,g,b)=>new T.Color().setRGB(r,g,b),lerp=(a,b,t)=>a.clone().lerp(b,t)
// The colours people really wear: mostly quieter than the palette, some dark, a few bright.
function soften(c,t,quiet){
  const g=.3*c.r+.55*c.g+.15*c.b,k=t<quiet*.45?.55:t<quiet?.5:.86,m=t<quiet*.45?.3:t<quiet?.75:.88,d=t<quiet*.45?.006:0
  return rgb(...[c.r,c.g,c.b].map(x=>(g+(x-g)*k)*m+d))
}
const fract=x=>x-floor(x),known=new Map()
// Everything about a person that does not change from frame to frame, worked out once: their sizes for pose(), and fourteen
// texels for the shader: 0 and 1 sizes; 2 woman, belly, grey, beard; 3 cut of the jacket, quilted, buff up, pack (1) and
// long hair (2); 4..13 jacket, trousers, helmet, ski, skin, hair, lens, buff or pack, gloves, second colour of the jacket.
export function dressed(look,child,same,tones){
  const key=((look[0]*16+look[1])*16+look[2])*2+(child?1:0)+same*8192
  let d=known.get(key)
  if(d)return d
  const [jacket,id,legs]=look,size={...who(look,child,same)},t=k=>trait(size.seed,k),uniform=jacket>9.5,dye=i=>tones[i&15]
  const quiet=(c,k,q)=>uniform?c:soften(c,t(k),q),a=t(7),b=t(8),c=t(3),h=t(4),g=t(10)
  const trousers=uniform||a<.55?dye(legs):a<.66?rgb(.30,.23,.14):a<.74?rgb(.42,.43,.44):a<.84?rgb(.035,.07,.16):a<.91?rgb(.09,.12,.06):quiet(tones[(id+4)&7],7.5,.7)
  const helmet=uniform?dye(id+7):b<.34?rgb(.012,.013,.016):b<.5?rgb(.055,.06,.07):b<.68?rgb(.74,.75,.76):b<.76?rgb(.02,.045,.11):quiet(tones[(id+7)&7],8.5,.5)
  const style=jacket>10.5?4:uniform?0:(jacket*3+id)%4
  const texels=[
    quiet(dye(jacket),6,.62),trousers,helmet,quiet(dye(id),9,.4),
    c<.62?lerp(rgb(.80,.50,.36),rgb(.62,.34,.20),c/.62):lerp(rgb(.42,.20,.105),rgb(.105,.045,.026),(c-.62)/.38),
    // Darker skin, darker hair.
    size.grey?rgb(.42,.41,.40):c>.62?rgb(.014,.009,.007):h<.3?rgb(.40,.25,.10):h<.42?rgb(.30,.085,.025):rgb(.085,.038,.018),
    lerp(rgb(.06,.39,.67),rgb(.94,.32,.043),fract(jacket*.79)),quiet(dye(id+11),11,.7).multiplyScalar(.7),
    // Gloves: black for most, some leather, some to match.
    g<.6?new T.Color('#182638'):g<.75?rgb(.24,.115,.045):g<.87?rgb(.5,.51,.52):helmet,
    style>3?rgb(.78,.8,.8):style<2?trousers:quiet(dye(id+7),12,.75)]
  const pack=!child&&fract(jacket*.37+id*.21+legs*.13)<=.45,long=t(2)<=(size.woman>.3?.75:.06)
  const steady=sized(new Float32Array(56),0,size)
  steady.set([size.woman,size.belly,size.grey,size.beard,style,t(5)>=.68?1:0,t(1)<.45?0:1,(pack?1:0)+(long?2:0)],8)
  texels.forEach((x,i)=>x.toArray(steady,16+4*i))
  // Their own face, for the finest pictures (crowd-rig.js): long or short, broad or narrow nose, jaw, chin and brow -1..1,
  // years 0..1, and what sort of beard: 0 none, 1 stubble, 2 a moustache, 3 with a goatee, 4 a full one.
  const f=k=>2*t(k)-1,man=child?0:1-size.woman,soft=child?.35:1
  const face=[soft*f(60)+.3*man,soft*f(61),child?-.5:.8*f(62)+.5*man-.35*size.woman,soft*f(63),.7*f(64)+.6*man-.2,
    child?0:size.grey?.75+.25*t(65):clamp(1.15*t(21)-.15,0,.6),size.beard?1+floor(3.999*t(66)):0]
  known.set(key,d={size,steady,face})
  return d
}
