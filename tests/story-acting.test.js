import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Film} from '../src/cutscene.js'
import {direct,Acting,Face,faceTags,stagings,mouthOfText,mouthOfVoice} from '../src/story-acting.js'
import {Rider,defaultSkier} from '../src/rider.js'
import {faceParts,ACT} from '../src/cabin-clothing.js'
import {Parts} from '../src/mesh.js'
import {stage,block,whereOf,wardrobe} from '../src/scenes.js'
import {script} from '../src/saga.js'
import {makeCourse} from '../src/trails.js'
const {hypot,abs,max,min}=Math

const views=[]
for(const item of script){
  const add=(st,tier,lines,pick=-1)=>lines?.length&&views.push({book:'saga',item,stage:st,tier,pick,lines:lines.map(l=>l.slice(0,2))})
  add('brief','',item.brief)
  for(const k in item.after||{})add(k==='fail'?'fail':'debrief',k==='fail'?'':k,item.after[k]);(item.options||[]).forEach((o,i)=>add('debrief','',o.reply,i))
}
const courses=new Map(),courseOf=(n,r)=>courses.get(n+'-'+r)??courses.set(n+'-'+r,makeCourse(n,r,{},'free')).get(n+'-'+r)
const riders=[]
const none={update(){}}
// A film with real riders and no page: what Film.play sets up, without the drawing.
function set(v,calm=false){
  const w=whereOf(v.item),n=w.n,r=w.r??4,c0=courseOf(n,r)
  let plan=stage(v,{loaded:{n,r},detail:2});if(plan.need)plan=stage(v,{loaded:{n:plan.need.n,r:plan.need.r},detail:2})
  const lay=block(c0,plan),c=lay.room?Object.create(c0,{heightAt:{value:()=>lay.floor}}):c0,scene=new T.Group(),f=new Film()
  Object.assign(f,{plan,lay,c,t:0,beatT:0,i:0,beat:plan.beats[0],blockers:[],noMotion:calm,ui:{next:{classList:{add(){}}}},title:0})
  let k=0
  f.figures=lay.marks.map(mark=>{
    const m=plan.cast.find(a=>a.id===mark.id)||{id:mark.id,pose:'stand',size:.86},own=riders[k]??=new Rider(scene,false,defaultSkier,null);k++
    own.root.position.set(mark.x,mark.y+.01,-mark.d);own.root.rotation.set(0,mark.yaw,0,'YXZ');own.root.scale.setScalar(m.size||1)
    return {id:m.id,m,mark,rider:own,st:{board:false,falls:0,yaw:0},eye:new T.Vector3(mark.x,mark.y+1.5,-mark.d),size:m.size||1,you:!!m.you,away:!!mark.away,extra:!!mark.extra,
      indoor:!!lay.room,skis:!lay.room&&!plan.boots&&m.pose!=='sit'&&m.pose!=='down',held:!!m.you&&!lay.room&&!plan.boots}
  })
  f.shoot=()=>{}
  f.world={c,scene,camera:new T.PerspectiveCamera(50,1.6,.072,500),idle:{},time:0,quality:'high',lift:none,field:none,scenery:none,sky:none,present(){},rider:null}
  return f
}
const inBody=(f,p)=>{const b=f.rider.body,q=p.clone().sub(b.position).applyQuaternion(b.quaternion.clone().invert());return q.y>-.16&&q.y<.47?hypot(q.x/(f.skis?.225:.205),q.z/(f.skis?.165:.14)):9}

