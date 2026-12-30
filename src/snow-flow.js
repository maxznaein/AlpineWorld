// The snow that leaves the skis or the board, in metres, seconds and world
// coordinates (z = -distance downhill). The edge is a moving source that is
// sampled 120 times a second, so the spray comes off as one ribbon and not
// as a clump for every picture drawn. Three kinds of particle fly from it:
// mist that hangs and goes with the wind, grains that streak and fall, and
// clods that drop, skip once and break. Rendering only reads this model, and
// nothing here ever feeds back into the rider.
import {clamp,mix,random,smooth} from './trails.js'

const {min,max,abs,sin,cos,floor,hypot}=Math
export const MIST=0,GRAIN=1,CLOD=2
// The most of each kind alive at once at full detail. Rates are tuned so a
// hard stop in deep snow only just reaches them.
export const limits=[252,1152,160]
const sourceHz=120
// Half the length and half the width of our skis and board (makeDeck in
// rider.js). A ski is mounted a little behind its middle.
export const gearOf=board=>board?{reach:.815,waist:.123,tip:.16,mount:0}:{reach:.925,waist:.052,tip:.067,mount:.076}
const ski=gearOf(false),deck=gearOf(true)

// The mountain's own height function costs most of a microsecond and every
// particle asks for it at every step. A small wrap-around grid of heights
// round the rider answers instead, straight lines between half-metre posts.
export function groundCache(heightAt,cell=.5,bits=7){
  const n=1<<bits,mask=n-1
  const h=new Float32Array(n*n),ki=new Int32Array(n*n).fill(0x7fffffff),kj=new Int32Array(n*n)
  const post=(i,j)=>{
    const s=((j&mask)<<bits)|(i&mask)
    if(ki[s]!==i||kj[s]!==j){ki[s]=i;kj[s]=j;h[s]=heightAt(i*cell,j*cell)}
    return h[s]
  }
  return (x,d)=>{
    const fx=x/cell,fd=d/cell,i=floor(fx),j=floor(fd),u=fx-i,v=fd-j
    const a=post(i,j),b=post(i+1,j),c=post(i,j+1),e=post(i+1,j+1)
    return (a+(b-a)*u)*(1-v)+(c+(e-c)*u)*v
  }
}

// THE place the snow leaves from. `side` is -1 for the left edge and 1 for
// the right as the rider travels, `along` runs from -1 at the tip to 1 at
// the tail of that ski (or of the board), and `beyond` is metres outside the
// edge. Fills out.x and out.z in world coordinates. The spray, other
// riders' spray and anything else that throws snow ask here and nowhere
// else, so one change moves them all. `r.stance`, when the drawn model
// supplies it, is where the skis really are: half the gap between them and,
// for the left and the right ski, how far its boot leads and its toe-in.
export function edgeOrigin(r,side,along,out={},beyond=0){
  const board=r.board,gear=board?deck:ski,stance=board?null:r.stance,skid=r.skid||0
  const axis=r.yaw+skid,ca=cos(axis),sa=sin(axis),foot=side>0?1:0
  const brake=r.brake||0,lean=r.lean||0
  // With no drawn model to ask, a stance by the state alone: wider only
  // in a wedge, not in a skidded stop (stance.js feet(), which draws the
  // skis about .05 closer than this).
  const open=max(brake*(1-clamp(abs(skid)*1.5)),r.wedge||0)
  const gap=board?0:stance?stance.spread:.186+.022*smooth(0,17,r.speed||0)+.135*open-.021*(r.tuck||0)+.021*abs(lean)
  // A child's figure is drawn smaller (world.riderScale), and so are its skis.
  const size=r.scale||1
  const lead=board?0:(stance?stance.lead[foot]:size*side*(.085*lean+.05*skid*brake))+size*(r.switch?-gear.mount:gear.mount)
  const tail=(along*gear.reach*size-lead)*cos(r.pitch||0)
  // A ski that is toed in for a wedge swings its tail out.
  const splay=board?0:stance?sin(stance.toe[foot])*tail:side*.18*max(open,1.6*(r.wedge||0))*tail
  const offset=side*((stance?gap:gap*size)+gear.waist*size+beyond)+splay
  out.x=r.x+ca*offset-sa*tail
  out.z=-r.d+sa*offset+ca*tail
  return out
}

