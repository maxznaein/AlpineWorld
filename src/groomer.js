// Night grooming. After the lifts close a snowcat takes one strip of the
// piste: a blade at the front levels what the day left, a tiller at the
// back lays corduroy. The driver follows marker wands in the dark and the
// job is judged on how much of the marked lane the tiller passed over.
// The simulation (lane, GroomRun, driver) is pure and runs in node. The
// Snowcat class below it is the Three.js side.
import * as T from 'three'
import {Parts,group,put,disposeTree,vec} from './mesh.js'
import {clamp,damp,mix,smooth,random} from './trails.js'
import {palette} from './folk.js'
import {body} from './crowd-body.js'
import {dressed} from './crowd-people.js'
import {pose,skinned,WIDTH,SIZES} from './crowd-pose.js'
import {strike} from './rescue.js'
const {abs,atan,sin,cos,max,min,floor,hypot}=Math

// Metres from the middle of the machine to the blade, to the tiller and to
// the trailing edge of its comb, the width the tiller finishes and half the width of blade and tracks.
// Speeds in m/s: about 6, 12 and 20 km/h.
export const cat={blade:3.7,tiller:3.5,comb:4.25,width:5.6,reach:2.75,slow:6/3.6,cruise:12/3.6,fast:20/3.6}
// The lane is a little narrower than the tiller, as passes overlap. One
// shift is the last kilometre of the run, so every piste is the same job.
const laneHalf=2.4,cellAcross=.4,cellAlong=1,shift=1000,wandOut=4.7,wandGap=18

export function lane(c){
  const rng=random(c.seed*5+17),p=rng()*6.2832,q=rng()*6.2832
  // On the shortest pistes the machine still starts clear of the start gate, where a crew's riders line up.
  const start=max(36,c.length-shift-20),d0=start+12,d1=c.length-8
  // A gentle weave that stays clear of the piste edge and its chalets.
  const x=d=>c.center(d)+clamp(c.half(d)-6,0,5.6)*smooth(start+16,start+80,d)*(1-smooth(c.length-60,c.length-14,d))*(.8*sin(d*.024+p)+.2*sin(d*.063+q))
  const rows=floor((d1-d0)/cellAlong),mid=new Float64Array(rows)
  for(let j=0;j<rows;j++)mid[j]=x(d0+(j+.5)*cellAlong)
  // Wands alternate sides: cool white on the left, amber on the right.
  const wands=[]
  for(let i=0,d=d0+3;d<d1-4;d+=wandGap/2,i++){
    const side=i%2?1:-1
    wands.push({d,x:x(d)+side*wandOut,side,down:false,lay:0})
  }
  return {start,d0,d1,x,half:laneHalf,rows,across:Math.round(laneHalf*2/cellAcross),mid,wands}
}

