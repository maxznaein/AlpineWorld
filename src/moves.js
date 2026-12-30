// What a good skier or rider does between the turns and through them, laid
// over the pose that rider.js makes from the state: up and long as one turn
// is let go, down and further in as the next one is held, the shoulders
// quiet over busy legs, the hands always a little behind the body. Looks
// only: it reads the rider state and never writes to it. A figure that is
// not `lively` (rider.js) gets `still` and stands exactly as it did.
//
// In the figure's frame: x right, y up, -z ahead. Angles as three.js has
// them: yaw + to the left, roll + onto the left side.
import {Quaternion} from 'three'
import {clamp,mix,smooth} from './trails.js'
import {vec} from './mesh.js'
const {abs,atan2,max,sqrt,tanh}=Math

const taps=['m.left','m.right']
const limb=()=>({across:0,ahead:0,up:0,tap:0,knee:0})
const rest=()=>({x:0,y:0,z:0,hips:0,roll:0,chest:0,pitch:0,look:0,level:0,boot:0,trail:0,splay:0,limbs:[limb(),limb()]})
export const still=rest()

// |v| without its corner at nothing.
const size=(v,round)=>sqrt(v*v+round*round)-round

// `o` is the Rider (its springs and its frame time), `r` the state, `k` the
// pose inputs from stance.js read(): the ones that turn with the body are
// eased here, after the feet were placed from the state's own.
export function liven(o,r,k){
  const dt=o.dt,m=o.moves??=Object.assign(rest(),{k:{},edge:0,side:0,since:9,gap:9,snow:0,fall:0,ground:0,at:null})
  // A paused game is drawn again and again at the same moment: hold it.
  if(dt||m.at!==r.time)move(o,r,k,m,dt)
  m.at=r.time
  return Object.assign(k,m.k),m
}
function move(o,r,k,m,dt){
  const on=o.follow('m.on',k.sit||k.rail||k.crash||k.fallen?0:1,16),air=k.air
  // The edge is eased once already: how fast it moves tells where it is going.
  const want=clamp(k.edge+(dt?.1*clamp((k.edge-m.edge)/dt,-12,12):0),-1,1)
  m.edge=k.edge
  // The head goes first, the hips cross over the skis on a curve without corners, the hands trail, and `late` is a turn that has settled.
  const lead=o.follow('m.lead',want,20),sway=o.follow('m.sway',want,12.5),arms=o.follow('m.arms',want,6.5),late=o.follow('m.late',k.edge,3.6)
  // One turn let go and the next not yet taken: the body comes up as it crosses the skis.
  const swap=o.follow('m.swap',smooth(.15,1.3,abs(want-sway))*(1-.75*sway*sway),14),held=size(late,.2)
  const edge=mix(k.edge,sway,on)
  Object.assign(m.k,{edge,deep:1+.36*edge*edge,lean:mix(k.lean,sway,on),mass:mix(k.mass,size(sway,.12),on),transfer:k.transfer*(1-on),pressure:o.follow('m.press',k.pressure,12),wobble:o.follow('m.shake',k.wobble,16)})
  // A bump lifts the skis; the body goes on as it was and the legs give. `soak` is how far it has been left behind.
  const fall=dt?(r.y-m.snow)/dt:0
  m.ground=dt&&r.contact!==false?m.ground+1:0
  o.follow('m.soak',0,9)
  if(m.ground>2)o.springs['m.soak'].v-=clamp(fall-m.fall,-1.5,1.5)
  m.snow=r.y;m.fall=fall
  const left=o.springs['m.soak'].x,soak=(left<0?.17*tanh(left/.17):.07*tanh(left/.07))*on*(1-air)
  // Turns that follow each other within a second or so start off the pole.
  m.since+=dt
  const side=want>.28?1:want<-.28?-1:0
  if(side&&side!==m.side){m.gap=m.since;m.since=0;m.side=side}
  else if(abs(late)<.1&&!side)m.side=0
  const able=clamp(((r.tech??4)-.5)/2),free=on*(1-air)*(1-.85*k.tuck)*(1-k.brake)*(1-.7*k.plough)
  ;(o.board?ride:ski)(o,r,k,m,{lead,sway,arms,late,swap,held,able,free,soak,on,air})
}
function ski(o,r,k,m,{lead,sway,arms,late,swap,held,able,free,soak,on,air}){
  const forward=1-(o.springs.switch?.x||0)
  // Down the hill from where the skis point. A ghost's trace has no gaze: its turns stand in for it.
  const down=(r.gaze===undefined?.4*late:-r.gaze)*forward
  m.x=free*(.045*late-.02*sway)
  // A skier's legs soak the bumps and sink into the turn in rider.js; here the rise between two turns, and a little
  // more sink in a turn that is held (a long carve; a short turn is over before `held` has grown).
  m.y=free*(.1*able*swap-.03*held)
  m.z=free*(.03*held-.035*swap)
  // The skis turn under a chest that stays with the fall line.
  m.hips=free*(.3*down-.13*sway)
  m.chest=free*(.58*down-.2*sway)
  m.roll=free*(.04*sway+.07*late)
  m.pitch=free*(.07*held-.09*swap)
  m.look=-m.chest-.2*free*lead
  m.level=.8*on*(1-air)
  m.boot=.85*on*(1-air)
  m.trail=.05*free
  m.splay=-.1*free
  const reach=smooth(0,.1,m.since)*(1-smooth(.17,.46,m.since))*free*able,tap=reach*(1-.45*smooth(1.1,2,m.gap))
  const behind=.055*(arms-sway),float=.5*(o.follow('m.float',m.y,7)-m.y)
  for(let i=0;i<2;i++){
    const s=i?1:-1,l=m.limbs[i],own=s===m.side?1:0
    l.tap=o.follow(taps[i],tap*own,28)
    l.across=free*(behind+.045*s)
    // The pole plant is rider.js's own swing: no second lift or reach here. The inside hand floats up in a turn; the
    // outside one is not pushed down to match (from the skier's low hands that put it under where either pose had it).
    const tilt=s*(.074*sway+.04*lead)
    l.ahead=free*(.02-.05*s*sway)
    l.up=free*(.5*(tilt+size(tilt,.02))+float)
  }
}
function ride(o,r,k,m,{lead,sway,arms,late,swap,held,able,free,soak,on,air}){
  const heel=.5-.5*clamp(late*2,-1,1)
  // The board comes back under the rider as a turn ends.
  m.x=-.05*free*late
  m.y=soak+free*(.09*able*swap-.06*held)
  m.z=free*(.03*held-.05*swap)
  // Head, then shoulders, then hips: each opens the turn for the next.
  m.hips=-free*(.082*sway+.1*lead)
  m.chest=-free*(.2*sway+.24*lead+.1*(lead-late))
  // On the toes the back stays long over hips pushed at the snow; on the heels the rider sits.
  m.roll=free*(.1*sway+.13*late)
  m.pitch=free*(mix(-.1,.09,heel)*held-.07*swap)
  m.look=-m.chest-.25*free*lead
  m.level=.7*on*(1-air)
  const behind=.08*(arms-sway),float=.6*(o.follow('m.float',m.y,7)-m.y)
  for(let i=0;i<2;i++){
    const l=m.limbs[i]
    // The front knee steers and the back one comes after it.
    l.knee=free*.3*((i?arms:lead)-sway)
    l.across=free*behind
    l.ahead=0
    l.up=free*float
  }
}

