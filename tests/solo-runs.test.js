// Solo free ski on the first seven pistes of every mountain (solo-runs.js, line 3): more to do on the way down.
// Everything else keeps the piste it had, and every best set on it.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {modes} from '../src/config.js'
import {lineFor,lineVersion,soloLine} from '../src/identity.js'
import {addRun,bestOf,board,lineName} from '../src/boards.js'
import {act,screen} from '../src/boards-view.js'
import {soloRuns} from '../src/solo-runs.js'
import {recordKey} from '../src/save.js'
import {sceneryPlan,propsOf} from '../src/scenery.js'
import {fenceTop} from '../src/beside.js'
import {colliders} from '../src/solids.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {apart,carries,getsDown,glides,honest,letsOut,measured,nothingIn} from './piste-checks.js'

// The mountains with lines of their own; the newer ones keep the pistes they came with.
const old=mountains.slice(0,soloRuns.length)
const each=f=>old.forEach((m,n)=>{for(let r=0;r<7;r++)f(n,r)})
const solo=old.map((m,n)=>m.all.map((_,r)=>makeCourse(n,r,{},'free',null,soloLine)))
const snow=c=>{const out=[];for(let d=-20;d<c.length+40;d+=23.7)for(const x of [-33,-9,0,4,21])out.push(c.heightAt(x,d));return out}

test('only solo free ski on routes 0 to 6 is on the new line, and everything else is built as before',()=>{
  mountains.forEach((m,n)=>{for(let r=0;r<12;r++)for(const mode of Object.keys(modes)){
    const own=mode==='free'&&r<7&&n<old.length,c=makeCourse(n,r,{},mode,null,soloLine),before=makeCourse(n,r,{},mode)
    assert.equal(lineFor(mode,r,n),own?soloLine:lineVersion)
    assert.equal(before.line,2,'nobody gets the new line without asking for it');assert.equal(c.line,own?3:2)
    assert.equal(c.length,before.length);assert.deepEqual(c.sections,before.sections)
    // One mountain in three: sixty-runs.test.js holds all 84 against v52.
    if(!own&&n%3===0){assert.deepEqual(snow(c),snow(before),c.name+' '+mode);assert.deepEqual(c.gates,before.gates)}
    if(own)assert.notDeepEqual(snow(c),snow(before),c.name+' has nothing new')
  }})
})

test('each of the 84 keeps its colour, a green is a green on the snow itself, and no green or blue hides a drop',()=>{
  each((n,r)=>{honest(solo[n][r]);assert.equal(solo[n][r].level,makeCourse(n,r,{},'free').level)})
})

test('there is a choice at least every 500 m',()=>{
  each((n,r)=>{
    const c=solo[n][r]
    let last=110
    for(const q of [...c.identity.lines,{a:c.length-90,L:0}]){assert.ok(q.a-last<=500,`${c.name}: nothing beside the piste from ${last|0} to ${q.a|0}`);last=q.a+q.L}
  })
})

test('nothing stands in any of the 84',()=>each((n,r)=>nothingIn(solo[n][r])))
test('a slow rider gets out of every side line',()=>each((n,r)=>letsOut(solo[n][r])))
test('a careful rider glides over every flat of a green or a blue without a push',()=>each((n,r)=>glides(solo[n][r])))
test('no side line throws a rider who links turns off a green or a blue, and the snow is drawn where it is ridden',()=>each((n,r)=>carries(solo[n][r])))
test('the test rider gets down every one of the 84 on skis and on a board',()=>each((n,r)=>{getsDown(solo[n][r],false);getsDown(solo[n][r],true)}))

