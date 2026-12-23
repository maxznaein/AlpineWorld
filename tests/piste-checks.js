// What every piste a player can choose must pass, for sixty-runs.test.js and solo-runs.test.js.
import assert from 'node:assert/strict'
import {reach} from '../src/trails.js'
import {levelFor,limits,steepness} from '../src/identity.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {pilot,classic} from '../src/goals.js'
import {colliders,contact} from '../src/solids.js'
import {clearOf,propsOf,sceneryPlan} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {chunkRows,snowRow} from '../src/alpine.js'
import {solidsOf} from '../src/signage.js'

// The colour its steepness earns, on the snow itself too on a green; in reach; no sharp bend; no blind drop on a green or blue.
export function honest(c){
  const s=steepness(c)
  if(c.itinerary)assert.ok(s.steep>limits.red&&s.narrow<=7.05&&c.wild,c.name)
  else assert.equal(levelFor(s.steep),c.level,`${c.name}: steepest 60 m ${(100*s.steep).toFixed(1)}%`)
  if(c.level==='green'){
    assert.ok(steepness(c,100,15).steep<=limits.green,c.name+' finish')
    // And the snow itself down the middle, side lines and small jumps and all.
    const snow=steepness(Object.create(c,{middle:{value:d=>c.heightAt(c.center(d),d)}}),100,15).steep
    assert.ok(snow<=limits.green+.0005,`${c.name}: ${(100*snow).toFixed(1)}% on the snow itself`)
  }
  for(let d=-20;d<c.length+40;d+=3)assert.ok(Math.abs(c.center(d))+c.half(d)+reach<116,`${c.name} is too far out at ${d}`)
  for(let d=110;d<c.length-90;d+=2){
    const k=Math.abs(c.center(d-6)-2*c.center(d)+c.center(d+6))/36,slope=(c.center(d+1)-c.center(d-1))/2
    assert.ok(k<1e-9||(1+slope*slope)**1.5/k>=30,`${c.name} bends too sharply at ${d}`)
  }
  // From standing eyes (1.7 m) the snow of the next 45 m is never hidden deeper than this, down the middle and through
  // the side lines (a blue of v52 hides 2.19 m there).
  const most={green:1.25,blue:1.65}[c.level]
  if(most)for(const o of [-.6,-.35,0,.35,.6]){
    const snow=d=>c.heightAt(c.center(d)+o*c.half(d),d),deepest=o&&c.level==='blue'?2.1:most
    for(let d=30;d<c.length-50;d+=4){
      const eye=snow(d)+1.7
      let line=-9
      for(let a=3;a<=45;a+=1.5){
        const y=snow(d+a);line=Math.max(line,(y-eye)/a)
        assert.ok(eye+line*a-y<deepest,`${c.name}: ${(eye+line*a-y).toFixed(2)} m of blind drop at ${d+a}, ${o} of the way out`)
      }
    }
  }
}
// No tree, rock, hut or sign in it.
export function nothingIn(c){
  const plan=sceneryPlan(c),trees=plantings(c,clearOf(c,plan))
  for(const o of colliders(c,propsOf(c,plan,trees),solidsOf(c)))for(let d=Math.max(0,o.d-o.R);d<=Math.min(c.length,o.d+o.R);d+=.5){
    const x=o.x-c.center(d),w=c.half(d)
    // Every half metre from the edge to the middle, where the prop comes that near.
    if(Math.abs(x)-o.R<w)for(let k=0;k<w;k+=.5)assert.ok(!contact(o,c.center(d)+(Math.sign(x)||1)*(w-k),d,0),`${c.name}: a ${o.kind} at ${o.d|0} stands in the piste`)
  }
  // A hut's plinth goes 4.5 m down, and it is not up to its roof in a wall.
  for(const q of plan.sections)for(const h of q.chalets)if(!h.landmark)for(const e of [-3,3])assert.ok(Math.abs(c.heightAt(h.x+e,h.d)-h.y)<4.5,`${c.name}: the hut at ${h.d|0} hangs or is buried`)
  for(const t of trees)assert.ok(t.d<0||t.d>c.length||Math.abs(t.x-c.center(t.d))>=c.half(t.d),`${c.name}: a tree at ${t.d|0}`)
}
// The test rider reaches the lift, through every gate.
export function getsDown(c,board){
  const q=spawn(c,board),u=still()
  for(let i=0;i<90000&&!q.ended;i++){const s=pilot(c,q);u.steer=s??0;tick(q,c,u,step,s===null,undefined,classic)}
  assert.ok(q.ended,`${c.name} ${c.mode} ${board?'board':'skis'} at ${Math.round(q.d)} of ${c.length}`)
  assert.equal(q.index,c.gates.length)
}
// A slow rider gets out of every side line.
export function letsOut(c){
  // Where one rides in each kind of line, as a share of the half width.
  const out={w:.5,g:.52,b:.6,u:.5,s:.1}
  for(const q of c.identity.lines){
    const x=spawn(c,false),u=still(),across=d=>q.side*out[q.kind]*c.half(d)
    x.d=q.a+.3*q.L;x.x=c.center(x.d)+across(x.d);x.y=x.ground=c.heightAt(x.x,x.d);x.speed=3;x.time=5;x.yaw=c.direction(x.d)
    for(let i=0;i<120*90&&x.d<q.a+q.L+8;i++){
      const t=x.d+6
      u.steer=Math.max(-1,Math.min(1,2*(Math.atan2(c.center(t)+across(t)-x.x,6)-x.yaw)));u.brake=x.speed>4;u.tuck=x.speed<1
      tick(x,c,u,step,false)
    }
    assert.ok(x.d>=q.a+q.L+8,`${c.name}: stopped in the side line at ${x.d|0}`)
  }
}
// A careful rider glides over every flat of a green or a blue without a push of the poles.
export function glides(c){
  if(c.level==='green'||c.level==='blue')for(const o of [-.5,0,.5])for(let d=110;d<c.length-90;d+=10)if(c.middle(d)-c.middle(d+40)<1.6){
    const q=spawn(c,false),u=still(),x=d=>c.center(d)+o*c.half(d)
    q.d=d-60;q.x=x(q.d);q.y=q.ground=c.heightAt(q.x,q.d);q.speed=7;q.time=5;q.yaw=c.direction(q.d)
    for(d+=140;q.d<d&&!q.ended;){
      u.steer=Math.max(-1,Math.min(1,2*(Math.atan2(x(q.d+8)-q.x,8)-q.yaw)));u.brake=q.speed>7
      tick(q,c,u,step,false)
      assert.ok(q.speed>1,`${c.name}: left standing at ${q.d|0}, ${o} of the way out`)
    }
  }
}
// No side line throws a rider who links turns off a green or a blue, and the snow is drawn where it is ridden.
export function carries(c){
  const most={green:1.5,blue:3}[c.level] // over the snow below
  // Five riders, each a second behind the last in the turn: a gully throws whoever leaves it square on.
  if(most)for(let k=0;k<5;k++)for(let q=spawn(c,false),u=still(),i=0;i<120*600&&!q.ended;i++){
    const t=q.d+14
    u.steer=Math.max(-1,Math.min(1,2.2*(Math.atan2(c.center(t)+Math.sin((q.time+k)*1.2566)*.8*c.half(t)-q.x,14)-q.yaw)));u.brake=q.speed>16;u.tuck=q.speed<3
    tick(q,c,u,step,false)
    assert.ok(q.y-c.heightAt(q.x,q.d)<most,`${c.name}: thrown ${(q.y-c.heightAt(q.x,q.d)).toFixed(1)} m high at ${q.d|0}`)
  }
  for(const l of c.identity.lines)for(let j=0;j<l.L*chunkRows(c)/90;j+=3){
    const d=l.a+j*90/chunkRows(c),m=c.center(d),row=snowRow(c,d,[]).filter(([o])=>Math.abs(o)<=c.half(d)+.01)
    for(let i=1;i<row.length;i++)assert.ok(Math.abs((row[i][1]+row[i-1][1])/2-c.heightAt(m+(row[i][0]+row[i-1][0])/2,d))<.2,`${c.name}: drawn off the snow at ${d|0}`)
  }
}
// The measure of 47-alike.mjs: length, gradient, steepest pitch, bends, width and its range, rolls, flats, side walls.
export function measured(courses){
  const all=courses.map(c=>{
    const L=c.length,f=c.middle,S=4,sides=[]
    let turn=0,narrow=1e9,broad=0,width=0,count=0,rolls=0,steep=0,flat=0
    for(let d=110;d<L-90;d+=S){
      const g=(f(d)-f(d+S))/S,w=c.half(d)
      turn+=Math.abs(Math.atan(c.center(d+S)-c.center(d))-Math.atan(c.center(d)-c.center(d-S)))/S
      rolls+=Math.abs(g-(f(d+S)-f(d+2*S))/S);steep=Math.max(steep,(f(d)-f(d+60))/60);if(g<.03)flat++
      narrow=Math.min(narrow,w);broad=Math.max(broad,w);width+=w;count++
      for(const s of [-1,1])sides.push((c.heightAt(c.center(d)+s*(w+14),d)-f(d))/14)
    }
    const mean=sides.reduce((a,b)=>a+b)/sides.length,spread=Math.sqrt(sides.reduce((a,b)=>a+(b-mean)**2,0)/sides.length)
    return {r:c.route,n:c.mountain,name:c.name,v:[L,c.drop/L,steep,turn/count,width/count,broad/narrow,rolls/count,flat/count,mean,spread]}
  })
  const scale=all[0].v.map((_,i)=>{const m=all.reduce((a,p)=>a+p.v[i],0)/all.length;return [m,Math.sqrt(all.reduce((a,p)=>a+(p.v[i]-m)**2,0)/all.length)]})
  for(const p of all)p.z=p.v.map((v,i)=>(v-scale[i][0])/scale[i][1])
  return all
}
export const apart=(p,q)=>Math.hypot(...p.z.map((v,i)=>v-q.z[i]))
export const plain=p=>p.z[3]+p.z[5]+p.z[6]+p.z[9]
