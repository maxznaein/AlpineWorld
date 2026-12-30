import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Film,shutter} from '../src/film.js'
import {World} from '../src/world.js'
import {rungOf} from '../src/governor.js'
function stage(){
  const drawn=[];let target=null
  return {drawn,xr:{isPresenting:false},getDrawingBufferSize:v=>v.set(801,450),setRenderTarget(t){target=t},render(scene){drawn.push([scene,target])}}
}
test('an open shutter sees the same smear at any frame rate, and a still none',()=>{
  assert.equal(shutter(0),0);assert.equal(shutter(.004),1)
  for(const dt of [1/60,1/30])assert.ok(Math.abs(shutter(dt)*dt-.0091)<1e-9)
})
test('High is drawn through the film, phones and headsets straight, and it leaves nothing behind',()=>{
  const renderer=stage(),scene=new T.Scene(),cam=new T.PerspectiveCamera(50,16/9,.1,500)
  const w={renderer,scene,rung:rungOf.high,rider:{root:new T.Group()}},draw=(...a)=>World.prototype.draw.call(w,...a)
  draw(cam,1/60)
  assert.equal(renderer.drawn.length,3);assert.equal(renderer.drawn[0][0],scene);assert.ok(renderer.drawn[0][1]);assert.equal(renderer.drawn[2][1],null,'the last of them is the screen')
  const {film}=w,{open}=film.last
  assert.equal(film.full.width,801);assert.equal(film.half.width,401);assert.equal(open.value,0,'nothing to smear from yet')
  cam.position.z=-.4;draw(cam,1/60);assert.ok(open.value>.5)
  cam.position.z=-40;draw(cam,1/60);assert.equal(open.value,0,'a cut is not speed')
  const moves=(how,smear)=>{cam.position.z-=.4;how();draw(cam,1/60);assert.equal(open.value>.5,smear,String(how))}
  moves(()=>{},true)
  moves(()=>{cam.rotation.y=.05},true);moves(()=>{cam.rotation.y=1},false);moves(()=>{},true)
  moves(()=>{cam.fov=30;cam.updateProjectionMatrix()},false);moves(()=>{},true)
  moves(()=>{w.rider.eyes=true},true);assert.equal(film.last.still.value.z,0,'sharp round their own eyes');w.rider.eyes=false
  moves(()=>{w.calm=true},false);w.calm=false;moves(()=>{w.cut={}},false);w.cut=null
  moves(()=>{w.rider.root.visible=false},false);w.rider.root.visible=true;moves(()=>{},false);moves(()=>{},true)
  const photo=new T.WebGLRenderTarget(4,4);renderer.drawn.length=0;draw(cam,0,photo);assert.equal(renderer.drawn[2][1],photo);assert.equal(film.last.linear.value,1)
  cam.position.z-=.4;draw(cam);assert.equal(open.value,0,'a photograph is sharp')
  let gone=0;film.full.addEventListener('dispose',()=>gone++)
  renderer.xr.isPresenting=true;renderer.drawn.length=0;draw(cam,1/60)
  assert.deepEqual([renderer.drawn.length,renderer.drawn[0][1],w.film,gone],[1,null,null,1])
  renderer.xr.isPresenting=false;w.rung=rungOf.eco;draw(cam,1/60);assert.equal(w.film,null)
})
test('a drawing that fails gives the screen back',()=>{
  const r=stage();let target;r.setRenderTarget=t=>{target=t};r.render=()=>{throw Error('lost')}
  assert.throws(()=>new Film(r).render(new T.Scene(),new T.PerspectiveCamera(),0),/lost/);assert.equal(target,null)
})
