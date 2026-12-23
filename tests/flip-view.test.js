import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'

const c=makeCourse(0,1,{},'free')
// The rider in the air, `flip` radians into the trick, and the first-person view on them.
function view(board,axis,flip){
  const hero=new Rider(new T.Scene(),board,board?defaultBoard:defaultSkier),r=spawn(c,board),cam=new T.PerspectiveCamera()
  Object.assign(r,{contact:false,air:.4,jump:2,axis,flip,flipVelocity:0,flipDir:1,pitch:-.2,yaw:.5,bank:0})
  hero.root.position.set(r.x,r.y,-r.d);hero.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
  hero.dt=1/60;hero.pose(1,r,'ride')
  cam.position.set(r.x,r.y+1.36,-r.d);cam.rotation.set(-.2,-r.yaw,0,'YXZ')
  const before=cam.clone();hero.tip(cam)
  const up=new T.Vector3(0,1,0).applyQuaternion(cam.quaternion),look=cam.getWorldDirection(new T.Vector3())
  hero.dispose()
  return {before,cam,up,look,feet:r.y}
}
test('first person goes upside down with a flip and comes back level',()=>{
  for(const board of [false,true])for(const axis of [1,2,3]){
    const over=view(board,axis,Math.PI)
    assert.ok(over.up.y<-.85,`axis ${axis}: up is ${over.up.y}`)
    assert.ok(over.cam.position.y<over.feet+.95,'the head hangs below the hips')
    const level=view(board,axis,0)
    assert.ok(level.cam.position.equals(level.before.position)&&level.cam.quaternion.equals(level.before.quaternion))
    const whole=view(board,axis,2*Math.PI)
    assert.ok(whole.cam.position.distanceTo(whole.before.position)<1e-6&&whole.cam.quaternion.angleTo(whole.before.quaternion)<1e-6)
  }
})
test('a back flip looks up at the sky first, a front flip down at the snow',()=>{
  assert.ok(view(false,2,Math.PI/2).look.y>.8)
  assert.ok(view(false,3,Math.PI/2).look.y<-.8)
})
