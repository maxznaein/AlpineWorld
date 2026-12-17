import test from 'node:test'
import assert from 'node:assert/strict'
import {script} from '../src/saga.js'
import {stage,block,choose,keyOf,overrides,dress,nameOf,portrait,wardrobe,whereOf,sizeAt,open} from '../src/scenes.js'
import {Film} from '../src/cutscene.js'
import {makeCourse,mountains} from '../src/trails.js'
import {colors} from '../src/rider.js'

const shots=new Set(['wide','vista','close','ots','two','piste','lip','empty','card','listen','down','up','away'])
// Every conversation the story can show: each job's brief, retry and
// debriefs, each decision and each reply, every scene and the ending.
function views(){
  const out=[]
  const add=(item,stage,tier,pick,lines)=>lines&&out.push({book:'saga',item,stage,tier,pick,lines:lines.map(([w,t])=>[w,t])})
  for(const item of script){
    if(item.type==='job'){
      add(item,'brief','',-1,item.brief)
      add(item,'fail','',-1,item.after.fail)
      for(const t of ['ok','good'])add(item,'debrief',t,-1,item.after[t])
    }else if(item.type==='choice'){
      add(item,'brief','',-1,item.brief)
      item.options.forEach((o,i)=>add(item,'debrief','',i,o.reply))
    }else add(item,'brief','',-1,item.brief)
  }
  return out
}
const runOf=v=>{const w=whereOf(v.item);return {n:w.n,r:w.r??4}}
const check=(p,v,detail)=>{
  assert.equal(p.beats.length,v.lines.length,p.key)
  assert.equal(new Set(p.cast.map(m=>m.id)).size,p.cast.length,p.key+' cast twice')
  assert.equal(p.cast[0].id,'you')
  assert.ok(p.cast.length<=(detail<1?2:4)+p.cast.filter(m=>m.spot).length,p.key+' too many figures')
  for(const m of p.cast.slice(1))for(const k of Object.keys(m.look))assert.ok(colors[k][m.look[k]],p.key+' '+m.id+' '+k)
  for(const b of p.beats){
    assert.ok(shots.has(b.shot),p.key+' shot '+b.shot)
    assert.ok(b.dur>=2.6&&b.dur<=9,p.key+' duration')
    assert.ok(b.text.length>0&&b.name)
    if(b.kind==='say')assert.ok(p.cast.some(m=>m.id===b.who),p.key+' speaker not on set')
    if(detail<1)assert.ok(['wide','vista','close','card','listen'].includes(b.shot)&&!b.move,p.key+' lite moves')
  }
  assert.ok(Math.abs(p.length-p.beats.reduce((s,b)=>s+b.dur,0))<1e-9)
}

test('every conversation in the story stages as a scene, at every detail level',()=>{
  let staged=0,away=0
  for(const v of views())for(const detail of [0,1,2]){
    const p=stage(v,{loaded:runOf(v),detail})
    assert.ok(p,keyOf(v))
    if(p.fallback){away++;continue}
    check(p,v,detail)
    staged++
  }
  assert.equal(staged,views().length*3)
  // Only conversations away from any loaded run (the kitchen, the ticket office) fall back to text.
  assert.ok(away===0,'fell back '+away)
})

test('a job brief asks for its own run, a debrief plays where the run ended, elsewhere falls back',()=>{
  const road=script.find(i=>i.id==='road'),v={book:'saga',item:road,stage:'brief',tier:'',pick:-1,lines:road.brief}
  const far=stage(v,{loaded:{n:4,r:2}})
  assert.deepEqual(far.need,{n:0,r:4,mode:'free',day:'3-0'})
  assert.equal(stage(v,{loaded:{n:0,r:4}}).need,null)
  const named=script.find(i=>i.id==='named')
  assert.equal(stage({book:'saga',item:named,stage:'brief',lines:named.brief},{loaded:{n:1,r:2}}).fallback,'elsewhere')
  assert.equal(stage({book:'saga',item:named,stage:'brief',lines:named.brief},{loaded:{n:0,r:1}}).fallback,undefined)
  // The ending is worth a load of its own: home, the green road.
  const end=script.at(-1)
  assert.deepEqual(stage({book:'saga',item:end,stage:'brief',lines:end.brief},{loaded:{n:4,r:2}}).need,{n:0,r:4,mode:'free',day:'3-0'})
  const lum=script.find(i=>i.id==='lumiere'),crash=stage({book:'saga',item:lum,stage:'debrief',tier:'good',lines:lum.after.good},{loaded:{n:4,r:2}})
  assert.equal(crash.place.spot,'net')
  assert.equal(crash.cast[0].pose,'down')
})

