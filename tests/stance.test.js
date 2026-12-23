import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {stance,ski,deck,read} from '../src/stance.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'

const at=(o,x,d)=>({x:0,d:20,y:0,yaw:0,pitch:0,bank:0,speed:14,time:3,contact:true,jump:0,edge:0,lean:0,skid:0,brake:0,tuck:0,wedge:0,...o,...(x!=null?{x,d}:{})})
const gap=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
const across=(o,p)=>(p.x-o.x)*Math.cos(o.yaw||0)-(p.d-o.d)*Math.sin(o.yaw||0)
const along=(o,p)=>(p.x-o.x)*Math.sin(o.yaw||0)+(p.d-o.d)*Math.cos(o.yaw||0)

test('stance puts each ski where a skier would, pose by pose',()=>{
  // Straight running: parallel, tips downhill, tails behind the boots, flat.
  const run=at({speed:14}),s=stance(run)
  assert.equal(s.skis.length,2)
  assert.ok(s.contact&&!s.board)
  for(const e of s.skis){
    assert.ok(Math.abs(e.skid)<.05&&e.edge===0,'parallel and flat')
    assert.ok(along(run,e.tip)>along(run,e.tail)+1.7,'tip ahead of the tail')
    assert.ok(Math.abs(gap(e.tip,e.tail)-ski.length)<.02)
  }
  assert.ok(across(run,s.skis[0])<-.12&&across(run,s.skis[1])>.12,'left ski on the left')
  // Wider at speed, narrower in a tuck.
  const width=o=>{const t=stance(o);return across(o,t.skis[1])-across(o,t.skis[0])}
  assert.ok(width(at({speed:22}))>width(at({speed:3})))
  assert.ok(width(at({speed:22,tuck:1}))<width(at({speed:22})))
  // A carve to the right: both skis on their right edges, the outside
  // (left) ski carrying most of the weight and the inside ski leading.
  const carve=at({speed:20,edge:.8,lean:.8,press:.6}),c=stance(carve)
  for(const e of c.skis)assert.ok(e.edge===1&&e.roll>.4&&e.bite>.6)
  assert.ok(c.skis[0].load>.75&&Math.abs(c.skis[0].load+c.skis[1].load-1)<1e-9)
  assert.ok(along(carve,c.skis[1])>along(carve,c.skis[0])+.1,'inside ski leads')
  // And to the left, the mirror image.
  const left=stance(at({speed:20,edge:-.8,lean:-.8}))
  for(const e of left.skis)assert.equal(e.edge,-1)
  assert.ok(left.skis[1].load>.75)
  // A snowplough: tips together, tails apart, both on their inside edges.
  const wedge=at({speed:4,wedge:1}),p=stance(wedge),[l,r]=p.skis
  assert.ok(gap(l.tip,r.tip)<.25&&gap(l.tail,r.tail)>.9,'a V')
  assert.ok(l.edge===1&&r.edge===-1,'inside edges')
  assert.ok(l.skid>.2&&r.skid<-.2)
  // A hockey stop: both skis across the line of travel on their uphill edges.
  for(const side of [1,-1]){
    const h=stance(at({speed:12,brake:1,skid:.9*side}))
    for(const e of h.skis){
      assert.ok(Math.abs(e.skid-.9*side)<.12,'skis turned across')
      assert.equal(e.edge,side,'the uphill edge is set')
    }
  }
  // Switch: the tips point back up the hill.
  const sw=stance(at({switch:true}))
  for(const e of sw.skis)assert.ok(Math.abs(Math.abs(e.skid)-Math.PI)<.06)
  // In the air there is no contact, and the skis come up off the snow.
  const air=stance(at({contact:false,jump:1.2,air:.4}))
  assert.equal(air.contact,false)
  for(const e of air.skis)assert.equal(e.bite,0)
  // A board: one entry, toe edge on a toe-side turn, heel on a heel-side one.
  const toe=stance(at({board:true,edge:.8,lean:.8})),heel=stance(at({board:true,edge:-.8,lean:-.8}))
  assert.equal(toe.skis.length,1)
  assert.ok(toe.board&&toe.skis[0].toe&&toe.skis[0].side===0&&Math.abs(toe.skis[0].length-deck.length)<1e-9)
  assert.ok(!heel.skis[0].toe&&heel.skis[0].edge===-1)
  // A board stop sets the uphill edge too.
  const stop=stance(at({board:true,brake:1,skid:1.1}))
  assert.ok(stop.skis[0].edge===1&&Math.abs(stop.skis[0].skid-1.1)<.05)
  // A child's skis are smaller, under a smaller figure.
  const small=stance(at({}),{scale:.6})
  assert.ok(Math.abs(small.skis[0].length-.6*ski.length)<1e-9&&Math.abs(gap(small.skis[0].tip,small.skis[0].tail)-.6*ski.length)<.02)
  // The same object comes back, so a frame allocates nothing new.
  assert.equal(stance(at({}),{},s),s)
})