test('the same line is always acted the same way, and every line gives its speaker something to do or a reason not to',()=>{
  let acts=0,lines=0
  const used=new Set()
  for(const v of views)for(const [who,text] of v.lines){
    const beat={who,text,to:'you',kind:'say'},a=direct(beat,['you','mum','dad']),b=direct({...beat},['you','mum','dad'])
    assert.deepEqual(a,b)
    if(who==='note'||who==='text')continue
    lines++;if(a[who].moves.length)acts++
    for(const m of a[who].moves)used.add(m.g)
    assert.ok(a[who].moves.length<=7)
  }
  assert.ok(acts/lines>.8,acts+' of '+lines)
  for(const g of ['open','both','point','face','shrug','nod','shake','lean','step','down','you','stop','touch','secret','count'])assert.ok(used.has(g),g)
})
const bad=new Map(),note=(ok,k)=>{if(!ok)bad.set(k,(bad.get(k)||0)+1)}
test('no hand or forearm goes through a chest, a table or anybody else, anywhere in the story',()=>{
  let worst=9,close=9,deep=0
  for(const v of views){
    const f=set(v)
    for(const b of f.plan.beats){
      f.beat=b;f.beatT=0
      const fast=f.plan.key in stagings?30:12
      for(let i=0;i<min(6*fast,b.dur*fast);i++){
        f.frame(f.world,1/fast)
        for(const a of f.figures){
          if(a.m.pose==='down')continue
          for(const p of a.rider.parts){
            const hand=p.glove.position,own=inBody(a,hand);worst=min(worst,own)
            note(own>1,'hand '+f.plan.key+' '+a.id)
            for(const u of [.35,.7])note(inBody(a,hand.clone().lerp(p.elbow,u))>.97,'forearm '+f.plan.key+' '+a.id)
            const w=a.rider.spinGroup.localToWorld(hand.clone())
            for(const o of f.figures)if(o!==a&&o.m.pose!=='down'){
              const q=o.rider.spinGroup.worldToLocal(w.clone()),d=inBody(o,q);close=min(close,d)
              note(d>(a.act.held||o.act.held?.88:.95),a.id+' into '+o.id+' '+f.plan.key)
            }
            for(const s of f.acting.solid)if(abs(w.x-s.x)<s.hx&&abs(-w.z-s.d)<s.hd&&w.y<s.top)deep=max(deep,s.top-w.y)
          }
        }
      }
    }
  }
  assert.deepEqual([...bad],[],'something passes through somebody')
  assert.ok(deep<.02,'a hand '+deep+' m inside the furniture')
})

test('people move like people: no jump from one frame or one line to the next, feet on the ground, hands within reach',()=>{
  for(const id of ['ward','road','games:good','named','school','kitchen','knee','barn:good','face:good','end']){
    const [item,tier='']=id.split(':'),f=set(views.find(v=>v.item.id===item&&v.tier===tier)),last=new Map()
    for(const [n,b] of f.plan.beats.entries()){
      f.beat=b;f.beatT=0
      for(let i=0;i<150;i++){
        f.frame(f.world,1/60)
        for(const a of f.figures)for(const [k,p] of a.rider.parts.entries()){
          const w=a.rider.spinGroup.localToWorld(p.glove.position.clone()),o=last.get(a.id+k)
          if(o)assert.ok(w.distanceTo(o)*60<(id==='games:good'?5.5:4.2),[id,a.id,n,i,(w.distanceTo(o)*60).toFixed(1)].join(' '))
          last.set(a.id+k,w)
          assert.ok(p.glove.position.distanceTo(p.shoulder)<.75)
          const foot=a.rider.spinGroup.localToWorld(p.base.position.clone());foot.y-=a.rider.root.position.y
          assert.ok(foot.y>-.01&&foot.y<.09,id+' foot '+foot.y)
        }
      }
    }
  }
})
test('a step ends beside the other one, never on furniture or on somebody, and skis do not step',()=>{
  let steps=0,touched=0
  for(const v of views){
    const f=set(v),from=f.figures.map(a=>a.rider.root.position.clone())
    for(const b of f.plan.beats){
      f.beat=b;f.beatT=0
      for(let i=0;i<b.dur*15;i++){
        f.frame(f.world,1/15)
        for(const m of f.acting.cue(b)[b.who]?.moves||[])if(m.g==='touch'){
          const a=f.figures.find(a=>a.id===b.who);if(!a||a.m.pose==='down')continue
          for(const p of a.rider.parts)for(const o of f.figures)if(o!==a)for(const q of o.rider.parts){
            const A=a.rider.spinGroup.localToWorld(p.glove.position.clone()),B=o.rider.spinGroup.localToWorld(q.shoulder.clone())
            if(A.distanceTo(B)<.16)touched++
          }
        }
      }
    }
    f.figures.forEach((a,i)=>{
      const p=a.rider.root.position,go=p.distanceTo(from[i])
      if(go>.01){steps++;assert.ok(!a.skis)}
      for(const o of f.figures)if(o!==a&&go>.01)assert.ok(hypot(o.rider.root.position.x-p.x,o.rider.root.position.z-p.z)>(['games:good','end'].includes(f.plan.key)?.36:.6),[f.plan.key,a.id,o.id].join(' '))
      for(const s of f.acting.solid)if(go>.01)assert.ok(abs(p.x-s.x)>s.hx||abs(-p.z-s.d)>s.hd,[f.plan.key,a.id,'on furniture'].join(' '))
    })
  }
  assert.ok(steps>=4,'steps '+steps);assert.ok(touched>5,'a hand rests on a shoulder: '+touched)
})
test('with reduced motion people stand still, in their own stance',()=>{
  const f=set(views.find(v=>v.item.id==='named'),true),at=()=>f.figures.flatMap(a=>[...a.rider.root.position.toArray(),...a.rider.parts.flatMap(p=>p.glove.position.toArray())])
  f.beat=f.plan.beats[0];f.beatT=0;for(let i=0;i<5;i++)f.frame(f.world,1/30)
  const was=at();for(let i=0;i<60;i++)f.frame(f.world,1/30)
  assert.ok(at().every((x,i)=>abs(x-was[i])<1e-6))
})

