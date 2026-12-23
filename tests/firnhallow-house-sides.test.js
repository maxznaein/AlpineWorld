import test from 'node:test'
import assert from 'node:assert/strict'
import {Crafted,GLASS,METAL,WOOD} from '../src/homestead.js'
import {dressFirnWalls} from '../src/firnhallow-house-sides.js'
import {firnStyle} from '../src/firnhallow-village.js'
import {firnhallow} from '../src/open-firnhallow.js'
import {shape,contact} from '../src/solids.js'
const c=firnhallow.openCourse(null,shape),lots=c.plan().huts.filter(h=>!h.tag&&h.d>=4200),hx=3.19,hz=2.88,co=Math.cos(.29),si=Math.sin(.29)
const args=h=>({hx,hz,wallH:[3.64,4.22,3.62,3.83][firnStyle(h.x,h.d)],trim:'#606f5c',seed:Math.round(h.x*7+h.d*3),k:firnStyle(h.x,h.d),floor:(u,v)=>(c.heightAt(h.x+h.scale*(co*u+si*v),h.d+h.scale*(si*u-co*v))-h.y)/h.scale})
test('the flank and yard details are unique to their lots and stay within every skiing solid',()=>{
  const styles=new Map();let maxTris=0
  for(const h of lots){
    const b=new Crafted(),a=args(h);dressFirnWalls(b,a)
    const g=b.geo(),p=g.attributes.position,m=g.attributes.craft,bounds=shape({x:h.x,d:h.d,hx:3.5*h.scale,hz:3.45*h.scale,a:.29})
    const panes=[0,0],services=new Set(),pipes=new Set()
    for(let i=0;i<p.count;i++){
      const u=p.getX(i),v=p.getZ(i),y=p.getY(i),x=h.x+h.scale*(u*co+v*si),d=h.d+h.scale*(u*si-v*co),kind=m.getX(i)
      assert.ok(Math.abs(u)<=3.5+.001&&Math.abs(v)<=3.45+.001)
      if(y>a.floor(u,v)+.15&&y<a.floor(u,v)+1.7)assert.ok(contact(bounds,x,d,.001))
      if(kind===GLASS&&Math.abs(u)>hx&&Math.abs(v)>.9)panes[+(u>0)]++
      if(kind===WOOD&&v< -hz-.03&&Math.abs(u)<.7)services.add(y.toFixed(3))
      if(kind===METAL&&Math.abs(u)>hx+.05&&y>2.6)pipes.add(Math.sign(u))
    }
    assert.ok(panes.every(q=>q>=4));assert.ok(services.size>=3);assert.equal(pipes.size,1)
    const key=a.k; if(!styles.has(key))styles.set(key,new Set())
    styles.get(key).add([panes,Array.from(pipes),Array.from(services)].join('/'))
    maxTris=Math.max(maxTris,g.index.count/3);g.dispose()
  }
  assert.equal(styles.size,4);for(const variants of styles.values())assert.ok(variants.size>2)
  assert.ok(maxTris<1050,'per-house incremental triangle budget: '+maxTris)
})
test('the touch branch allocates no geometry and revisiting a lot repeats the same facade',()=>{
  const b=new Crafted(),a=args(lots[0]);dressFirnWalls(b,a,true);assert.equal(b.parts.length,0)
  const f=()=>{dressFirnWalls(b,a,false);return b.geo()}
  const g=f(),h=f();assert.deepEqual(g.attributes.position.array,h.attributes.position.array);g.dispose();h.dispose()
})
