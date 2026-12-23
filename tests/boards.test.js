import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {recordKey,lineOf} from '../src/save.js'
import {medal,par,pilot} from '../src/goals.js'
import {spawn,tick,step} from '../src/physics.js'
import {bestOf,keptMedal,addRun,board,jumps,jumpRun,highest,keepGhosts,parseBest,cleanName,nameOf,setName,askName,who,nameHint,summary,dateText,dayNote,lineNow,topKey,jumpKey} from '../src/boards.js'
import {modes29,par29,jumps29} from '../src/boards-29.js'
import {bests,bestNote} from '../src/home.js'

// A storage stub with the browser's shape (boards.js and home.js take it as an argument).
const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
const player={board:false,prefs:{assist:false}}
const reshaped=c=>({...c,line:2})
// The same course as 2.9 had it: the line its records were set on.
const earlier=c=>({...c,line:1})
const getter=s=>k=>{try{return JSON.parse(s.getItem('aw2.'+k))}catch{return null}}

test('record keys: unchanged without a line, their own key on a reshaped line',()=>{
  const c=makeCourse(0,1,{},'race')
  assert.equal(lineOf(c),2,'the runs are reshaped')
  assert.equal(lineOf(makeCourse(0,1,{},'park')),2,'and so is the park')
  assert.equal(lineOf({}),1);assert.equal(lineOf({line:1}),1);assert.equal(lineOf({line:2}),2);assert.equal(lineOf({line:'2'}),1)
  const old=recordKey({...c,line:undefined},'race',player)
  assert.equal(old,'best.vento.1.race.0.0.19.100.100.100.100.100.100')
  assert.equal(recordKey({...c,line:1},'race',player),old)
  assert.equal(recordKey(reshaped(c),'race',player),old+'.l2')
  const day=makeCourse(0,1,{},'race',{hour:3,sky:0})
  assert.ok(recordKey(reshaped(day),'race',player).endsWith('.day3-0.l2'))
  // Both read back, and the line is known.
  assert.equal(parseBest('aw2.'+old).line,1)
  assert.deepEqual({...parseBest('aw2.'+recordKey(reshaped(day),'race',player)),n:0},{n:0,route:1,mode:'race',board:false,assist:false,day:'3-0',line:2,stock:true})
  assert.equal(parseBest('aw2.best.vento.1.race.0.0.19.100.100.100.100.100.100.zz'),null)
})

test('the earlier line is shown, labelled, until the new line has a best of its own; its key is never written',()=>{
  const c=reshaped(makeCourse(0,1,{},'race')),old={...c,line:1}
  const s=memory({['aw2.'+recordKey(old,'race',player)]:'61.2'})
  const before=new Map(s.m)
  assert.deepEqual(bestOf(c,'race',player,getter(s)),{v:61.2,assist:false,earlier:true})
  // A finished run on the new line: written under the new key and on the board, the old one untouched.
  s.setItem('aw2.'+recordKey(c,'race',player),'64.5')
  addRun(s,{c,mode:'race',board:false,assist:false,value:64.5,date:'2026-12-18'})
  assert.equal(s.getItem('aw2.'+recordKey(old,'race',player)),before.get('aw2.'+recordKey(old,'race',player)))
  assert.deepEqual(bestOf(c,'race',player,getter(s)),{v:64.5,assist:false,earlier:false})
  // Steering assist: with none of its own on either line, the assisted best of the new line, then of the old.
  const a=memory({['aw2.'+recordKey(old,'race',{board:false,prefs:{assist:true}})]:'58'})
  assert.deepEqual(bestOf(c,'race',player,getter(a)),{v:58,assist:true,earlier:true})
  a.setItem('aw2.'+recordKey(c,'race',{board:false,prefs:{assist:true}}),'59')
  assert.deepEqual(bestOf(c,'race',player,getter(a)),{v:59,assist:true,earlier:false})
  // Without a line nothing changes from 2.9.
  const plain=earlier(makeCourse(0,1,{},'race'))
  assert.deepEqual(bestOf(plain,'race',player,getter(s)),{v:61.2,assist:false,earlier:false})
  // The Records panel labels it.
  const rows=bests(s)
  assert.equal(rows.length,2)
  assert.deepEqual(rows.map(r=>r.line).sort(),[1,2])
})

