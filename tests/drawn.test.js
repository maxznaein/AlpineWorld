// What is drawn where the lifts are laid into the snow: the tow track and
// the gondola's pads and tower feet are in the snow mesh, not only in
// heightAt; the summit gondola passes over the new top station; the
// gondola's cabins are culled one by one; a towed rider sits on the bar's
// pole and holds it.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {SnowField,seams,snowRow,chunkRows,chunkSeams} from '../src/alpine.js'
import {gondolaLine,mouth,wheel,hang} from '../src/gondola.js'
import {GondolaLift} from '../src/gondola-view.js'
import {Chairlift,dragLine} from '../src/chairlift.js'
import {towBar,towGrip} from '../src/stance.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'

// The snow as drawn: the same rows snowChunk builds, the same two triangles per quad.
function drawn(c){
  const all=seams(c),rows=chunkRows(c),step=90/rows,memo=new Map()
  const row=d=>{let r=memo.get(d);if(!r){const d0=-28+90*Math.floor((d+28)/90+1e-9);r=snowRow(c,d,chunkSeams(all,d0));memo.set(d,r)}return r}
  return (x,d)=>{
    const d0=-28+90*Math.floor((d+28)/90),j=Math.min(rows-1,Math.floor((d-d0)/step)),da=d0+j*step,db=da+step,c0=c.center(da),c1=c.center(db)
    const near=chunkSeams(all,d0),A=snowRow(c,da,near),B=snowRow(c,db,near)
    const V=(r,i,dd,cc)=>[cc+r[i][0],dd,r[i][1]]
    for(let i=1;i<A.length;i++){
      for(const [a,b,e] of [[V(A,i-1,da,c0),V(A,i,da,c0),V(B,i-1,db,c1)],[V(A,i,da,c0),V(B,i,db,c1),V(B,i-1,db,c1)]]){
        const det=(b[0]-a[0])*(e[1]-a[1])-(e[0]-a[0])*(b[1]-a[1]);if(Math.abs(det)<1e-12)continue
        const u=((x-a[0])*(e[1]-a[1])-(e[0]-a[0])*(d-a[1]))/det,v=((b[0]-a[0])*(d-a[1])-(x-a[0])*(b[1]-a[1]))/det
        if(u>=-1e-9&&v>=-1e-9&&u+v<=1+1e-9)return a[2]+u*(b[2]-a[2])+v*(e[2]-a[2])
      }
    }
    return NaN
  }
}
const tex=()=>{const t=new T.Texture();t.userData.shared=true;return t}

test('the snow field is built from these rows, and a chunk meets the next without a gap',()=>{
  for(const [m,r] of [[6,4],[0,3]]){
    const c=makeCourse(m,r,{},'free'),field=new SnowField(new T.Scene(),c,{noise:tex(),sastrugi:tex()}),all=seams(c),rows=chunkRows(c)
    assert.ok(all.length>=2,'the pads and the line, and any tow track')
    let extra=0
    for(const {g,d} of field.sections){
      const p=g.children[0].geometry.attributes.position.array,cols=p.length/3/(rows+1),near=chunkSeams(all,d)
      extra+=near.length>0
      for(const j of [0,37,rows]){
        const dd=d+j*90/rows,want=snowRow(c,dd,near),cc=c.center(dd)
        assert.equal(want.length,cols)
        for(let i=0;i<cols;i++){const k=(j*cols+i)*3;assert.ok(Math.abs(p[k]-cc-want[i][0])<1e-3&&Math.abs(p[k+1]-want[i][1])<1e-3)}
      }
      // The first row of a chunk and the last of the one before draw the same line.
      if(d>-28){
        const a=snowRow(c,d,chunkSeams(all,d-90)),b=snowRow(c,d,near),at=(row,o)=>{let i=1;while(i<row.length-1&&row[i][0]<o)i++;const [x0,y0]=row[i-1],[x1,y1]=row[i];return x1>x0?y0+(y1-y0)*(o-x0)/(x1-x0):y0}
        for(const [o] of a.concat(b))assert.ok(Math.abs(at(a,o)-at(b,o))<1e-6,`${m}/${r} chunk at ${d}: a gap at ${o.toFixed(2)}`)
      }
    }
    assert.ok(extra>0&&extra<field.sections.length/2,'only the chunks a seam crosses get its columns')
    field.dispose()
  }
})

