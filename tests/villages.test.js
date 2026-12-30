import test from 'node:test'
import assert from 'node:assert/strict'
import {openCourse,tarnholt} from '../src/open-mountain.js'
import {makeCourse,mountains} from '../src/trails.js'
import {modes} from '../src/config.js'
import {finishArchitecture,footprint,villageRadius,villageLiftClear,villageSolid,segmentGap} from '../src/village.js'
import {underLift,sceneryPlan,propsOf} from '../src/scenery.js'
import {gondolaClear} from '../src/gondola.js'
import {Parts} from '../src/mesh.js'
import {drawVillageHome,villagePathGeometry,homesteads} from '../src/homestead.js'
import {colliders,contact,shape,hitSolids} from '../src/solids.js'

const open=openCourse(null,shape),p=open.plan(),sites=p.huts.filter(h=>h.tag)
const dist=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
const EPS=.003

test('Tarnholt has a real street, distinctive services and farm houses around an open common',()=>{
  assert.equal(sites.filter(h=>h.form).length,20)
  for(const [tag] of [['church'],['hotel'],['bakery'],['shop'],['farmhouse'],['groomer']])assert.ok(sites.some(h=>h.tag===tag),tag)
  assert.ok(sites.filter(h=>h.tag==='farm').length>=2)
  assert.ok(sites.filter(h=>h.tag==='lamp').length>=6)
  const west=p.paths.filter(h=>h.role==='street'&&h.a.x<30)
  assert.ok(west.length>=70)
  assert.ok(west.at(0).a.x<-225&&west.at(-1).b.x>13)
  for(let i=1;i<west.length;i++)assert.ok(dist(west[i-1].b,west[i].a)<.005,'the west high street is connected')
  assert.ok(p.paths.some(h=>h.role==='door')&&p.paths.some(h=>h.role==='square'))
  assert.deepEqual(p.huts.filter(h=>!h.tag).map(h=>[h.x,h.d]),[[-150,1812],[120,118],tarnholt.finds.find(f=>f.kind==='cabin').at.toReversed()])
})

test('Tarnholt roofs and solids, lanterns, groomer and paths clear every station, lift, track and runout',()=>{
  for(const h of sites){
    const R=villageRadius(h)
    assert.ok(villageLiftClear(tarnholt.lifts,h.x,h.d,R),h.tag)
    for(const {from,to} of tarnholt.lifts)for(const at of [from,to])assert.ok(Math.hypot(h.x-at[1],h.d-at[0])-R>=40,h.tag)
    for(const q of tarnholt.pistes){
      const e=q.line.at(-1),out=[e[0]+(e[0]>3700?145:56),e[1]]
      assert.ok(segmentGap(h.x,h.d,e,out)-R>=q.half+12,h.tag+' '+q.name)
    }
    for(const [x,d] of footprint(h))assert.ok(open.border(x,d)>=2,h.tag)
    assert.ok(!sites.some(o=>o!==h&&dist(o,h)<villageRadius(o)+R),h.tag)
    assert.ok(!p.trees.some(t=>Math.abs(t.d-h.d)<R+2&&dist(t,h)<R+1.15),h.tag+' trees')
    open.follow({x:h.x,d:h.d,time:1})
    const o=open.solids.find(q=>q.x===h.x&&q.d===h.d&&q.village===h.tag)
    assert.ok(o&&contact(o,h.x,h.d)&&o.top>=h.y+h.h-EPS,h.tag+' collider')
  }
  for(const {a,b,w} of p.paths){
    const n=Math.max(1,Math.ceil(dist(a,b)/.27)),dx=b.x-a.x,dd=b.d-a.d,l=Math.hypot(dx,dd)
    for(let i=0;i<=n;i++)for(const side of [-1,0,1]){
      const x=a.x+dx*i/n+side*.62*w*dd/l,d=a.d+dd*i/n-side*.62*w*dx/l
      assert.ok(open.border(x,d)>1&&villageLiftClear(tarnholt.lifts,x,d),'path crosses kept-clear snow')
      assert.ok(!sites.some(h=>contact(shape(villageSolid(h,open.terrain)),x,d,0)),'path intersects a wall')
    }
  }
  const g=villagePathGeometry(open,p.paths),{position:at,color}=g.attributes
  assert.ok(g.index.count/3<p.paths.length*80,'path budget')
  for(let i=0;i<at.count;i++){
    assert.ok(Math.abs(at.getY(i)-open.heightAt(at.getX(i),-at.getZ(i))-.07)<1e-3,'a road lies on the snow')
    if(i%8===0||i%8===7)assert.equal(color.getW(i),0,'and fades out at its edges')
  }
  g.dispose()
})