export class GroomRun{
  constructor(c){
    this.kind='groom'
    this.c=c
    this.lane=lane(c)
    this.cells=new Uint8Array(this.lane.rows*this.lane.across)
    this.total=this.cells.length
    this.done=0;this.passed=0
    this.stall=0;this.mark=-1;this.next=0;this.stray=0
    // Where the tiller has been, a point a metre, for the corduroy.
    this.path=[]
    this.failed=''
    this.tip='Keep the tiller between the wands. Tuck to speed up, brake to slow'
  }
  begin(r){
    const c=this.c,l=this.lane
    this.r=r
    r.d=l.start;r.x=l.x(l.start);r.yaw=c.direction(l.start)
    r.y=r.ground=c.heightAt(r.x,r.d)
    r.engine=0
    this.sweep(r)
    return this
  }
  // Percent of the whole lane, and of the part already behind the tiller.
  get cover(){return 100*this.done/this.total}
  get sofar(){return this.passed?min(100,100*this.done/(this.passed*this.lane.across)):100}
  result(){return {finished:!this.failed,cover:Math.round(this.cover*10)/10,jolts:0,time:this.r.time}}
  hud(){return 'Lane groomed '+Math.round(this.sofar)+'%'}
  summary(r){return 'Lane groomed '+Math.round(this.cover)+'%'+(r.hits?' · '+r.hits+' knock'+(r.hits===1?'':'s'):'')}
  // Mark every cell under the tiller bar and pack the snow there.
  sweep(r){
    const l=this.lane,ca=cos(r.yaw),sa=sin(r.yaw),tx=r.x-sa*cat.tiller,td=r.d-ca*cat.tiller,hw=cat.width/2
    for(let k=-hw;k<=hw+.001;k+=.25){
      const px=tx+k*ca,pd=td-k*sa,j=floor((pd-l.d0)/cellAlong)
      this.c.pack?.press(px,pd,.1)
      if(j<0||j>=l.rows)continue
      const i=floor((px-l.mid[j]+laneHalf)/cellAcross)
      if(i<0||i>=l.across)continue
      const n=j*l.across+i
      if(!this.cells[n]){this.cells[n]=1;this.done++}
    }
    this.passed=clamp(floor((td-l.d0)/cellAlong),this.passed,l.rows)
    const last=this.path.at(-1),cx=r.x-sa*cat.comb,cd=r.d-ca*cat.comb
    if(!last||hypot(cx-last[0],cd-last[1])>=1)this.path.push([cx,cd,r.yaw])
    this.off=tx-l.x(td)
  }
  tick(r,c,u,dt,assist=true,emit=()=>{},o=null){
    if(r.ended)return
    r.time+=dt
    u.jump=false
    this.stall=max(0,this.stall-dt)
    // Hydrostatic drive: the machine holds the speed it is asked for, up
    // or down the hill and whatever the snow is like.
    const want=this.stall>0?0:u.brake?cat.slow:u.tuck?cat.fast:cat.cruise
    r.speed=want>r.speed?min(want,r.speed+1.3*dt):max(want,r.speed-2.6*dt)
    r.engine=damp(r.engine,clamp(.25+r.speed/cat.fast*.6+(want>r.speed?.3:0)),3,dt)
    r.brake=damp(r.brake,u.brake?1:0,8,dt)
    r.tuck=damp(r.tuck,u.tuck&&!u.brake?1:0,5,dt)
    // Tracks turn the machine slowly and it never skids. The faster it
    // goes the wider the arc. The steering aid only holds the line of the
    // piste. Finding the lane is the driver's work.
    r.turn=damp(r.turn,clamp(u.steer||0,-1,1),2.8,dt)
    const lock=.46/(1+.16*max(0,r.speed-cat.cruise)),along=c.direction(r.d+6)
    const hold=assist?clamp((along-r.yaw)*1.4,-lock,lock)*(1-abs(r.turn)):0
    r.yaw=clamp(r.yaw+(r.turn*lock+hold)*dt*smooth(0,1.2,r.speed),along-1,along+1)
    const ds=r.speed*dt
    r.x+=sin(r.yaw)*ds
    r.d+=cos(r.yaw)*ds
    r.length+=ds
    r.top=max(r.top,r.speed)
    // The bank at the edge of the piste stops the machine dead.
    const edge=r.x-c.center(r.d),bound=c.half(r.d)-1.2
    if(abs(edge)>bound){
      r.x=c.center(r.d)+Math.sign(edge)*bound
      if(this.stall<=0){
        r.hits++;r.speed=0;this.stall=1.3
        r.yaw=along-Math.sign(edge)*.22
        emit('work',{text:'Into the bank',level:'bad',seconds:1.5});emit('land',0)
      }
    }
    // So does a marker wand under the blade or the tracks.
    const w=this.lane.wands
    while(this.next<w.length&&w[this.next].d<r.d-6)this.next++
    for(let n=this.next;n<w.length&&w[n].d<r.d+6;n++){
      const m=w[n]
      if(m.down)continue
      const ex=m.x-r.x,ed=m.d-r.d,lx=ex*cos(r.yaw)-ed*sin(r.yaw),ld=ex*sin(r.yaw)+ed*cos(r.yaw)
      if(abs(lx)<cat.reach&&ld<cat.blade+.2&&ld>-cat.tiller){
        m.down=true;m.lay=r.yaw
        r.hits++;r.speed*=.25;this.stall=.45
        emit('work',{text:'Marker flattened',level:'bad',seconds:1.3});emit('land',0)
      }
    }
    const ground=c.heightAt(r.x,r.d)
    r.y=r.ground=ground
    r.jump=0;r.contact=true
    // The hull sits across four points of the tracks.
    const fx=sin(r.yaw)*2.2,fd=cos(r.yaw)*2.2,sx=cos(r.yaw)*1.6,sd=-sin(r.yaw)*1.6
    r.pitch=damp(r.pitch,-atan((c.heightAt(r.x-fx,r.d-fd)-c.heightAt(r.x+fx,r.d+fd))/4.4),6,dt)
    r.bank=damp(r.bank,atan((c.heightAt(r.x+sx,r.d+sd)-c.heightAt(r.x-sx,r.d-sd))/3.2),6,dt)
    if(r.length-this.mark>=.2){
      this.mark=r.length
      this.sweep(r)
      // Say so once each time the tiller wanders off the lane.
      const out=abs(this.off)>1.6&&this.passed>0&&this.passed<this.lane.rows
      if(out&&!this.stray)emit('work',{text:'Off the lane',level:'bad',seconds:1.2})
      this.stray=out?1:abs(this.off)<.8?0:this.stray
    }
    if(r.d>=c.length){
      this.sweep(r)
      r.ended=true
      r.result=r.time
      emit('finish')
    }
  }
  // A scripted driver for tests and for measuring what a shift is worth.
  // care 1 follows the lane closely, care 0 only keeps to the piste.
  pilot(r,care=1,pace=.75){
    const l=this.lane,look=9,d=r.d+look
    const aim=atan((mix(this.c.center(d),l.x(d),care)-r.x)/look)
    return {steer:clamp((aim-r.yaw)*3.2,-1,1),tuck:pace>.5,brake:pace<.2,jump:false}
  }
}

const red='#bd252b',paintLight='#e24d3d',paintDark='#872e2a',dark='#242a30',rubber='#20262a',
  steel='#828e97',edgeSteel='#b5bfc4',navy='#303a43',yellow='#f2c21b',lamp='#fff3c4',warm='#eebc6c',amber='#ffa51f'
const trackSpan=2.08,trackY=.44,trackRadius=.386,trackPitch=4*trackSpan+2*Math.PI*trackRadius,trackCount=29
// One belt coordinate for the straight runs and two curves. Positive travel
// moves the lower run rearwards by exactly the distance the cat goes forward.
export function trackPose(distance,out={}){
  let q=(distance%trackPitch+trackPitch)%trackPitch
  const straight=2*trackSpan,arc=Math.PI*trackRadius
  if(q<straight){out.y=trackY+trackRadius;out.z=trackSpan-q;out.angle=0}
  else if((q-=straight)<arc){const a=q/trackRadius;out.y=trackY+trackRadius*cos(a);out.z=-trackSpan-trackRadius*sin(a);out.angle=-a}
  else if((q-=arc)<straight){out.y=trackY-trackRadius;out.z=-trackSpan+q;out.angle=Math.PI}
  else {const a=(q-straight)/trackRadius;out.y=trackY-trackRadius*cos(a);out.z=trackSpan+trackRadius*sin(a);out.angle=Math.PI-a}
  return out
}

