import {berthGround,skiLift} from './parking-berth.js'
import {stormFrame} from './storm-front.js'
import {airSnowFrame} from './snow-air-detail.js'
import {clearLiving,updateLiving} from './living-mountain.js'
import {updateSnowCannons} from './snow-cannon.js'
import {peerPose} from './network.js'
import * as T from 'three'
import {vec} from './mesh.js'
import {makeCourse,clamp,damp,mix,smooth} from './trails.js'
import {Atmosphere,loadSceneAssets,clearOldRanges,SnowField} from './alpine.js'
import {Scenery,Lift} from './scenery.js'
import {SnowFX} from './powder.js'
import {Rider} from './rider.js'
import {outfitKind,loadOutfit,outfitReady} from './outfit.js'
import {towBar} from './stance.js'
import {spawn} from './physics.js'
import {ghostState} from './goals.js'
import {rungs,rungOf,settlePrograms} from './governor.js'
import {Film} from './film.js'
import {workView,Mate} from './work.js'
import {chase} from './camera.js'
import {gondolaRide} from './gondola-view.js'
import {chairRide} from './chair-ride.js'
import {ParkView} from './park-view.js'
import {OpenGround,OpenScenery} from './open-view.js'
import {OpenLifts} from './open-lifts.js'
import {loadHeads} from './real-head.js'
const {cos,sin,max,min,atan,abs}=Math
export class World {
  constructor(canvas,options={}){
    this.canvas=canvas
    this.renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,stencil:true,powerPreference:'high-performance', preserveDrawingBuffer:!!options.capture})
    // Reading back each shader's compile log stalls Safari once per shader: the test build keeps it to catch errors.
    if(typeof __TEST__!=='undefined'&&!__TEST__)this.renderer.debug.checkShaderErrors=false
    // A rung is how much picture this device is given (governor.js).
    this.rung=options.rung??rungOf[options.quality]??1
    this.renderer.shadowMap.enabled=rungs[this.rung].shadow>0
    this.renderer.shadowMap.type=rungs[this.rung].soft?T.PCFSoftShadowMap:T.PCFShadowMap
    this.camera=new T.PerspectiveCamera(50,1,.072,560)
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
    if(this.renderer.xr.isPresenting)return
    const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight
    const pixels=rungs[this.rung].pixels
    // Without the film pass (draw) the browser gives a phone some of its colours; the two smallest pictures go without.
    if(this.canvas.style)this.canvas.style.filter=!rungs[this.rung].soft&&rungs[this.rung].shadow?'contrast(1.05) saturate(1.08)':''
    const ratio=Math.min(this.ratioLimit,window.devicePixelRatio||1,Math.sqrt(pixels/(w*h)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w,h,false)
    this.camera.aspect=w/h
    this.width=w;this.height=h
    this.camera.updateProjectionMatrix()
  }
  async load(course,board,look,paint=null){
    const id=++this.lastId
    const [assets]=await Promise.all([loadSceneAssets(course.m),rungs[this.rung].soft&&loadHeads(),rungs[this.rung].soft&&loadOutfit()])
    if(id!==this.lastId)return false
    if(rungs[this.rung].soft)for(let k=0;k<4&&!outfitReady(this.renderer);k++); // so nobody changes clothes on the piste
    clearLiving(this)
    // setRider releases the old rig itself; disposing it twice wastes the entire traversal.
    for(const k of ['sky','field','scenery','lift','fx','shade','work','snowCannons'])this[k]?.dispose()
    this.snowCannons=null
    this.shade=this.work=null
    this.c=course
    this.assets=assets
    if(paint){await paint('Lighting the sky…');if(id!==this.lastId)return false}
    this.sky=new Atmosphere(this.scene,course,assets,this.quality)
    if(paint){await paint('Laying the piste…');if(id!==this.lastId)return false}
    this.field=new (course.open?OpenGround:SnowField)(this.scene,course,assets,!!paint)
    if(paint){
      if(course.open)this.field.setDetail(rungs[this.rung].detail)
      else this.field.setRidges(this.rung===2)
      // Give slow devices paint opportunities within 90 m sections. Yield only
      // after the frame budget is spent; a superseded load stops here.
      const rows=course.open?this.field.prepareStart():this.field.buildSections(true)
      for(const row of rows){
        await paint('Laying the piste…')
        if(id!==this.lastId)return false
      }
    }
    if(paint){await paint('Preparing the mountain scenery…');if(id!==this.lastId)return false}
    this.scenery=new (course.open?OpenScenery:Scenery)(this.scene,course,assets,this.camera,!!paint&&course.open)
    if(paint&&course.open){
      for(const _ of this.scenery.prepare(course,assets,this.camera)){
        await paint('Preparing the mountain scenery…');if(id!==this.lastId)return false
      }
    }
    this.parkView?.dispose();this.parkView=course.layout?new ParkView(this.scene,course):null
    if(paint){await paint('Preparing the lifts…');if(id!==this.lastId)return false}
    this.lift=course.open?new OpenLifts(this,course,!!paint):new Lift(this.scene,course)
    if(paint&&course.open){
      for(const _ of this.lift.prepare()){
        await paint('Preparing the lifts…');if(id!==this.lastId)return false
      }
    }
    // The whole open mountain is in view from its top.
    this.camera.far=course.open?course.length+1800:560
    if(paint){await paint('Preparing the snow…');if(id!==this.lastId)return false}
    this.fx=new SnowFX(this.scene,course,assets,this.field,{light:this.sky.delta,hero:()=>this.rider})
    if(paint){await paint('Fitting the skis…');if(id!==this.lastId)return false}
    this.setRider(board,look)
    if(paint&&course.open){await paint('Finishing the mountain detail…');if(id!==this.lastId)return false}
    if(paint&&course.open){
      for(const _ of this.detailRows()){
        await paint('Finishing the mountain detail…');if(id!==this.lastId)return false
      }
    }else this.detail()
    this.idle=spawn(course,board)
    // Enqueue the material variants while the loading card is still visible.
    // Without parallel compilation, avoid forcing a synchronous whole-scene
    // compile on a weak device. Actual draws retain the renderer's usual path.
    const gl=paint&&this.renderer.getContext(),ext=gl&&!gl.isContextLost()&&gl.getExtension('KHR_parallel_shader_compile')
    if(ext){
      await paint('Preparing the mountain light…',true)
      if(id!==this.lastId)return false
      this.renderer.compile(this.scene,this.camera)
      gl.flush()
      await settlePrograms(gl,ext,this.renderer.info.programs.map(p=>p.program),
        ()=>id===this.lastId,()=>paint('Preparing the mountain light…',true))
      if(id!==this.lastId)return false
    }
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
    model.lively=true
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
      const state=peerPose(samples,this.c)
      active.add(p.slot)
      let model=this.others.get(p.slot)
      if(!model){
        model=new Rider(this.scene,p.gear.board,p.gear.look,this.assets.range)
        model.lively=true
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
    const model=this.shade=new Rider(this.scene,board,{...look,ghost:true},this.assets.range)
    model.lively=true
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
    this.rider.lively=true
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
  detail(){for(const _ of this.detailRows()){} }
  *detailRows(){
    outfitKind.now=this.rung===0?'low':'lite'
    if(rungs[this.rung].soft){loadHeads();loadOutfit()}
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
    // Medium shares the old 'high' geometry tier. Gate the new scenery
    // on the actual preset so Medium and Battery retain the baseline.
    const decor=this.rung===0?2:this.rung===1?1:0
    this.sky?.setDecorDetail?.(decor);yield
    this.scenery?.setDecorDetail?.(decor);yield
    this.scenery?.forest?.setDecorDetail?.(decor);yield
    this.field?.setDetail?.(g.detail);this.field?.setRidges?.(this.rung===2)
    this.fx?.setDetail?.(g.detail);yield
    this.rider?.setDetail?.(this.mode==='edit'?2:g.detail);yield
    if(this.lift?.detailRows)yield* this.lift.detailRows(g.detail)
    else this.lift?.chairs?.setDetail?.(g.detail)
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
    this.liftOff=null
    this.boarding=this.boarding?.stop()
  }
  frame(dt,state,freeze=false){
    if(!this.rider)return
    airSnowFrame(this)
    if(!this.localAmbience||this.cut)clearLiving(this)
    // A story scene films the loaded mountain its own way (cutscene.js).
    if(this.cut&&!this.vrView){if(this.front?.active)stormFrame(this,null,0);return this.cut.frame(this,dt)}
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
    // The people on the piste throw snow through the same puffs.
    const crowd=this.lift.chairs.crowd,snow=this.snowFX!==false&&this.quality!=='eco'
    crowd.puff=snow?this.puff:null
    crowd.spray=snow?(this.throwSnow??=(who,dt,board)=>this.fx.flow?.scatter(who,dt,true,board)):null
    this.sky.update(time,r,ride)
    this.lift.update(time,r.d,air)
    hero.root.visible=!this.vrView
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
    }else if(!this.vrView){
      if(this.drawnFor!==c){this.drawnFor=c;this.drawn=c.open?null:berthGround(c)}
      hero.root.position.set(r.x,r.y+.012-.15*(r.sink||0)+(this.drawn?skiLift(this.drawn,r):0),-r.d)
      hero.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
      hero.pose(time,r,'ride')
      const motion=freeze?0:dt
      const v=chase(this,r,c,ar,motion)
      cam.position.set(v.x,v.y,v.z)
      cam.rotation.set(v.pitch,v.yaw,v.roll,'YXZ')
      if(this.cameraMode==='eyes'&&!this.calm)hero.tip(cam)
      cam.fov=v.fov
    }
    if(ride&&!this.vrView&&this.work?.frame(this,dt,r,freeze))return
    this.present(dt,freeze,r,ride)
  }
  // Up on a real chair of the line, and off it at the top (chair-ride.js).
  liftFrame(dt){chairRide(this,dt)}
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
      const side=this.liftSeat%2&&!drag.line.laid?-1:1,cx=x+side*2.3,cd=d+6.2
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
    // Depth over kilometres needs a near plane that is not at the rider's nose, except through their own eyes.
    cam.near=this.c.open&&this.cameraMode!=='eyes'?.13:.072
    cam.updateProjectionMatrix()
    stormFrame(this,r,freeze?0:dt)
    this.fx.windTime=this.wind
    this.parkView?.update(ride?r:null,freeze?0:dt,this.c)
    this.fx.tick(freeze?0:dt,time,cam,r,ride,this.yaw,this.renderer.domElement.height,this.quality!=='eco',this.snowFX!==false)
    updateSnowCannons(this,freeze?null:time)
    updateLiving(this,r,freeze)
    this.draw(cam,freeze?0:dt)
  }
  // Every picture that a player sees: the soft rungs get the film pass, a headset and the rest are drawn straight.
  draw(cam,dt=0,target=null){
    if(!rungs[this.rung].soft||this.renderer.xr.isPresenting){this.film?.dispose();this.film=null;this.renderer.setRenderTarget(target);this.renderer.render(this.scene,cam);return this.renderer.setRenderTarget(null)}
    // On a chair, in a cabin or a snowcat (the skier is not drawn) what is round the camera goes with it, and a story is cut from still shots: no smear.
    const rider=this.rider?.root?.visible?this.rider:null,still=this.calm||this.cut||!rider
    ;(this.film??=new Film(this.renderer)).render(this.scene,cam,still?0:dt,rider?.root.position,!!rider?.eyes,target)
  }
}
