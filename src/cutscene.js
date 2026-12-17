// A small director for the story's conversations. It stands the people of a
// scene on the mountain that is already loaded, cuts between a few camera
// set-ups while they talk, and puts each line under the picture with the
// speaker's name. Tap, click, Space or a pad's A moves on; Skip ends it.
// Everything it makes is thrown away when the scene ends. scenes.js decides
// who is there and which shot each line gets.
import * as T from 'three'
import {Rider} from './rider.js'
import {Parts,put,group,disposeTree} from './mesh.js'
import {spawn} from './physics.js'
import {rungs} from './governor.js'
import {clamp,smooth,damp} from './trails.js'
import {stage,block,choose,portrait,dress} from './scenes.js'
const {sin,cos,atan2,hypot,tan,PI}=Math
// Scratch, so a frame allocates nothing.
const v1=new T.Vector3(),v2=new T.Vector3(),v3=new T.Vector3(),q1=new T.Quaternion(),q2=new T.Quaternion(),e1=new T.Euler(),ahead=new T.Vector3(0,0,-1)
const wrap=a=>atan2(sin(a),cos(a))
// What a standing person's head and hat add on top of the rider mesh: a
// knitted hat over the helmet, a ponytail, a moustache. Built at the
// origin of the head bone, so they turn with it.
function trim(w){
  const b=new Parts()
  if(w.hat)b.oval(w.hat,0,.062,.004,.128,.088,.14,0,0,0,10).oval(w.hat,0,.158,.012,.042,.04,.042,0,0,0,8)
  if(w.tail)b.oval(w.hair,0,-.04,.142,.038,.085,.036,.45,0,0,8)
  if(w.moustache)b.block(w.hair,0,-.051,-.101,.052,.013,.014,.005)
  return b.parts.length?b.geo():null
}
// On the back: a patrol cross, or a shovel strapped to the pack.
function back(w){
  const b=new Parts()
  if(w.cross)b.block('#f4f6f8',0,.3,.302,.12,.034,.012).block('#f4f6f8',0,.3,.302,.034,.12,.012)
  if(w.carry==='shovel')b.block('#c9ced3',.06,.43,.31,.15,.19,.02,.01).bar('#2a2f36',.012,[.06,.53,.31],[.06,.78,.29])
  return b.parts.length?b.geo():null
}
// Things a scene needs beside the people: the rescue sled, crutches.
function props(list,c,lay){
  const b=new Parts(),{home,view,marks}=lay
  if(list.includes('sled')){
    // Beside the group, clear of everybody, pointing down the hill.
    const spots=[2.6,-2.6,3.6,-3.6].map(k=>[home.x+view[1]*k+view[0]*.6,home.d-view[0]*k+view[1]*.6])
    const [x,d]=spots.find(([x,d])=>marks.every(m=>Math.hypot(m.x-x,m.d-d)>1.9))||spots[0]
    const y=c.heightAt(x,d),[gx,gd]=lay.fall,yaw=Math.hypot(gx,gd)>.02?atan2(gx,-gd):0
    const s=new Parts()
    s.block('#e8481c',0,.16,0,.64,.26,2.05,.1).block('#1d2b38',0,.3,0,.68,.04,2.1).block('#f2f4f6',0,.31,.2,.5,.02,1.2)
    for(const k of [-1,1])s.bar('#2a2f36',.018,[k*.28,.3,-1.02],[k*.3,.85,-1.75])
    b.add(s.geo(),null,x,y,-d,0,yaw)
  }
  if(list.includes('crutches')){
    for(const k of [-.5,.5])b.bar('#9aa6b2',.016,[home.x+.4,c.heightAt(home.x+.4,home.d+k)+.02,-(home.d+k)],[home.x+.9,c.heightAt(home.x,home.d)+1.15,-(home.d+k*.8)])
  }
  return b.parts.length?b.geo():null
}
// A standing pose is the rider's own idle; the others are a held rider
// state, so they follow whatever rider.js does with a crouch or a fall.
function hold(st,pose,time){
  st.time=time;st.speed=0;st.contact=true;st.d=0;st.tuck=0;st.land=0;st.brake=0;st.down=0;st.wobble=0;st.bump=0;st.terrainLoad=0
  if(pose==='crouch'){st.land=1;st.bump=1;st.terrainLoad=1;st.tuck=.1}
  else if(pose==='sit'){st.land=1;st.tuck=.85;st.brake=.4}
  else if(pose==='lean')st.tuck=.3
  else if(pose==='down'){st.down=.6;st.downSide=1}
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
    const can=choose(v,{prefs,session,held:this.held,again:true})==='scene'&&!!world?.c&&!!world.rider
    const plan=can?stage(v,{loaded:{n:world.c.mountain,r:world.c.route},detail:rungs[world.rung]?.detail??1}):null
    // The panel offers "Watch the scene" only where one can play.
    globalThis.document?.documentElement.classList.toggle('scenes',!!plan&&!plan.fallback)
    if(!plan||plan.fallback||choose(v,{prefs,session,again,seen:this.seen})!=='scene')return false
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
    const world=this.world=ctx.world,c=world.c,lay=block(c,plan)
    this.ctx=ctx;this.plan=plan;this.lay=lay;this.t=0;this.i=-1;this.beatT=0
    this.figures=[];this.made=[]
    const detail=plan.detail,fine=detail>=2?1:0
    const add=(m,mark,own)=>{
      const st=hold(spawn(c,own.board),m.pose||'stand',0)
      const f={id:m.id,m,mark,rider:own,st,eye:new T.Vector3(mark.x,mark.y+eyeOf(m.pose)*(m.size||1),-mark.d),gaze:null,shift:0,size:m.size||1}
      own.root.scale.setScalar(f.size)
      own.root.position.set(mark.x,mark.y+.01,-mark.d)
      // Skis stay on, level with the ground under them; lying down takes them off.
      const fx=-sin(mark.yaw)*.8,fd=cos(mark.yaw)*.8
      const pitch=atan2(c.heightAt(mark.x+fx,mark.d+fd)-c.heightAt(mark.x-fx,mark.d-fd),1.6)
      own.root.rotation.set(m.pose==='sit'||m.pose==='down'?0:clamp(pitch,-.2,.2),mark.yaw,0,'YXZ')
      f.yaw=mark.yaw
      this.figures.push(f)
      return f
    }
    // The player is the world's own rider, borrowed and handed back.
    const hero=world.rider
    this.hero={scale:hero.root.scale.x,skis:this.skis(hero,true)}
    hero.firstPerson(false)
    for(const m of plan.cast){
      const mark=lay.marks.find(k=>k.id===m.id)
      if(!mark)continue
      if(m.you){
        const f=add(m,mark,hero)
        f.you=true
        if(m.pose==='sit'||m.pose==='down')this.skis(hero,false)
        continue
      }
      const r=new Rider(world.scene,false,m.look,world.assets.range)
      r.setDetail(fine)
      this.made.push(r)
      const w=dress(m.id),top=trim(w),pack=back(w)
      if(top)put(r.head,top,new T.MeshLambertMaterial({vertexColors:true})).castShadow=false
      if(pack)put(r.body,pack,new T.MeshLambertMaterial({vertexColors:true})).castShadow=false
      if(m.pose==='sit'||m.pose==='down')this.skis(r,false)
      add(m,mark,r).away=!!mark.away
    }
    for(const mark of lay.marks.filter(k=>k.extra)){
      const w=dress(mark.id+plan.id),r=new Rider(world.scene,false,w.look,world.assets.range)
      r.setDetail(0)
      this.made.push(r)
      add({id:mark.id,size:.86,pose:'stand'},mark,r).extra=true
    }
    const geo=props(plan.props,c,lay)
    this.kit=geo?put(group(world.scene),geo,new T.MeshLambertMaterial({vertexColors:true})).parent:null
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
    el.className='cut'+(p.detail<1?' lite':'')
    el.tabIndex=-1
    el.setAttribute('role','dialog')
    el.setAttribute('aria-label','Scene: '+p.title)
    el.innerHTML=`<i class="cut-bar"></i><i class="cut-bar low"></i><p class="cut-when">${p.when||''}</p>
      <div class="cut-line" aria-live="polite"><span class="cut-face"></span><p><b></b><small></small><span></span></p></div>
      <div class="cut-card" hidden><small></small><p></p></div>
      <button type="button" class="cut-skip">Skip</button><i class="cut-next" aria-hidden="true">›</i>`
    const at=s=>el.querySelector(s)
    this.ui={line:at('.cut-line'),face:at('.cut-face'),name:at('.cut-line b'),tag:at('.cut-line small'),text:at('.cut-line p span'),card:at('.cut-card'),
      cardTitle:at('.cut-card small'),cardText:at('.cut-card p'),next:at('.cut-next'),when:at('.cut-when')}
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
    if(this.i>=this.plan.beats.length-1){this.stop();return}
    this.i++;this.beatT=0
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
      u.face.innerHTML=portrait(b.who,40)
      u.name.textContent=b.name
      u.name.style.color=w.tint
      u.tag.textContent=b.kind==='voice'?(b.tag==='radio'?'on the radio':''):''
      u.text.textContent=b.text
    }
  }
  stop(){
    if(!this.plan)return
    const world=this.world
    globalThis.cancelAnimationFrame?.(this.raf)
    globalThis.removeEventListener?.('keydown',this.keys,true)
    this.el?.remove()
    globalThis.document?.body.classList.remove('cutting')
    for(const r of this.made||[])r.dispose()
    if(this.kit)disposeTree(this.kit)
    const hero=world.rider
    if(hero){
      hero.root.scale.setScalar(this.hero?.scale||1)
      this.skis(hero,this.hero?.skis!==false)
    }
    world.cut=null
    this.plan=this.figures=this.made=this.kit=this.el=null
    this.ctx?.done?.()
    // Back to the panel: its first button takes the keyboard again.
    globalThis.document?.querySelector('#pop button')?.focus({preventScroll:true})
  }
  // Called by World.frame while a scene plays: pose, frame the shot, draw.
  frame(world,dt){
    const c=world.c,b=this.beat
    this.t+=dt;this.beatT+=dt
    if(this.beatT>Math.min(1.4,b.dur*.5))this.ui.next.classList.add('on')
    const speaker=this.figures.find(f=>f.id===b.who&&!f.extra)||null
    const you=this.figures.find(f=>f.you)
    const toward=this.figures.find(f=>f.id===b.to)||you
    for(const f of this.figures){
      const r=f.rider,m=f.m
      // The one talking shifts their weight a little and turns toward who they talk to.
      const talking=f===speaker
      f.shift=damp(f.shift,talking?1:0,3,dt)
      const sway=.022*f.shift*sin(this.t*1.7+f.mark.x)
      const right=f.mark.yaw
      r.root.position.set(f.mark.x+cos(right)*sway,f.mark.y+.01,-f.mark.d-sin(right)*sway)
      if(m.pose==='stand'||!m.pose)r.pose(this.t+f.mark.d,null,'menu')
      else r.pose(this.t,hold(f.st,m.pose,this.t+f.mark.x),'ride')
      r.root.updateMatrixWorld(true)
      r.head.getWorldPosition(f.eye)
    }
    // Who each one looks at: the speaker at whoever they answer, the rest at the speaker.
    for(const f of this.figures){
      if(f.m.pose==='down')continue
      let at=null
      if(f.away)at=v3.set(c.center(f.mark.d-30),c.heightAt(c.center(f.mark.d-30),f.mark.d-30)+3,-(f.mark.d-30))
      else if(b.kind!=='say'&&b.kind!=='voice')at=f.you?v3.copy(f.eye).add(v2.set(-sin(f.mark.yaw)*.6,-.9,-cos(f.mark.yaw)*.6)):you?.eye
      else if(f===speaker)at=toward!==f?toward?.eye:you?.eye
      else at=speaker&&!speaker.away?speaker.eye:you&&!f.you?you.eye:null
      this.look(f,at,dt)
    }
    this.shoot(world,speaker,toward===speaker?you:toward,you,dt)
    const cam=world.camera
    // The snow, trees and sun are kept for where the camera is looking.
    const focus=Math.min(-cam.position.z,this.aimD??Infinity)-12
    world.wind=(world.wind||0)+dt
    world.field.update(focus)
    world.scenery.update(focus,true,world.wind,world.quality)
    world.sky.update(world.time+this.t,this.r,false)
    world.lift.update(world.time+this.t,focus,world.wind,this.lay)
    world.present(dt,false,this.r,false)
    return true
  }
  // Turn a head toward a point, within what a neck allows, eased.
  look(f,at,dt){
    const head=f.rider.head
    if(!head||!at)return
    const body=head.parent
    body.getWorldQuaternion(q1)
    v1.copy(ahead).applyQuaternion(q1)
    const chest=atan2(-v1.x,-v1.z)
    const dx=at.x-f.eye.x,dy=at.y-f.eye.y,dz=at.z-f.eye.z
    const want=chest+clamp(wrap(atan2(-dx,-dz)-chest),-1.15,1.15),pitch=clamp(atan2(dy,hypot(dx,dz)),-.6,.5)
    f.gaze??={yaw:want,pitch}
    f.gaze.yaw=f.gaze.yaw+wrap(want-f.gaze.yaw)*(1-Math.exp(-dt*7))
    f.gaze.pitch=damp(f.gaze.pitch,pitch,7,dt)
    q2.setFromEuler(e1.set(f.gaze.pitch,f.gaze.yaw,0,'YXZ'))
    head.quaternion.copy(q1.invert()).multiply(q2)
    head.updateMatrixWorld(true)
  }
  // The camera for this line. Shots are built from where the heads are, so
  // a child is filmed from a child's height and a crouch from a crouch.
  shoot(world,S,L,Y,dt){
    const cam=world.camera,c=world.c,lay=this.lay,b=this.beat
    const k=b.move?smooth(0,1,clamp(this.beatT/b.dur)):0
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
    if(shot==='two'&&(!L||L===S))shot='close'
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
      fov=far?58:48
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
    this.aimD=-aim.z
    // Never under the snow.
    pos.y=Math.max(pos.y,c.heightAt(pos.x,-pos.z)+.35)
    cam.position.copy(pos)
    cam.up.set(0,1,0)
    cam.lookAt(aim)
    // A note or a phone sits on the right of the picture: the people move to the left.
    if((b.kind==='note'||b.kind==='text')&&(cam.aspect||1.6)>1){
      v3.set(1,0,0).applyQuaternion(cam.quaternion)
      cam.lookAt(aim.addScaledVector(v3,pos.distanceTo(aim)*.3))
    }
    // Framed by width: a portrait phone sees as much across as a landscape one.
    const a=cam.aspect||1.6,h=fov*PI/180*1.16
    cam.fov=clamp(2*Math.atan(tan(h/2)/Math.max(a,.5))*180/PI,fov*.8,74)
  }
}
