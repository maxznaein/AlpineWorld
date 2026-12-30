import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {conditions,hours,skies} from '../src/day.js'
import {sunShade,rocks} from '../src/alpine.js'
import {netRun} from '../src/scenery.js'
import {Chairlift,dragLine} from '../src/chairlift.js'
import {Parts} from '../src/mesh.js'

const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
test('low sun shades the lower run; midday, cloud and night leave the sun alone',()=>{
  for(let n=0;n<mountains.length;n++){
    const night=mountains[n].weather===5
    for(const hour of [0,4]){
      const c=makeCourse(n,1,{},'race',{hour,sky:0}),s=sunShade(c)
      assert.equal(sunShade(c),s,'one shade per course')
      const top=s.at(c.center(2),c.middle(2),-2),end=s.at(c.center(c.length),c.middle(c.length),-c.length)
      if(night){assert.equal(s.low,0);assert.equal(end,1);continue}
      assert.equal(s.low,1)
      assert.ok(top>.9&&end<.1,`${n}/${hour} top ${top} end ${end}`)
      // The line falls well inside the run, so both sides are skied.
      assert.ok(s.reach>.1&&s.reach<.5)
    }
    for(const day of [{hour:2,sky:0},{hour:1,sky:4},{hour:0,sky:1},{hour:4,sky:2}]){
      const c=makeCourse(n,1,{},'race',day),s=sunShade(c)
      assert.equal(s.low,0,`${n} ${day.hour}-${day.sky}`)
      for(const d of [0,c.length/2,c.length])assert.equal(s.at(c.center(d),c.middle(d),-d),1)
    }
    assert.ok(rocks[mountains[n].id],'bedrock colours for '+mountains[n].id)
  }
  // The sunrise and sunset mountains have the same line on their own days.
  for(const n of [2,4,6,8])assert.equal(sunShade(makeCourse(n,0)).low,1)
  for(const n of [0,1,3,5,7])assert.equal(sunShade(makeCourse(n,0)).low,0)
})
test('at the ends of a clear day the shade is blue, the sun warm and the zenith deeper than the horizon',()=>{
  const luma=c=>{const [r,g,b]=rgb(c);return .3*r+.55*g+.15*b}
  for(const m of mountains)for(const hour of [0,4])for(const sky of [0,3,4]){
    const {set}=conditions(m,{hour,sky})
    if(m.weather===5)continue
    const [top,horizon,mist,ambient,,light]=set
    assert.ok(rgb(ambient)[2]>rgb(ambient)[0]+60,'skylight is blue')
    assert.ok(rgb(light)[0]>rgb(light)[2]+50,'sunlight is warm')
    assert.ok(luma(top)<luma(horizon)-40,'sky deepens upward')
    assert.ok(rgb(mist)[2]>rgb(mist)[0],'far haze is blue, not pink')
  }
  // Midday stays neutral: near-white sun.
  for(const m of mountains.slice(0,2)){const light=conditions(m,{hour:2,sky:0}).set[5];assert.ok(rgb(light)[0]-rgb(light)[2]<45)}
  assert.equal(hours.length,5);assert.equal(skies.length,5)
})
test('safety netting sags between its poles and is padded at both ends',()=>{
  const b=new Parts(),net={pos:[],uv:[],idx:[],u:0},run=Array.from({length:6},(_,i)=>({x:20+.3*i,y:-i,z:-3*i}))
  netRun(b,net,run)
  assert.equal(b.parts.length,run.length+2*4,'a pole each, and two pads of cushion, skirt, strap and snow')
  assert.equal(net.pos.length/3,(run.length-1)*6)
  assert.equal(Math.max(...net.idx),net.pos.length/3-1)
  for(let i=0;i<run.length-1;i++){
    const y=k=>net.pos[(i*6+k)*3+1]
    assert.ok(y(5)-y(0)>1.6,'taller than a rider')
    assert.ok(y(4)<(y(3)+y(5))/2-.1,'top cord sags mid-span')
  }
  assert.ok(net.u>0)
  for(const g of b.parts)g.dispose()
})
test('drag lift keeps its ride interface with a hanger about every twelve metres',()=>{
  for(const n of [0,1]){
    const c=makeCourse(n,0),parent=new T.Group(),lift=new Chairlift(parent,c),drag=lift.drag,line=dragLine(c)
    assert.ok(drag&&drag.kind===(n?'tbar':'button'))
    assert.equal(drag.length,line.d1-line.d0)
    const gap=2*drag.length/drag.count
    assert.ok(gap>11&&gap<13,`gap ${gap}`)
    assert.equal(drag.parts.length,3)
    assert.ok(drag.parts.every(p=>p.count===drag.count&&p.material===drag.parts[0].material),'one shared material')
    assert.ok(Math.abs(drag.along(1,1)-drag.along(1,0)-gap)<1e-9)
    assert.equal(drag.sheave,.9)
    drag.update(3)
    lift.dispose()
    assert.equal(parent.children.length,0)
  }
  assert.equal(new Chairlift(new T.Group(),makeCourse(0,1)).drag,null)
})
test('no pyramids on the outer edge of the hillside: a rib that runs out over it is rounded off',async()=>{
  const {snowRow}=await import('../src/alpine.js'),{makeCourse}=await import('../src/trails.js')
  for(const [m,r] of [[1,9],[8,9],[12,5]]){
    const c=makeCourse(m,r,{},'free'),rim=[]
    for(let d=60;d<c.length-60;d+=7){const row=snowRow(c,d,[]),f=c.middle(d);rim.push([row[0][1]-f,row.at(-1)[1]-f])}
    let most=0;for(const s of [0,1])for(let i=2;i<rim.length-2;i++)most=Math.max(most,rim[i][s]-Math.max(rim[i-2][s],rim[i+2][s]))
    assert.ok(most<9,c.name+': '+most.toFixed(1)+' m over both sides') // up to 16 m as the ground lies
  }
})