// Straight up out of the snow the rider stands on, in world coordinates.
export function bedNormal(r,out={}){
  const cy=cos(r.yaw||0),sy=sin(r.yaw||0),grade=sin(r.pitch||0),cross=sin(r.bank||0)
  out.x=-(sy*grade+cy*cross)
  out.z=cy*grade-sy*cross
  out.y=Math.sqrt(max(.2,1-out.x*out.x-out.z*out.z))
  return out
}

// How loose the snow under the rider is, 0 to 1: a hint on a firm piste,
// more in a soft pile or off the side, everything once the skis sink in.
// Ice and meltwater bind it.
export function looseness(r,c){
  const pack=clamp(c.m.snow/50),free=c.mode==='free'?1.25:1
  return clamp(((.1+.26*pack)+pack*(.7*(r.soft||0)+.35*(r.off||0)))*free+2.4*(r.sink||0))*(1-.8*(r.ice||0))*(1-.4*(r.wet||0))
}

// Project the velocity into the normal of the cutting edge, not just the
// direction of travel. A clean arc loads the outside ski. During a hockey
// stop it is the transverse movement of the base that pushes the snow.
// `r.loose` is looseness() above; `r.ice`, `r.wet`, `r.rock` and `r.fallen` are 0 to 1. Bare rock gives no snow.
export function loading(r,out={}){
  const speed=max(0,r.speed),edge=r.edge||0,skid=r.skid||0
  const loose=r.loose||0,ice=r.ice||0,wet=r.wet||0,fallen=r.fallen||0
  const mobile=r.contact?smooth(.26,6.7,speed)*(1-(r.rock||0)):0
  const k=mobile*clamp(speed/19,0,1.45)
  // A rider sliding on the hip ploughs with everything they have.
  const slip=sin(skid),slide=clamp(max(abs(slip),.7*(r.slip||0),.85*fallen)),bank=abs(edge)
  const impact=clamp(r.land||0)
  const normal=clamp(1+.32*(r.terrainLoad||0)+.21*(r.press||0),.61,1.45)
  const turn=clamp(.49*bank+.36*(r.carve||0)+.32*slide+.32*(r.brake||0)+.5*fallen)
  const carve=clamp(normal*turn)
  const force=clamp(k*(.105+.255*loose+.62*carve+.54*slide+.29*impact),0,1.55)
  const squall=clamp(k*(.17+carve*.83+slide*.45+impact*.52)*(.35+.88*loose),0,1.4)
  out.speed=speed
  out.loose=loose
  out.ice=ice
  out.wet=wet
  out.motion=k
  out.force=force
  out.cut=turn
  out.slide=slide
  out.dominant=clamp(-1.04*edge*(1-slide)-1.47*slip,-.94,.94)
  // Ice gives chips and next to no dust. Wet snow leaves in clots and does
  // not hang. Deep, dry snow is where the cloud comes from.
  out.mist=min(185,mobile*(6+96*squall+48*k*loose+118*k*slide*(1-.5*loose))*(r.board?1.16:1))*(1-.88*ice)*(1-.92*wet)
  out.grains=mobile*(43+586*force+239*slide+186*k*loose)*(1-.3*ice)*(1-.35*wet)
  out.clods=mobile*(5+52*force+38*slide)*(.37+.69*loose)*(1-.75*ice)*(1+1.7*wet)
  return out
}

const keys=['x','d','yaw','skid','bank','pitch','brake','tuck','edge','press','terrainLoad','speed',
  'carve','land','lean','off','collision','slip','soft','sink','ice','wet','rock','loose','fallen']
function savePosition(dest,r){
  for(const key of keys)dest[key]=r[key]||0
  dest.contact=!!r.contact
  dest.board=!!r.board
  dest.switch=!!r.switch
  dest.stance=r.stance
  dest.scale=r.scale||1
  return dest
}