test('the frozen 2.9 references are what goals.js gives on the 2.9 runs, so earned medals are kept',()=>{
  assert.deepEqual(Object.keys(par29).sort(),mountains.slice(0,9).map(m=>m.id).sort())
  for(const [n,r,mode,b] of [[0,1,'race',false],[3,0,'slalom',true],[8,4,'glade',false],[5,2,'bumps',true]]){
    const c=makeCourse(n,r,{},mode)
    if(lineOf(c)>1)continue // already reshaped: nothing to compare with
    assert.ok(Math.abs(par29[c.m.id][r][modes29.indexOf(mode)*2+(b?1:0)]-par(c,b))<.002,c.name+' '+mode)
    for(const f of [.95,1,1.04,1.1,1.2])assert.equal(keptMedal(c,b,par(c,b)*f,-1),medal(c,b,par(c,b)*f))
  }
  const park=makeCourse(1,2,{},'park')
  if(lineOf(park)===1)assert.equal(jumps29.arolla[2],park.rolls.length+(park.kicker?2:0))
  // On a reshaped run a time that won gold on the old line keeps it, even if the new line is slower to beat.
  const c=makeCourse(0,1,{},'race'),gold=par29.vento[1][0]*.96
  assert.equal(keptMedal(reshaped(c),false,gold,2),0)
  assert.equal(keptMedal(reshaped(c),false,gold,-1),0)
  // And the better of the two stands when the new line is kinder.
  assert.equal(keptMedal(reshaped(c),false,par29.vento[1][0]*1.1,0),0)
  // Park points: 330 a jump for gold.
  assert.equal(keptMedal({...makeCourse(0,0,{},'park'),line:2},false,jumps29.vento[0]*330,-1),0)
})

test('ghosts of the earlier line are kept and never counted against the dozen',()=>{
  const old=Array.from({length:12},(_,i)=>'best.vento.'+(i%5)+'.race.0.0.19.100.100.100.100.100.'+i)
  let list=old
  for(let i=0;i<20;i++){
    const r=keepGhosts(list,'best.arolla.'+(i%5)+'.slalom.0.0.12.100.100.100.100.100.'+i+'.l2')
    assert.ok(r.gone.every(k=>k.endsWith('.l2')))
    list=r.kept
  }
  assert.ok(old.every(k=>list.includes(k)))
  assert.equal(list.filter(k=>k.endsWith('.l2')).length,12)
  // On one line, the oldest goes as it always did.
  const one=keepGhosts(old,'best.new.0.race')
  assert.deepEqual(one.gone,[old[0]])
  // The ghost for a reshaped run is looked for under its own key, so an old one is never raced there.
  const c=earlier(makeCourse(0,1,{},'race'))
  assert.notEqual('ghost.'+recordKey(reshaped(c),'race',player),'ghost.'+recordKey(c,'race',player))
})

test('top ten: order, ties, park points, skis and board apart, studio pistes left out',()=>{
  const s=memory(),c=earlier(makeCourse(2,0,{},'race'))
  const times=[70,65.5,68,65.5,80,72,71,90,66,67,75,64]
  times.forEach((v,i)=>addRun(s,{c,mode:'race',board:false,assist:i===3,value:v,date:'2026-12-'+String(10+i).padStart(2,'0')}))
  const v=board(s,{n:2,route:0,mode:'race',board:false},1)
  assert.equal(v.now.length,10)
  assert.deepEqual(v.now.map(e=>e.v),[...times].sort((a,b)=>a-b).slice(0,10))
  assert.deepEqual(v.now.map(e=>e.rank),[1,2,2,4,5,6,7,8,9,10])
  // The tie: the one set first is listed first, the assisted one is marked.
  assert.equal(v.now[1].t,'2026-12-11');assert.equal(v.now[2].a,true)
  assert.equal(JSON.parse(s.getItem(topKey(2,0,'race',false))).length,10)
  // Out of the ten: not placed. Into it: its place.
  assert.equal(addRun(s,{c,mode:'race',board:false,value:99}),0)
  assert.equal(addRun(s,{c,mode:'race',board:false,value:65,date:'2026-12-30'}),2)
  // Snowboard has its own board.
  assert.equal(board(s,{n:2,route:0,mode:'race',board:true},1).now.length,0)
  assert.equal(addRun(s,{c,mode:'race',board:true,value:100}),1)
  assert.equal(board(s,{n:2,route:0,mode:'race',board:false},1).now[0].v,64)
  // Park: most points first.
  const p=earlier(makeCourse(2,0,{},'park'))
  for(const v of [1200,3400,800])addRun(s,{c:p,mode:'park',board:false,value:v})
  assert.deepEqual(board(s,{n:2,route:0,mode:'park',board:false},1).now.map(e=>e.v),[3400,1200,800])
  // A piste changed in the studio is a different piste.
  assert.equal(addRun(s,{c:earlier(makeCourse(2,0,{trees:50},'race')),mode:'race',board:false,value:50}),0)
  // A reshaped line has its own ten, the earlier one listed apart.
  addRun(s,{c:reshaped(c),mode:'race',board:false,value:69})
  const two=board(s,{n:2,route:0,mode:'race',board:false},2)
  assert.deepEqual(two.now.map(e=>[e.v,e.l]),[[69,2]])
  assert.equal(two.earlier.length,10)
})