test('a made-up line from somebody nobody has dressed still gets a figure, a name and a face',()=>{
  const item={type:'scene',id:'extra-1',age:30,title:'New',when:'1 April · Vento',brief:[['nadia','Morning.'],['dad','Morning.'],['note','Back at six. I.']]}
  const p=stage({book:'saga',item,stage:'brief',lines:item.brief},{loaded:{n:0,r:2}})
  check(p,{lines:item.brief},1)
  assert.equal(nameOf('nadia'),'Nadia')
  assert.deepEqual(dress('nadia'),dress('nadia'))
  assert.match(portrait('nadia'),/^<svg[^>]*class="chip"/)
  assert.equal(p.beats[2].kind,'note')
  assert.equal(p.beats[2].shot,'card')
  for(const id of Object.keys(wardrobe))assert.match(portrait(id),/<\/svg>$/)
})

test('hand-made scenes point at real items and real lines',()=>{
  const all=views()
  for(const [key,o] of Object.entries(overrides)){
    const v=all.find(v=>keyOf(v)===key)
    assert.ok(v,'no item for override '+key)
    const text=v.lines.map(l=>l[1]).join('\n')
    for(const k of Object.keys(o.shots||{}))assert.ok(text.includes(k),key+': no line with "'+k+'"')
    for(const id of Object.keys(o.cast||{}))assert.ok(id==='you'||v.lines.some(l=>l[0]===id)||o.cast[id].silent,key+': '+id+' is not in it')
    for(const shot of Object.values(o.shots||{}))assert.ok(shots.has(shot),key+' '+shot)
  }
  // The scenes that carry the story are all hand blocked.
  for(const key of ['road','face:good','club','inspect','inspect:good','lumiere:good','barn','games','games:good','end'])assert.ok(overrides[key],key)
})

test('the panel is kept for reduced motion, the switch, online rooms, the other story and a scene already seen',()=>{
  const v={book:'saga',item:script[0],stage:'brief',lines:script[0].brief}
  assert.equal(choose(v,{prefs:{scenes:true}}),'scene')
  assert.equal(choose(v,{prefs:{scenes:false}}),'text')
  assert.equal(choose(v,{prefs:{calm:true}}),'text')
  assert.equal(choose(v,{session:true}),'text')
  assert.equal(choose(v,{held:true}),'text')
  assert.equal(choose({...v,book:'vento'}),'text')
  assert.equal(choose({...v,lines:[]}),'text')
  const seen=new Set([keyOf(v)])
  assert.equal(choose(v,{seen}),'text')
  assert.equal(choose(v,{seen,again:true}),'scene')
})

