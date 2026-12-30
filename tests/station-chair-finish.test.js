import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Chairlift,chair,restraint,hinge,barUp,raised,speed,operatorHut} from '../src/chairlift.js'
import {Parts} from '../src/mesh.js'
import {terminal,terminalStructure,terminalSignPlanes} from '../src/chairlift-finish.js'
import {makeCourse} from '../src/trails.js'
import {radius} from '../src/lift-plan.js'
import {drawnGround} from '../src/homestead.js'

const close=(a,b,e=1e-5)=>Math.abs(a-b)<e
const cut=d=>d.map(a=>+a.toFixed(5))
test('chair shell keeps the original maximum extent and seat/footrest arrangement',()=>{
  const body=chair(false,false),bar=restraint()
  body.computeBoundingBox()
  assert.deepEqual(cut(body.boundingBox.min.toArray()),[-1.3,-2.245,-.37036])
  assert.deepEqual(cut(body.boundingBox.max.toArray()),[1.3,.085,.31])
  const pos=bar.attributes.position
  for(const x of [-.72,.06,.77]){
    const board=Array.from({length:pos.count},(_,i)=>i).filter(i=>Math.abs(pos.getX(i)-x)<.22&&close(pos.getY(i),-.8575)).map(i=>pos.getZ(i))
    assert.ok(board.some(z=>close(z,.71))&&board.some(z=>close(z,.85)))
  }
  body.dispose();bar.dispose()
})

test('both restraints still use the frozen local hinge, angle and carrier matrix',()=>{
  const lift=new Chairlift(new T.Group(),makeCourse()),tr=lift.track,c=lift.chairs[0]
  const t=[tr.length+Math.PI*radius/2,tr.length*.5].map(s=>s/speed)
  const p=new T.Vector3(...hinge)
  for(const [i,time] of t.entries()){
    const s=time*speed
    lift.setDetail(1);lift.update(time,-tr.sample(s).point.z)
    assert.equal(raised(tr,s),i?0:1)
    const a=new T.Matrix4().makeRotationX(i?0:barUp).setPosition(...hinge).premultiply(c.frame)
    assert.ok(c.bar.elements.every((x,j)=>close(x,a.elements[j],1e-8)))
    assert.ok(p.clone().applyMatrix4(c.frame).distanceTo(new T.Vector3().setFromMatrixPosition(c.bar))<1e-8)
  }
  lift.dispose()
})

test('same station, hut and wheel locations; only the original wheel centres rotate',()=>{
  const lift=new Chairlift(new T.Group(),makeCourse()),{nodes,slack:side,down,up}=lift.track
  const {geometry}=lift.steel,p=geometry.attributes.position,v=geometry.attributes.wheelPivot,centres=new Map()
  let stationary=0
  for(let k=0;k<p.count;k++){
    const rate=v.getW(k),x=v.getX(k),y=v.getY(k),z=v.getZ(k)
    if(!rate){stationary++;continue}
    const [dx,dy,dz]=[p.getX(k)-x,p.getY(k)-y,p.getZ(k)-z]
    const [spread,rad]=Math.abs(rate)<3?[Math.abs(dy),Math.hypot(dx,dz)]:[Math.abs(dx),Math.hypot(dy,dz)]
    assert.ok(spread<=.10009&&rad<=(Math.abs(rate)<3?radius-.02:.17)+9e-5)
    centres.set([x,y,z].join(','),{x,y,z,rate})
  }
  assert.ok(stationary>0)
  assert.equal(centres.size,2+8*(nodes.length-2))
  const pts=[...centres.values()],exists=(v,rate)=>assert.ok(pts.some(p=>close(p.rate,rate)&&close(p.x,v.x,1e-4)&&close(p.y,v.y,1e-4)&&close(p.z,v.z,1e-4)))
  for(const end of [nodes[0],nodes.at(-1)])exists(end,side*speed/radius)
  for(let i=1;i<nodes.length-1;i++)for(const s of [-1,1]){
    const P=s===side?down.path:up.path,k=i*16
    for(const q of [-1.02,-.34,.34,1.02]){
      const a=P[k],e=P[k+Math.sign(q)],w=a.clone().lerp(e,Math.abs(q)/a.distanceTo(e))
      w.x+=s*radius;w.y-=.2
      exists(w,(s===side?-1:1)*speed/.17)
    }
  }
  assert.ok(operatorHut(lift.course,nodes.at(-1)).x!==nodes.at(-1).x)

  for(const [level,range] of [[0,62],[1,180]]){
    lift.setDetail(level);lift.update(17,-nodes.at(-1).z)
    assert.equal(lift.wheelTime.value,17);assert.equal(lift.wheelRange.value,range)
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <beginnormal_vertex>\n#include <color_vertex>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <emissivemap_fragment>'}
    lift.steel.material.onBeforeCompile(shader)
    assert.equal(shader.uniforms.chairTime,lift.wheelTime)
    assert.match(shader.vertexShader,/if\(wheelNear\(wheelPivot\)\)transformed=chairRotate/)
    assert.match(shader.fragmentShader,/totalEmissiveRadiance/)
  }
  assert.equal(lift.root.children.filter(m=>m.isMesh&&!m.isInstancedMesh).length,2,'once for the lift steel and once for signs as before')
  assert.ok(geometry.index.count/3/nodes.length<8896/6,'less static geometry for each support than the Suncrest baseline of six')
  lift.dispose()
})