const makeFace=(w,bare=true)=>{
  const h=faceParts(['#123456','#123456','#1c2634',w.skin,'#ffffff','#123456'],0,0,{...w,bare,indoor:bare,hat:bare?null:w.hat}),tags=faceTags(h,w.skin)
  const m=new T.Mesh(new Parts().add(h.geo(),null,0,0,0,0,Math.PI).geo(),new T.MeshStandardMaterial());return [new Face(m,tags,w.skin),tags,m]
}
test('every story face has its brows, eyes, lids and lips found, in one mesh',()=>{
  for(const [id,w] of Object.entries(wardrobe))for(const bare of [true,false]){
    const [f,tags,m]=makeFace(w,bare),n=k=>tags.filter(t=>t.id===ACT[k]).length
    assert.deepEqual(['SKIN','HAIR','IRIS','GLINT','WHITE','LID','UNDER'].map(n),[1,w.moustache?3:2,2,2,2,1,1],id+' '+bare)
    const a=m.geometry.attributes.act;assert.equal(a.count,m.geometry.attributes.position.count)
    assert.equal(tags.reduce((s,t)=>s+t.n,0),a.count)
    assert.ok(tags.find(t=>t.id===ACT.SKIN).n>1500,'the skin')
  }
})
test('the skin shader already on the face material still runs, before the acting',()=>{
  const [,tags,m]=makeFace(wardrobe.mum),seen=[]
  m.material=new T.MeshStandardMaterial()
  m.material.onBeforeCompile=function(q){seen.push(this===m.material,'uMouth' in q.uniforms)}
  new Face(m,tags,wardrobe.mum.skin)
  m.material.onBeforeCompile({uniforms:{},vertexShader:'',fragmentShader:''})
  assert.deepEqual(seen,[true,false])
})
test('a mouth closes on m, b and p, opens on a, rounds on o, and follows the sound of a recording',()=>{
  const at=c=>mouthOfText(c,0)
  for(const c of 'mbp')assert.equal(at(c)[0],0)
  assert.ok(at('a')[0]>at('e')[0]&&at('o')[2]>.5&&at('e')[1]>at('o')[1]);assert.deepEqual(at('é'),at('e'))
  // Vowels as two resonances, a hiss and silence, a fifth of a second each.
  const rate=24000,N=rate/5,data=new Float32Array(N*5),tone=(k,f1,f2,g2)=>{for(let i=0;i<N;i++)for(let h=1;h<30;h++){const f=120*h,a=1/(1+((f-f1)/90)**2)+g2/(1+((f-f2)/140)**2);data[k*N+i]+=.2*a*Math.sin(2*Math.PI*f*i/rate)}}
  tone(0,800,1250,.6);tone(1,320,750,.2);tone(2,350,2300,.8)
  let s=7;for(let i=0,x=0;i<N;i++){s=s*16807%2147483647;const n=s/1073741823-1;data[3*N+i]=.12*(n-x);x=n}
  const m=mouthOfVoice({data,rate}),mean=k=>[0,1,2].map(j=>{let a=0;for(let i=3;i<8;i++)a+=m[(k*10+i)*3+j]/5;return a}),[ah,oo,ee,ss,no]=[0,1,2,3,4].map(mean)
  assert.ok(ah[0]>.4&&ah[0]>1.3*oo[0]&&ah[0]>2*ss[0],'ah opens '+[ah,oo,ee,ss])
  assert.ok(oo[2]>.25&&oo[2]>2*ee[2],'oo rounds');assert.ok(ee[1]>.25&&ee[1]>2*oo[1],'ee spreads')
  assert.ok(no[0]<.02,'silence is shut');assert.equal(mouthOfVoice({data,rate}),m,'read once')
})
test('faces: the mood of the line eases in, eyes reach the speaker before the head, everybody blinks',()=>{
  const f=set(views.find(v=>v.item.id==='ward'));for(const a of f.figures)a.face=makeFace(wardrobe[a.id]||{skin:'#d9a27f'})[0]
  f.beat=f.plan.beats[0];f.beatT=0
  const you=f.figures.find(a=>a.you),mum=f.figures.find(a=>a.id==='mum'),X=a=>a.face.x
  let blinks=new Set(),last=null,jump=0
  for(let i=0;i<900;i++){
    f.frame(f.world,1/60)
    for(const a of f.figures)if(X(a)[8]>.85)blinks.add(a.id)
    if(last)for(let k=0;k<8;k++)jump=max(jump,abs(X(mum)[k]-last[k]));last=[...X(mum)]
    if(i===60)assert.ok(X(mum)[5]>.4,'worry in her brows')
  }
  assert.equal(blinks.size,f.figures.length);assert.ok(jump<.25,'eased '+jump)
  // Somebody else starts to speak.
  f.beat=f.plan.beats[1];f.beatT=0;const g=you.act.gaze.yaw;let eyes=0
  for(let i=0;i<5;i++)f.frame(f.world,1/60);eyes=X(you)[10]
  const moved=abs(you.act.gaze.yaw-g);for(let i=0;i<120;i++)f.frame(f.world,1/60);const all=abs(you.act.gaze.yaw-g)
  assert.ok(all>.3&&moved<.55*all&&abs(eyes)>.5,[moved,all,eyes].join(' '))
})

