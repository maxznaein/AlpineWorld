import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {stationSkier,carryingDoorU,carryHeight} from '../src/station-queue.js'
import {makeCourse,mountains,smooth} from '../src/trails.js'
import {cabinAt,gondolaLine,hang,gauge} from '../src/gondola.js'
import {GondolaLift} from '../src/gondola-view.js'
import {publicQueue,trafficCrossing} from '../src/station-traffic.js'

test('all station outfits use the pedestrian pose and keep boots down and compact hand gear up',()=>{
  for(let i=0;i<6;i++){
    for(const walking of [false,true]){
      const g=stationSkier(i,walking),p=g.attributes.position,start=g.userData.carryStart,mark=g.attributes.queueBoot
      let soleMin=Infinity,spanMin=Infinity,spanMax=-Infinity,carryMin=Infinity
      for(let j=0;j<p.count;j++){
        const x=p.getX(j),y=p.getY(j),z=p.getZ(j)
        if(j<start){
          soleMin=Math.min(soleMin,y)
          assert.ok(!walking||mark.getX(j)<=1&&mark.getX(j)>=-1)
        }else{
          assert.ok(!walking||mark.getX(j)===2,'all the carried props follow the glove, not the feet')
          assert.ok(y>.18&&y<1.68,'tails off platform / tips below the head')
          assert.ok(Math.abs(x)<.43&&Math.abs(z)<.4,'carry stays tucked beside the jacket')
          carryMin=Math.min(carryMin,y)
          if(x>.22){spanMin=Math.min(spanMin,y);spanMax=Math.max(spanMax,y)}
        }
      }
      assert.ok(soleMin>=-1e-5&&soleMin<.015,'boot sole meets floor');
      assert.ok(spanMax-spanMin>1.25,'recognizable full-length paired skis')
      assert.ok(carryMin>.19,'pole tips off platform')
      // Slice the triangles at glove height, not just the vertices; the
      // pole shafts and flat ski sides both run through their grips.
      const a=g.index.array
      let grips=0
      for(let j=0;j<a.length;j+=3)for(let edge=0;edge<3;edge++){
        const u=a[j+edge],v=a[j+(edge+1)%3]
        if(u<start||v<start)continue
        const lo=p.getY(u),hi=p.getY(v)
        if((lo-carryHeight)*(hi-carryHeight)>=0)continue
        const t=(carryHeight-lo)/(hi-lo),x=p.getX(u)+(p.getX(v)-p.getX(u))*t,z=p.getZ(u)+(p.getZ(v)-p.getZ(u))*t
        if(Math.abs(Math.abs(x)-.286)<.052&&Math.abs(z-.064)<.062)grips|=x<0?1:2
      }
      assert.equal(grips,3,'both skis and poles pass through their gloved grips')
      g.dispose()
    }
  }
})

test('the rendered person and equipment clear both edges and the head of either real gondola doorway',()=>{
  for(const [n,m] of mountains.entries()){
    const c=makeCourse(n,m.all.length-1,{},'free'),line=gondolaLine(c)
    for(const idx of [0,1]){
      const station=line.stations[idx],{head}=publicQueue(c,idx),g=stationSkier(head.style,true),p=g.attributes.position,tag=g.attributes.queueBoot
      const mark=idx===0?line.ride.to+4:line.ride.from-3.5
      const doorFace=gauge/2+.96,soffit=hang-1.52
      let saw=0
      for(let dt=-.93;dt<.64;dt+=.018){
        const tau=mark+dt,st=cabinAt(line,tau),a=trafficCrossing(line,idx,tau,st,head)
        if(!a)continue
        const doorU=(st.s-station.s)*station.dir,centre=carryingDoorU(a,head,doorU)
        const duck=a.duck*.36
        // Exactly the shader's translation shape, including the swing of
        // the feet. In the two stations a +x hand projects the same
        // direction along local u, while +z faces opposite along local l.
        for(let j=0;j<p.count;j++){
          const gear=tag.getX(j)>1.5,leg=gear?0:tag.getX(j),angle=Math.sin(a.phase)*a.amp*.16
          const l=a.l+(idx===0?1:-1)*(p.getZ(j)+leg*angle)
          const h=a.h+p.getY(j)-duck*smooth(.40,1.54,gear?carryHeight:p.getY(j))+Math.abs(leg)*Math.max(0,Math.sign(leg)*angle)*.48
          const u=centre+p.getX(j)-doorU
          if(gear)assert.ok(h>.08,'rigid bundle stays off the deck even while the glove ducks')
          if(Math.abs(l-doorFace)>.12)continue
          assert.ok(Math.abs(u)<.50,`${m.name} terminal ${idx}: ${u} grazes door rail`)
          assert.ok(h<soffit-.025,`${m.name} terminal ${idx}: ${h} rubs the fascia`)
          saw++
        }
      }
      assert.ok(saw>1200,'sampled through real cabin aperture, not only waiting pose')
      g.dispose()
    }
  }
})

test('additional skis and poles are still in the existing static mesh on Eco and Medium',()=>{
  const lift=new GondolaLift(new Group(),makeCourse(0,1,{},'free'))
  const mat=lift.static.material
  const rig=lift.static.geometry.attributes.queueRig
  assert.ok(rig.array.some((v,i)=>i%2===1&&v===2),'carried gear marking survives the station bake')
  for(const level of [0,1,2]){
    lift.setDetail(level);assert.equal(lift.static.material,mat)
    assert.equal(lift.root.children.filter(m=>m.visible&&m.isMesh).length,level?5:2)
    assert.ok(lift.static.geometry.index.count/3<=8750)
  }
  lift.dispose()
})
