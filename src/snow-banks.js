// The little banks a cut pushes up beside itself. Snow rolls off the edge,
// spreads and settles over a second and a half, and the lumps that land
// leave their own small marks. All of it is painted into the height
// channels of the snow field's shade map (snow-shade.js), a few metres
// round the rider. The long trenches behind are the tracks' business.
import {clamp,mix,smooth} from './trails.js'
import {edgeOrigin,gearOf} from './snow-flow.js'

const {abs,sin,cos,min}=Math
export class SnowBanks{
  constructor(){
    this.cuts=Array.from({length:176},()=>({x:[0,0],d:[0,0],nx:[0,0],nd:[0,0]}))
    this.chips=Array.from({length:96},()=>({}))
    this.point={x:0,z:0}
    this.clear()
  }
  clear(){
    this.written=0
    this.landed=0
    this.last=null
  }
  // One mark every 9 cm of travel: where both outside edges were, and how
  // hard they were pushing. `r.loose` is the looseness of the snow, 0 to 1.
  mark(r,load,t){
    if(!r.contact||r.speed<.43||r.loose<.01)return
    const old=this.last
    const dx=old?r.x-old.rx:0,delta=old?r.d-old.rd:0
    if(old&&dx*dx+delta*delta<.086**2)return
    const v=this.cuts[this.written++%this.cuts.length]
    const axis=r.yaw+(r.skid||0),ca=cos(axis),sa=sin(axis),p=this.point
    v.rx=r.x;v.rd=r.d;v.t=t
    v.force=clamp(load.force*.76+.31*load.cut+.31*(r.land||0))
    const beyond=.066+.06*v.force+load.slide*(r.board?.25:.08)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      edgeOrigin(r,side,.15,p,beyond)
      v.x[i]=p.x;v.d[i]=-p.z
      v.nx[i]=side*ca;v.nd[i]=-side*sa
    }
    v.depth=clamp(r.loose*1.28)
    v.bias=load.dominant
    v.speed=r.speed
    v.seam=.74+.18*sin(12.2*r.d+4*r.x)+.14*sin(27.6*r.d+8.2*r.x)
    this.last=v
  }
  // A clod of the rider's own that came to rest.
  settle(v,t){
    if(v.source||v.size<.023)return
    const p=this.chips[this.landed++%this.chips.length]
    p.x=v.x;p.d=-v.z;p.t=t
    p.size=v.size
    p.mass=clamp(v.size*22)*(.33+.66*v.loose)
  }
  paint(bed,r,time){
    // Growth and settling go by the age of the cut itself, so a bank does
    // not run on ahead of skis that have stopped.
    for(let i=min(this.written,this.cuts.length);i>0;i--){
      const v=this.cuts[(this.written-i)%this.cuts.length]
      const age=time-v.t
      if(age>1.48||age<0||abs(v.rx-r.x)>5||abs(v.rd-r.d)>6)continue
      const relax=1-Math.exp(-age*8)
      const rolled=relax*(.038+.162*v.force)*v.depth
      const passing=smooth(.06,.65,age*v.speed)
      const amount=(.16+.84*v.depth)*(.24+.76*v.force)*v.seam*passing*
          (1-.51*relax)*(1-smooth(.63,1.48,age))
      const radius=.085+v.depth*(.082+.038*relax)
      for(let k=0;k<2;k++){
        const w=1+(k?1:-1)*v.bias*.69,out=rolled*w
        bed.splat(v.x[k]+v.nx[k]*out,v.d[k]+v.nd[k]*out,radius,167*amount*w,2)
        // Small blocks break off the lip before the powder buries them.
        if(v.seam>.804&&w>1){
          const off=out+radius*(.82+.33*v.seam)
          bed.splat(v.x[k]+v.nx[k]*off,v.d[k]+v.nd[k]*off,radius*.64,129*amount,2)
        }
      }
    }
    for(let i=0;i<min(this.landed,this.chips.length);i++){
      const v=this.chips[i],age=time-v.t
      if(age>1.46||age<0)continue
      bed.splat(v.x,v.d,.039+v.size*1.12,104*v.mass*(1-smooth(.26,1.46,age)),2)
    }
    if(r.contact&&r.speed>.29&&r.loose>.007)this.bow(bed,r)
  }
  // The wave the tips push, and the pressed line under each ski.
  bow(bed,r){
    const gear=gearOf(r.board),p=this.point
    const speed=smooth(.29,12,r.speed)
    const pressure=(.16+.84*speed)*smooth(0,.67,r.loose)
    const load=clamp((r.edge||0)-.67*sin(r.skid||0),-1,1)
    for(let side=-1;side<=1;side+=2){
      const w=pressure*(1-.49*load*side)
      for(let j=-6;j<=14;j++){
        // From behind the boot forward to the tip.
        const q=j/15
        const splay=smooth(.89,.45,q)
        const width=mix(gear.waist,gear.tip,q*q)
        const broken=.78+.19*cos(r.x*9.1+r.d*17.8+q*31)+.13*sin(39.1*r.d+6.7*r.x+q*17)
        const radius=.076+min(1,w)*(.047+.045*splay)
        const mound=w*(.6+.4*splay)*(1-smooth(.73,.99,q))*smooth(-.48,.14,q)
        edgeOrigin(r,side,-q,p,width-gear.waist+.055+.067*splay*w)
        bed.splat(p.x,-p.z,radius,123*mound*broken,2)
        if(!r.board||side===1){
          // Pressed flat under the middle of the ski, or of the board.
          edgeOrigin(r,side,-q,p,-gear.waist)
          bed.splat(p.x,-p.z,width+.058,102*pressure*(1-smooth(.62,.92,q)),3)
        }
      }
    }
  }
}