test('the tow track is drawn as it is laid: the feet on the snow, the chase camera above it',()=>{
  for(let m=0;m<9;m++)for(const r of [0,4]){
    const c=makeCourse(m,r,{},'free'),{d0,d1,at}=dragLine(c),snow=drawn(c),track=u=>c.heightAt(at(u)+.9,u)
    let worst=0,cam=-1e9
    for(let d=d0+5;d<=d1-3;d+=.5){
      const x=at(d)+.9,e=Math.abs(snow(x,d)-c.heightAt(x,d))
      worst=Math.max(worst,e)
      // world.js dragFrame: behind and to either side, never below the snow there.
      const y=track(d),lean=Math.atan((track(d-3)-track(d+3))/6)
      for(const side of [-1,1]){const cx=x+side*2.3,cd=d+6.2,cy=Math.max(y+2.3+6.2*Math.tan(lean)*.55,c.heightAt(cx,cd)+1.3);cam=Math.max(cam,snow(cx,cd)-cy)}
    }
    assert.ok(worst<.15,`${m}/${r}: the drawn snow is ${worst.toFixed(2)} m off the track`)
    assert.ok(cam<-.5,`${m}/${r}: the chase camera comes within ${(-cam).toFixed(2)} m of the drawn snow`)
  }
})

test('the gondola stations stand on drawn snow at their deck, and the tower footings reach it',()=>{
  for(let m=0;m<9;m++)for(let r=0;r<5;r++){
    const c=makeCourse(m,r,{},'race'),line=gondolaLine(c),snow=drawn(c)
    for(const st of line.stations){
      let hi=-1e9,lo=1e9
      for(let u=-wheel-2;u<=mouth+.5;u+=1)for(let l=-6.4;l<=6.4;l+=.8){const p=line.at(st.s+st.dir*u,l),e=snow(p.x,p.d)-(st.y-.3);hi=Math.max(hi,e);lo=Math.min(lo,e)}
      assert.ok(hi<.05&&lo>-.05,`${m}/${r}: drawn snow ${lo.toFixed(2)}..${hi.toFixed(2)} m off the station pad`)
    }
    for(const t of line.towers)for(const ex of [-.95,0,.95])for(const ed of [-.95,0,.95]){
      const y=snow(t.x+ex,t.d+ed)
      assert.ok(Math.abs(y-c.heightAt(t.x+ex,t.d+ed))<.35,`${m}/${r}: tower at ${t.d.toFixed(0)} ${ex},${ed}: ${(y-c.heightAt(t.x+ex,t.d+ed)).toFixed(2)}`)
      assert.ok(y>t.ground-2.9,`${m}/${r}: the footing at ${t.d.toFixed(0)} hangs over the snow`)
    }
  }
})

test('the summit gondola\'s cabins pass well over the new top station',()=>{
  for(let m=0;m<9;m++)for(let r=0;r<5;r++){
    const c=makeCourse(m,r,{},'race'),line=gondolaLine(c),st=line.stations[0],roof=st.y+hang+2.65
    const S={x:-69,y:c.middle(87)+21,d:87},E={x:51,y:20.25,d:-7}
    for(let t=0;t<=1;t+=.002)for(const g of [-2.76,2.76]){
      const x=S.x+(E.x-S.x)*t+g*.618,d=S.d+(E.d-S.d)*t+g*.786,y=S.y+(E.y-S.y)*t-5.41*Math.sin(t*Math.PI)
      const dx=x-line.T.x,dd=d-line.T.d,s=dx*line.ox+dd*line.od,l=dx*line.nx+dd*line.nd
      if(s<-wheel-3||s>mouth+.5||Math.abs(l)>6.5)continue
      assert.ok(y-3.26-roof>2,`${m}/${r}: a summit cabin passes ${(y-3.26-roof).toFixed(2)} m over the roof`)
    }
  }
})

test('the gondola draws only the cabins the camera can see',()=>{
  const c=makeCourse(0,0),lift=new GondolaLift(new T.Group(),c),line=lift.line,cam=new T.PerspectiveCamera(55,1.6,.1,3000),f=new T.Frustum()
  const look=(d,ahead)=>{cam.position.set(c.center(d),c.heightAt(c.center(d),d)+2,-d);cam.lookAt(c.center(d),cam.position.y-ahead*.2,-(d+ahead));cam.updateMatrixWorld();f.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))}
  lift.update(40,line.M.d+150)
  assert.ok(lift.n>15,'all the cabins are placed')
  // Down the hill from below the mid station: the whole line is behind.
  look(line.M.d+150,50);lift.draw(f)
  assert.equal(lift.cabins.count,0)
  // Up the hill toward it: some are in view.
  look(line.M.d+150,-50);lift.draw(f)
  assert.ok(lift.cabins.count>0&&lift.cabins.count<=lift.n)
  lift.draw(null)
  assert.equal(lift.cabins.count,lift.n)
  lift.setDetail(0);lift.update(40,line.T.d+40)
  for(let i=0;i<lift.n;i++)assert.ok(Math.abs(-lift.middle[i*3+2]-(line.T.d+40))<=120)
  lift.dispose()
})

