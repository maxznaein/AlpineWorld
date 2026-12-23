import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Film,clearSceneRay,sceneView,sceneListener,sceneSubtitles,talkMove} from '../src/cutscene.js'
import {Rider,defaultSkier} from '../src/rider.js'
import {shape} from '../src/solids.js'
import {makeCourse} from '../src/trails.js'
import {block,stage,whereOf} from '../src/scenes.js'
import {script} from '../src/saga.js'

const v=(x,y,z)=>new T.Vector3(x,y,z)
const flat={heightAt:()=>0}
const figure=(id,x,y,z,patch={})=>({id,eye:v(x,y,z),size:1,mark:{x,y:y-1.62,d:-z,yaw:0},m:{id,pose:'stand'},...patch})

test('obstruction checks catch real terrain, structures, a net and a person before framing a face',()=>{
  const camera=v(0,1.7,4),face=figure('dad',0,1.57,0),tree=shape({x:0,d:-2,r:.22,top:8})
  const hill={heightAt:(x,d)=>Math.abs(d+2)<.8&&Math.abs(x)<.65?2.4:0}
  assert.equal(clearSceneRay(flat,camera,face.eye),true)
  assert.equal(clearSceneRay(hill,camera,face.eye),false)
  assert.equal(clearSceneRay(flat,camera,face.eye,[tree]),false)
  const net=shape({x:0,d:-2,hx:1,hz:.05,a:0,top:2.2})
  assert.equal(clearSceneRay(flat,camera,face.eye,[net]),false)
  const second=figure('mum',0,1.70,2)
  assert.equal(clearSceneRay(flat,camera,face.eye,[],[face,second],face),false)
  assert.equal(clearSceneRay(flat,camera,face.eye,[{...tree,top:1}]),true)
  const view=sceneView(hill,camera,[face],[],[face])
  assert.ok(view.angle||view.lift)
  const chosen=camera.clone().sub(face.eye).applyAxisAngle(v(0,1,0),view.angle).add(face.eye)
  chosen.y+=view.lift
  assert.equal(clearSceneRay(hill,chosen,face.eye,[],[face],face),true)
})

test('portrait cards, captions and letterbox bars reserve real screen space for faces',()=>{
  const landscape=sceneSubtitles(1200,700,50,612)
  assert.ok(landscape.bottom>-.80&&landscape.top<.85)
  const portrait=sceneSubtitles(414,820,115,624)
  const note=sceneSubtitles(414,820,115,820,{side:false,top:440})
  assert.ok(portrait.bottom>landscape.bottom&&note.bottom>portrait.bottom)
  assert.ok(note.top-note.bottom>=.24)
  const side=sceneSubtitles(1200,700,44,620,{side:true,left:810})
  assert.ok(side.right<.35)
  assert.equal(side.left,landscape.left)
})

test('a character faces a real companion, never themselves, and gestures are short and asymmetrical',()=>{
  const you=figure('you',1,1.6,0),dad=figure('dad',0,1.7,0),mum=figure('mum',1.5,1.7,0)
  const remote=figure('gerard',1,1.7,60,{away:true}),ally=figure('patrol',0,1.7,60,{away:true})
  const extras=figure('club','0',1.6,0,{extra:true})
  assert.equal(sceneListener(you,you,you,[you,dad,mum]),mum)
  assert.equal(sceneListener(dad,extras,you,[you,dad,mum,extras]),you)
  assert.equal(sceneListener(remote,dad,you,[dad,you,remote,ally]),ally)
  assert.equal(sceneListener(dad,dad,dad,[dad]),null)
  assert.equal(talkMove(0,3),0)
  assert.ok(talkMove(.40,3)>.8)
  assert.ok(talkMove(1.24,3)===0&&talkMove(1.85,3)>.2)
  assert.equal(talkMove(3,3),0)
})

test('all shot families keep finite projections on real courses and never alter the script',()=>{
  const samples=[['road','brief','',0],['club','brief','',0],['inspect','brief','',4],['inspect','debrief','good',4],['face','debrief','ok',5],
    ['lumiere','debrief','good',4],['games','brief','',4],['games','debrief','good',4],['ward','brief','',4]]
  const seen=new Set()
  for(const [id,status,tier] of samples){
    const item=script.find(o=>o.id===id),lines=status==='brief'?item.brief:item.after[tier]
    const w=whereOf(item),n=w.n,r=w.r??4,c=makeCourse(n,r,{},w.mode||'free')
    const plan=stage({book:'saga',item,stage:status,tier,lines},{loaded:{n,r},detail:2})
    const f=new Film();f.lay=block(c,plan);f.plan=plan
    f.figures=f.lay.marks.map(m=>{
      const cast=plan.cast.find(a=>a.id===m.id)||{id:m.id,pose:'stand',size:.9}
      const h=cast.pose==='down'?.32:cast.pose==='sit'?1.01:cast.pose==='crouch'?1.22:1.62
      return {...figure(m.id,m.x,m.y+h*cast.size,-m.d,{m:cast}),mark:m,you:cast.you,away:!!m.away,extra:!!m.extra,size:cast.size}
    })
    f.blockers=[]
    const you=f.figures.find(o=>o.you)
    for(const aspect of [.55,1.6]){
      const camera=new T.PerspectiveCamera(46,aspect,.072,500)
      const orig=JSON.stringify(plan.beats)
      for(const beat of plan.beats){
        seen.add(beat.shot)
        f.beat=beat;f.framing=null;f.transition=undefined;f.beatT=0
        const speaker=f.figures.find(o=>o.id===beat.who),to=sceneListener(speaker,f.figures.find(o=>o.id===beat.to),you,f.figures)
        for(const delta of [0,.12,.34,1.8]){
          f.beatT+=delta
          f.shoot({c,camera},speaker,to,you,delta)
          assert.ok(camera.position.y>=c.heightAt(camera.position.x,-camera.position.z)+.339,plan.key+'/'+beat.shot)
          assert.ok([...camera.position.toArray(),...camera.quaternion.toArray(),camera.fov].every(Number.isFinite))
        }
      }
      assert.equal(JSON.stringify(plan.beats),orig)
    }
  }
  for(const kind of ['close','listen','wide','up','down','two','ots','away','card','piste','vista','empty','lip'])assert.ok(seen.has(kind),kind)
})