test('people stand on the snow, apart, skis level with the ground, facing in',()=>{
  for(const v of views()){
    const p=stage(v,{loaded:runOf(v)})
    if(!p||p.fallback)continue
    const c=makeCourse(p.place.n,p.place.r,{},'free'),b=block(c,p)
    assert.equal(b.marks.filter(m=>!m.extra).length,p.cast.length,p.key)
    for(const m of b.marks){
      // Sitting is on the bench, everybody else on the snow.
      if(p.cast.find(k=>k.id===m.id)?.pose==='sit')assert.ok(m.y>=c.heightAt(m.x,m.d)-.05,p.key+' bench in the snow')
      else assert.ok(Math.abs(m.y-c.heightAt(m.x,m.d))<1e-6,p.key+' '+m.id+' floating')
      const fx=-Math.sin(m.yaw),fd=Math.cos(m.yaw)
      const pitch=Math.max(-.2,Math.min(.2,Math.atan2(c.heightAt(m.x+fx*.8,m.d+fd*.8)-c.heightAt(m.x-fx*.8,m.d-fd*.8),1.6)))
      // Tips and tails within a hand of the snow, after the tilt the director gives the figure.
      if(!['sit','down'].includes(p.cast.find(k=>k.id===m.id)?.pose))for(const t of [-.9,.9])
        assert.ok(Math.abs(c.heightAt(m.x+fx*t,m.d+fd*t)-m.y-Math.tan(pitch)*t)<.2,p.key+' '+m.id+' skis in the air or the snow')
    }
    // Out of the trees, and so is the wide camera and its line of sight.
    for(const m of b.marks)assert.ok(m.away||open(c,m.x,m.d,.5),p.key+' '+m.id+' in the trees')
    const D=7+1.6*p.cast.filter(m=>!m.spot).length
    for(const t of [.5,1])assert.ok(open(c,b.center.x-b.view[0]*D*t,b.center.d-b.view[1]*D*t,1),p.key+' wide camera in the trees')
    const near=b.marks.filter(m=>!m.away)
    for(let i=0;i<near.length;i++)for(let j=i+1;j<near.length;j++)
      assert.ok(Math.hypot(near[i].x-near[j].x,near[i].d-near[j].d)>.9,p.key+' '+near[i].id+' on top of '+near[j].id)
  }
})

test('shots take as long as the line, and the director steps through them and skips',()=>{
  const item=script.find(i=>i.id==='club'),v={book:'saga',item,stage:'brief',tier:'',pick:-1,lines:item.brief}
  const p=stage(v,{loaded:{n:0,r:1}})
  assert.ok(p.beats[0].dur<p.beats[2].dur,'a longer line holds longer')
  assert.equal(p.beats[0].shot,'wide')
  const el=()=>({hidden:false,textContent:'',innerHTML:'',style:{},className:'',classList:{add(){},remove(){},toggle(){}}})
  const f=new Film(),done=[]
  Object.assign(f,{plan:p,i:-1,beatT:0,world:{rider:null},made:[],ctx:{done:()=>done.push(1)},
    ui:{line:el(),face:el(),name:el(),tag:el(),text:el(),card:el(),cardTitle:el(),cardText:el(),next:el(),when:el()}})
  f.next(true)
  assert.equal(f.beat.who,'lena')
  f.next()
  assert.equal(f.i,0,'a second tap at once is not a second line')
  f.beatT=1;f.next()
  assert.equal(f.i,1)
  assert.equal(f.ui.text.textContent,p.beats[1].text)
  f.stop()
  assert.equal(f.plan,null)
  assert.equal(f.on,false)
  assert.deepEqual(done,[1])
})

test('a scene that needs its run asks once for it, and a held director plays nothing',()=>{
  const item=script.find(i=>i.id==='cairn'),v={book:'saga',item,stage:'brief',tier:'',pick:-1,lines:item.brief}
  const asked=[],world={c:makeCourse(0,4,{},'free'),rider:{},rung:1}
  const f=new Film(),ctx={world,prefs:{scenes:true},go:at=>asked.push(at)}
  assert.equal(f.offer(v,ctx),true)
  assert.deepEqual(asked,[{n:7,r:2,mode:'slalom',day:'1-2'}])
  assert.equal(f.offer(v,ctx),false,'no second load if the first did not bring it')
  f.held=true
  assert.equal(new Film().offer(v,{...ctx,prefs:{scenes:false}}),false)
  assert.equal(Object.assign(new Film(),{held:true}).offer(v,ctx),false)
})

test('the rider grows up through the story',()=>{
  assert.equal(sizeAt(6),.6)
  assert.equal(sizeAt(6,.6),.6)
  assert.ok(sizeAt(13)<sizeAt(16))
  assert.equal(sizeAt(22),1)
  assert.equal(mountains[whereOf(script.find(i=>i.id==='ward')).n].id,'lumiere')
  assert.equal(whereOf(script.find(i=>i.id==='kitchen')).n,0)
})
