// Platform passengers are in ski boots, with their gear in their gloves.
// Their whole pose is still baked into the station batch. The moving person
// tags boots for gait and carried gear for the shared doorway duck.
import * as T from 'three'
import {figure,batch,person,flush} from './crowd-rig.js'
import {meet,part} from './crowd-talk.js'
import {Parts} from './mesh.js'
import {gauge,cabinAt} from './gondola.js'
import {clamp,mix,smooth} from './trails.js'
import {PANEL,PAINT,METAL,RUBBER} from './homestead.js'
import {palette,hash,jackets,pantsOf,bide} from './folk.js' // used in functions only: folk.js gets here itself, by way of the lifts

export const carryHeight=.88
const carryTag=2,holdX=.286,holdZ=.064
const styles=[
  ['#267d83','#233c51','#ecd47c','#d36335','#be8667','#98cbd9','#253849'],
  ['#c35c36','#334152','#f7eee0','#237078','#794a34','#da985e','#385465'],
  ['#665b91','#36344a','#cbd9df','#daa33b','#e2ab8c','#82aabd','#2a5860'],
  ['#5e7138','#2f374b','#efca91','#ae593a','#a67050','#aac8ce','#374039'],
  ['#a45c55','#353b51','#ccddd4','#c8a336','#dba78b','#87a1bd','#273e43'],
  ['#486787','#3d414c','#d98c55','#715a9c','#cb8c67','#a6ced2','#556073']
]
// An untextured nose, a lip, eyes behind lifted goggles, and a lens catch.
// A few flat facets are legible up close without a material per feature.
function detail(b,paint,xyz,tri){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(tri);b.add(g,paint)
}
// A thin, closed ski with a waisted sidecut and a lifted tip; carry both
// clipped base to base. Four cross-sections and one material per batch.
function handSki(){
  const pos=[],index=[],stations=[[-.680,.74,.01],[-.36,1.00,0],[.26,.85,0],[.66,1.04,.006],[.754,.36,.044]]
  for(const [y,w,lift] of stations)for(const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]])pos.push(x*.043*w,y,z*.007+lift)
  for(let r=1;r<stations.length;r++)for(let j=0;j<4;j++){
    const a=(r-1)*4+j,b=(r-1)*4+(j+1)%4
    index.push(a,a+4,b,b,a+4,b+4)
  }
  const n=pos.length/3-4
  index.push(0,1,3,1,2,3,n,n+3,n+1,n+1,n+3,n+2)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setIndex(index);g.computeVertexNormals()
  return g
}
function carriedKit(b,i,tint,walking){
  const r=walking?.20:[.15,-.25,.25,-.18,.13,-.16][i]
  const a=walking?.34:[.47,.52,.32,.51,.29,.52][i]
  const skiTilt=new T.Quaternion().setFromEuler(new T.Euler(r,a,0,'YXZ'))
  // Right glove holds the skis at the bindings, not by the thin tips.
  for(const s of [-1,1]){
    const g=handSki().translate(s*.008,0,s*.018).applyQuaternion(skiTilt)
    b.add(g,s<0?'#223442':tint,holdX,carryHeight,holdZ)
  }
  b.block('#2e3d4d',holdX,carryHeight+.15,holdZ+.028,.082,.064,.045,0,r*.14,0,0)
  // The left glove bundles both pole shafts halfway along, with wrist
  // loops/grips up and the baskets well off the deck.
  for(const s of [-1,1]){
    const x=-holdX+s*.014
    const top=[x-.014,carryHeight+.485,holdZ+.12],foot=[x+.025,carryHeight-.642,holdZ-.183]
    b.bar('#8798ab',.007,foot,top,.010,3)
    b.bar('#263746',.014,[top[0]+.002,top[1]-.117,top[2]-.025],top,.013,3)
    const basket=new T.CircleGeometry(.028,4).rotateX(-Math.PI/2)
    b.add(basket,'#293849',foot[0],foot[1]+.064,foot[2]+.02)
  }
}
// Move parallel with the door before entering its narrow aperture. This
// affects only the rendered queue; the lift and seating clocks stay put.
export function carryingDoorU(cross,head,doorU){
  const through=(head.l-cross.l)/(head.l-(gauge/2+.64))
  return mix(head.u,doorU,smooth(.09,.51,through))
}
export function stationSkier(i,walking=false){
  const [coat,pants,helmet,gear,skin,lens,pack]=styles[i],b=new Parts()
  const g=figure(2,false),{position:p,joint,color}=g.attributes;g.computeBoundingBox()
  const colors=[null,coat,pants,helmet,gear,skin,null,lens,pack].map(h=>h&&new T.Color(h))
  const raised=i%3!==2,head=1.577,hz=.048
  const boot=new Float32Array(p.count),sole=g.boundingBox.min.y
  for(let j=0;j<p.count;j++){
    const dye=joint.getZ(j),c=colors[dye]
    if(walking&&joint.getX(j)===3)boot[j]=joint.getY(j)*Math.min(1,Math.max(0,1-p.getY(j)/.55))
    if(c)color.setXYZ(j,c.r,c.g,c.b)
    // The piste pose presses boot soles a little into the snow; they're on
    // the station deck here. Taper the offset before the shin joins it.
    if(joint.getX(j)===3&&p.getY(j)<.16)p.setY(j,p.getY(j)-sole*Math.min(1,1-p.getY(j)/.16)**2)
    if(dye===7&&raised)p.setXYZ(j,p.getX(j),p.getY(j)+.077,p.getZ(j)-.009)
    if(dye===3){ // A higher brim exposes the face below it.
      p.setY(j,p.getY(j)+.033)
    }
    if(dye===5){ // A rounded cheek and chin, rather than the far LOD's tiny jowl.
      p.setXYZ(j,p.getX(j)*1.10,head+(p.getY(j)-head)*1.12,p.getZ(j)+.018)
    }
  }
  b.add(g,null)
  detail(b,skin,[-.022,head-.019,hz+.111,.022,head-.019,hz+.111,0,head+.026,hz+.109,0,head-.012,hz+.145],[0,3,2,3,1,2,0,1,3])
  const patch=(c,x,y,z,w,h)=>detail(b,c,[x-w,y-h,z,x+w,y-h,z,x+w,y+h,z,x-w,y+h,z],[0,1,2,0,2,3])
  patch('#794e45',0,head-.043,hz+.108,.022,.0045)
  if(raised)for(const s of [-1,1])patch('#302d36',s*.041,head+.009,hz+.104,.013,.0075)
  patch('#d8eced',-.038,head+.028+(raised?.077:0),hz+.145-(raised?.009:0),.032,.004)
  const carryStart=b.parts.reduce((n,p)=>n+p.attributes.position.count,0)
  carriedKit(b,i,gear,walking)
  const mesh=b.geo()
  mesh.userData.carryStart=carryStart
  if(walking){
    const a=new Float32Array(mesh.attributes.position.count)
    a.set(boot);a.fill(carryTag,carryStart)
    mesh.setAttribute('queueBoot',new T.BufferAttribute(a,1))
  }
  return mesh
}

