// JOB T (21 Dec): the skier's movement on snow matches the tuned rig the owner liked (Tools/vento_rider_rig.py).
// tests/fixtures/rider-tuned.json holds a control script and the Python rig's joints for it (made by
// Tools/make_rider_tuned_fixture.py on a bind with this figure's proportions). Here the same controls go through physics.js and
// rider.js, and the joint angles must agree. rider.js also takes the Python leg reach .85 m (knees never locked straight) for the
// tuned skier. The two bodies are not built the same way in every detail (the Python one is a
// skeleton: its hip joints swing with the pelvis roll and its chest sits on the pelvis's forward shift; it runs 16 leg passes, not 4;
// its narrower stance and .965 pole are left out, see make_rider_tuned_fixture.py), so the legs get under a degree; the rest is exact.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'

const fx=JSON.parse(fs.readFileSync(new URL('./fixtures/rider-tuned.json',import.meta.url),'utf8'))
const v=a=>new T.Vector3(...a),deg=180/Math.PI
const bendAt=(a,k,b)=>180-deg*v(a).sub(v(k)).angleTo(v(b).sub(v(k)))
// 4 asin(|a-b|/2): stable near zero, where acos of a 6-decimal dot product reads a 1e-6 rounding as 0.16 degrees
const qAngle=(a,b)=>{const sg=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]<0?-1:1,d=Math.hypot(...a.map((x,i)=>x-sg*b[i]));return 4*deg*Math.asin(Math.min(1,d/2))}
function measure(p){
  const out={torso:p.torso,head:p.head}
  const mid=v(p.l.ankle).add(v(p.r.ankle)).multiplyScalar(.5),h=v(p.hips).sub(mid)
  out.hipsAcross=h.x*100;out.hipsUp=h.y*100;out.hipsBack=h.z*100
  for(const s of ['l','r']){
    const q=p[s]
    out['knee_'+s]=bendAt(q.hip,q.knee,q.ankle)
    out['shinFwd_'+s]=deg*Math.atan2(-(q.knee[2]-q.ankle[2]),q.knee[1]-q.ankle[1])
    out['shinSide_'+s]=deg*Math.atan2(q.knee[0]-q.ankle[0],q.knee[1]-q.ankle[1])
    out['elbow_'+s]=bendAt(q.shoulder,q.elbow,q.palm)
    out['pole_'+s]=q.pole
  }
  return out
}
export function replay(){
  const c=makeCourse(fx.course[0],fx.course[1],{},fx.course[2]),r=spawn(c,false),u=still()
  const athlete=new Rider(null,false,defaultSkier,null),seen=[]
  let i=0
  for(const seg of fx.script)for(let n=0;n<seg.n;n++,i++){
    u.steer=seg.steer;u.tuck=!!seg.tuck;u.brake=!!seg.brake
    tick(r,c,u,step,true)
    athlete.pose(r.time,r,'ride')
    if(i%fx.every)continue
    const arr=x=>[x.x,x.y,x.z],rec={i,hips:arr(athlete.hips),torso:athlete.body.quaternion.toArray(),head:athlete.head.quaternion.toArray()}
    athlete.parts.forEach(({s,hip,knee,ankle,shoulder,elbow,glove,pole})=>{
      rec[s>0?'r':'l']={hip:arr(hip),knee:arr(knee),ankle:arr(ankle),shoulder:arr(shoulder),elbow:arr(elbow),palm:arr(glove.position),pole:arr(new T.Vector3(0,-1,0).applyQuaternion(pole.quaternion))}
    })
    seen.push(rec)
  }
  athlete.dispose()
  return seen
}
// tolerance per measure: degrees, or centimetres for the hips
const tol={torso:.01,head:.01,hipsAcross:.05,hipsUp:.05,hipsBack:.05,knee:1,shinFwd:.5,shinSide:.75,elbow:.05,pole:.05}
export function compare(seen){
  const worst={}
  seen.forEach((rec,n)=>{
    const a=measure(rec),b=measure(fx.python[n])
    assert.equal(rec.i,fx.python[n].i)
    for(const k in a){
      const key=k.split('_')[0]
      const d=key==='torso'||key==='head'?qAngle(a[k],b[k]):key==='pole'?deg*v(a[k]).angleTo(v(b[k])):Math.abs(a[k]-b[k])
      if(!(worst[key]?.d>=d))worst[key]={d,at:rec.i,js:Array.isArray(a[k])?null:+a[k].toFixed(2),py:Array.isArray(b[k])?null:+b[k].toFixed(2)}
    }
  })
  return worst
}
test('Skis · on snow the rider moves like the tuned rig (vento_rider_rig.py): chest, head, legs, arms and poles',()=>{
  assert.ok(fx.python?.length>200,'fixture has the Python poses')
  const worst=compare(replay())
  console.log(Object.fromEntries(Object.entries(worst).map(([k,w])=>[k,`${w.d.toFixed(3)} at tick ${w.at}`+(w.js!=null?` (js ${w.js}, py ${w.py})`:'')])))
  for(const k in tol)assert.ok(worst[k].d<=tol[k],`${k}: ${worst[k].d.toFixed(3)} > ${tol[k]} at tick ${worst[k].at}`)
})