test('real rider at a dialogue mark keeps its rooted position while a speaking glove moves',()=>{
  const course=makeCourse(0,4,{},'free'),rider=new Rider(new T.Group(),false,defaultSkier,null),f=new Film()
  const scene=rider.root.parent,r=new Rider(scene,false,defaultSkier,null),world={rider,scene,c:course,
    camera:new T.PerspectiveCamera(45,1.6,.072,500),idle:{},rung:1,time:0,quality:'high',assets:{},
    lift:{update(){}},field:{update(){}},scenery:{update(){}},sky:{update(){}},present(){}}
  const mark={id:'dad',x:course.center(60),d:60,y:0,yaw:0},you={id:'you',x:mark.x+1.66,d:58.83,y:0,yaw:1.2}
  for(const m of [mark,you])m.y=course.heightAt(m.x,m.d)
  f.plan={detail:2,place:{spot:'run'}}
  f.lay={home:mark,view:[0,1]}
  f.ui={next:{classList:{add(){}}}}
  f.beat={who:'dad',kind:'say',to:'you',dur:3,shot:'close',move:false}
  f.t=0;f.beatT=0;f.framing=null;f.transition=undefined;f.blockers=[]
  f.figures=[[mark,r],[you,rider]].map(([m,rider])=>{
    rider.root.position.set(m.x,m.y+.01,-m.d);rider.root.rotation.y=m.yaw
    return {id:m.id,rider,m:{pose:'stand'},mark:m,eye:v(m.x,m.y+1.6,-m.d),st:{board:false},size:1,you:m.id==='you',shift:0}
  })
  const where=r.root.position.clone()
  f.frame(world,0)
  const hands=r.parts.map(p=>p.glove.position.clone())
  for(let i=0;i<8;i++)f.frame(world,.055)
  assert.ok(r.parts.some((p,i)=>p.glove.position.distanceTo(hands[i])>.055))
  assert.deepEqual(r.root.position.toArray(),where.toArray())
  assert.ok(r.parts.every(p=>Number.isFinite(p.elbow.y)))
  r.dispose();rider.dispose()
})

test('the existing bench and rescue poses are held on scene-owned rigs with skis removed',()=>{
  const course=makeCourse(4,2,{},'downhill'),scene=new T.Group()
  const injured=new Rider(scene,false,defaultSkier,null),seated=new Rider(scene,false,defaultSkier,null)
  const f=new Film(),home={x:course.center(70),d:70}
  home.y=course.heightAt(home.x,home.d)
  f.plan={detail:2,place:{spot:'bench'}}
  f.ui={next:{classList:{add(){}}}};f.blockers=[]
  f.lay={home,view:[0,1]};f.t=0;f.beatT=0;f.beat={kind:'say',who:'dad',to:'you',dur:3,shot:'two',move:false}
  f.figures=[[injured,'you','down'],[seated,'dad','sit']].map(([rider,id,pose],i)=>{
    const mark={x:home.x+.9*i,d:home.d-i,y:home.y,yaw:0}
    rider.root.position.set(mark.x,mark.y,-mark.d)
    return {id,rider,m:{pose},mark,st:{board:false,falls:0,yaw:0},shift:0,size:1,eye:v(mark.x,mark.y+1,-mark.d),you:id==='you'}
  })
  const world={c:course,scene,camera:new T.PerspectiveCamera(50,1.6,.072,500),idle:{},time:0,quality:'high',
    lift:{update(){}},field:{update(){}},scenery:{update(){}},sky:{update(){}},present(){}}
  f.frame(world,.08)
  assert.equal(injured.k.crash.phase,'rest')
  assert.ok(injured.k.crash.on>.99&&injured.hips.y<.20,'held low, rather than still crouching high')
  assert.ok(Math.abs(seated.hips.y-.63)<.07,'pelvis seated against the original bench height')
  assert.ok([injured,seated].every(r=>r.parts.every(p=>!p.base.userData.ski.visible)))
  injured.dispose();seated.dispose()
})
