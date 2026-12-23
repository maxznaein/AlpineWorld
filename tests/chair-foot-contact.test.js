import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Chairlift} from '../src/chairlift.js'
import {chairRide,fall,settle} from '../src/chair-ride.js'

const no={update(){}}
test('skis and snowboard rest on the actual unloading deck as the legs stand',()=>{
  for(const [peak,board,decor] of [[0,false,0],[1,true,0],[0,false,2]]){
    for(const fps of [15,60]){
      const c=Object.assign(makeCourse(peak,0,{},'free'),{decor}),scene=new T.Scene(),lift=new Chairlift(scene,c)
      const v=new T.Vector3(),w={scene,c,time:3,wind:0,idle:{},camera:new T.PerspectiveCamera(),lift:{chairs:lift,update(){}},
        rider:{root:{},board,colors:{deck:'#ff9900',pants:'#373b45'}},field:no,scenery:no,sky:no,liftDone:false,present(){}}
      chairRide(w,.0001)
      w.liftStart=w.liftTop.s-28
      let frames=0
      for(let i=0;i<40*fps&&!w.liftDone;i++){
        w.time+=1/fps;chairRide(w,1/fps)
        const k=w.liftTop,t=w.liftOff?.t
        if(t==null||t>settle)continue
        const g=w.liftLegs.gear,p=g.geometry.attributes.position
        g.updateWorldMatrix(true,false)
        let floor=Infinity
        for(let j=0;j<p.count;j++){
          v.fromBufferAttribute(p,j).applyMatrix4(g.matrixWorld)
          if(Math.abs(v.x-k.x)<=1.05&&v.z>=k.z-.5&&v.z<=k.z+9){
            floor=Math.min(floor,v.y-(k.deck-fall*(v.z-k.z)))
          }
        }
        assert.ok(floor>=.0059&&floor<=.0061,`${c.name} ${fps}fps t=${t}: ${floor}`)
        frames++
      }
      assert.ok(w.liftDone&&frames>fps*3.4)
      if(decor){
        // The worn snow never comes up through the skis.
        const p=w.liftDeck.geometry.attributes.position,k=w.liftTop
        for(let j=0;j<p.count;j++)if(Math.abs(p.getX(j)-k.x)<.3)assert.ok(p.getY(j)<=k.deck-fall*(p.getZ(j)-k.z)+.001)
      }
      lift.dispose()
    }
  }
})
