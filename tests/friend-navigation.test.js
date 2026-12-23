import test from 'node:test'
import assert from 'node:assert/strict'
import {edgeMarker,onFriendMap} from '../src/friend-navigation.js'
import {createRideMap} from '../src/ride-map.js'
import {makeCourse,mountains} from '../src/trails.js'
import {pisteRows,findPistes} from '../src/map-directory.js'
test('off-screen bearings remain legible on wide and portrait screens; behind means down, not reflected left/right',()=>{
  for(const [w,h] of [[390,845],[844,390],[1440,900]]){
    for(const [x,y,behind,symbol] of [[1,0,false,'→'],[-1,0,false,'←'],[0,-3,false,'↑'],[0,0,true,'↓'],[0,0,false,'↑'],[-7,.1,true,'↙']]){
      const m=edgeMarker(x,y,behind,w,h)
      assert.equal(m.arrow,symbol);assert.ok(m.x>=1.99&&m.x<=98.01);assert.ok(m.y>=10.99&&m.y<=89.01)
    }
  }
  assert.equal(edgeMarker(NaN,1,false,10,10),null)
})
test('uses only a checked, active peer on the started friend session, never a workspace or absent skier',()=>{
  const room={starts:1,self:'me',players:[
    {slot:'me',active:true,pose:[0,2,3,0]},{slot:'peer',alias:'Jenny',active:true,pose:[5,6,200,1]},
    {slot:'away',active:false,pose:[1,2,3,4]},{slot:'joining',active:true,pose:null}]}
  assert.deepEqual(onFriendMap(null),[]);assert.deepEqual(onFriendMap({room}),[])
  assert.deepEqual(onFriendMap({room,transport:{}}),[{name:'Jenny',x:6,d:200}])
  assert.deepEqual(onFriendMap({room:{...room,starts:0},transport:{}}),[])
})
test('gold map dot follows skier coordinates even outside mesh draw range, escapes names and disappears on leave',()=>{
  const c=makeCourse(0,1,{},'free'),r={x:0,d:1},friends=[{name:'<Joe>',x:6,d:1330}],camera={position:{x:0,z:0},quaternion:{x:0,y:0,z:0,w:1}}
  let builds=0
  const map=createRideMap(()=>({c,r,world:{camera},friends,courses:()=>{builds++;return [c]}}))
  const peerxy=s=>s.match(/data-friend-dot cx="([^"]+)" cy="([^"]+)"/)?.slice(1)
  const one=map();assert.ok(peerxy(one));assert.match(one,/&#60;Joe&#62;/);assert.doesNotMatch(one,/<Joe>/)
  friends[0].d=365;const two=map();assert.notDeepEqual(peerxy(two),peerxy(one))
  friends.length=0;const none=map();assert.equal(peerxy(none),undefined)
  assert.match(none,/data-friend-key hidden/);assert.equal(builds,1)
})
test('Find a piste shows the same slope distance as the map card, without eagerly building other pistes or altering their shape',()=>{
  const seen=[];const rows=pisteRows(mountains,undefined,(n,r)=>{seen.push([n,r]);return makeCourse(n,r).distance})
  const [f]=findPistes(rows,{n:0,q:'Falcon Ridge'})
  assert.deepEqual(seen,[]);assert.equal((f.length/1000).toFixed(2),'1.54');assert.equal(f.length,makeCourse(0,1).distance);assert.deepEqual(seen,[[0,1]])
  assert.equal(mountains[0].all[1][1],1490)
})
