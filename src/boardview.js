// The boarding moment at the bottom of a lift, drawn: the rider at the
// loading line, the hanger, chair or cabin coming, one button and a strip
// that shows the same thing as the picture. The timing is in boarding.js.
//
// The drag lift is boarded on its own line, at the bottom wheel. The chair
// and the gondola are boarded at a small station on the run-out below the
// finish, where a base station would stand; it is built for the boarding
// and taken away when the ride begins.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,group,put,Parts,disposeTree,PI} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'
import {chair,closeChair,closeRestraint,covers} from './chairlift.js'
import {gondola} from './scenery.js'
import {attendant,batch,person,flush} from './crowd-rig.js'
import {palette,SCHOOL} from './folk.js'
import {createBoarding} from './boarding.js'
import {cabinShell,cabinGlass,cabinPaint,closeGlass,liveries,trims} from './gondola-view.js'
import {stationForm,terminalForm,operatorForm,queueForm} from './winter-buildings.js'
import {ropeWheel,wheelAt,wheelBatch,craftedWheels,terminal,terminalRings,terminalSignPlanes} from './chairlift-finish.js'
import {Crafted,homeMaterial,unfinished,drawnGround,METAL,CONCRETE,PAINT} from './homestead.js'
import {stageLight} from './evening.js'
const {sin,cos,max,min,exp,abs}=Math
const steel='#415768',dark='#1e2d3e',snow='#eef6ff',orange='#ed5421',zinc='#98a4ae',timber='#6c4232',teal='#186680',night='#0b1016',concrete='#8191a2'