test('what shows the one thing from afar stands along both edges, and a slow rider who is outside a railing gets past it',()=>{
  let marks=0
  each((n,r)=>{
    const c=solo[n][r],plan=c.identity.marks.length&&sceneryPlan(c)
    for(const m of c.identity.marks){
      marks++
      const fence=fenceTop[m.kind],all=plan.sections.flatMap(q=>fence?(q.marks||[]).flatMap(([,run])=>run.map(p=>({x:p.x,d:-p.z}))):[...q.beside||[],...q.rocks].filter(o=>o.kind===m.kind||o.tall)).filter(o=>o.d>m.a-1&&o.d<m.b+2)
      for(const s of m.side?[m.side]:[-1,1]){
        assert.ok(all.filter(o=>s*(o.x-c.center(o.d))>c.half(o.d)).length>2,`${c.name}: no ${m.kind} on side ${s}`)
        if(!fence)continue
        c.solids??=colliders(c,propsOf(c,plan))
        const x=spawn(c,false),u=still()
        Object.assign(x,{d:m.a+3,speed:3,time:5});x.x=c.center(x.d)+s*(c.half(x.d)+2.4);x.y=x.ground=c.heightAt(x.x,x.d);x.yaw=c.direction(x.d)
        for(let i=0;i<120*240&&x.d<m.b+15;i++){u.steer=Math.max(-1,Math.min(1,2*(c.direction(x.d)-s*.15-x.yaw)));u.brake=x.speed>4;u.tuck=x.speed<1;tick(x,c,u,step,false)}
        assert.ok(x.d>=m.b+15,`${c.name}: stuck behind the ${m.kind} at ${x.d|0}`)
      }
    }
    c.solids=undefined
  })
  assert.ok(marks>39,marks+' marks')
})

test('no two of the 144 are alike',()=>{
  const all=measured(solo.flat())
  all.forEach((p,i)=>{for(const q of all.slice(i+1))assert.ok(apart(p,q)>=1,`${p.name} and ${q.name} are ${apart(p,q).toFixed(2)} apart`)})
})

test('a best on the piste as it was is kept, shown as an earlier line, and never beats one on the new line',()=>{
  const c=solo[0][0],player={name:'Kai',prefs:{},board:false},key=(line,assist=false)=>recordKey({...c,line},'free',{...player,prefs:{assist}}),saved={},best=()=>bestOf(c,'free',player,k=>saved[k]??0)
  assert.equal(new Set([key(1),key(2),key(3)]).size,3)
  assert.equal(best()?.v??0,0)
  saved[key(1)]=900;assert.deepEqual([best().v,best().earlier],[900,true])
  saved[key(2)]=700;assert.deepEqual([best().v,best().earlier],[700,true])
  saved[key(3,true)]=300;assert.deepEqual([best().v,best().earlier,best().assist],[300,false,true])
  saved[key(3)]=200;assert.deepEqual([best().v,best().earlier,best().assist],[200,false,false])
  // The map asks a race course for its free ski best.
  assert.equal(bestOf(makeCourse(0,0,{},'race'),'free',player,k=>saved[k]??0).v,200)
})

test('the boards keep the lines apart: a run of the Winter Atlas counts among its own, and is not called old',()=>{
  const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size}}
  const plain=makeCourse(0,0,{},'free'),old={...plain,line:1},at={n:0,route:0,mode:'free',board:false}
  const run=(c,value)=>addRun(s,{c,mode:'free',board:false,assist:false,value,name:'Kai'})
  for(const v of [60,61])run(old,v)
  for(const v of [50,51,52])run(solo[0][0],v)
  for(let v=70;v<80;v++)assert.equal(run(plain,v),v-69)
  const b=board(s,at)
  assert.deepEqual(b.now.map(e=>e.v),[50,51,52])
  assert.deepEqual(b.earlier.map(e=>[e.l,e.v,e.rank]),[...[70,71,72,73,74,75,76,77,78,79].map((v,i)=>[2,v,i+1]),[1,60,1],[1,61,2]])
  assert.equal(lineName('free',0,2),'Without the side lines')
  for(const other of [['free',0,1],['race',0,1],['free',7,1]])assert.equal(lineName(...other),'Earlier line')
  act('boards','runs','',{dialogs:[],overlay(){},pop:{querySelector:()=>null,querySelectorAll:()=>[]},course:plain,mode:'free',board:false})
  assert.deepEqual([...screen(s).matchAll(/<h3 class="bd-earlier">.*?<\/svg>(.*?)<\/h3>/g)].map(x=>x[1]),['Without the side lines','Earlier line'])
})
