import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3,Color,Group} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {roamGates} from '../src/roam-gondola.js'
import {stationApproachShot} from '../src/station-approach-view.js'
import {stationSkier} from '../src/station-queue.js'
import {GondolaLift} from '../src/gondola-view.js'

test('each platform passenger has boot soles, hand-carried equipment and visible faces',()=>{
  const skins=['#be8667','#794a34','#e2ab8c']
  for(let i=0;i<3;i++){
    const g=stationSkier(i),p=g.attributes.position,color=g.attributes.color
    const matches=(j,h)=>{
      const c=new Color(h)
      return Math.abs(color.getX(j)-c.r)+Math.abs(color.getY(j)-c.g)+Math.abs(color.getZ(j)-c.b)<1e-5
    }
    let left=0,right=0,poles=0,skis=0,goalTop=0,face=0,mouth=0,lens=0,eyes=0
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j)
      if(j>=g.userData.carryStart){
        assert.ok(y>.18&&y<1.66,'hand gear never on the deck or over the head')
        if(x<-.22&&matches(j,'#8798ab'))poles++
        if(x>.22&&y>.7&&y<1)skis++
        if(x>.22&&y>1.52)goalTop++
      }else if(y<.025&&Math.abs(z)<.2){if(x<-.02)left++;if(x>.02)right++}
      if(y>1.46&&z>.1&&matches(j,skins[i]))face++
      if(y>1.45&&matches(j,'#794e45'))mouth++
      if(y>1.5&&matches(j,'#d8eced'))lens++
      if(y>1.5&&matches(j,'#302d36'))eyes++
    }
    assert.ok(left&&right&&poles&&skis&&goalTop&&face&&mouth&&lens);assert.equal(eyes>0,i<2)
    assert.equal(g.attributes.joint,undefined)
    g.dispose()
  }
})

test('landscape and portrait frame the door and queue from the piste side above the snow',()=>{
  for(const [peak,m] of mountains.entries()){
    const c=makeCourse(peak,m.all.length-1,{},'free'),stops=roamGates(c),st=stops.line.stations[1],{piste}=stops.lower
    const mark=(u,l,h)=>{
      const p=stops.line.at(st.s+st.dir*u,l);return new Vector3(p.x,st.y+h,-p.d)
    }
    for(const aspect of [.5,1.5]){
      const cam=new PerspectiveCamera(67,aspect,.1,2000)
      cam.position.set(piste.x,piste.y+2,-piste.d+3);cam.lookAt(piste.x,piste.y,-piste.d)
      const from=cam.clone(),shot=stationApproachShot(cam,c,stops,piste)
      shot(cam,0)
      assert.ok(cam.position.distanceTo(from.position)<1e-8&&cam.quaternion.angleTo(from.quaternion)<1e-7)
      for(let j=0;j<180;j++)shot(cam,1/15)
      cam.updateMatrixWorld(true);cam.updateProjectionMatrix()
      for(const target of [mark(3,6.42,2.62),mark(1.35,6.42,.12),mark(4.65,6.42,.12),mark(.4,5.16,1.66),mark(-2.20,5,1.5)]){
        const p=target.clone().project(cam)
        assert.ok(p.z>-1&&p.z<1&&Math.abs(p.x)<.99&&Math.abs(p.y)<.96,`${m.name}: ${aspect} -> ${p.toArray()}`)
      }
      const portrait=Math.min(1,Math.max(0,(1.25-aspect)/.75)),aim=mark(1.8-.42*portrait,5.4,1.65)
      for(let k=0;k<28;k++){
        const p=cam.position.clone().lerp(aim,k/28)
        assert.ok(p.y>c.heightAt(p.x,-p.z)+.1,`bank interrupts view on ${m.name}`)
      }
    }
  }
})

test('higher-quality people remain inside the previous Suncrest infrastructure budgets',()=>{
  const lift=new GondolaLift(new Group(),makeCourse())
  for(const level of [0,1]){
    lift.setDetail(level)
    assert.equal(lift.root.children.filter(m=>m.visible&&m.isMesh).length,level?5:2)
    const tris=(level?[lift.static,lift.detail,lift.names]:[lift.static]).reduce((n,m)=>n+m.geometry.index.count/3,0)
    assert.ok(tris<=(level?12548:8876))
  }
  lift.dispose()
})
