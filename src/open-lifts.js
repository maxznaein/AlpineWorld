// The lifts of an open mountain (open-mountain.js `lifts`): a gondola, a drag lift and two or more chairlifts, each the same
// machine as on every other mountain (chairlift.js, gondola-view.js) on a line of its own. OpenLifts is world.lift:
// `chairs` is the chairlift nearest to the rider with the one gondola and the one drag lift beside it, as the rest of
// the game knows them. Near the rider the real parts are drawn, from afar simple forms of all together.
import * as T from 'three'
import {Parts,group,put,disposeTree,vec,PI} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'
import {laidLine,radius} from './lift-plan.js'
import {LANE} from './crowd-mountain.js'
import {Chairlift,DragLift,operatorHut,covers,wait,load,towSpeed,TAKEN} from './chairlift.js'
import {GondolaLift,liveries,trims} from './gondola-view.js'
import {cabinAt,mouth,gauge} from './gondola.js'
import {nearPieces} from './chairlift-finish.js'
import {stationFinish} from './open-station-finish.js'
import {roamGates,createRoamGondola,snowTransfer} from './roam-gondola.js'
import {bearing,turnTo} from './gondola-walk.js'
import {touchdown,step} from './chair-ride.js'
import {towBar} from './stance.js'
import {batch,person,flush} from './crowd-rig.js'
import {MountainPeople} from './folk.js'
import {palette} from './folk.js'
const {hypot,round,floor,max,min,abs,atan2,ceil}=Math
// Fixed-grip chairs: 2.3 m/s on the rope and one every 14 m. How far off the real chairs and towed riders are drawn.
const speed=2.3,gap=14,near=90,towed=300
// How near its boarding place a lift offers itself, and how far to the left of it: there stands the station.
const reach={gondola:[46,14],chair:[22,7],button:[20,4]}
const steel='#415768',dark='#1e2d3e',snow='#eef6ff',timber='#6c4232',zinc='#98a4ae'