const v3=(x,y,z)=>new T.Vector3(x,y,z),item=v=>v.item.after.good
// Play one staged scene to line n and t seconds into it; `each` sees every frame.
const play=(id,upto,t,each=()=>{},skip=false)=>{
  const [item,tier='']=id.split(':'),f=set(views.find(v=>v.item.id===item&&v.tier===tier));f.who=n=>f.figures.find(a=>a.id===n)
  for(const [n,b] of f.plan.beats.slice(0,upto+1).entries()){f.beat=b;f.beatT=0;const T=n<upto?skip?.4:b.dur:t;for(let i=0;i<T*30;i++){f.frame(f.world,1/30);each(f,n,i)}}
  return f
}
const hip=a=>a.rider.hips.y,apart=(a,b)=>hypot(a.rider.root.position.x-b.rider.root.position.x,a.rider.root.position.z-b.rider.root.position.z)
const near=at=>(a,o)=>min(...a.rider.parts.flatMap(p=>o.rider.parts.map(q=>a.rider.spinGroup.localToWorld(p.glove.position.clone()).distanceTo(o.rider.spinGroup.localToWorld(at(q).clone())))))
const onShoulder=near(q=>q.shoulder),onHand=near(q=>q.glove.position)
test('every staged line and person is in the script, and the words themselves are untouched',()=>{
  for(const key in stagings){
    const v=views.find(v=>f2(v)===key);assert.ok(v,key)
    for(const words in stagings[key]){
      const l=v.lines.find(l=>l[1].includes(words));assert.ok(l,key+': '+words)
      for(const who in stagings[key][words]){
        assert.ok(who==='you'||v.lines.some(l=>l[0]===who),key+' '+who)
        for(const m of stagings[key][words][who])if(typeof m.at==='string')assert.ok(l[1].includes(m.at),key+': '+m.at)
      }
    }
  }
})
const f2=v=>v.item.id+(v.tier?':'+v.tier:v.stage==='brief'?'':v.stage==='fail'?':fail':':pick'+v.pick)
test('the big moments happen, also when somebody taps through them',()=>{
  // The hospital: down at the wheel, and up again.
  let f=play('ward',1,3.4),dad=f.who('dad');assert.ok(hip(dad)<.6,'at the wheel');for(const p of dad.rider.parts){const w=dad.rider.spinGroup.localToWorld(p.glove.position.clone());assert.ok(hypot(w.x-f.lay.home.x-.94,w.y-f.lay.floor-.15,w.z+f.lay.home.d+.93)<.22,'hands on it')}
  f=play('ward',3,1);assert.ok(hip(f.who('dad'))>1,'up again')
  for(const skip of [false,true]){
    // Beside you on the bed, then his hand on yours.
    f=play('knee',4,skip?4.5:2.2,undefined,skip);dad=f.who('dad');assert.ok(abs(hip(dad)-.63)<.05,'sat down');assert.ok(apart(dad,f.who('you'))<.8)
    if(!skip)assert.ok(onHand(dad,f.who('you'))<.09,'his hand on yours '+onHand(dad,f.who('you')))
    // The kitchen: round the table.
    f=play('kitchen',4,skip?7:1.5,undefined,skip);assert.ok(apart(f.who('mum'),f.who('you'))<.8,'she stands by you');assert.ok(onShoulder(f.who('mum'),f.who('you'))<.22)
    // The barn: in the snow, up, a hand.
    f=play('barn:good',3,3.5,undefined,skip);assert.ok(hip(f.who('dad'))<.3,'sat in the snow')
    f=play('barn:good',6,skip?6:2.6,undefined,skip);assert.ok(hip(f.who('dad'))>1)
    // The Games.
    f=play('games:good',2,1,undefined,skip);assert.ok(skip||hip(f.who('lena'))<.3,'she did sit down')
  }
  let up=0;play('games:good',0,2.6,f=>{const y=f.who('you'),b=y.rider;for(const p of b.parts)up=max(up,p.glove.position.y-p.shoulder.y)});assert.ok(up>.12,'a fist in the air '+up)
  for(const [id,n,t,who] of [['games:good',5,4.4,'mum'],['end',6,4.8,'dad']]){
    f=play(id,n,t);const a=f.who(who),y=f.who('you');assert.ok(apart(a,y)<.46,who+' '+apart(a,y))
    for(const [p,o] of [[a,y],[y,a]])for(const h of p.rider.parts){const b=o.rider.body,q=o.rider.spinGroup.worldToLocal(p.rider.spinGroup.localToWorld(h.glove.position.clone())).sub(b.position).applyQuaternion(b.quaternion.clone().invert());assert.ok(q.z>.05,p.id+' has a hand on the back of '+o.id+' '+q.z.toFixed(2))}
  }
})
test('whoever walks does not slide: one foot is always down where it was',()=>{
  for(const id of ['ward','kitchen','games:good','end','face:good']){
    const last=new Map();let slid=0,walked=0
    play(id,(id==='end'?6:stagings[id]['He’s walking down']?5:4),4,f=>{for(const a of f.figures){
      const root=a.rider.root;root.updateMatrixWorld(true);const feet=a.rider.parts.map(p=>a.rider.spinGroup.localToWorld(p.base.position.clone())),o=last.get(a.id);last.set(a.id,feet)
      if(o&&a.act.path){walked++;if(min(...feet.map((w,i)=>hypot(w.x-o[i].x,w.z-o[i].z)))*30>.45)slid++}
    }})
    assert.ok(walked>20&&slid<walked*.12,[id,slid,walked].join(' '))
  }
})
test('in the net: on the back with the feet on the snow, him kneeling at your side, one hand and then the other, Lena on the far side',()=>{
  const world=(a,p)=>a.rider.spinGroup.localToWorld(p.clone()),hands=(a,o)=>min(...a.rider.parts.flatMap(p=>o.rider.parts.map(q=>world(a,p.glove.position).distanceTo(world(o,q.glove.position)))))
  for(const line of [0,1]){
    const v=views.find(v=>v.item.id==='lumiere'&&v.tier==='good'),f=set({...v,lines:item(v).filter(l=>!l[2]||l[2]==='line:'+line).map(l=>l.slice(0,2))}),[you,he,lena]=['you','gerard','lena'].map(n=>f.figures.find(a=>a.id===n)),last=new Map(),held=[]
    for(const [n,b] of f.plan.beats.entries()){
      f.beat=b;f.beatT=0
      for(let i=0;i<max(b.dur,4)*60;i++){
        f.frame(f.world,1/60)
        for(const a of f.figures)for(const [k,p] of a.rider.parts.entries()){
          const w=world(a,p.glove.position),o=last.get(a.id+k);if(o)assert.ok(w.distanceTo(o)*60<4.6,[a.id,n,i,w.distanceTo(o)*60].join(' '));last.set(a.id+k,w)
          assert.ok(p.glove.position.distanceTo(p.shoulder)<.75)
          if(a!==you)for(const u of [0,.35,.7]){const h=world(a,p.glove.position.clone().lerp(p.elbow,u)),q=you.rider.spinGroup.worldToLocal(h);assert.ok(inBody(you,q)>.93,[a.id,'in you',n,i,u,inBody(you,q).toFixed(2)].join(' '))}
        }
        // Nobody sinks into the snow, and nobody floats over it.
        const c=f.world.c,b=you.rider.body,back=b.localToWorld(v3(0,.3,.30));const up=back.y-c.heightAt(back.x,-back.z);assert.ok(up>-.10&&up<(n?.10:.20),'the pack on your back is '+up+' over the snow') // he tries to get up in the first line
        if(n===1)held.push(hands(he,you))
      }
      if(n===0)assert.ok(hip(he)<.6&&apart(he,you)<1,'kneels by you')
      if(n>=3)assert.ok(hip(lena)<.6&&apart(lena,you)<1&&hands(lena,you)<.12,'Lena has your hand '+hands(lena,you))
    }
    // Two spells of hand in hand, with nothing in between.
    const spells=held.map(d=>d<.10).filter((h,i,a)=>h&&!a[i-1]).length;assert.equal(spells,2,'held '+spells+' '+min(...held))
  }
})
test('in the net with reduced motion: you lie, he crouches beside, and nobody walks, kneels or waves',()=>{
  const f=set(views.find(v=>v.item.id==='lumiere'&&v.tier==='good'),true),at=()=>f.figures.flatMap(a=>[...a.rider.root.position.toArray(),...a.rider.body.position.toArray()])
  f.beat=f.plan.beats[0];f.beatT=0;f.frame(f.world,1/30);const was=at()
  for(const b of f.plan.beats){f.beat=b;f.beatT=0;for(let i=0;i<40;i++)f.frame(f.world,1/10)}
  at().forEach((n,i)=>assert.ok(abs(n-was[i])<.02));assert.deepEqual(f.figures.map(a=>a.act.way),f.figures.map(a=>a.m.pose))
})

