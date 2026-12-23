import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'

const c=makeCourse(1,3,{},'free')
const athlete=(board,lively=true)=>Object.assign(new Rider(null,board,board?defaultBoard:defaultSkier,null),{lively})
// Ride `plan(t)` from a rolling start, one snapshot a physics step.
function tape(board,plan,seconds){
  const r=spawn(c,board),u=still(),out=[]
  Object.assign(r,{d:250,x:c.center(250),speed:16,yaw:c.direction(250),tech:4});r.y=c.heightAt(r.x,r.d)
  for(let i=0;i<seconds/step;i++){u.steer=plan(i*step);tick(r,c,u,step,true);out.push(structuredClone(r))}
  return out
}
const play=(a,states,every=2)=>states.filter((_,i)=>i%every===0).map(r=>{
  a.pose(r.time,r,'ride')
  return {t:r.time,edge:r.edge,hips:a.hips.clone(),knees:a.parts.map(p=>p.knee.clone()),hands:a.parts.map(p=>p.glove.position.clone()),side:a.moves?.k.edge,tap:a.moves?.limbs.map(l=>l.tap)}
})
const turns=t=>t<.8?0:Math.floor(t/.9)%2?1:-1

for(const board of [false,true]){
  const name=board?'Board':'Skis',ridden=tape(board,turns,7)
  test(name+' · the livelier rider keeps its limbs, its feet and the state it was given',()=>{
    const a=athlete(board),plain=athlete(board,false)
    for(const [i,r] of ridden.entries()){
      if(i%4)continue
      const before=JSON.stringify(r)
      a.pose(r.time,r,'ride');plain.pose(r.time,r,'ride')
      assert.equal(JSON.stringify(r),before,'looks only')
      a.parts.forEach((p,j)=>{
        assert.ok(Math.abs(p.hip.distanceTo(p.knee)-.444)<1e-4&&Math.abs(p.ankle.distanceTo(p.knee)-.428)<1e-4)
        assert.ok(Math.abs(p.elbow.distanceTo(p.shoulder)-.325)<1e-4&&Math.abs(p.glove.position.distanceTo(p.elbow)-.32)<1e-4)
        assert.ok(p.ankle.distanceTo(plain.parts[j].ankle)<.02,'the feet stay where the tracks and the spray expect them')
        assert.ok(p.knee.y>p.ankle.y+.1&&p.glove.position.y>.05)
      })
    }
    a.dispose();plain.dispose()
  })
  test(name+' · up between the turns, down and inside through them',()=>{
    const a=athlete(board),f=play(a,ridden).filter(q=>q.t>2),held=f.filter(q=>Math.abs(q.side)>.75),swap=f.filter(q=>Math.abs(q.side)<.3)
    const mean=(l,k)=>l.reduce((s,q)=>s+k(q),0)/l.length
    assert.ok(held.length>20&&swap.length>5)
    assert.ok(mean(swap,q=>q.hips.y)>mean(held,q=>q.hips.y)+.04,'the body rises as it changes sides')
    assert.ok(mean(held,q=>q.hips.x*Math.sign(q.side))>.05,'the hips are on the inside')
    a.dispose()
  })
  test(name+' · quick taps never snap, a pause holds still and the frame rate does not show',()=>{
    const quick=tape(board,t=>t<.5?0:Math.floor(t/.22)%2?1:-1,4),a=athlete(board),f=play(a,quick,1)
    let jolt=0
    for(let i=61;i<f.length;i++)for(const k of ['knees','hands'])for(const j of [0,1])jolt=Math.max(jolt,f[i][k][j].distanceTo(f[i-1][k][j])/step)
    assert.ok(jolt<7,`a hand or a knee went ${jolt.toFixed(1)} m/s`)
    const last=quick.at(-1),hips=a.hips.clone()
    for(let i=0;i<30;i++)a.pose(last.time,last,'ride')
    assert.ok(a.hips.distanceTo(hips)<1e-6)
    const slow=athlete(board),g=play(slow,ridden,4),fast=athlete(board),h=play(fast,ridden,1).filter((_,i)=>i%4===0)
    const apart=Math.max(...g.slice(30).map((q,i)=>q.hips.distanceTo(h[i+30].hips)))
    assert.ok(apart<.08,`30 and 120 frames a second are ${apart.toFixed(3)} m apart`)
    for(const x of [a,slow,fast])x.dispose()
  })
}
test('a skier touches the pole on the inside as short turns start, a rider in a long turn holds it still',()=>{
  const a=athlete(false),short=play(a,tape(false,turns,6)).filter(q=>q.t>2)
  for(const [side,edge] of [[0,-1],[1,1]]){
    const touch=short.filter(q=>q.tap[side]>.3)
    assert.ok(touch.length>4,'a touch on this side')
    assert.ok(touch.filter(q=>q.edge*edge>-.4).length>touch.length*.7,'into the turn it starts')
  }
  const b=athlete(false),long=play(b,tape(false,t=>t<1?0:1,6)).filter(q=>q.t>4)
  assert.ok(long.every(q=>Math.max(...q.tap)<.05))
  a.dispose();b.dispose()
})