// The tip and tail of each ski (or the board) as the figure draws them.
const drawn=(a,board)=>{
  a.root.updateMatrixWorld(true)
  const v=new T.Vector3(),ends=[]
  if(board){
    for(const z of [-deck.length/2,deck.length/2])ends.push(v.set(0,0,z).applyMatrix4(a.boardBase.matrixWorld).clone())
    return [ends]
  }
  return a.parts.map(p=>[-ski.length/2-ski.mount,ski.length/2-ski.mount].map(z=>v.set(0,0,z).applyMatrix4(p.base.matrixWorld).clone()))
}
for(const board of [false,true])test((board?'Board':'Skis')+' · the figure stands on the skis that stance.js describes, in every pose',()=>{
  const c=makeCourse(4,2,{jumps:140},'park'),r=spawn(c,board),u=still()
  const a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
  let worst=0,count=0
  const seen=new Set()
  for(let i=0;i<9000&&!r.ended;i++){
    if(i%130===0)u.steer=-Math.sign(u.steer||1)*.93
    u.brake=(i%1500)<90
    u.tuck=i%980>550
    if(i%550===0)u.jump=true
    tick(r,c,u,step,true)
    if(i%6)continue
    const scale=i%4===0?.62:1
    a.root.position.set(r.x,r.y+.012-.15*(r.sink||0),-r.d)
    a.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
    a.root.scale.setScalar(scale)
    a.pose(r.time,r,'ride')
    const st=stance(r,{scale}),figure=drawn(a,board)
    // A flip or a cork (tricks.js) turns the whole figure over in the air,
    // on top of the stance; nothing reads stance.js in the air.
    if(r.flip||a.turning)continue
    // Down in the snow (crash.js) the figure is laid over and set on the
    // snow by rider.js; only skis sliding on their edges still cut tracks.
    if(r.crash&&!st.contact)continue
    st.skis.forEach((e,k)=>{
      const [tip,tail]=figure[k]
      for(const [want,got] of [[e.tip,tip],[e.tail,tail]])worst=Math.max(worst,Math.hypot(want.x-got.x,want.y-got.y,want.d+got.z))
      count++
    })
    seen.add(!r.contact?'air':r.brake>.5?'stop':r.tuck>.5?'tuck':Math.abs(r.edge)>.5?'carve':'run')
  }
  console.log({worst,count,poses:[...seen]})
  assert.ok(seen.size>=5,'every kind of pose was checked')
  assert.ok(worst<.015,`tips and tails within a centimetre and a half (${worst})`)
  a.dispose()
})