function belt(width){
  const s=new T.Shape(),a=trackSpan,y=trackY,r=trackRadius-.018
  s.moveTo(-a,y+r);s.lineTo(a,y+r);s.absarc(a,y,r,Math.PI/2,-Math.PI/2,true)
  s.lineTo(-a,y-r);s.absarc(-a,y,r,-Math.PI/2,Math.PI/2,true)
  return new T.ExtrudeGeometry(s,{depth:width,bevelEnabled:false,curveSegments:5}).translate(0,0,-width/2).rotateY(Math.PI/2)
}
class CatParts extends Parts{
  // Eight straight pressings for a bevelled sheet-metal corner. Tiny
  // handles, lights, and tool edges don't need spherically rounded boxes.
  block(c,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0){
    if(r<.07)return super.block(c,x,y,z,w,h,d,0,rx,ry,rz)
    const a=w/2,b=d/2,k=min(r,a*.9,b*.9),s=new T.Shape()
    s.moveTo(a-k,b);s.lineTo(-a+k,b);s.lineTo(-a,b-k);s.lineTo(-a,-b+k)
    s.lineTo(-a+k,-b);s.lineTo(a-k,-b);s.lineTo(a,-b+k);s.lineTo(a,b-k);s.closePath()
    return this.add(new T.ExtrudeGeometry(s,{depth:h,bevelEnabled:false}).translate(0,0,-h/2).rotateX(Math.PI/2),c,x,y,z,rx,ry,rz)
  }
  bar(c,r,a,b,rt=r,n=8){
    const from=vec(...a),end=vec(...b),axis=end.clone().sub(from)
    // Ends disappear into flanges, rails and mount blocks.
    const g=new T.CylinderGeometry(rt,r,axis.length(),min(n,6),1,true)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(vec(0,1,0),axis.normalize()))
    return this.add(g,c,...from.lerp(end,.5).toArray())
  }
}
const quad=(a,b,c,d)=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3))
  g.setIndex([0,1,2,0,2,3])
  g.computeVertexNormals()
  return g
}
const sweep=(levels,thickness=0,reverse=false)=>{
  const pos=[],ids=[],wings=[[-2.74,-.14],[-2.26,-.04],[-1.6,0],[0,.025],[1.6,0],[2.26,-.04],[2.74,-.14]]
  for(const [x,off] of wings)for(const [y,z] of levels)pos.push(x,y,z+off+thickness)
  const n=levels.length
  for(let j=1;j<wings.length;j++)for(let i=1;i<n;i++){
    const a=(j-1)*n+i-1,b=a+n
    ids.push(...(reverse?[a,b,a+1,b,b+1,a+1]:[a,a+1,b,b,a+1,b+1]))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ids);g.computeVertexNormals()
  return g
}
// One road wheel, a metre across its radius, drawn twelve times: dished disc, five openings that show it turning, steel boss.
const wheelAt=[[-2.08,.36],[-1.25,.26],[-.42,.27],[.42,.27],[1.25,.26],[2.08,.36]]
function wheel(){
  const n=16,points=[],colors=[],ids=[],rings=[[.46,.98],[.55,1],[.565,.80],[.545,.74],[.555,.36],[.60,.30],[.605,0]]
  const tints=[rubber,rubber,steel,navy,navy,edgeSteel,edgeSteel].map(c=>new T.Color(c)),hole=new T.Color('#0b0f13')
  for(const [i,[x,k]] of rings.entries())for(let j=0;j<n;j++){
    const a=j*Math.PI*2/n,open=(i===3||i===4)&&j%4<2
    points.push(open?x-.03:x,k*sin(a),k*cos(a))
    ;(open?hole:tints[i]).toArray(colors,colors.length)
    if(i){const b=i*n+j,c=i*n+(j+1)%n,a=b-n,d=c-n;ids.push(a,b,c,a,c,d)}
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(ids);g.computeVertexNormals()
  return g
}
// The driver: the crowd's own body (crowd-body.js) from the waist up, in the seat with both hands on the controls, in a
// woolly hat for the helmet and goggles. Baked in the light of the cab lamp, so it costs no draw and no light of its own.
function driver(glow){
  const {steady}=dressed([4,6,12,15],false,0,palette.map(c=>new T.Color(c))),row=pose(new Float32Array(4*WIDTH),0,3)
  row.set(steady,SIZES)
  strike(row,0,{hip:[0,0,0],pelvis:[-.06,0],chest:[.10,.04],head:[.14,-.10],foot:[[-.12,-.4,.45,0,0],[.12,-.4,.45,0,0]],knee:[[0,1,.3],[0,1,.3]],
    hand:[[-.26,.17,.36],[.24,.20,.38]],elbow:[[-.8,-.5,-.4],[.8,-.5,-.4]]})
  const pos=[],nor=[],col=[],ids=[],p=vec(),n=vec(),c=new T.Color(),lampAt=vec(0,1.05,.25),warmth=new T.Color('#ffd9a0')
  for(const level of [1,0]){
    const g=body(3,level),a=g.attributes,seen=new Map()
    for(let t=0;t<g.index.count;t+=3){
      const i0=g.index.getX(t),zone=a.joint.getX(i0),dye=a.joint.getZ(i0)
      // Torso and head from the near body, arms from the far one; no hair, goggles or legs.
      if(level?!(zone===1&&dye===1||zone===2&&(dye===3||dye===5||dye===8)):zone!==5)continue
      for(let m=0;m<3;m++){
        const i=g.index.getX(t+m)
        if(!seen.has(i)){
          seen.set(i,pos.length/3)
          p.fromBufferAttribute(a.position,i)
          if(dye===8)p.y=min(p.y,-.075) // the buff down round the neck
          skinned(row,0,zone,a.skin.getX(i),a.skin.getY(i),a.skin.getZ(i),p,n.fromBufferAttribute(a.normal,i))
          c.fromArray(steady,16+4*(dye?dye-1:8))
          const k=.22+.95*max(0,n.dot(lampAt.clone().sub(p).normalize()))
          c.multiply(warmth).multiplyScalar(k*glow*.6)
          pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b)
        }
        ids.push(seen.get(i))
      }
    }
    g.dispose()
  }
  const g=new T.BufferGeometry().setIndex(ids)
  for(const [name,v] of [['position',pos],['normal',nor],['color',col]])g.setAttribute(name,new T.Float32BufferAttribute(v,3))
  // Eyes and brows, on the face where the goggles would be.
  const head=vec().fromArray(row,8*4+4),turned=new T.Quaternion().fromArray(row,8*4),b=new Parts().add(g,null)
  for(const s of [-1,1])for(const [y,w,h,paint] of [[.083,.0095,.0065,'#171310'],[.100,.017,.004,'#3a2a1e']])
    b.add(new T.CircleGeometry(1,6).scale(w,h,1).translate(s*.031,y,.1075).applyQuaternion(turned).translate(head.x,head.y,head.z),paint)
  return b.geo()
}
function model(night){
  const b=new CatParts(),g=new CatParts(),f=new CatParts(),t=new CatParts(),panes=new CatParts()
  // Inside the cab, everything is painted as the cab lamp lights it: full at night, a dim interior by day.
  const glow=mix(.45,2.1,night),inside=(c,k=1)=>new T.Color(c).multiply(new T.Color('#ffdca8')).multiplyScalar(k*glow)
  for(const s of [-1,1]){
    const x=s*1.55
    b.add(belt(1.08),rubber,x)
    b.block(red,x,.91,.04,1.13,.11,4.2,.035,0,0,0,1)
     .block(steel,s*1.27,1.03,-1.29,.29,.13,.62,.025,0,0,0,1)
     .block(paintDark,s*1.23,1.39,-.98,.10,.68,1.53,.045,0,0,0,1)
     .block(edgeSteel,s*1.291,1.65,-1.28,.025,.055,.24)
     .block(dark,s*1.51,2.24,-1.64,.08,.31,.20,.035,0,0,0,1)
     .bar(dark,.027,[s*1.13,2.15,-1.6],[s*1.52,2.19,-1.65])
     .bar(steel,.023,[s*1.33,1.27,-.91],[s*1.29,1.95,-.51])
    // Tapered cab pillars and a side window above each separate door.
    const botF=[s*1.19,1.74,-1.96],topF=[s*1.045,2.72,-1.73],botR=[s*1.2,1.74,.10],topR=[s*1.08,2.72,.015]
    b.bar(red,.055,botF,topF,.067,6).bar(red,.055,botR,topR,.068,6)
     .bar(dark,.039,[s*1.205,1.75,-.64],[s*1.07,2.72,-.58],.039,6)
     .bar(dark,.036,botF,botR,.039,6)
    panes.add(s===1?quad(botR,botF,topF,topR):quad(botF,botR,topR,topF),lamp)
    // Vented engine cover and rear stop lamp; lamps sit inside shallow
    // housings, so they're legible without becoming blocks of light.
    for(let z=.53;z<1.85;z+=.25)b.block(dark,s*1.33,1.58,z,.023,.18,.105,0,0,0,s*.24)
    for(const [y,z,xx,w,h] of [[1.26,-2.22,.94,.29,.16],[2.82,-1.92,.40,.27,.16],[2.82,-1.92,.91,.27,.16],[2.82,.24,.86,.27,.15]]){
      b.block(dark,s*xx,y,z,w+.10,h+.07,.15,.035,0,0,0,1)
      g.block(lamp,s*xx,y,z+(z<0?-.08:.08),w,h,.031,.013,0,0,0,1)
    }
    b.block(dark,s*1.2,1.49,2.22,.32,.20,.10,.023,0,0,0,1)
    g.block('#e45a40',s*1.2,1.49,2.285,.24,.105,.035)
    // Push arms, greased cylinders and exposed chromed ram. The portion
    // nearest each hinge follows the existing surface-following blade.
    b.bar(dark,.145,[s*.93,.64,-1.94],[s*.99,.64,-2.86],.115,8)
     .bar(paintDark,.16,[s*.89,.96,-1.91],[s*.99,.57,-2.73],.092,8)
    f.bar(steel,.089,[s*.99,.53,-2.53],[s*1.15,.39,-3.53],.069,8)
     .bar(navy,.093,[s*.95,.83,-2.65],[s*1.34,.73,-3.52],.078,8)
     .bar(edgeSteel,.095,[s*1.16,.41,-3.44],[s*1.16,.41,-3.62],.095,8)
    t.bar(navy,.12,[s*.81,.89,2.0],[s*1.05,.41,3.13],.095,8)
     .bar(edgeSteel,.044,[s*.78,.9,2.38],[s*1.22,.64,3.11],.044,8)
     .block(paintDark,s*2.75,.32,3.43,.08,.58,1.10,.03,0,0,0,1)
     .block(yellow,s*2.67,.45,3.69,.13,.22,.046)
  }
  b.block(navy,0,.73,0,2.25,.55,4.25,.1,0,0,0,1)
   .block(paintDark,0,1.1,-1.93,2.26,.39,.66,.1,0,0,0,1)
   .block(red,0,1.52,-1.02,2.40,.66,2.08,.09,0,0,0,1)
   .block(red,0,1.43,1.12,2.68,.87,2.27,.1,0,0,0,1)
   .block(paintLight,0,1.88,1.19,2.53,.09,1.93,.035,0,0,0,1)
   .block(navy,0,1.65,2.255,1.57,.44,.035)
   .block(dark,0,2.76,-.85,2.28,.15,2.02,.06,0,0,0,1)
   .block(red,0,2.84,-.86,2.34,.10,2.12,.045,0,0,0,1)
   .bar(dark,.065,[1.15,1.78,1.76],[1.15,2.7,1.76],.065,8)
   .bar(steel,.11,[1.15,1.91,1.76],[1.15,2.42,1.76],.11,8)
   .bar(navy,.071,[1.15,2.63,1.76],[1.15,2.73,1.58],.069,8)
  for(let x=-.67;x<=.7;x+=.21)b.block(steel,x,1.66,2.275,.047,.29,.032)
  // Single-sided sloped glass leaves the real first-person work view
  // open. Layer darker rear passenger silhouette and wiper over the panes.
  panes.add(quad([1.19,1.79,-1.96],[-1.19,1.79,-1.96],[-1.045,2.72,-1.73],[1.045,2.72,-1.73]),lamp)
   .add(quad([-1.19,1.79,.105],[1.19,1.79,.105],[1.075,2.72,.018],[-1.075,2.72,.018]),lamp)
  // Seats, dash with its screens, the levers and the headlining with a lamp in it. Then the driver, facing the blade.
  for(const x of [-.38,.44])g.block(inside('#3a3f47',.75),x,1.88,-.60,.50,.10,.50).block(inside('#434a54',.9),x,2.10,-.33,.48,.46,.12,0,-.10).block(inside('#434a54',.95),x,2.42,-.29,.27,.15,.09,0,-.10)
  g.block(inside('#23282e',.7),0,1.87,-1.62,2.1,.10,.36).block(inside('#1b2025',.6),0,1.865,-.75,2.2,.02,1.55)
   .block(inside('#2a3036',.8),-.02,1.98,-1.15,.16,.24,.42).block(inside('#d9d2c2',.5),0,2.675,-.85,2.0,.02,1.55)
   .block(new T.Color('#ffe9bd').multiplyScalar(mix(.35,1,night)),0,2.655,-.95,.34,.02,.14)
   .block(new T.Color('#4fd0a2').multiplyScalar(.75),.10,2.02,-1.47,.26,.17,.02,0,.35).block(new T.Color('#e8a94a').multiplyScalar(.7),-.72,2.00,-1.49,.20,.13,.02,0,.35)
  for(const x of [-.64,-.12])g.bar(inside('#15191d',.9),.014,[x,1.88,-1.02],[x,2.01,-.98]).block(inside('#15191d',1),x,2.02,-.98,.05,.07,.05)
  g.add(driver(glow),null,-.38,1.87,-.62,0,Math.PI)
  g.bar(amber,.087,[.75,2.88,-.50],[.75,3.055,-.50],.064,8)
  b.bar(dark,.025,[.26,1.91,-1.95],[.05,2.29,-1.87]).bar(dark,.018,[-.25,2.15,-1.91],[.31,2.40,-1.86])
   .block(navy,0,1.85,-1.89,2.19,.13,.22,.035,0,0,0,1)
  // Rolled steel blade, narrow polished cutting strip, bolted wear plates
  // and framing ribs. The width stays within the existing cat reach.
  const curve=[[.10,-3.68],[.25,-3.57],[.47,-3.48],[.72,-3.47],[.97,-3.53],[1.16,-3.68]]
  f.add(sweep(curve),paintDark).add(sweep(curve,.075,true),red)
   .add(sweep([[.07,-3.72],[.19,-3.62]]),edgeSteel)
   .add(sweep([[.11,-3.69],[.15,-3.65]],.059,true),steel)
   .add(sweep([[1.10,-3.65],[1.17,-3.70]],.017),paintLight)
  for(const s of [-1,1])for(const x0 of [.6,1.3,2]){
    const x=x0*s
    f.bar(navy,.045,[x,.31,-3.47],[x,.98,-3.435],.037,6)
     .bar(steel,.032,[x,.21,-3.64],[x,.218,-3.58],.035,6)
  }
  t.block(navy,0,.29,3.41,5.48,.34,.93,.07,0,0,0,1)
   .block(red,0,.52,3.32,5.6,.28,.67,.08,0,0,0,1)
   .bar(dark,.19,[-2.75,.21,3.40],[2.75,.21,3.40],.19,10)
   .block(yellow,0,.16,3.91,5.6,.09,.60,.018,.14)
  for(let i=0;i<12;i++){
    const x=(i-5.5)*.46
    t.block(dark,x,.153,4.147,.04,.092,.025)
  }
  for(const s of [-1,1])for(let i=0;i<3;i++)t.block(dark,s*(2.22+i*.145),.38,3.858,.064,.11,.026,0,0,-.47)
  return [b.geo(),g.geo(),f.geo(),t.geo(),panes.geo()]
}
function glowMap(){
  const n=32,data=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const a=max(0,1-hypot(i-15.5,j-15.5)/15.5),k=(j*n+i)*4
    data[k]=data[k+1]=data[k+2]=255;data[k+3]=255*a*a
  }
  const map=new T.DataTexture(data,n,n)
  map.colorSpace=T.SRGBColorSpace
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
// Eight ridges to the tile: lit crests and blue shade in the grooves.
function cordMap(){
  const n=64,data=new Uint8Array(n*4*4)
  for(let j=0;j<4;j++)for(let i=0;i<n;i++){
    const ridge=.5+.5*cos(i/8*6.2832),k=(j*n+i)*4
    data[k]=255*(.7+.24*ridge);data[k+1]=255*(.76+.2*ridge);data[k+2]=255*(.86+.12*ridge);data[k+3]=255
  }
  // Linear values, to sit beside the snow shader's own.
  const map=new T.DataTexture(data,n,4)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}
