import test from 'node:test'
import assert from 'node:assert/strict'
import {along,createZipline,heading,long,zip} from '../src/open-zipline.js'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {spawn,step,still,tick} from '../src/physics.js'
const memory=(data={})=>({data,getItem:k=>data[k]??null,setItem(k,v){data[k]=v}})
const map=openMountains.find(m=>m.id===zip.map),c=map.openCourse(null,shape),[d0,x0]=zip.from
// A rider sent straight at the arch, `off` metres to the side of it.
function go(input={},{store=memory(),off=0,free=true,here=map}={}){
  const z=createZipline(store,here),said=[],r=spawn(c),u={...still(),...input},emit=(k,v)=>v?.text&&said.push(v.text)
  Object.assign(r,{x:x0-8*Math.sin(heading)+off*Math.cos(heading),d:d0-8*Math.cos(heading)-off*Math.sin(heading),yaw:heading,speed:8,time:2});r.y=r.ground=c.heightAt(r.x,r.d)
  let rode=0,low=99,t=0
  for(;t<90&&(t<2||z.on);t+=step){
    if(z.ride(r,c,u,step,emit,free)){rode++;low=Math.min(low,r.y-c.heightAt(r.x,r.d))}else tick(r,c,{...u,brake:false},step,false,emit,{})
    for(const v of [r.x,r.y,r.d,r.speed,r.bank])assert.ok(Number.isFinite(v))
  }
  return {z,r,said,store,rode,low,t}
}
test('the cable is clear of the ground, the trees and the lifts, and ends on a piste',()=>{
  const p={};let high=0
  for(let s=0;s<=long;s+=4){
    along(c,s,p);const up=p.y-c.heightAt(p.x,p.d);high=Math.max(high,up)
    if(s>30&&s<long-90)assert.ok(up>5,Math.round(s)+' m along it is '+up.toFixed(1)+' m up')
    for(const o of c.obstacles)if(Math.hypot(o.x-p.x,o.d-p.d)<1.5+(o.hx||0))assert.ok(p.y>c.heightAt(o.x,o.d)+(o.h||2.2)+.5,o.kind+' at '+Math.round(o.d))
  }
  assert.ok(high>45)
  const near=Math.min(...c.lines.filter(q=>p.d>q.from&&p.d<q.to).map(q=>Math.abs(q.cx[Math.round((p.d-q.from)/2)]-p.x)-q.half))
  assert.ok(near<0,'it ends beside the piste')
})
test('skiing under the arch hooks the rider on, sets them down on their skis, and keeps the best time',()=>{
  const {z,r,said,store,low,rode}=go()
  assert.ok(rode>1000);assert.ok(low>=0);assert.equal(z.on,false)
  assert.equal(r.contact,true);assert.equal(r.sit,0);assert.equal(r.bank,0);assert.equal(r.falls,0);assert.ok(r.d>zip.to[0]-60)
  assert.match(said.at(-1),/New best/);assert.match(createZipline(store,map).text(),/^zipline in \d/)
  assert.match(go({},{store}).said.at(-1),/Best /,'the same time again is not a new best')
  assert.match(go({brake:true},{store}).said.at(-1),/Best /)
})
test('tuck is faster and brake is slower',()=>{
  const time=u=>+Object.values(go(u).store.data)[0]
  assert.ok(time({tuck:true})<time({})-2);assert.ok(time({brake:true})>time({})+5)
})
test('steering swings the seat, and never throws anybody out',()=>{
  const z=createZipline(memory(),map),r=spawn(c),u={...still(),steer:1};let far=0
  Object.assign(r,{x:x0,d:d0-1,speed:8});r.y=r.ground=c.heightAt(r.x,r.d)
  z.ride(r,c,u,step,()=>{},true);r.d=d0+.1
  for(let t=0;t<25;t+=step){u.steer=z.swing>0?1:-1;z.ride(r,c,u,step,()=>{},true);far=Math.max(far,Math.abs(z.sway))}
  assert.ok(far>.2&&far<1.4,String(far))
})
test('nothing happens beside the arch, when something else is going on, or on another mountain',()=>{
  for(const s of [-1,1])assert.ok(go({},{off:s*(zip.half-.2)}).rode>0,'just inside a post')
  assert.equal(go({},{off:zip.half+2}).rode,0);assert.equal(go({},{free:false}).rode,0)
  assert.equal(go({},{here:openMountains[0]}).rode,0);assert.deepEqual(createZipline(memory(),openMountains[0]).marks(),[])
})
test('a broken best time is ignored',()=>{for(const v of ['x','-4','1e9'])assert.equal(createZipline(memory({'alpineworld.zipline.v1':v}),map).text(),'')})