// How far a leg stands outside the jacket behind the hips, metres: the widest the cloth is at each height and turn, against every point of the thighs.
function hemRoom(r){
  const g=r.full,p=g.attributes.position,gloss=g.attributes.gloss,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,is=(i,v)=>abs(gloss.getX(i)-v)<3e-4,wide=new Map(),v=new T.Vector3(),w=new T.Vector3(),q=[0,1,2].map(()=>new T.Vector3())
  const cell=({x,y,z})=>Math.round(y/.004)*1000+(Math.round(Math.atan2(z,x)/Math.PI*60)+120)%120
  for(let i=0;i<g.index.count;i+=3){
    if(!is(g.index.getX(i),.002))continue
    q.forEach((o,k)=>o.fromBufferAttribute(p,g.index.getX(i+k)))
    const n=Math.ceil(max(q[0].distanceTo(q[1]),q[1].distanceTo(q[2]),q[2].distanceTo(q[0]))/.003)
    for(let a=0;a<=n;a++)for(let b=0;b<=n-a;b++){v.copy(q[0]).multiplyScalar(a/n).addScaledVector(q[1],b/n).addScaledVector(q[2],(n-a-b)/n);const k=cell(v);wide.set(k,max(wide.get(k)??0,hypot(v.x,v.z)))}
  }
  const legs=[],bones=r.figure.skeleton.bones;for(let i=0;i<p.count;i++)if((is(i,.004)||is(i,.005))&&p.getY(i)>.15)legs.push(i)
  return ()=>{
    for(const b of bones)b.updateMatrix()
    const back=bones[r.ids.body].matrix.clone().invert();let out=-9
    for(const i of legs){
      w.set(0,0,0);for(let k=0;k<2;k++)w.addScaledVector(v.fromBufferAttribute(p,i).applyMatrix4(bones[si.getComponent(i,k)].matrix),sw.getComponent(i,k))
      w.applyMatrix4(back);const R=w.y>-.055&&w.y<.2&&w.z>.05&&wide.get(cell(w));if(R)out=max(out,hypot(w.x,w.z)-R)
    }
    return out
  }
}
test('no thigh comes through the sewn jacket behind the hips, whichever leg they stand on',()=>{
  for(const id of ['inspect','coppa','tasman','again','face:good']){
    const [item,tier='']=id.split(':'),f=set(views.find(v=>v.item.id===item&&v.tier===tier)),room=f.figures.filter(a=>a.m.pose!=='sit'&&a.m.pose!=='down').map(a=>[a.id,hemRoom(a.rider)])
    for(const b of f.plan.beats){f.beat=b;f.beatT=0;for(let i=0;i<30;i++){f.frame(f.world,.1);if(i%6===0)for(const [who,out] of room){const d=out();assert.ok(d<.001,`${id} ${who} ${(d*1000).toFixed(1)} mm`)}}}
  }
})
test('no finger goes through the owner\'s other sleeve or body, or into a table, indoors and out',()=>{
  const w=new T.Vector3(),q=new T.Vector3()
  for(const id of ['knee','school','ward','kitchen','line','pick']){
    const f=set(views.find(v=>v.item.id===id&&!v.tier&&v.pick<0))
    const mine=new Map(f.figures.map(a=>[a,a.rider.ids.hand.map(bone=>{const g=a.rider.full,o=[];for(let i=0;i<g.attributes.position.count;i++)if(g.attributes.skinIndex.getX(i)===bone&&g.attributes.position.getY(i)<.03)o.push(i);return o})]))
    for(const b of f.plan.beats){f.beat=b;f.beatT=0;for(let n=0;n<40;n++){
      f.frame(f.world,.1);if(n%8)continue
      for(const a of f.figures){
        a.rider.root.updateMatrixWorld(true);if(a.m.pose==='down')continue
        a.rider.parts.forEach((p,k)=>{
          const other=a.rider.parts[1-k],down=other.glove.position.clone().sub(other.elbow),l=down.length();down.divideScalar(l)
          for(const i of mine.get(a)[k]){
            w.fromBufferAttribute(a.rider.full.attributes.position,i).applyMatrix4(p.glove.matrixWorld);a.rider.spinGroup.worldToLocal(q.copy(w))
            const u=q.clone().sub(other.elbow).dot(down);if(u>0&&u<l-.085)assert.ok(q.distanceTo(other.elbow.clone().addScaledVector(down,u))>.040,id+' '+a.id+' through the other sleeve')
            assert.ok(inBody(a,q)>.80,id+' '+a.id+' in their own body '+inBody(a,q))
            for(const s of f.acting.solid)if(a.act.way!=='squat'&&abs(w.x-s.x)<s.hx-.03&&abs(-w.z-s.d)<s.hd-.03&&w.y>s.top-.3)assert.ok(w.y>s.top-.02,id+' '+a.id+' in the furniture')
          }
        })
      }
    }}
  }
})