test('every village solid fits both visual tiers and is a real blocking collision',()=>{
  const examples=[...sites,...mountains.flatMap((_,n)=>sceneryPlan(makeCourse(n,0,{},'free')).sections.flatMap(q=>q.chalets.filter(h=>h.tag)))]
  for(const h of examples){
    const b=new Parts()
    drawVillageHome(b,{...h,kind:'hut'}) // the open scenery plot supplies this tag
    const g=b.parts[0],own=g.userData.home,local=own.geometry()
    assert.equal(own.kind,'village')
    local.computeBoundingBox();g.computeBoundingBox()
    const {min,max}=local.boundingBox
    assert.ok(Math.max(-min.x,max.x)*h.scale<=h.hx+EPS,h.tag+' x')
    assert.ok(Math.max(-min.z,max.z)*h.scale<=h.hz+EPS,h.tag+' z')
    assert.ok(max.y*h.scale<=h.h+EPS,h.tag+' y')
    assert.ok(local.index.count<40000,h.tag+' batch budget')
    const outline=shape(villageSolid(h,()=>h.y))
    assert.ok(contact(outline,h.x,h.d,0))
    const yaw=h.yaw,ca=Math.cos(yaw),sa=Math.sin(yaw)
    const q=[h.x-(h.hx+.30)*ca,h.d-(h.hx+.30)*sa]
    assert.ok(contact(outline,...q),h.tag+' rider contacts')
    assert.ok(!contact(outline,h.x-(h.hx+.65)*ca,h.d-(h.hx+.65)*sa),h.tag+' finite box')
    g.dispose();local.dispose()
  }
  const close=new Parts();drawVillageHome(close,{...sites.find(h=>h.tag==='church'),kind:'hut'})
  const generate=homesteads([close.parts[0].userData.home],open)
  let detail;do{detail=generate.next()}while(!detail.done)
  assert.ok(detail.value?.index.count>0,'actual open close-detail generator accepts a tagged village object')
  detail.value.dispose();close.parts[0].dispose()
  for(const tag of ['church','hotel','shop','farm','lamp','groomer']){
    const h=sites.find(h=>h.tag===tag),u=.022,r={
      x:h.x-(h.hx+.25)*Math.cos(h.yaw),d:h.d-(h.hx+.25)*Math.sin(h.yaw),speed:2,contact:true,
      yaw:Math.PI/2-h.yaw,y:h.y+.4,time:1,vy:0,touch:-1,touchT:0,touched:0,top:2
    }
    r.sx=r.x-.15*Math.cos(h.yaw);r.sd=r.d-.15*Math.sin(h.yaw)
    open.follow(r);hitSolids(r,open,u,()=>{},()=>{})
    const o=open.solids.find(o=>o.village===tag&&o.x===h.x&&o.d===h.d)
    assert.ok(r.touch>=0&&!contact(o,r.x,r.d,.30),tag+' does not let a skier pass inside')
  }
})

test('all sixteen ordinary resorts use distinct regional architecture and all 132 bases keep the finish clear',()=>{
  assert.equal(Object.keys(finishArchitecture).length,16)
  assert.equal(new Set(Object.values(finishArchitecture).map(p=>p.signature)).size,16)
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].all.length;r++){
    const c=makeCourse(n,r,{},'free'),plan=sceneryPlan(c),homes=plan.sections.flatMap(q=>q.chalets.filter(h=>h.tag))
    assert.equal(homes.length,6,c.name)
    const props=propsOf(c,plan,[]),solids=colliders(c,props.filter(p=>p.village))
    assert.equal(solids.length,homes.length,c.name+' collider inventory')
    for(const h of homes){
      const R=villageRadius(h)
      assert.equal(h.form,finishArchitecture[c.m.id])
      assert.ok(!underLift(c,h.x,h.d,R)&&!gondolaClear(c,h.x,h.d,h.h,R),c.name+' lift')
      assert.ok(!c.tow||h.d-R>=c.tow.d1+9,c.name+' tow')
      const o=solids.find(o=>o.x===h.x&&o.d===h.d)
      const other=props.filter(p=>!p.village&&p.kind!=='pole'&&Math.abs(p.d-h.d)<R+12).map(shape)
      for(const s of other)assert.ok(!contact(o,s.x,s.d,s.R),c.name+' village overlaps '+s.kind)
      for(let d=Math.ceil(h.d-R);d<=h.d+R;d++){
        for(const e of [-1,0,1])assert.ok(!contact(o,c.center(d)+e*(c.half(d)+5),d),c.name+' runout')
      }
    }
  }
})
