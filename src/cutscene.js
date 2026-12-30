// A small director for the story's conversations. It stands the people of a
// scene on the mountain that is already loaded, cuts between a few camera
// set-ups while they talk, and puts each line under the picture with the
// speaker's name. Tap, click, Space or a pad's A moves on; Skip ends it.
// Everything it makes is thrown away when the scene ends. scenes.js decides
// who is there and which shot each line gets.
import * as T from 'three'
import {Rider,faceMaterial} from './rider.js'
import {Acting,Face,faceTags} from './story-acting.js'
import {Parts,put,group,disposeTree} from './mesh.js'
import {faceParts,knit} from './cabin-clothing.js'
import {spawn} from './physics.js'
import {rungs} from './governor.js'
import {clamp,smooth,damp} from './trails.js'
import {stage,block,choose,portrait,dress,roomSize} from './scenes.js'
import {contact,hard,shape} from './solids.js'
import {hairShape} from './looks.js'
import {roomGeometry,roomMaterial,rescue} from './indoors.js'
import {sunVector} from './alpine.js'
import {headsReady,realHead,known} from './real-head.js'
const {sin,cos,atan2,hypot,tan,PI}=Math
// Scratch, so a frame allocates nothing.
const v1=new T.Vector3(),v2=new T.Vector3(),v3=new T.Vector3(),q2=new T.Quaternion()
const reduced=prefs=>!!prefs?.calm||!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const cameraProject=new T.Vector3(),screenUp=new T.Vector3(),screenRight=new T.Vector3()
const cutAngles=[0,.28,-.28,.54,-.54,.86,-.86,1.24,-1.24],cutHeights=[0,.58,1.20]
const quiet=new Set(['piste','lip','empty','vista'])
// Obstacles come from the same course plan as the live batch. Coarse
// terrain samples are denser on a short portrait than a scenic insert.
export function clearSceneRay(course,from,to,blockers=[],actors=[],who=null){
  const dx=to.x-from.x,dz=to.z-from.z,dy=to.y-from.y,len=Math.hypot(dx,dz)
  if(from.y<course.heightAt(from.x,-from.z)+.17)return false
  const samples=Math.ceil(clamp(len*2,7,32))
  for(let i=1;i<samples;i++){
    const t=i/samples,x=from.x+dx*t,z=from.z+dz*t
    if(course.heightAt(x,-z)>from.y+dy*t-.07)return false
  }
  const square=Math.max(.0001,dx*dx+dz*dz)
  for(const p of blockers){
    const x=p.x-from.x,z=-p.d-from.z,t=(x*dx+z*dz)/square
    if(t<-.43||t>1.24)continue
    const rr=p.R||p.r||0,side=x*x+z*z-t*t*square
    if(side>(rr+.12)**2)continue
    const span=Math.sqrt(Math.max(0,(rr+.12)**2-side)/square)
    const a=clamp(t-span,0,.98),b=clamp(t+span,0,.98)
    if(b<a+.003&&!(t>=0&&t<.99))continue
    for(let k=0;k<5;k++){
      const u=a+(b-a)*k/4,y=from.y+dy*u
      if(y>p.top+.12||y<(p.floor??-Infinity)-.10)continue
      if(contact(p,from.x+dx*u,-(from.z+dz*u),.11))return false
    }
  }
  for(const p of actors){
    if(p===who)continue
    const x=p.eye.x-from.x,z=p.eye.z-from.z
    const t=(x*dx+z*dz)/square
    if(t<-.13||t>.95||x*x+z*z-t*t*square>(.25*p.size+.075)**2)continue
    const y=from.y+dy*clamp(t,0,1)
    if(y>p.mark.y+.14&&y<p.eye.y+.13*p.size)return false
  }
  return true
}
function viewBlockers(course,lay,world){
  const focus=[lay.home,...lay.marks.filter(m=>m.away)],within=o=>focus.some(m=>hypot(o.x-m.x,o.d-m.d)<48+(o.R||o.r||0))
  const solids=(course.solids||[]).filter(o=>(hard(o.kind)||o.kind==='net')&&within(o))
  const trees=(course.trees||[]).filter(within).map(o=>shape({...o,top:course.heightAt(o.x,o.d)+o.h}))
  // Most station obstacles are already in the scenery plan. The larger
  // gondola roofs do not collide with skiers, but can cover a film camera.
  const line=world.lift?.chairs?.gondola?.line,roofs=[]
  for(const s of line?.stations||[]){
    const p=line.at(s.s+s.dir*6.75)
    const roof=shape({...p,kind:'building',a:atan2(-line.ox,line.od),hx:6.7,hz:12,top:s.y+5.88,floor:s.y+4.65})
    if(within(roof))roofs.push(roof)
  }
  return [...solids,...trees,...roofs]
}
// Choose the first clear shoulder/piste side; if the ideal foreground
// grouping is blocked, hold the best safe face rather than chasing a bob.
export function sceneView(course,base,faces,blockers,actors,out){
  out??={angle:0,lift:0,hits:0}
  if(!faces.length)return out
  const lead=faces[0].eye,ox=base.x-lead.x,oz=base.z-lead.z,probe=new T.Vector3()
  let best=-1
  for(const angle of cutAngles)for(const lift of cutHeights){
    const a=cos(angle),s=sin(angle)
    probe.set(lead.x+ox*a+oz*s,base.y+lift,lead.z+oz*a-ox*s)
    probe.y=Math.max(probe.y,course.heightAt(probe.x,-probe.z)+.34)
    let visible=0
    for(const f of faces)if(clearSceneRay(course,probe,f.eye,blockers,actors,f))visible+=f===faces[0]?faces.length+1:1
    if(visible<=best)continue
    best=visible;out.angle=angle;out.lift=lift;out.hits=visible
    if(visible===faces.length*2)return out
  }
  return out
}
export function sceneSubtitles(width,height,top,caption,card=null){
  const nx=p=>2*p/width-1,ny=p=>1-2*p/height
  const screen={left:-.91,right:.91,top:clamp(ny(top+12),.44,.91),bottom:clamp(ny(caption-12),-.91,-.15)}
  if(card){
    if(card.side)screen.right=clamp(nx(card.left-18),-.02,.68)
    else screen.bottom=clamp(ny(card.top-11),-.91,.31)
  }
  if(screen.top-screen.bottom<.24)screen.bottom=screen.top-.24
  return screen
}
function withinScreen(cam,faces,rect,aim,focus){
  if(!faces.length)return
  for(let it=0;it<3;it++){
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
    for(const f of faces){
      cameraProject.copy(f.eye)
      cameraProject.project(cam)
      const depth=Math.max(.95,cam.position.distanceTo(f.eye)),scaleY=.18*f.size/(depth*tan(cam.fov*PI/360)),scaleX=scaleY/cam.aspect
      x0=Math.min(x0,cameraProject.x-scaleX);x1=Math.max(x1,cameraProject.x+scaleX)
      y0=Math.min(y0,cameraProject.y-scaleY*1.15);y1=Math.max(y1,cameraProject.y+scaleY*1.5)
    }
    const zoom=Math.max((y1-y0)/(rect.top-rect.bottom),(x1-x0)/(rect.right-rect.left),1)
    if(zoom>1.015&&cam.fov<77&&it<2){
      cam.fov=Math.min(77,2*Math.atan(tan(cam.fov*PI/360)*zoom*1.04)*180/PI);continue
    }
    const dx=x1>rect.right?x1-rect.right:x0<rect.left?x0-rect.left:0
    const dy=y1>rect.top?y1-rect.top:y0<rect.bottom?y0-rect.bottom:0
    if(Math.abs(dx)+Math.abs(dy)<.008)break
    const k=cam.position.distanceTo(focus)*tan(cam.fov*PI/360)
    screenUp.set(0,1,0).applyQuaternion(cam.quaternion)
    screenRight.set(1,0,0).applyQuaternion(cam.quaternion)
    aim.addScaledVector(screenRight,clamp(dx,-.75,.75)*k*cam.aspect).addScaledVector(screenUp,clamp(dy,-.75,.75)*k)
    cam.lookAt(aim)
  }
}
export function sceneListener(speaker,target,hero,figures){
  const good=f=>f&&f!==speaker&&!f.extra&&(!speaker||!!f.away===!!speaker.away)
  if(good(target))return target
  if(good(hero))return hero
  let closest=null,d=Infinity
  for(const f of figures)if(good(f)){
    const distance=speaker?f.eye.distanceToSquared(speaker.eye):0
    if(distance<d){closest=f;d=distance}
  }
  return closest
}
export function talkMove(elapsed,seed){
  // Two small emphases, separated by a rest; not a looping wave.
  const first=smooth(.10,.36,elapsed)*(1-smooth(.61,.98,elapsed))
  const second=smooth(1.42,1.78,elapsed)*(1-smooth(2.0,2.52,elapsed))
  return .84*first+(.35+.08*cos(seed))*second
}