// A ski boot lets the shin lean forward and hardly at all sideways. Turn
// the knee about the line from ankle to hip until the shin stands in its
// boot: that is how the knees go into a turn before the hips do.
const line=vec(),across=vec(),front=vec()
export function inBoot(bend,ankle,hip,right,amount){
  const d=line.copy(hip).sub(ankle).length()
  line.multiplyScalar(1/d)
  const along=clamp((.428*.428-.444*.444+d*d)/(2*d),0,d),out=sqrt(max(.000005,.428*.428-along*along))
  const tilt=line.dot(right),room=sqrt(1-tilt*tilt)
  const u=clamp(-along*tilt/(out*room),-.92,.92)
  across.copy(right).addScaledVector(line,-tilt).multiplyScalar(1/room)
  front.crossVectors(line,across)
  if(front.dot(bend)<0)front.negate()
  return bend.lerp(across.multiplyScalar(u).addScaledVector(front,sqrt(1-u*u)).multiplyScalar(bend.length()),amount)
}
// Eyes stay with the horizon: roll the head about where it looks until it is that much nearer level.
const seen=new Quaternion(),sideways=vec(),upright=vec()
export function level(head,parents,amount){
  seen.identity()
  for(const g of parents)seen.multiply(g.quaternion)
  seen.multiply(head.quaternion)
  sideways.set(1,0,0).applyQuaternion(seen);upright.set(0,1,0).applyQuaternion(seen)
  head.rotateZ(-amount*atan2(sideways.y,upright.y))
}