test('terminal supports stay inside the existing collider and above-ground cowl stays inside its old envelope',()=>{
  for(const top of [false,true]){
    const parts=new Parts(),cowl=new Parts(),base=(x,z)=>.23*x-.37*z
    terminalStructure(parts,cowl,'#186680',base,13.8,top)
    assert.equal(terminal.feet.length,3)
    // The third support sits out of line with the first two, so no view
    // makes all three supports collapse into a single-looking mast.
    const [a,b,c]=terminal.feet
    assert.notEqual((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]),0)
    const frame=parts.geo(),skin=cowl.geo(),p=frame.attributes.position
    for(let i=0;i<p.count;i++){
      const r=Math.hypot(p.getX(i),p.getZ(i))
      assert.ok(r<.845,`support exceeds central clearance: ${r}`)
      if(Math.abs(p.getY(i)-(13.8-3.1))<.5)assert.ok(p.getZ(i)>-.39,'keep steel behind the existing unload plate')
    }
    const q=skin.attributes.position,[x,z,y]=terminal.roof
    for(let i=0;i<q.count;i++){
      assert.ok(Math.abs(q.getX(i))<=x && Math.abs(q.getZ(i))<=z)
      assert.ok(q.getY(i)>=13.8+terminal.deck-1e-5 && q.getY(i)<=13.8+y+1e-5)
    }
    frame.dispose();skin.dispose()
  }
})

test('names on all four faces are in front of the opaque cowling, not hidden behind the snow cap',()=>{
  const parts=new Parts(),cowl=new Parts()
  terminalStructure(parts,cowl,'#186680',()=>0,13.8,true)
  const skin=cowl.geo().translate(0,-13.8,0),frame=parts.geo(),material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(skin,material)
  for(const sign of terminalSignPlanes()){
    const q=sign.attributes.position
    const normal=new T.Vector3().fromBufferAttribute(sign.attributes.normal,0)
    const center=new T.Box3().setFromBufferAttribute(q).getCenter(new T.Vector3())
    // Trace view rays arriving from piste height and looking up, dead on
    // or from 25 degrees to either side, for all corners and the centre.
    for(const p of [center,...[0,1,2,3].map(i=>new T.Vector3().fromBufferAttribute(q,i)).map(p=>p.lerp(center,.06))]){
      for(const shift of [-8,0,8]){
        const view=p.clone().addScaledVector(normal,17).add(new T.Vector3(normal.z*shift,-9,-normal.x*shift))
        const ray=new T.Raycaster(view,p.clone().sub(view).normalize(),0,p.distanceTo(view)-.001)
        assert.equal(ray.intersectObject(mesh).length,0)
      }
    }
    sign.dispose()
  }
  skin.dispose();frame.dispose();material.dispose()
})