export function startBoarding(world,host,options){
  world.boarding?.stop()
  return world.boarding=new BoardView(world,host,options)
}
// The liftie: one of the crowd's own attendants, in the lift company's red.
const liftie=()=>attendant(palette,[SCHOOL,1,12,7])
// A line climbing out of a station: level through it, then steeper.
const rise=u=>{const r=max(0,u-4.5);return r*r*.045/(1+r*.13)}
class BoardView{
  constructor(world,host,{kind='chair',assist=true,seed=1,pass=null,sound=null}={}){
    // The same choice world.frame makes for the ride itself.
    this.ride=kind==='gondola'?'gondola':(kind==='button'||kind==='tbar')&&world.lift.chairs.drag?'drag':'chair'
    this.kind=this.ride==='drag'?kind:this.ride
    Object.assign(this,{world,host,pass,sound,over:false,gap:0,shown:{},count:0})
    this.root=group(world.scene)
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this[this.ride+'Stage'](world,world.c)
    this.m=createBoarding({kind:this.kind,assist,seed,gap:this.gap})
    if(world.lift.stage)this.m.x=world.lift.stage.x
    this.panel()
  }
  // ---- the button and the strip ----
  panel(){
    const el=this.el=document.createElement('div')
    el.className='board k-'+this.kind
    el.innerHTML='<p class="board-say" role="status" aria-live="polite"></p><div class="board-track" aria-hidden="true"><i class="zone"></i><i class="clean"></i><i class="sweet"></i><i class="line"></i><i class="mark"></i></div><button type="button" class="primary board-btn"><span></span></button>'
    this.host.append(el)
    this.ui={say:el.querySelector('.board-say'),mark:el.querySelector('.mark'),btn:el.querySelector('button'),label:el.querySelector('button span')}
    this.abort=new AbortController()
    const signal=this.abort.signal
    let down=-1e9
    // Timing is taken from the touch going down, never from its release.
    this.ui.btn.addEventListener('pointerdown',e=>{if(e.button>0)return;e.preventDefault();down=performance.now();this.press()},{signal})
    // A click with no touch before it comes from a switch, a screen reader or a script.
    this.ui.btn.addEventListener('click',()=>{if(performance.now()-down>700)this.press()},{signal})
    window.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||!['Space','Enter','KeyE'].includes(e.code)||e.target.closest?.('[data-do]')||!this.live())return
      e.preventDefault()
      this.press()
    },{signal})
    this.ui.btn.focus({preventScroll:true})
    this.paint()
  }
  live(){return !this.over&&this.el.isConnected&&!this.host.inert}
  paint(){
    const m=this.m,q=m.cue(),{el,ui,shown}=this
    // Only what has changed is written to the page.
    const once=(key,value,apply)=>{if(shown[key]!==value){shown[key]=value;apply(value)}}
    for(const [key,value] of [['--from',q.from],['--clean',q.clean],['--to',q.to],['--s0',q.sweet[0]],['--s1',q.sweet[1]],['--line',q.line]])
      once(key,value.toFixed(4),v=>el.style.setProperty(key,v))
    if(q.at!=null)el.style.setProperty('--at',q.at.toFixed(4))
    once('mark',q.at!=null,v=>{ui.mark.hidden=!v})
    once('say',m.hint+(this.count&&m.phase==='aboard'?'|'+this.count:''),()=>{
      ui.say.textContent=m.hint
      if(this.count&&m.phase==='aboard')ui.say.insertAdjacentHTML('beforeend','<small>Clean boarding '+this.count+' on your pass</small>')
    })
    once('label',m.label,v=>{ui.label.textContent=v})
    once('class','board k-'+this.kind+(this.flip?' flip':'')+(q.open?' open':'')+(m.can?' can':'')+(m.slowed?' slow':'')+(m.queued?' queued':'')+(m.phase==='aboard'||m.phase==='done'?' aboard res-'+m.grade:'')+' p-'+m.phase,v=>{el.className=v})
  }
  // ---- what happened ----
  on(e){
    if(!e)return
    const tone=(...a)=>this.sound?.tone(...a)
    switch(e.type){
      case 'perfect':tone(880,.12);tone(1320,.22,.075,.09);break
      case 'good':case 'helped':tone(880,.16);break
      case 'late':tone(330,.2,.1);tone(660,.16,.07,.13);break
      case 'early':case 'miss':tone(225,.2,.09);break
      case 'slow':case 'auto':tone(520,.3,.06,.3);break
      case 'move':tone(660,.07,.05);break
      case 'wait':tone(300,.07,.05);break
    }
    // First time, in time and with the lift at full speed: that one goes on the pass.
    if(e.clean&&!this.m.slowed)this.count=this.pass?.clean()||0
    this.event?.(e)
  }
  press(){
    if(!this.live())return null
    const e=this.m.press()
    this.on(e)
    this.ui.btn.classList.remove('hit')
    void this.ui.btn.offsetWidth
    this.ui.btn.classList.add('hit')
    return e
  }
  // For tests and bots: on the lift now. `skip` goes straight to the ride as if there were no boarding.
  force(grade='perfect'){
    if(this.over)return null
    const e=this.m.force(grade)
    this.on(e)
    return e
  }
  skip(){
    if(this.over)return
    this.over=true
    this.clear()
    this.el.remove()
  }
  // `paused` holds the moment still for a script, which then steps it with `step` set.
  frame(world,dt,step=false){
    if(this.over)return false
    if(this.paused&&!step)dt=0
    // The panel has gone without the view changing: the ride was skipped past its boarding.
    if(!this.el.isConnected){this.skip();return false}
    for(const e of this.m.step(dt))this.on(e)
    if(this.m.phase==='done'){
      this.over=true
      this.paint()
      this.hand?.()
      this.clear()
      // The liftie's last word stays a moment into the ride.
      this.timer=setTimeout(()=>this.el.remove(),2600)
      return false
    }
    world.wind=(world.wind||0)+dt
    if(world.liftLegs)world.liftLegs.visible=false
    if(world.cabin)world.cabin.visible=false
    this.draw(dt)
    this.paint()
    return true
  }
  // What the stage's lamps paint after dark, on High and Ultra.
  lit(ground,draw,away){if(this.glow=stageLight(this.world.c,ground,draw,away))this.root.add(this.glow)}
  // Light, snow and scenery for a camera standing at a station, then the picture.
  show(dt,x,y,d,clock){
    const w=this.world,r={...w.idle,d,x,y,ground:y,speed:0}
    if(this.glow)this.glow.material.uniforms.time.value=w.time
    w.field.update(d-120)
    w.scenery.update(d-110,false,w.wind,w.quality)
    w.sky.update(w.time,r,false)
    w.lift.update(clock??w.time,d,w.wind,this.lay)
    w.present(dt,false,r,false)
  }
  // The strip runs the way the carrier crosses the screen.
  aim(cam,from,to){
    cam.up.set(0,1,0)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    this.flip=from.clone().project(cam).x>to.clone().project(cam).x
  }
  clear(){
    if(this.root){disposeTree(this.root);this.root=null}
    this.restore?.()
    this.restore=null
  }
  stop(){
    this.over=true
    this.clear()
    this.abort.abort()
    clearTimeout(this.timer)
    this.el.remove()
    return null
  }

  // ---- button lift and T-bar: the real hangers, at the bottom wheel ----
  dragStage(world,c){
    const line=world.lift.chairs.drag,{d1,at}=line.line,L=line.length,step=2*L/line.count,s0=3.4
    const hero=world.rider,cam=world.camera,off=this.kind==='tbar'?.74:.52
    const d0=d1-s0,x0=at(d0)+line.sheave,y0=c.heightAt(x0,d0)
    this.gap=step
    // On the open mountain the timing takes the lift as it runs (open-lifts.js staged), here and in chairStage.
    const real=world.lift.stage
    let rs=s0,vr=0,clock=0,seat=0,swing=null,set=0
    // Nobody else gets on where the player stands.
    line.stands=true
    this.restore=()=>{line.pull=null;line.stands=false}
    this.event=e=>{if(e.type==='early'||e.type==='miss')swing={i:seat,t:0,k:e.type==='early'?1:.6}}
    // The view eases from the last ride's spring and camera: this ride has its own.
    this.hand=()=>{world.tow=null;world.liftSeat=seat;world.liftClock=clock;world.liftLast=0}
    this.draw=dt=>{
      const m=this.m,time=world.time
      // The lift clock that puts the hanger the timing is watching exactly `x` from the loading line.
      clock=real?real.clock(m):(s0+m.x+m.n*step+8*L)/2.4-(line.plan?.shift||0)
      seat=real?real.seat(m):((-m.n)%line.count+line.count)%line.count
      let tug=0,lag=0
      if(m.phase==='aboard'){
        // Rider and grip are joined by the spring box: it pays out, takes up, and a late grab rings.
        const late=m.grade==='late',w=late?4.6:3.4,z=late?.34:1,vh=m.speed
        for(let left=dt;left>1e-5;left-=1/120){
          const h=min(left,1/120)
          tug=w*w*(s0+m.x-rs)+2*z*w*(vh-vr)
          vr+=tug*h;rs+=vr*h
        }
        lag=clamp(s0+m.x-rs,-.7,2.4)
        line.pull={i:seat,lag}
      }else if(swing){
        // A hanger that was reached for and missed swings on down the line.
        swing.t+=dt
        line.pull={i:swing.i,lag:swing.k*.34*sin(swing.t*7)*exp(-swing.t*1.3)}
        if(swing.t>3.2){swing=null;line.pull=null}
      }
      const u=m.phase==='aboard'?m.since:0,on=smooth(0,.5,u),d=d1-rs
      const x=at(d)+line.sheave+off*(1-on),y=c.heightAt(x,d)
      const slope=Math.atan((c.heightAt(x,d-.6)-c.heightAt(x,d+.6))/1.2)
      const late=m.grade==='late'?exp(-2.2*u):0
      hero.root.visible=true
      hero.firstPerson(false)
      hero.root.position.set(x,y+.012,-d)
      // Half turned to watch the hanger come round, then square to the line.
      hero.root.rotation.set(slope-clamp(tug*.011,-.16,.24),PI-.5*(1-on)+.05*sin(time*.7),.13*late*sin(11*u),'YXZ')
      hero.pose(time,null,'menu')
      if(set!==cam.aspect){
        set=cam.aspect
        const tall=cam.aspect<.89,cx=x0+off+(tall?2.8:4.4),cd=d0-(tall?7:5.4)
        cam.position.set(cx,max(c.heightAt(cx,cd)+1.25,y0+1.7),-cd)
        cam.fov=tall?66:54
        cam.up.set(0,1,0)
        cam.lookAt(x0-.5,y0+1.5,-(d0+1.3))
        this.aim(cam,vec(x0,y0+1,-(d0+3)),vec(x0,y0+1,-d0))
      }
      this.show(dt,x,y,d,clock)
    }
  }

  // ---- chairlift: wait line, load line and a chair coming round the wheel ----
  chairStage(world,c){
    // High and Ultra get the stations, chairs and cabins of the lifts themselves.
    const near=c.decor>0,finish=near&&homeMaterial(c),turned={value:0},real=world.lift.stage
    const hero=world.rider,cam=world.camera,mat=near?finish:this.mat,b=near?new Crafted():new Parts()
    if(!real)this.lay={past:c.length-18} // nobody skis through a station that stands in the snow past the finish
    const d0=real?.d0??c.length+25,x0=real?.x0??c.center(d0)-1.5,R=2.32,uw=3.3,turn=PI*R,hang=2.67,gap=this.gap=real?.gap??14
    const G=(w,u)=>c.heightAt(x0+w,d0-u),g0=G(0,0)
    // Down the far side, round the wheel and up through the load point at q=0.
    const path=q=>{
      if(q>=-uw)return {w:0,u:q,yaw:0}
      if(q>=-uw-turn){const a=(-uw-q)/R;return {w:-R+R*cos(a),u:-uw-R*sin(a),yaw:a}}
      return {w:-2*R,u:-2*uw-turn-q,yaw:PI}
    }
    const top=(w,u)=>G(w,u)+hang+rise(u)
    const place=q=>{const p=path(q);return {...p,x:x0+p.w,y:top(p.w,p.u),z:-(d0-p.u)}}
    // The return wheel on its column, the tension frame behind it and the operator's hut.
    const wc=place(-uw-turn/2),gx=x0-R,gz=-(d0+uw),gy=G(-R,-uw)
    const hx=x0+4.6,hz=-(d0+6.6),hy=min(G(3.5,-7.7),G(5.7,-5.5),G(3.5,-5.5),G(5.7,-7.7)),wait={w:1.95,u:-1.05}
    if(real)this.hand=()=>real.hand(this.m)
    else{
    if(near){
      const foot=gy-.9
      b.add(terminalForm({paint:covers[c.m.id]||'#186680',grip:hang+.9,feet:terminal.feet,rings:terminalRings,deck:terminal.deck,name:terminal.name,seed:c.seed,low:-2.5}),null,gx,foot,gz)
      const wheel=ropeWheel(R-.02,.2,36);b.made=METAL;wheelAt(b,wheel,gx,gy+hang,gz,-1/R);b.made=0
      b.add(operatorForm({low:-1.6,seed:c.seed+7}),null,hx,hy+.35,hz,0,PI)
      queueForm(b,x0,-(d0+1.05),1,(x,z)=>c.heightAt(x,-z))
    }else{
    b.bar(zinc,.2,[gx,gy-.4,gz],[gx,gy+hang+.55,gz],.16,10).block(orange,gx,gy+.95,gz,.78,2.1,.78,.1)
     .add(new T.CylinderGeometry(R+.09,R+.09,.14,30),dark,gx,gy+hang+.08,gz).add(new T.CylinderGeometry(.42,.42,.3,12),steel,gx,gy+hang+.2,gz)
    for(const s of [-1,1])b.bar(zinc,.13,[gx+s*1.5,G(-R+s*1.5,-uw-4.6)-.4,gz-4.6],[gx+s*1.5,gy+hang+.5,gz-4.6],.11,8).bar(steel,.07,[gx+s*1.5,gy+hang+.42,gz-4.6],[gx,gy+hang+.3,gz])
    b.block(steel,gx,gy+hang+.5,gz-4.6,3.3,.16,.2).block(concrete,gx,gy+hang-.5,gz-4.6,1,1.5,.8)
    b.block(timber,hx,hy+1.1,hz,2.2,2.6,2.2).block(dark,hx,hy+2.44,hz,2.5,.12,2.5).block(snow,hx,hy+2.72,hz,2.56,.46,2.56,.18).block('#283c4e',hx-1.11,hy+1.55,hz,.04,.7,1.1)
    }
    b.made=near?PAINT:0
    // Both ropes: in along the far side, out and up from the loading side.
    for(const [a,z,n] of [[-uw-turn-52,-uw-turn,18],[-uw,50,18]])b.line(steel,.03,...Array.from({length:n+1},(_,i)=>{const p=place(a+(z-a)*i/n);return vec(p.x,p.y,p.z)}))
    // Wait here, in red. Load here, in blue, under the rope.
    const lineAt=(w,u,col,len)=>b.block(col,x0+w,G(w,u)+(near?.11:.03),-(d0-u),len,.05,.16)
    lineAt(wait.w,wait.u,'#d42a22',2.1)
    lineAt(0,0,'#1763d6',2.7)
    for(const s of [-1,1])b.block('#d42a22',x0+wait.w+s*1.15,G(wait.w+s*1.15,wait.u)+.45,-(d0-wait.u),.07,1,.07)
    b.add(near?unfinished(liftie()):liftie(),null,x0-2.25,G(-2.25,1.1),-(d0-1.1),0,PI*.62)
    if(near){
      put(this.root,wheelBatch(b),craftedWheels(homeMaterial(c),turned,{value:180}))
      // The resort's name, off the picture the lift's own signs share.
      const planes=terminalSignPlanes().map(g=>{const uv=g.attributes.uv;for(let k=0;k<uv.count;k++)uv.setXY(k,(1+uv.getX(k))/2,uv.getY(k)/3);return g.translate(gx,gy+hang,gz)})
      put(this.root,mergeGeometries(planes),new T.MeshLambertMaterial({map:world.lift.chairs.signs.material.map})).castShadow=false
      for(const g of planes)g.dispose()
      this.lit(drawnGround(c),p=>{p.housing(gx,gy+hang,gz);p.round(gx+1.4,gz+1.6,5.2,.5);p.hut(hx,hy+.35,hz,-1)})
    }else b.mesh(this.root,mat)
    }
    // Chairs with the bar up; the one in front at the start is already carrying people away.
    const empty=near?closeChair():chair(false,false),full=near?empty:chair(true,false),lap=new Parts()
    for(const s of [-1,1])lap.bar(steel,.032,[1.25*s,0,0],[1.25*s,-.09,.74])
    const plainBar=lap.bar(steel,.04,[-1.25,-.09,.74],[1.25,-.09,.74]).geo(),bar=near?closeRestraint():plainBar
    const seats=Array.from({length:real?0:6},()=>{
      const g=group(this.root),body=put(g,empty,mat),arm=put(g,bar,mat,0,-1.64,-.16)
      return {g,body,arm,down:0,id:null}
    })
    // The full chair's geometry is not in the tree while every seat shows the empty one.
    this.restore=()=>{empty.dispose();full.dispose();plainBar.dispose()}
    // The same people as on the chairs up the hill.
    const crew=near?batch(this.root,3,true,12,palette):null,spot=new T.Matrix4()
    let pos={...wait},from={...wait},sit=0,set=0
    this.draw=dt=>{
      const m=this.m,time=world.time,k=m.phase
      if(crew)crew.count=0
      // The wheel turns as far as the chairs have come.
      turned.value=(m.x+m.n*gap)%(2*PI*R)
      if(!real)for(let j=-2;j<=3;j++){
        const id=m.n-j,seat=seats[(id%6+6)%6],q=m.x+j*gap,p=place(q)
        if(seat.id!==id){seat.id=id;seat.down=id<=0?1:0;seat.body.geometry=id<=0?full:empty}
        seat.g.visible=q>-58&&q<54
        seat.g.position.set(p.x,p.y,p.z)
        const mine=k==='aboard'&&j===0,u=mine?m.since:0,rough=mine&&m.grade==='late'
        // A clean sit and the bar comes straight down. A scramble swings the chair first.
        if(mine)seat.down=smooth(rough?.75:.3,rough?1.4:1.05,u)
        seat.g.rotation.set(rough?.17*sin(9*u)*exp(-2.4*u):.012*sin(time*.9+id),p.yaw,0,'YXZ')
        seat.arm.rotation.x=-1.95*(1-seat.down)
        if(crew&&id<=0&&seat.g.visible){
          seat.g.updateMatrix()
          for(let i=0;i<3;i++)person(crew,spot.makeTranslation([-.72,.06,.77][i],-2.45,0).premultiply(seat.g.matrix),[(3*i-id)%10,(i-2*id+4)%10,12+(i-id)%4],time*(1.85+.08*i)+(i-3*id)*2.45,0,0,0)
        }
      }
      if(crew)flush([crew])
      const here=real?real.at(m.x):place(m.x)
      if(k==='hold')pos={...wait}
      else if(k==='move'){const t=smooth(0,1,1-m.timer/1.1);pos={w:mix(wait.w,0,t),u:mix(wait.u,0,t)};from=pos}
      else if(k==='ready'){
        // A rider still standing when the chair arrives is pushed off the line by it.
        const push=m.spent?0:smooth(-.5,.4,m.x)
        pos={w:.55*push*smooth(.2,1.4,m.x),u:max(0,m.x+.5)*push}
        from=pos
      }else if(k==='back'){const t=smooth(0,1,1-m.timer/.8);pos={w:mix(from.w,wait.w,t),u:mix(from.u,wait.u,t)}}
      sit=k==='aboard'?smooth(0,.28,m.since):0
      const late=k==='aboard'&&m.grade==='late'?exp(-2.4*m.since):0
      const w=mix(pos.w,0,sit),u=mix(pos.u,m.x-.1,sit),gy=G(w,u)
      const x=x0+w,d=d0-u,y=mix(gy,max(gy-.02,here.y-2.63),sit)
      hero.root.visible=true
      hero.firstPerson(false)
      hero.root.position.set(x,y+.012,-d)
      hero.root.rotation.set(.2*sit+.1*late*sin(9*m.since),PI+(k==='hold'||k==='back'?-.35:0)+.03*sin(time*.7),.12*late*sin(7*m.since),'YXZ')
      hero.pose(time,{...world.idle,speed:0,time,tuck:.25*sit,land:sit,bump:sit,terrainLoad:sit,contact:true,sit},'ride')
      if(set!==cam.aspect){
        set=cam.aspect
        const tall=cam.aspect<.89,cw=tall?3.3:4.5,cu=tall?7.6:5.3
        cam.position.set(x0+cw,max(G(cw,cu)+1.3,g0+1.75),-(d0-cu))
        cam.fov=tall?66:52
        cam.up.set(0,1,0)
        cam.lookAt(x0-.6,g0+1.05,-(d0+1.1))
        this.aim(cam,vec(wc.x,wc.y-1.5,wc.z),vec(x0,g0+1,-d0))
      }
      this.show(dt,x0,g0,d0,real?.clock(m))
    }
  }

  // The plain cabins: the body, a dark doorway and two leaves that slide apart.
  cabins(mat,at){
    const body=new Parts().add(gondola(),null).block(night,-.974,-2.3,0,.02,1.64,.9).geo()
    const leaf=new Parts().block('#ef3617',0,-.33,0,.045,1,.45,.02).block('#62829f',0,.43,0,.04,.52,.41).block(dark,0,.1,0,.05,.07,.45).geo()
    const cabins=Array.from({length:4},()=>{
      const g=group(this.root)
      put(g,body,mat)
      return {g,leaves:[-1,1].map(s=>put(g,leaf,mat,-.992,-2.3,s*.225))}
    })
    return (m,time,open)=>{
      for(let j=-1;j<=2;j++){
        const id=m.n-j,cabin=cabins[(id%4+4)%4],q=m.x+j*this.gap
        cabin.g.visible=q>-9.4&&q<52
        cabin.g.position.set(...at(q))
        cabin.g.rotation.z=.012*sin(time*.9+id)
        for(const [i,l] of cabin.leaves.entries())l.position.z=(i?1:-1)*(.225+.44*(j?0:open))
      }
    }
  }
  // The lift's own cabins, all in one draw and their glass in another.
  fleet(c,at){
    const back=5,ahead=3,n=back+ahead+1,shell=cabinShell(true,true),glass=cabinGlass(),load=new T.InstancedBufferAttribute(new Float32Array(n*3),3)
    for(const g of [shell,glass])g.setAttribute('cabinLoad',load)
    const cabins=new T.InstancedMesh(shell,cabinPaint(true),n),panes=new T.InstancedMesh(glass,closeGlass(c),n)
    const cloth=(liveries[c.m.id]||liveries.vento).map(v=>new T.Color(v)),o=new T.Object3D()
    panes.instanceMatrix=cabins.instanceMatrix
    cabins.frustumCulled=panes.frustumCulled=false;cabins.castShadow=cabins.receiveShadow=true
    this.root.add(cabins,panes)
    return (m,time,open)=>{
      for(let k=0;k<n;k++){
        const j=k-back,id=m.n-j,[x,y,z,yaw]=at(m.x+j*this.gap)
        o.position.set(x,y,z);o.rotation.set(0,yaw,.012*sin(time*.9+id),'YXZ');o.updateMatrix()
        cabins.setMatrixAt(k,o.matrix);cabins.setColorAt(k,cloth[+((id%4+4)%4===3)])
        // The one being boarded comes empty; those ahead of it carry people.
        load.setXYZ(k,j>0?2+id*id%4:0,(id%6+6)%6,j?0:open)
      }
      cabins.instanceMatrix.needsUpdate=cabins.instanceColor.needsUpdate=load.needsUpdate=true
    }
  }

  // ---- gondola: a cabin creeping along the platform with its doors open ----
  gondolaStage(world,c){
    const near=c.decor>0,mat=this.mat,b=near?new Crafted():new Parts()
    const hero=world.rider,cam=world.camera
    // Close, it is the lift's own station: two tracks, `half` either side of a wheel that stands `back` from the loading line.
    const half=3,back=7.5,mouth=back+5.5,wide=2*half+6.4
    this.lay={past:c.length-18}
    const d0=c.length+27,x0=c.center(d0)-2,track=3.92,gap=this.gap=13
    const G=(w,u)=>c.heightAt(x0+w,d0-u)
    let H=-1e9,low=1e9
    const [w1,u1]=near?[track+half+wide/2+.9,mouth-back+1]:[5.2,5]
    for(let w=near?-.2:-1.6;w<=w1;w+=near?.7:1.7)for(let u=-13;u<=u1;u+=near?.7:1.5){H=max(H,G(w,u));low=min(low,G(w,u))}
    H+=.22
    const Y=H+3.23,X=w=>x0+w,Z=u=>-(d0-u)
    if(near){
      const mid=track+half,deep=H-3-low+.4
      b.add(stationForm({W:wide,L:mouth+half+2.5,mid:(mouth-half-1.5)/2,u0:-half-2,u1:mouth+.5,dir:1,hang:Y-H,wheel:half,half,mouth,paint:trims[c.m.id]||teal,gate:back,seed:c.seed}),null,X(mid),H,Z(-back),0,PI)
      if(deep>0)b.as(CONCRETE,concrete,X(mid),H-3-deep/2,Z((mouth-half-1.5)/2-back),wide-.1,deep,mouth+half+2.4)
      b.made=PAINT;b.block('#f4c417',X(2.72),H+.05,Z(0),.15,.02,9.1);b.made=0
      for(const w of [track,track+2*half])b.line(steel,.034,...Array.from({length:16},(_,i)=>{const u=-back+i*4;return vec(X(w),Y+rise(u-1),Z(u))}))
    }else{
    // A concrete platform with a rubber mat and a yellow line at the edge.
    b.block(concrete,X(.68),H-2.02,Z(0),4.55,4,9.4,.06).block('#2a3440',X(.68),H-.012,Z(0),4.3,.03,9.1).block('#f4c417',X(2.72),H+.006,Z(0),.15,.02,9.1)
     .block(snow,X(-1.95),H-.5,Z(0),1.5,1,9.8,.4)
    // Two portals carry the rope through, under a roof with a winter of snow on it.
    for(const u of [-4.9,4.9]){
      for(const w of [2.72,5.25])b.bar(steel,.1,[X(w),H-2,Z(u)],[X(w),Y+1.1,Z(u)],.1,8)
      b.block(steel,X(3.98),Y+.62,Z(u),2.9,.2,.24).block(dark,X(track),Y+.3,Z(u),.26,.3,1)
    }
    b.block(teal,X(3.3),Y+1.22,Z(0),6.2,.24,10.8,.08).block(snow,X(3.3),Y+1.5,Z(0),6.3,.36,10.9,.16)
    // The drive end: cabins come out of its dark mouth.
    b.block(teal,X(track),H+1.2,Z(-9.6),3.5,6.2,6.3,.3).block(snow,X(track),H+4.48,Z(-9.6),3.6,.4,6.4,.18).block(night,X(track),H+1.76,Z(-6.44),2.5,3.3,.06)
     .block('#16222e',X(2.15),H+2.1,Z(-9.6),.06,1,3.6)
    b.line(steel,.034,...Array.from({length:15},(_,i)=>{const u=-6.4+i*4;return vec(X(track),Y+rise(u-1),Z(u))}))
    }
    b.add(near?unfinished(liftie()):liftie(),null,X(1.85),H,Z(near?1.65:2.5),0,-PI*.72)
    b.mesh(this.root,near?homeMaterial(c):mat)
    if(near)this.lit(()=>H+.06,p=>{
      const mid=track+half
      for(const s of [-1,1])for(const u of [2,8])p.card(X(mid+s*(half+1.6)),Y+1.4,Z(u-back),1,.34,1.6)
      for(const u of [-1.65,1.65])p.card(X(track-3.35),H+1.75,Z(u),1,.4,.75)
      p.round(X(2),Z(0),3.8,.42)
      // Not over the edge of the deck.
    },x=>clamp((x-X(1))/.5,0,1))
    const show=near?this.fleet(c,q=>{
      // Up the far track, round the wheel with the doors outward, and along the platform.
      const bend=PI*half,a=clamp((-back-q)/half,0,PI)
      const w=track+half-half*cos(a),u=q>-back?q:q>-back-bend?-back-half*sin(a):-2*back-bend-q
      return [X(w),Y+rise(u-1),Z(u),PI-a]
    }):this.cabins(mat,(q)=>[X(track),Y+rise(q-1),Z(q)])
    // Skis off, as in any cabin. The pose puts them back on, so they go again after it.
    const decks=hero.board?[hero.boardBase.children.find(o=>o.isMesh)]:hero.parts.map(p=>p.base.userData.ski)
    this.restore=()=>{for(const o of decks)if(o)o.visible=true;hero.root.visible=true}
    const stand={w:1.25,u:0}
    let set=0
    this.draw=dt=>{
      const m=this.m,time=world.time,win=m.win(),on=m.phase==='aboard',u=on?m.since:0,late=m.grade==='late'
      // Doors open as the cabin reaches the platform and close as it leaves, or behind a rider.
      let open=smooth(-win.early-.4,-win.early,m.x)*(1-smooth(win.rough,win.rough+.35,m.x))
      if(on)open=late?max(1-smooth(.35,.6,u),.3*smooth(.6,.75,u)*(1-smooth(.85,1.15,u))):1-smooth(.85,1.3,u)
      show(m,time,open)
      // Across the platform and in through the doors, keeping pace with the cabin.
      const walk=smooth(0,late?.42:.8,u)
      const w=mix(stand.w,track-.15,walk),at=mix(stand.u,m.x,smooth(0,.5,walk))
      hero.root.visible=!on||walk<.97
      hero.firstPerson(false)
      hero.root.position.set(X(w),H+.012+.035*abs(sin(13*u))*walk*(1-walk)*4,Z(at))
      hero.root.rotation.set(0,-PI/2+.04*sin(time*.7),0,'YXZ')
      hero.pose(time,null,'menu')
      for(const o of decks)if(o)o.visible=false
      if(set!==cam.aspect){
        set=cam.aspect
        const tall=cam.aspect<.89
        cam.position.set(X(tall?-7.6:-4.7),H+(tall?2.5:2.1),Z(tall?-2.2:-2.9))
        cam.fov=tall?64:50
        cam.up.set(0,1,0)
        cam.lookAt(X(3.3),H+1.6,Z(.45))
        this.aim(cam,vec(X(track),H+1.6,Z(-2)),vec(X(track),H+1.6,Z(0)))
      }
      this.show(dt,X(stand.w),H,d0)
    }
  }
}
