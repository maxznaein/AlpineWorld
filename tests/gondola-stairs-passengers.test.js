import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {gondolaLine} from '../src/gondola.js'
import {gondolaStairs,stairDepth,stairWidth} from '../src/gondola-stairs.js'
import {cabinPassenger,seatPassenger} from '../src/cabin-passengers.js'
import {GondolaLift} from '../src/gondola-view.js'
import {Parts} from '../src/mesh.js'

test('finite, shallow boarding steps land between the actual snow and deck on every Free Roam run',()=>{
  for(const [i,m] of mountains.entries())for(let r=0;r<m.runs.length;r++){
    const course=makeCourse(i,r,{},'free'),line=gondolaLine(course)
    for(const st of line.stations){
      const {snow,treads,lip,base,l0,lEnd}=gondolaStairs(course,line,st)
      const points=[snow,...treads,lip]
      assert.ok(base<snow.y)
      assert.equal(snow.y,course.heightAt(snow.x,snow.d))
      assert.equal(lip.y,st.y+.045)
      assert.ok(Math.abs(lEnd-l0-2*stairDepth)<1e-8)
      for(const [k,pt] of points.entries()){
        assert.equal(pt.u,3)
        if(k)assert.ok(pt.y>points[k-1].y&&pt.y-points[k-1].y<.22,m.name+' comfortable riser')
        if(k===1||k===2)assert.ok(pt.y>course.heightAt(pt.x,pt.d)&&pt.l>l0&&pt.l<lEnd)
      }
    }
  }
})

test('both existing station meshes put the two visible stairs directly under the walking anchors',()=>{
  for(const i of [0,11]){
    const course=makeCourse(i),lift=new GondolaLift(new T.Group(),course),line=lift.line
    const p=lift.static.geometry.attributes.position
    for(const st of line.stations){
      const {treads}=gondolaStairs(course,line,st)
      for(const step of treads){
        const verts=[]
        for(let i=0;i<p.count;i++){
          const x=p.getX(i)-step.x,d=-p.getZ(i)-step.d
          const dl=x*line.nx+d*line.nd,du=x*line.ox+d*line.od
          if(Math.abs(dl)>.118||Math.abs(du)>1.1||Math.abs(p.getY(i)-step.y)>1e-4)continue
          verts.push(du)
        }
        assert.ok(verts.length>3,'tread is present at the shoe height')
        assert.ok(Math.max(...verts)-Math.min(...verts)>stairWidth-.002,'step spans the path')
      }
    }
    lift.dispose()
  }
})

test('seated coats and faces retain their vertex-colours without ski strips or per-passenger draws',()=>{
  const colors=new Set()
  for(let i=0;i<6;i++){
    // This is the exterior fleet profile; the private cabin uses separate close art.
    const rider=cabinPassenger(i,false);rider.computeBoundingBox()
    const {position,color}=rider.attributes
    const box=rider.boundingBox
    assert.ok(box.max.y>1.20&&box.max.z<.70)
    assert.equal(color.count,position.count)
    assert.ok(rider.index.count/3<300)
    const shades=new Set()
    for(let j=0;j<color.count;j++)shades.add([color.getX(j),color.getY(j),color.getZ(j)].map(v=>Math.round(v*255)).join(','))
    colors.add([...shades].join(';'))
    assert.ok(shades.size>15)
    rider.dispose()
  }
  assert.equal(colors.size,6,'six distinct sets of winter clothes')
  const b=new Parts()
  for(let i=0;i<6;i++)seatPassenger(b,i)
  const cabin=b.geo();cabin.computeBoundingBox()
  assert.ok(cabin.boundingBox.min.x>-.91&&cabin.boundingBox.max.x<.91)
  assert.ok(cabin.boundingBox.min.z>-.93&&cabin.boundingBox.max.z<.93)
  cabin.dispose()
  const lift=new GondolaLift(new T.Group(),makeCourse())
  const shader={vertexShader:'#include <common>\n#include <begin_vertex>\n#include <color_vertex>'}
  lift.cabins.material.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/vColor\.rgb=color\.rgb \* mix/)
  assert.ok(lift.static.geometry.index.count/3<=8750)
  assert.ok(lift.shell.index.count/3<3700)
  for(const level of [0,1,2]){
    lift.setDetail(level)
    assert.equal(lift.root.children.filter(o=>o.visible&&o.isMesh).length,level?5:2)
    assert.ok(!lift.root.children.some(o=>o.castShadow))
  }
  lift.dispose()
})