test('the name: asked once, kept short and plain, carried by the records set under it',()=>{
  const s=memory({'aw2.nickname':JSON.stringify('Rider<b>One</b> with a long nickname')})
  assert.equal(nameOf(s),null);assert.ok(askName(s))
  assert.equal(nameHint(s),'RiderbOne/b with');assert.equal(nameHint(s).length,16)
  assert.equal(who({n:''},s),'You')
  const c=makeCourse(0,0,{},'race')
  addRun(s,{c,mode:'race',board:false,value:80,date:'2026-12-01'})
  // Not now: never asked again, and still "You".
  setName('',s);assert.equal(nameOf(s),'');assert.ok(!askName(s))
  assert.equal(cleanName('  Mia \n  Rossi  '),'Mia Rossi')
  assert.equal(cleanName('<script>x</script>'),'scriptx/script')
  assert.equal(cleanName('ÉlodieÉlodieÉlodie!'),'ÉlodieÉlodieÉlod')
  assert.equal(Array.from(cleanName('⛷️⛷️⛷️⛷️⛷️⛷️⛷️⛷️⛷️')).length<=16,true)
  setName('Mia',s)
  addRun(s,{c,mode:'race',board:false,value:78,date:'2026-12-02'})
  setName('Leo',s)
  addRun(s,{c,mode:'race',board:false,value:79,date:'2026-12-03'})
  const rows=board(s,{n:0,route:0,mode:'race',board:false},1).now
  // Each keeps the name it was set under; the one from before any name carries the current name.
  assert.deepEqual(rows.map(e=>who(e,s)),['Mia','Leo','Leo'])
  assert.deepEqual(rows.map(e=>e.n),['Mia','Leo',''])
  assert.match(summary(s),/^Playing as Leo/)
})

test('bests from before the boards appear on them, read and never rewritten',()=>{
  const c=earlier(makeCourse(4,2,{},'slalom')),key='aw2.'+recordKey(c,'slalom',player)
  const s=memory({[key]:'55.5',['aw2.'+recordKey(c,'slalom',{board:true,prefs:{assist:true}})]:'57',['aw2.'+recordKey(earlier(makeCourse(4,2,{gates:120},'slalom')),'slalom',player)]:'40'})
  const before=new Map(s.m)
  const skis=board(s,{n:4,route:2,mode:'slalom',board:false},1)
  assert.equal(skis.now.length,1)
  assert.deepEqual({v:skis.now[0].v,old:skis.now[0].old,name:who(skis.now[0],s),rank:skis.now[0].rank},{v:55.5,old:true,name:'You',rank:1})
  const snow=board(s,{n:4,route:2,mode:'slalom',board:true},1)
  assert.equal(snow.now[0].a,true)
  assert.deepEqual(s.m,before)
  setName('Ana',s)
  assert.equal(who(board(s,{n:4,route:2,mode:'slalom',board:false},1).now[0],s),'Ana')
  // Once the same time is on the board it is listed once.
  addRun(s,{c,mode:'slalom',board:false,value:55.5,date:'2026-12-18'})
  assert.equal(board(s,{n:4,route:2,mode:'slalom',board:false},1).now.length,1)
  // After the reshape they are the earlier line's.
  const later=board(s,{n:4,route:2,mode:'slalom',board:false},2)
  assert.equal(later.now.length,0);assert.equal(later.earlier.length,1)
  assert.match(bestNote({...bests(s)[0],line:1}),lineNow()>1?/Earlier line/:/Slalom/)
})

