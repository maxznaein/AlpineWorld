// The crowd's skeleton. Solved here, one person at a time, and read by the shader in crowd-rig.js as one row of a
// float texture: for every bone a quaternion and an offset, then the fourteen steady texels of crowd-people.js
// dressed(), the first two of which are body sizes.
import * as T from 'three'
import {clamp,mix,smooth} from './trails.js'

const {sin,cos,sqrt,abs,PI}=Math
// PELVIS..HEM follow the body; each side then has its own twelve, from SIDE on.
export const PELVIS=0,SPINE=1,CHEST=2,NECK=3,HEAD=4,HEM=5,SIDE=6,THIGH=0,KNEE=1,SHIN=2,FOOT=3,SKI=4,SHOULDER=5,UPPER=6,ELBOW=7,FORE=8,HAND=9,POLE=10
// After the two sides: what is held in both hands, and what stands on the snow beside them.
export const TOOL=SIDE+22,GROUND=SIDE+23,BONES=SIDE+24,SIZES=8*BONES,WIDTH=2*BONES+14
export const at=(bone,side)=>SIDE+bone+(side>0?11:0)
// Metres. A limb is modelled straight, with its middle joint at the origin.
export const thigh=.43,shin=.42,upper=.29,fore=.26,ankle=.125,atlas=.585,collar=.52,LAIN=.2
const Q=Array.from({length:BONES},()=>new T.Quaternion()),P=Array.from({length:BONES},()=>new T.Vector3())
const v=()=>new T.Vector3(),euler=new T.Euler(),basis=new T.Matrix4()
const A=v(),E=v(),pole=v(),u=v(),bend=v(),axis=v(),y1=v(),z1=v(),tip=v(),turned=new T.Quaternion(),heading=new T.Quaternion(),UP=v().set(0,1,0)
const turn=(q,x,y,z)=>q.setFromEuler(euler.set(x,y,z,'YXZ'))
// Halfway between two rotations is their sum, brought back to length one.
const half=(q,a,b)=>{const s=a.dot(b)<0?-1:1;return q.set(a.x+s*b.x,a.y+s*b.y,a.z+s*b.z,a.w+s*b.w).normalize()}
// Bone i carries the point p of its own space to `to`.
const pin=(i,x,y,z,to)=>P[i].set(x,y,z).applyQuaternion(Q[i]).negate().add(to)
const point=(out,i,x,y,z)=>out.set(x,y,z).applyQuaternion(Q[i]).add(P[i])
const aim=(q,x,y)=>q.setFromRotationMatrix(basis.makeBasis(x,y,z1.crossVectors(x,y)))
// Two bones from A to E with the joint toward `pole` (sign 1: a knee, bending forward; -1: an elbow, backward),
// and a third at the joint turned half as far, so the cloth keeps its girth round the bend.
function limb(first,l1,l2,sign){
  u.subVectors(E,A)
  const d=clamp(u.length(),.3*(l1+l2),.998*(l1+l2))
  u.normalize();E.copy(A).addScaledVector(u,d)
  bend.copy(pole).addScaledVector(u,-u.dot(pole)).normalize()
  const a=(l1*l1-l2*l2+d*d)/(2*d),joint=P[first+1].copy(A).addScaledVector(u,a).addScaledVector(bend,sqrt(Math.max(0,l1*l1-a*a)))
  axis.crossVectors(bend,u).multiplyScalar(sign)
  aim(Q[first],axis,y1.subVectors(A,joint).normalize())
  aim(Q[first+2],axis,y1.subVectors(joint,E).normalize())
  half(Q[first+1],Q[first],Q[first+2])
  P[first].copy(joint);P[first+2].copy(joint)
}
// What else they are doing (crowd-people.js idle()): nothing.
export const usual={laugh:0,crouch:0,drill:0,haul:0,fuss:0,how:'',bowl:0,bask:0,toast:0,to:0,tray:0,kneel:0,plant:1,reach:0,low:0,shift:0,look:0,goggles:0,gloves:0,talk:0,listen:0,point:0,film:0,sit:0,brush:0,stamp:0,read:0,pocket:0,wave:0,shuffle:0,carry:0,apart:0,left:0,right:0,clock:0,easy:0,tilt:0,both:0,hand:1,tool:0,work:0,drink:0,sip:0,seat:0,cam:0,tow:0,bed:null,loose:0,floor:0,hold:0,duck:0,prop:0,strap:0,clap:0,bell:0,cheer:0,woe:0,thumb:0,fright:0,twist:0,nod:0,back:0,from:0,nerve:0,guard:0,whistle:0,call:0}
const plain={leg:1,arm:1,torso:1,head:1,legs:1,arms:1,wide:1,deep:1,stoop:0}
// kind as in crowd-rig.js. t phase, speed 0..1, edge lean into the turn (the whole figure is rolled by it),
// style 1 snowplough, 2 tuck; rate, how fast that lean is changing, and late, the lean the upper body has got to;
// fall 0..1 and lie, the angle they lie at. Writes 4*WIDTH floats at `o`.
export function pose(out,o,kind,t=0,speed=0,edge=0,style=0,fall=0,lie=0,size=plain,rate=0,late=edge,now=usual){
  const ski=kind===0,board=kind===1,walk=kind===2,seat=kind===3
  // Knocked over by the rider, or by somebody sliding into them (folk.js sprawl): [arms, sit, lean, bend], see sprawled() below.
  // `laid`: how much of whatever else they were doing that leaves.
  const sp=(ski||board)&&now.sprawl||null,laid=sp?clamp(3*Math.max(sp[0],sp[1])):0
  // The exercise of a class: down in the knees and up again in a snowplough, both arms out in front.
  const drill=ski?now.drill*(1-fall):0,bob=drill*(.5-.5*Math.cos(2.1*now.clock))
  const green=style===1&&!fall?1:0,plough=ski?Math.max(green,drill):0,carver=style===3?1:0,tuck=style===2&&!fall?speed:0,lean=fall?0:edge,idle=1-speed
  // Hips and knees go first into the next turn, the shoulders follow. `deep` is |lean| without a corner at the change of edge.
  const lead=fall?0:lean+clamp(.17*rate,-.26,.26),calm=fall?0:late*(1+.3*carver),deep=sqrt(lean*lean+.01)-.1
  const l1=thigh*size.leg,l2=shin*size.leg,a1=upper*size.arm,a2=fore*size.arm,sway=sin(t*.42)*idle*(1-fall)
  // Standing about: the weight on one leg, a word with a friend, goggles or a glove to see to.
  const up=(1-fall)*(1-laid),shift=now.shift*up*(walk?1:board?0:.45),talk=now.talk*up,shown=now.point*up,film=now.film*up,sit=now.sit*up,brush=now.brush*up,read=now.read*up,wave=now.wave*up,work=walk?now.work*up:0,busy=Math.max(now.goggles,now.gloves,film)*up
  // Cold feet, small steps forward in a queue, and getting into or out of the bindings (0 in, 1 out, for each foot).
  const beat=now.clock*7.5,kit=ski?Math.max(now.apart,now.left,now.right)*up:0,into=kit*(1-.6*abs(now.left-now.right))
  // A shovel: pushed into the snow, lifted and emptied to one side; a broom: strokes across.
  const digs=now.tool===1?work:0,beat2=(now.clock/2.8)%1,push=smooth(0,.4,beat2)*(1-smooth(.85,1,beat2)),toss=smooth(.42,.64,beat2)*(1-smooth(.85,1,beat2)),stroke=sin(now.clock*2.4)
  // On a board the two edges look nothing alike: back in a chair over the heels, or knees and hips pushed in over the toes.
  const edgy=board?clamp(lead/.38,-1.2,1.2):0,both=board?.5*sqrt(edgy*edgy+.04)-.1:0,heel=both+.5*edgy,toe=both-.5*edgy
  // Hips.
  const free=fall?0:speed*(1-tuck),low=.04*now.low*free
  const sink=ski?.03+.24*now.crouch*up+.1*bob+low+.05*speed+(.13+.12*carver)*deep+.07*plough+.17*tuck:board?.05+low+.05*speed+.16*deep+.1*heel:walk?.015*speed*(1+cos(2*t)):0
  const legs=(l1+l2)/(thigh+shin),yaw=board?1.25:0
  tip.set(
    ski?-(.13+.13*carver*speed-.36*plough)*lead+.03*sway:board?-.13*lead-.1*heel+.09*toe:walk?.03*sway:0,
    seat?.45+.12*now.floor:(walk?.945:board?.89:.905)*legs-sink,
    ski?-.05-.42*sink-.06*tuck:seat?-.01:0)
  // Standing in a queue: legs nearly straight, and upright however the snow lies under the skis (`tilt`).
  const easy=ski?now.easy*up*(1-.4*now.shuffle):0,tilt=ski?now.tilt*up:0
  if(ski&&easy){tip.y+=.045*easy;tip.z+=.03*easy;const y=tip.y-ankle,z=tip.z;tip.y=ankle+y*cos(tilt)+z*sin(tilt);tip.z=z*cos(tilt)-y*sin(tilt)}
  const pitch=(ski?.24-.13*easy+.09*speed+.2*deep+.62*tuck:board?.2+.1*speed+.17*(lean+deep)+.1*deep+.2*heel-.22*toe:walk?.03+.05*speed:.2)-tilt
  // Back from somebody who comes too close: `from` is where from, for the body; the hips and one foot go, the shoulders lean.
  const gone=now.back?now.nerve*smooth(0,1,now.back)*up:0,ax=gone*sin(now.from),az=gone*cos(now.from),bx=-gone*sin(now.from+yaw),bz=-gone*cos(now.from+yaw),foot=abs(bx)>.3*gone?Math.sign(bx):now.hand
  if(gone){const far=walk?.15:.08;tip.x+=far*bx;tip.z+=far*bz;tip.y-=.035*gone}
  // Sat down on the snow beside the skis, or behind the board: knees up, hands on them.
  tip.y-=.13*digs*(1-.4*toss);tip.z-=.06*digs
  // Under the door of a cabin, with what they carry held lower.
  const duck=walk?now.duck:0,hold=walk?now.hold:0,plank=walk&&now.prop===11
  if(duck){tip.y-=.27*duck;tip.z-=.1*duck}
  const bench=walk?now.seat:0,kneel=walk?now.kneel:0
  if(kneel){tip.y-=.43*kneel*legs;tip.z-=.04*kneel}
  if(bench)tip.set(0,bench,-.02)
  // Bent down to the buckles of a boot.
  const boot=now.how==='boot'?now.fuss*up:0,bask=bench?now.bask*up:0
  if(boot){tip.y-=.27*boot;tip.z-=.2*boot}
  if(sit)tip.lerp(board?y1.set(-.46,.16,0):y1.set(.3,.16,-.3),sit)
  turn(Q[PELVIS],bench?-.16:mix(pitch*.45-.16*toe,-.3,sit)-.12*az,yaw+(ski?.16*lead:walk?.12*speed*sin(t):0),(ski?-.2*lead-.12*calm-.04*sway:board?0:-.05*sway)+(walk?.03*speed*cos(t):0)-.09*shift+.12*ax)
  // On a board the body faces across it, so staying upright over the edge is a pitch, not a roll.
  turn(Q[CHEST],mix(pitch,.16+.05*sin(t*.7)+.5*now.strap,sit)+.42*brush+.2*into+.06*read+(now.tool===1?.62-.2*toss:now.tool?.26:.34)*work+(bench?.05-.06*now.sip-.3*bask:0)+1.05*boot+(seat?.16*now.loose-.12*now.floor:0)+size.stoop+.6*duck+.2*fall+.05*now.gloves*up+now.laugh*(.05+.022*sin(t*8.6))-.34*az,yaw+(.22*now.look+now.twist)*up+.07*talk*sin(t*1.1)+(now.tool===1?-.42*toss:now.tool?.16*stroke:0)*work+(ski?.3*calm:board?-.12-.3*lead:walk?-.12*speed*sin(t):.06*sway),(ski?-.62*calm+.03*sway:.04*sway)+.05*shift+.34*ax)
  half(Q[SPINE],Q[PELVIS],Q[CHEST])
  // Lying on their side, the snow is LAIN from the middle of them (folk.js lifts them by it): the lower shoulder rests on it.
  const over=Math.sign(lie)
  tip.x+=.05*shift;tip.y-=.012*abs(shift)
  tip.x+=(board?.1*over-.05:.05*over)*fall
  P[PELVIS].copy(tip)
  point(tip,PELVIS,0,.14*size.torso,0);pin(SPINE,0,.14*size.torso,0,tip)
  point(tip,SPINE,0,.27*size.torso,0);pin(CHEST,0,.27*size.torso,0,tip)
  // The head stays level and looks where they are going.
  turn(Q[HEAD],.06+.12*tuck+green*speed*(.34+.16*sin(t*.33))+up*(.42*now.gloves+.4*read+.4*into-.25*duck+(now.tool?.42:.5)*work-.16*now.sip-.06*abs(now.look)+now.nod+.06*now.listen*sin(t*2.1)+.22*now.woe-.1*now.cheer-.24*now.laugh-.5*bask+.2*boot)+.05*talk*sin(t*2.9),(board?.42:0)-.2*lead+.32*sin(t*.39)*idle*up*(1-Math.min(1,Math.max(busy,talk,now.listen,shown,read,wave,into,work)))+.85*now.look*up,.07*now.listen*sin(t*.8)*up+(ski?-.85:board?-.5:0)*lean)
  half(Q[NECK],Q[CHEST],Q[HEAD])
  point(tip,CHEST,0,collar*size.torso,-.012);pin(NECK,0,collar-atlas,-.012,tip)
  point(tip,NECK,0,0,0);P[HEAD].copy(tip)
  for(const s of [-1,1]){
    const b=at(0,s)
    // Feet stay on the snow: the figure is rolled, so the snow runs across it at a slant and the outside leg is the long one.
    const own=turned
    if(ski){
      const x=s*(.115+.03*speed+.035*carver*speed+.185*plough)
      E.set(x,ankle-x*Math.tan(lean),-s*.1*lean)
      turn(own,0,-s*.31*plough,s*.14*plough)
      pole.set(-.6*lead-.26*s*plough+.04*s,0,1)
      E.z+=.13*s*now.shuffle*up*sin(now.clock*5.5)
    }else if(board){
      E.set(0,ankle,-s*.25)
      turn(own,0,PI/2+s*.24,0)
      pole.set(1,0,-s*.45+.4*lead)
    }else if(walk){
      const f=t+(s>0?0:PI),fwd=cos(f),lift=Math.max(0,-sin(f))
      // The leg without the weight stands a little forward, its knee slack.
      const slack=Math.max(0,-s*shift)
      E.set(s*(.095+.035*idle+.02*slack),ankle-.02+speed*(.09*lift+.05*Math.max(0,-fwd)**2),speed*.31*fwd+idle*.03*s+.07*slack)
      turn(own,speed*(.42*Math.max(0,-fwd)-.22*Math.max(0,fwd)),s*.16,0)
      pole.set(s*.14,0,1)
      // Down on the right knee, the other foot in front.
      if(gone&&s===foot){E.x+=.26*bx;E.z+=.3*bz;E.y+=.09*sin(PI*now.back)}
      if(kneel){E.lerp(tip.set(s*.12,s>0?ankle+.05:ankle,s>0?-.4:.27),kneel);own.slerp(turn(Q[b+FOOT],s>0?.9:0,s*.12,0),kneel)}
      if(bench){E.set(s*(.1+.02*size.wide),ankle,bench<.4?.62:.4+.05*s*now.hand);turn(own,bench<.4?-.3:0,s*.12,0);pole.set(s*.25,1,.5)}
    }else{
      const swing=.06*sin(t+s)+.03*sin(.76*t)
      // `loose` 0..1: how they let the legs hang, apart or together; in a cabin the boots are on the floor.
      const hang=1-now.floor,l=now.loose
      E.set(s*(.115+.05*l),ankle+.01+hang*(.05*swing*swing+.03*l*s),.38-.1*now.floor+hang*swing*(1+l))
      turn(own,hang*(-.5*swing-.12*l),s*(.04+.2*l),0)
      pole.set(s*.12,.6,1)
    }
    if(now.stamp)E.y+=.1*now.stamp*up*Math.max(0,sin(beat+(s>0?0:PI)))
    if(fall){
      // The upper leg folds over the lower one.
      E.lerp(s===over?tip.set(-s*.02,.34,.2):tip.set(s*.1,.17,-.1),fall)
      own.slerp(turn(Q[b+FOOT],s===over?.1:.5,0,0),fall)
      pole.lerp(tip.set(s*.3,0,1),fall)
    }
    // The skis lie on the snow a little apart; a foot out of its binding stands between them, and is lifted over to it.
    const out_=s<0?now.left:now.right,flat=E.x+s*.17*now.apart
    if(kit){E.x=mix(flat,s*.09,out_);E.y+=.14*sin(PI*out_)}
    point(A,PELVIS,s*.092*size.wide,0,0)
    limb(b+THIGH,l1,l2,1)
    Q[b+FOOT].copy(own);P[b+FOOT].copy(E)
    Q[b+SKI].copy(own);P[b+SKI].copy(E)
    if(kit){P[b+SKI].x=flat;P[b+SKI].y=ankle}
    if(now.carry&&walk){
      // Both skis on the right shoulder, sole to sole and on edge, the tips down in front.
      Q[b+SKI].copy(Q[CHEST]).multiply(turn(turned,.3,-.1,s*PI/2))
      point(tip,CHEST,(.17+s*.016)*size.wide,.535*size.torso,.02);pin(b+SKI,0,-ankle,.12,tip)
      if(hold){
        // Or stood upright on their tails at the right side, soles together.
        Q[b+SKI].slerp(turn(turned,-PI/2+.08+.8*duck,0,s*PI/2),hold)
        point(tip,b+SKI,0,-ankle,-.685).sub(P[b+SKI]) // from the bone to the tail
        P[b+SKI].lerp(y1.set(.31*size.wide+s*.016+.2*now.drink,.03+.05*speed+.14*duck-.17*now.drink,.16-.3*duck).sub(tip),hold) // stuck in the snow while they drink
      }
      own.copy(Q[b+FOOT])
    }else if(board){Q[b+SKI].identity();P[b+SKI].set(0,0,0)}
    else if(ski&&fall&&s>0){
      // One ski comes off and lies flat beside them.
      turn(Q[b+SKI],0,-1.3*fall,0).premultiply(turn(own,0,0,-lie))
      P[b+SKI].set(Math.sign(lie)*.8*fall+E.x*(1-fall),ankle-.2*fall,-.45*fall).applyQuaternion(own)
    }
    // Arms: where the hand is from the shoulder, turned with the chest but not tipped with it.
    point(A,CHEST,s*.176*size.wide,.438*size.torso,-.012)
    // The pole on the inside of the coming turn is planted as the edges change.
    // Quick turns leave it no less time.
    const plant=ski?smooth(.15,.9,-s*rate)*Math.exp(-((lean/(.15+.06*Math.min(4,abs(rate))))**2))*speed*(1-tuck)*now.plant:0
    if(ski)E.set(mix(s*.125,-s*.08,tuck),mix(-.31,-.15,tuck)+.06*plant+.035*now.reach*free,mix(.27,.36,tuck)+.16*plant+.07*now.reach*free)
    else if(board)E.set(s*(.27+.06*deep),-.36+.1*deep+.05*speed*sin(t*.81+s)+.07*s*now.reach*free,.1+.06*sin(t*.61)*speed+.16*heel-.1*toe)
    else if(walk)E.set(s*.075,-.505,.05-s*.17*speed*cos(t))
    else E.set(s*mix(-.03,.05,now.loose),mix(-.33,-.29,now.loose),mix(.27,.35,now.loose))
    // A beginner's arms are out for balance, stiff on skis, and never quite still.
    if(ski&&(green||now.fright))E.lerp(tip.set(s*.29,-.32+.05*sin(t*1.3+2*s)+.03*sin(t*2.9+s),.31),.85*Math.max(green*speed,now.fright))
    else if(green&&!walk)E.add(tip.set(s*.1,.06+.05*sin(t*1.3+2*s)+.03*sin(t*2.9+s),0).multiplyScalar(speed))
    pole.set(s*(ski?.5:board?.35:.6),ski?-.6:board?-.5:-.1,-1+.6*tuck)
    if(gone)E.lerp(tip.set(s*.2,-.14,.3),.75*gone)
    // Hands that talk, the one more than the other; hands that pull at a glove, one at the wrist of the other.
    const main=s===now.hand
    if(talk)E.lerp(tip.set(s*.07,-.25+.07*sin(t*2.3+s),.29+.05*sin(t*1.7)),talk*(main?.9:.45))
    if(now.gloves)E.lerp(main?tip.set(-s*.15,-.235,.27+.015*sin(t*5)):tip.set(-s*.09,-.3,.27),now.gloves*up)
    if(drill)E.lerp(tip.set(s*.19,-.13-.05*bob,.43),drill)
    // The two shafts of the rescue sledge, one in each hand behind the hips.
    if(now.haul&&ski)E.lerp(tip.set(s*.12,-.42+clamp(now.bed[1],-.3,.2),-.1),now.haul)
    // An arm out toward what they look at, the pole along it; or a phone up before the eyes in both hands.
    const aims=shown&&(now.look<0?s<0:s>0)?shown:0,way=1.07*now.look-(board?.3:0)
    if(aims)E.lerp(tip.set(.5*sin(way),-.02+.02*sin(t*3.1),.5*cos(way)),aims)
    if(film){E.lerp(tip.set(.4*sin(way)+s*.07*cos(way),.13,.4*cos(way)-s*.07*sin(way)-.03),film);pole.lerp(tip.set(s*.5,-1,-.1),film)}
    if(sit)E.lerp(tip.set(s*.1,-.27,.3),sit)
    // Both hands down to the strap over the back foot, pulling it tight.
    // Clapping; ringing a bell; both arms up; or the hands over the helmet: they have seen a fall.
    if(now.clap){E.lerp(tip.set(-s*(.15-.13*abs(sin(now.clock*8.5))),-.19,.31),now.clap);pole.lerp(tip.set(s,-.7,-.2),now.clap)}
    if(now.bell&&s>0){E.lerp(tip.set(.05,.02+.05*sin(now.clock*13),.36),now.bell);pole.lerp(tip.set(1,-.6,-.2),now.bell)}
    if(now.cheer){E.lerp(tip.set(s*(.17+.03*sin(now.clock*6+s)),.47+.04*sin(now.clock*7),.07),now.cheer);pole.lerp(tip.set(s,-.2,.1),now.cheer)}
    if(now.woe){point(tip,HEAD,s*.13*size.head,.17*size.head,.03);E.lerp(tip.sub(A).divideScalar(size.arm),now.woe);pole.lerp(tip.set(s,0,.25),now.woe)}
    if(now.thumb&&s>0){E.lerp(tip.set(.05,-.06,.4),now.thumb);pole.lerp(tip.set(.35,-1,-.1),now.thumb)}
    const w=now.fuss*up,{how}=now,c=now.clock
    if(w&&(how==='radio'||how==='snack')&&s>0){
      const bite=how==='snack'?smooth(-.3,.5,sin(1.5*c)):1 // up to the mouth, and down again to chew
      point(tip,HEAD,.05-.02*bite,-.05-.16*(1-bite),.17+.1*(1-bite));E.lerp(tip.sub(A).divideScalar(size.arm),w);pole.lerp(tip.set(.8,-.8,0),w)
    }else if(w&&how==='cream'){
      // Sun cream, rubbed over both cheeks.
      point(tip,HEAD,s*(.075+.015*sin(6*c)),.02+.03*sin(6*c+1.5),.13);E.lerp(tip.sub(A).divideScalar(size.arm),w);pole.lerp(tip.set(s*.8,-.8,0),w)
    }else if(w&&how==='selfie'&&s>0){E.lerp(tip.set(-.02,.12,.54),w);pole.lerp(tip.set(.6,-1,0),w)}
    else if(boot){
      if(s>0)tip.copy(P[b+FOOT]).sub(A).add(y1.set(.03,.17+.02*sin(7*c),.09)).applyQuaternion(heading.setFromAxisAngle(UP,-yaw));else tip.set(-.03,-.45,.2)
      E.lerp(tip,boot)
    }
    if(now.strap)E.lerp(tip.set(-.09+s*.06,-.4+.03*sin(now.clock*7+s),.4),now.strap)
    // A phone in one hand and a finger of the other on it, or the two ends of a map; an arm up high; a hand on the skis.
    if(read){E.lerp(now.prop===2?tip.set(-s*.0+s*.02,-.17,.34):s>0?tip.set(-.1,-.13,.33):tip.set(.17,-.2,.27+.012*sin(now.clock*9)),read);pole.lerp(tip.set(s*.6,-1,-.1),read)}
    if(wave&&main){E.lerp(tip.set(s*(.2+.09*sin(now.clock*8)),.42,.1),wave);pole.lerp(tip.set(s,-.35,-.1),wave)}
    if(into)E.lerp(tip.set(s*.16,-.36,.3),.7*into)
    if(now.carry&&walk&&s>0){const w=now.carry*(1-hold)*(plank?0:1);E.lerp(tip.set(.0,-.0,.36),w);pole.lerp(tip.set(.5,-1,-.1),w)}
    // Slapping the snow off the trousers and the front of the jacket.
    if(brush)E.lerp(tip.set(s*(.02+.05*sin(t*1.1)),-.4+.09*sin(t*5.2+2*s),.17+.03*sin(t*5.2+2*s)),brush)
    if(fall){
      // The upper hand comes down in front of the chest; the lower arm lies on the snow past the head, elbow and all.
      // A snowboarder faces across the board, so they land on their front or back with both arms out on the snow.
      E.lerp(board?tip.set(s*.3,.2,-1.1*(A.x+over*(LAIN-.06))-.14*s):s===over?tip.set(-s*.2,-.05,.42):tip.set(-s*.03,.36,.3),fall)
      pole.lerp(board?tip.set(s,-.6,-.47*s):s===over?tip.set(s,-.3,-.6):tip.set(-s*.12,-.6,.8),fall)
    }
    turn(own,0,yaw+(ski?.3*calm:board?-.12-.3*lead:0),ski?-.5*calm:0)
    E.multiplyScalar(size.arm).applyQuaternion(own).add(A);pole.applyQuaternion(own)
    const lift=now.goggles*up*(main||now.both?1:0)
    if(lift){
      // Fingers on the frame of the goggles, the elbow out to the side.
      point(tip,HEAD,s*.125*size.head,(.03+.012*sin(t*4))*size.head,.15*size.head)
      E.lerp(tip,lift);pole.lerp(tip.set(s,-.7,.1).applyQuaternion(own),lift)
    }
    // An arm up before the face against flying snow; two fingers at the lips; both hands round the mouth to call.
    const guard=main?now.guard*up:0,call=Math.max(now.call,main?now.whistle:0)*up*(1-guard)
    if(guard){point(tip,HEAD,-s*.05*size.head,.09*size.head,.25*size.head);E.lerp(tip,guard);pole.lerp(tip.set(s,-.75,.15).applyQuaternion(own),guard)}
    if(call){point(tip,HEAD,s*(now.whistle?.03:.09)*size.head,-.06*size.head,(now.whistle?.17:.14)*size.head);E.lerp(tip,call);pole.lerp(tip.set(s*.8,-.8,0).applyQuaternion(own),call)}
    if(walk&&(bench||now.tray||now.bowl||now.drink||now.cam||now.tow||work&&!now.tool)){
      // In the lap, or at the runners of the sledge; round a mug, up to the lips to drink; on a camera before the chest; behind them on
      // the rope; or rubbing at what is in front of them (wax on a ski, the side of a snowman). By the body, not by the shoulder.
      const chest=tip.copy(A).y,lap=bench>0&&bench<.4
      let to=0
      if(bench){to=1-Math.max(wave,talk);tip.set(s*(lap?.24:.13),bench+(lap?.06:.17),lap?.2:.3)}
      if(now.drink&&s>0){to=now.drink;tip.set(mix(.13,.035,now.sip),mix(chest-.27,chest+.13,now.sip),mix(.3,.2,now.sip)+P[CHEST].z*.5)}
      // Mugs together, toward the friend; soup, the bowl in the left hand and the spoon in the other.
      if(now.toast&&s>0){const a=clamp(now.to,-1,1);tip.lerp(y1.set(.38*sin(a)+.05,chest+.02,.38*cos(a)),now.toast)}
      if(now.bowl){to=now.bowl;if(s>0)tip.set(.045,mix(chest-.22,chest+.04,now.sip),mix(.33,.26,now.sip)+P[CHEST].z*.5);else tip.set(-.07,chest-.27,.31+P[CHEST].z*.5)}
      if(now.tray&&s<0){to=1;tip.set(-.25,chest+.02,.2)}
      if(now.cam&&film<1){to=1-film;tip.set(s*.085,chest-.3,.24)}
      if(now.tow&&s>0){to=1;tip.set(.16,.72*legs,-.3)}
      if(work&&!now.tool){to=work;tip.set(s*.1+(s>0?.2:.06)*sin(now.clock*3.4),(mix(.93,1.0,s>0?.5+.5*sin(now.clock*1.7):0)-.38*kneel)*legs,.44)}
      E.lerp(tip,to);pole.lerp(tip.set(s*.7,-1,-.35),to)
    }
    if(walk&&now.pocket&&!(s>0&&now.drink)){
      // In the pockets of the jacket, elbows out; with a mug only the other hand.
      const to=now.pocket*up*(1-wave);E.lerp(tip.set(s*.155*size.wide,P[PELVIS].y+.1,.06),to);pole.lerp(tip.set(s,-.25,-.55),to)
    }
    if(s>0&&(hold||plank)){
      // The hand on the skis or the board; under the arm the board lies on the fingers.
      const to=(plank?1:hold)*(1-read)*(1-now.drink)*(1-now.fuss)
      tip.set(.31*size.wide,mix(.7,1.06,hold)*legs-.2*duck,mix(.05,.2,hold)+.12*duck);if(!plank)tip.set(.3*size.wide,1.06*legs-.2*duck,.2+.12*duck)
      E.lerp(tip,to);pole.lerp(tip.set(.7,-.8,-.6),to)
    }
    if(now.tool&&walk){
      // One hand low on the shaft, the other near its end, which it leaves to wave. At rest the tool stands on the snow.
      const low=s<0,y=now.tool===1?.86:1.07
      if(low)tip.set(-.08,y,.3);else tip.set(-.06,y+.24,.29)
      if(work)tip.lerp(now.tool===1?(low?y1.set(-.05-.27*toss,.74+.14*toss,.5+.17*push-.08*toss):y1.set(.04+.05*toss,1.1,.3+.12*push-.06*toss)):(low?y1.set(-.05+.17*stroke,.95,.37):y1.set(.03-.05*stroke,1.24,.2)),work)
      tip.y*=legs
      const hold=low?1:1-wave
      E.lerp(tip,hold);pole.lerp(tip.set(s*.8,-.8,-.3),hold)
    }
    limb(b+UPPER,a1,a2,-1)
    half(Q[b+SHOULDER],Q[b+UPPER],Q[CHEST])
    // The sleeve hangs from the shoulder joint, whatever turns it.
    pin(b+SHOULDER,0,a1,0,A)
    Q[b+HAND].copy(Q[b+FORE]);P[b+HAND].copy(E)
    if(now.carry&&walk&&s>0){
      // Both poles in the other hand.
      const l=at(POLE,-1);Q[b+POLE].copy(Q[l]);P[b+POLE].copy(P[l]);P[b+POLE].x+=.02
    }else if(ski||now.carry&&walk){
      // The basket hangs just over the snow, trailing further back with speed.
      point(A,b+HAND,0,-.062,.012)
      const drop=clamp((A.y+A.x*Math.tan(lean)-.03-.16*speed*(1-plant)-.2*tuck)/1.12,-.4,.985),back=sqrt(1-drop*drop)
      // Planted, the basket swings through to the front.
      y1.set(-s*.26*back,drop,mix(.965,-.35,Math.max(plant,busy,.6*talk))*back)
      if(aims)y1.lerp(tip.set(-sin(way),.02,-cos(way)).applyQuaternion(heading.setFromAxisAngle(UP,yaw)),aims)
      // Dropped, it lies on the snow from the hand on.
      if(fall){
        const up=clamp((A.x*over+LAIN-.04)/1.1,-.4,.6),flat=sqrt(1-up*up)
        y1.lerp(tip.set(over*up,.53*flat,-.85*flat),fall)
      }
      y1.normalize();axis.set(1,0,0).addScaledVector(y1,-y1.x).normalize()
      aim(Q[b+POLE],axis,y1);P[b+POLE].copy(A)
    }else{Q[b+POLE].identity();P[b+POLE].set(0,0,0)}
  }
  Q[TOOL].identity();P[TOOL].set(0,0,0);Q[GROUND].identity();P[GROUND].set(0,0,0)
  if(now.tool&&walk){
    point(P[TOOL],at(HAND,-1),0,-.062,.012);point(E,at(HAND,1),0,-.062,.012)
    y1.subVectors(E,P[TOOL]).normalize().lerp(UP,wave).normalize();axis.set(1,0,0).addScaledVector(y1,-y1.x).normalize()
    aim(Q[TOOL],axis,y1)
  }
  if(plank){
    turn(Q[TOOL],0,0,PI/2).slerp(turn(turned,-PI/2+.06+.8*duck,0,0),hold)
    P[TOOL].set(mix(.27,.33,hold)*size.wide,mix(.86,.79,hold)+.04*speed*hold,mix(.02,.2,hold))
  }
  if(now.tray){P[TOOL].copy(P[at(HAND,-1)]);P[TOOL].y+=.07}
  if(now.prop===12){
    point(P[TOOL],at(HAND,1),0,-.062,.012);turn(Q[TOOL],.9*now.bell*sin(now.clock*13),0,.3*now.bell*sin(now.clock*13+1))
  }
  if(now.cam){
    // Between the hands, level, pointing where they look.
    P[TOOL].copy(P[at(HAND,-1)]).add(P[at(HAND,1)]).multiplyScalar(.5);P[TOOL].y+=.03;P[TOOL].z+=.05
    turn(Q[TOOL],.5*(1-film),1.07*now.look,0)
  }
  if(now.bed){P[GROUND].fromArray(now.bed);turn(Q[GROUND],now.bed[3]||0,0,now.bed[4]||0)}
  if(sp)sprawled(sp,board,l1,l2,a1,size)
  // The skirt of the jacket goes some of the way with the thighs.
  half(turned,Q[at(THIGH,-1)],Q[at(THIGH,1)])
  Q[HEM].copy(Q[PELVIS]).slerp(turned,.6);P[HEM].copy(P[PELVIS])
  // Written out: toArray() of three.js, called with all kinds of arrays, took a fifth of the crowd's time.
  for(let i=0,k=o;i<BONES;i++,k+=8){const q=Q[i],p=P[i];out[k]=q._x;out[k+1]=q._y;out[k+2]=q._z;out[k+3]=q._w;out[k+4]=p.x;out[k+5]=p.y;out[k+6]=p.z;out[k+7]=0}
  return sized(out,o+SIZES,size)
}
// A skier or boarder who has been knocked over (folk.js sprawl; crowd-rig.js person() `fall`). Done to the bones of the figure
// as it stood, where the figure without bones had it done to every vertex:
//   arms  thrown out, 0..1 (the balance grab): both arms, poles and all, out and up about the shoulders
//   sit   0..1: the hips come down behind the boots and the legs fold under them at hip and knee, the boots and skis left
//         where they are
//   lean  rad: everything above the hips pitched about them, + forward (toward the ski tips; a boarder's toes)
//   bend  rad: and tipped about them sideways, + the same way a roll of the whole figure goes (so -roll sits the body up
//         off its side)
// Lying on a side is the whole figure rolled over by its matrix (folk.js). All zero is the figure as it was.
const lain=new T.Quaternion(),hip=v(),bent=[v(),v()]
function sprawled(sp,board,l1,l2,a1,size){
  const arms=sp[0],sit=sp[1],lean=sp[2],tipped=sp[3]
  if(arms)for(const s of [-1,1]){
    // Each arm to its own side, about the way the body faces (a boarder's is across the board).
    const b=at(0,s)
    lain.setFromAxisAngle(axis.set(board?sin(1.25):0,0,board?cos(1.25):1),s*1.2*arms)
    point(A,CHEST,s*.176*size.wide,.438*size.torso,-.012)
    for(let i=b+UPPER;i<=b+POLE;i++){Q[i].premultiply(lain);P[i].sub(A).applyQuaternion(lain).add(A)}
    half(Q[b+SHOULDER],Q[b+UPPER],Q[CHEST]);pin(b+SHOULDER,0,a1,0,A)
  }
  if(!(sit||lean||tipped))return
  // Which way each knee was bent, across its leg.
  for(const s of [-1,1]){
    const b=at(0,s),k=bent[s>0?1:0]
    point(A,PELVIS,s*.092*size.wide,0,0)
    u.subVectors(P[b+FOOT],A).normalize()
    k.subVectors(P[b+KNEE],A);k.addScaledVector(u,-u.dot(k)).normalize()
  }
  // The hips to a hand above the snow, .42 m behind where they stood (a boarder's: behind the heels), and all above them about them.
  hip.copy(P[PELVIS])
  const drop=sit*Math.max(0,hip.y-.185),back=.42*sit
  lain.setFromEuler(euler.set(board?-tipped:lean,0,board?-lean:tipped,board?'XZY':'ZXY'))
  const over=i=>{Q[i].premultiply(lain);P[i].sub(hip).applyQuaternion(lain).add(hip);P[i].y-=drop;if(board)P[i].x-=back;else P[i].z-=back}
  for(let i=PELVIS;i<=HEAD;i++)over(i)
  for(const s of [-1,1])for(let i=at(SHOULDER,s);i<=at(POLE,s);i++)over(i)
  for(const s of [-1,1]){
    // Two bones from where the hip now is to the boot; the knee goes forward, and up as the hips come down.
    const b=at(0,s)
    point(A,PELVIS,s*.092*size.wide,0,0);E.copy(P[b+FOOT])
    pole.copy(bent[s>0?1:0]);pole.y+=sit
    limb(b+THIGH,l1,l2,1)
  }
}
export function sized(out,k,s){
  out[k]=s.leg;out[k+1]=s.arm;out[k+2]=s.torso;out[k+3]=s.head;out[k+4]=s.legs;out[k+5]=s.arms;out[k+6]=s.wide;out[k+7]=s.deep
  return out
}
const n0=v(),n1=v(),qa=new T.Quaternion()
// How far a thigh fills out the cloth over it, at a height above the knee.
const lap=(y,leg)=>.108*smooth(.53*leg,.3*leg,y)
// The skirt of the jacket lies over a thigh that would come through it, on the side of the leg it hangs on when they stand
// (`x`, `z`: where the vertex is then).
function drape(row,o,p,n,x,z){
  for(const s of [-1,1]){
    const k=o+8*at(THIGH,s)
    qa.fromArray(row,k).conjugate()
    A.set(p.x-row[k+4],p.y-row[k+5],p.z-row[k+6]).applyQuaternion(qa)
    const R=lap(A.y,row[o+SIZES])*row[o+SIZES+4]
    let out=s*Math.max(0,s*x-.092),on=z;const long=sqrt(out*out+on*on)+1e-6;out/=long;on/=long
    const past=A.x*on-A.z*out
    if(abs(past)>=R)continue
    const push=Math.min(.12,sqrt(R*R-past*past)-A.x*out-A.z*on)
    if(push<=0)continue
    qa.conjugate()
    p.add(E.set(out*push,0,on*push).applyQuaternion(qa))
    n.lerp(E.set((A.x+out*push)/R,0,(A.z+on*push)/R).applyQuaternion(qa),Math.min(1,push*25)).normalize()
  }
}
// What the shader does to one vertex, for baking a still figure and for the tests: moves position p and normal n.
export function skinned(row,o,zone,a,b,w,p,n){
  const x=p.x,z=p.z,s=o+SIZES,girth=zone===4?row[s+4]:zone===5?row[s+5]:zone===2?row[s+3]:1
  p.x*=zone===1||zone===7?row[s+6]:girth;p.z*=zone===1||zone===7?row[s+7]:girth
  p.y*=zone===4?row[s]:zone===5?row[s+1]:zone===1||zone===7?row[s+2]:girth
  const go=(i,x,y)=>{const k=o+8*i;qa.fromArray(row,k);x.copy(p).applyQuaternion(qa);x.x+=row[k+4];x.y+=row[k+5];x.z+=row[k+6];y.copy(n).applyQuaternion(qa)}
  go(a,A,n0);go(b,E,n1)
  p.lerpVectors(A,E,w);n.lerpVectors(n0,n1,w).normalize()
  if(zone===1&&a===PELVIS&&b!==PELVIS)drape(row,o,p,n,x,z)
}
