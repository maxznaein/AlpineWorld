// Optional, isolated Suncrest practice ride. Nothing here reads/writes saves,
// scores or game menus. Three composes the real headset pose atop a level,
// unscaled parent transform, never the screen camera's chase/banking rig.
import * as T from 'three'
import {canvasTexture,disposeTree} from './mesh.js'
import {makeCourse,clamp,smooth} from './trails.js'
import {spawn,tick,step} from './physics.js'
import {full} from './technique.js'
import {makePack} from './snowpack.js'
import {readVRComfort,normalizeVRComfort,updateVRComfort} from './vr-comfort.js'

export const vrMode='immersive-vr',snapAngle=Math.PI/6,xrPixelScale=.72
export const eyeHeight=seated=>seated?1.27:1.64
export async function immersiveSupported(api=globalThis.navigator?.xr){
  try{return !!await api?.isSessionSupported?.(vrMode)}catch{return false}
}
export function xrRate(session){
  return session.updateTargetFrameRate&&Array.from(session.supportedFrameRates||[]).includes(72)?72:null
}
const axis=(p,i)=>Number.isFinite(p?.axes?.[i])?clamp(p.axes[i],-1,1):0
const button=(p,i)=>!!p?.buttons?.[i]?.pressed||p?.buttons?.[i]?.value>.60
const thumb=(p,i=0)=>axis(p,p?.axes?.length>=4?2+i:i)
const dead=n=>Math.sign(n)*clamp((Math.abs(n)-.15)/.85)
export function xrInput(sources=[],out={}){
  let left,right,other
  for(const source of sources){
    if(!source.gamepad)continue
    if(source.handedness==='left')left=source.gamepad
    else if(source.handedness==='right')right=source.gamepad
    else other??=source.gamepad
  }
  const move=left||right||other,turn=left&&right?thumb(right):0
  out.steer=dead(thumb(move))
  out.brake=button(left,0)||button(right,0)||button(other,0)
  out.slow=out.brake?1:0
  out.tuck=false;out.jump=false
  const primary=right||other||left
  out.recenter=button(left,1)||button(right,1)||button(other,1)||(out.brake&&button(primary,3))
  out.pause=button(primary,4)||button(primary,3)
  out.dual=!!(left&&right);out.controller=!!move;out.leftOnly=!!left&&!right&&!other
  out.exit=button(right||other||left,5)
  out.vignette=!!right&&button(left,4)
  out.seated=!!right&&button(left,5)
  out.snapToggle=!!right&&button(left,3)
  out.turn=turn
  return out
}
// Edge-triggered menu actions. Returning through the stick centre is needed
// for another snap; a held thumbstick or button never repeats the action.
export function xrToggles(){
  const prev={},actions=['pause','exit','vignette','seated','snapToggle','recenter']
  let latch=0
  return (input,out={})=>{
    for(const key of actions){
      out[key]=!!input[key]&&!prev[key];prev[key]=!!input[key]
    }
    out.snap=0
    if(Math.abs(input.turn)<.28)latch=0
    else if(!latch&&Math.abs(input.turn)>.62){latch=Math.sign(input.turn);out.snap=latch}
    return out
  }
}
// Only virtual locomotion is smoothed. Real positional tracking and head
// rotations are applied by WebXR, including any real roll the wearer makes.
export function vrBase(rig,anchor,r,height,yaw,ground,offset={x:0,z:0}){
  const s=Math.sin(yaw),c=Math.cos(yaw)
  rig.position.set(r.x+offset.x-c*anchor.x-s*anchor.z,ground+height-anchor.y,-r.d+offset.z+s*anchor.x-c*anchor.z)
  rig.rotation.set(0,yaw,0)
  return rig
}
function rigFor(scene){
  const rig=new T.Group()
  const camera=new T.PerspectiveCamera(60,1,.085,560)
  rig.add(camera);scene.add(rig)
  return {rig,camera}
}
function boardText(rig){
  let line='',tip='',help='',options='',ctx,w,h
  const map=canvasTexture(768,320,(g,x,y)=>{ctx=g;w=x;h=y})
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,depthTest:false,toneMapped:false})
  const panel=new T.Mesh(new T.PlaneGeometry(1.68,.70),mat)
  panel.position.set(0,-.58,-2.10)
  panel.renderOrder=31001;panel.frustumCulled=false;rig.add(panel)
  return {p:panel,text(title,sub,controls,extra=''){
    if(title===line&&sub===tip&&controls===help&&extra===options)return
    line=title;tip=sub;help=controls;options=extra
    ctx.clearRect(0,0,w,h)
    ctx.fillStyle='rgba(6,18,30,.93)';ctx.fillRect(4,4,w-8,h-8)
    ctx.fillStyle='#d9f77b';ctx.fillRect(4,4,8,h-8)
    ctx.fillStyle='#e9f0ff';ctx.font='bold 55px sans-serif';ctx.fillText(title,35,67,w-65)
    ctx.fillStyle='#fff';ctx.font='36px sans-serif';ctx.fillText(sub,35,133,w-65)
    ctx.fillStyle='#cedaf1';ctx.font='30px sans-serif';ctx.fillText(controls,35,199,w-65)
    if(extra){ctx.fillStyle='#b6dce7';ctx.font='30px sans-serif';ctx.fillText(extra,35,266,w-65)}
    map.needsUpdate=true
  }}
}
function tunnel(scene){
  const material=new T.ShaderMaterial({
    uniforms:{strength:{value:0}},
    vertexShader:'varying vec2 v; void main(){v=uv*2.0-1.0;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader:'varying vec2 v; uniform float strength; void main(){float a=smoothstep(.57,1.23,length(v))*strength;gl_FragColor=vec4(0.012,.020,.032,a);}',
    transparent:true,depthTest:false,depthWrite:false
  })
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material)
  mesh.frustumCulled=false;mesh.renderOrder=31000;mesh.visible=false;scene.add(mesh)
  return {mesh,set(amount){mesh.visible=amount>.002;material.uniforms.strength.value=amount}}
}
const point=v=>v&&[v.x,v.y,v.z].every(Number.isFinite)
// Yaw of the actual optical forward vector projected onto the horizontal
// plane; never cancel a wearer's pitch or roll. Looking vertically has no
// useful heading, so keep the last well-defined heading in that case.
export function headsetYaw(q,fallback=0){
  if(!q||![q.x,q.y,q.z,q.w].every(Number.isFinite))return fallback
  const norm=q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w
  if(norm<1e-10)return fallback
  const x=2*(q.x*q.z+q.w*q.y)/norm,z=1-2*(q.x*q.x+q.y*q.y)/norm
  return Math.hypot(x,z)<.02?fallback:Math.atan2(x,z)
}
export function vrPractice(world,course,session,xr,leave,profile=readVRComfort(),remember=updateVRComfort){
  const {rig,camera}=rigFor(world.scene)
  const panel=boardText(rig),comfort=tunnel(world.scene)
  const prev={camera:world.camera,snow:world.snowFX,calm:world.calm}
  const keys={},edges={},press=xrToggles(),offset={x:0,z:0}
  const prefs=normalizeVRComfort(profile)
  let seated=prefs.seated,edgeLevel=prefs.vignette,degrees=prefs.snapDegrees,heading0=0,calibrations=0
  let previousEdge=edgeLevel==='off'?'strong':edgeLevel,previousDegrees=degrees||30
  let r=spawn(course,false),base=null,angle=-course.direction(r.d),height=seated?prefs.seatedHeight:eyeHeight(false),ground=r.ground,last=null,acc=0
  r.tech=full
  let paused=true,done=false,daySeconds=0,shade=0
  let lastVis=session.visibilityState,resumeInterlock=true
  const state=()=>({paused,done,seated,height,edgeLevel,vignette:edgeLevel!=='off',snap:degrees!==0,
    snapDegrees:degrees,pace:prefs.pace,calibrations,d:r.d,x:r.x,speed:r.speed,heading:-angle})
  world.camera=camera
  world.calm=true;world.snowFX=false
  world.vrView=true
  const pause=()=>{paused=true;acc=0;last=null}
  const see=()=>{if(session.visibilityState!=='visible'){pause();resumeInterlock=true}}
  session.addEventListener('visibilitychange',see)
  let resetSpace=null
  const recenter=()=>{base=null;offset.x=offset.z=0;pause();resumeInterlock=true}
  const anchorTo=pose=>{
    base={x:pose.position.x,y:pose.position.y,z:pose.position.z}
    heading0=headsetYaw(pose.orientation,heading0)
    angle=-course.direction(r.d)-heading0
    offset.x=offset.z=0
    calibrations++
  }
  const flip=direction=>{
    const next=angle-degrees*Math.PI/180*direction // right stick = rightward optical turn
    // Keep the tracked eye where it is while the world heading snaps.
    const x=look.position.x-base.x,z=look.position.z-base.z
    offset.x+=x*(Math.cos(angle)-Math.cos(next))+z*(Math.sin(angle)-Math.sin(next))
    offset.z+=x*(Math.sin(next)-Math.sin(angle))+z*(Math.cos(angle)-Math.cos(next))
    angle=next
  }
  let look
  function frame(time,frame){
    const ref=xr.getReferenceSpace()
    if(ref!==resetSpace){resetSpace?.removeEventListener?.('reset',recenter);recenter();resetSpace=ref;ref?.addEventListener?.('reset',recenter)}
    const pose=ref&&frame?.getViewerPose?.(ref)
    look=pose?.transform
    if(!point(look?.position)){recenter();return}
    if(!base)anchorTo(look)
    if(lastVis!==session.visibilityState){lastVis=session.visibilityState;see()}
    const dt=last===null?0:clamp((time-last)/1000,0,.055)
    last=time
    const input=xrInput(session.inputSources,keys),act=press(input,edges)
    if(act.exit){leave();return}
    if(lastVis==='visible'){
      if(!input.pause&&!input.recenter&&input.controller)resumeInterlock=false
      if(act.vignette){
        if(edgeLevel==='off')edgeLevel=previousEdge
        else{previousEdge=edgeLevel;edgeLevel='off'}
        remember({vignette:edgeLevel})
      }
      if(act.seated){seated=!seated;remember({seated});pause()}
      if(act.snapToggle){
        if(degrees){previousDegrees=degrees;degrees=0}else degrees=previousDegrees
        remember({snapDegrees:degrees})
      }
      if(act.recenter){pause();resumeInterlock=true;anchorTo(look)}
      else if(degrees&&act.snap)flip(act.snap)
      if(act.pause&&!act.seated&&!resumeInterlock&&!input.recenter){
        if(done){r=spawn(course,false);r.tech=full;anchorTo(look);ground=r.ground;acc=0;done=false;paused=true}
        else{paused=!paused;acc=0}
      }
    }
    if(!input.controller){pause();resumeInterlock=true}
    if(!paused&&!done){
      acc+=dt
      while(acc>=step&&!r.ended){
        tick(r,course,input,step,true,()=>{},{gentle:true})
        if(prefs.pace==='relaxed')r.speed=Math.min(r.speed,12)
        acc-=step
      }
      if(r.ended){done=true;pause()}
    }
    const h=seated?prefs.seatedHeight:eyeHeight(false)
    height+=(h-height)*(1-Math.exp(-dt*7))
    ground+=(r.ground-ground)*(1-Math.exp(-dt*11))
    ground=Math.max(ground,r.ground-.28)
    vrBase(rig,base,r,height,angle,ground,offset)
    panel.p.rotation.y=heading0
    panel.p.position.set(base.x-2.15*Math.sin(heading0),-.58+base.y,base.z-2.15*Math.cos(heading0))
    const strength=edgeLevel==='strong'?.69:edgeLevel==='light'?.35:0
    // Ease the moving aperture; real head motion is never slowed.
    const target=paused?0:strength*smooth(3,16,r.speed)
    shade=paused?0:shade+(target-shade)*(1-Math.exp(-dt*9));comfort.set(shade)
    const primary=input.leftOnly?'X':'A',exitKey=input.leftOnly?'Y':'B'
    if(done)panel.text('Suncrest complete','Practice only · no score saved',primary+' / stick click: New ride   ·   '+exitKey+': Exit')
    else{
      const status=`${seated?'Seated':'Standing'} · ${prefs.pace==='relaxed'?'Relaxed':'Standard'} · Edges ${edgeLevel} · ${degrees?degrees+'° snap':'Snap off'}`
      const controls=input.dual?'Left stick: steer · Right stick: snap':'Stick: steer · Trigger: brake'
      panel.text(paused?'Paused · Suncrest':Math.round(r.speed*3.6)+' km/h · Suncrest',status,
        primary+' / click: '+(paused?'Ride':'Pause')+' · '+exitKey+': Exit · Grip: Recenter',controls)
    }
    // This is an isolated local Free ride. The clock pauses with the practice;
    // the headset's reduced-motion policy holds the cloud pattern in place.
    if(!paused&&!done)daySeconds+=dt
    world.sky?.livingLight?.(daySeconds,true,world.rung<2)
    world.frame(paused?0:dt,r,paused)
  }
  return {state,frame,pause,dispose(){
    session.removeEventListener('visibilitychange',see)
    resetSpace?.removeEventListener?.('reset',recenter)
    world.vrView=null
    world.camera=prev.camera;world.calm=prev.calm;world.snowFX=prev.snow
    disposeTree(rig);disposeTree(comfort.mesh)
  }}
}
const copyBtn=(doc,id,label)=>{
  const button=doc.createElement('button')
  button.id=id;button.type='button';button.textContent=label;button.className='glass'
  Object.assign(button.style,{position:'fixed',right:'calc(20px + env(safe-area-inset-right))',bottom:'calc(18px + env(safe-area-inset-bottom))',
    zIndex:'120',padding:'12px 18px',background:'#193553',border:'1px solid #839fb5'})
  doc.body.append(button);return button
}