// The gondola's frame as gondola.js lays one, over a line of any length.
function cableway({name,from:[d1,x1],to:[d0,x0],towers},ground){
  const L=hypot(x1-x0,d1-d0),length=round(L),ox=(x1-x0)/L,od=(d1-d0)/L,at=(s,l=0)=>({x:x0+ox*s+od*l,d:d0+od*s-ox*l})
  const pads=[[0,1],[length,-1]].map(([s,dir])=>{
    let y=-1e9
    for(let u=mouth-2;u<=mouth+3;u++)for(const l of [-4,-2,2,4]){const p=at(s+dir*u,l);y=max(y,ground(p.x,p.d))}
    return {s,dir,y}
  })
  return {T:{x:x0,d:d0},M:at(length),ox,od,nx:od,nd:-ox,at,towers:towers.map(d=>round((d-d0)/od)),pads,length,name,cabins:118,over:8}
}
export class OpenLifts{
  constructor(world,c,defer=false){
    this.world=world;this.course=c;this.level=1;this.ridden=null;this.all=[]
    if(!defer)for(const _ of this.prepare()){}
  }
  *prepare(){
    const {world,course:c}=this
    const scene=world.scene,ground=c.terrain,on=own=>Object.create(c,Object.fromEntries(Object.entries({chair:null,tow:null,lift:null,solids:null,...own}).map(([k,value])=>[k,{value}])))
    // Who is on the slopes is not one lift's business here: they are everywhere (folk.js).
    this.folk=new MountainPeople(scene,c);yield
    const crowd={level:0,time:0,near:[],root:new T.Group(),setDetail(v){this.level=v},update(t){this.time=t},draw(){}}
    this.root=group(scene)
    for(const q of c.map.lifts){
      const [d1,x1]=q.from,[d0,x0]=q.to,l={...q,d0,d1,x:d=>x0+(x1-x0)*(d-d0)/(d1-d0),ahead:0,time:0,reach:reach[q.kind]}
      // Nobody gets on in front of the rider's nose out of nothing: what loads while they are near takes only who stands there.
      const quiet=t=>t>l.still&&t<l.busy
      l.still=l.busy=l.since=-1e9
      const aboard=t=>this.aboard(l,t)
      if(q.kind==='gondola'){
        // Its gates stand where the piste would be: to the right, looking down.
        l.course=on({lift:cableway(q,ground),center:d=>(d<c.length/2?q.leave:q.board)[1]+999.15,half:()=>1000,direction:()=>0})
        l.view=new GondolaLift(scene,l.course)
      }else if(q.kind==='chair')l.view=new Chairlift(scene,on({chair:{...laidLine(q,ground),name:q.name,speed,gap,near,crowd,quiet,aboard}}))
      else l.view=new DragLift(scene,l.course=on({tow:{d0,d1,at:l.x,laid:near,quiet,aboard}}),l.course.tow)
      // One of its carriers takes somebody every `every` seconds, `first` after its clock began, `per` of them at a time, at `at`.
      const {view}=l,{track}=view
      if(track)Object.assign(l,{every:track.total/view.count/speed,first:(track.length+PI*radius+load.d)/speed,per:3,at:{x:x1+wait.x,d:d1-wait.d}})
      else if(q.kind==='button')Object.assign(l,{every:2*view.length/view.count/towSpeed,first:TAKEN/towSpeed,per:1,at:{x:l.x(d1-3.4)+view.sheave+.52,d:d1-3.4}})
      this.all.push(l);yield
    }
    this.folk.chairs.crowd.plan.flat.lane=(g,a,u,T)=>this.waits(g,a,u,T)
    c.lifts=this.all.map(l=>l.view.course) // for the lamps after dark (evening.js)
    this.gondola=this.all.find(l=>l.kind==='gondola');this.tow=this.all.find(l=>l.kind==='button');this.chairlifts=this.all.filter(l=>l.kind==='chair')
    this.nearest=this.chairlifts[0]
    for(const l of this.chairlifts)l.front=Object.create(l.view,{crowd:{value:this.folk.chairs.crowd},drag:{value:this.tow.view},gondola:{value:this.gondola.view},setDetail:{value:v=>this.setDetail(v)}})
    const gates=this.gates=roamGates(this.gondola.course),leave=this.spot(...this.gondola.leave)
    gates.upper.exit=[leave];gates.upper.piste=leave
    yield* this.afar()
    this.people=[true,false].map(fine=>batch(this.root,0,fine,30,palette))
    this.o=new T.Object3D();this.ball=new T.Sphere(vec(),3);this.frustum=new T.Frustum();this.pv=new T.Matrix4()
    this.hooks=scene.userData.drawHooks;this.hook=(r,s,cam)=>this.draw(cam);this.hooks.add(this.hook)
  }
  // ---- the people of the mountain get on (crowd-mountain.js) ----
  // The first carrier of lift l to pass after time t of its clock.
  next(l,t){return l.first+ceil((t-l.first)/l.every)*l.every}
  // The time T of the people's day on the clock of lift l.
  clock(l,T){return T-this.folk.chairs.crowd.plan.shift+l.ahead}
  // Whether the gate is shut at time t of its clock: for half a minute after the rider has gone through it.
  shut(l,t){return t>l.since&&t<l.since+30}
  // Whether somebody on the way up the lane to a lift is there: until the carrier that takes them comes by. While the rider gets on there, nobody
  // else goes through the gate, and nobody stands where they stand.
  waits(g,a,u,T){
    const l=this.all.find(l=>l.id===g.l.lift),{at}=this.course
    if(!l.every)return u<1
    if(this.shut(l,this.clock(l,g.t0))||hypot(this.ridden===l?0:at.x-l.at.x,at.d-l.at.d)<2)return false // once they get on, `at` runs up the middle of the lift
    // How many are before them, who shuffle up once those are gone: 1 is the first.
    const t=this.clock(l,T);let n=1
    for(const [b,go] of this.seats(l,t+LANE)){if(b===a)return t<go&&n;n+=smooth(1.5,0,t-go)}
    return u<1&&n
  }
  // In what order those who are at the line of lift l by time t of its clock get on, and when each does: as many as there is room for, but a
  // group that fits on one is not split. First come, first served, so that whoever comes later changes nothing. The queue has been empty at some
  // time in the last ten minutes.
  seats(l,t){
    const loads=this.folk.chairs.crowd.plan.list[0]?.tow?.loads[l.id]||[],key=[t,l.since,loads.length].join()
    if(l.seats?.key===key)return l.seats
    const list=[],come=[];let go=-1e9,left=0
    for(const {t:T,g} of loads){
      const at=this.clock(l,T+max(...g.map(a=>a.late||0))) // held up on the way: a group waits for its last
      if(at>t-600&&at<=t&&!this.shut(l,at-LANE))come.push([at,g])
    }
    for(const [at,g] of come.sort((a,b)=>a[0]-b[0])){
      const first=this.next(l,at);if(first>go+.1){go=first;left=l.per}
      if(g.length<=l.per&&left<g.length)left=0
      for(const a of g){if(!left){go+=l.every;left=l.per}left--;list.push([a,go])}
    }
    return l.seats=Object.assign(list,{key})
  }
  // Who gets on the carrier that comes by at time t of the clock of lift l.
  aboard(l,t){
    const on=this.seats(l,t+.01).filter(([,go])=>abs(go-t)<.1).map(([a])=>a)
    return on.length?on:null
  }
  spot(d,x){return {x,d,y:this.course.heightAt(x,d)}}
  get chairs(){return (this.ridden?.kind==='chair'?this.ridden:this.nearest).front}
  // The gondola's clock is ahead of the world's by this much: its long ride runs faster (update()).
  get ahead(){return this.gondola.ahead}
  // Where the carriers of the lift being boarded are, for boardview.js.
  get stage(){return this.ridden?.stage}