test('close chairs hang from the same grip, hinge and seat; their bars move by the same matrices',()=>{
  const c=makeCourse(),lift=new Chairlift(new T.Group(),c),time=lift.track.length*.5/speed
  lift.setDetail(1)
  const [frame,bar]=[lift.frames.geometry,lift.bars.geometry].map(g=>(g.computeBoundingBox(),g.boundingBox))
  lift.update(time,-lift.track.sample(time*speed).point.z)
  const before=[lift.frames,lift.bars].map(m=>[m.count,...m.instanceMatrix.array.slice(0,m.count*16)])
  c.decor=2;lift.setDetail(1);lift.update(time,-lift.track.sample(time*speed).point.z)
  assert.deepEqual([lift.frames,lift.bars].map(m=>[m.count,...m.instanceMatrix.array.slice(0,m.count*16)]),before)
  for(const [mesh,box] of [[lift.frames,frame],[lift.bars,bar]]){
    const g=mesh.geometry;g.computeBoundingBox()
    for(const k of ['x','y','z']){assert.ok(g.boundingBox.min[k]>box.min[k]-.07,k);assert.ok(g.boundingBox.max[k]<box.max[k]+.07,k)}
  }
  // Nothing rises above the cushion where a rider sits, but a crust of snow at the back.
  const p=lift.frames.geometry.attributes.position
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))<1.1&&p.getZ(i)>-.08&&p.getZ(i)<.3)assert.ok(p.getY(i)<-2.05||p.getY(i)>-1.2)
  // The hanger passes the wheels on the side away from the tower.
  const out=lift.track.slack;let bow=0
  for(let i=0;i<p.count;i++)if(p.getY(i)<-.3&&p.getY(i)>-.7){assert.ok(p.getX(i)*out>.2);bow++}
  assert.ok(bow)
  lift.dispose()
})
test('close towers leave the carriers their way, stand in the snow, and turn their wheels with the rope',()=>{
  for(const n of [0,2,5,9]){
    const c=makeCourse(n,1,{},'free'),lift=new Chairlift(new T.Group(),c),{nodes}=lift.track,g=lift.gondola,ground=drawnGround(c)
    c.decor=2;lift.setDetail(2)
    const p=lift.steel.geometry.attributes.position
    for(const [k,e] of nodes.entries()){
      if(!k||k===nodes.length-1)continue
      // The line may run aslant to the hill: measure from the rope, and square to it.
      const P=lift.track.down.path,lean=z=>{const q=P[k*16+(z>0?-1:1)];return (q.x-e.x)/(q.z-e.z)},off=(x,z)=>Math.abs(x-lean(z)*z)/Math.hypot(1,lean(z))
      let low=1e9,worst=-9
      for(let i=0;i<p.count;i++){
        const x=p.getX(i)-e.x,y=p.getY(i)-e.y,z=p.getZ(i)-e.z
        if(Math.abs(z)>1.5||Math.abs(x)>4)continue
        if(Math.abs(x)<.84&&Math.abs(z)<.83&&y<(e.stub?-2.3:-6))low=Math.min(low,p.getY(i))
        // The hanger's way (.33 out from the rope) and the chair's under it.
        if(y<0&&y>-1)worst=Math.max(worst,off(x,z)-radius)
        if(y<-1.25&&y>-3.2)assert.ok(off(x,z)<radius-1.3,`${c.m.id} chair ${[x,y,z]}`)
      }
      assert.ok(worst<.31,`${c.m.id} ${k} in the way of a hanger ${worst}`)
      for(const [u,w] of [[-.82,-.81],[.82,-.81],[.82,.81],[-.82,.81]])assert.ok(low<ground(e.x+u,e.z+w),`${c.m.id}: a foot in the air`)
    }
    const line=g.line,q=g.detail.geometry.attributes.position,v=g.detail.geometry.attributes.wheelPivot,axis=new T.Vector3(line.nx,0,-line.nd),hubs=new Map()
    for(let i=0;i<q.count;i++)if(v.getW(i))hubs.set([v.getX(i),v.getY(i),v.getZ(i)].join(),[v.getX(i),v.getY(i),v.getZ(i),v.getW(i)])
    assert.equal(hubs.size,8*line.towers.length)
    for(const [x,y,z,rate] of hubs.values()){
      const t=line.towers.reduce((a,b)=>Math.hypot(a.x-x,a.d+z)<Math.hypot(b.x-x,b.d+z)?a:b),l=(x-t.x)*line.nx+(-z-t.d)*line.nd
      assert.ok(Math.abs(Math.abs(l)-3)<.01,'under a rope')
      // The top of a wheel goes the way its rope goes: up the hill on the piste side (gondola.js cabinAt).
      const top=new T.Vector3().crossVectors(axis,new T.Vector3(0,1,0)).multiplyScalar(rate),up=new T.Vector3(-line.ox,0,line.od)
      assert.ok(Math.sign(top.dot(up))===Math.sign(l),`${c.m.id} turns the wrong way`)
    }
    // The cabins' hangers pass on the far side of the wheels, clear of the arm.
    const at=new T.Matrix4(),pt=new T.Vector3()
    for(let time=0;time<40;time+=7){
      g.update(time,-line.towers[0].d)
      for(let i=0;i<g.cabins.count;i++){
        g.cabins.getMatrixAt(i,at);const o=pt.set(0,0,0).applyMatrix4(at).toArray(),k=(o[0]-line.towers[0].x)*line.ox+(-o[2]-line.towers[0].d)*line.od
        if(Math.abs(k)>40)continue
        pt.set(.25,-.5,0).applyMatrix4(at);assert.ok(Math.abs((pt.x-line.towers[0].x)*line.nx+(-pt.z-line.towers[0].d)*line.nd)>3.22,`${c.m.id} hanger side`)
      }
    }
    for(const t of line.towers)for(let i=0;i<q.count;i++){
      const dx=q.getX(i)-t.x,dd=-q.getZ(i)-t.d,s=dx*line.ox+dd*line.od,l=Math.abs(dx*line.nx+dd*line.nd),y=q.getY(i)-t.y
      if(Math.abs(s)<2&&l<5&&y<-.05&&y>-1.05)assert.ok(l<3.22,`${c.m.id} in the way of a cabin's hanger ${[l,y,s]}`)
      if(Math.abs(s)<2&&l<5&&y<-1.01&&y>-3.4)assert.ok(l<1.95,`${c.m.id} in the way of a cabin ${[l,y,s]}`)
    }
    lift.dispose()
  }
})