// What a standing person's head and hat add on top of the rider mesh: a
// knitted hat over the helmet, a ponytail, a moustache. Built at the
// origin of the head bone, so they turn with it.
function trim(w,face,bare){
  const b=new Parts()
  const up=face?.036:0 // clear of the brows
  if(w.hat&&!face)b.oval(w.hat,0,.062+up,.004,.128,.088,.14,0,0,0,10).oval(w.hat,0,.158+up,.012,.042,.04,.042,0,0,0,8)
  if(w.tail===2&&bare);// a bare head already wears long hair loose
  else if(w.tail&&face)b.add(hairShape({hair:w.tail===true?1:w.tail,strands:w.hair}),null)
  else if(w.tail)b.oval(w.hair,0,-.04,.142,.038,.085,.036,.45,0,0,8)
  if(w.moustache&&!face)b.block(w.hair,0,-.051,-.101,.052,.013,.014,.005)
  return b.parts.length?b.geo():null
}
// Goggles up to talk: everyone who speaks close to the camera shows their face.
function bareFace(r,id,w,bare=false){
  const c=r.colors,style=[...id].reduce((n,ch)=>n+ch.charCodeAt(0),0)%6,skin=w?.skin||c.skin
  const h=faceParts([c.jacket,c.pants,w?.hat||c.helmet,skin,c.goggles,c.pants],style,0,w||{}),tags=faceTags(h,skin)
  r.showFace(new Parts().add(h.geo(),null,0,0,0,0,PI),bare,skin,h.hair)
  return new Face(r.face,tags,skin,w?.tail?.8:.25)
}
// On High and Ultra: the real heads (real-head.js). Children carry a bigger head on their shoulders than the scaled-down figure has.
function realFace(r,m,w,bare){
  const kid=m.you||m.id==='gamper',size=m.size||1,age=clamp(size<.86?(size-.6)/.26:1+(size-.86)/.14,0,2),k=Math.min(1,Math.floor(age)),who=m.you?w.cut?'girl':'boy':m.id
  const id=kid||known(m.id)?m.id:(dress(m.id).face?.fem?['marta','ilaria','dana']:['davide','pip','kenji'])[m.id.length%3],hat=bare?w.hat:null,cover=hat?'knit':bare?null:'helmet',o={hair:w.hair,cover}
  const young=m.you&&age<.7,tone=new T.Color(r.colors.skin),base=new T.Color(young?'#e3b396':'#d9a27f')
  const face=kid?realHead(who+k,{...o,other:who+(k+1),t:age-k,who,style:m.you?'hair'+(w.cut|0):m.id,grown:who+2,...m.you&&{skin:young?'kid':who,tone:tone.setRGB(...['r','g','b'].map(c=>{const k=tone[c]/base[c];return k>1?1+(k-1)*.35:k}))}}):realHead(id,{...o,style:id})
  if(hat){const h=new Parts();knit(h,hat);put(face.mesh,new Parts().add(h.geo(),null,0,0,0,0,PI).geo(),faceMaterial(r.colors.skin,hat))}
  r.showFace(face.mesh,bare,undefined,undefined,kid?1+.75*(1-Math.min(1,size)):1)
  return face
}
// On the back: a patrol cross, or a shovel strapped to the pack.
function back(w){
  const b=new Parts()
  if(w.cross)b.block('#f4f6f8',0,.3,.302,.12,.034,.012).block('#f4f6f8',0,.3,.302,.034,.12,.012)
  if(w.carry==='shovel')b.block('#c9ced3',.06,.43,.31,.15,.19,.02,.01).bar('#2a2f36',.012,[.06,.53,.31],[.06,.78,.29])
  return b.parts.length?b.geo():null
}
// Things a scene needs beside the people: the rescue sled, crutches.
function props(list,c,lay,decks){
  const b=new Parts(),{home,view,marks}=lay
  if(list.includes('sled')){
    // Beside the group, clear of everybody, pointing down the hill; the skis everybody took off round it.
    const {fall:[gx,gd]}=lay,free=(x,d)=>marks.every(m=>Math.hypot(m.x-x,m.d-d)>1.7),at=(u,v)=>[home.x+view[1]*u+view[0]*v,home.d-view[0]*u+view[1]*v]
    const sled=[2.6,-2.6,3.6,-3.6].map(k=>at(k,.6)).find(p=>free(...p))||at(3.6,.6),yaw=Math.hypot(gx,gd)>.02?atan2(gx,-gd):0,far=Math.sign((sled[0]-home.x)*view[1]-(sled[1]-home.d)*view[0])||1 // the side it came to
    b.add(rescue(c,{sled,yaw,above:[...at(far*1.5,4.4),yaw+.3],lost:[...at(-far*1.0,-2.1),yaw+1.1,...at(far*1.7,-1.5)],coach:[...at(-far*2.2,2.9),yaw+1.45]},decks),null)
  }
  if(list.includes('crutches')){
    for(const k of [-.5,.5])b.bar('#9aa6b2',.016,[home.x+.4,c.heightAt(home.x+.4,home.d+k)+.02,-(home.d+k)],[home.x+.9,c.heightAt(home.x,home.d)+1.15,-(home.d+k*.8)])
  }
  return b.parts.length?b.geo():null
}
// A standing pose is the rider's own idle; the others are a held rider
// state, so they follow whatever rider.js does with a crouch or a fall.
function hold(st,pose,time){
  st.time=time;st.speed=0;st.contact=true;st.d=0;st.tuck=0;st.land=0;st.brake=0;st.down=0;st.wobble=0;st.bump=0;st.terrainLoad=0;st.sit=0;st.press=0;st.lean=0
  if(pose==='crouch'){st.land=1;st.bump=1;st.terrainLoad=1;st.tuck=.1}
  else if(pose==='sit')st.sit=1
  else if(pose==='lean')st.tuck=.3
  return st
}
// Eye height over the snow, for framing before the first pose is read.
const eyeOf=pose=>pose==='down'?.35:pose==='sit'?1.05:pose==='crouch'?1.2:1.62