test('a towed rider sits on the bar: its pole leans forward between the legs into one hand, its cord to the pole\'s top',()=>{
  for(const [n,board] of [[0,false],[1,false],[0,true]]){
    const c=makeCourse(n,0),scene=new T.Scene(),lift=new Chairlift(scene,c),drag=lift.drag,{d1,at}=drag.line
    const hero=new Rider(scene,board,board?defaultBoard:defaultSkier,null),time=30,i=3,s=drag.along(time,i),beside=drag.kind==='tbar'?.36:0
    const d=d1-s+.3+towBar.back,x=at(d)+drag.sheave+beside,y=c.heightAt(x,d)
    hero.root.position.set(x,y,-d);hero.root.rotation.set(-.1,Math.PI,0,'YXZ')
    hero.pose(time,{x:beside},'tow')
    hero.root.updateMatrixWorld(true)
    drag.pull={i,lag:.3,hold:1,figure:hero.root,x:beside}
    drag.update(time)
    const [rope,,bar]=drag.parts,M=new T.Matrix4(),disc=new T.Vector3(),q=new T.Quaternion(),sc=new T.Vector3()
    bar.getMatrixAt(i,M);M.decompose(disc,q,sc)
    // The disc under the seat, in the figure's own frame.
    const local=hero.root.worldToLocal(disc.clone())
    assert.ok(local.distanceTo(new T.Vector3(beside,towBar.y,towBar.z))<1e-3,JSON.stringify(local))
    // The pole leans up the hill (+z in the world), about 45° off upright.
    const up=new T.Vector3(0,1,0).applyQuaternion(q)
    assert.ok(up.z>.6&&up.y>.6,JSON.stringify(up))
    // The cord runs from the spring box on the cable to the top of the pole.
    const top=new T.Vector3(0,towBar.length,0).applyQuaternion(q).add(disc)
    rope.getMatrixAt(i,M);const end=new T.Vector3(0,-1,0).applyMatrix4(M)
    assert.ok(end.distanceTo(top)<1e-3)
    // The grip is where a hand is.
    const grip=new T.Vector3().fromArray(towGrip(beside)),hands=hero.parts.map(p=>p.glove.position.distanceTo(grip))
    assert.ok(Math.min(...hands)<.03,`hands ${hands.map(h=>h.toFixed(2))}`)
    if(!board){
      // Both ski poles in the other hand.
      const k=hands[0]<hands[1]?1:0
      for(const p of hero.parts)assert.ok(p.pole.position.distanceTo(hero.parts[k].glove.position)<.05)
    }
    // Riders on taken hangers sit behind the grip with their bars leaning the same way.
    const out=drag.riders(time,-1e9,[])
    assert.ok(out.length>0)
    for(const p of out){
      const k=[...Array(drag.count).keys()].find(j=>Math.abs(d1-drag.along(time,j)+towBar.back-p.d)<1e-6)
      assert.ok(k!=null)
      bar.getMatrixAt(k,M);M.decompose(disc,q,sc)
      assert.ok(Math.abs(-disc.z-(p.d+towBar.z))<1e-3&&new T.Vector3(0,1,0).applyQuaternion(q).z>.6)
    }
    hero.dispose();lift.dispose()
  }
})
test('the skis lie on the snow as it is drawn: a flat triangle over a dip does not cover them',async()=>{
  const {berthGround,skiLift}=await import('../src/parking-berth.js'),{stance}=await import('../src/stance.js'),{spawn,tick,still}=await import('../src/physics.js')
  const c=makeCourse(1,3,{},'free'),ground=berthGround(c),r=spawn(c),u=still();let plain=0,sat=0
  const over=y=>Math.max(...stance({...r,y}).skis.flatMap(s=>[s.tip,s.tail].map(p=>ground(p.x,p.d)-p.y)))
  r.d=60;r.x=c.center(60);r.y=c.heightAt(r.x,r.d)
  for(let i=0;i<120*40;i++){
    u.steer=Math.max(-1,Math.min(1,(c.center(r.d+14)-r.x)/9));r.time=i/120;tick(r,c,u,1/120)
    if(i<240||i%30||!r.contact||r.crash)continue
    plain=Math.max(plain,over(r.y));sat=Math.max(sat,over(r.y+skiLift(ground,r)))
  }
  assert.ok(plain>.05,'the run has such dips: '+plain);assert.ok(sat<=0,sat+' m under')
})
