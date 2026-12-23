import test from 'node:test'
import assert from 'node:assert/strict'
import {pisteRows,findPistes,steerPicker} from '../src/map-directory.js'
import {mountains} from '../src/trails.js'
import {jumps,jumpKey} from '../src/boards.js'
import {maps,roamBoard,roamSummitBoard} from '../src/ui.js'

const peaks=Array.from({length:17},(_,n)=>({name:'Aiguille '+(n+1),country:'Snowland',area:'Quiet Vale',
  all:Array.from({length:n===16?20:2},(_,r)=>[r===19?'Crête des Mélèzes':'Glade '+(r+1),300+(20-r)*123])}))
const grade=(_n,r)=>({level:r%2?'red':'green',label:r%2?'Red':'Green',color:'#fff',index:0})
const rows=pisteRows(peaks,grade)
test('17 mountains include a 20-piste fixture without changing any catalogue or route ID',()=>{
  assert.equal(rows.length,52)
  const found=findPistes(rows,{n:16})
  assert.deepEqual(found.map(p=>p.r),Array.from({length:20},(_,i)=>i))
  assert.ok(found.every(p=>p.n===16))
  assert.equal(findPistes(rows,{n:0}).length,2)
})
test('multi-word, accent-insensitive search matches piste, mountain and colour together',()=>{
  const choice=findPistes(rows,{q:'  MELEZES  aiguille 17',colour:'red'})
  assert.deepEqual(choice.map(p=>[p.n,p.r]),[[16,19]])
  assert.deepEqual(findPistes(rows,{q:'no such piste'}),[])
  assert.deepEqual(findPistes(rows,{q:'meleZes',colour:'green'}),[])
})
test('sorts use numeric route length, preserve stable source IDs and do not reorder the world',()=>{
  const before=JSON.stringify(peaks)
  const red=findPistes(rows,{n:16,colour:'red',order:'short'})
  assert.equal(red.length,10);assert.equal(red[0].r,19);assert.equal(red.at(-1).r,1)
  assert.deepEqual(findPistes(rows,{n:16,colour:'red',order:'long'}).map(p=>p.r),red.map(p=>p.r).reverse())
  assert.equal(JSON.stringify(peaks),before)
})
test('20-piste fixture is rendered completely in both Free Roam boards and on the map',()=>{
  const n=16,m={...peaks[n],type:'sun',id:'fixture',sky:'Clear',temp:-5,summit:2000}
  const courses=m.all.map(([name,length],r)=>({name,length,distance:length,drop:50,m,mountain:n,route:r,mode:'free'}))
  const a=maps({n,courses},19,'free',()=>''),b=roamBoard({laps:0,vertical:0},courses),c=roamSummitBoard(courses[19],courses)
  assert.equal((a.match(/class="course"/g)||[]).length,20)
  assert.equal((b.match(/data-do="roam-run:/g)||[]).length,20)
  assert.equal((c.match(/data-do="roam-summit-run:/g)||[]).length,20)
  assert.match(a,/data-do="route:19" aria-pressed="true"/)
  assert.match(c,/data-do="roam-summit-run:16,19" class="course primary"/)
})
test('jump board validates the route against its own mountain: accepts route 19, rejects route 20',()=>{
  const n=mountains.length
  const mountain={...peaks[16],id:'winter-fixture-only'}
  const data=new Map([[jumpKey(mountain.id,false),JSON.stringify([19,20].map(r=>({h:5,r,o:'free'})))]])
  const storage={getItem:k=>data.get(k)??null}
  mountains.push(mountain)
  try{assert.deepEqual(jumps(storage,{n,board:false}).map(j=>[j.mountain,j.r]),[[n,19]])}
  finally{mountains.pop()}
})
test('unavailable controller and no visible picker are safely ignored',()=>{
  assert.doesNotThrow(()=>steerPicker(null,0,()=>{},[]))
  assert.doesNotThrow(()=>steerPicker({},0,()=>{},[null]))
})
