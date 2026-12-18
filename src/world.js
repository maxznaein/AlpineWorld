import {samplePose} from './race-protocol.js'
import * as T from 'three'
import {vec,group,put,disposeTree,Parts} from './mesh.js'
import {makeCourse,clamp,damp,mix,smooth} from './trails.js'
import {Atmosphere,loadSceneAssets,clearOldRanges,SnowField} from './alpine.js'
import {Scenery,Lift} from './scenery.js'
import {SnowFX} from './powder.js'
import {Rider} from './rider.js'
import {towBar} from './stance.js'
import {spawn} from './physics.js'
import {ghostState} from './goals.js'
import {rungs,rungOf} from './governor.js'
import {workView,Mate} from './work.js'
import {chase} from './camera.js'
import {gondolaRide} from './gondola-view.js'
import {ParkView} from './park-view.js'
const {cos,sin,max,min,atan,abs}=Math
export class World {
  constructor(canvas,options={}){
    this.canvas=canvas
    this.renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance', preserveDrawingBuffer:!!options.capture})
    // Reading back each shader's compile log stalls Safari once per shader: the test build keeps it to catch errors.
    if(typeof __TEST__!=='undefined'&&!__TEST__)this.renderer.debug.checkShaderErrors=false
    // A rung is how much picture this device is given (governor.js).
    this.rung=options.rung??rungOf[options.quality]??1
    this.renderer.shadowMap.enabled=rungs[this.rung].shadow>0
    this.renderer.shadowMap.type=rungs[this.rung].soft?T.PCFSoftShadowMap:T.PCFShadowMap
    this.camera=new T.PerspectiveCamera(50,1,.072,420)
    this.scene=new T.Scene()
    this.quality=rungs[this.rung].quality
    this.cameraMode=options.camera||'follow'
    this.mode='menu'
    this.anim=0
    this.time=0
    this.yaw=0
    this.lastId=0
    this.angle=0
    this.autoAngle=true
    this.fov=50
    this.ratioLimit=2
    this.resize()
  }
  resize(){
    const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight
    const pixels=rungs[this.rung].pixels
    const ratio=Math.min(this.ratioLimit,window.devicePixelRatio||1,Math.sqrt(pixels/(w*h)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w,h,false)
    this.camera.aspect=w/h
    this.width=w;this.height=h
    this.camera.updateProjectionMatrix()
  }
  async load(course,board,look){
    const id=++this.lastId
    const assets=await loadSceneAssets(course.m)
    if(id!==this.lastId)return false
    for(const k of ['sky','field','scenery','lift','rider','fx','shade','work'])this[k]?.dispose()
    this.shade=this.work=null
    this.c=course
    this.assets=assets
    this.sky=new Atmosphere(this.scene,course,assets,this.quality)
    this.field=new SnowField(this.scene,course,assets)
    this.scenery=new Scenery(this.scene,course,assets)
    this.parkView?.dispose();this.parkView=course.layout?new ParkView(this.scene,course):null
    this.lift=new Lift(this.scene,course)
    this.fx=new SnowFX(this.scene,course,assets,this.field,{light:this.sky.delta,hero:()=>this.rider})
    this.setRider(board,look)
    this.detail()
    this.idle=spawn(course,board)
    clearOldRanges(course.m)
    return true
  }
  clearGuests(){
    for(const model of this.others?.values()||[]){model.mate?.dispose();model.dispose()}
    this.others=new Map()
  }
  partner(seat,local){
    const r=seat.r,p=seat.player
    const model=this.partnerModel??=new Rider(this.scene,p.board,p.looks[+p.board],this.assets.range)
    const gap=Math.hypot(local.x-r.x,local.d-r.d)
    model.root.visible=gap>.72&&gap<145
    if(!model.root.visible)return
    model.root.position.set(r.x,r.y+.012,-r.d)
    model.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
    model.pose(this.time,r,'ride')
  }
  guests(session,local){
    if(!this.others)this.clearGuests()
    const active=new Set()
    for(const p of session.room.players){
      if(p.slot===session.room.self||!p.active)continue
      const samples=session.samples.get(p.slot)
      if(!samples?.length)continue
      const state=samplePose(samples,samples.at(-1).time-.27+Math.min(.6,(Date.now()-samples.received)/1000),this.c)
      active.add(p.slot)
      let model=this.others.get(p.slot)
      if(!model){
        model=new Rider(this.scene,p.gear.board,p.gear.look,this.assets.range)
        this.others.set(p.slot,model)
      }
      const gap=Math.hypot(local.x-state.x,local.d-state.d)
      // In a co-op resort a crewmate brings their job with them, and the piste crew sits in the cab.
      const seed=session.room.resort?.seed
      if(seed!==undefined&&p.role&&!model.mate&&p.playing)model.mate=new Mate(this.scene,this.c,p.role,seed)
      model.mate?.update(this,0,state,p.work,false)
      model.root.visible=gap>.75&&gap<165&&!model.mate?.cat
      if(!model.root.visible)continue
      model.root.position.set(state.x,state.y+.012,-state.d)
      model.root.rotation.set(state.pitch,-state.yaw,state.bank,'YXZ')
      model.pose(this.time,state,'ride')
    }
    for(const [slot,model] of this.others)if(!active.has(slot)){model.mate?.dispose();model.dispose();this.others.delete(slot)}
  }
  // The rider's own best run, drawn translucent so it never hides the line.
  setGhost(trace,board,look){
    this.shade?.dispose()
    this.shade=null
    this.pace=trace||null
    if(!trace)return
    const model=this.shade=new Rider(this.scene,board,look,this.assets.range)
    model.root.traverse(o=>{
      if(!o.material)return
      const from=o.material
      o.material=from.clone()
      // A clone copies uniform textures and drops the weave shader. Share
      // the hero's panorama and shader so nothing extra reaches the GPU.
      for(const k in o.material.uniforms||{})if(from.uniforms[k].value?.isTexture)o.material.uniforms[k].value=from.uniforms[k].value
      o.material.onBeforeCompile=from.onBeforeCompile
      o.material.customProgramCacheKey=from.customProgramCacheKey
      o.material.transparent=true
      o.material.opacity=.34
      o.material.depthWrite=false
      o.castShadow=false
      o.renderOrder=6
    })
    model.root.visible=false
  }
  // The snowcat or the rescue sled of a work run, until the ride view is left.
  setWork(run){
    this.work?.dispose()
    this.work=run?workView(this.scene,this.c,run):null
  }
  setRider(board,look){
    this.rider?.dispose()
    this.rider=new Rider(this.scene,board,look,this.assets.range)
    this.board=board
  }
  setQuality(quality){this.setRung(rungOf[quality]??1)}
  setRung(n){
    if(!rungs[n]||n===this.rung)return
    this.rung=n
    this.quality=rungs[n].quality
    this.resize()
    this.detail()
  }
  // Shadows and snow detail for this rung, on whatever is loaded.
  detail(){
    const g=rungs[this.rung],map=this.renderer.shadowMap,type=g.soft?T.PCFSoftShadowMap:T.PCFShadowMap
    // A change of filter, or shadows on or off, is compiled into every lit material:
    // without it, materials keep sampling a shadow map that is no longer drawn.
    if(map.type!==type||map.enabled!==g.shadow>0){map.type=type;map.enabled=g.shadow>0;this.scene.traverse(o=>{for(const m of [].concat(o.material||[]))m.needsUpdate=true})}
    const shadow=this.sky?.sun.shadow
    // Off: the shadow map's memory is given back; on again, three.js makes a new one.
    if(shadow&&!g.shadow&&shadow.map){shadow.map.dispose();shadow.map=null}
    if(shadow&&g.shadow&&shadow.mapSize.x!==g.shadow){
      shadow.map?.dispose()
      shadow.map=null
      shadow.mapSize.setScalar(g.shadow)
    }
    this.field?.setDetail?.(g.detail)
    this.fx?.setDetail?.(g.detail)
    this.rider?.setDetail?.(this.mode==='edit'?2:g.detail)
    this.lift?.chairs?.setDetail?.(g.detail)
  }
  view(mode){
    if(mode!=='ride')this.setWork(null)
    this.fx?.reset()
    this.mode=mode
    this.rider?.setDetail(mode==='edit'?2:rungs[this.rung].detail)
    this.anim=0
    this.followAngle=0
    this.followPitch=0
    this.extraY=0
    this.angle=mode==='edit'?Math.PI-.36:0
    this.yaw=this.angle
    this.autoAngle=true
    this.liftDone=false
    this.liftSeat=null
    this.boarding=this.boarding?.stop()
  }
  frame(dt,state,freeze=false){
    if(!this.rider)return
    // A story scene films the loaded mountain its own way (cutscene.js).
    if(this.cut)return this.cut.frame(this,dt)
    this.time+=dt
    this.anim+=dt
    const time=this.time,c=this.c,cam=this.camera,hero=this.rider,ar=cam.aspect,portrait=ar<.89
    const ride=this.mode==='ride',edit=this.mode==='edit'
    if(this.liftLegs)this.liftLegs.visible=this.mode==='lift'&&this.liftRide==='chair'
    if(this.cabin)this.cabin.visible=this.mode==='lift'&&this.liftRide==='gondola'
    if(this.mode==='lift'){
      // Getting on comes first: a timed moment at the bottom station (boardview.js).
      if(this.boarding?.frame(this,dt))return
      // The kind of lift is set by the game before the ride. A run with
      // no drag line falls back to the chair.
      const kind=this.liftKind==='gondola'?'gondola':(this.liftKind==='button'||this.liftKind==='tbar')&&this.lift.chairs.drag?'drag':'chair'
      this.liftRide=kind
      return kind==='gondola'?this.gondolaFrame(dt):kind==='drag'?this.dragFrame(dt):this.liftFrame(dt)
    }
    const r=ride?state:this.idle
    // The run clock drives the wind once the rider is moving, so the gust
    // that bends the trees is the gust the rider feels. It counts down to
    // zero through the start so nothing jumps when the gate opens.
    this.wind=ride?(r.time>0?r.time:Math.min(0,(this.wind>0?-2.52:this.wind||0)+dt)):(this.wind||0)+dt
    const air=this.wind
    this.field.update(r.d)
    this.scenery.update(r.d,this.showFlags!==false,air,this.quality)
    if(this.snowFX!==false&&this.quality!=='eco')this.scenery.forest.shed(air,r.d,c.wind,this.puff??=(x,y,z,h)=>this.fx.puff(x,y,z,h))
    this.sky.update(time,r,ride)
    this.lift.update(time,r.d,air)
    hero.root.visible=true
    hero.root.scale.setScalar(ride&&this.riderScale||1)
    if(this.fx?.tracks)this.fx.tracks.scale=ride&&this.riderScale||1
    hero.firstPerson(ride&&this.cameraMode==='eyes')
    if(this.shade){
      const past=ride&&r.time>0?ghostState(this.pace,r.time,c,this.pacer??={}):null
      const gapTo=past?Math.hypot(past.x-r.x,past.d-r.d):0
      this.shade.root.visible=!!past&&gapTo>1.6&&gapTo<150
      if(this.shade.root.visible){
        this.shade.root.position.set(past.x,past.y+.012,-past.d)
        this.shade.root.rotation.set(past.pitch,-past.yaw,0,'YXZ')
        this.shade.pose(time,past,'ride')
      }
    }
    if(!ride){
      const gearW=ar<1.22, small=this.height<540
      const fov=edit?43:50
      cam.fov=fov
      const half=Math.tan(fov*Math.PI/360)
      const dist=edit?(portrait?6.77:gearW?4.6:3.97):portrait?4.15:small?3.49:3.23
      const targetX=edit?(portrait?.50:ar<1.17?.73:.695):portrait?.627:ar<1.22?.703:.684
      const targetY=edit?(portrait?.202:.489):portrait?.409:.515
      const pitch=edit?.136:portrait?.117:.058
      const y=.93+Math.tan(pitch+Math.atan((.5-targetY)*2*half))*dist
      const x=-(targetX-.5)*2*dist*ar*half
      cam.position.set(x,y,dist)
      cam.rotation.set(-pitch,0,0,'YXZ')
      // A portrait viewport has more usable space above the equipment deck.
      if(portrait){
        cam.position.y=1.19
        cam.rotation.x=-Math.atan((1.19-.93)/dist)-Math.atan((.5-targetY)*2*half)
      }
      const look=edit?this.angle:(hero.board?.11:.61)+.013*sin(time*.45)
      this.yaw=damp(this.yaw,look,15,dt||1)
      if(!edit)this.yaw=look
      hero.root.position.set(0,.002,0)
      hero.root.rotation.set(-.043,this.yaw,0,'XYZ')
      hero.pose(time,null,this.mode)
      if(edit&&this.faceView){
        // Anchor rotation to the actual helmet bone, including the board stance.
        const point=hero.head.getWorldPosition(this.faceTarget??=vec())
        const range=portrait?1.43:Math.max(.76,1.02/ar)
        cam.position.set(point.x-(targetX-.5)*2*range*ar*half,
          point.y+(targetY-.5)*2*range*half-.041,point.z+range)
        cam.rotation.set(0,0,0)
      }
    }else{
      hero.root.position.set(r.x,r.y+.012-.8*(r.sink||0),-r.d)
      hero.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
      hero.pose(time,r,'ride')
      const motion=freeze?0:dt
      const v=chase(this,r,c,ar,motion)
      cam.position.set(v.x,v.y,v.z)
      cam.rotation.set(v.pitch,v.yaw,v.roll,'YXZ')
      cam.fov=v.fov
    }
    if(ride&&this.work?.frame(this,dt,r,freeze))return
    this.present(dt,freeze,r,ride)
  }
  // Ride one real chair up the return side of the loop; the lift runs fast-forward so the climb stays short.
  liftFrame(dt){
    const chairs=this.lift.chairs,{sample,total}=chairs.track,cam=this.camera,time=this.time,n=chairs.seats.length
    if(this.liftSeat==null){
      this.liftClock=this.time
      const phase=i=>(this.liftClock*4.1+i*total/n)%total
      this.liftSeat=[...Array(n).keys()].reduce((a,i)=>{const g=(phase(i)-total/2+total)%total,ga=(phase(a)-total/2+total)%total;return g<ga?i:a},0)
      this.liftStart=total/2+((phase(this.liftSeat)-total/2+total)%total)
      this.liftClock0=this.liftClock
    }
    this.liftClock+=dt*2.7
    this.wind=(this.wind||0)+dt
    const s=Math.min(this.liftStart+(this.liftClock-this.liftClock0)*4.1,total-.3)
    this.liftDone=s>=total-.3
    const {point,yaw}=sample(s%total)
    const d=-point.z,r={...this.idle,d,x:point.x,y:point.y-1.4,speed:0}
    this.field.update(d-150)
    this.scenery.update(d-150,false,this.wind,this.quality)
    this.sky.update(time,r,false)
    this.lift.update(this.liftClock,d,this.wind)
    chairs.seats[this.liftSeat].visible=false
    this.rider.root.visible=false
    cam.position.set(point.x+.06*sin(yaw),point.y-1.28,point.z+.06*cos(yaw))
    cam.rotation.set(-.16+.012*sin(time*1.3),yaw+Math.PI,.018*sin(time*.9),'YXZ')
    cam.fov=68
    // Your own legs and skis (or board) hang off the seat; rebuilt when the rider's gear changes.
    if(this.liftLegsFor!==this.rider){
      if(this.liftLegs)disposeTree(this.liftLegs)
      const b=new Parts(),{deck,pants}=this.rider.colors
      for(const s of [-1,1]){
        // Seated: thighs forward from the hips, shins hanging down.
        b.bar(pants,.075,[s*.13,-.62,-.05],[s*.13,-.64,-.48]).bar(pants,.06,[s*.13,-.64,-.48],[s*.13,-1.05,-.55])
         .block('#1c1f24',s*.13,-1.1,-.6,.13,.16,.3)
        if(!this.rider.board)b.block(deck,s*.13,-1.19,-.85,.09,.03,1.7,0,.3)
      }
      if(this.rider.board)b.block(deck,0,-1.19,-.62,1.5,.035,.3,0,.25)
      this.liftLegs=b.mesh(this.scene,new T.MeshLambertMaterial({vertexColors:true}))
      this.liftLegs.castShadow=false
      this.liftLegsFor=this.rider
    }
    this.liftLegs.visible=true
    this.liftLegs.position.copy(cam.position)
    this.liftLegs.rotation.set(0,cam.rotation.y,0)
    this.present(dt,false,r,false)
  }
  // Towed up the nursery slope on a button or a T-bar, skis in the ruts of
  // the groomed track. The spring box between grip and rider gives a little:
  // it stretches more on the steeper pitches and bobs as the track changes.
  dragFrame(dt){
    const drag=this.lift.chairs.drag,{d1,at}=drag.line,L=drag.length,c=this.c,cam=this.camera,time=this.time,hero=this.rider
    if(this.liftSeat==null){
      this.liftClock=this.time
      let best=0
      for(let i=1;i<drag.count;i++)if(drag.along(this.liftClock,i)<drag.along(this.liftClock,best))best=i
      this.liftSeat=best
      this.liftLast=0
      this.tow=null
    }
    this.liftClock+=dt*2.3
    this.wind=(this.wind||0)+dt
    let s=drag.along(this.liftClock,this.liftSeat)
    if(s<this.liftLast||s>L-3){s=L-3;this.liftDone=true}
    this.liftLast=s
    const tow=this.tow??={lag:.3,v:0,cam:null}
    const track=u=>c.heightAt(at(u)+drag.sheave,u),pitch=u=>Math.atan((track(u-3)-track(u+3))/6)
    const slope=pitch(d1-s)
    for(let left=dt;left>1e-6;left-=1/120){
      const h=Math.min(left,1/120),rest=.22+.8*Math.tan(slope)
      tow.v+=(-11.6*(tow.lag-rest)-1.7*tow.v+.6*Math.sin((d1-s)*2.1)*Math.sin(time*3.1))*h
      tow.lag+=tow.v*h
    }
    // As the spring takes up, the rider settles back behind the grip with the
    // bar's pole leaning forward into one hand (chairlift.js DragLift); on a
    // T-bar, to one side of its shank.
    tow.t=(tow.t||0)+dt
    const hold=smooth(0,.7,tow.t),beside=drag.kind==='tbar'?(this.liftSeat%2?-.36:.36)*hold:0
    const d=d1-s+tow.lag+towBar.back*smooth(3,9,s),x=at(d)+drag.sheave+beside,y=track(d),lean=pitch(d)
    drag.pull=this.liftDone?null:{i:this.liftSeat,lag:tow.lag,hold,figure:hero.root,x:beside}
    const r={...this.idle,d,x,y,ground:y,speed:2.4}
    this.field.update(d-150)
    this.scenery.update(d-150,false,this.wind,this.quality)
    this.sky.update(time,r,false)
    hero.root.visible=true
    const eyes=this.cameraMode==='eyes'
    hero.firstPerson(eyes)
    // Leaning back a touch against the pull, swaying with the rope.
    hero.root.position.set(x,y+.012+.025*Math.max(0,-tow.v),-d)
    hero.root.rotation.set(lean-.04-.05*tow.v,Math.PI+.05*sin(time*.7),.015*sin(time*1.3),'YXZ')
    hero.pose(time,{x:beside},'tow')
    this.lift.update(this.liftClock,d,this.wind)
    cam.up.set(0,1,0)
    if(eyes){
      // Helmet view: up the track past the hanger, the ruts at your feet.
      cam.position.set(x-.2,y+1.62,-d+.06)
      cam.rotation.set(lean-.16+.012*sin(time*1.7),Math.PI+.1+.04*sin(time*.5),.01*sin(time*1.3),'YXZ')
      cam.fov=70
    }else{
      // Look up the line from behind and a little to one side, eased so the camera never jolts.
      const side=this.liftSeat%2?-1:1,cx=x+side*2.3,cd=d+6.2
      const want=vec(cx,Math.max(y+2.3+6.2*Math.tan(lean)*.55,c.heightAt(cx,cd)+1.3),-cd)
      tow.cam=tow.cam&&this.anim>.1?tow.cam.lerp(want,1-Math.exp(-dt*5)):want
      cam.position.copy(tow.cam)
      cam.lookAt(x-side*.4,y+1.25,-(d-5))
      cam.fov=58
    }
    this.present(dt,false,r,false)
  }
  // Up the top section of the gondola in a cabin (gondola-view.js).
  gondolaFrame(dt){gondolaRide(this,dt)}
  present(dt,freeze,r,ride){
    const cam=this.camera,time=this.time
    cam.updateProjectionMatrix()
    this.fx.windTime=this.wind
    this.parkView?.update(ride?r:null,freeze?0:dt,this.c)
    this.fx.tick(freeze?0:dt,time,cam,r,ride,this.yaw,this.renderer.domElement.height,this.quality!=='eco',this.snowFX!==false)
    this.renderer.render(this.scene,cam)
  }
}
