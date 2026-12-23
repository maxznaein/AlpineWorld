import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arrangePins} from '../src/ui.js'
const p=(x,y,w,h=44)=>({x,y,w,h})
test('separated pins stay on their respective courses',()=>{
 const a=[p(40,50,60),p(180,50,60)]
 assert.deepEqual(arrangePins(a,250,150),a)
})
test('seven projected Vento pins fit without overlap or loss of identity on a small phone',()=>{
 const a=[p(88,90,64),p(156,99,82),p(220,100,64),p(248,57,66),p(55,60,101),p(121,71,60),p(184,57,88)]
 const out=arrangePins(a,299,167)
 assert.equal(out.length,7)
 out.forEach((v,i)=>{
  assert.ok(v.x-a[i].w/2>=0&&v.x+a[i].w/2<=299&&v.y>=22&&v.y<=145)
  for(let j=0;j<i;j++)assert.ok(Math.abs(v.x-out[j].x)>=(a[i].w+a[j].w)/2+5||Math.abs(v.y-out[j].y)>=49)
 })
})
test('a mountain\'s twelve pins fit on a phone map, and a smaller one gets the key',()=>{
 const wide=[84,74,72,108,88,72,96,82,106,84,98,96]
 const a=wide.map((w,i)=>p(20+(i*131)%330,60+(i*47)%100,w)),out=arrangePins(a,360,220)
 assert.equal(out.length,12)
 out.forEach((v,i)=>{
  assert.ok(v.x-a[i].w/2>=-.01&&v.x+a[i].w/2<=360.01&&v.y>=21.99&&v.y<=198.01)
  for(let j=0;j<i;j++)assert.ok(Math.abs(v.x-out[j].x)>=(a[i].w+a[j].w)/2+4.99||Math.abs(v.y-out[j].y)>=48.99)
 })
 assert.equal(arrangePins(a,299,167),null)
})
test('space too small gets a scrollable route key, not clipped buttons',()=>{
 assert.equal(arrangePins([p(30,20,60),p(35,23,60)],70,50),null)
 assert.deepEqual(arrangePins([],120,100),[])
})
