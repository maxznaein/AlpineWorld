import test from 'node:test'
import assert from 'node:assert/strict'
import {triangleHeight,placement} from '../tools/robot-piste-audit.mjs'
test('snow audit follows the same two indexed triangles, including slanted rows',()=>{
 const a=[[0,0],[2,4]],b=[[1,0],[3,0]]
 assert.equal(triangleHeight(a,b,.5,.5),0)
 assert.equal(triangleHeight(a,b,.5,1),1)
 assert.equal(triangleHeight(a,b,.5,1.5),2)
 assert.equal(triangleHeight(a,b,.5,2),2)
 assert.equal(triangleHeight(a,b,.5,.4),null)
 assert.equal(triangleHeight(a,b,0,2),4)
 assert.equal(triangleHeight(a,b,1,1),0)
 assert.equal(triangleHeight([[0,2],[0,2],[2,4]],[[0,2],[0,2],[2,4]],.2,1),3)
})
test('height classification ignores airborne clearance but not flying below the triangles',()=>{
 assert.equal(placement(.23,true),'floating');assert.equal(placement(.23,false),null)
 assert.equal(placement(-.23,false),'buried');assert.equal(placement(.22,true),null)
 assert.equal(placement(NaN,true),'noTriangle')
})

import {summarize} from '../tools/robot-piste-summary.mjs'
test('reports a completed second attempt without dropping the first timeout or duplicating static scenery',()=>{
 const rec={samples:3,noTriangle:0,buried:0,floating:0,maxAboveM:.01,maxBelowM:0,examples:[]}
 const base={mountain:'vento',route:0,name:'Suncrest',finished:false,endD:88,simSeconds:900,
   airSamples:1,feet:rec,scenery:{treeRoots:rec},cpuPair:{pairs:4,over16_67:0,over33_33:0,worst:[]}}
 const s=summarize([{rides:[base]},{rides:[{...base,finished:true}]}])
 assert.equal(s.uniqueRoutes,1);assert.equal(s.completedGeneratedPistes,1);assert.equal(s.attempts,2)
 assert.equal(s.firstAttemptTimeouts.length,1);assert.equal(s.subjects.treeRoots.samples,3)
 assert.equal(s.subjects.feet.samples,6);assert.equal(s.cpuPhysicsPairs.pairs,8)
})
test('indexed height follows both triangular planes throughout a skew, not a bilinear quad',()=>{
 const a=[[-2,1],[3,7]],b=[[1,-3],[7,2]]
 for(let j=0;j<=10;j++)for(let i=0;i<=10;i++){
    const t=j/10,across=i/10,left=-2+3*t,mid=3-2*t,right=3+4*t
    // A barycentric mixture of each triangle's 3 original vertices.
    const p0=(1-t)*1+t*(-3),p1=(1-t)*7+t*(-3),p2=(1-t)*7+t*2
    assert.ok(Math.abs(triangleHeight(a,b,t,left+across*(mid-left))-(p0+across*(p1-p0)))<1e-7)
    assert.ok(Math.abs(triangleHeight(a,b,t,mid+across*(right-mid))-(p1+across*(p2-p1)))<1e-7)
 }
})
