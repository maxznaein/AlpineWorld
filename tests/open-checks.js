// What every open mountain has to keep (open-ground.js): the ground, the pistes and what stands on it, and that nobody
// can fall out or stay stuck. One call a mountain: `levels` its greens, blues, reds and blacks, `lifts` their kinds,
// `end` the x of the village lift, `starts` more places to set out from off the pistes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {contact,hard} from '../src/solids.js'
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'
const {abs,min,max,hypot,atan2}=Math

export const mid=(q,d)=>{const f=min(q.count-1.001,max(0,(d-q.from)/2)),i=f|0;return q.cx[i]+(q.cx[i+1]-q.cx[i])*(f-i)}
export function checks(c,{levels,lifts,end,starts}){
  const {map,lines,length}=c,{name,wide}=map,plan=c.plan()
  // Every metre along a piste, or beside its middle by a share of its half width: [x, d, height, metres skied].
  function walk(q,side=0){
    const out=[];let s=0
    for(let d=q.from;d<=q.to;d++){
      const m=(mid(q,d+1)-mid(q,d-1))/2,k=hypot(1,m),x=mid(q,d)+side*q.half/k,D=d-side*q.half*m/k,last=out.at(-1)
      if(last)s+=hypot(x-last[0],D-last[1])
      out.push([x,D,c.terrain(x,D),s])
    }
    return out
  }

  test(name+': one continuous piece of ground, 3.5 km long, 900 m wide, 900 m of drop',()=>{
    assert.ok(length>=3500&&2*wide>=900&&c.drop>=900,`${length} x ${2*wide}, ${c.drop} m down`)
    // A step throws a rider into the air. Where the ground has a kink, halve the stretch: a slope shrinks with it, a step does not.
    const even=(y,from,to,at)=>{
      for(let k=from,a=y(k-1),b=y(k-.5);k<to;k+=.5){
        const v=y(k)
        assert.ok(Number.isFinite(v))
        if(abs(a-2*b+v)>.03){
          let p=k-1,q=k,u=a,w=v
          while(q-p>5e-4){const m=(p+q)/2,h=y(m);if(abs(h-u)>abs(w-h)){q=m;w=h}else{p=m;u=h}}
          assert.ok(abs(w-u)<.015,`a step of ${abs(w-u).toFixed(2)} m in the ground, ${at} and ${p.toFixed(1)}`)
        }
        a=b;b=v
      }
    }
    for(let x=-wide+2;x<wide;x+=4)even(d=>c.terrain(x,d),-20,length+80,'x '+x)
    for(let d=-20;d<length+80;d+=4)even(x=>c.terrain(x,d),-wide,wide,'d '+d)
  })

  test(name+': its pistes have a name and a number each, and none is steeper than its colour',()=>{
    assert.deepEqual(['green','blue','red','black'].map(l=>map.pistes.filter(p=>p.level===l).length),levels)
    assert.equal(new Set(map.pistes.map(p=>p.name)).size,lines.length)
    assert.deepEqual(map.pistes.map(p=>p.n),lines.map((_,i)=>i+1))
    const most={green:.15,blue:.25,red:.4,black:.65}
    for(const q of lines){
      const w=walk(q)
      for(let i=0,j=0;i<w.length;i+=2){
        while(j<w.length-1&&w[j][3]-w[i][3]<60)j++
        const run=w[j][3]-w[i][3]
        if(run<60)break
        assert.ok((w[i][2]-w[j][2])/run<=most[q.level],`${q.name} at ${w[i][1]}: ${(100*(w[i][2]-w[j][2])/run).toFixed(1)}% over 60 m`)
      }
      for(let i=0;i+12<w.length-30;i+=3)assert.ok(w[i+12][2]<w[i][2]+.1,`${q.name} climbs at ${w[i][1]}`)
      // No blind drop: a rider who comes down a green or blue at 60 km/h and does nothing is never thrown off the snow.
      if(q.level==='green'||q.level==='blue')for(const side of [-.8,0,.8]){
        const w=walk(q,side)
        for(let i=3;i<w.length;i++){
          const a=(w[i-3][2]-w[i][2])/max(.1,w[i][3]-w[i-3][3])
          for(let k=i+1;k<w.length;k++){
            const s=w[k][3]-w[i][3],high=w[i][2]-a*s-4.905*(1+a*a)*(s/16.7)**2-w[k][2]
            if(high<=0&&s>1)break
            assert.ok(high<.75,`${q.name} throws riders at ${w[i][0].toFixed(0)}, ${w[i][1].toFixed(0)}`)
          }
        }
      }
    }
  })

  test(name+': the pistes split, join and cross, and each ends at its lift',()=>{
    const j=map.junctions,kinds=k=>j.filter(o=>o.kind===k)
    for(const k of ['split','join','cross'])assert.ok(kinds(k).length>=2,k)
    for(const o of j)for(const n of o.pistes)assert.ok(walk(lines[n-1]).some(([x,d])=>hypot(x-o.x,d-o.d)<60+lines[n-1].half),`${o.kind} at ${o.x}, ${o.d} lies on ${lines[n-1].name}`)
    // From the summit every piste can be reached by following the others.
    const reached=new Set([1])
    for(const _ of lines)for(const o of j)if(o.pistes.some(n=>reached.has(n)))o.pistes.forEach(n=>reached.add(n))
    assert.equal(reached.size,lines.length)
    for(const q of lines){
      const lift=map.lifts.find(l=>l.id===q.lift),[x,d]=walk(q).at(-1)
      assert.ok(lift&&hypot(lift.from[0]-d,lift.from[1]-x)<75,`${q.name} ends ${lift&&hypot(lift.from[0]-d,lift.from[1]-x).toFixed(0)} m from ${q.lift}`)
    }
    assert.deepEqual(map.lifts.map(l=>l.kind).sort(),lifts)
  })

  test(name+': nothing stands in a piste, and there is always a way between two trees',()=>{
    const s=new Map()
    for(const t of plan.trees){
      const k=Math.floor(t.x/3)+'/'+Math.floor(t.d/3)
      s.set(k,[...s.get(k)||[],t])
    }
    for(const t of plan.trees){
      assert.ok(c.border(t.x,t.d)>=3,`a tree in a piste at ${t.x}, ${t.d}`)
      const i=Math.floor(t.x/3),j=Math.floor(t.d/3)
      for(let u=-1;u<2;u++)for(let v=-1;v<2;v++)for(const o of s.get((i+u)+'/'+(j+v))||[])assert.ok(o===t||hypot(o.x-t.x,o.d-t.d)>=3)
    }
    for(const k of plan.rocks)assert.ok(c.border(k.x,k.d)>=k.r,`a rock in a piste at ${k.x}, ${k.d}`)
    for(const h of plan.huts)assert.ok(c.border(h.x,h.d)>=5,`a hut in a piste at ${h.x}, ${h.d}`)
    // Edge poles stand on the edge and never across another piste.
    for(const p of plan.poles)assert.ok(c.border(p.x,p.d)>-.9,`a pole in a piste at ${p.x}, ${p.d}`)
  })

  // A rider who follows a piste, or wanders down across everything.
  function ride(x,d,{board=false,assist=false,line=null,seed=1,most=.34*length}={}){
    const r=spawn(c,board),trip=roamRide(c),u={steer:0,brake:false,tuck:false,jump:false}
    Object.assign(r,{x,d});c.follow(r);r.y=r.ground=c.heightAt(x,d)
    let t=0,still=0,longest=0,inside=0,mark=[x,d,0]
    for(;t<most&&!trip.atBase;t+=step){
      const look=line?12+r.speed*.7:0
      let want
      if(line&&(r.d<line.to||r.speed>2))want=atan2((r.d<line.to?mid(line,min(line.to,r.d+look*.8)):end)-r.x,look*.8)
      else want=Math.sin(t*.3+seed)*.9+(r.speed<2?atan2(c.heightAt(r.x-3,r.d)-c.heightAt(r.x+3,r.d),max(.05,c.heightAt(r.x,r.d-3)-c.heightAt(r.x,r.d+3))):0)
      u.steer=max(-1,min(1,(max(-1.2,min(1.2,want))-r.yaw)*2.4));u.brake=r.speed>(line?{green:10,blue:12,red:15,black:15}[line.level]:13);u.tuck=r.speed<4
      trip.step(r,u,step,assist,{gentle:true})
      assert.ok(Number.isFinite(r.x+r.d+r.y+r.speed)&&abs(r.x)<=wide+1&&r.d>=-1,`out of the world at ${r.x}, ${r.d}`)
      // Pushed off one rock the rider can touch the next for a tick; staying in is going through.
      inside=c.solids.some(o=>hard(o.kind)&&r.y<o.top&&abs(o.d-r.d)<o.R+1&&contact(o,r.x,r.d)?.pen>.3)?inside+1:0
      assert.ok(inside<4,`through something at ${r.x}, ${r.d}`)
      still=r.speed<.4&&!r.down?still+step:0;longest=max(longest,still)
      if(longest>20)break
      if(t>mark[2]+45){assert.ok(hypot(r.x-mark[0],r.d-mark[1])>6,`stuck at ${r.x.toFixed(0)}, ${r.d.toFixed(0)}`);mark=[r.x,r.d,t]}
    }
    return {r,trip,longest}
  }

  test(name+': every piste leads down to the village, both sports, with the assist and by hand',()=>{
    lines.forEach((line,i)=>{
      const o=ride(mid(line,line.from),line.from+1,{board:i%2>0,assist:i%4>1,line})
      assert.ok(o.trip.atBase,`${line.name}: stopped at ${o.r.x.toFixed(0)}, ${o.r.d.toFixed(0)}`)
      assert.equal(o.r.forced||0,0,line.name)
    })
  })

  test(name+': off the pistes nobody falls out of the world or stays stuck',()=>{
    // The off-piste places, the far sides and the thick of the forest; a boulder and a hut straight on.
    const from=[...map.areas.map(a=>[(a.x[0]+a.x[1])/2,a.d[0]]),...starts]
    const block=plan.rocks.find(k=>k.r>2.6&&k.d>400&&abs(k.x)<wide-20),hut=plan.huts.at(-2)
    from.push([block.x+.2,block.d-6],[hut.x+.2,hut.d-8])
    from.forEach(([x,d],i)=>{
      const o=ride(x,d,{board:i%2>0,assist:i%3>1,seed:i})
      assert.ok(o.r.d>length-200,`from ${x.toFixed(0)}, ${d.toFixed(0)}: ${o.r.x.toFixed(0)}, ${o.r.d.toFixed(0)}, stopped for ${o.longest.toFixed(0)} s`)
    })
  })
}
