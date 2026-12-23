import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {cable,Chairlift} from '../src/chairlift.js'
import {chairRide,leaveChair,glide,legs,touchdown,settle,deckLength,deckWidth,fall,contact} from '../src/chair-ride.js'

const none={update(){}}
function world(board=false,n=0){
  const c=makeCourse(n,0,{},'free'),scene=new T.Scene(),chairs=new Chairlift(scene,c),frames=[]
  return {c,scene,time:3,wind:0,idle:{},camera:new T.PerspectiveCamera(),rider:{root:{},board,colors:{deck:'#ff0000',pants:'#222222'}},
    field:none,scenery:none,sky:none,lift:{chairs,update:(...a)=>chairs.update(...a)},liftSeat:null,liftDone:false,frames,
    present(){const p=this.camera.position,L=this.liftLegs
      frames.push({x:p.x,y:p.y,z:p.z,yaw:this.camera.rotation.y,off:!!this.liftOff,done:this.liftDone})}}
}
// The last stretch only: start the ride a little below the top.
function rideUp(w,dt){
  chairRide(w,1e-4)
  w.liftStart+=w.liftTop.s-40-w.liftStart
  w.frames.length=0
  for(let i=0;i<60/dt&&!w.liftDone;i++){w.time+=dt;chairRide(w,dt)}
  return w.frames
}
test('off the chair without a jump, at any frame rate, on skis and on a board',()=>{
  const ends=[]
  for(const board of [false,true])for(const fps of [15,30,60,144]){
    const dt=1/fps,w=world(board),f=rideUp(w,dt),at=`${fps} fps`
    assert.ok(w.liftDone,at)
    assert.equal(f.filter(q=>q.done).length,1,'finishes once')
    let v0=null
    for(let i=1;i<f.length;i++){
      const a=f[i-1],b=f[i],v=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/dt
      assert.ok(v<12,`${at}: ${v.toFixed(1)} m/s`)
      assert.ok(Math.abs(b.yaw-a.yaw)/dt<1,`${at}: camera whips round`)
      // The speed never jumps either, once the lift is slowing.
      if(v0!=null)assert.ok(Math.abs(v-v0)<9*dt+.35,`${at}: ${v0.toFixed(2)} to ${v.toFixed(2)} m/s, ${b.off?'off':'on'} the chair`)
      v0=v
    }
    ends.push([f.at(-1).x,f.at(-1).y,f.at(-1).z])
  }
  for(const e of ends)for(let i=0;i<3;i++)assert.ok(Math.abs(e[i]-ends[0][i])<.02,'the same place every time')
})
test('the ride leaves nothing behind when it ends or is skipped',()=>{
  const w=world(),before=w.scene.children.length
  chairRide(w,1/60)
  assert.ok(w.liftDeck.parent)
  leaveChair(w)
  assert.equal(w.liftDeck,null)
  assert.equal(w.scene.children.filter(o=>o!==w.liftLegs).length,before)
})
test('the skis are on the deck from touchdown to standing, the head clear of the crossarm',()=>{
  assert.equal(glide(0).up,0)
  assert.ok(glide(settle).done&&glide(settle).v===0&&glide(settle).up===1)
  assert.ok(glide(settle).gone<deckLength-1.8,'ends with deck in front of the tips')
  assert.ok(legs(1).drop>legs(0).drop+.3,'stands up')
  // The crossarm hangs .75 m under the rope at the wheel (chairlift.js).
  for(let m=0;m<mountains.length;m++)for(let r=0;r<mountains[m].runs.length;r++){
    const c=makeCourse(m,r,{},'free'),t=cable(c),k=touchdown(t),at=`${m}/${r}`,node=t.nodes[0].y
    for(let s=0;s<=settle;s+=.1){
      const g=glide(s),head=k.deck-fall*g.gone+legs(g.up).drop+.12
      if(Math.abs(g.gone-contact)<.4)assert.ok(head<node-.75,`${at}: head at ${(node-head).toFixed(2)} under the rope`)
    }
    for(let u=0;u<=deckLength-.5;u+=.5)for(const s of [-1,1])
      assert.ok(k.deck-fall*u-.35>c.heightAt(k.x+s*deckWidth/2,-(k.z+u))+.3,`${at}: deck in the snow ${u} m along`)
  }
})