// No button is inserted until the session check has confirmed support. The
// request is the first async operation after the button's explicit click.
export async function createVR({world,look,canEnter=()=>true,hold=()=>{},restore=()=>{},returned=()=>{},tell=()=>{},api=globalThis.navigator?.xr,doc=globalThis.document}){
  if(!await immersiveSupported(api)||!doc?.body||!world?.renderer?.xr)return null
  const renderer=world.renderer,xr=renderer.xr,entry=copyBtn(doc,'vr-entry','Enter VR')
  let op=null,exit=null
  const sync=()=>{
    const hidden=!!op||!canEnter()
    if(entry.hidden!==hidden)entry.hidden=hidden
    if(entry.disabled!==!!op)entry.disabled=!!op
  }
  const result={
    sync,
    get engaged(){return !!op?.holding},
    get status(){return op?.state??'idle'},
    get run(){return op?.play?.state()??null},
    end(){return end(op)}
  }
  function listen(o){
    o.onEnd=()=>{o.ended=true;queueMicrotask(()=>{if(!o.setting)void finish(o)})}
    o.session.addEventListener('end',o.onEnd)
  }
  async function end(o){
    if(!o||o.ending)return
    o.ending=true
    if(!o.session){o.ended=true;return}
    try{if(!o.ended)await o.session.end()}catch(e){
      // An already terminated session may reject. The native end event
      // normally has already restored Three's framebuffer at this point.
      if(xr.isPresenting&&!o.ended){o.ending=false;tell('Use the headset menu to exit VR.');return}
    }
    o.ended=true
    if(!o.setting)await finish(o)
  }
  async function finish(o){
    if(o.finishing||o!==op)return
    o.finishing=true
    o.session?.removeEventListener('end',o.onEnd)
    exit?.remove();exit=null
    if(o.holding){
      // Three's sessionend starts its own dormant desktop scheduler. Stop
      // it too so only the game's ordinary requestAnimationFrame resumes.
      renderer.setAnimationLoop(null)
      o.play?.dispose()
      xr.enabled=o.enabled
      xr.setFramebufferScaleFactor(1)
      xr.setFoveation?.(1)
      world.setRung(o.rung)
      try{await restore()}catch{tell('Reload to return to AlpineWorld.')}
    }
    op=null;sync()
    if(o.holding)returned()
  }
  entry.addEventListener('click',async ()=>{
    if(op||!canEnter())return
    const o=op={state:'requesting',setting:true};sync()
    try{
      o.session=await api.requestSession(vrMode,{optionalFeatures:[]})
      listen(o)
      if(o.ended||!canEnter()){await end(o);return}
      o.rung=world.rung;o.enabled=xr.enabled;o.holding=true;o.state='loading';hold()
      exit=copyBtn(doc,'vr-exit','Exit VR');exit.addEventListener('click',()=>end(o))
      world.setRung(4)
      xr.enabled=true
      xr.setReferenceSpaceType('local')
      xr.setFramebufferScaleFactor(xrPixelScale)
      await xr.setSession(o.session)
      if(o.ended)return
      xr.setFoveation?.(.75)
      const rate=xrRate(o.session)
      if(rate)Promise.resolve().then(()=>o.session.updateTargetFrameRate(rate)).catch(()=>{})
      const course=makeCourse(0,0,{},'free')
      course.pack=makePack()
      if(!await world.load(course,false,look()))throw Error('Suncrest did not load')
      if(o.ended)return
      world.view('ride')
      o.play=vrPractice(world,course,o.session,xr,()=>end(o))
      o.state='playing'
      xr.setAnimationLoop((time,frame)=>{
        if(o.ending||o.ended)return
        try{o.play.frame(time,frame)}
        catch{tell('The VR ride ended. The normal game is unchanged.');void end(o)}
      })
    }catch(e){
      tell(e?.name==='NotAllowedError'?'VR permission was not granted.':'VR could not start. You can keep playing on this screen.')
      if(o.session&&!o.ended)await end(o)
      else o.ended=true
    }finally{
      o.setting=false
      if(o.ended)await finish(o)
    }
  })
  sync()
  return result
}
