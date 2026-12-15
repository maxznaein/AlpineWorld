import test from 'node:test'
import assert from 'node:assert/strict'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
for(const board of [true,false]){
  test((board?'Board':'Skis')+' · joints keep their length throughout turns, tucks, jumps and landings',()=>{
    const c=makeCourse(4,2,{jumps:140},'park'),r=spawn(c,board),u=still()
    const athlete=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    let shin=3,maxError=0,hip=2,sep=2,hand=1
    const states=new Set()
    for(let i=0;i<16500&&!r.ended;i++){
      if(i%130===0)u.steer=-Math.sign(u.steer||1)*.93
      u.brake=(i%1500)<40
      u.tuck=i%980>550
      if(i%550===0)u.jump=true
      tick(r,c,u,step,true)
      if(i%8)continue
      athlete.pose(r.time,r,'ride')
      const [a,b]=athlete.parts
      if(!(r.down>0||r.grab>.02))sep=Math.min(sep,a.knee.distanceTo(b.knee))
      for(const part of athlete.parts){
        const {knee,ankle,hip:top,shoulder,elbow,glove}=part
        maxError=Math.max(maxError,Math.abs(top.distanceTo(knee)-.444),Math.abs(ankle.distanceTo(knee)-.428),Math.abs(elbow.distanceTo(shoulder)-.325),Math.abs(glove.position.distanceTo(elbow)-.32))
        // A rider sliding on a hip or folded round a grab is meant to be
        // out of the riding posture. Limb lengths still have to hold.
        if(r.down>0||r.grab>.02){states.add(r.down>0?'down':'grab');continue}
        shin=Math.min(shin,knee.y-ankle.y)
        hip=Math.min(hip,top.y-knee.y)
        hand=Math.min(hand,glove.position.y)
      }
    }
    console.log({shin,hip,sep,maxError,hand,states:[...states]})
    assert.ok(shin>.115,'knee must stay above the ankle')
    assert.ok(hip>-.02,'hip must stay level with or above the knee')
    assert.ok(sep>.175,'knees should not clip')
    assert.ok(hand>.057,'gloves must clear the snow')
    assert.ok(maxError<.0001,'limbs should never stretch or disconnect')
    athlete.dispose()
  })
}
