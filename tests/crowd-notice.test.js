import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../src/scenery.js'
import {makeCourse} from '../src/trails.js'
import {Crowd,folkAt,place} from '../src/folk.js'

const fps=30,hyp=Math.hypot
const hill=(m,r,mode='free',decor=1)=>{const c=makeCourse(m,r,{},mode);c.decor=decor;const crowd=new Crowd(new T.Group(),c);crowd.setDetail(2);return {c,crowd,r:c.skier={x:0,d:0,yaw:0,speed:0,down:0,contact:true,air:0,jump:0,slip:0,skid:0,edge:0}}}
const standers=crowd=>crowd.plan.list.filter(a=>a.type==='stand'&&a.say&&!a.base&&a.d>60)
// A rider past somebody at the side of the run, `by` metres from them, once for each of many people. Returns what everybody near did at the most.
function passBy(change,{by=1.4,speed=14,seconds=5,decor=1}={}){
  const did=[]
  for(const [m,r] of [[0,4],[3,0],[6,4],[9,1]]){
    const {c,crowd,r:rider}=hill(m,r,'free',decor)
    let t=600
    for(const a of standers(crowd)){
      const s=Math.sign(a.x-c.center(a.d)),most={},at={x:a.x,d:a.d}
      for(let i=0;i<seconds*fps;i++){
        t+=1/fps
        Object.assign(rider,{x:a.x-s*by,d:a.d-16+speed*i/fps,yaw:0,speed,down:0,contact:true,air:0,jump:0,slip:0,skid:0,edge:0});change?.(rider,i/fps,a,s)
        crowd.update(t,rider.d)
        const q=crowd.spot[a.i];assert.ok(q.x===at.x&&q.d===at.d,'they stay where they are')
        for(const k of ['back','guard','clap','cheer','whistle','call','wave','woe','mind'])most[k]=Math.max(most[k]||0,q[k]||0)
      }
      did.push(most);t+=40
    }
  }
  return {did,share:k=>did.filter(q=>q[k]>.6).length/did.length}
}
test('whoever stands by leans back from a rider who comes close and fast, most of them but not all, and nobody does on the smaller settings',()=>{
  const near=passBy(),slow=passBy(null,{speed:4}),far=passBy(null,{by:7}),eco=passBy(null,{decor:0})
  assert.ok(near.did.length>20&&near.share('back')>.6&&near.share('back')<.95,`${near.did.length} people, ${near.share('back')} leaned back`)
  assert.equal(slow.share('back')+far.share('back')+eco.share('back')+eco.share('guard'),0)
  assert.equal(near.share('guard')+near.share('clap')+near.share('call'),0,'and nothing they have no reason for')
})
test('a hand goes up against flying snow, on the side it is thrown to',()=>{
  const skid=side=>passBy((r,t,a,s)=>{Object.assign(r,{slip:.6,skid:.6,edge:-side*s*.6})},{by:2.5,speed:9})
  // Right is where x grows when they look down the hill: thrown to the side somebody stands on, or away from them.
  const a=skid(1).share('guard'),b=skid(-1).share('guard')
  assert.ok(Math.max(a,b)>.7&&Math.max(a,b)<1&&Math.min(a,b)<.1,`${a} ${b}`)
})
test('a big jump is clapped, whistled and cheered at by some, a hop by nobody',()=>{
  const jump=high=>passBy((r,t)=>{r.speed=Math.min(14,r.speed);if(t>.6&&t<.6+high)Object.assign(r,{contact:false,air:t-.6,jump:1.2});if(t>2)r.speed=3},{by:6,seconds:7})
  const big=jump(1.3),hop=jump(.6),all=k=>big.share(k)
  assert.ok(all('clap')>.1&&all('whistle')>.05&&all('cheer')+all('wave')>.1&&all('clap')+all('whistle')+all('cheer')+all('wave')<.95,JSON.stringify(['clap','whistle','cheer','wave'].map(all)))
  assert.equal(hop.share('clap')+hop.share('whistle')+hop.share('cheer'),0)
})
test('some call out to a rider who stays down, and nobody to one who is up again at once',()=>{
  const {share}=passBy((r,t,a)=>{r.d=a.d-4;r.speed=0;r.down=1},{by:6,seconds:9})
  assert.ok(share('call')>.25&&share('call')<.8,`${share('call')}`)
  const late=passBy((r,t,a)=>{r.d=a.d-4;r.speed=0;r.down=t<1.5?1:0},{by:6,seconds:9});assert.equal(late.share('call'),0)
})
test('a skier who is cut off wobbles, stops where they are, shakes their head and skis on; and nobody jumps for it',()=>{
  let cuts=0,shook=0,on=0,stood=0
  for(const [m,r] of [[0,4],[3,0],[4,2],[9,1]]){
    const {c,crowd,r:rider}=hill(m,r),{list}=crowd.plan;let t=600
    for(const a of list.filter(a=>a.type==='cruise'&&!a.school&&!a.sled&&a.v>4).slice(0,14)){
      // Come up beside them while they ski, by, and across their way.
      let q;for(let i=0;i<200;i++){t+=.5;q=place(crowd.plan,a,t,c,{});const d=place(crowd.plan,a,t+3,c,{});if(q.show&&q.d>80&&!q.k&&!d.k&&d.show&&d.d<c.length-80)break}
      const by=q.x-c.center(q.d)+3.2;let was=null,cut=null,still=0
      for(let i=0;i<11*fps;i++){
        t+=1/fps;q=crowd.spot[a.i]??q
        const over=Math.min(.4,Math.max(0,i/fps-2));rider.d=i?rider.d+(a.v+4)/fps:q.d-8
        Object.assign(rider,{x:c.center(rider.d)+by-9*over,yaw:over&&over<.4?-.6:0,speed:a.v+4})
        crowd.update(t,rider.d);const p=crowd.spot[a.i],e=c.held.cut.get(a.i)
        if(e?.me&&t-e.t<.1&&!cut){cut=e;cuts++}
        if(was&&p.show){ // more than 60 m is another round
          const v=hyp(p.x-was.x,p.d-was.d);assert.ok(v<1.2||v>60,`${m}/${r} ${a.i} jumped ${v}`);if(cut&&c.held.rate[a.i]===0&&t-cut.t>1.5){still++;assert.ok(v<.001,`slid ${v} standing`)}
        }
        if(cut&&Math.abs(p.shake)>.3)shook++
        if(cut&&t-cut.t>4&&p.speed>.5){on++;break}
        was={x:p.x,d:p.d}
      }
      if(still>30)stood++
      t+=60
    }
  }
  assert.ok(cuts>5&&stood>=.7*cuts&&shook>cuts*20&&on>=.8*cuts,`${cuts} cut off, ${stood} stood, ${shook} shakes, ${on} on again`)
})
test('nobody blocks the way out: whoever has come over or been cut off is never below a rider who gets up',()=>{
  let helped=0
  for(const [m,r] of [[0,4],[3,0],[7,3]])for(const [k,edge] of [-.9,-.4,0,.5,.92].entries()){
    const {c,crowd,r:rider}=hill(m,r),d=c.length*(.35+.1*k);Object.assign(rider,{d,x:c.center(d)+edge*c.half(d)})
    let blocked=0
    for(let i=0;i<34*fps;i++){
      const t=600+90*k+i/fps;rider.down=i<26*fps?1:0
      crowd.update(t,d)
      if(c.held.help)helped++
      if(rider.down)continue
      // Straight down, or half left or half right of it: one of them is free.
      const people=folkAt(c,t,d-1,d+7),free=[-.7,0,.7].some(way=>people.every(p=>{const u=(p.x-rider.x)*Math.sin(way)+(p.d-d)*Math.cos(way),w=(p.x-rider.x)*Math.cos(way)-(p.d-d)*Math.sin(way);return u<0||u>6||Math.abs(w)>.75}))
      blocked=free?0:blocked+1
      assert.ok(blocked<.5*fps,`${m}/${r} at ${d}: shut in`)
    }
  }
  assert.ok(helped>500,`${helped}`)
})