// Cab glass: clear face on, a mirror at a glancing angle. It gives back the snow, a dark line of peaks and the sky of the hour.
function glassMaterial(night){
  const at=(day,dark)=>({value:new T.Color(day).lerp(new T.Color(dark),night)})
  return new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{sky:at('#5d8fcb','#0c1a33'),low:at('#cfe0f2','#2c4468'),snow:at('#dfe9f5','#43587c'),peak:at('#5b6a80','#10192a')},
    vertexShader:'varying vec3 P;varying vec3 N;void main(){vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;N=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader:`uniform vec3 sky,low,snow,peak;varying vec3 P;varying vec3 N;
    void main(){
      vec3 V=normalize(cameraPosition-P),n=normalize(N),r=reflect(-V,n);
      float ridge=.10+.06*sin(atan(r.x,r.z)*9.)+.035*sin(atan(r.x,r.z)*23.+1.),f=.13+.87*pow(1.-max(0.,dot(V,n)),3.);
      vec3 c=r.y<ridge?mix(peak,snow,smoothstep(ridge-.02,ridge-.16,r.y)):mix(low,sky,smoothstep(ridge,.7,r.y));
      // A long soft streak, the way curved safety glass catches the light.
      f+=.16*smoothstep(.07,.0,abs(fract((P.x+P.z)*.33+P.y*.55)-.5)-.05);
      gl_FragColor=vec4(c,min(.85,f));
      #include <colorspace_fragment>
    }`})
}
// Light that shows in the frosty air: each beam is one strip that turns about its own axis to face the viewer, so it is soft
// from every side, and the lamp gets a round glare for somebody it shines at.
function shafts(beams,color,k){
  const at=[],axis=[],spot=[],col=[],c=new T.Color(color).convertLinearToSRGB(),index=[]
  for(const {at:from,dir,length,spread} of beams)for(const glare of [0,1]){
    const a=vec(...dir).normalize(),n=at.length/3
    for(const l of [0,1])for(const q of [-1,1]){
      const p=vec(...from).addScaledVector(a,glare?0:length*l)
      at.push(p.x,p.y,p.z);axis.push(a.x,a.y,a.z);spot.push(l,q,glare?0:.12+(spread-.12)*l,glare);col.push(c.r*k,c.g*k,c.b*k)
    }
    index.push(n,n+1,n+2,n+2,n+1,n+3)
  }
  return new T.BufferGeometry().setIndex(index).setAttribute('position',new T.Float32BufferAttribute(at,3))
    .setAttribute('normal',new T.Float32BufferAttribute(axis,3)).setAttribute('spot',new T.Float32BufferAttribute(spot,4))
    .setAttribute('color',new T.Float32BufferAttribute(col,3))
}
// Added to the finished picture as they are, without the colour conversion, or the faint edges would show as hard ones.
const shaftMaterial=()=>new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,vertexColors:true,
  vertexShader:`attribute vec4 spot;varying vec3 C;varying vec4 S;varying float A;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      vec3 a=normalize((modelViewMatrix*vec4(normal,0.)).xyz),v=normalize(-p.xyz),w=cross(a,v);
      C=color;S=spot;A=S.w>.5?pow(max(0.,dot(a,v)),6.):smoothstep(.25,.95,length(w));
      if(S.w>.5)p.xyz+=vec3((S.x*2.-1.)*1.7,S.y*1.7,0.)+v*.25;
      else p.xyz+=w/max(length(w),.001)*S.y*S.z;
      gl_Position=projectionMatrix*p;
    }`,
  fragmentShader:`varying vec3 C;varying vec4 S;varying float A;
    void main(){
      float r=length(vec2(S.x*2.-1.,S.y)),side=1.-S.y*S.y;
      float beam=2.2*side*side*(1.-S.x)*(1.-S.x),glare=9.*pow(max(0.,1.-r),3.);
      gl_FragColor=vec4(C*A*(S.w>.5?glare:beam),1.);
    }`})
// How dark it is, 0 at midday to 1 at night: sets how hard the lamps work.
export const darkness=c=>c.m.weather===5?1:c.day?clamp(1-c.day.sun):[.2,.2,.65,.6,.65][c.m.weather]??.3
const across=8
export class Snowcat{
  // `remote` is a crewmate's machine seen from another rider's seat: no
  // work lights of its own and no claim on the camera.
  constructor(scene,c,run,remote=false){
    this.c=c;this.run=run
    this.root=group(scene)
    const night=darkness(c),glow=glowMap()
    this.late=c.m.weather!==5&&c.day?.day.hour===4
    const [body,lit,blade,tiller,panes]=model(night),paint=new T.MeshLambertMaterial({vertexColors:true})
    this.cat=group(this.root)
    put(this.cat,body,paint)
    this.hung=[[put(this.cat,blade,paint),-3.5],[put(this.cat,tiller,paint),3.4]]
    put(this.cat,lit,new T.MeshBasicMaterial({vertexColors:true})).castShadow=false
    this.glass=put(this.cat,panes,glassMaterial(night))
    this.glass.castShadow=false
    // Steel grousers that stand up off the belt.
    const links=new Parts().add(new T.BoxGeometry(1.14,.05,.075),'#6d7b83',0,.012,0)
    this.treads=new T.InstancedMesh(links.geo(),paint,trackCount*2)
    this.treads.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.treads.frustumCulled=false
    this.treadMatrix=new T.Matrix4();this.treadPoint={}
    this.cat.add(this.treads)
    this.wheels=new T.InstancedMesh(wheel(),paint,wheelAt.length*2)
    this.wheels.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.wheels.frustumCulled=false
    this.cat.add(this.wheels)
    this.walkTracks(0)
    const one=new T.BufferGeometry()
    one.setAttribute('position',new T.BufferAttribute(new Float32Array([.75,3,-.5]),3))
    this.flash=new T.Points(one,new T.PointsMaterial({map:glow,color:amber,size:2,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
    this.flash.frustumCulled=false
    this.cat.add(this.flash)
    // The beacon's two lenses, back to back: a fan of amber each way that goes round with them.
    const lenses=[-1,1].map(s=>({at:[0,0,0],dir:[s,-.09,0],length:9,spread:1.5}))
    this.beacon=put(this.cat,shafts(lenses,amber,night>.9?.15:0),shaftMaterial(),.75,2.98,-.5)
    this.beacon.castShadow=false
    // Headlight beams in the air, after dark and only on Ultra: frame() shows them.
    if(night>.9&&!remote){
      const lamps=[-.91,-.40,.40,.91].map(x=>({at:[x,2.82,-2.02],dir:[x*.14,-.15,-1],length:13,spread:1.5}))
      this.beams=put(this.cat,shafts(lamps,'#ffeccb',.09),shaftMaterial())
      this.beams.castShadow=false
    }
    // Work lights: one pool ahead of the blade, one on the fresh corduroy.
    const spot=(z,to,angle,reach,power)=>{
      const s=new T.SpotLight('#ffe9c4',power*(.3+.7*night),reach,angle,1,1)
      s.position.set(0,2.95,z)
      s.target.position.set(0,-.6,to)
      this.cat.add(s,s.target)
      return s
    }
    this.lights=remote?[]:[spot(-1.9,-17,.62,60,46),spot(.1,9,.8,24,30)]
    // Corduroy: one row of vertices a metre, laid as the tiller moves on.
    const rows=this.rows=Math.ceil(c.length-run.lane.start)+40,n=across+1
    const g=new T.BufferGeometry(),index=new Uint16Array((rows-1)*across*6)
    for(let j=0,k=0;j<rows-1;j++)for(let i=0;i<across;i++){
      const a=j*n+i
      index.set([a,a+1,a+n,a+1,a+n+1,a+n],k);k+=6
    }
    g.setIndex(new T.BufferAttribute(index,1))
    for(const [name,size] of [['position',3],['normal',3],['uv',2],['color',3],['trail',2]]){
      const a=new T.BufferAttribute(new Float32Array(rows*n*size),size)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(name,a)
    }
    g.setDrawRange(0,0)
    const mat=new T.MeshLambertMaterial({map:cordMap(),color:'#f2f7ff',vertexColors:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
    if(c.m.weather===5){
      // The piste lamps of a night run are painted by the snow shader.
      // The strip has to take the same pools of light or it reads as a dark band.
      mat.onBeforeCompile=shader=>{
        shader.vertexShader='attribute vec2 trail; varying vec3 vLamp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vLamp=vec3(trail,-position.z);')
        shader.fragmentShader='varying vec3 vLamp;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float along=abs(fract((vLamp.z+16.)/45.+.5)-.5)*45.;
          float beside=abs(abs(vLamp.x)-vLamp.y*.41);
          outgoingLight+=vec3(.453,.534,.609)*exp(-.007*along*along-.008*beside*beside)*(1.-smoothstep(11.,27.,abs(vLamp.x)))*diffuseColor.rgb;
          #include <opaque_fragment>`)
      }
      mat.customProgramCacheKey=()=>'cord-night'
    }
    this.cord=put(this.root,g,mat)
    this.cord.castShadow=false
    this.cord.frustumCulled=false
    this.cord.renderOrder=2
    this.laid=0
    // Wands: a pole and a lamp head, drawn once and placed many times.
    const p=new Parts()
    p.block('#ffffff',0,.8,0,.05,1.6,.05).block('#ffffff',0,1.62,0,.11,.16,.11)
    const wands=run.lane.wands
    this.wands=new T.InstancedMesh(p.geo(),new T.MeshLambertMaterial({vertexColors:true}),wands.length)
    this.wands.castShadow=false
    this.wands.frustumCulled=false
    const at=new Float32Array(wands.length*3),tint=new Float32Array(wands.length*3),col=new T.Color()
    wands.forEach((m,i)=>{
      col.set(m.side<0?'#9fd0ff':amber)
      this.wands.setColorAt(i,col)
      col.toArray(tint,i*3)
    })
    this.root.add(this.wands)
    const lg=new T.BufferGeometry()
    lg.setAttribute('position',new T.BufferAttribute(at,3))
    lg.setAttribute('color',new T.BufferAttribute(tint,3))
    this.lamps=new T.Points(lg,new T.PointsMaterial({map:glow,size:1.2,vertexColors:true,transparent:true,opacity:.35+.6*night,blending:T.AdditiveBlending,depthWrite:false}))
    this.lamps.frustumCulled=false
    this.root.add(this.lamps)
    this.fallen=-1
    this.at=vec()
    this.stand()
  }
  // One instanced draw for all the moving steel links, in place of the
  // separate old beacon draw. No geometry allocation per frame, and a
  // parked machine doesn't upload a new set of link poses.
  // `left` and `right`: how far each belt has gone. In a turn the outer one goes further.
  walkTracks(left,right=left){
    if(this.travel&&abs(this.travel[0]-left)<.018&&abs(this.travel[1]-right)<.018)return
    this.travel=[left,right]
    const o=this.treadPoint,m=this.treadMatrix
    for(const [side,distance] of this.travel.entries()){
      const x=side?1.55:-1.55,s=side?1:-1
      for(let i=0;i<trackCount;i++){
        trackPose(i*trackPitch/trackCount+distance,o)
        const a=cos(o.angle),b=sin(o.angle)
        this.treads.setMatrixAt(i+side*trackCount,m.set(1,0,0,x,0,a,-b,o.y,0,b,a,o.z,0,0,0,1))
      }
      for(const [i,[z,r]] of wheelAt.entries()){
        // Rolling toward the blade (-z); the left wheels are the same casting turned round.
        const a=-distance/r,c=cos(a)*r,k=sin(a)*r
        this.wheels.setMatrixAt(i+side*wheelAt.length,m.set(s,0,0,x,0,c,-k*s,trackY,0,k,c*s,z,0,0,0,1))
      }
    }
    this.treads.instanceMatrix.needsUpdate=this.wheels.instanceMatrix.needsUpdate=true
  }
  // Stand every wand on the snow, or lay it where the machine left it.
  stand(){
    const c=this.c,wands=this.run.lane.wands,o=new T.Object3D(),at=this.lamps.geometry.attributes.position
    let fallen=0
    wands.forEach((m,i)=>{
      const y=c.heightAt(m.x,m.d)
      o.position.set(m.x,y-.06+(m.down?.07:0),-m.d)
      o.rotation.set(m.down?-1.5:.03*m.side,m.down?-m.lay:0,m.down?0:-.05*m.side,'YXZ')
      o.updateMatrix()
      this.wands.setMatrixAt(i,o.matrix)
      at.setXYZ(i,m.x+(m.down?sin(m.lay)*1.6:0),y+(m.down?.12:1.58),-m.d-(m.down?cos(m.lay)*1.6:0))
      fallen+=m.down
    })
    this.wands.instanceMatrix.needsUpdate=at.needsUpdate=true
    this.fallen=fallen
  }
  row(j,x,d,yaw){
    const c=this.c,g=this.cord.geometry.attributes,n=across+1,ca=cos(yaw),sa=sin(yaw),hw=cat.width/2
    const mid=c.center(d),half=c.half(d)
    let y0=0,y1=0
    for(let i=0;i<n;i++){
      const o=(i/across-.5)*2*hw,px=x+o*ca,pd=d-o*sa,y=c.heightAt(px,pd)+.035,k=j*n+i
      if(i===0)y0=y
      y1=y
      g.position.setXYZ(k,px,y,-pd)
      g.uv.setXY(k,o/.36,d*.5)
      // The edge of a pass is a low seam, a touch darker than the comb.
      const tone=i===0||i===across?.9:1
      g.color.setXYZ(k,tone,tone,tone)
      g.trail.setXY(k,px-mid,half)
    }
    const side=(y1-y0)/cat.width,fall=(c.heightAt(x-sa,d-ca)-c.heightAt(x+sa,d+ca))/2
    const nx=-side*ca+fall*sa,nz=-side*sa-fall*ca,len=hypot(nx,1,nz)
    for(let i=0;i<n;i++)g.normal.setXYZ(j*n+i,nx/len,1/len,nz/len)
  }
  // The lifts have closed and the sun is off the piste, though the peaks
  // still catch it. The sky's own lights are turned down for the shift
  // and put back when the machine is parked.
  dusk(sky){
    if(this.dimmed||!this.late)return
    this.dimmed=sky.root.children.filter(o=>o.isLight).map(o=>[o,o.intensity])
    for(const [o] of this.dimmed)o.intensity*=o===sky.sun?.2:o.isHemisphereLight?.74:.5
  }
  // Called at the end of the ordinary ride frame: the machine stands in
  // for the rider, takes the camera and draws the frame itself.
  frame(w,dt,r,freeze,remote=false){
    const c=this.c,run=this.run,cam=w.camera,time=w.time,motion=freeze?0:dt
    if(!remote){w.rider.root.visible=false;this.dusk(w.sky)}
    this.cat.position.set(r.x,r.y,-r.d)
    this.cat.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
    this.cat.updateMatrixWorld()
    for(const [part,z] of this.hung){
      const p=this.cat.localToWorld(this.at.set(0,0,z))
      part.position.y=clamp((c.heightAt(p.x,-p.z)-p.y)/cos(r.pitch),-.6,.6)
    }
    // A slow sweep of the beacon, not a strobe: it is brightest when a lens looks this way.
    const p=this.cat.worldToLocal(this.at.copy(cam.position)),turn=w.calm?0:time*2.6
    this.beacon.rotation.y=turn
    this.beacon.visible=!w.calm
    const beat=w.calm?.6:.15+.85*abs(cos(Math.atan2(-(p.z+.5),p.x-.75)-turn))**6
    if(this.beams)this.beams.visible=w.rung===0
    this.flash.material.opacity=.45+.55*beat
    this.flash.material.size=.6+2.6*beat
    // A crewmate's machine reports its speed but not its distance (work.js Mate).
    this.gone=remote?(this.gone||0)+r.speed*motion:r.length||0
    this.walkTracks(this.gone+r.yaw*1.55,this.gone-r.yaw*1.55)
    // Rows the tiller has finished, then one that follows the flap itself.
    const path=run.path,g=this.cord.geometry,last=min(path.length,this.rows-1)
    const from=this.laid
    while(this.laid<last){const [x,d,yaw]=path[this.laid];this.row(this.laid++,x,d,yaw)}
    this.row(this.laid,r.x-sin(r.yaw)*cat.comb,r.d-cos(r.yaw)*cat.comb,r.yaw)
    // Only the new rows go to the graphics card.
    for(const k in g.attributes){
      const a=g.attributes[k],n=(across+1)*a.itemSize
      a.addUpdateRange(from*n,(this.laid-from+1)*n)
      a.needsUpdate=true
    }
    g.setDrawRange(0,this.laid*across*6)
    if(run.lane.wands.reduce((n,m)=>n+m.down,0)!==this.fallen)this.stand()
    // Snow dust lifts off the comb.
    this.dust=(this.dust||0)+motion*r.speed
    if(this.dust>2.4&&w.snowFX!==false){
      this.dust=0
      w.fx.puff(r.x-sin(r.yaw)*4.3,r.y+.25,-r.d+cos(r.yaw)*4.3,1)
    }
    if(remote)return false
    const fp=w.cameraMode==='eyes',far=w.cameraMode==='wide'
    this.angle=damp(this.angle??r.yaw,mix(c.direction(r.d+8),r.yaw,fp?1:.72),fp?9:2.6,motion)
    this.tilt=damp(this.tilt??0,atan((c.middle(r.d+3)-c.middle(r.d+23))/20),3,motion)
    const a=this.angle,ratio=clamp(cam.aspect/.91,.5,1)
    if(fp){
      // In the seat, looking over the blade.
      cam.position.copy(this.cat.localToWorld(this.at.set(0,2.45,-1.3)))
      cam.rotation.set(r.pitch-.17,-r.yaw,w.calm?0:r.bank*.7,'YXZ')
      cam.fov=74
    }else{
      const back=(far?20:13.5)/(ratio*.25+.75),x=r.x-sin(a)*back,z=-r.d+cos(a)*back
      const y=max(r.y+(far?10.5:7)+back*Math.tan(this.tilt),c.heightAt(x,-z)+2.2)
      this.camY=damp(this.camY??y,y,8,motion)
      cam.position.set(x,this.camY,z)
      cam.up.set(0,1,0)
      cam.lookAt(r.x+sin(a)*3,r.y+1.2-3*Math.tan(this.tilt),-r.d-cos(a)*3)
      cam.fov=(far?58:54)+(1-ratio)*15
    }
    w.present(dt,freeze,r,false)
    return true
  }
  dispose(){
    for(const [o,k] of this.dimmed||[])o.intensity=k
    disposeTree(this.root)
  }
}