export class Film{
  constructor(){
    this.seen=new Set()
    // The test build starts with scenes held back, so scripted checks click straight through.
    this.held=false
    this.plan=null
  }
  get on(){return !!this.plan}
  // Play the conversation of a story view if it can be staged here and now.
  // True when a scene is playing or its mountain is being loaded for it.
  offer(v,ctx){
    if(this.plan)return true
    const {world,prefs,session,again=false}=ctx
    const options=reduced(prefs)?{...prefs,calm:true}:prefs
    const can=choose(v,{prefs:options,session,held:this.held,again:true})==='scene'&&!!world?.c&&!!world.rider
    const plan=can?stage(v,{loaded:{n:world.c.mountain,r:world.c.route},detail:rungs[world.rung]?.detail??1}):null
    // The panel offers "Watch the scene" only where one can play.
    globalThis.document?.documentElement.classList.toggle('scenes',!!plan&&!plan.fallback)
    if(!plan||plan.fallback||choose(v,{prefs:options,session,again,seen:this.seen})!=='scene')return false
    if(plan.need){
      // One try: if the load does not bring the right run, the panel it is.
      if(this.asked===plan.key||!ctx.go)return false
      this.asked=plan.key
      ctx.go(plan.need)
      return true
    }
    this.asked=null
    this.seen.add(plan.key)
    try{this.play(plan,ctx)}catch(e){console.warn('Scene could not be staged',e);this.stop();return false}
    return true
  }
  play(plan,ctx){
    const world=this.world=ctx.world,lay=block(world.c,plan),inside=lay.room
    // A room has a flat floor, high over the piste, and nothing growing in it.
    const c=this.c=inside?Object.create(world.c,{heightAt:{value:()=>lay.floor},trees:{value:[]},solids:{value:[]}}):world.c
    this.ctx=ctx;this.plan=plan;this.lay=lay;this.t=0;this.i=-1;this.beatT=0
    this.figures=[];this.made=[]
    this.noMotion=reduced(ctx.prefs);this.blockers=inside?[]:viewBlockers(c,lay,world);this.framing=null
    this.shotPose={pos:new T.Vector3(),orientation:new T.Quaternion(),fov:0,kind:''}
    const detail=plan.detail,real=rungs[world.rung]?.soft&&headsReady(),fine=detail>=2||real?1:0
    const add=(m,mark,own)=>{
      const st=spawn(c,own.board)
      const rx=cos(mark.yaw),rd=sin(mark.yaw)
      hold(st,m.pose||'stand',0)
      const f={id:m.id,m,mark,rider:own,st,eye:new T.Vector3(mark.x,mark.y+eyeOf(m.pose)*(m.size||1),-mark.d),size:m.size||1}
      own.root.scale.setScalar(f.size)
      own.root.position.set(mark.x,mark.y+.01,-mark.d)
      // Skis stay on, level with the ground under them; lying down takes them off.
      const fx=-sin(mark.yaw)*.8,fd=cos(mark.yaw)*.8
      const pitch=atan2(c.heightAt(mark.x+fx,mark.d+fd)-c.heightAt(mark.x-fx,mark.d-fd),1.6)
      const lying=m.pose==='down',lean=lying?clamp(atan2(c.heightAt(mark.x+rx*.78,mark.d+rd*.78)-c.heightAt(mark.x-rx*.78,mark.d-rd*.78),1.56),-.26,.26):0
      own.root.rotation.set(m.pose==='sit'?0:clamp(pitch,-.2,.2),mark.yaw,lean,'YXZ')
      f.indoor=!!inside;f.skis=!inside&&!plan.boots&&m.pose!=='sit'&&m.pose!=='down';f.held=own===hero&&!inside&&!plan.boots
      this.figures.push(f)
      return f
    }
    // The player is the world's own rider, borrowed and handed back.
    const hero=world.rider
    this.hero={scale:hero.root.scale.x,skis:this.skis(hero,true)}
    hero.firstPerson(false)
    hero.root.visible=!inside
    for(const m of plan.cast){
      const mark=lay.marks.find(k=>k.id===m.id)
      if(!mark)continue
      if(m.you&&!inside){
        const f=add(m,mark,hero)
        f.you=true
        if(fine)f.face=(real?realFace:(r,m,w)=>bareFace(r,'you',w))(hero,m,{hair:hero.hairPaint,cut:hero.look.hair|0},false)
        if(plan.boots||m.pose==='sit'||m.pose==='down')this.skis(hero,false)
        continue
      }
      const r=new Rider(world.scene,false,inside?{...(m.you?hero.look:m.look),pack:5,indoor:!m.you&&dress(m.id).skin||true,fem:m.you?+(hero.look.hair>0):dress(m.id).face?.fem}:{...m.look,fingers:true},world.assets.range)
      r.setDetail(fine)
      this.made.push(r)
      const w=m.you?{hair:hero.hairPaint,cut:hero.look.hair|0}:dress(m.id),top=!real&&trim(w,fine,fine&&inside),pack=!inside&&back(w)
      // Helmets come off indoors, and nobody wears one over a knitted hat.
      const bare=!!(inside||w.hat)
      const face=real?realFace(r,m,inside?{...w,hat:null}:w,bare):fine?bareFace(r,m.id,{...w,bare,indoor:!!inside,hat:inside?null:w.hat},bare):null
      if(top)put(r.head,top,fine?faceMaterial(w.skin||r.colors.skin,w.hair):new T.MeshLambertMaterial({vertexColors:true})).castShadow=false
      if(pack)put(r.body,pack,new T.MeshLambertMaterial({vertexColors:true})).castShadow=false
      if(inside||plan.boots||m.pose==='sit'||m.pose==='down')this.skis(r,false)
      if(inside)for(const p of r.parts)p.pole.scale.setScalar(.001)
      const f=add(m,mark,r)
      f.you=!!m.you
      f.away=!!mark.away
      f.face=face
    }
    for(const mark of lay.marks.filter(k=>k.extra)){
      const w=dress(mark.id+plan.id),r=new Rider(world.scene,false,{...w.look,fingers:true},world.assets.range)
      r.setDetail(0)
      this.made.push(r)
      add({id:mark.id,size:.86,pose:'stand'},mark,r).extra=true
    }
    const geo=inside?roomGeometry(inside).translate(lay.home.x,lay.floor,-lay.home.d):props(plan.props,c,lay,['gerard','you','lena'].map(id=>this.figures.find(f=>f.id===id)?.rider.colors.deck||'#24dbea'))
    this.kit=geo?put(group(world.scene),geo,inside?roomMaterial(inside,lay.home.x,lay.floor,-lay.home.d,sunVector(c)):new T.MeshLambertMaterial({vertexColors:true})).parent:null
    // The sun reaches in through the walls, so they throw no shadow.
    if(inside)this.kit.children[0].castShadow=false
    this.r={...world.idle,x:lay.home.x,d:lay.home.d,y:c.heightAt(lay.home.x,lay.home.d),speed:0}
    if(world.shade)world.shade.root.visible=false
    this.dom()
    world.cut=this
    this.next(true)
    this.last=null
    const loop=now=>{
      if(!this.plan)return
      this.raf=requestAnimationFrame(loop)
      const dt=this.last==null?0:Math.min(.1,Math.max(0,(now-this.last)/1000))
      this.last=now
      this.pad()
      world.frame(dt)
    }
    this.raf=requestAnimationFrame(loop)
  }
  // Show or hide the skis (or board) of a figure; returns whether they showed.
  skis(r,show){
    const list=[...(r.boardBase?.children||[]),...(r.parts||[]).flatMap(p=>p.base.children)].filter(o=>o.isMesh)
    const was=list.some(o=>o.visible)
    for(const o of list)o.visible=show
    return was
  }
  dom(){
    const p=this.plan,el=this.el=document.createElement('div')
    el.className='cut'+(p.detail<1||this.noMotion?' lite':'')
    el.tabIndex=-1
    el.setAttribute('role','dialog')
    el.setAttribute('aria-label','Scene: '+p.title)
    el.innerHTML=`<i class="cut-bar"></i><i class="cut-bar low"></i><p class="cut-when">${p.when||''}</p>
      <div class="cut-line" aria-live="polite"><span class="cut-face"></span><p><b></b><small></small><span></span></p></div>
      <div class="cut-card" hidden><small></small><p></p></div>
      <div class="cut-open" hidden><small></small><b></b><p></p></div>
      <button type="button" class="cut-skip">Skip</button><i class="cut-next" aria-hidden="true">›</i>`
    const at=s=>el.querySelector(s)
    this.ui={line:at('.cut-line'),face:at('.cut-face'),name:at('.cut-line b'),tag:at('.cut-line small'),text:at('.cut-line p span'),card:at('.cut-card'),
      cardTitle:at('.cut-card small'),cardText:at('.cut-card p'),next:at('.cut-next'),when:at('.cut-when'),open:at('.cut-open')}
    at('.cut-skip').addEventListener('click',e=>{e.stopPropagation();this.stop()})
    el.addEventListener('click',()=>this.next())
    this.keys=e=>{
      if(!this.plan)return
      if(['Space','Enter','NumpadEnter','ArrowRight'].includes(e.code)){if(!e.repeat)this.next()}
      else if(e.code==='Escape')this.stop()
      else return
      e.preventDefault();e.stopPropagation()
    }
    window.addEventListener('keydown',this.keys,true)
    this.held0=new Set()
    for(const g of navigator.getGamepads?.()||[])if(g)for(const i of [0,1,9])if(g.buttons[i]?.pressed)this.held0.add(g.index+':'+i)
    ;(document.querySelector('main')||document.body).append(el)
    document.body.classList.add('cutting')
    // Layout only on a new line, resize, or font load, not on every render.
    this.bar=at('.cut-bar');this.bounds=null
    if(globalThis.ResizeObserver){
      this.resizeCue=new ResizeObserver(()=>{this.bounds=null})
      for(const e of [el,this.ui.line,this.ui.card])this.resizeCue.observe(e)
    }
    el.focus({preventScroll:true})
  }
  // A pad's A moves on, B or Start skips. A button already down when the scene began is ignored until released.
  pad(){
    for(const g of navigator.getGamepads?.()||[]){
      if(!g)continue
      for(const i of [0,1,9]){
        const id=g.index+':'+i,down=!!g.buttons[i]?.pressed
        if(!down){this.held0.delete(id);continue}
        if(this.held0.has(id))continue
        this.held0.add(id)
        if(i===0)this.next();else{this.stop();return}
      }
    }
  }
  next(first=false){
    if(!this.plan)return
    // A double tap does not swallow a line.
    if(!first&&this.beatT<.35)return
    if(this.title>0){this.speak();return}
    if(this.i>=this.plan.beats.length-1){this.stop();return}
    this.i++;this.beatT=0;this.bounds=null;this.framing=null;this.transition=undefined;this.insertRise=undefined
    const b=this.beat=this.plan.beats[this.i],u=this.ui
    const card=b.kind==='note'||b.kind==='text'
    u.card.hidden=!card
    u.line.hidden=card
    u.next.classList.remove('on')
    u.when.classList.toggle('on',this.i===0)
    if(card){
      u.card.className='cut-card '+(b.kind==='note'?'paper':'phone')
      u.cardTitle.textContent=b.kind==='text'?(b.from||b.name):b.name
      u.cardText.textContent=b.text
    }else{
      const w=dress(b.who)
      u.face.innerHTML=portrait(b.who,40,!!this.lay?.room)
      u.name.textContent=b.name
      u.name.style.color=w.tint
      u.tag.textContent=b.tag==='radio'?'on the radio':b.tag==='off'?(b.role?b.role+', ':'')+'off screen':b.role||''
      u.text.textContent=b.text
    }
    const open=first&&this.plan.open
    this.title=open?open.soFar?7:2.8:0
    if(!open){this.speak();return}
    // The opening title has the picture to itself; the first line waits for it, or for a tap.
    u.open.hidden=false;u.line.hidden=u.card.hidden=true
    const [role,name,text]=u.open.children
    role.textContent=open.role;name.textContent=this.plan.title;text.textContent=open.soFar
  }
  speak(){
    const b=this.beat,u=this.ui,card=b.kind==='note'||b.kind==='text'
    this.title=this.rest=this.beatT=0;this.bounds=null
    u.open.hidden=true;u.card.hidden=!card;u.line.hidden=card
    this.ctx?.sound?.say(card?null:b.who,b.text,b.tag==='radio')
  }
  stop(){
    if(!this.plan)return
    const world=this.world
    this.ctx?.sound?.say()
    globalThis.cancelAnimationFrame?.(this.raf)
    globalThis.removeEventListener?.('keydown',this.keys,true)
    this.resizeCue?.disconnect();this.resizeCue=null
    this.el?.remove()
    globalThis.document?.body.classList.remove('cutting')
    for(const r of this.made||[])r.dispose()
    if(this.kit)disposeTree(this.kit)
    const hero=world.rider
    if(hero){
      hero.showFace(null)
      hero.root.visible=true
      hero.root.scale.setScalar(this.hero?.scale||1)
      this.skis(hero,this.hero?.skis!==false)
    }
    world.cut=null
    this.acting=this.plan=this.figures=this.made=this.kit=this.el=null
    this.ctx?.done?.()
    // Back to the panel: its first button takes the keyboard again.
    globalThis.document?.querySelector('#pop button')?.focus({preventScroll:true})
  }
  // Called by World.frame while a scene plays: pose, frame the shot, draw.
  frame(world,dt){
    const c=this.c??world.c,b=this.beat
    this.t+=dt;this.beatT+=dt
    if(this.beatT>Math.min(1.4,b.dur*.5))this.ui.next.classList.add('on')
    // A line that is spoken moves on by itself shortly after its last word.
    if(this.title>0&&(this.title-=dt)<=0)this.speak()
    const speech=this.ctx?.sound?.speech
    if(speech?.length)b.dur=Math.max(b.dur,speech.length)
    // Subtitles off: the words are hidden only while a voice says them, or is about to.
    if(this.ui.text)this.ui.text.hidden=this.ctx?.prefs?.subtitles===false&&(!!speech?.length||!!speech&&this.beatT<.6)
    if(speech?.over&&(this.rest+=dt)>.55){this.next();if(!this.plan)return true;return this.frame(world,0)}
    const speaker=this.title>0?null:this.figures.find(f=>f.id===b.who&&!f.extra)||null
    const beatT=speech?.length&&!speech.over?this.beatT%3.4:this.beatT
    const you=this.figures.find(f=>f.you)
    const toward=sceneListener(speaker,this.figures.find(f=>f.id===b.to),you,this.figures)
    const acting=this.acting??=new Acting(this.plan,this.lay,this.noMotion,this.c??world.c),now={beat:b,t:beatT,speaker,toward,figures:this.figures,sound:this.ctx?.sound,time:this.t}
    for(const f of this.figures){
      const r=f.rider,m=f.m,time=this.noMotion?0:this.t
      const phase=f.mark.x*.13+f.mark.d*.033
      acting.pose(f,hold(f.st,'stand',time+phase),time,dt,now)
      if(this.lay.room||this.plan.boots||m.pose==='sit'||m.pose==='down'){
        // Rider poses may restore binding meshes after a crash check.
        // The actor's skis remain off until the story panel returns.
        for(const p of r.parts)if(p.base.userData.ski)p.base.userData.ski.visible=false
        if(r.board)for(const o of r.boardBase.children)if(o.isMesh)o.visible=false
      }
      r.root.updateMatrixWorld(true)
      r.head.getWorldPosition(f.eye)
    }
    // A listener never targets themself. Characters away from the group
    // look toward their own companion; notes and radio get small reactions.
    for(const f of this.figures){
      let at=null
      if(f===speaker&&toward)at=toward.eye
      else if(f.away&&speaker?.away&&speaker!==f)at=speaker.eye
      else if(f.away)at=v3.set(c.center(f.mark.d-26),c.heightAt(c.center(f.mark.d-26),f.mark.d-26)+2,-(f.mark.d-26))
      else if(b.kind==='note'||b.kind==='text'){
        at=f.you?v3.copy(f.eye).add(v2.set(-sin(f.mark.yaw)*.6,-.9,-cos(f.mark.yaw)*.6)):you?.eye
      }else if(speaker&&!speaker.away&&f!==speaker)at=speaker.eye
      else if(you&&!f.you)at=you.eye
      else if(!speaker)at=v3.copy(f.eye).add(v2.set(-sin(f.mark.yaw+.26),-.08,-cos(f.mark.yaw+.26)))
      acting.look(f,at,dt,now)
    }
    this.shoot(world,speaker,toward,you,dt)
    const cam=world.camera
    // The snow, trees and sun are kept for where the camera is looking.
    const focus=Math.min(-cam.position.z,this.aimD??Infinity)-12
    world.wind=(world.wind||0)+dt
    world.field.update(focus)
    world.scenery.update(focus,true,world.wind,world.quality)
    world.sky.update(world.time+this.t,this.r,false)
    world.lift.update(world.time+this.t,focus,world.wind,this.lay)
    const snow=world.snowFX
    if(this.lay.room)world.snowFX=false
    world.present(dt,false,this.r,false)
    world.snowFX=snow
    return true
  }
  screenBounds(){
    if(this.bounds)return this.bounds
    if(!this.el)return {left:-.91,right:.91,top:.77,bottom:-.73}
    const root=this.el.getBoundingClientRect()
    if(root.width<2||root.height<2)return {left:-.91,right:.91,top:.77,bottom:-.73}
    const {line,card}=this.ui,top=this.bar?.offsetHeight||44
    const cue=line.hidden?root.height-top:line.getBoundingClientRect().top-root.top
    let note=null
    if(card.hidden){
      card.style.removeProperty('top');card.style.removeProperty('bottom');card.style.removeProperty('transform')
    }else{
      const side=root.width>=root.height
      if(!side){
        // On a phone the note is readable without covering the actor's
        // face in the middle of the portrait. The same card text/DOM stays.
        card.style.top='auto';card.style.bottom=Math.max(18,top*.37)+'px'
        card.style.transform='translateX(-50%)'
      }else{
        card.style.removeProperty('top');card.style.removeProperty('bottom');card.style.removeProperty('transform')
      }
      const r=card.getBoundingClientRect();note={side,left:r.left-root.left,top:r.top-root.top}
    }
    return this.bounds=sceneSubtitles(root.width,root.height,top,cue,note)
  }
  // The camera for this line. Shots are built from where the heads are, so
  // a child is filmed from a child's height and a crouch from a crouch.
  shoot(world,S,L,Y,dt){
    const cam=world.camera,c=this.c??world.c,lay=this.lay,b=this.beat
    const k=b.move&&!this.noMotion?smooth(0,1,clamp(this.beatT/b.dur)):0
    const view=v1.set(lay.view[0],0,-lay.view[1]).normalize(),side=v2.set(-view.z,0,view.x)
    const group=this.figures.filter(f=>!f.away&&!f.extra)
    const C=new T.Vector3()
    for(const f of group)C.add(f.eye)
    C.multiplyScalar(1/Math.max(1,group.length))
    let shot=b.shot
    if(S?.away)shot='away'
    if(!S&&['close','ots','two','up'].includes(shot))shot='listen'
    if(['listen','card','down'].includes(shot)&&!Y)shot='wide'
    // Somebody lying down is filmed from the side, never from inside the group.
    if(Y?.m.pose==='down'&&(shot==='card'||shot==='listen'))shot='down'
    if((shot==='two'||shot==='ots')&&(!L||L===S))shot='close'
    if(shot==='up'&&!Y)shot='close'
    const pos=new T.Vector3(),aim=new T.Vector3()
    let fov=46
    // Which side of a pair is open to the wide camera, so nobody stands in front of the lens.
    const open=(a,bb)=>{
      const n=new T.Vector3(-(bb.z-a.z),0,bb.x-a.x).normalize()
      return n.dot(view)>0?n.negate():n
    }
    if(shot==='wide'||shot==='vista'){
      const n=group.length,far=shot==='vista'
      const D=far?30-6*k:7+1.6*n-.9*k,H=far?11:1.9+.35*n
      pos.copy(C).addScaledVector(view,-D).addScaledVector(side,(k-.5)*(far?4:2.4))
      pos.y=C.y+H
      aim.copy(C).addScaledVector(view,far?26:0)
      aim.y=far?C.y-3:C.y-.35
      fov=far?58:lay.room?60:48
    }else if(shot==='close'||shot==='listen'||shot==='card'){
      const F=shot==='close'?S:Y,T2=shot==='close'?(L||Y):(S&&!S.away?S:null)
      const to=T2?v3.copy(T2.eye).sub(F.eye).setY(0):v3.copy(C).sub(F.eye).setY(0)
      if(to.lengthSq()<.01)to.copy(view).negate()
      to.normalize()
      const n=open(F.eye,F.eye.clone().add(to))
      const dir=to.clone().multiplyScalar(cos(.5)).addScaledVector(n,sin(.5))
      const dist=(2.25-.45*k)*Math.sqrt(F.size)
      pos.copy(F.eye).addScaledVector(dir,dist)
      pos.y=F.eye.y-.03
      aim.copy(F.eye)
      aim.y-=.07*F.size
      fov=34
    }else if(shot==='ots'){
      const away=v3.copy(L.eye).sub(S.eye).setY(0).normalize()
      const n=open(S.eye,L.eye)
      pos.copy(L.eye).addScaledVector(away,.72).addScaledVector(n,.42)
      pos.y=L.eye.y+.1
      aim.copy(S.eye).addScaledVector(n,-.12)
      aim.y-=.06
      fov=40-4*k
    }else if(shot==='two'){
      const mid=v3.copy(S.eye).add(L.eye).multiplyScalar(.5),gap=S.eye.distanceTo(L.eye)
      const n=open(S.eye,L.eye)
      pos.copy(mid).addScaledVector(n,2.4+gap*.9+.4*(1-k)).addScaledVector(v2.set(S.eye.x-L.eye.x,0,S.eye.z-L.eye.z).normalize(),(k-.5)*.5)
      pos.y=mid.y+.12
      aim.copy(mid)
      aim.y-=.12
      fov=44
    }else if(shot==='up'){
      // From beside the one on the ground, up at whoever is over them.
      const n=open(Y.eye,S.eye)
      pos.copy(Y.eye).addScaledVector(n,.75)
      pos.y=Y.eye.y+.12
      aim.copy(S.eye)
      fov=50
    }else if(shot==='down'){
      // Low and to the side: the one lying in the snow and whoever kneels by them.
      const by=S&&S.eye.distanceTo(Y.eye)<2.2?S:this.figures.find(f=>f.m.near)||null
      const mid=by?v3.copy(Y.eye).lerp(by.eye,.4):v3.copy(Y.eye)
      const n=by?open(Y.eye,by.eye):view.clone().negate()
      pos.copy(mid).addScaledVector(n,2.3-.3*k)
      pos.y=mid.y+.7
      aim.copy(mid)
      fov=44
    }else if(shot==='away'){
      const there=this.figures.filter(f=>f.away),M=new T.Vector3()
      for(const f of there)M.add(f.eye)
      M.multiplyScalar(1/Math.max(1,there.length))
      const mv=there[0]?.mark.view||lay.view
      pos.set(M.x-mv[0]*(5.2-.8*k),M.y+.6,M.z+mv[1]*(5.2-.8*k))
      aim.copy(M)
      aim.y-=.25
      fov=40
    }else{
      // The run itself: down it from the top, up it from anywhere else.
      // "empty" holds on the corner nobody comes round.
      const top=this.plan.place.spot==='top',d0=lay.home.d
      const d1=shot==='lip'?d0-34:top?d0+55:d0-(shot==='empty'?120:70)
      aim.set(c.center(d1),c.heightAt(c.center(d1),d1)+(shot==='empty'?2:1.2),-d1)
      const back=v3.copy(aim).sub(C).setY(0).normalize()
      pos.copy(C).addScaledVector(back,shot==='empty'?2.5+3*k:-1.4+1.4*k)
      // Above the heads, so nobody's helmet fills the bottom of the frame.
      pos.y=C.y+(shot==='empty'?-.2:1.5)
      fov=shot==='empty'?36:44
    }
    const faces=shot==='wide'?group:
      shot==='close'||shot==='up'||shot==='ots'?[S].filter(Boolean):
      shot==='two'?[S,L].filter(Boolean):shot==='away'?this.figures.filter(f=>f.away):
      shot==='down'?[Y,S].filter((f,i)=>f&&(i===0||!f.away&&f.eye.distanceTo(Y.eye)<3)):
      shot==='listen'||shot==='card'?[Y].filter(Boolean):[]
    // Establishing shots keep their intended empty slope, while people
    // shots first check real sight lines. Keep the chosen side for this
    // whole beat so a breathing actor does not make the camera hunt.
    const blocked=this.blockers||[],rect=this.screenBounds(),lead=faces[0]?.eye
    if(lead){
      if(!this.framing)this.framing=sceneView(c,pos,faces,blocked,this.figures)
      const {angle,lift}=this.framing,ox=pos.x-lead.x,oz=pos.z-lead.z,a=cos(angle),s=sin(angle)
      pos.x=lead.x+ox*a+oz*s;pos.z=lead.z+oz*a-ox*s;pos.y+=lift
    }
    pos.y=Math.max(pos.y,c.heightAt(pos.x,-pos.z)+.35)
    if(lay.room){
      // Inside the walls and under the ceiling.
      const {w,front,back,h}=roomSize
      pos.x=clamp(pos.x,lay.home.x-w/2+.25,lay.home.x+w/2-.25)
      pos.z=clamp(pos.z,-lay.home.d-back+.75,-lay.home.d+front-.2)
      pos.y=Math.min(pos.y,lay.floor+h-.35)
    }
    cam.position.copy(pos)
    cam.up.set(0,1,0)
    cam.lookAt(aim)
    // Framed by width: a portrait phone sees as much across as a landscape one.
    const a=cam.aspect||1.6,h=fov*PI/180*1.16
    cam.fov=clamp(2*Math.atan(tan(h/2)/Math.max(a,.5))*180/PI,fov*.8,74)
    if(faces.length)withinScreen(cam,faces,rect,aim,lead)
    else if(quiet.has(shot)){
      // The insert is about the terrain. If somebody's cut-off head
      // would land in the subtitle strip, lift both eye and aim slightly
      // so the same distant slope stays in view without that stray face.
      if(this.insertRise===undefined){
        this.insertRise=0
        cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
        for(const f of group){
          cameraProject.copy(f.eye).project(cam)
          if(Math.abs(cameraProject.x)>1.05||cameraProject.y< -1.13||cameraProject.y>rect.bottom+.10||Math.abs(cameraProject.z)>1)continue
          const depth=cam.position.distanceTo(f.eye),rise=(cameraProject.y+1.24)*depth*tan(cam.fov*PI/360)
          this.insertRise=Math.max(this.insertRise,clamp(rise,0,.88))
        }
      }
      pos.y+=this.insertRise;aim.y+=this.insertRise
      cam.position.copy(pos);cam.lookAt(aim)
    }
    const prior=this.shotPose??={pos:new T.Vector3(),orientation:new T.Quaternion(),fov:0,kind:''}
    const blendClear=t=>{
      cameraProject.copy(prior.pos).lerp(pos,t)
      if(!clearSceneRay(c,cameraProject,lead,blocked,this.figures,faces[0]))return false
      q2.slerpQuaternions(prior.orientation,cam.quaternion,t).invert()
      screenRight.copy(lead).sub(cameraProject).applyQuaternion(q2)
      const depth=-screenRight.z,k=tan((prior.fov+(cam.fov-prior.fov)*t)*PI/360)*depth
      if(k<=.02)return false
      const x=screenRight.x/(k*cam.aspect),y=screenRight.y/k,pad=.10/k
      return x>rect.left+pad&&x<rect.right-pad&&y>rect.bottom+pad&&y<rect.top-pad
    }
    if(this.transition===undefined){
      this.transition=null
      // Short camera matches are softened. Establishing shots and a remote
      // cut are still cuts, and an attempted blend through a person,
      // building or bank is rejected rather than traversed.
      if(!this.noMotion&&lead&&prior.kind&&!quiet.has(prior.kind)&&shot!=='away'&&prior.kind!=='away'&&
        prior.pos.distanceTo(pos)<4.25&&prior.orientation.angleTo(cam.quaternion)<1.02&&
        [0,.25,.50,.75].every(blendClear)){
        this.transition={pos:prior.pos.clone(),orientation:prior.orientation.clone(),fov:prior.fov}
      }
    }
    if(this.transition&&this.beatT<.46){
      const t=smooth(0,1,this.beatT/.46),tr=this.transition
      cam.position.lerpVectors(tr.pos,pos,t)
      cam.quaternion.slerpQuaternions(tr.orientation,cam.quaternion,t)
      cam.fov=tr.fov+(cam.fov-tr.fov)*t
      if(lead&&!clearSceneRay(c,cam.position,lead,blocked,this.figures,faces[0])){
        cam.position.copy(pos);cam.lookAt(aim)
      }
    }
    this.aimD=-aim.z
    prior.pos.copy(cam.position);prior.orientation.copy(cam.quaternion);prior.fov=cam.fov;prior.kind=shot
  }
}
