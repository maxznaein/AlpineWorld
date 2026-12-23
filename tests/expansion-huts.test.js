import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {clearOf,propsOf,sceneryPlan,underLift} from '../src/scenery.js'
import {colliders,contact} from '../src/solids.js'
import {gondolaClear} from '../src/gondola.js'
import {dragLine} from '../src/chairlift.js'
import {plantings} from '../src/forest.js'
import {Parts} from '../src/mesh.js'
import {drawLandmark,hutDesigns,hutGeometry} from '../src/expansion-huts.js'

const ids=['vambril','thimbrake','purliven']
const huts=p=>p.sections.flatMap(q=>q.chalets).filter(h=>h.landmark)

test('the three mountain huts have different 3D rooflines, overhanging balconies and glazed walls',()=>{
  const sizes=new Set(),baySamples=[3.75,2.43,2.89],decks=[2.9,.56,1.06]
  for(const [i,id] of ids.entries()){
    const g=hutGeometry(id),s=hutDesigns[id],p=g.attributes.position
    g.computeBoundingBox()
    const b=g.boundingBox
    assert.ok(b.min.x>=-s.hx&&b.max.x<=s.hx&&b.min.z>=s.z0&&b.max.z<=s.z1&&b.max.y<=s.h,id)
    assert.ok(g.index.count>2000&&g.attributes.color.count===p.count,id)
    sizes.add(p.count)
    const balconyVertices=[],wallVertices=[]
    for(let j=0;j<p.count;j++){
      const [x,y,z]=[p.getX(j),p.getY(j),p.getZ(j)]
      if(z>s.deck[2]-.23&&Math.abs(y-decks[i])<.43)balconyVertices.push(x)
      if(z>s.base[2]-.22&&z<s.deck[2]-.37&&Math.abs(y-baySamples[i])<.98)wallVertices.push(x)
    }
    assert.ok(Math.max(...balconyVertices)-Math.min(...balconyVertices)>5,id+' has a full, load-bearing deck outside the front wall')
    assert.ok(wallVertices.length>100,id+' has separately modelled panes and mullions')
    g.dispose()
  }
  assert.equal(sizes.size,3,'these are not recolours of one hut geometry')
})

test('all 21 new run landmarks have deterministic distinct, safe sites and matching colliders',()=>{
  for(const [i,id] of ids.entries()){
    const distances=new Set()
    for(let r=0;r<7;r++){
      const c=makeCourse(9+i,r,{},'free'),p=sceneryPlan(c),[h]=huts(p),design=hutDesigns[id]
      assert.equal(huts(p).length,1,c.name)
      assert.equal(h.landmark,c.m.id)
      assert.ok(!distances.has(h.d),c.name+' must have its own distance')
      distances.add(h.d)
      assert.ok(Math.abs(h.d-design.sites[r][0])<=24)
      assert.deepEqual(huts(sceneryPlan(c)),[h])
      const own=propsOf(c,p,[]).filter(o=>o.landmark)
      assert.equal(own.length,1)
      const [o]=colliders(c,own)
      assert.ok(o,c.name+' hull is included in the rider and chase camera plans')
      assert.ok(!underLift(c,o.x,o.d,o.R+.5),c.name+' chair clearance')
      assert.ok(!gondolaClear(c,o.x,o.d,o.h,o.R+.4),c.name+' gondola clearance')
      const drag=dragLine(c)
      if(drag)for(const d of [o.d-o.R,o.d,o.d+o.R])if(d>drag.d0-5&&d<drag.d1+5){
        assert.ok(Math.abs(o.x-drag.at(d))>=o.R+4.7,c.name+' drag clearance')
      }
      for(let d=o.d-o.R;d<=o.d+o.R;d+=.25)for(const side of [-1,1]){
        assert.ok(!contact(o,c.center(d)+side*(c.half(d)+.60),d,0),c.name+' piste clearance')
      }
      for(const [x,z,ground] of h.piers){
        const cs=Math.cos(h.yaw),sn=Math.sin(h.yaw)
        const snow=c.heightAt(h.x+h.scale*(x*cs+z*sn),h.d+h.scale*(x*sn-z*cs))
        assert.ok(Math.abs(snow-(h.y+ground*h.scale))<1e-8,c.name+' pier reaches sampled snow')
      }
    }
  }
})

test('each landmark meshes into the real scenery plan and clears branches and trail obstacles',()=>{
  for(const [n,r,mode] of [[9,0,'race'],[10,5,'glade'],[11,0,'park']]){
    const c=makeCourse(n,r,{},mode),plan=sceneryPlan(c),[h]=huts(plan),b=new Parts(),s=hutDesigns[h.landmark]
    drawLandmark(b,h)
    const p=b.geo(),v=p.attributes.position
    const keep=clearOf(c,plan),[o]=keep.solids.filter(o=>o.landmark)
    const top=colliders(c,[o])[0].top
    for(let j=0;j<v.count;j++){
      assert.ok(contact(o,v.getX(j),-v.getZ(j),.025),c.name+' drawn vertex outside its box')
      assert.ok(v.getY(j)<top+.001,c.name+' visible roof must not exceed the collision envelope')
    }
    const cs=Math.cos(h.yaw),sn=Math.sin(h.yaw)
    for(const u of [-s.hx,0,s.hx])for(const v of [s.z0,0,s.z1]){
      const x=h.x+h.scale*(u*cs+v*sn),d=h.d+h.scale*(u*sn-v*cs)
      assert.ok(!gondolaClear(c,x,d,top-c.heightAt(x,d),.35),c.name+' roof corner clears the moving cabin')
    }
    for(const t of plantings(c,keep))assert.ok(!contact(o,t.x,t.d,.3),c.name+' tree too near the hut')
    for(const tree of c.trees)assert.ok(!contact(o,tree.x,tree.d,.3),c.name+' glade tree too near the hut')
    p.dispose()
  }
  for(let n=0;n<9;n++){
    assert.ok(!hutDesigns[mountains[n].id])
    assert.equal(huts(sceneryPlan(makeCourse(n,0,{},'free'))).length,0)
  }
})
