import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,defaultBoard,budget,colors} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
for(const board of [true,false]){
  test((board?'Board':'Skis')+' · joints keep their length throughout turns, tucks, jumps and landings',()=>{
    const c=makeCourse(4,2,{jumps:140},'park'),r=spawn(c,board),u=still()
    const athlete=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    let shin=3,maxError=0,hip=2,sep=2,hand=1
    const states=new Set()
    for(let i=0;i<16500&&!r.ended;i++){
      if(i%130===0)u.steer=-Math.sign(u.steer||1)*.93
      u.brake=(i%1500)<40
      u.tuck=i%980>550
      if(i%550===0)u.jump=true
      tick(r,c,u,step,true)
      if(i%8)continue
      athlete.pose(r.time,r,'ride')
      const [a,b]=athlete.parts
      if(!(r.down>0||r.grab>.02))sep=Math.min(sep,a.knee.distanceTo(b.knee))
      for(const part of athlete.parts){
        const {knee,ankle,hip:top,shoulder,elbow,glove}=part
        maxError=Math.max(maxError,Math.abs(top.distanceTo(knee)-.444),Math.abs(ankle.distanceTo(knee)-.428),Math.abs(elbow.distanceTo(shoulder)-.325),Math.abs(glove.position.distanceTo(elbow)-.32))
        // A rider sliding on a hip or folded round a grab is meant to be
        // out of the riding posture. Limb lengths still have to hold.
        if(r.down>0||r.grab>.02){states.add(r.down>0?'down':'grab');continue}
        shin=Math.min(shin,knee.y-ankle.y)
        hip=Math.min(hip,top.y-knee.y)
        hand=Math.min(hand,glove.position.y)
      }
    }
    console.log({shin,hip,sep,maxError,hand,states:[...states]})
    assert.ok(shin>.115,'knee must stay above the ankle')
    assert.ok(hip>-.02,'hip must stay level with or above the knee')
    assert.ok(sep>.175,'knees should not clip')
    assert.ok(hand>.057,'gloves must clear the snow')
    assert.ok(maxError<.0001,'limbs should never stretch or disconnect')
    athlete.dispose()
  })
}
// What one frame draws: meshes that are showing, and the triangles inside each draw range.
const census=root=>{
  let calls=0,triangles=0,shadows=0
  root.traverse(o=>{
    if(!o.isMesh||!o.visible)return
    calls++
    shadows+=o.castShadow?1:0
    triangles+=Math.min(o.geometry.index.count,o.geometry.drawRange.count)/3
  })
  return {calls,triangles,shadows}
}
test('the rider stays inside its triangle and draw-call budget, with a lighter copy for far riders and weak tablets',()=>{
  assert.ok(budget.triangles<=24000&&budget.calls<=10)
  for(const board of [true,false])for(const pack of [0,5]){
    const a=new Rider(null,board,{...(board?defaultBoard:defaultSkier),pack},null)
    const full=census(a.root)
    assert.equal(full.calls,board?3:4,'one skinned figure, the lens and the skis or board')
    assert.equal(full.shadows,full.calls-1,'the lens casts no shadow')
    assert.ok(full.calls<=budget.calls&&full.triangles<=budget.triangles,`full ${full.triangles}`)
    a.setDetail(0)
    const lite=census(a.root)
    assert.equal(lite.calls,full.calls)
    assert.ok(lite.triangles<=budget.lite&&lite.triangles<.62*full.triangles,`lite ${lite.triangles} of ${full.triangles}`)
    // The helmet camera keeps the boots and what is under them, at either detail.
    for(const fine of [false,true]){
      a.use(fine)
      a.firstPerson(true)
      const g=a.figure.geometry
      assert.ok(g.userData.boots>0&&g.drawRange.count===g.userData.boots&&!a.lens.visible)
      assert.ok(census(a.root).triangles<.4*full.triangles)
      a.firstPerson(false)
      assert.equal(g.drawRange.count,Infinity)
      assert.ok(a.lens.visible)
    }
    assert.equal(census(a.root).triangles,full.triangles)
    // Every vertex hangs on real bones with weights that sum to one.
    for(const g of [a.full,a.lite]){
      const i=g.attributes.skinIndex,w=g.attributes.skinWeight,bones=a.figure.skeleton.bones.length
      assert.equal(bones,board?18:20)
      for(let k=0;k<i.count;k++){
        assert.ok(i.getX(k)<bones&&i.getY(k)<bones)
        assert.ok(Math.abs(w.getX(k)+w.getY(k)+w.getZ(k)+w.getW(k)-1)<1e-6)
      }
      assert.equal(g.attributes.gloss.count,i.count)
    }
    const gone=new Set(),made=new Set()
    a.root.traverse(o=>{if(o.isMesh)for(const x of [o.geometry,o.material]){made.add(x);x.addEventListener('dispose',()=>gone.add(x))}})
    for(const x of [a.full,a.lite]){made.add(x);x.addEventListener('dispose',()=>gone.add(x))}
    a.dispose()
    assert.equal(gone.size,made.size,'everything built is disposed')
  }
})
test('posing turns bones and rewrites no vertices; limbs and gloves meet their joints',()=>{
  for(const board of [true,false]){
    const c=makeCourse(1,1,{},'park'),r=spawn(c,board),a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    const version=()=>a.figure.geometry.attributes.position.version+a.figure.geometry.attributes.normal.version
    const before=version(),y=new T.Vector3(),at=new T.Vector3()
    for(const state of [{...r,time:1,speed:27},{...r,time:3,speed:31,tuck:1},{...r,time:2,speed:23,edge:.88,lean:.83,press:.64},{...r,time:2,speed:18,jump:1.8,air:.51,spinVelocity:5.2},{...r,time:1,speed:5,wedge:1},{...r,time:1,speed:6,down:.8,downSide:1},{...r,time:2,speed:15,jump:1.5,air:.5,grab:1,grabKind:2}]){
      a.pose(state.time,state,'ride')
      for(const p of a.parts){
        const reach=(bone,length)=>at.copy(bone.position).addScaledVector(y.set(0,1,0).applyQuaternion(bone.quaternion),length)
        for(const bone of p.leg)assert.ok(bone.position.distanceTo(p.knee)<1e-9)
        for(const bone of p.arm)assert.ok(bone.position.distanceTo(p.elbow)<1e-9)
        assert.ok(reach(p.leg[0],-.428).distanceTo(p.ankle)<1e-6,'shin reaches the ankle')
        assert.ok(reach(p.leg[2],.444).distanceTo(p.hip)<1e-6,'thigh reaches the hip')
        assert.ok(reach(p.arm[0],-.32).distanceTo(p.glove.position)<1e-6,'forearm reaches the glove')
        assert.ok(reach(p.arm[2],.325).distanceTo(p.shoulder)<1e-6,'upper arm reaches the shoulder')
        // The cuff of the glove lies along the forearm, and the joint bone never thins the limb.
        assert.ok(y.set(0,1,0).applyQuaternion(p.glove.quaternion).dot(at.copy(p.elbow).sub(p.glove.position).normalize())>.9999)
        for(const mid of [p.leg[1],p.arm[1]])assert.ok(mid.scale.x>=1&&mid.scale.x<1.25&&mid.scale.y===1)
        for(const q of [...p.leg,...p.arm,p.glove])assert.ok(Math.abs(q.quaternion.length()-1)<1e-6&&Number.isFinite(q.position.x))
      }
    }
    assert.equal(version(),before,'no vertex or normal is rewritten when the rider moves')
    a.dispose()
  }
})
test('every cosmetic colour reaches the model',()=>{
  const near=(g,hex)=>{
    const want=new T.Color(hex),c=g.attributes.color,tol=.14*Math.max(want.r,want.g,want.b)+.004
    for(let i=0;i<c.count;i++)if(Math.abs(c.getX(i)-want.r)<tol&&Math.abs(c.getY(i)-want.g)<tol&&Math.abs(c.getZ(i)-want.b)<tol)return true
    return false
  }
  for(const board of [true,false])for(const n of [1,3]){
    const look={jacket:n,pants:n,helmet:n+1,goggles:n,deck:n,pack:n},a=new Rider(null,board,look,null)
    for(const k of ['jacket','pants','helmet','pack','deck'])assert.ok(near(a.figure.geometry,colors[k][look[k]][1]),`${k} on the figure`)
    const deck=board?a.boardBase.children[0]:a.parts[0].base.children.find(o=>o.isMesh)
    assert.ok(deck.isMesh&&near(deck.geometry,colors.deck[n][1]),'deck colour on the skis or board')
    assert.ok(a.lens.material.uniforms.tint.value.equals(new T.Color(colors.goggles[n][1])))
    assert.equal(a.colors.pants,colors.pants[n][1])
    a.dispose()
  }
  // 'No pack' takes the bag off.
  const bare=new Rider(null,false,{...defaultSkier,pack:5},null),packed=new Rider(null,false,defaultSkier,null)
  assert.ok(bare.full.index.count<packed.full.index.count)
  bare.dispose();packed.dispose()
})

test('a ghost, whose materials are clones, still changes to its lighter shape far away',()=>{
  for(const board of [true,false]){
    const a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    a.root.traverse(o=>{if(o.material)o.material=o.material.clone()})
    a.use(false);assert.equal(a.figure.geometry,a.lite)
    a.use(true);assert.equal(a.figure.geometry,a.full)
    a.dispose()
  }
})
