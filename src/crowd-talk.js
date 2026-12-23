// Two or three who stand or sit together, and who of them has the word. Whoever draws people says once a picture who is with whom
// (meet): folk.js, station-queue.js, the chairs and the cabins. The sound asks talkers(world) and gives somebody a voice with talk().
import {clamp,smooth} from './trails.js'
import {isWoman,trait} from './crowd-people.js'

const groups=new Map(),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),to=(x,y,step)=>x+clamp(y-x,-step,step)
const NEAR=20,HELD=.25

// Everybody within 20 m of the camera who is with somebody: {place, x, d, y (their heads), heads, child, woman}, the last three one for each.
// The same object as long as they stay together. They talk without it too, in silence (chat).
export function talkers(world){
  const {x,y,z}=world.camera.position,now=performance.now()
  return [...groups.values()].filter(g=>now-g.seen<500&&Math.hypot(g.x-x,g.y-y,g.d+z)<=NEAR)
}
// Person `who` of the group (0, 1 or 2: the place in `heads`) speaks in this picture, the mouth `level` 0..1 open; the others listen.
export function talk(group,who,level){Object.assign(group.said,{who,level:clamp(level),t:group.t})}

const {floor,sin,abs,max}=Math,quiet={who:-1,level:0}
// What they say by themselves at time t: a while of it and a while without, one some seconds and then another; in a class mostly the teacher.
// Whoever listens nods, laughs at the end, looks away for a moment or at their phone. The same on every device.
const turns=[[],[],[0,1],[0,1,0,2,1,2]],lesson=[0,0,1,0,0,2],word={}
function chat(seed,school,n,t){
  const long=30+16*trait(seed,81),u=t/long+trait(seed,82),k=floor(u),f=(u-k)*long,each=3.4+2.6*trait(seed+k,83),j=floor(f/each),e=f-j*each,order=school?lesson:turns[n]
  if(f>long*(.5+.3*trait(seed+k,84)))return quiet
  // Words by the syllable, with a breath in between.
  const who=order[(j+k)%order.length]%n,says=smooth(.2,.5,e)*smooth(each-.2,each-.7,e)*smooth(-.75,-.35,sin(1.9*t+9*seed))
  return Object.assign(word,{who,level:says*(.18+.5*abs(sin(13.7*t+seed))*(.55+.45*sin(5.1*t))),e,j,each,n:seed+3.1*(j+31*k)})
}
// What the i-th of those who listen makes of it, on `act`.
function listen(act,i,{e,each,n},could){
  const r=trait(n+7.7*i,85),laugh=trait(n,86)<.3?smooth(each-1.7,each-1.3,e)*smooth(each,each-.4,e):0
  act.laugh=laugh
  act.nods=r<.45?smooth(.8,1.1,e)*smooth(2.6,2.1,e):0
  act.away=r>.6&&r<.8?smooth(.7,1.3,e)*smooth(3.2,2.6,e):0
  act.phone=r>.86&&could?smooth(.5,1.1,e)*smooth(each,each-.5,e):0
}

// `people` are together at time t: [{id, x, d, y, yaw, size, look, act}], `act` what they do as person() reads it (crowd-rig.js).
export function meet(key,place,t,people,alone=true){
  const now=performance.now() // the lifts have clocks of their own
  let g=groups.get(key)
  if(!g||now-g.seen>2000||place!==g.place||people.length!==g.heads.length||people.some((p,i)=>p.id!==g.heads[i])){
    for(const [k,o] of groups)if(now-o.seen>2000)groups.delete(k)
    groups.set(key,g={place,x:0,d:0,y:0,heads:people.map(p=>p.id),child:people.map(p=>p.size<.8),woman:people.map(p=>isWoman(p.look,p.size<.8)),t,said:{who:-1,level:0,t:-9}})
  }
  const dt=clamp(t-g.t,0,.1),n=people.length,held=abs(t-g.said.t)<HELD,said=held?g.said:alone?chat(key%997*.37,place==='school',n,t):quiet,{who}=said
  g.t=t;g.seen=now;g.x=g.d=g.y=0
  people.forEach((p,i)=>{
    const {act}=p,other=people[i===who||who<0?(i+1)%n:who]
    g.x+=p.x/n;g.d+=p.d/n;g.y+=(p.y+1.6*p.size)/n
    act.with=to(act.with||0,who<0?0:1,2.5*dt);act.word=to(act.word||0,who<0?0:i===who?1:-1,5*dt);act.mouth=i===who?said.level:to(act.mouth||0,0,8*dt)
    act.laugh=act.nods=act.away=act.phone=0
    // The first thing said over a drink is a toast.
    act.toast=alone&&!held&&who>=0&&said.j===0&&people.every(p=>p.act.drink>.6)?smooth(.4,.9,said.e)*smooth(2.6,2,said.e):0
    if(alone){act.talk=null;if(!held&&who>=0){listen(act,i,said,!p.act.prop&&p.size>.8);if(i===who)act.nods=act.away=act.phone=0}}
    if(act.laugh)act.mouth=max(act.mouth,act.laugh*(.42+.12*sin(17*t+i)))
    act.toward=wrap(Math.atan2(other.x-p.x,p.d-other.d)-p.yaw)
    act.lower=.9*(p.size-other.size) // a grown-up looks down to a child, and the child up
  })
}
// On their own again, or on their way.
export function part(act,dt){if(act.with){act.with=to(act.with,0,2.5*dt);act.word=to(act.word,0,5*dt);act.mouth=0}}