const blank2d=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})
// Distance in plan from a point to the floor of a track row.
const toRow=(p,row)=>{
  const [a,b]=[row[1],row[2]],ax=a[0],ad=-a[2],bx=b[0],bd=-b[2],L=(bx-ax)**2+(bd-ad)**2
  const t=L?Math.max(0,Math.min(1,((p.x-ax)*(bx-ax)+(p.d-ad)*(bd-ad))/L)):0
  return Math.hypot(ax+t*(bx-ax)-p.x,ad+t*(bd-ad)-p.d)
}
const rowWidth=row=>Math.hypot(row[1][0]-row[2][0],row[1][2]-row[2][2])
for(const board of [false,true])test((board?'Board':'Skis')+' · tracks start under the tails: carve, plough, skid, jump and landing',async()=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:blank2d})}
  try{
    const {Tracks}=await import('../src/powder.js')
    // A green run at the first stage (held plough), then a red one with
    // carves, a hockey stop and a jump.
    const rides=[[makeCourse(0,4,{},'free'),{tech:0},[[3,5,{steer:.8}],[5,7,{steer:-.8}]],8],
      [makeCourse(0,1,{},'park'),{},[[4,5.3,{steer:-.95}],[5.3,6.6,{steer:.95}],[7.5,7.51,{jump:true}],[10,12,{brake:true}]],13]]
    const found={carve:0,plough:0,skid:0,air:0,landed:0}
    for(const [c,patch,script,end] of rides){
      const r=Object.assign(spawn(c,board),patch),u=still(),tracks=new Tracks(new T.Group(),c)
      let worst=0,wasAir=false
      for(let i=0;r.time<end&&!r.ended;i++){
        u.steer=0;u.brake=false
        for(const [a,b,k] of script)if(r.time>=a&&r.time<b){if(k.steer)u.steer=k.steer;if(k.brake)u.brake=true;if(k.jump&&!k.done){u.jump=true;k.done=true}}
        tick(r,c,u,step,true)
        if(i%2)continue
        tracks.update(r)
        if(!r.contact){
          // Nothing is drawn in the air, and the next row starts afresh.
          assert.ok(!tracks.last&&!tracks.head)
          found.air++;wasAir=true;continue
        }
        if(!tracks.head)continue
        const st=stance(r)
        st.skis.forEach((e,k)=>{
          const row=tracks.now[k],miss=toRow(e.tail,row)-e.width/2
          worst=Math.max(worst,miss)
          if(Math.abs(r.edge)>.35&&r.brake<.1&&Math.abs(r.skid)<.1){found.carve++;assert.ok(rowWidth(row)<.2,'a carve cuts a narrow groove')}
          if(r.wedge>.8&&!board){found.plough++;assert.ok(rowWidth(row)>.4,'a plough smears its width')}
          if(r.brake>.9&&Math.abs(r.skid)>.3){found.skid++;assert.ok(rowWidth(row)>.5,'a skid scrapes along the ski')}
          // Every row point lies behind the tip.
          for(const p of row)assert.ok((p[0]-e.tip.x)*Math.sin(r.yaw)+(-p[2]-e.tip.d)*Math.cos(r.yaw)<.02,'never ahead of the tips')
        })
        if(wasAir){found.landed++;wasAir=false}
      }
      assert.ok(worst<.03,`rows start within a few centimetres of the tails (${worst})`)
    }
    console.log(found)
    for(const k of ['carve','skid','air','landed'])assert.ok(found[k]>0,k)
    if(!board)assert.ok(found.plough>0)
  }finally{globalThis.document=had}
})

test('one stance object serves a board run and then a ski run',()=>{
  const c=makeCourse(0,4,{},'free')
  const skis=spawn(c,false),board=spawn(c,true)
  let out=stance(skis,{},null)
  out=stance(board,{},out)
  assert.equal(out.skis.length,1)
  out=stance(skis,{},out)
  assert.equal(out.skis.length,2)
  assert.deepEqual(out.skis.map(e=>e.side),[-1,1])
})
test('a ghost or remote boarder without a board flag does not pole along',()=>{
  const slow={speed:1,time:5,contact:true}
  assert.ok(read(slow,{}).stroke>.5,'a skier at walking pace pushes with the poles')
  assert.equal(read(slow,{},true).stroke,0,'the figure says it is on a board')
})