// ---- the people on both platforms on High and Ultra: the crowd's own, alive ----
// Two steps drawn at the most: the near bodies with the finest among them, or from afar the light ones. No shadow: they stand under a
// roof. Nobody can be touched here, so where they stand is only picture: each follows the one ahead along a path and never comes
// closer than PLACE, which is what keeps them out of each other. Boarding goes by the lift's own clock.
const PLACE=1.02,PACE=1.15,NEAR=44,DOOR=gauge/2+.64,HEAD=4.6,LANE=5.56,ON=3.8,OFF=5.15,STEP=.95,PEOPLE=8
// [u out along the platform, l across it]. A small room for skis against the back wall is where they come from and go to: outside the
// ground may fall away or a fir may stand. Below they walk along the cabins' side of the blue rail and queue behind it.
const ways=[[[4.5,4.7],[4.6,5.3],[3.9,5.45],[1,5.15],[-4.15,5.15]],[[-4.15,5.15],[1.4,5.15],[4,4.52],[11.5,4.52],[12,5.04],[11.5,LANE],[HEAD,LANE]]].map(way=>{
  const far=[0];for(let i=1;i<way.length;i++)far.push(far[i-1]+Math.hypot(way[i][0]-way[i-1][0],way[i][1]-way[i-1][1]))
  return {way,far,end:far.at(-1)}
})
const spot=(k,s,o)=>{
  const {way,far,end}=ways[k];s=clamp(s,0,end)
  let i=1;while(i<far.length-1&&far[i]<s)i++
  const q=(s-far[i-1])/(far[i]-far[i-1]),[a,b]=[way[i-1],way[i]]
  o.u=mix(a[0],b[0],q);o.l=mix(a[1],b[1],q);o.du=b[0]-a[0];o.dl=b[1]-a[1]
  return o
}
const here={}
// Where on them: before the way in from the piste, past it, into the lane; and before it on the way out.
const GATE=5,PAST=ways[1].far[2]+1.8,TURN=ways[1].far[4],WAIT=ways[0].far[1]+.2
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),PASTIMES=['phone','stamp','snack','look','cream','phone','selfie','look'],HANDS_FULL=['stamp','look']
// That room, in the frame of stationForm (x across, z against the way out): sheet on posts, a curtain of rubber strips for a door.
export function skiRoom(b,dir,paint){
  const box=(f,c,x,y,u,w,h,l)=>b.as(f,c,x,y,-dir*u,w,h,l)
  for(const x of [4.5,5.74])box(PANEL,'#c3ccd2',x,1.17,-4.08,.06,2.3,1.24),box(PAINT,'#4d5d69',x,1.17,-3.44,.1,2.34,.1)
  box(PANEL,paint,5.12,2.36,-4.05,1.4,.1,1.36);box(PANEL,paint,5.12,2.2,-3.43,1.2,.24,.08)
  for(let k=0;k<7;k++)box(RUBBER,k%2?'#39454e':'#2f3a43',4.63+k*.163,1.08,-3.45+(k%2)*.02,.17,2.02,.012)
  // A pair of skis on the board above it tells what it is.
  for(const e of [-1,1])b.as(METAL,'#eef2f2',5.12,2.2,-dir*-3.38,.52,.03,.02,0,0,0,e*.32)
}
export class Platforms{
  constructor(parent,c,line){
    this.root=new T.Group();parent.add(this.root)
    this.c=c;this.line=line;this.short=new Set()
    this.near=batch(this.root,0,true,2*PEOPLE+8,palette);this.far=batch(this.root,0,false,2*PEOPLE+8,palette)
    this.meshes=[this.near,this.far];for(const m of this.meshes)m.castShadow=false
    this.sides=line.stations.map((st,j)=>({st,j,people:[],friends:[],cabins:[],gone:new Set(),busy:0}))
    this.o=new T.Object3D();this.ball=new T.Sphere(undefined,1.3);this.t=null;this.on=true
    // At the top two pairs of friends wait for the rest, in the lane nobody queues in.
    ;[[7.2,1],[8.1,-1],[10.0,1],[10.85,-1]].forEach(([u,way],k)=>{const p=this.somebody(c.seed%89+k*7);Object.assign(p,{u,l:LANE,yaw:way*Math.PI/2,child:false,size:1,hold:1});this.sides[0].friends.push(p)})
    this.seen=[]
  }
  // Who they are goes by their number, the same on every device.
  somebody(id){
    const h=k=>hash(id+this.c.seed%997,k),child=h(4)<.24&&!(hash(id-1+this.c.seed%997,4)<.24),board=!child&&h(5)<.27
    return {id,child,board,s:0,v:0,u:0,l:0,lat:0,to:0,yaw:null,hold:0,phase:id*4.13,look:[jackets[Math.floor(h(1)*10)],Math.floor(h(2)*10),pantsOf[Math.floor(h(3)*6)],15],
      size:child?.66+.08*h(6):1,cabin:-1,duck:0,y:.052,speed:0,at:new T.Vector3(),act:{foot:1,room:true,prop:0},talk:null}
  }
  // The lift tells where its cabins are, once a frame; `hide` is the one the player sits in.
  update(time,d,hide){
    this.clock=time;this.hide=hide
    for(const q of this.sides){q.cabins.length=0;q.shown=Math.abs(d-this.line.at(q.st.s).d)<230}
    if(hide<0)return
    const st=cabinAt(this.line,time+hide*this.line.interval,{})
    if(st.station===0)this.sides[0].busy=16
  }
  // Returns how many sit in cabin i: one less while somebody still has to get in, or has got out.
  cabin(i,st,count){
    if(this.short.has(i)&&count)count--
    if(st.station==null)return count
    const q=this.sides[st.station]
    if(st.l<=0||st.turn!=null&&st.l<.1){q.gone.delete(i);if(q.j)this.short.delete(i);return count}
    const u=(st.s-q.st.s)*q.st.dir
    if(st.turn==null)q.cabins.push({i,u,count})
    return count&&(q.j?!this.short.has(i)&&u<ON+STEP+.1&&!q.gone.has(i):q.gone.has(i))?count-1:count
  }
  // Everybody in their place at once, after a jump of the clock.
  settle(q){
    q.gone.clear();if(q.j)this.short.clear();q.people.length=0;q.swap=null
    const {end}=ways[q.j];q.next=Math.floor(this.clock/this.line.interval)%9973
    if(q.j)for(let k=0;k<PEOPLE;k++)q.people.push(Object.assign(this.somebody(q.next++),{s:k<6?end-k*PLACE:GATE-(k-6)*GATE,hold:1}))
    else q.people.push(Object.assign(this.somebody(q.next++),{s:.7*end}))
  }
  step(q,dt){
    const {people,j}=q,{end}=ways[j],up=q.cabins,rider=this.c.skier
    q.busy=Math.max(0,q.busy-dt)
    if(j){
      // Somebody on skis at the foot of the stair, or already on it: the others let them go first, into the cabin too.
      const p=this.line.at(q.st.s+q.st.dir*3,8)
      if(rider&&Math.hypot(rider.x-p.x,rider.d-p.d)<13)q.busy=.2
      const first=people[0]
      for(const c of up)if(c.count&&c.u>=ON&&c.u<ON+.6&&!q.gone.has(c.i)&&!this.short.has(c.i)&&!people.some(p=>p.cabin===c.i)){
        if(first?.cabin<0&&!q.busy&&first.s>end-.2&&(!q.swap||first.lat<=first.to)){first.cabin=c.i;first.from=first.l}
        else if(c.u>ON+.3)this.short.add(c.i) // it leaves with a seat free
      }
    }else{
      const c=up.find(c=>c.count&&c.u<=OFF&&c.u>OFF-.4&&!q.gone.has(c.i))
      if(c&&!people.some(p=>p.cabin>=0||p.s<1.1)){q.gone.add(c.i);people.push(Object.assign(this.somebody(q.next++),{cabin:c.i,hold:1}))}
    }
    // When the next cabin takes somebody, and whether the way across the platform is free till then.
    const next=j?Math.min(...up.filter(c=>c.count&&c.u<ON+STEP).map(c=>Math.max(0,(ON-c.u)/.5)),9):9
    for(let k=0;k<people.length;k++){
      const p=people[k],ahead=people[k-1]
      if(p.cabin>=0){
        // With the cabin as it creeps by: beside its door first, then through it, bent under the frame.
        const c=up.find(c=>c.i===p.cabin),n=c?clamp(j?(c.u-ON)/STEP:(OFF-c.u)/STEP):1,x=j?n:1-n
        if(c){
          const [u0,l0]=j?[HEAD,p.from]:ways[0].way[0],m=smooth(.42,1,x),u=mix(u0,c.u,smooth(0,.55,x)),l=mix(l0,DOOR,m)
          this.walk(p,u,l,dt);p.duck=p.child?0:smooth(.15,.6,m);p.y=mix(.052,.16,smooth(4.3,3.9,l))
        }
        if(n>=1){
          p.duck=0;p.y=.052
          if(j){q.gone.add(p.cabin);people.splice(k--,1);people.push(this.somebody(q.next++))}
          else{p.cabin=-1;p.s=0}
        }
        continue
      }
      let to=j?end:end+1
      if(ahead&&!(q.swap?.adult===p&&ahead.lat<-.5))to=Math.min(to,ahead.cabin>=0?j?end-1.4:0:ahead.s-PLACE)
      if(j&&p.s<=GATE&&(q.busy||q.swap||next<5.2||people[1].child&&!people[0].child&&!people[0].asked))to=Math.min(to,GATE)
      if(!j&&p.s<=WAIT&&q.busy)to=Math.min(to,WAIT)
      // One place at a time: they set off when there is room for a step, and stop when it is made.
      const room=to-p.s;p.going=room>(p.going?.03:.45)
      const v=p.going?Math.min(PACE*(p===q.swap?.child?.6:p.child?.92:1),1.9*room+.08):0
      p.v+=(v-p.v)*(1-Math.exp(-6*dt));p.s=Math.min(p.s+p.v*dt,Math.max(p.s,to))
      // The child steps out where the rail has ended.
      if(!p.to||p.u<5.4)p.lat+=clamp(p.to-p.lat,-1.3*dt,1.3*dt)
      spot(j,p.s,here)
      this.walk(p,here.u,here.l+p.lat,dt,Math.atan2(here.du,here.dl))
      // Skis on the shoulder on the way, upright in the lane and in the little room.
      const hold=j?p.s<1.7||p.s>TURN-2.5:p.s<1.6||p.s>end-2.6;p.hold=clamp(p.hold+(hold?1:-1)*dt/1.1)
      if(!j&&p.s>=end){people.splice(k--,1)}
    }
    if(j&&!q.swap&&next>4)this.manners(q)
    if(q.swap&&!people.includes(q.swap.child)){q.swap.adult.to=0;q.swap=null}
  }
  // A grown-up at the head of the queue lets the child behind them go first, unless somebody is just coming along there.
  manners(q){
    const [a,b]=q.people
    if(!a||!b?.child||a.child||a.asked||a.cabin>=0||a.s<ways[1].end-.1||b.s<ways[1].end-1.2||q.people.some(p=>p.s>GATE&&p.s<PAST))return
    q.people[0]=b;q.people[1]=a;a.asked=true;a.to=.1;b.to=-.98;q.swap={adult:a,child:b}
  }
  // On to (u, l): the stride goes by the way they make, the turn takes a moment.
  walk(p,u,l,dt,way){
    const m=Math.hypot(u-p.u,l-p.l),v=dt>0&&m<1?m/dt:0
    if(p.yaw==null||m>=1)p.yaw=way??Math.PI
    p.speed+=(clamp(v/PACE)-p.speed)*(1-Math.exp(-9*dt));p.phase+=(m<1?m*4.07/p.size:0)+(1-p.speed)*dt*1.62
    const to=way==null?m>.002?Math.atan2(u-p.u,l-p.l):p.yaw:way
    p.yaw+=wrap(to-p.yaw)*(1-Math.exp(-5*dt));p.u=u;p.l=l
  }
  // Whoever is with the k-th in the lane: some have come in twos, and are together as long as they stand together.
  mate(q,k){
    const p=q.people[k],b=[q.people[k-1],q.people[k+1]].find(b=>b?.id===(p.id^1)),near=a=>a.cabin<0&&a.s>TURN&&a.speed<.3
    return b&&hash(p.id>>1,9)<.6&&Math.abs(b.s-p.s)<1.3&&near(b)&&near(p)?b:null
  }
  // What somebody does while they stand.
  pass(q,p,mate){
    const {act}=p,t=this.clock,idle=1-smooth(.05,.3,p.speed)
    for(const k of ['read','stamp','wave','glance','point','fuss'])act[k]=0
    act.clock=t;act.hold=p.hold;act.duck=p.duck;act.prop=p.board?11:0;p.talk=null;p.turn=0
    const w=q.swap
    if(w?.adult===p){act.point=idle;act.glance=clamp(wrap(this.world(q,Math.atan2(w.child.u-p.u,w.child.l-p.l))-this.world(q,p.yaw)),-1,1)}
    else if(mate){
      // Turned to each other, one word after the other; in the lane the one in front turns round to it.
      const n=Math.min(p.id,mate.id)
      if(p.s>mate.s)p.turn=2.2*idle
      p.talk=(p.id===n?1:-1)*Math.sin(t*.9+n)
    }
    else if(p.cabin<0){
      bide(act,t,p.id%997,p.board?HANDS_FULL:PASTIMES)
      act.read*=idle;act.stamp*=idle;act.fuss*=idle;if(p.board)act.prop=11
    }
  }
  // A direction on the platform as a turn in the world.
  world(q,yaw){
    const {line}=this,a=Math.sin(yaw)*q.st.dir,b=Math.cos(yaw)
    return Math.atan2(a*line.ox+b*line.nx,-(a*line.od+b*line.nd))
  }
  draw(seen,eye){
    const dt=this.t==null?-1:this.clock-this.t,all=this.seen;this.t=this.clock
    all.length=0
    for(const q of this.sides){
      if(!this.on||!q.shown){q.ready=false;continue}
      if(!q.ready||dt<0||dt>1){this.settle(q);q.ready=true;this.step(q,0)}
      else for(let left=dt;left>1e-5;left-=.05)this.step(q,Math.min(left,.05))
      for(const p of [...q.people,...q.friends]){
        const at=this.line.at(q.st.s+q.st.dir*p.u,p.l)
        p.at.set(at.x,q.st.y+p.y,-at.d);p.side=q
        this.ball.center.copy(p.at);this.ball.center.y+=.9
        if(seen.intersectsSphere(this.ball)){p.k=eye?eye.distanceTo(p.at):0;all.push(p)}
      }
    }
    all.sort((a,b)=>a.k-b.k)
    for(const m of this.meshes)m.count=0
    const mesh=all[0]?.k<NEAR?this.near:this.far,{o}=this;this.odd^=1
    for(const p of all){
      const q=p.side,friend=q.friends.indexOf(p),k=q.people.indexOf(p),mate=friend>=0?q.friends[friend^1]:this.mate(q,k)
      // Past eight metres a new pose every other frame is enough; where they are is new in every one.
      if(p.k<8||(this.odd^p.id&1)||!p.act.rowed){this.pass(q,p,mate);p.act.rowed=0}
      o.position.copy(p.at);o.rotation.y=this.world(q,p.yaw)+p.turn;o.scale.setScalar(p.size);o.updateMatrix()
      if(!mate||p.k>28)part(p.act,dt)
      else p.talk=null
      if(mate&&p.k<=28&&p.id<mate.id)meet(3e6+2*p.id+q.j,'queue',this.t,[p,mate].map(p=>({id:p.id,x:p.at.x,d:-p.at.z,y:p.at.y,yaw:this.world(q,p.yaw)+p.turn,size:p.size,look:p.look,act:p.act})))
      person(mesh,o.matrix,p.look,p.phase,p.speed,0,p.child,0,0,0,p.talk,p.act)
    }
    flush(this.meshes)
  }
}
