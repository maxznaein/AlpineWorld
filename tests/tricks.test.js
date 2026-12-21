import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {name,grade,score,land,limits,help} from '../src/tricks.js'
import {targets} from '../src/goals.js'
import {worth,hint} from '../src/trick-view.js'
import {shiftScene} from '../src/resort-ui.js'
import {shiftPay} from '../src/resort.js'
import {encodeState} from '../src/race-protocol.js'
import {shots} from '../src/audio-mix.js'
import {Rider,defaultSkier} from '../src/rider.js'
import {Vector3} from 'three'

// Ride a park run to its big kicker, tucked for the last 120 m. Inputs at
// the lip (`lip`: 'tuck' or 'brake', with `steer`), then `steer` held for
// `hold` seconds of air, and a tap of jump at `tap` seconds. Returns the
// first `style` event past the lip.
function kicker(n,i,{lip=null,steer=0,hold=0,tap=null,board=false,tech,keep=null}={}){
  const c=makeCourse(n,i,{},'park'),K=c.kicker,r=spawn(c,board),u=still(),events=[]
  if(tech!==undefined)r.tech=tech
  let airAt=null
  for(let k=0;k<90000&&!r.ended;k++){
    const before=K.d-r.d
    u.tuck=before>3&&before<120;u.brake=false;u.steer=0
    if(lip&&before<=2.5&&before>-3){u.tuck=lip==='tuck';u.brake=lip==='brake';u.steer=steer?Math.sign(steer):0}
    if(airAt!==null&&!r.contact){
      const t=r.time-airAt
      u.steer=t<hold?steer:0
      if(tap!==null&&t>=tap&&t<tap+step)u.jump=true
      keep?.(r)
    }
    const was=r.contact
    tick(r,c,u,step,true,(e,v)=>{if(e==='style'&&r.d>K.d)events.push(v)})
    if(was&&!r.contact&&r.d>K.d-1&&r.d<K.d+3)airAt=r.time
  }
  return {r,c,style:events[0]}
}
test('every park ends on a big kicker the rider is thrown off, with a long landing, and only the park has one',()=>{
  for(let n=0;n<mountains.length;n++)for(let i=0;i<5;i++){
    const c=makeCourse(n,i,{},'park'),K=c.kicker
    assert.ok(K&&K.d<c.length-200&&K.d>500,c.name)
    assert.ok(c.rolls.every(roll=>roll.d<K.d+K.from-30),'the rolls stop before the in-run')
    const lip=c.heightAt(c.center(K.d),K.d),inrun=c.heightAt(c.center(K.d-K.ramp-10),K.d-K.ramp-10)
    assert.ok(K.shape(0)>2.4&&K.shape(K.bottom)<-10,'a lip and a landing well below it')
    assert.ok(inrun>lip,'the in-run still runs downhill')
    assert.ok(Number.isFinite(c.heightAt(c.center(K.d+K.to-1),K.d+K.to-1)))
  }
  for(const mode of ['race','free','bumps','cross','glade','slalom','downhill'])assert.equal(makeCourse(0,1,{},mode).kicker,null)
  assert.equal(makeCourse(0,1,{jumps:0},'park').kicker,null)
  // Medals count the kicker as two jumps, and the park's features (park.js layout.jumps) as the rest.
  const c=makeCourse(0,1,{},'park')
  assert.equal(targets(c,false)[0],(c.layout.jumps+2)*330)
})
test('a straight air off the big kicker is safe on every park, on skis and a board',()=>{
  for(let n=0;n<mountains.length;n++)for(const i of [0,2,4]){
    const {style,r}=kicker(n,i,{board:(n+i)%2===1})
    assert.ok(style,mountains[n].name+' '+i)
    assert.equal(style.name,'Straight air')
    assert.equal(style.landing,'clean')
    assert.ok(style.clean&&style.points>0&&r.falls===0)
  }
})
// The touchdown past the big kicker's lip: how far out, against the
// bottom of the landing, and how hard (r.land as physics.js sets it).
function touchdown(n,i,{tuck=true,board=false}={}){
  const c=makeCourse(n,i,{},'park'),K=c.kicker,r=spawn(c,board),u=still()
  let hit=null
  for(let k=0;k<90000&&!r.ended&&!hit;k++){
    const before=K.d-r.d
    u.tuck=tuck&&before>3&&before<120
    tick(r,c,u,step,true,(e,v)=>{if(e==='land'&&r.d>K.d)hit={dz:r.d-K.d,land:r.land,air:v,bottom:K.bottom}})
  }
  return hit
}
test('a straight air off the big kicker comes down on the landing, not on the flat beyond it',()=>{
  let soft=0,all=0
  for(let n=0;n<mountains.length;n++)for(let i=0;i<5;i++){
    // Tucked all the way down the in-run, as fast as a rider comes.
    const fast=touchdown(n,i)
    assert.ok(fast.dz<fast.bottom-5,mountains[n].name+' '+i+': '+fast.dz.toFixed(1)+' of '+fast.bottom.toFixed(1))
    assert.ok(fast.air>.9)
    all++;soft+=Number(fast.land<.72)
    // Just riding down it: a soft landing every time.
    const easy=touchdown(n,i,{tuck:false,board:(n+i)%2===1})
    assert.ok(easy.dz<easy.bottom-5&&easy.land<.72,mountains[n].name+' '+i+' '+easy.land.toFixed(2))
  }
  // 2.8 landed nine in 45 of the tucked airs softly, most on the run-out.
  assert.ok(soft>=.75*all,soft+' of '+all)
})
test('a flat 360 lands clean when the spin is let go in time, and is named for what happened',()=>{
  const {style}=kicker(0,1,{steer:1,hold:.7})
  assert.equal(style.name,'360')
  assert.equal(style.landing,'clean')
  assert.equal(style.axis,'flat')
  assert.equal(style.degrees,360)
  assert.equal(style.angle,360)
  const {style:one}=kicker(0,1,{steer:-1,hold:.3})
  assert.equal(one.name,'180')
})
test('a cork 720 is possible off the big kicker at a good speed, and its name and points are right',()=>{
  for(const [n,i,board] of [[0,1,false],[2,1,true],[5,1,false]]){
    const {style,r}=kicker(n,i,{lip:'tuck',steer:1,hold:1.55,board})
    assert.equal(style.name,'Cork 720',mountains[n].name)
    assert.equal(style.axis,'cork')
    assert.equal(style.flips,1)
    assert.equal(style.landing,'clean')
    assert.ok(style.points>=1300&&r.points>=style.points,String(style.points))
  }
})
test('the body turns over through a flip: inverted at the top, upright on landing',()=>{
  let most=0
  const {style,r}=kicker(0,1,{lip:'brake',keep:r=>{most=Math.max(most,r.flip)}})
  assert.equal(style.name,'Backflip')
  assert.equal(style.landing,'clean')
  assert.ok(Math.abs(most-2*Math.PI)<.01,'one whole turn over')
  assert.equal(r.flip,0)
  // A tap of jump in the air goes round a second time.
  const double=kicker(0,1,{lip:'brake',tap:.4}).style
  assert.equal(double.name,'Double Backflip')
  assert.equal(double.flips,2)
  // Brake with steer is a rodeo; tuck alone a front flip.
  assert.equal(kicker(0,1,{lip:'brake',steer:1,hold:.7}).style.name,'Rodeo 360')
  assert.equal(kicker(0,1,{lip:'tuck'}).style.name,'Frontflip')
})
test('tuck held all the way down the in-run is only a tuck, not a flip',()=>{
  const c=makeCourse(0,1,{},'park'),K=c.kicker,r=spawn(c,false),u=still()
  let style=null
  for(let k=0;k<90000&&!r.ended;k++){
    u.tuck=K.d-r.d<150&&r.d<K.d+60
    tick(r,c,u,step,true,(e,v)=>{if(e==='style'&&r.d>K.d)style??=v})
  }
  assert.equal(style.axis,'flat')
})
test('a badly timed landing is sketchy or a fall, and a spin still going at the snow goes down',()=>{
  // Still spinning hard when the skis touch.
  const {style}=kicker(0,1,{steer:1,hold:9})
  assert.notEqual(style.landing,'clean')
  assert.equal(style.clean,style.landing!=='fall')
  if(style.landing==='fall')assert.equal(style.points,0)
  // The grades by how far off the landing is.
  const t=(spinOff,flipOff=0)=>({spinOff,flipOff})
  assert.equal(grade(t(20)),'clean')
  assert.equal(grade(t(40)),'sketchy')
  assert.equal(grade(t(70)),'fall')
  assert.equal(grade(t(0,90)),'fall')
  assert.equal(grade(t(10),{grab:.8}),'fall','a hand still on the grab')
  // Kinder below stage 4 of technique, and on the first try of an axis.
  assert.equal(grade(t(40),{tech:2}),'clean')
  assert.equal(grade(t(70),{tech:2}),'sketchy')
  assert.equal(grade(t(limits.clean+3),{first:true}),'clean')
})
test('a flip off a little hop cannot come round in time: a fall, named as an attempt',()=>{
  const c=makeCourse(3,4,{},'park'),r=spawn(c,false),u=still()
  let style=null,popped=false
  for(let k=0;k<90000&&!r.ended&&!style;k++){
    u.jump=!popped&&r.d>60;popped||=u.jump
    u.brake=!r.contact&&r.air<.05
    tick(r,c,u,step,true,(e,v)=>{if(e==='style')style=v})
  }
  assert.ok(style.air<1&&r.d<110,'an ollie on the flat, before the first roll')
  assert.equal(style.axis,'back')
  assert.equal(style.flips,0)
  assert.equal(style.name,'Back attempt')
  assert.equal(style.landing,'fall')
  assert.equal(style.reason,'flip')
  assert.equal(style.points,0)
  assert.ok(r.falls>=1)
})
test('a flip that lands short eases upright over a few frames instead of snapping',()=>{
  // The bailed back flip off a little hop: about half way over at the snow.
  const c=makeCourse(3,4,{},'park'),r=spawn(c,false),u=still(),a=new Rider(null,false,defaultSkier,null)
  const up=new Vector3()
  let popped=false,landedAt=null,atSnow=0,jump=0,last=0,settled=null
  for(let k=0;k<90000&&!r.ended;k++){
    u.jump=!popped&&r.d>60;popped||=u.jump
    u.brake=!r.contact&&r.air<.05
    const was=r.contact
    tick(r,c,u,step,true)
    a.pose(r.time,r,'ride')
    // How far the figure is tipped over, as drawn.
    const shown=Math.acos(Math.min(1,up.set(0,1,0).applyQuaternion(a.spinGroup.quaternion).y))
    if(popped&&!was&&r.contact&&landedAt===null){landedAt=r.time;atSnow=shown}
    if(popped&&r.air<.5)jump=Math.max(jump,Math.abs(shown-last))
    if(landedAt!==null&&shown<.01&&settled===null)settled=r.time-landedAt
    last=shown
    if(landedAt!==null&&r.time-landedAt>1)break
  }
  assert.ok(jump<.4,'no snap: '+jump.toFixed(2)+' rad in one frame')
  assert.ok(atSnow>1,'still well over at the snow: '+atSnow.toFixed(2))
  // Since the real-motion falls (crash.js `flipped`) a flip this far short
  // is a fall that carries on from where the flip was: the turn left over
  // goes into the fall's own roll (rider.js invert hands it over) and the
  // figure is not stood up first. (Before: upright again within .6 s, and
  // only then down.)
  assert.ok(r.crash?.flipped&&a.springs.flip.x===0,'the turn is the fall\'s now, nothing left to ease out here: '+settled)
  // Off the snow and back in the menu nothing is left turned over.
  a.pose(0,null,'menu')
  assert.ok(up.set(0,1,0).applyQuaternion(a.spinGroup.quaternion).y>.999)
  a.dispose()
})
const fake=(over={})=>({air:1.5,spin:0,flip:0,axis:0,grab:0,grabTime:0,grabKind:0,fromSwitch:false,peak:3,points:0,spins:0,grabs:0,falls:0,time:10,airAt:8.5,tech:4,...over})
test('names say what happened: axis, degrees, doubles, grabs and switch',()=>{
  const n=o=>name({axis:0,degrees:0,flips:0,grab:'',switch:false,...o})
  assert.equal(n({}),'Straight air')
  assert.equal(n({degrees:540,switch:true,grab:'Japan'}),'Switch 540 Japan')
  assert.equal(n({axis:1,degrees:720,flips:1,switch:true,grab:'Japan'}),'Switch Cork 720 Japan')
  assert.equal(n({axis:1,degrees:1080,flips:2}),'Double Cork 1080')
  assert.equal(n({axis:3,degrees:540,flips:1}),'Misty 540')
  assert.equal(n({axis:2,flips:0}),'Back attempt')
  assert.equal(n({grab:'Indy'}),'Indy')
  // Spins round to 180, flips to whole turns over.
  const c={mode:'park'}
  assert.equal(land(fake({spin:2*Math.PI+.2}),c,false).name,'360')
  assert.equal(land(fake({spin:-3*Math.PI,axis:1,flip:2*Math.PI,fromSwitch:true}),c,true).name,'Switch Cork 540')
  assert.ok(help.length<220)
})
test('points: 2.7 straight airs, spins and grabs are unchanged; repeats are worth less; chains multiply; sketchy halves',()=>{
  const c={mode:'park'}
  // As 2.7 scored it: air, 180 a half-turn, the grab.
  const plain=land(fake({spin:2*Math.PI,grabTime:.5,peak:0}),c,false)
  assert.equal(plain.points,Math.round(10*1.5)*10+360+80+Math.round(.5*20)*10)
  // The same trick again, far from the first: the air keeps its value, the rest less.
  const r=fake({spin:2*Math.PI})
  const first=land(r,c,false).points
  Object.assign(r,{time:40,airAt:38.5})
  const again=land(r,c,false).points
  assert.ok(again<first&&again>=150,first+' '+again)
  // Something else, straight after: combo.
  Object.assign(r,{time:42,airAt:41,spin:Math.PI,grabTime:.5})
  const chained=land(r,c,false)
  assert.equal(chained.combo,2)
  assert.equal(chained.multiplier,1.25)
  // A fall breaks the chain.
  r.falls=1;Object.assign(r,{time:44,airAt:43})
  assert.equal(land(r,c,false).combo,1)
  // Sketchy is half.
  const t={axis:0,half:2,flips:0,held:false,switch:false,name:'360'}
  assert.ok(Math.abs(score(t,fake(),'sketchy',1)*2-score(t,fake(),'clean',1))<=10)
  assert.equal(score(t,fake(),'fall',1),0)
})
test('the style event keeps its old fields and adds the new ones; outside the park nothing is scored',()=>{
  const v=land(fake({spin:Math.PI*4,axis:1,flip:2*Math.PI,grabTime:.4,grabKind:2}),{mode:'park'},false)
  for(const k of ['clean','angle','points','grab','late','name','axis','degrees','switch','landing','combo'])assert.ok(k in v,k)
  assert.equal(v.name,'Cork 720 Japan')
  assert.equal(v.grab,'Japan')
  const r=fake({grabTime:.4,grab:.9}),free=land(r,{mode:'free'},false)
  assert.equal(free.points,0)
  assert.equal(r.points,0)
  assert.equal(free.landing,'clean','outside the park a hand on the skis at the snow costs nothing, as in 2.7')
  assert.equal(free.late,false)
  assert.ok(free.grab,'the grab is still named')
  assert.ok(worth(free)&&!worth({...free,grab:'',scored:false}))
  assert.equal(hint(free),'')
  // In the park it is still a fall.
  assert.equal(land(fake({grabTime:.4,grab:.9}),{mode:'park'},false).landing,'fall')
})
test('racers tucked over the rolls never stagger: no sketchy landings or falls outside the park',()=>{
  let reached=0,landings=0
  for(const mode of ['downhill','cross','race','free'])for(let n=0;n<mountains.length;n+=2)for(const i of [0,2]){
    const c=makeCourse(n,i,{},mode),r=spawn(c,false),u=still()
    u.tuck=true
    let most=0
    for(let k=0;k<200000&&!r.ended;k++){
      tick(r,c,u,step,true,(e,v)=>{
        if(e!=='style')return
        landings++
        assert.equal(v.landing,'clean',mode+' '+c.name)
        assert.equal(v.points,0)
      })
      most=Math.max(most,r.grab)
    }
    reached+=Number(most>.6)
    assert.equal(r.falls,0,mode+' '+c.name)
  }
  // The hands did go down for the skis over the rolls, as they always have.
  assert.ok(reached>3&&landings>20,reached+' '+landings)
})
test('checking speed with the brake down the in-run is a straight air, not a backflip into the snow',()=>{
  for(const cap of [9,15])for(let n=0;n<mountains.length;n++)for(let i=0;i<5;i++){
    const c=makeCourse(n,i,{},'park'),K=c.kicker,r=spawn(c,false),u=still()
    let style=null
    for(let k=0;k<90000&&!r.ended&&!style;k++){
      const before=K.d-r.d
      // Brake whenever over the cap on the snow; let go in the air.
      u.brake=r.contact&&before<150&&before>-2&&r.speed>cap
      tick(r,c,u,step,true,(e,v)=>{if(e==='style'&&r.d>K.d)style=v})
    }
    assert.equal(style.name,'Straight air',mountains[n].name+' '+i+' at '+cap)
    assert.equal(r.falls,0)
  }
})
test('on the co-op park line, a free ride scores its jumps for the air bonus',()=>{
  const c=shiftScene({n:0,r:1,tuning:{jumps:150},mode:'free',park:true}),r=spawn(c,false),u=still()
  assert.equal(c.mode,'free')
  assert.ok(c.park)
  assert.equal(shiftScene({n:0,r:1,tuning:{},mode:'free'}).park,false)
  const styles=[]
  for(let k=0;k<200000&&!r.ended;k++){
    // An ollie at each roll.
    u.jump=r.contact&&c.rolls.some(roll=>roll.d-r.d>0&&roll.d-r.d<1.2)
    tick(r,c,u,step,true,(e,v)=>{if(e==='style')styles.push(v)})
  }
  assert.ok(styles.length>2&&styles.every(v=>v.scored))
  const pose=encodeState(r)
  assert.ok(r.points>0&&pose[19]===r.points,String(r.points))
  const job={role:'school',stars:3,success:true,detail:'40 turns',credits:55}
  assert.ok(shiftPay(job,{park:true},pose[19]).credits>55)
  // Off the park line nothing is scored, as before.
  const plain=makeCourse(0,1,{jumps:150},'free'),q=spawn(plain,false)
  for(let k=0;k<200000&&!q.ended;k++){u.jump=q.contact&&plain.rolls.some(roll=>roll.d-q.d>0&&roll.d-q.d<1.2);tick(q,plain,u,step,true,()=>{})}
  assert.equal(q.points,0)
})
test('the landing sound follows the grade, and plain air outside the park adds nothing to its thump',()=>{
  const kinds=v=>shots('style',v).map(s=>s[0]+':'+s[1]).join(' ')
  const bite=kinds({clean:true,late:false,landing:'clean',scored:true})
  const scrape=kinds({clean:true,late:false,landing:'sketchy',scored:true})
  assert.match(bite,/burst:highpass/)
  assert.match(scrape,/clip:knock/,'a sketchy landing scrapes, though the rider stayed up')
  assert.doesNotMatch(scrape,/highpass/)
  assert.equal(kinds({clean:false,late:false,landing:'fall',scored:true}),scrape)
  // Every roll in a race: the land thump alone, as in 2.7.
  assert.equal(shots('style',{clean:true,late:false,landing:'clean',scored:false,grab:''}).length,0)
  // A grab shown outside the park still bites.
  assert.equal(kinds({clean:true,landing:'clean',scored:false,grab:'Indy'}),bite)
  // The older shape still works.
  assert.equal(kinds({clean:true}),bite)
  assert.equal(kinds({clean:false}),scrape)
  // A whole skier-cross run tucked over the rollers: never a scrape, and
  // nothing but the thump unless a grab is called out.
  let quiet=0
  for(const tuck of [true,false]){
    const c=makeCourse(0,2,{},'cross'),r=spawn(c,false),u=still()
    u.tuck=tuck
    for(let k=0;k<200000&&!r.ended;k++)tick(r,c,u,step,true,(e,v)=>{
      if(e!=='style')return
      const s=kinds(v)
      if(v.grab)assert.equal(s,bite);else{assert.equal(s,'');quiet++}
    })
  }
  assert.ok(quiet>3,String(quiet))
})
test('tricks are deterministic: the same inputs give the same run',()=>{
  const a=kicker(4,1,{lip:'tuck',steer:-1,hold:1.1}),b=kicker(4,1,{lip:'tuck',steer:-1,hold:1.1})
  assert.deepEqual(a.style,b.style)
  assert.equal(a.r.points,b.r.points)
  assert.equal(a.r.x,b.r.x)
})
