// Tarnholt, the open mountain (open-mountain.js): what the brief asks of the
// ground, the pistes and what stands on it, and that nobody can fall out or stay stuck.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {tarnholt,openCourse,lines} from '../src/open-mountain.js'
import {makeCourse,mountains} from '../src/trails.js'
import {shape} from '../src/solids.js'
import {spawn} from '../src/physics.js'
import {levelOn} from '../src/identity.js'
import {cardText} from '../src/signage.js'
import {pisteName} from '../src/ui.js'
import {checks,mid} from './open-checks.js'
const {abs}=Math

const c=openCourse(null,shape)
checks(c,{levels:[3,4,3,2],lifts:['button','chair','chair','gondola'],end:110,starts:[[-470,900],[470,900],[-470,2000],[470,2600],[-37,2677],[240,2960],[473,847],[-269,410]]})

test('the course answers for the piste under the rider, and by name',()=>{
  const at=(x,d)=>{c.follow({x,d,yaw:0});return c}
  for(const q of lines){
    const d=q.from+(q.to-q.from)*.62,x=mid(q,d)
    at(x,d)
    // Where two run together either is right.
    assert.ok(abs(mid(c.piste,d)-x)<q.half+c.piste.half,q.name)
    assert.equal(c.border(x,d)<0,true)
  }
  const [,d0]=[0,2600];at(mid(lines[0],d0),d0)
  assert.equal(c.name,'Wanderer');assert.equal(c.route,0);assert.equal(levelOn(c).level,'blue');assert.equal(levelOn(c).note,'')
  assert.match(cardText(c),/^Run 1, Wanderer\. Tarnholt, /)
  assert.match(pisteName(c),/Wanderer$/)
  at(-300,560);assert.equal(c.piste,null);assert.match(pisteName(c),/Off piste$/)
  // A restart from anywhere is on Wanderer again before the first step.
  c.follow(spawn(c,false));assert.equal(c.name,'Wanderer')
})

test('the 16 mountains and their 192 pistes are what they were',()=>{
  assert.equal(mountains.length,16);assert.equal(mountains.reduce((n,m)=>n+m.all.length,0),192)
  assert.ok(!mountains.some(m=>m.id===tarnholt.id||m.name===tarnholt.name))
  const names=new Set(mountains.flatMap(m=>m.all.map(p=>p[0])))
  for(const p of tarnholt.pistes)assert.ok(!names.has(p.name),p.name)
  // The home screen reloads its own mountain by this number.
  for(let n=0;n<16;n++)for(let r=0;r<mountains[n].all.length;r++)assert.notEqual(makeCourse(n,r).seed,c.seed)
})

test('the snow shader still has every line the open mountain rewrites',()=>{
  const [view,snow]=['open-view.js','alpine.js'].map(f=>readFileSync(new URL('../src/'+f,import.meta.url),'utf8'))
  const lines=[...view.matchAll(/\.replace\('([^'#]+)',/g)].map(m=>m[1])
  assert.ok(lines.length>5)
  for(const line of lines)assert.equal(snow.split(line).length,2,line)
})
