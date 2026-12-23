// The signs of the open mountains and the things to find on them (their `signs` and `finds`, open-finds.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import {openMountains} from '../src/open-firnhallow.js'
import {createFinds as finder} from '../src/open-finds.js'
import {shape,contact} from '../src/solids.js'
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'
import {arch} from '../src/signage.js'
import {snapshot} from '../src/backup.js'
import {mid} from './open-checks.js'
const {abs,min,max,hypot,atan2}=Math

const store=(was={})=>{const s={...was};return {s,getItem:k=>s[k]??null,setItem:(k,v)=>{s[k]=String(v)},key:i=>Object.keys(s)[i],get length(){return Object.keys(s).length}}}
for(const map of openMountains){
  const c=map.openCourse(null,shape),{lines}=c,plan=c.plan(),find=Object.fromEntries(map.finds.map(f=>[f.kind,f])),key=`alpineworld.${map.id}.v1`,createFinds=storage=>finder(storage,map)
  // Down from (x, d) toward `aim(rider)`, [x, d], until `over(rider)`. Returns what was said.
  function ride(finds,x,d,speed,aim,over,{board=false,brake=()=>false}={}){
    const r=spawn(c,board),said=[],trip=roamRide(c,(n,v)=>{if(n==='work')said.push(v.text)},finds.tick)
    Object.assign(r,{x,d,speed});c.follow(r);r.y=r.ground=c.heightAt(x,d);r.time=1
    for(let t=0;t<120&&!over(r);t+=step){
      const [X,D]=aim(r)
      trip.step(r,{steer:max(-1,min(1,2.4*(atan2(X-r.x,D-r.d)-r.yaw))),brake:brake(r),tuck:r.speed<3&&!brake(r)},step,false,{gentle:true})
    }
    assert.ok(over(r),`ended at ${r.x.toFixed(0)}, ${r.d.toFixed(0)}`)
    return {r,said}
  }

  test(map.name+': every way out of a junction is signed before it, on the right side, beside the snow',()=>{
    const {signs}=map
    assert.equal(signs,map.signs)
    for(const j of map.junctions)if(j.kind!=='join'){
      // Whoever comes down one of its pistes passes a post that names each of the others.
      const before=signs.filter(s=>s.d<j.d&&s.d>j.d-130&&hypot(s.x-j.x,s.d-j.d)<160)
      for(const n of j.pistes)if(lines[n-1].to>j.d+60)assert.ok(before.some(s=>s.boards.some(b=>b.n===n)),`piste ${n} is not signed before the ${j.kind} at ${j.d}`)
    }
    for(const s of signs){
      const at=`the sign at ${s.d.toFixed(0)}`
      assert.ok(c.border(s.x,s.d)>2.4&&c.border(s.x,s.d)<16,at+' stands in a piste, or far from any')
      for(const o of [-1.5,1.5])assert.ok(c.border(s.x+o*Math.cos(s.a),s.d+o*Math.sin(s.a))>.5,at+' reaches into a piste')
      const pistes=s.boards.filter(b=>b.n),ahead=pistes.map(b=>mid(lines[b.n-1],s.d+95))
      for(const b of pistes)assert.deepEqual([b.name,b.level],[lines[b.n-1].name,lines[b.n-1].level])
      assert.deepEqual(pistes.map(b=>b.to),pistes.map(b=>b.to).sort((a,b)=>a-b),at+' has its arrows out of order')
      if(new Set(pistes.map(b=>b.to)).size>1)assert.ok(ahead[0]<ahead.at(-1),at+' has left and right mixed up')
      else if(pistes.length>1)assert.ok(map.junctions.some(j=>j.kind==='join'&&j.d>s.d&&j.d<s.d+80),at+' sends all one way')
      c.follow({x:s.x,d:s.d,time:1});assert.ok(contact(c.solids.find(o=>o.kind==='sign'&&o.x===s.x),s.x,s.d,.4),at+' is not solid')
    }
  })

  test(map.name+': the timed line runs from arch to arch, keeps the best time and nothing else',()=>{
    const f=find.line,q=lines[f.piste-1],s=store({'alpineworld.saga.v1':'{"a":1}'}),finds=createFinds(s)
    const [from,to]=plan.arches
    for(const a of [from,to]){
      const own={center:()=>a.x,half:()=>a.half,heightAt:c.heightAt}
      arch(own).posts.forEach((p,i)=>assert.ok(abs(p.x-a.posts[i].x)<1e-9))
      assert.ok(a.posts.every(p=>c.border(p.x,p.d)>3),'an arch stands in a piste')
    }
    const down=slow=>ride(finds,mid(q,f.from-60),f.from-60,8,r=>[mid(q,r.d+16),r.d+16],r=>r.d>f.to+20,{brake:r=>r.speed>slow})
    const {said}=down(11),first=finds.best[f.id]
    assert.ok(said.some(t=>t.endsWith('Go'))&&said.some(t=>t.endsWith('New best')),said.join(' | '))
    assert.ok(first>(f.to-f.from)/12&&first<60,first+' s')
    assert.ok(down(8).said.some(t=>t.includes('Best '+first.toFixed(2))))
    assert.equal(finds.best[f.id],first)
    down(15);assert.ok(finds.best[f.id]<first-3)
    assert.deepEqual(Object.keys(s.s),['alpineworld.saga.v1',key]);assert.equal(s.s['alpineworld.saga.v1'],'{"a":1}')
    assert.deepEqual(createFinds(s).best,finds.best)
    assert.ok(key in snapshot(s).data,'a saved game carries it along')
    // Round the outside of the finish there is no time.
    const wild=createFinds(store()),X=to.posts[0].x-9
    const out=ride(wild,mid(q,f.from-60),f.from-60,8,r=>r.d<f.to-90?[mid(q,r.d+16),r.d+16]:[X,max(f.to,r.d+9)],r=>r.d>f.to+4||r.falls>0,{brake:r=>r.speed>8})
    assert.equal(wild.best[f.id],undefined);assert.ok(out.r.falls||out.said.some(t=>t.endsWith('Past the finish')))
  })

  test(map.name+': the big jump throws whoever takes it, on skis and on a board, and measures it',()=>{
    const f=find.jump,[D,X]=f.at
    for(const board of [false,true]){
      const s=store(),finds=createFinds(s);let air=0
      const {r,said}=ride(finds,X-24,D-85,9,r=>[X,max(D-37,r.d+20)],r=>{air=max(air,r.air);return r.d>D+110},{board})
      assert.equal(r.falls,0);assert.ok(air>1.2&&air<3.5,air+' s')
      assert.ok(finds.best[f.id]>18&&finds.best[f.id]<60,finds.best[f.id]+' m')
      assert.ok(said.some(t=>t.startsWith(f.name)&&t.endsWith('New best')))
    }
    // Slowly, and beside it, it is no jump.
    const finds=createFinds(store())
    ride(finds,X-14,D-40,9,r=>[X-14,r.d+20],r=>r.d>D+30);assert.deepEqual(finds.best,{})
  })

  test(map.name+': a gap in the trees leads from the piste to the hidden cabin; the view is had by stopping',()=>{
    const {cabin,view}=find,{path:{from,to},at}=cabin,finds=createFinds(store())
    assert.ok(c.border(from[1],from[0])<2||map.areas.some(a=>a.kind==='wild'&&from[0]>a.d[0]&&from[1]>a.x[0]),'the gap opens on a piste, or in the wild');assert.ok(lines.every(q=>at[0]>q.to||at[0]<q.from||abs(mid(q,at[0])-at[1])>100),'it is hidden')
    assert.ok(plan.huts.some(h=>h.x===at[1]&&h.d===at[0]))
    const slope=(to[1]-from[1])/(to[0]-from[0])
    const {r,said}=ride(finds,from[1]-6,from[0]-6,6,r=>{const d=min(to[0],r.d+10);return [from[1]+slope*(d-from[0]),d]},()=>!!finds.best[cabin.id],{brake:r=>r.speed>7})
    assert.equal(r.hits+r.falls,0);assert.deepEqual(said,['You found '+cabin.name]);assert.equal(finds.text(),`1 of ${map.finds.length} found: ${cabin.name}`)
    const [D,X]=view.at
    const seen=ride(finds,X+1.8,D-50,6,r=>[X+3,D],()=>!!finds.best[view.id],{brake:r=>r.speed>.15*(D-r.d)})
    assert.equal(seen.said[0],view.name+' · Stop for the view');assert.equal(seen.said[1],`${view.name} · ${Math.round(map.summit+seen.r.y)} m`)
  })

  test(map.name+': a broken or strange save is no save',()=>{
    for(const v of ['{','null','[]',JSON.stringify(Object.fromEntries([...map.finds.map((f,i)=>[f.id,['x',-3,1e9][i%3]]),['other',5]]))])assert.deepEqual(createFinds(store({[key]:v})).best,{},v)
    const shut=createFinds({getItem(){throw Error()},setItem(){throw Error()}}),{view}=find,[D,X]=view.at
    ride(shut,X+1.8,D-50,6,r=>[X+3,D],()=>!!shut.best[view.id],{brake:r=>r.speed>.15*(D-r.d)})
  })

  test(map.name+': the other places are found by passing them, and once',()=>{
    for(const f of map.finds.filter(f=>f.kind==='place')){
      const [D,X]=f.at,finds=createFinds(store()),down=()=>ride(finds,X,D-40,6,r=>[X,r.d+12],r=>r.d>D+20,{brake:r=>r.speed>7})
      assert.deepEqual(down().said,['You found '+f.name]);assert.deepEqual(down().said,[])
    }
  })
}
