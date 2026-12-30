// AlpineWorld television. Original session-only pictures of the local rider, not another
// simulation. The five-number best/ghost saves cannot reconstruct a flip, fall or grab.
// Keep real simulation timestamps, including the endpoints. Long stationary/wandering
// runs thin every other old sample instead of growing indefinitely or losing the start.
import {skiEdit,filmShot,lenses} from './ski-film.js'
import {liftVolumes} from './film-clearance.js'
const poseFields='time x d y ground yaw pitch bank speed edge turn lean tuck brake wedge vy air jump land bump gaze wobble down skid spin flip flipVelocity spinVelocity edgeRate press terrainLoad launch takeoff pumping grab sink slip ice soft wet rough load off carve slide length'.split(' ')
const tags='board contact switch ended axis flipDir grabKind downSide'.split(' ')
const width=poseFields.length+tags.length
const mix=(a,b,t)=>a+(b-a)*t,cut=(v,a,b)=>Math.max(a,Math.min(b,v))
// A fall by value, all of it: crash.js pose() and low(), stance.js and the loose skis in rider.js read a good deal more of it
// than its phase (the grab, how far round it has come, each boot's rise, whether a ski is still held on the boot). Every field
// is a number or a flag, but for the two boots' rise and the skis.
const copyCrash=c=>c&&({...c,rise:c.rise&&[...c.rise],gear:c.gear.map(g=>({...g}))})
// What of it the figure is posed from that moves all the time: eased from one sample to the next.
const eased='t stride roll age slid round step sway swing'.split(' ')
export function replayTape(limit=8192){
  const block=128
  let chunks=[],extras=[],count=0,interval=.05,next=0,last=-1,sealed=false
  const row=i=>chunks[Math.floor(i/block)],at=i=>(i%block)*width,stamp=i=>row(i)[at(i)]
  function sample(r,force=false,work=null){
    if(sealed||!r||!Number.isFinite(r.time)||r.time<0||r.time<=last||(!force&&r.time+1e-7<next))return
    if(count>=limit){
      const n=count>>1
      for(let i=1;i<n;i++){const a=i*2;row(i).set(row(a).subarray(at(a),at(a)+width),at(i));extras[i]=extras[a]}
      count=n;extras.length=n;chunks.length=Math.ceil(n/block);interval*=2
    }
    const i=count++,k=at(i),a=chunks[Math.floor(i/block)]??=new Float32Array(block*width)
    for(let j=0;j<poseFields.length;j++)a[k+j]=Number.isFinite(r[poseFields[j]])?r[poseFields[j]]:0
    for(let j=0;j<tags.length;j++)a[k+poseFields.length+j]=Number(r[tags[j]])||0
    if(r.crash||r.grind||work?.kind==='rescue')extras[i]={crash:copyCrash(r.crash),grind:r.grind&&{bal:r.grind.bal,press:r.grind.press},phase:work?.phase,wait:work?.wait}
    last=r.time;next=last+interval
  }
  function pose(t,o={}){
    if(!count)return null
    let lo=0,hi=count-1
    while(lo<hi){const m=lo+hi+1>>1;if(stamp(m)<=t)lo=m;else hi=m-1}
    const j=Math.min(lo+1,count-1),a=row(lo),b=row(j),ka=at(lo),kb=at(j),dt=b[kb]-a[ka],u=dt>0?cut((t-a[ka])/dt,0,1):0
    for(let k=0;k<poseFields.length;k++)o[poseFields[k]]=mix(a[ka+k],b[kb+k],u)
    for(let k=0;k<tags.length;k++)o[tags[k]]=a[ka+poseFields.length+k]
    // Rotations reset at contact. Interpolating from a full flip/spin down to zero
    // makes the athlete run it backwards in mid-air in the last frame.
    const land=!o.contact&&b[kb+poseFields.length+1]
    if(land){for(const name of ['flip','spin']){const k=poseFields.indexOf(name);o[name]=a[ka+k]+(o[name+'Velocity']||0)*u*dt}}
    const e=extras[lo],f=extras[j]
    o.crash=e?.crash||null;o.grind=e?.grind||null
    if(e?.crash&&e.crash.kind===f?.crash?.kind&&e.crash.phase===f.crash.phase){
      const c=Object.assign(o._crash??={},e.crash),a=e.crash,b=f.crash
      for(const key of eased)c[key]=mix(a[key]||0,b[key]||0,u)
      if(a.rise&&b.rise)c.rise=[mix(a.rise[0],b.rise[0],u),mix(a.rise[1],b.rise[1],u)]
      o.crash=c
    }
    o.replayPhase=e?.phase;o.replayWait=e?.wait
    return o
  }
  return {sample,seal(r,work){sample(r,true,work);sealed=count>=2&&last>0;return sealed},pose,
    get ready(){return sealed},get length(){return count},get duration(){return count?stamp(count-1):0},get bytes(){return chunks.length*block*width*4}}
}
const views=['Piste side','Aerial','Finish camera']
export const replaySpeed=r=>!r.contact||r.crash&&['fall','roll','slide'].includes(r.crash.phase)||r.down>.7&&!r.crash?.phase?.match(/walk|wait|rest/)?0.45:1
export function replayShot(c,r,selected,aspect,endD=c.length){
  // The open mountain answers for the piste under the rider of the film.
  c.follow?.(r)
  // Fixed camera boxes on successive corners, a travelling helicopter and a long
  // lens looking back uphill. In director mode the finish camera has the last word.
  const seg=Math.max(0,Math.floor(r.d/45)),left=seg%2?-1:1,near=Math.abs(r.d-endD)<48
  const which=selected<0?(near?2:Math.floor(r.time/7)%3===1?1:0):selected
  let d,x,h,fov
  if(which===0){d=(seg+.58)*45;x=c.center(d)+left*Math.min(c.half(d)*.8,10);h=2.65;fov=27}
  else if(which===1){d=r.d-9;x=r.x+11;h=14;fov=39}
  else{d=near?endD+7:Math.min(endD+7,(seg+1)*45+13);x=c.center(d)-Math.min(8,c.half(d)*.7);h=2.2;fov=18}
  const ax=r.x,ay=r.y+.95,ad=r.d
  let y=Math.max(c.heightAt(x,d)+h,which===1?ay+11:-Infinity)
  // Check the whole sight line against terrain and nearby listed trees/structures.
  // Keep athlete visible even in the dip immediately behind a lip.
  for(let i=0;i<12;i++){const u=i/12;y=Math.max(y,(c.heightAt(mix(x,ax,u),mix(d,ad,u))+.38-ay*u)/(1-u))}
  const span=ad-d,side=ax-x,dd=span*span+side*side||1,items=c.solids?.view||c.trees||[],reach=(items.reach||12)+1
  let lo=0,hi=items.length
  while(lo<hi){const m=lo+hi>>1;if(items[m].d<Math.min(d,ad)-reach)lo=m+1;else hi=m}
  for(let i=lo;i<items.length&&items[i].d<=Math.max(d,ad)+reach;i++){
    const p=items[i],u=cut(((p.x-x)*side+(p.d-d)*span)/dd,0,1)
    if(u>=.94||Math.hypot(p.x-x-side*u,p.d-d-span*u)>(p.r||1)+.3)continue
    y=Math.max(y,(c.heightAt(p.x,p.d)+(p.h||2)+.5-ay*u)/(1-u))
  }
  const range=Math.hypot(x-ax,d-ad,y-ay)
  // A passing athlete close to a camera must still fit in view, including gear.
  fov=cut(Math.max(fov,2*Math.atan2(aspect<.85?3.1:2.45,Math.max(.1,range))*180/Math.PI),16,88)
  return {x,y,z:-d,ax,ay,az:-ad,fov,which}
}
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
export function createReplay(){
  let tape=null,course=null,start=0,live=null,box=null,button=null,prior=null,wasY=false,lastButton=null
  const out={},state={time:0,paused:false,selected:-1,speed:1},pressed=new Set()
  const completed=()=>live.edit?state.clock>=live.edit.duration:state.time>=tape.duration
  const cameraFor=(r)=>{
    const {world:w,edit}=live
    if(edit)return filmShot(course,r,edit.shotAt(state.clock),w.camera.aspect,state.clock,live.volumes,w.calm,state.selected)
    return replayShot(course,r,state.selected,w.camera.aspect,tape.endD)
  }
  const toggle=()=>{if(completed()){state.clock=0;state.time=live.edit?.start||0;state.paused=false}else state.paused=!state.paused;decorate()}
  const nextCamera=()=>{state.selected=state.selected===(live.edit?3:2)?-1:state.selected+1;decorate()}
  const y=()=>{try{return Array.from(navigator.getGamepads?.()||[]).filter(Boolean)}catch{return []}}
  const pad=()=>y()[live?.seatIndex||0]
  function decorate(){
    if(!box)return
    box.querySelector('[data-rp="pause"]').textContent=completed()?'Play again':state.paused?'Play':'Pause'
    box.querySelector('[data-rp="pause"]').setAttribute('aria-pressed',String(state.paused))
    const shot=box.querySelector('b'),pose=tape.pose(state.time,out)
    const which=state.which??cameraFor(pose).which
    shot.textContent=(state.selected<0?'Director · ':'')+(live.edit?lenses:views)[which]
    box.querySelector('output').textContent=clock(live.edit?state.clock:state.time)+' / '+clock(live.edit?.duration??tape.duration)+(state.paused?' · Paused':state.speed<.995?' · Slow motion':'')
    box.querySelector('progress').value=live.edit?state.clock:state.time
  }
  function end(){
    if(!box)return false
    const {world:w}=live
    box.close?.();box.remove();box=null
    document.body.classList.remove('watching-replay')
    // All camera state, including up, chase springs and projection, belonged to
    // the private picture. Put the shared scene back at its actual live pose.
    for(const [node,visible] of prior.hidden)node.visible=visible
    if(course.open&&w.c===course){w.scenery.forest.camera=w.camera;if(live.rider)course.follow?.(live.rider)}
    const crowd=w.lift.chairs.crowd;crowd.puff=prior.puff;crowd.spray=prior.spray
    if(w.fx?.tracks)w.fx.tracks.scale=prior.trackScale
    if(w.c===course&&!w.renderer.getContext().isContextLost()&&live.rider&&w.mode==='ride'){
      const cam=w.camera
      // Reuse the picture's camera on the restoration pass too. Never disturb the original lens.
      const restore=Object.create(w);restore.camera=cam.clone();restore.snowFX=false;restore.rig=null
      restore.present=()=>{w.renderer.render(w.scene,cam)}
      restore.frame(0,live.rider,true)
      crowd.puff=prior.puff;crowd.spray=prior.spray
    }
    if(lastButton?.isConnected)lastButton.focus({preventScroll:true})
    box=live=prior=lastButton=null
    return true
  }
  function begin(w,here,reset,seatIndex=0,rider=null,film=false){
    if(!tape?.ready||here!==course||w.c!==course||w.cut||box)return false
    // Share loaded geometry/materials, not the gameplay camera, snow effects,
    // timer, rider state or chase springs. No new scene or renderer is built.
    const picture=Object.assign(Object.create(w),{camera:w.camera.clone(),mode:'ride',cameraMode:'wide',
      time:start,anim:0,rig:null,shade:null,cut:null,vrView:false,snowFX:false})
    const hidden=[]
    for(const node of [w.fx?.root,w.shade?.root,w.partnerModel?.root,...Array.from(w.others?.values?.()||[],o=>o.root)])if(node){hidden.push([node,node.visible]);node.visible=false}
    const crowd=w.lift.chairs.crowd
    const edit=film?skiEdit(tape):null
    live={world:w,picture,reset,seatIndex,rider,edit,volumes:edit?liftVolumes(w):null};prior={hidden,puff:crowd.puff,spray:crowd.spray,trackScale:w.fx?.tracks?.scale}
    // The open mountain draws its near trees for one camera: the film's, while it runs.
    if(course.open)w.scenery.forest.camera=picture.camera
    lastButton=document.activeElement
    state.time=edit?.start||0;state.clock=0;state.which=null;state.selected=-1;state.paused=false;state.speed=1;state.sig=null;state.image=null
    box=document.createElement('dialog');box.className='aw-replay';box.setAttribute('aria-label',edit?'Ski film':'Watch it again')
    box.innerHTML='<div class="rp-bug"><span>ALPINEWORLD / REPLAY</span><b></b></div><div class="rp-desk"><strong></strong><output></output><progress aria-label="Replay progress"></progress><nav aria-label="Replay controls"><button data-rp="pause" title="Space or A"></button><button data-rp="next" title="C or right bumper">Next camera</button><button data-rp="exit" title="Escape or B">Leave replay</button></nav></div>'
    if(edit)box.querySelector('.rp-bug span').textContent='ALPINEWORLD / SKI FILM'
    box.querySelector('strong').textContent=here.m.name+' · '+here.name;box.querySelector('progress').max=edit?.duration??tape.duration
    box.onclick=e=>{const k=e.target.closest('button')?.dataset.rp;if(k==='pause')toggle();if(k==='next')nextCamera();if(k==='exit')leave()}
    function leave(){end();reset()}
    box.oncancel=e=>{e.preventDefault();leave()}
    box.onkeydown=e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return
      if(e.code==='Space'&&e.target.closest('button')?.dataset.rp!=='pause')return
      const act={Escape:leave,KeyC:nextCamera,ArrowRight:nextCamera,KeyP:toggle,Space:toggle}[e.code]
      if(act){e.stopPropagation();e.preventDefault();if(!e.repeat)act()}
    }
    pressed.clear();for(const [i,b] of (pad()?.buttons||[]).entries())if(b.pressed)pressed.add(i)
    document.body.append(box);document.body.classList.add('watching-replay')
    if(box.showModal)box.showModal();else box.setAttribute('open','');box.querySelector('button').focus();decorate()
    return true
  }
  function render(dt){
    if(!box)return false
    const buttons=pad()?.buttons||[]
    for(const i of [0,9,5,3,1]){
      if(!buttons[i]?.pressed){pressed.delete(i);continue}
      if(pressed.has(i))continue
      pressed.add(i)
      if(i===1){const reset=live.reset;end();reset();return true}
      if(i===0||i===9)toggle();else nextCamera()
    }
    const w=live.world,r=tape.pose(state.time,out)
    const edit=live.edit,old=state.time
    if(edit){
      if(!state.paused){state.clock=Math.min(edit.duration,state.clock+Math.max(0,dt));state.time=edit.sourceAt(state.clock);if(completed())state.paused=true}
      state.speed=dt>0&&!state.paused?(state.time-old)/dt:1
    }else{
      state.speed=replaySpeed(r)
      if(!state.paused){state.time=Math.min(tape.duration,state.time+dt*state.speed);if(completed())state.paused=true}
    }
    tape.pose(state.time,r)
    const aim=cameraFor(r);state.which=aim.which
    // Render through the same rider, clothing, park and work models. Only the final
    // lens is replaced. There is no call to physics, gameplay events or persistence.
    const image=[state.time,state.selected,w.width,w.height,w.rung].join('/')
    if(image!==state.image){
      state.image=image
      const picture=live.picture,cam=picture.camera,crew=w.work?.run,gap=state.paused?0:dt*state.speed
      cam.aspect=w.camera.aspect
      picture.time=start+state.time-gap
      // The work view may place a snowcat or rescue sled instead of the skier.
      // Its renderer can read a historical phase without modifying the actual shift.
      if(crew?.kind==='rescue'&&r.replayPhase){const local=Object.create(crew);local.phase=r.replayPhase;local.wait=r.replayWait;w.work.run=local}
      picture.present=()=>{cam.position.set(aim.x,aim.y,aim.z);cam.up.set(0,1,0);cam.lookAt(aim.ax,aim.ay,aim.az);cam.fov=aim.fov;cam.updateProjectionMatrix();w.renderer.render(w.scene,cam)}
      try{picture.frame(gap,r,state.paused)}finally{if(crew&&w.work)w.work.run=crew}
    }
    const sig=[Math.floor(edit?state.clock:state.time),state.paused,state.selected,aim.which,state.speed<.995].join('/')
    if(sig!==state.sig){state.sig=sig;decorate()}
    return true
  }
  return {get active(){return !!box},get tape(){return tape},get time(){return state.time},
    start(w,c,r,work){end();course=c;tape=replayTape();start=w.time;tape.sample(r,true,work);button=null},
    sample(r,work){tape?.sample(r,false,work)},
    finish(r,work){if(tape&&!tape.ready){tape.seal(r,work);tape.endD=r.d}},
    offer(host,here){
      if(!host||here!==course||!tape?.ready||host.querySelector('[data-do="watch-replay"]'))return
      const b=document.createElement('button');b.type='button';b.dataset.do='watch-replay';b.className='glass rp-watch';b.title='Watch it again (V or controller Y)';b.setAttribute('aria-keyshortcuts','V');b.textContent='Watch it again'
      const film=document.createElement('button');film.type='button';film.dataset.do='ski-film';film.className='glass rp-watch';film.textContent='Ski film'
      film.title='Play the best 20 seconds (or the whole ride if shorter)'
      host.append(b,film);button=b
    },
    openButton(){if(button?.isConnected&&!button.closest('[inert]')&&button.offsetWidth>0)button.click()},
    padOpen(seatIndex=0){
      if(!button?.isConnected)return
      const now=!!y()[seatIndex]?.buttons?.[3]?.pressed
      if(now&&!wasY)this.openButton()
      wasY=now
    },
    pause(){if(box){state.paused=true;decorate()}},end,begin,render}
}
