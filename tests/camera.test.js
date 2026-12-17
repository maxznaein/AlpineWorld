import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {chase} from '../src/camera.js'
import {classic,stand} from './camera-classic.js'

// A scripted rider: `plan(r)` gives the controls for this instant.
export function* ride(c,plan,{board=false,frame=1/60,limit=400}={}){
  const r=spawn(c,board)
  let acc=0
  while(!r.ended&&r.time<limit){
    acc+=frame
    while(acc>=step&&!r.ended){tick(r,c,Object.assign(still(),plan(r)),step,true);acc-=step}
    yield r
  }
}
const weave=r=>({steer:Math.sin(r.time*1.3)>0.2?1:Math.sin(r.time*1.3)<-.2?-1:0,jump:r.time%7<.02,tuck:r.time%11>8,brake:r.time%13>12})

test('the camera in camera.js is the one that was in world.js',()=>{
  for(const [m,route,mode,view,aspect] of [[0,1,'race','follow',1.6],[2,3,'free','wide',1.6],[4,0,'bumps','follow',.6],[5,2,'park','eyes',1.6],[7,4,'glade','eyes',.8]]){
    const c=makeCourse(m,route,{},mode),w=stand(view,aspect),s=stand(view,aspect)
    let n=0
    for(const r of ride(c,weave,{limit:60})){
      w.anim+=1/60;s.anim+=1/60
      const cam=classic(w,r,c,1/60),v=chase(s,r,c,aspect,1/60)
      for(const [a,b] of [[cam.position.x,v.x],[cam.position.y,v.y],[cam.position.z,v.z],[cam.rotation.x,v.pitch],[cam.rotation.y,v.yaw],[cam.rotation.z,v.roll],[cam.fov,v.fov]])assert.equal(a,b)
      n++
    }
    assert.ok(n>600)
  }
})
