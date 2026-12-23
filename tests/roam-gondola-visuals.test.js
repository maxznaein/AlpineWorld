import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {cabinAt} from '../src/gondola.js'
import {cabinShell,cabinGlass,GondolaLift} from '../src/gondola-view.js'

// Ray-check the external door itself (not the seats beyond it). Apply the
// same per-vertex slide as the shared shell/glass materials.
function blocked(g,y,z,opening){
  const ray=new T.Ray(new T.Vector3(2,y,z),new T.Vector3(-1,0,0))
  const p=g.attributes.position,slide=g.attributes.cabinSlide
  const pts=[new T.Vector3(),new T.Vector3(),new T.Vector3()],hit=new T.Vector3()
  for(let k=0;k<g.index.count;k+=3){
    for(let j=0;j<3;j++){
      const i=g.index.getX(k+j)
      pts[j].fromBufferAttribute(p,i);pts[j].z+=.53*slide.getX(i)*opening
    }
    if(pts.every(v=>v.x>.9)&&ray.intersectTriangle(...pts,false,hit))return true
  }
  return false
}
test('outside cabin doors clear an actual passage in the shell and glazing, including Eco',()=>{
  for(const [g,ys] of [[cabinShell(),[-2.86,-2.76,-2.62]],[cabinGlass(),[-2.0]],[cabinShell(false),[-2.86,-2.0]]]){
    for(const y of ys)for(const side of [-1,1]){
      assert.ok(blocked(g,y,side*.25,0),'door panel present while riding')
      assert.ok(!blocked(g,y,side*.25,1),'no stationary glass or paint blocking the open door')
      assert.ok(blocked(g,y,side*.60,1),'open leaves still visible at the jamb')
    }
    g.dispose()
  }
})

test('shell, panes and culled cabins share the real station-door phase without an extra draw',()=>{
  const lift=new GondolaLift(new T.Group(),makeCourse()),line=lift.line,time=line.ride.from-2
  for(const level of [0,1,2]){
    lift.setDetail(level);lift.update(time,line.M.d)
    const included=[],seen={intersectsSphere:ball=>ball.center.x>line.M.x-3}
    for(let i=0;i<lift.n;i++)if(lift.middle[i*3]>line.M.x-3)included.push(lift.which[i])
    lift.draw(seen)
    assert.equal(lift.cabins.count,included.length)
    assert.equal(lift.root.children.filter(m=>m.isMesh&&m.visible).length,level===0?2:5)
    assert.equal(lift.cabins.geometry.attributes.cabinLoad,lift.cabinLoad)
    assert.equal(lift.glass.geometry.attributes.cabinLoad,lift.cabinLoad)
    const open=included.map(id=>cabinAt(line,time+id*line.interval).doors)
    assert.ok(open.some(v=>v===1)&&open.some(v=>v===0))
    open.forEach((v,i)=>assert.ok(Math.abs(v-lift.cabinLoad.getZ(i))<1e-6))
  }
  lift.dispose()
})

test('lower boarding and upper exit signs face the piste side, above a clear skier passage',()=>{
  const lift=new GondolaLift(new T.Group(),makeCourse()),line=lift.line
  const {position,normal,uv}=lift.names.geometry.attributes
  for(const [i,st] of line.stations.entries()){
    const side=[]
    for(let k=0;k<position.count;k++){
      if(normal.getX(k)*line.nx-normal.getZ(k)*line.nd<.99)continue
      const x=position.getX(k)-line.T.x,d=-position.getZ(k)-line.T.d
      const u=st.dir*(x*line.ox+d*line.od-st.s),l=x*line.nx+d*line.nd
      if(Math.abs(u-3)>2)continue
      assert.ok(l>6&&l<6.6)
      assert.ok(position.getY(k)>st.y+2.3)
      side.push(uv.getY(k))
    }
    assert.equal(side.length,4)
    assert.ok(Math.abs(Math.min(...side)-(i===0?0:1/3))<1e-6)
  }
  // Reference budgets measured on this exact course before the changes.
  const triangles=m=>m.geometry.index.count/3
  assert.ok(triangles(lift.static)<=9004,'Eco station/tower/rope batch')
  assert.ok(triangles(lift.static)+triangles(lift.detail)+triangles(lift.names)<=13152,'Medium / high infrastructure')
  lift.dispose()
})