// A park run ridden by the reference pilot, every landing handed to the meter as main.js does.
let runs=0
function ridePark(n,r,s,board=false,meter){
  const c=makeCourse(n,r,{},'park'),rider=spawn(c,board)
  const leap=meter||jumpRun(s,{c,board,date:'2026-12-18',id:'run'+(++runs)})
  let top=0,flight=0
  const said=[]
  const emit=(name,value)=>{if(name==='style'){const t=leap.land(rider,value);if(t)said.push(t)}}
  for(let i=0;i<40000&&!rider.ended;i++){
    tick(rider,c,{steer:pilot(c,rider)??0},step,true,emit,{classic:true})
    if(!rider.contact)flight=Math.max(flight,rider.y-c.heightAt(rider.x,rider.d))
    else{top=Math.max(top,flight);flight=0}
  }
  return {c,leap,top,said,rider}
}
test('highest jump: the top of the biggest flight above the snow, on the board and told when beaten',()=>{
  const s=memory()
  const a=ridePark(0,1,s)
  assert.ok(a.rider.ended)
  assert.ok(a.leap.h>=1,'a kicker in the park throws the rider over a metre: '+a.leap.h)
  // What the meter read is the highest the rider was above the snow in any flight (one step either way).
  assert.ok(Math.abs(a.leap.h-a.top)<.2,a.leap.h+' vs '+a.top)
  const list=jumps(s,{n:0,board:false})
  assert.equal(list.length,1)
  assert.deepEqual({h:list[0].h,r:list[0].r,o:list[0].o,t:list[0].t},{h:a.leap.h,r:1,o:'park',t:'2026-12-18'})
  // First jumps over a metre on an empty board are records, and said.
  assert.ok(a.said.length>=1&&/New highest jump/.test(a.said.at(-1)))
  // The same run again does not beat it, so nothing is said.
  const b=ridePark(0,1,s)
  assert.equal(b.said.length,0)
  assert.equal(jumps(s,{n:0,board:false}).length,2)
  // A record lower than the run's jump: beaten and said, per mountain and overall.
  const low=memory({[jumpKey('vento',0)]:JSON.stringify([{h:1.1,n:'Leo',t:'2026-12-01',r:0,o:'race',l:1,k:'x'}])})
  const c=ridePark(0,1,low)
  assert.ok(c.said.some(t=>t.startsWith('New highest jump · ')),c.said.join())
  assert.equal(highest(low,0,false),c.leap.h)
  // Snowboard jumps go on their own board; another mountain's record is only that mountain's.
  assert.equal(highest(low,0,true),0)
  const other=memory({[jumpKey('arolla',0)]:JSON.stringify([{h:50,n:'',t:'',r:0,o:'free',l:1,k:'y'}])})
  const d=ridePark(0,1,other)
  assert.ok(d.said.every(t=>t.startsWith('Highest jump on Vento')),d.said.join())
  assert.equal(jumps(other,{n:null,board:false})[0].h,50)
  // A fall is not a jump landed, and tiny hops do not count.
  const m=jumpRun(memory(),{c:makeCourse(0,0,{},'race'),board:false})
  assert.equal(m.land({peak:3},{landing:'fall'}),'');assert.equal(m.h,0)
  assert.equal(m.land({peak:.3},{landing:'clean'}),'');assert.equal(m.h,0)
})

test('dates and snow reports read plainly',()=>{
  assert.equal(dateText('2026-12-18'),'18 Dec 2026')
  assert.equal(dateText(''),'')
  assert.equal(dayNote(''),'')
  assert.ok(dayNote('3-0').length>3)
  assert.match(dayNote('3-0n'),/night$/)
})
