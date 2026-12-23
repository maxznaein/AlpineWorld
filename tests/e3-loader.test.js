import test from 'node:test'
import assert from 'node:assert/strict'
import {loadPacer,yieldLoadTask} from '../src/governor.js'
import {treeCards} from '../src/tree-cards.js'
import * as T from 'three'
test('forced first card paints; budgeted CPU work yields a task instead of sleeping for the next GPU frame',async()=>{
 let t=0;const seen=[],p=loadPacer({now:()=>t,budget:8,paint:async()=>seen.push('paint'),pause:async()=>seen.push('pause'),stage:v=>seen.push(v)})
 await p('entry',true);t=5;await p('skip');t=9;await p('trees');t=18;await p('lifts')
 assert.deepEqual(seen,['entry','paint','trees','pause','lifts','pause'])
 const seq=[];await yieldLoadTask({scheduler:{yield:async()=>seq.push('scheduler')}})
 await yieldLoadTask({setTimeout:(f,n)=>{seq.push(n);f()}})
 assert.deepEqual(seq,['scheduler',0])
})
test('far cards retain each crossed plane and near flags, revealing the same first plane in a shortened draw range',()=>{
 const root=new T.Group(),trees=Array.from({length:150},(_,i)=>({x:i+.25,d:i*3+5,h:12,y:-i,width:1,rot:i*.13,tx:i%8,sway:.12,lean:.25,facing:i%2?1:-1,glow:.8,e:0,near:!!(i%2)})),make=split=>{
  const it=treeCards(root,trees,new T.MeshBasicMaterial(),false,()=>false,split);let r,n=0
  do{r=it.next();n++}while(!r.done)
  assert(n>1);return r.value
 }
 const a=make(false),b=make(true)
 for(const name of ['position','color','uv','bend'])assert.deepEqual(a.geometry.attributes[name].array,b.geometry.attributes[name].array)
 assert.deepEqual(a.userData.crowned,b.userData.crowned)
 const I=a.geometry.index.array,J=b.geometry.index.array
 for(let i=0;i<trees.length;i++)for(let cross=0;cross<2;cross++)
  assert.deepEqual(I.slice(i*12+cross*6,i*12+cross*6+6),J.slice((i+cross*trees.length)*6,(i+cross*trees.length)*6+6))
 for(const o of [a,b]){o.geometry.dispose();o.material.dispose()}
})
