import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Scenery} from '../src/scenery.js'
import {Forest} from '../src/forest.js'
import {makeCourse} from '../src/trails.js'

test('ordinary piste unload releases the real premium tree atlas and parked plain canopy resources once',()=>{
 const scene=new T.Scene(),root=new T.Group();scene.add(root)
 const spruce=new T.Texture(),boughs=new T.Texture()
 spruce.userData.shared=boughs.userData.shared=true
 const forest=new Forest(root,makeCourse(0,0,{},'free'),{spruce,boughs})
 forest.setDecorDetail(2)
 const count=new Map()
 for(const obj of [forest.well.texture,forest.layeredMaterial,forest.crowns[0],forest.barkMaterial,spruce,boughs]){
   count.set(obj,0);obj.addEventListener('dispose',()=>count.set(obj,count.get(obj)+1))
 }
 Scenery.prototype.dispose.call({root,forest,setDecorDetail(){}})
 assert.deepEqual([...count.values()],[1,1,1,1,0,0])
 assert.equal(root.parent,null)
 spruce.dispose();boughs.dispose()
})

test('known absent optional face pack is checked once, with no image requests; a transient outage retries after cooldown',async t=>{
 const oldWindow=globalThis.window
 globalThis.window={};t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow})
 const time=t.mock.method(performance,'now',()=>1000)
 const fetcher=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}))
 for(const status of [404,410]){
   fetcher.mock.mockImplementation(async()=>new Response(null,{status}))
   const m=await import('../src/real-head.js?permanent-'+status)
   const n=fetcher.mock.callCount();await Promise.all([m.loadHeads(),m.loadHeads()]);await m.loadHeads()
   assert.equal(fetcher.mock.callCount(),n+1);assert.equal(m.headsReady(),false)
 }
 for(const status of [503,'offline']){
   const m=await import('../src/real-head.js?transient-'+status);time.mock.mockImplementation(()=>1000)
   fetcher.mock.mockImplementation(async()=>{if(status==='offline')throw TypeError('offline');return new Response(null,{status})})
   const n=fetcher.mock.callCount();await m.loadHeads();await m.loadHeads();assert.equal(fetcher.mock.callCount(),n+1)
   time.mock.mockImplementation(()=>31_001);fetcher.mock.mockImplementation(async()=>new Response(null,{status:404}))
   await m.loadHeads();await m.loadHeads();assert.equal(fetcher.mock.callCount(),n+2)
 }
})
