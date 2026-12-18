// Records from before the runs were reshaped keep the medal they won: a
// studio piste or a snow report by the reference that exact piste had in 2.9.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {lineOf} from '../src/save.js'
import {par} from '../src/goals.js'
import {parseDay} from '../src/day.js'
import {keptMedal,bestOf} from '../src/boards.js'
import {modes29,par29,jumps29} from '../src/boards-29.js'
import {bests} from '../src/home.js'

const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
const getter=s=>k=>{try{return JSON.parse(s.getItem('aw2.'+k))}catch{return null}}

test('the 2.9 line is still built as it was: its reference times are the frozen ones',()=>{
  for(const [n,r,mode,b] of [[0,1,'race',0],[3,0,'slalom',1],[8,4,'glade',0],[5,2,'bumps',1],[1,3,'downhill',0],[7,1,'cross',1]]){
    const c=makeCourse(n,r,{},mode,null,1)
    assert.equal(lineOf(c),1)
    assert.ok(Math.abs(par({...c,seed:'t.'+c.seed},!!b)-par29[c.m.id][r][modes29.indexOf(mode)*2+b])<.002,c.name+' '+mode)
  }
  for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++){
    const c=makeCourse(n,r,{},'park',null,1)
    assert.equal(c.rolls.length+(c.kicker?2:0),jumps29[c.m.id][r]);assert.equal(c.layout,null)
  }
})

test('a medal won in 2.9 on a studio piste or a snow report is never shown lower',()=>{
  // par() of 2.9 (8b4af9d) on these exact pistes, for skis (b 0) or a board (b 1).
  const was29=[[0,0,'bumps',{pitch:80},null,0,91.475],[0,0,'bumps',{powder:75},null,0,95.075],[0,0,'bumps',{},'3-2',0,92.225],[3,2,'slalom',{bends:135},null,1,85.308],[6,4,'race',{},'1-3',0,175.55]]
  for(const [n,r,mode,patch,day,b,p] of was29){
    const c=makeCourse(n,r,patch,mode,parseDay(day)),plain=par(c,!!b)
    for(const [f,won] of [[.96,0],[1.04,1],[1.17,2]])assert.ok(keptMedal(c,!!b,p*f)<=won,`${c.name} ${mode} ${JSON.stringify(patch)} ${day} x${f}`)
    // Judging the earlier line does not disturb today's reference for the same piste.
    assert.equal(par(c,!!b),plain)
  }
  // The night variant of a snow report (work.js afterDark) is the same piste.
  const night={...makeCourse(0,0,{},'bumps',parseDay('3-2')),dayKey:'3-2n'}
  assert.equal(keptMedal(night,false,92.225*.96,-1),0)
  // A tuned park: its 2.9 jumps (13 with the big kicker or without it).
  assert.equal(keptMedal(makeCourse(1,2,{jumps:0},'park'),false,4290,-1),0)
  assert.equal(keptMedal(makeCourse(1,2,{jumps:150},'park'),false,2600,-1),1)
  // The boards' rows: a plain piste and an old snow-report best.
  assert.equal(keptMedal({mountain:0,mode:'bumps',route:0,dayKey:'3-2'},false,92.225*.96,-1),0)
  assert.equal(keptMedal({m:mountains[0],mode:'race',route:1},false,par29.vento[1][0]*.96,-1),0)
})

test('reading earlier-line bests never writes or deletes a key',()=>{
  const key='aw2.best.vento.0.bumps.0.0.19.100.80.100.100.100.100'
  const s=memory({[key]:'87.82'}),before=[...s.m.entries()]
  s.setItem=()=>{throw new Error('read only')};s.removeItem=s.setItem
  const rows=bests(s)
  assert.equal(rows.length,1)
  const c=makeCourse(0,0,rows[0].tuning,'bumps')
  assert.equal(bestOf(c,'bumps',{board:false,prefs:{assist:false}},getter(s)).earlier,true)
  assert.equal(keptMedal(c,false,87.82),0)
  assert.deepEqual([...s.m.entries()],before)
})

// A tuned or snow-report park is judged by 2.9's own park targets (330, 200
// and 100 points a jump on the line-1 course), not today's lower bronze: a
// best that won nothing in 2.9 shows nothing.
test('an earlier-line park best on a studio piste or a snow report keeps exactly the 2.9 medal',()=>{
  // From 2.9 itself (8b4af9d goals.js on those pistes).
  assert.equal(keptMedal(makeCourse(0,0,{pitch:125},'park'),false,480,-1),-1)
  assert.equal(keptMedal(makeCourse(0,0,{pitch:125},'park'),false,600,-1),2)
  assert.equal(keptMedal(makeCourse(1,1,{jumps:150},'park'),false,648,-1),-1)
  assert.equal(keptMedal(makeCourse(1,1,{jumps:150},'park'),false,648),-1,'with today\'s medal as well (medalOf)')
  assert.equal(keptMedal(makeCourse(1,1,{jumps:150},'park'),false,900,-1),2)
  for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++)for(const [patch,day] of [[{pitch:125},null],[{jumps:150},null],[{},'2-1']]){
    const old=makeCourse(n,r,patch,'park',parseDay(day),1),j=old.rolls.length+(old.kicker?2:0),c=makeCourse(n,r,patch,'park',parseDay(day))
    const at=v=>keptMedal(c,false,v,-1),id=`${n}-${r} ${JSON.stringify(patch)} ${day}`
    assert.deepEqual([at(j*80),at(j*100-1),at(j*100),at(j*200),at(j*330)],[-1,-1,2,1,0],id)
  }
})
