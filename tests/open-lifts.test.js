// The lifts of the open mountains (open-lifts.js): every piste brings its rider
// to one, each is boarded, ridden and left at the top, and from there it goes on.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape,contact} from '../src/solids.js'
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'
import {chairRide} from '../src/chair-ride.js'
import {gondolaRide} from '../src/gondola-view.js'
import {OpenLifts} from '../src/open-lifts.js'
import {OpenScenery} from '../src/open-view.js'
import {Atmosphere} from '../src/alpine.js'
import {mid} from './open-checks.js'
import {place} from '../src/folk.js'
const {abs,min,max,hypot,atan2,sin,cos}=Math

// The station signs are painted on a canvas.
const paint=new Proxy({},{get:(_,n)=>n.startsWith('create')?()=>({addColorStop(){}}):n==='measureText'?()=>({width:50}):n==='getImageData'?()=>({data:new Uint8ClampedArray(4)}):()=>{},set:()=>true})
globalThis.document??={createElement:()=>({getContext:()=>paint,width:0,height:0})}
globalThis.addEventListener??=()=>{}
// Whoever is on the way from the gate up the lane of lift l now.
const lane=(plan,l,c)=>plan.list.flatMap(a=>{const o=place(plan,a,l.time-l.ahead,c,{});return o.show&&a.on.l.kind==='gone'&&a.on.l.lift===l.id?[[o.x,o.d,a]]:[]})
for(const map of openMountains){
  const c=map.openCourse(null,shape),{lines,length}=c,scene=new T.Scene(),none={update(){}}
  scene.userData.drawHooks=new Set()
  const w={c,scene,time:3,wind:0,idle:{},mode:'ride',liftSeat:null,liftDone:false,camera:new T.PerspectiveCamera(),field:none,scenery:none,sky:none,
    rider:{root:new T.Group(),colors:{deck:'#ff0000',pants:'#222222'}},present(){}}
  const lifts=w.lift=new OpenLifts(w,c)
  lifts.setDetail(1)
  const put=(r,x,d,yaw=0,speed=0)=>{Object.assign(r,{x,d,yaw,speed,vy:0,contact:true});c.follow(r);r.y=r.ground=c.heightAt(x,d);return r}

  test(map.name+': every piste brings its rider to its lift, with the steering aid and by hand',()=>{
    for(const [i,q] of lines.entries())for(const assist of [false,true]){
      const r=put(spawn(c,i%2>0),mid(q,q.to-260),q.to-260,0,8),trip=roamRide(c),l=lifts.all.find(l=>l.id===q.lift),[D,X]=l.board
      let t=0,at
      for(;t<90;t+=step){
        const on=r.d<q.to-8,look=12+.7*r.speed,x=on?mid(q,min(q.to,r.d+.8*look)):X,d=on?r.d+.8*look:D,gap=hypot(X-r.x,D-r.d)
        const turn=atan2(x-r.x,d-r.d)-r.yaw,to=atan2(sin(turn),cos(turn))
        // Held on past across the hill, a turn is a stop.
        trip.step(r,{steer:abs(r.yaw)>1.42&&to*r.yaw>0?0:max(-1,min(1,2.4*to)),brake:r.speed>(on?10:min(10,3.5+.18*gap)),tuck:r.speed<(on?4:2.6)},step,assist,{gentle:true})
        at=lifts.near(r)
        if(at?.lift===l&&at.ready)break
      }
      assert.ok(at?.ready&&at.lift===l,`${q.name}${assist?' with the aid':''}: ended at ${r.x.toFixed(0)}, ${r.d.toFixed(0)}, not at ${l.name}`)
    }
  })

  test(map.name+': too fast, fallen or on the wrong side of the station nobody boards; too low in the village anybody does',()=>{
    const r=spawn(c,false)
    for(const l of lifts.all){
      const [d,x]=l.board
      assert.deepEqual(lifts.near(put(r,x,d,0,2)),{lift:l,ready:true},l.id)
      assert.equal(lifts.near(put(r,x,d,0,9)).ready,false)
      assert.equal(lifts.near({...put(r,x,d),down:1}),null)
      if(l.id!=='gondola')assert.equal(lifts.near(put(r,x-l.reach[1]-1,d)),null)
      // Whoever stands there stands free.
      c.follow(put(r,x,d));assert.ok(!c.solids.some(o=>contact(o,x,d,.4)),l.id+' board')
      const [D,X]=l.leave;c.follow(put(r,X,D));assert.ok(!c.solids.some(o=>contact(o,X,D,.4)),l.id+' leave')
    }
    assert.equal(lifts.near(put(r,-200,length+60)).lift,lifts.gondola)
    assert.equal(lifts.near(put(r,-200,3000)),null)
  })

  test(map.name+': the walls of the big stations keep a rider out, though their middle is 13 m away',()=>{
    const halls=[]
    for(const [D,X] of [lifts.gondola.from,lifts.gondola.to]){c.follow({x:X,d:D,time:1});halls.push(...c.solids.filter(o=>o.R>10))}
    assert.ok(halls.length)
    for(const o of halls){
      const r=put(spawn(c,false),o.x+.3,o.d-o.R-9,0,9),trip=roamRide(c)
      for(let t=0;t<4;t+=step){trip.step(r,{steer:0},step,false,{gentle:true});assert.ok(!(contact(o,r.x,r.d)?.pen>.3),`${r.d.toFixed(1)}, in the wall of the building at ${o.d.toFixed(0)}`)}
    }
  })

  test(map.name+': each lift is boarded where it stands, ridden to its top and left there, without a jump',()=>{
    const dt=1/30,far=(a,b)=>hypot(a.x-b.x,a.d-b.d,a.y-b.y)
    for(const l of lifts.all){
      const r=put(spawn(c,false),l.board[1]+3,l.board[0]-1,0,3),trip=lifts.trip(l,r)
      let last={x:r.x,d:r.d,y:r.y},p,most=0
      const go=()=>{w.time+=dt;lifts.update(w.time,c.at.d)}
      for(let i=0;trip.phase!=='riding';i++){
        assert.ok(i<60/dt,l.id+' is never boarded')
        go();p=trip.lowerAt(w.time+lifts.ahead);most=max(most,far(p,last));last=p
      }
      assert.ok(most<.45,`${l.id}: ${most.toFixed(2)} m in a frame on the way in`)
      trip.rideAt(w.time+lifts.ahead)
      Object.assign(w,{mode:'lift',liftSeat:null,liftDone:false,liftOff:null}) // as World.view
      if(l.kind==='chair'){
        assert.equal(lifts.chairs,l.front)
        for(let i=0;!w.liftDone;i++){assert.ok(i<240/dt,l.id+' takes too long');w.time+=dt;chairRide(w,dt)}
        last={x:w.camera.position.x,d:-w.camera.position.z,y:c.heightAt(w.camera.position.x,-w.camera.position.z)}
        assert.ok(abs(last.d-l.d0)<9,`${l.id} lets go at ${last.d.toFixed(0)}`)
      }else if(l.kind==='gondola'){
        let i=0;w.roamGondola=trip;trip.aboard=true
        while(!trip.rideAt(w.time+lifts.ahead)){assert.ok(i++<240/dt,'the gondola takes too long');w.time+=dt;gondolaRide(w,dt)}
        // Built with the plain forms of Medium and below too.
        assert.ok(w.cabin.children.length)
        w.roamGondola=null;last=null
      }else last=null // the tow itself is dragFrame's in world.js
      trip.startExit();w.mode='ride'
      assert.equal(lifts.ridden,null)
      most=0
      for(let i=0;trip.phase!=='done';i++){
        assert.ok(i<60/dt,l.id+' is never left')
        go();p=trip.upperAt(w.time+lifts.ahead);if(last)most=max(most,far(p,last));last=p
      }
      assert.ok(most<(l.kind==='chair'?.8:.45),`${l.id}: ${most.toFixed(2)} m in a frame on the way out`)
      assert.ok(hypot(p.x-l.leave[1],p.d-l.leave[0])<1.5,`${l.id} is left at ${p.x.toFixed(0)}, ${p.d.toFixed(0)}`)
    }
  })

  test(map.name+': a ride skipped to the top, at any moment, is got off as a whole one is: no chair passes through the skier',()=>{
    const dt=1/30
    for(const l of lifts.chairlifts){
      const {track}=l.view,gap=track.total/l.view.count
      // How near a chair comes to the skier in the first two seconds off it.
      const nearest=skip=>{
        const r=put(spawn(c,false),l.board[1]+3,l.board[0]-1,0,3),trip=lifts.trip(l,r)
        for(;trip.phase!=='riding';){w.time+=dt;lifts.update(w.time,c.at.d);trip.lowerAt(w.time+lifts.ahead)}
        trip.rideAt(w.time);Object.assign(w,{mode:'lift',liftSeat:null,liftDone:false,liftOff:null})
        if(skip)for(let i=0;i<skip;i++){w.time+=dt;chairRide(w,dt)}
        else while(!w.liftDone){w.time+=dt;chairRide(w,dt)}
        trip.startExit();w.mode='ride'
        let near=1e9
        for(let i=0;i<60;i++){
          w.time+=dt;lifts.update(w.time,c.at.d);const p=trip.upperAt(w.time)
          for(let k=0;k<l.view.count;k++){const q=track.sample((l.time*l.view.speed+k*gap)%track.total).point;near=min(near,hypot(q.x-p.x,-q.z-p.d))}
        }
        return near
      }
      const whole=nearest(0)
      const skipped=[1,20,40,60,80].map(nearest),say=[whole,...skipped].map(v=>v.toFixed(2)).join(' ')
      assert.ok(min(...skipped)>whole-.15,l.id+': '+say)
    }
  })

  test(map.name+': whoever queues goes up the lane to the chair or bar that takes them, and that one carries them; none is left empty for it',()=>{
    for(const l of lifts.all.filter(l=>l.every)){
      // Somebody stands off to the side of the station, and looks on.
      const {plan}=lifts.folk.chairs.crowd,wheel=l.view.track?.nodes.at(-1);let was=new Map(),n=0
      c.follow({x:l.at.x+30,d:l.at.d+20});c.at.x=l.at.x+30;c.at.d=l.at.d+20
      w.time=700;w.mode='ride';lifts.update(w.time,c.at.d)
      for(;w.time<1500&&n<6;w.time+=.25){
        lifts.update(w.time,c.at.d)
        const here=new Map()
        for(const [x,d,a] of lane(plan,l,c))here.set(a,[x,d])
        for(const [a,p] of was)if(!here.has(a)){
          assert.ok(hypot(p[0]-l.at.x,p[1]-l.at.d)<1.2+.8*(l.per-1),`${l.name}: gone ${hypot(p[0]-l.at.x,p[1]-l.at.d).toFixed(1)} m from it`)
          // The one that has just come by has them on it.
          const t=l.first+Math.round((l.time-.125-l.first)/l.every)*l.every
          assert.ok(abs(l.time-.125-t)<.3,`${l.name}: gone with nothing there`)
          assert.ok(lifts.aboard(l,t),`${l.name}: it goes up empty`)
          assert.ok(lifts.aboard(l,t).length<=l.per,`${l.name}: more on it than there is room for`)
          if(wheel){
            const v=l.view,ch=v.chairs.reduce((a,b)=>hypot(a.point.x-l.at.x,a.point.z+l.at.d)<hypot(b.point.x-l.at.x,b.point.z+l.at.d)?a:b)
            w.time+=1.5;lifts.update(w.time,c.at.d);v.party(ch,v.chairs.indexOf(ch),l.time);assert.ok(ch.mask,`${l.name}: nobody drawn on it`);here.clear()
          }
          n++;break
        }
        was=here
      }
      assert.ok(n>=3,`${l.name}: ${n} seen getting on`)
    }
    w.time=3
  })

  test(map.name+': the rider gets a chair or bar nobody has, stands alone at the line, and those ahead stay on theirs',()=>{
    const {plan}=lifts.folk.chairs.crowd
    for(const l of lifts.all.filter(l=>l.every)){
      let met=0
      c.follow({x:l.at.x+30,d:l.at.d+20});c.at.x=l.at.x+30;c.at.d=l.at.d+20
      w.time=700;w.mode='ride';lifts.update(w.time,c.at.d)
      for(;w.time<1300;w.time+=1.5){
        lifts.update(w.time,c.at.d)
        const q=lifts.staged(l),t=l.time-q.x*l.every/q.gap
        for(const late of [0,l.first-3.4/2.4])if(l===lifts.tow||!late)assert.ok(!lifts.aboard(l,t+late),`${l.name}: somebody has it already`)
        // Getting on: `at` is in the middle of the lift by then.
        const {x,d}=c.at;met+=lane(plan,l,c).some(([x,d])=>hypot(x-l.at.x,d-l.at.d)<1)
        c.at.x=l.x(l.at.d);c.at.d=l.at.d+.5;lifts.ridden=l
        assert.ok(!lane(plan,l,c).some(([x,d])=>hypot(x-l.at.x,d-l.at.d)<1),`${l.name}: somebody stands where the rider does`)
        Object.assign(c.at,{x,d});lifts.ridden=null
      }
      assert.ok(met>5,`${l.name}: ${met}`)
    }
    // The clock of a lift runs ahead while it is ridden.
    const l=lifts.tow,now=Math.floor(l.time/l.every),on=()=>Array.from({length:30},(_,i)=>l.view.carries(now-i,60,0)),was=on()
    assert.ok(was.filter(Boolean).length>2)
    l.ahead+=9;l.time+=9;assert.ok(on().every((v,i)=>v?.[0]===was[i]?.[0]),'somebody changed bars');l.ahead-=9;l.time-=9
    w.time=3;lifts.update(w.time,c.at.d)
  })

  test(map.name+': chairs, cabins and towers keep clear of whoever skis',()=>{
    const piste=(x,d)=>c.nearest(x,d).own
    for(const l of map.lifts)for(const d of l.towers)assert.ok(piste(l.to[1]+(l.from[1]-l.to[1])*(d-l.to[0])/(l.from[0]-l.to[0]),d)>3,`${l.id}: a tower in a piste at ${d}`)
    for(const run of c.plan().nets)for(const [x,d] of run)assert.ok(piste(x,d)>1,`a net in a piste at ${x.toFixed(0)}, ${d.toFixed(0)}`)
    // Where a chair hangs lower than a tall rider's reach there is netting on either side.
    for(const l of lifts.chairlifts){
      const {track}=l.view
      for(let s=0;s<track.total;s+=2){
        const p=track.sample(s).point,d=-p.z,under=p.y-2.3-c.terrain(p.x,d)
        if(d>l.d0+26&&d<l.d1-26)assert.ok(under>2.6,`${l.id}: ${under.toFixed(1)} m under a chair at ${d.toFixed(0)}`)
      }
    }
    const {line}=lifts.gondola.view
    for(let s=0;s<line.length;s+=3){
      const p=line.at(s),under=line.ropeY(s)-3.2-c.terrain(p.x,p.d)
      if(s>48&&s<line.length-39)assert.ok(under>3,`the gondola: ${under.toFixed(1)} m under a cabin at ${p.d.toFixed(0)}`)
    }
  })

  test(map.name+': from the top of each lift it goes on by itself, for both sports',()=>{
    for(const [i,l] of lifts.all.entries())for(const board of [false,true]){
      const r=put(spawn(c,board),l.leave[1],l.leave[0],.4,3.2),trip=roamRide(c),near=lines.filter(q=>q.from<r.d+60&&q.to>r.d+170).sort((a,b)=>abs(mid(a,r.d+40)-r.x)-abs(mid(b,r.d+40)-r.x))
      const q=near[i%2];let t=0
      for(;t<80&&!(r.d>l.leave[0]+150&&c.piste);t+=step){
        const look=12+.7*r.speed,d=max(q.from+4,r.d+.8*look),to=max(-1.2,min(1.2,atan2(mid(q,d)-r.x,d-r.d)))-r.yaw
        trip.step(r,{steer:max(-1,min(1,2.4*to)),brake:r.speed>10,tuck:r.speed<4},step,false,{gentle:true})
      }
      // (The pilot steers blind for the next piste: it may walk into a station once on the way.)
      assert.ok(t<80&&r.falls<2,`from ${l.name}, ${board?'board':'ski'}: at ${r.x.toFixed(0)}, ${r.d.toFixed(0)}, ${r.falls} falls`)
    }
  })

  test(map.name+': at the last hour the huts and both ends of every lift are lit, and the pistes are not',()=>{
    const c=map.openCourse({hour:4,sky:0},shape),scene=new T.Scene(),blank=()=>new T.Texture();scene.userData.drawHooks=new Set()
    const s=new OpenScenery(scene,c,{spruce:blank(),boughs:blank(),noise:blank()},w.camera),own=new OpenLifts({...w,c,scene},c)
    s.setDecorDetail(2);s.update(0,true,1,'ultra')
    const {position:p,lit}=s.evening.geometry.attributes,near=[]
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),d=-p.getZ(i);if(![x,d,p.getY(i)].every(Number.isFinite))assert.fail('a lamp nowhere')
      if(lit.getX(i)<.5&&lit.getW(i)>0)assert.ok(c.nearest(x,d).own>0,`light on a piste at ${x.toFixed(0)}, ${d.toFixed(0)}`)
      if(lit.getX(i)===1)for(const [k,[D,X]] of map.lifts.flatMap(l=>[l.from,l.to]).entries())if(hypot(x-X,d-D)<25)near[k]=true
    }
    assert.equal(near.filter(Boolean).length,2*map.lifts.length,'a station without a lamp')
    own.dispose();s.dispose()
  })

  test(map.name+': the sky has its far valley, with fields and roads, except where the land ends in the sea',()=>{
    const c=map.openCourse(null,shape),scene=new T.Scene(),maps={spruce:new T.Texture(),boughs:new T.Texture(),noise:new T.Texture(),range:new T.Texture()};scene.userData.drawHooks=new Set();maps.range.image={width:64,height:32}
    const sky=new Atmosphere(scene,c,maps,'ultra'),s=new OpenScenery(scene,c,maps,w.camera)
    // In the order of world.js detail(), and again when the setting is changed.
    for(const tier of [2,1,0,2]){
      sky.setDecorDetail(tier);s.setDecorDetail(tier)
      const valley=scene.getObjectByName('Distant valley, roads and hamlets');assert.ok(valley)
      assert.equal(valley.visible,tier>0&&map.id!=='merrowfell')
    }
    s.dispose();sky.dispose()
  })
}
