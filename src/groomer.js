// Night grooming. After the lifts close a snowcat takes one strip of the
// piste: a blade at the front levels what the day left, a tiller at the
// back lays corduroy. The driver follows marker wands in the dark and the
// job is judged on how much of the marked lane the tiller passed over.
// The simulation (lane, GroomRun, driver) is pure and runs in node. The
// Snowcat class below it is the Three.js side.
import * as T from 'three'
import {Parts,group,put,disposeTree,vec} from './mesh.js'
import {clamp,damp,mix,smooth,random} from './trails.js'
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

const red='#c4202b',dark='#2b2d30',steel='#8f99a3',navy='#1f2c38',yellow='#f2c21b',lamp='#fff3c4',warm='#eebc6c',amber='#ffa51f'
function model(night){
  // b is the painted machine, g everything that glows: cab glass and lamps.
  // The blade (f) and the tiller (t) hang on arms and follow the snow.
  const b=new Parts(),g=new Parts(),f=new Parts(),t=new Parts()
  for(const s of [-1,1]){
    const x=s*1.55
    b.block(dark,x,.4,0,1.06,.8,4.3)
    for(const z of [-2.15,2.15])b.bar(dark,.4,[x-.53,.4,z],[x+.53,.4,z],.4,10)
    for(let i=0;i<13;i++)b.block(steel,x,.81,-2.1+i*.35,1.12,.05,.07).block(steel,x,.02,-2.1+i*.35,1.12,.06,.07)
    for(let i=0;i<5;i++)b.bar(navy,.27,[x+s*.5,.4,-1.7+i*.85],[x+s*.56,.4,-1.7+i*.85],.27,10)
    b.block(red,x,.95,.1,1.14,.06,4.1)
    // Cab posts, mirrors, the arms of the blade and of the tiller.
    for(const z of [-1.93,-1.02,-.07])b.block(red,s*1.19,2.22,z,.1,1.04,.1)
    b.block(dark,s*1.52,2.1,-1.9,.07,.32,.2).bar(dark,.025,[s*1.2,2.1,-1.9],[s*1.5,2.1,-1.9])
    f.bar(dark,.09,[s*.8,.75,-2.1],[s*.8,.5,-3.42]).block(red,s*2.32,.6,-3.66,.8,1,.12,0,-.2,s*.4)
    t.bar(dark,.08,[s*.7,.8,2.1],[s*.7,.5,3.05]).block(red,s*2.83,.3,3.42,.05,.5,1.1)
    g.block(lamp,s*.95,1.3,-2.07,.3,.16,.04).block(lamp,s*.4,2.92,-2.04,.22,.14,.04).block(lamp,s*.95,2.92,-2.04,.22,.14,.04)
     .block(lamp,s*.9,2.9,.1,.24,.14,.04).block('#ff3b2a',s*1.2,1.5,2.22,.18,.1,.04)
  }
  b.block(navy,0,.75,0,2,.5,4.2)
   .block(red,0,1.45,1.05,2.7,.9,2.3,.1,0,0,0,1)
   .block(red,0,1.35,-1.05,2.5,.7,2,.08,0,0,0,1)
   .block(red,0,1.15,-2.2,2.3,.4,.5)
   .block(red,0,2.8,-1,2.56,.12,2.1)
   .block(dark,0,2.92,-1.95,2.2,.12,.14).block(dark,0,2.9,.02,2,.12,.12)
   .block(navy,0,1.86,-1.86,2.2,.1,.22)
   .bar(dark,.07,[1.1,1.9,1.75],[1.1,2.75,1.75])
  // Blade with its cutting edge, then the tiller, its drum and the flap that combs the snow.
  f.block(red,0,.6,-3.5,3.9,1,.12,0,-.2).block(steel,0,.13,-3.58,3.9,.1,.05)
  t.block(red,0,.44,3.3,5.6,.4,.7,.1,0,0,0,1)
   .bar(dark,.2,[-2.78,.22,3.3],[2.78,.22,3.3],.2,8)
   .block(yellow,0,.11,3.95,5.6,.04,.7,0,.12)
  // Tinted glass by day, a lit cab once it is dark.
  g.block(new T.Color('#33414f').lerp(new T.Color(warm),.2+.8*night),0,2.22,-1,2.3,1,1.84)
  // The driver and the seat, dark against the lit rear window.
  b.block(red,0,1.86,-.055,2.3,.3,.04).block(dark,0,2.14,-.07,.5,.4,.02).oval(dark,0,2.47,-.07,.12,.14,.012,0,0,0,8)
  return [b.geo(),g.geo(),f.geo(),t.geo()]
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
    const [body,lit,blade,tiller]=model(night),paint=new T.MeshLambertMaterial({vertexColors:true})
    this.cat=group(this.root)
    put(this.cat,body,paint)
    this.hung=[[put(this.cat,blade,paint),-3.5],[put(this.cat,tiller,paint),3.4]]
    put(this.cat,lit,new T.MeshBasicMaterial({vertexColors:true})).castShadow=false
    this.beacon=put(this.cat,new T.CylinderGeometry(.1,.12,.2,8),new T.MeshBasicMaterial({color:amber}),.75,2.96,-.5)
    this.beacon.castShadow=false
    const one=new T.BufferGeometry()
    one.setAttribute('position',new T.BufferAttribute(new Float32Array([.75,3,-.5]),3))
    this.flash=new T.Points(one,new T.PointsMaterial({map:glow,color:amber,size:2,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
    this.flash.frustumCulled=false
    this.cat.add(this.flash)
    // Work lights: one pool ahead of the blade, one on the fresh corduroy.
    const spot=(z,to,angle,reach,power)=>{
      const s=new T.SpotLight('#fff0d2',power*(.3+.7*night),reach,angle,1,1)
      s.position.set(0,2.95,z)
      s.target.position.set(0,-.6,to)
      this.cat.add(s,s.target)
      return s
    }
    this.lights=remote?[]:[spot(-1.9,-24,.56,60,38),spot(.1,9,.8,24,30)]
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
    // A slow sweep of the beacon, not a strobe.
    const beat=w.calm?.6:.25+.75*max(0,sin(time*4.4))**2
    this.beacon.material.color.set(amber).multiplyScalar(.35+.65*beat)
    this.flash.material.size=.6+2.6*beat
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