const blank=()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,ttl:0,size:0,alpha:0,
  side:0,seed:0,bow:false,cover:0,bounce:0,loose:0,ground:0,source:0,
  width:0,opacity:0,sortDepth:0})
function acquire(pool){
  if(pool.count>=pool.cap)return null
  return pool.items[pool.count++]
}

export class SnowFlow{
  // `surface(x,d)` is the height of the snow, `shade(x,y,d)` how far a place
  // is out of the sun (0 to 1), and `budget` the most of each kind alive.
  constructor(course,{surface=groundCache(course.heightAt),shade=()=>0,budget=limits}={}){
    this.c=course
    this.surface=surface
    this.shade=shade
    this.cold=smooth(-1,-13,course.m.temp??-6)
    this.pools=limits.map(()=>({count:0,cap:0,items:[]}))
    this.share=[1,1,1]
    // Wind near the ground in m/s. Whoever draws the snow sets it each frame.
    this.wind={x:0,z:0}
    // Whoever keeps the banks beside the cut (snow-banks.js) hangs them here, and the finest grains (snow-fan.js).
    this.banks=null
    this.fan=null
    this.carry=[0,0,0]
    this.current={}
    this.last={}
    this.mid={}
    this.load={}
    this.setBudget(budget)
    this.reset()
  }
  // Fewer particles are thrown, not the same number cut short: a full pool
  // would drop the newest snow, the part still joined to the edge.
  setBudget(budget){
    for(const [i,pool] of this.pools.entries()){
      pool.cap=min(limits[i],max(0,budget[i]|0))
      while(pool.items.length<pool.cap)pool.items.push(blank())
      pool.count=min(pool.count,pool.cap)
      this.share[i]=pool.cap/limits[i]
    }
  }
  reset(){
    for(const pool of this.pools)pool.count=0
    this.banks?.clear()
    this.fan?.clear()
    this.valid=false
    this.landings=0
    this.remainder=0
    this.carry.fill(0)
    this.rand=random(this.c.seed^0xf4277)
    this.ambient=random(this.c.seed^0xae11b)
    this.crumbs=random(this.c.seed^0x75abe)
    this.clock=0
  }
  get live(){return this.pools[0].count+this.pools[1].count+this.pools[2].count}
  // A world-space source every 1/120 s fills the spaces between rendered
  // positions. Gravity then acts for only the remaining part of that frame.
  // `stance` is where the skis really are under the rider (half the gap
  // between them, and for the left and the right ski how far its boot leads
  // and how far it is toed in), read off the model that is drawn. Without
  // it the same figures are worked out from the rider's state.
  advance(r,dt,high=true,stance=null){
    if(!(dt>0))return
    dt=min(.16,dt)
    this.high=high
    const now=savePosition(this.current,r),last=this.last
    now.stance=stance
    now.scale=this.scale||1
    now.loose=looseness(r,this.c)
    now.fallen=r.down>0?1:0
    if(this.valid&&(now.d<last.d-.35||hypot(now.d-last.d,now.x-last.x)>max(3,dt*48+1.1)))this.reset()
    if(!this.valid)savePosition(last,now)
    this.valid=true
    this.cover=this.shade(r.x,r.y||0,r.d)
    const comingDown=now.contact&&!last.contact
    const caught=now.contact&&now.collision>last.collision+.25
    if(comingDown||caught){
      const impact=comingDown?clamp(now.land):.6
      if(comingDown)this.landings++
      if(impact>.075)this.release(now,0,high,impact,dt*.64)
    }
    const steps=this.remainder+dt*sourceHz
    const n=floor(steps+1e-8)
    if(now.contact&&last.contact){
      const mid=this.mid
      mid.contact=true
      mid.board=now.board
      mid.switch=now.switch
      mid.stance=stance
      mid.scale=now.scale
      for(let j=1;j<=n;j++){
        const when=(j-this.remainder)/sourceHz
        const k=clamp(when/dt)
        for(const key of keys)mid[key]=mix(last[key],now[key],k)
        this.release(mid,1/sourceHz,high,0,when)
      }
    }
    this.remainder=steps-n
    savePosition(last,now)
    this.clock+=dt
    this.integrate(dt)
  }
  // `when` is how far into this frame the snow left the edge.
  release(r,dt,high,impact,when){
    const a=loading(r,this.load)
    if(!a.motion&&!impact)return
    if(high&&this.banks)this.banks.mark(r,a,this.clock+when)
    if(high)this.fan?.throw(r,a,this.surface,this.clock+when,impact,this.cover||0)
    const rand=this.rand,board=r.board
    const waist=(board?deck:ski).waist
    const cy=cos(r.yaw),sy=sin(r.yaw)
    const grade=sin(r.pitch),cross=sin(r.bank),run=cos(r.pitch)
    const spin=sin(r.skid),roll=cos(r.skid)
    const loose=a.loose,load=a.force,ice=a.ice,wet=a.wet
    const gust=(.88+.15*sin(r.d*1.73+r.x*.6)+.12*sin(r.d*5.4)+.09*cos(r.d*.519))
    const cutting=clamp(load*gust+impact*.84,0,1.72)
    const cover=this.cover||0
    for(let type=0;type<3;type++){
      const mist=type===MIST,clod=type===CLOD
      const rate=mist?a.mist:clod?a.clods:a.grains
      const puff=impact*(mist?37*(1-.88*ice)*(1-.92*wet):clod?24:142)*(.58+.57*loose)
      const share=this.share[type]*(high?1:mist?.51:clod?.26:.44)
      this.carry[type]+=(rate*dt+puff)*share
      const amount=floor(this.carry[type])
      this.carry[type]-=amount
      // Fewer, slightly larger and denser puffs when the budget is small.
      const fill=1+.3*(1-this.share[type])
      for(let j=0;j<amount;j++){
        const v=acquire(this.pools[type])
        if(!v)break
        const side=impact?(j%2===0?1:-1):(2*rand()-1<a.dominant?1:-1)
        // At speed the tips part deep powder, then the binding and tail
        // throw it out. A pivoting board scrapes along its whole edge.
        const bow=!impact&&rand()<(.10+(type===GRAIN?.34:.17)*loose)*(1-.74*a.slide)
        const along=impact?rand()*1.54-.74:bow?-.61-rand()*.30:
          (.06+.73*rand())*(1-a.slide)+a.slide*(rand()-.5)*1.45
        edgeOrigin(r,side,along,v,waist*(rand()*.55-.09)+(rand()-.5)*1.1*r.fallen)
        v.ground=this.surface(v.x,-v.z)
        v.y=v.ground+.022+.037*rand()+loose*(bow?.075:.027)
        const energy=rand()
        const shard=clod?.76:mist?.91:1.13
        const lateral=(.29+(1.38+energy*5.48)*cutting)*shard*side*(bow?.66:1)
        const entrained=bow&&type===GRAIN
        const travel=r.speed*(entrained?.62+rand()*.28:.18+rand()*(mist?.49:.46))*(1-a.slide)+r.speed*1.05*a.slide
        // Deep snow is light: the cloud it makes climbs to the hip and higher.
        const lift=shard*(.21+(.69+5.05*rand()**1.47)*cutting)*(.76+.51*loose)*(bow?.58:1)*(mist?1+.45*loose:1)+
                   (entrained?.92*loose:0)
        const forward=travel-lateral*spin,right=lateral*roll
        v.vx=sy*forward*run+cy*right
        v.vz=-cy*forward*run+sy*right
        v.vy=forward*grade+right*cross+lift
        v.age=-when
        v.seed=rand()
        v.side=side
        v.cover=cover
        v.bow=bow
        v.loose=loose
        v.bounce=0
        v.source=0
        if(mist){
          v.size=(.21+.61*rand())*(.73+.89*loose)*(.72+.64*cutting)*(bow?.66:1)*(.85+.15*fill)
          // A sideways blade throws a low, dense wall rather than a thin haze.
          v.alpha=(.29+.4*rand())*(.74+.36*loose)*(1+.3*a.slide)*(high?1:1.25)*fill
          // Gliding straight on packed snow only a breath comes off the edge, not a round white ball.
          const whole=clamp(cutting*1.6+loose*1.2+impact);v.alpha*=.2+.8*whole;v.size*=.5+.5*whole
          v.ttl=(.39+rand()*.37+loose*(.5+this.cold*.5)+impact*.15)*(1-.45*wet)
        }else if(clod){
          // Wet snow sticks together into bigger lumps; ice breaks small.
          v.size=(.016+.039*rand()**1.55)*(.74+.51*loose)*(1.14-this.cold*.32)*(1+.7*wet)*(1-.35*ice)
          v.ttl=.49+rand()*.62
          v.alpha=.99
        }else{
          v.size=(entrained?.0027+rand()**1.7*.0108:(.0045+rand()**2.29*.026)*(1+.6*a.slide))*(1+.9*wet+.5*ice)
          v.ttl=entrained?.13+.18*rand():.26+.62*rand()
          v.alpha=.71+.29*rand()
        }
      }
    }
  }
  // Other riders on the hill share the same lighting and collisions. They
  // have a random stream of their own and leave room for the player's turn.
  scatter(person,dt,high,board=false){
    if(!(dt>0)||!person.contact)return
    const speed=max(0,person.speed||0)
    person.loose??=looseness(person,this.c)
    const load=loading(person,this.load)
    if(!load.motion)return
    const f=clamp((person.land||0)*.87+.35*load.slide+.18*load.force)
    const edge=clamp(person.edge||0,-1,1)
    const pressure=load.force+.69*f
    if(pressure<.035)return
    const rand=this.ambient
    const n=floor(min(.16,dt)*(59*pressure+205*f)*(board?1.23:1)*(high?1:.48)*this.share[GRAIN]+rand())
    if(n<1)return
    const ca=cos(person.yaw),sa=sin(person.yaw)
    person.board=board
    const cover=this.shade(person.x,person.y||0,person.d)
    for(let i=0;i<n;i++){
      const mist=rand()<.42*(1-.88*load.ice)*(1-.92*load.wet),pool=this.pools[mist?MIST:GRAIN]
      if(pool.count>pool.cap*.67)continue
      const v=acquire(pool)
      const side=2*rand()-1<load.dominant*(1-clamp(person.land||0))?1:-1
      edgeOrigin(person,side,.27+.53*rand(),v,.118*rand()+.19*f-.05)
      v.ground=this.surface(v.x,-v.z)
      v.y=v.ground+.053
      const across=side*(.37+rand()*3.48)*pressure,along=speed*(.14+.31*rand())
      v.vx=ca*across+sa*along
      v.vz=sa*across-ca*along
      v.vy=.47+rand()*2.92*pressure-along*this.c.grade
      v.side=side
      v.age=-rand()*dt
      v.ttl=.26+rand()*.41+.29*f
      v.seed=rand()
      v.bow=false
      v.cover=cover
      v.loose=load.loose
      v.bounce=0
      v.source=2
      v.size=mist?.24+.46*rand()+.28*f:.013+.023*rand()
      v.alpha=mist?.19+.22*rand():.83
    }
  }
  // Only the first hard contact can split a clod. A separate random stream
  // means a collision never changes the cuts that follow. Clods are stepped
  // before the grains, and the chips start with a negative age so they move
  // for only what is left of the step.
  breakUp(v,normalSpeed,delay){
    if(v.size<.025||normalSpeed<1.33)return
    const rand=this.crumbs
    const n=min(7,2+floor(normalSpeed*.66+this.cold*1.74))
    const grains=this.pools[GRAIN]
    for(let i=0;i<n;i++){
      const p=acquire(grains)
      if(!p)break
      const a=rand()*6.2832
      const e=min(normalSpeed,7)*(.11+.28*rand())
      p.x=v.x;p.y=v.y;p.z=v.z
      p.ground=v.ground
      p.vx=v.vx*.49+e*cos(a)
      p.vz=v.vz*.49+e*sin(a)
      p.vy=.31+e*rand()+min(0,v.vy*.15)
      p.side=v.side
      p.cover=v.cover
      p.age=-delay
      p.ttl=.12+rand()*.195
      p.seed=rand()
      p.alpha=.68+.26*rand()
      p.size=v.size*(.117+.241*rand())
      p.source=3
      p.bow=false
      p.loose=v.loose
      p.bounce=0
    }
    v.size*=.83
  }
  integrate(dt){
    const wx=this.wind.x,wz=this.wind.z,surface=this.surface
    for(let type=CLOD;type>=MIST;type--){
      const pool=this.pools[type],mist=type===MIST,clod=type===CLOD
      for(let i=0;i<pool.count;){
        const v=pool.items[i]
        let left=min(dt,v.age+dt)
        v.age+=dt
        let alive=v.age<v.ttl
        // Clods and grains are ballistic. The fines are caught by the air at
        // once. Slow frames are stepped in parts so a bump still catches a
        // low trajectory.
        while(alive&&left>1e-7){
          const h=min(1/45,left)
          left-=h
          // A dense jet keeps its way; the air only takes hold as it thins.
          const drag=mist?.7+(2.1+v.loose*1.84)*smooth(0,.3,v.age/v.ttl):clod?.22:.49
          const dv=h*drag/(1+.5*h*drag)
          let dx=-v.vx*dv,dz=-v.vz*dv
          if(mist){
            // The wind is weaker at boot height than at the shoulder, and
            // every puff rides an eddy of its own.
            const lee=.3+.25*clamp((v.y-v.ground)/1.2)
            dx+=(wx*lee+.4*sin(v.seed*19+v.age*4.8))*dv
            dz+=(wz*lee+.4*cos(v.seed*27+v.age*3.9))*dv
          }
          const fall=mist?(-4.7+4*v.loose-.72*v.vy):-9.81
          const dy=h*fall
          v.x+=(v.vx+.5*dx)*h
          v.z+=(v.vz+.5*dz)*h
          v.y+=(v.vy+.5*dy)*h
          v.vx+=dx;v.vz+=dz;v.vy+=dy
          const floorY=surface(v.x,-v.z)
          const relative=v.vy-(floorY-v.ground)/h
          v.ground=floorY
          const clearance=v.y-floorY
          if(!Number.isFinite(clearance)){alive=false;break}
          if(mist){
            const spread=v.size*(.55+v.age*2.48)
            if(clearance<.08*spread&&relative<0){
              v.vy-=relative*.86
              v.y=max(v.y,floorY+.012)
              v.alpha*=max(.2,1-2.83*h)
            }
          }else if(clearance<(clod?v.size*.38:0)){
            if(clod&&!v.bounce&&relative<-.92&&v.age<.83){
              // A dense lump can skip once. Reflect about the local slope
              // and lose most of the energy to the soft bed.
              const nx=(surface(v.x-.065,-v.z)-surface(v.x+.065,-v.z))/.13
              const nz=(surface(v.x,-v.z+.065)-surface(v.x,-v.z-.065))/.13
              const vn=min(0,(nx*v.vx+v.vy+nz*v.vz)/(nx*nx+1+nz*nz))
              const kick=vn*(.53+.32*(1-v.loose))
              v.vx=v.vx*.53-kick*nx
              v.vy=v.vy*.53-kick
              v.vz=v.vz*.53-kick*nz
              v.y=floorY+v.size*.41
              if(this.high)this.breakUp(v,-relative,dt-left)
              v.bounce=1
              v.ttl=min(v.ttl,v.age+.31)
            }else{
              if(clod&&this.banks)this.banks.settle(v,this.clock-left)
              alive=false
            }
          }
        }
        if(alive){i++;continue}
        pool.items[i]=pool.items[--pool.count]
        pool.items[pool.count]=v
      }
    }
  }
}
