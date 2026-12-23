import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,defaultBoard,budget} from '../src/rider.js'
import {choices} from '../src/looks.js'

const drawn=(r,type,z=3)=>{const cam=new T.Object3D();cam.position.z=z;cam.updateMatrixWorld();r.root.updateMatrixWorld(true);r.figure.onBeforeRender({shadowMap:{type}},null,cam)}
test('ski clothes are sewn on High and Ultra only, inside the budget with any pack and body, and Medium keeps the figure it had',()=>{
  for(const board of [false,true])for(const pack of [0,5]){
    const r=new Rider(new T.Group(),board,{...(board?defaultBoard:defaultSkier),pack},null)
    drawn(r,T.PCFSoftShadowMap);const sewn=r.figure.geometry;assert.ok(r.sewn)
    drawn(r,T.PCFShadowMap);const plain=r.figure.geometry;assert.notEqual(plain,sewn);assert.ok(!r.sewn)
    assert.ok(sewn.index.count/3<=budget.triangles-1784,'room for the skis and the lens: '+sewn.index.count/3)
    // First person cuts the figure at the same places, and a change of quality keeps the cut.
    r.firstPerson(true);drawn(r,T.PCFSoftShadowMap);assert.equal(r.figure.geometry.drawRange.count,sewn.userData.boots);r.firstPerson(false)
    drawn(r,T.PCFSoftShadowMap);assert.equal(r.figure.geometry,sewn,'nothing is built twice')
    drawn(r,T.PCFSoftShadowMap,90);assert.equal(r.figure.geometry,r.lite,'far away the light copy')
    r.dispose()
  }
})
test('every body shape wears them without a broken point',()=>{
  for(let build=0;build<choices.build.length;build++){
    const r=new Rider(null,false,{...defaultSkier,build},null);r.tailor(true)
    for(const n of ['position','normal','color'])assert.ok(r.full.attributes[n].array.every(Number.isFinite),n)
    r.dispose()
  }
})