  // ---- from the snow onto a lift and back ----
  // The lift whose boarding place the rider is at, and whether they are slow enough to get on.
  near(r){
    if(r.crash||r.down)return null
    const slow=r.contact&&r.speed<=5.5,l=this.all.find(({board:[d,x],reach:[far,left]})=>r.x>x-left&&hypot(r.x-x,r.d-d)<far)
    // Nobody skis back up: whoever has stopped too low in the village is taken to the gondola's steps.
      ||(slow&&r.d>this.course.length?this.gondola:null)
    return l?{lift:l,ready:slow}:null
  }
  // The whole trip in the steps of createRoamGondola (roam-gondola.js), which main.js takes for any lift.
  trip(l,rider){
    const c=this.course,now=this.world.time+this.ahead,own={lift:l,kind:l.kind}
    if(l===this.gondola){
      const at=this.spot(...l.board),t=createRoamGondola(l.course,this.gates,hypot(rider.x-at.x,rider.d-at.d)<l.reach[0]?rider:{...rider,...at},now),{rideAt,startExit}=t
      return Object.assign(t,own,{rideAt:at=>{this.ridden=l;return rideAt(at)},startExit:()=>{this.ridden=null;startExit()},arrive:()=>{l.ahead+=max(0,t.arrival-this.world.time-l.ahead-2.5)}})
    }
    l.since=l.time
    const {track}=l.view,low=track?.nodes.at(-1),along=(a,...route)=>{
      const p=new T.CatmullRomCurve3([a,...route].map(p=>vec(p.x,0,-p.d))).getPoints(6*route.length)
      return snowTransfer(c,a,null,p.slice(1).map(p=>this.spot(-p.z,p.x)))
    }
    // Along the lane to where the next rider waits; at the top on past the wheel, and round to the right.
    const [to,lane]=track?[this.spot(-low.z-wait.d,low.x+wait.x),this.spot(-low.z-wait.d-.2,low.x+17.5)]
      :[this.spot(l.d1-3.4,l.x(l.d1-3.4)+l.view.sheave+.52),this.spot(l.d1-2.9,l.x(l.d1)+7)]
    const start={x:rider.x,d:rider.d,y:rider.y,yaw:rider.yaw,speed:rider.speed},into=start.x>lane.x-1||abs(start.d-lane.d)>1.5
    const inward=along(start,...(into&&hypot(start.x-lane.x,start.d-lane.d)>2?[lane]:[]),to)
    const seconds=max(.9,inward.length/4.2),off=track&&touchdown(track)
    const from=track?this.spot(-off.z-step.gone(speed,step.time),off.x):this.spot(l.d0+3+towBar.back,l.x(l.d0)+l.view.sheave)
    const out=along(from,this.spot(from.d-2.8,from.x+.7),this.spot(from.d-5.4,from.x+4.2),this.spot(...l.leave)),v0=track?3.1:2.4,v1=3.2,leaving=2*out.length/(v0+v1)
    let began=null
    const way=(p,k)=>bearing(p.at(max(0,k-.02)),p.at(min(1,k+.02)))
    const state={...own,phase:'approach',pose:'glide',canSkip:false,aboard:false,walker:{rest(){}},release:0,
      lowerAt(t){
        const u=clamp((t-now)/seconds),k=smooth(0,1,u)
        if(u>=1)state.phase='riding'
        return {...inward.at(k),yaw:turnTo(turnTo(start.yaw,way(inward,k),smooth(0,.35,u)),-PI+.35,smooth(.72,1,u)),speed:start.speed*(1-u)+inward.length/seconds*k*(1-k)*4*.5}
      },
      rideAt:()=>{if(!this.ridden){this.ridden=l;l.stage=this.staged(l)};return false},
      startExit:()=>{
        this.ridden=null;l.stage=null;state.phase='exit';began=null
        // Skipped to the top: the lift is moved on to where a chair has just let the rider go, or one could be passing through them.
        if(track&&!this.world.liftDone){
          const gap=track.total/l.view.count,s=off.s+speed*step.time-speed*(this.world.time+l.ahead)
          l.ahead+=(s%gap+gap)%gap/speed
        }
      },
      upperAt(t){
        began??=t
        const u=clamp((t-began)/leaving),s=(t-began)*(v0+(v1-v0)*u/2),k=clamp(s/out.length)
        state.phase=u<1?'exit':'done'
        return {...out.at(k),yaw:way(out,k),speed:mix(v0,v1,u)}
      }
    }
    return state
  }
  // The boarding moment at the lift itself (boardview.js): the first carrier `x` metres before the loading line, and
  // for the state `m` of the timing the lift's clock, the carrier that is meant and where it hangs. `hand` gives them to the ride.
  staged(l){
    const {world}=this,{track}=l.view,v=track?speed:2.4,s0=track?track.length+PI*radius+load.d:3.4,count=l.view.count
    const step=(track?track.total:2*l.view.length)/count,clock=l.time
    let i=floor((s0-2.5*v-clock*v)/step)
    // Whoever went up the lane first has the first one.
    while(this.aboard(l,l.first-i*l.every))i--
    const x=clock*v+i*step-s0
    const stage={gap:step,x,clock:m=>clock+(m.x+m.n*step-x)/v,seat:m=>((i-m.n)%count+count)%count}
    if(!track)return stage
    const low=track.nodes.at(-1)
    return Object.assign(stage,{x0:low.x+load.x,d0:-low.z-load.d,at:q=>track.sample(s0+q).point,hand(m){
      const k=touchdown(track)
      Object.assign(world,{liftSeat:stage.seat(m),liftClock:stage.clock(m),liftClock0:stage.clock(m),liftStart:s0+m.x,liftTop:{...k,deck:l.view.course.heightAt(k.x,-k.z)}})
    }})
  }

