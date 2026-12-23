import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {roomGeometry,roomMaterial,rescue} from '../src/indoors.js'
import {roomSize} from '../src/scenes.js'

const {w,front,back,h}=roomSize
test('rooms: light enough for a phone, finite, walls without gaps, and nothing left lying where people stand or walk',()=>{
  for(const [kind,most] of [['kitchen',30000],['ward',30000],['hotel',9000],['office',9000],['van',21000]]){
    const g=roomGeometry(kind),p=g.attributes.position,n=g.attributes.normal;assert.ok(g.index.count/3<most,kind+' '+g.index.count/3)
    let corner=0
    for(let i=0;i<p.count;i++){
      const [x,y,z]=[p.getX(i),p.getY(i),p.getZ(i)];assert.ok(Number.isFinite(x+y+z+n.getX(i)+n.getY(i)+n.getZ(i)),kind)
      assert.ok(Math.abs(x)<w/2+.2&&z>-back-.2&&z<front+.2&&y>-.2&&y<h+.2,`${kind} has something outside at ${x} ${y} ${z}`)
      if(Math.abs(Math.abs(x)-w/2)<1e-4&&Math.abs(z+back)<1e-4&&(Math.abs(y)<1e-4||Math.abs(y-h)<1e-4))corner++
      // Mum's way round the table, and the floor in front of the bed (story-acting.js stagings).
      if(kind==='kitchen'&&y>.05&&y<1.5)assert.ok(!(z>.45&&z<1.2&&Math.abs(x)<1.4),`in Mum's way: ${x} ${y} ${z}`)
      if(kind==='ward'&&y>.09&&y<1.5)assert.ok(!(z>-.80&&z<1.2&&Math.abs(x)<1.7),`in front of the bed: ${x} ${y} ${z}`)
    }
    assert.ok(corner>=4,kind+' has sharp corners')
  }
})
test('the paint of a room compiles into the parts of the shader it names, one program for all rooms',()=>{
  const {vertexShader,fragmentShader}=T.ShaderLib.lambert,keys=new Set()
  for(const kind of ['kitchen','ward','hotel','office','van']){
    const m=roomMaterial(kind,0,0,0,new T.Vector3(0,.6,-.8)),q={uniforms:{},vertexShader,fragmentShader};m.onBeforeCompile(q)
    for(const part of ['float sky=','float edge=','float track=','roomHands[i]'])assert.ok(q.fragmentShader.includes(part),kind+' '+part)
    assert.equal(q.uniforms.roomHands.value.length,4);assert.equal(q.uniforms.roomFeet.value.length,5);keys.add(m.customProgramCacheKey())
  }
  assert.equal(keys.size,1)
})
test('the rescue set lies on the snow, on a slope too, and stays small',()=>{
  const c={heightAt:(x,d)=>-.45*d+.1*x},g=rescue(c,{sled:[2,1],yaw:.4,above:[1,4,.3],lost:[-1,-2,1,2,-1.5],coach:[-2,3,1.4]},['#24dbea','#d2fd13','#24dbea']),p=g.attributes.position
  let low=9,high=-9;for(let i=0;i<p.count;i++){const up=p.getY(i)-c.heightAt(p.getX(i),-p.getZ(i));low=Math.min(low,up);high=Math.max(high,up)}
  assert.ok(low>-.45&&high<1.7,low+' '+high);assert.ok(g.index.count/3<9000,g.index.count/3+' triangles');assert.ok([...g.attributes.normal.array].every(Number.isFinite))
})