  // ---- what is seen from afar ----
  *afar(){
    const c=this.course,ground=c.terrain,towers=new Parts(),rope=[],cover=covers[c.m.id]||'#186680',trim=trims[c.m.id]||'#186680',{line}=this.gondola.view,ry=atan2(-line.ox,line.od)
    const wire=(P,n)=>{for(let i=0;i+n<P.length;i+=n)rope.push(P[i],P[min(P.length-1,i+n)])}
    this.far=group(this.root);this.stops=[]
    // Every tower a little slimmer than the one it stands for: close by it is lost inside.
    const post=(x,z,y,r0,r1,arm,thick,turn=0)=>{const g=ground(x,-z);towers.bar(steel,r0,[x,g-.5,z],[x,y,z],r1,6).block(dark,x,y,z,arm,thick,thick*1.4,0,0,turn)}
    const stop=(l,d,far,b)=>{const m=b.mesh(this.far,this.plain);m.castShadow=m.receiveShadow=false;this.stops.push({m,l,d,far})}
    this.plain=new T.MeshLambertMaterial({vertexColors:true})
    for(const l of this.chairlifts){
      yield
      const {nodes,down,up}=l.view.track
      for(const p of nodes.slice(1,-1))post(p.x,p.z,p.y-.6,p.stub?.2:.4,p.stub?.16:.23,4.7,.2)
      for(const [P,s] of [[down.path,-1],[up.path,1]])wire(P.map(p=>vec(p.x+s*radius,p.y,p.z)),4)
      for(const p of [nodes[0],nodes.at(-1)]){
        const b=new Parts(),g=ground(p.x,-p.z),hut=p!==nodes[0]&&operatorHut(l.view.course)
        b.block(cover,p.x,p.y+.92,p.z,6.5,1.3,6.1).block(snow,p.x,p.y+1.72,p.z,6.2,.36,5.8).block(steel,p.x,(g+p.y)/2,p.z,1,p.y-g,1.2)
        if(hut)b.block(timber,hut.x,hut.y+1,-hut.d,2,2.4,2).block(snow,hut.x,hut.y+2.4,-hut.d,2.4,.4,2.4)
        stop(l,-p.z,230,b)
      }
    }
    for(const t of line.towers)post(t.x,-t.d,t.y-.95,.48,.3,gauge+1.2,.3,ry)
    const on=(s,l)=>{const p=line.at(s,l);return vec(p.x,line.ropeY(s),-p.d)}
    for(const l of [-gauge/2,gauge/2])wire(Array.from({length:ceil(line.length/8)+1},(_,i)=>on(min(line.length,8*i),l)),2)
    for(const st of line.stations){
      const b=new Parts(),p=line.at(st.s+st.dir*6.75),e=line.at(st.s-st.dir*4.8),bar=(color,q,y,w,h,L)=>b.block(color,q.x,st.y+y,-q.d,w,h,L,0,0,ry)
      bar('#8191a2',p,-1.6,12.4,3.2,23.5);bar('#1b2a38',p,4.2,12.2,1.3,23);bar(trim,p,4.98,14,.3,25);bar(snow,p,5.3,13.6,.36,24.6);bar('#d5dde4',e,2.4,12.4,4.8,.3)
      stop(this.gondola,line.at(st.s).d,260,b)
    }
    const {tow}=this,n=round((tow.d1-tow.d0)/30)
    for(let k=0;k<=n;k++){
      if((k&15)===0)yield
      const d=mix(tow.d0,tow.d1,k/n),x=tow.x(d),y=ground(x,d)
      post(x,-d,y+6.7,.13,.1,2,.08)
      if(k%n===0)stop(tow,d,150,new Parts().block(timber,x-2.6,y+1,-d,2.1,2.5,2.1).block(snow,x-2.6,y+2.6,-d,2.5,.44,2.5))
    }
    for(const s of [-1,1])wire(Array.from({length:n*3+1},(_,i)=>{const d=mix(tow.d0,tow.d1,i/n/3);return vec(tow.x(d)+s*tow.view.sheave,tow.view.cableY(d),-d)}),1)
    const posts=towers.mesh(this.far,this.plain);posts.castShadow=posts.receiveShadow=false
    // A rope is thinner than a point of the picture from some sixty metres on, and fades by as much as it is.
    const thin=new T.LineBasicMaterial({color:'#26313b',transparent:true})
    thin.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>','gl_FragColor.a*=min(1.,62./vFogDepth);\n#include <fog_fragment>')}
    this.far.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(rope),thin))
    // Chairs, the people on them and cabins, each kind in one draw. The white of a form takes the colour of its own.
    const many=(b,count)=>{const m=new T.InstancedMesh(b.geo(),this.plain,count);m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);this.far.add(m);return m},total=this.chairlifts.reduce((n,l)=>n+l.view.count,0)
    this.farChairs=many(new Parts().block(steel,0,-.6,-.12,.1,1.2,.1).block(steel,0,-1.18,-.26,2.5,.09,.09).block('#1b5268',0,-1.82,-.28,2.5,.62,.12).block('#22778e',0,-2.12,0,2.5,.14,.56)
      .block(steel,-1.25,-1.68,-.13,.08,1.05,.1).block(steel,1.25,-1.68,-.13,.08,1.05,.1),total)
    this.farPeople=many(new Parts().block('#ffffff',0,-1.72,-.05,.46,.62,.3).block('#c9cdd2',0,-1.28,-.02,.27,.3,.28).block('#4a4f58',0,-2.0,.25,.38,.18,.5).block('#4a4f58',0,-2.36,.5,.34,.6,.18).block(dark,0,-2.7,.6,.3,.05,1.6),3*total)
    this.farCabins=many(new Parts().block('#ffffff',0,-2.72,0,1.9,.76,1.9).block('#141c24',0,-2.0,0,1.84,.72,1.84).block('#ffffff',0,-1.42,0,1.9,.42,1.9).block('#39424b',0,-.6,0,.12,1.2,.16),line.cabins)
    this.farPeople.instanceColor=new T.InstancedBufferAttribute(new Float32Array(9*total),3);this.farCabins.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*line.cabins),3)
    this.cloth=palette.map(v=>new T.Color(v));this.livery=(liveries[c.m.id]||liveries.vento).map(v=>new T.Color(v))
  }
  setDetail(level){for(const _ of this.detailRows(level)){} }
  *detailRows(level){
    this.level=level
    this.folk.chairs.setDetail(level)
    for(const l of this.chairlifts){yield* l.view.detailRows(level);yield}
    this.gondola.view.setDetail(level);yield
    this.tow.view.setNear(level>0&&this.course.decor>0)
  }
  update(clock,d,air=clock){
    // A run that is ended or begun again on the way up.
    if(this.world.mode!=='lift')this.ridden=null
    const {world,course:c,ridden,gondola,tow}=this,now=world.time,dt=clamp(now-(this.now??now),0,.2)
    // A run started again, with the clock set back: who sat on a chair and when a gate shut has yet to happen.
    if(now<this.now)for(const l of this.all){l.since=-1e9;l.view.own=null;for(const ch of l.view.chairs||[])ch.pass=null}
    this.now=now
    this.folk.update(now,d,air)
    if(ridden){
      // The boarding and the ride of a chair or a tow set its clock; the gondola hurries between its stations.
      if(ridden===gondola){const {line}=gondola.view,{s}=cabinAt(line,world.roamGondola?.tau??line.ride.from);gondola.ahead+=dt*3.2*smooth(0,60,min(s-mouth,line.length-mouth-s))}
      else ridden.ahead=clock-now
      c.at.d=d;c.at.x=ridden.x(d)
    }
    const {x}=c.at,gone=(l,d)=>hypot(d-c.at.d,l.x(d)-x)
    for(const l of this.all){
      l.time=now+l.ahead
      if(gone(l,l.d1)<150){if(l.busy<1e9){l.still=l.time;l.busy=1e9}}else if(l.busy===1e9)l.busy=l.time
    }
    for(const l of this.chairlifts){
      const {view}=l
      view.update(l.time,c.at.d,air);nearPieces(view.steel,c.at.d)
      view.signs.visible=view.fine&&min(abs(c.at.d-l.d0),abs(c.at.d-l.d1))<150
      l.off=gone(l,clamp(c.at.d,l.d0,l.d1))
    }
    this.nearest=this.chairlifts.reduce((a,l)=>l.off<a.off?l:a)
    gondola.view.update(gondola.time,c.at.d,air)
    if(tow.view.root.visible=c.at.d>tow.d0-150&&c.at.d<tow.d1+150){tow.view.update(tow.time,!c.m.dark);nearPieces(tow.view.still,c.at.d,150)}
    for(const q of this.stops)q.m.visible=abs(q.d-c.at.d)>=q.far
    stationFinish(this,c.decor>0&&!world.renderer?.xr?.isPresenting)
  }
  // Which of the far ones the camera sees, just before the scene is drawn with it.
  draw(cam){
    const seen=this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)),{o,ball,farChairs,farPeople,farCabins,course:c,people}=this,eye=cam.position
    this.gondola.view.draw(seen,eye)
    const visible=(p,far)=>{ball.center.copy(p);return p.distanceToSquared(eye)<far*far&&seen.intersectsSphere(ball)},eco=this.level<1
    let chairs=0,riders=0,cabins=0
    o.scale.set(1,1,1)
    for(const l of this.chairlifts){
      const {view}=l,{total,length}=view.track,yaw=atan2(l.x(1)-l.x(0),-1)
      for(const [i,ch] of view.chairs.entries()){
        if(ch.near||!ch.point||!visible(ch.point,eco?400:850))continue
        // Down the hill on the slack side, up it on the other.
        o.position.copy(ch.point);o.rotation.set(0,ch.s<length?yaw:yaw+PI,0);o.updateMatrix()
        farChairs.setMatrixAt(chairs++,o.matrix)
        if(ch.s<length||ch.s>total-8)continue
        view.party(ch,i,l.time)
        for(let j=0;j<3;j++)if(ch.mask&1<<j){
          const e=o.matrix.elements,to=farPeople.instanceMatrix.array,w=[-.72,.06,.77][j],k=riders*16
          to.set(e,k);to[k+12]+=e[0]*w;to[k+14]+=e[2]*w
          farPeople.setColorAt(riders++,this.cloth[(ch.look[0]+j*3)%10])
        }
      }
    }
    const {away}=this.gondola.view,at=this.spare??=vec()
    o.rotation.set(0,atan2(-this.gondola.view.line.ox,this.gondola.view.line.od),0)
    for(let i=0;i<away.length;i+=4){
      if(!visible(at.set(away[i],away[i+1],-away[i+2]),eco?700:1700))continue
      o.position.copy(at);o.updateMatrix()
      farCabins.setMatrixAt(cabins,o.matrix);farCabins.setColorAt(cabins++,this.livery[+(away[i+3]%4===3)])
    }
    for(const [m,n] of [[farChairs,chairs],[farPeople,riders],[farCabins,cabins]]){m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}
    // Whoever is being towed up the nursery slope.
    const {tow}=this,near=[40,14,0][2-this.level]??0
    for(const m of people)m.count=0
    if(tow.view.root.visible&&!c.m.dark)for(const [i,q] of tow.view.riders(tow.time,1e9,[]).entries()){
      const far=hypot(q.x-eye.x,-q.d-eye.z)
      if(far>towed||!visible(at.set(q.x,q.y+1,-q.d),towed))continue
      const m=people[far<near&&people[0].count<6?0:1]
      if(m.count>=30)continue
      o.position.set(q.x,q.y+.02,-q.d);o.rotation.set(q.pitch,q.yaw,0,'YXZ');o.updateMatrix()
      person(m,o.matrix,q.look,tow.time+i*1.7,2.4,0,0)
    }
    flush(people)
  }
  dispose(){
    stationFinish(this,false)
    this.hooks?.delete(this.hook);this.folk?.dispose()
    for(const {kind,view} of this.all){
      if(kind!=='button'){view.dispose();continue}
      view.plain.dispose();view.plainForm.dispose();view.closeForm?.dispose();view.near?.dispose();disposeTree(view.root)
    }
    this.plain?.dispose();if(this.root)disposeTree(this.root)
  }
}
