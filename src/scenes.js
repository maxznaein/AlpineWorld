// Who stands where when the story talks. Every conversation in Fall Line is
// staged from the item itself (who speaks, which part, which mountain, the
// stage of the job) and a few scenes are blocked by hand below. Pure: no
// three.js here, so node tests can stage the whole script. cutscene.js
// turns a plan into figures, shots and captions.
import {people,labels,script,soFar} from './saga.js'
import {mountains,clamp} from './trails.js'
import {crowdSpots} from './scenery.js'
import {cable} from './chairlift.js'
import {contact} from './solids.js'

// How each person dresses: palette slots of rider.js (jacket, pants, helmet,
// goggles, deck, pack), what is on the head, hair, skin, the colour of their
// name on the caption, height against an adult, and what they carry.
const L=(jacket,pants,helmet,goggles,deck,pack,more)=>({look:{jacket,pants,helmet,goggles,deck,pack},...more})
export const wardrobe=Object.freeze({
  dad:L(3,0,0,4,3,5,{face:{wide:1.03,jaw:1.1,nose:1.14,age:.85,hollow:.6,cheek:.9,brow:1.1,hook:.5,fem:0},hat:'#c8c1b2',hair:'#8d877d',skin:'#d39b78',tint:'#8fe0b0',size:1,moustache:true}),
  mum:L(5,0,1,2,5,5,{face:{wide:.99,jaw:.99,nose:.90,age:.38,cheek:1.15,plump:.60,fem:1},hair:'#3b2a20',tail:2,skin:'#e2ad8b',tint:'#d7b3ff',size:.94}),
  lena:L(1,0,0,1,2,0,{face:{wide:.97,jaw:.95,nose:.84,cheek:1.3,plump:.65,snub:.9,tilt:1.5,freckle:.8,fem:1},hair:'#d9b66a',tail:true,skin:'#e9b896',tint:'#b7a6ff',size:.97,carry:'board'}),
  hannes:L(7,2,4,0,1,5,{face:{wide:1.05,jaw:1.2,nose:1.24,age:1,stubble:.8,brow:1.4,hook:1,fem:0},hat:'#39424d',hair:'#6b6158',skin:'#c98f6c',tint:'#b9c4d0',size:1.02,moustache:true}),
  ilaria:L(6,5,5,3,4,5,{face:{wide:.95,jaw:.94,nose:.98,cheek:1.1,hook:.5,tilt:1,fem:1},hair:'#2a1d17',tail:true,skin:'#d9a27f',tint:'#8fe4cd',size:.93}),
  margit:L(7,2,3,0,5,5,{face:{wide:1.01,jaw:1.04,nose:1.02,age:1,plump:.5,fem:1},hair:'#b9b4ad',tail:1,skin:'#e0aa88',tint:'#f2b36b',size:.95}),
  davide:L(2,0,1,5,1,1,{face:{wide:.98,jaw:1.08,nose:1.1,age:.2,stubble:.9,brow:1.2,hook:.8,fem:0},hair:'#2b2220',skin:'#c48a63',tint:'#ff9d8a',size:1,cross:true}),
  gamper:L(6,0,4,5,1,5,{face:{wide:1.03,jaw:.98,nose:.92,age:.08,plump:.7,brow:.55,snub:.7,cheek:1.1,fem:.15},hair:'#6d4a2b',skin:'#e7b08e',tint:'#ffc46b',size:.99}),
  gerard:L(7,0,2,0,2,1,{face:{wide:.97,jaw:1.12,nose:1.22,age:.65,stubble:.6,hollow:1,brow:1.5,hook:1.1,chin:1.6,fem:0},hair:'#4a4440',skin:'#c99272',tint:'#7cc7ff',size:1.01,moustache:true,carry:'shovel',cross:true}),
  marta:L(4,4,1,2,3,5,{face:{wide:.98,jaw:.90,nose:.92,plump:.3,snub:.4,cheek:1.2,fem:1},hair:'#141010',tail:true,skin:'#c98d68',tint:'#e6f56a',size:.92}),
  pip:L(6,3,3,1,0,4,{face:{wide:1.02,jaw:.92,nose:.84,snub:1,plump:.5,freckle:1,brow:.6,fem:.3},hat:'#2f6b4f',hair:'#c2753f',skin:'#f0c2a2',tint:'#9ee6ff',size:.95}),
  morag:L(3,2,3,0,3,5,{face:{wide:1,jaw:.98,nose:.94,age:.2,snub:.5,freckle:1,cheek:1.2,fem:1},hat:'#7a2b3a',hair:'#a3532c',skin:'#efbea0',tint:'#9fd0ff',size:.94}),
  kenji:L(7,2,0,3,5,2,{face:{wide:1.03,jaw:.99,nose:.88,age:.15,brow:.6,cheek:1.3,fem:.1},hair:'#161412',skin:'#d6a27c',tint:'#f6a6c8',size:.98}),
  dana:L(2,0,1,0,2,1,{face:{wide:.97,jaw:.98,nose:.98,age:.1,cheek:1.2,fem:.85},hair:'#8a5a33',tail:true,skin:'#b97b55',tint:'#ffd76b',size:.96,cross:true}),
  corinne:L(6,0,1,4,5,5,{face:{wide:.94,jaw:.93,nose:1.02,age:.5,hollow:.7,cheek:1.3,hook:.3,fem:1},hair:'#1d1714',tail:2,skin:'#e8b493',tint:'#e8edf2',size:.95})
})
// A speaker nobody has dressed (a line added later) still gets a steady look of their own.
const hash=s=>[...String(s)].reduce((h,ch)=>Math.imul(h^ch.charCodeAt(0),16777619)>>>0,2166136261)
export function dress(id){
  if(wardrobe[id])return wardrobe[id]
  const h=hash(id),pick=(n,k)=>(h>>>k)%n
  return {look:{jacket:pick(8,0),pants:pick(6,3),helmet:pick(6,6),goggles:pick(6,9),deck:pick(6,12),pack:pick(6,15)},
    hair:['#2a1d17','#6d4a2b','#b9b4ad','#c2753f'][pick(4,18)],skin:['#e2ad8b','#c98d68','#efbea0','#b97b55'][pick(4,20)],
    tint:['#9fd0ff','#ffc46b','#8fe4cd','#f6a6c8'][pick(4,22)],size:.96}
}
export const nameOf=id=>id==='you'?'You':(people[id]?.[0]||String(id).replace(/^./,c=>c.toUpperCase())).split(' ')[0]
// The rider grows up over the story: the childhood jobs carry their own size.
export const sizeAt=(age,small)=>small||(age<=6?.6:age<=7?.66:age<=8?.72:age<=13?.88:age<=15?.95:1)

// A face chip for the caption: flat shapes, drawn in code like icons.js.
export function portrait(id,size=40,bare=false){
  const w=dress(id),pal=palette,hat=w.hat,helmet=pal.helmet[w.look.helmet]||'#1c2634',lens=pal.goggles[w.look.goggles]||'#c3d7ef'
  // Indoors: their own hair, no helmet, hat or goggles.
  const top=bare?`<path d="M10.6 21Q9 8.5 20 8.5Q31 8.5 29.4 21Q28.5 15.5 24 14.5Q17 15.5 14 14.5Q11.5 16 10.6 21Z" fill="${w.hair}"/>`:hat?`<path d="M9 19Q9 6 20 6Q31 6 31 19Z" fill="${hat}"/><rect x="8" y="16" width="24" height="5" rx="2.5" fill="${hat}" opacity=".85"/><circle cx="20" cy="5" r="3.2" fill="${hat}"/>`:
    `<path d="M8.5 20Q8.5 6.5 20 6.5Q31.5 6.5 31.5 20L28 21Q27 12 20 12Q13 12 12 21Z" fill="${helmet}"/>`
  const eyes=hat||bare?`<circle cx="16.3" cy="21.5" r="1.3" fill="#1b2430"/><circle cx="23.7" cy="21.5" r="1.3" fill="#1b2430"/>`:
    `<rect x="11" y="16.5" width="18" height="6.5" rx="3.2" fill="#1b2430"/><rect x="12.4" y="17.6" width="15.2" height="4.3" rx="2.1" fill="${lens}"/>`
  return `<svg class="chip" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="${w.tint}"/>`+
    `<path d="M5 40Q6 30 20 30Q34 30 35 40Z" fill="${pal.jacket[w.look.jacket]||'#243040'}"/>`+
    (w.tail?`<path d="M28 18Q35 24 31 32Q29 27 27 24Z" fill="${w.hair}"/>`:'')+
    `<ellipse cx="20" cy="21" rx="8.6" ry="9.6" fill="${w.skin}"/><path d="M11.5 19Q11 13 20 12.5Q29 13 28.5 19L26 16.5Q20 15 14 16.5Z" fill="${w.hair}"/>`+
    top+eyes+(w.moustache?`<path d="M16 26.2Q20 24.6 24 26.2Q20 27.4 16 26.2Z" fill="${w.hair}"/>`:`<path d="M17.4 26.6Q20 27.9 22.6 26.6" stroke="#8a4a3c" stroke-width="1.1" fill="none" stroke-linecap="round"/>`)+`</svg>`
}
// The rider.js palette, by slot, for the chips (kept here so this file needs no three.js).
const palette={jacket:['#ff5016','#209cde','#ee2440','#037567','#c3ed19','#763ebc','#eeeae7','#243040'],
  helmet:['#1c2634','#f2f5f3','#fe4816','#006cb1','#e4fb2e','#ed6997'],goggles:['#ff8513','#007bfb','#ee4cfa','#1be6cf','#c3d7ef','#ff2c25']}

// Where a scene stands. Spots are places every run has: the start, the
// finish area, the bottom station of the chair, the ticket hut, the bench
// past the finish, a point on the run (the hay barn, the Verrou) and the
// fence beside it. A place with a fourth word is a room (indoors.js), built
// over whatever mountain is loaded.
const indoor=[[/ticket office/i,'hut',0,'office'],[/kitchen/i,'hut',0,'kitchen'],[/hospital|room \d/i,'bench',undefined,'ward'],[/hotel/i,'hut',undefined,'hotel'],[/van/i,'queue',undefined,'van'],[/board room|village hall/i,'hut',0]]
const named=when=>{
  const i=mountains.findIndex(m=>new RegExp('·\\s*'+m.name+'\\b').test(when||''))
  return i<0?null:i
}
// The mountain a conversation belongs to: its own job, a place in its
// heading, or the job just before it in the story.
export function whereOf(item){
  if(item.type==='job')return {n:item.n,r:item.r,mode:item.mode,day:item.day||''}
  const room=indoor.find(([re])=>re.test(item.when||''))
  let n=named(item.when)??(room&&room[2]!==undefined?room[2]:null)
  if(n==null){
    const at=script.findIndex(i=>i.id===item.id)
    for(let k=at-1;k>=0;k--)if(script[k].type==='job'){n=script[k].n;break}
  }
  return {n:n??0,r:null,mode:'free',day:''}
}

// Hand-made blocking for the scenes that carry the story. Keys are item ids,
// with ":fail", ":ok", ":good" or ":pick0" for what is said after a run or a
// decision. A shot map names lines by a few words of their text, so a line
// can move without breaking it. Cast entries set a pose, another spot (a
// voice down the hill), or "voice" for someone heard and not seen. `boots`: skis off, so people can walk (story-acting.js).
export const overrides=Object.freeze({
  // The first morning on snow: Dad down on one knee at the bottom of the lift.
  road:{spot:'queue',cast:{dad:{pose:'crouch',near:true}},
    shots:{'Boots on':'wide','Button lift up':'piste','only turn properly':'ots','If it gets fast':'close','hands where you':'two','two coffees':'close'}},
  // Lena tells it at the finish of La Face: the empty corner while she talks.
  'face:ok':{spot:'finish',boots:true,shots:{'I was at Lumière':'close','second split':'empty','That’s what I saw':'ots'}},
  'face:good':{spot:'finish',boots:true,shots:{'I was at Lumière':'close','second split':'empty','That’s what I saw':'ots'}},
  // Arriving at the club: Lena with her clipboard at the top of Falcon Ridge,
  // the other thirteens behind her, Dad off to one side.
  club:{spot:'top',extras:2,cast:{dad:{apart:true}},
    shots:{'You’re Rainer’s':'wide','doesn’t get you anything':'ots','Slalom, Falcon Ridge':'piste','further forward':'two'}},
  // First sight of Lumière: the whole face before anybody speaks.
  inspect:{spot:'top',vista:true,
    shots:{'I saw the list':'close','Inspection is slow':'ots','below the Verrou':'piste','Count the gates':'two','minus four':'close'}},
  'inspect:good':{spot:'run',at:.66,
    shots:{'Stand here':'lip','bib seven':'close','straight off the lip':'lip','forty minutes':'close','shave the lip':'two'}},
  // In the net below the Verrou. Gérard down beside you, Lena and the sled.
  'lumiere:good':{spot:'net',at:.62,boots:true,props:['sled'],cast:{you:{pose:'down'},gerard:{pose:'crouch',near:true}},
    shots:{'Don’t move':'down','in the net':'up','a metre right':'close','on the blue':'close','It’s the knee':'two'}},
  ward:{cast:{you:{pose:'sit'},lena:{voice:'off'}},shots:{'I’ve seen the scan':'wide','wheel on this bed':'two','Zip tie':'two','Fourteenth':'ots','your bag from the hotel':'two','Eighty of them':'close'}},
  knee:{cast:{you:{pose:'sit'}}},
  kitchen:{cast:{you:{pose:'sit'},mum:{pose:'sit'}}},
  school:{cast:{you:{pose:'sit'},mum:{pose:'sit'}}},
  // The team garage: you on the step of the van.
  test:{cast:{you:{pose:'sit'}}},'test:pick0':{cast:{you:{pose:'sit'}}},'test:pick1':{cast:{you:{pose:'sit'}}},
  // The first day back: the same lift, the same man, the same words.
  barn:{spot:'queue',shots:{'One green run':'wide','waxed everything':'two','Shop’s quiet':'close','I go first':'ots','Hands':'close'}},
  // At the barn the skis come off: he sits down in the snow to tell it.
  'barn:ok':{boots:true},'barn:good':{boots:true},
  // The start gate at the Games. Gérard is down at the Verrou fence, with Dad.
  games:{spot:'top',cast:{gerard:{spot:'run',at:.64,with:'dad'},dad:{spot:'run',at:.64,silent:true}},
    shots:{'Bib eleven':'wide','nothing to tell you':'close','beside me at the fence':'away'}},
  'games:good':{spot:'finish',boots:true,cast:{gerard:{voice:'radio'}},
    shots:{'Green at every split':'wide','going to sit down':'close','Three hundredths':'two','started the watch':'listen','walking down':'close'}},
  down:{spot:'finish',boots:true,shots:{'stopped twice':'wide','come round that corner':'close','stop the watch':'two'}},
  // What it opens: home, the sign at the bottom of the lift, the road.
  end:{spot:'queue',boots:true,load:{n:0,r:4,mode:'free',day:'3-0'},
    shots:{'Hannes watched':'wide','sign going up':'close','doesn’t need two names':'ots','The medal':'two','Eighty-eight':'close','as far as the barn':'piste'}}
})

// The words of one view: the lines being said now, with what kind each is.
export function keyOf(v){
  const it=v.item
  return it.id+(v.stage==='brief'?'':':'+(v.stage==='fail'?'fail':it.type==='choice'?'pick'+v.pick:v.tier||'after'))
}
const runWords=/\bgates?\b|\brun\b|piste|road|barn|lip\b|Verrou|compression|course|corner|\btrees\b|\btow\b|lane|split|tracks|ruts|\broll\b|slope|the steep/i
const dur=text=>clamp(1.8+text.length*.055,2.6,9)
const spotFor=(v,it,place)=>{
  if(it.type==='job'){
    if(v.stage!=='debrief')return it.work==='groom'?'groomer':'top'
    return it.crash?'net':it.until?'run':'finish'
  }
  return indoor.find(([re])=>re.test(it.when||''))?.[1]||'finish'
}
// Decide whether this view plays as a scene or as the text panel.
export function choose(v,{prefs={},session=false,held=false,again=false,seen=new Set()}={}){
  if(held||session||v?.book!=='saga'||prefs.scenes===false||prefs.calm)return 'text'
  if(!v.lines?.length)return 'text'
  if(!again&&seen.has(keyOf(v)))return 'text'
  return 'scene'
}

// Stage a view: place, cast, blocking hints and the shot for every line.
// `loaded` is the run the world has now ({n,r}); `detail` is the graphics
// level (0 lite: two figures and plain cuts).
export function stage(v,{loaded=null,detail=1}={}){
  const it=v.item,lines=v.lines||[]
  if(!it||!lines.length)return null
  const key=keyOf(v),o=overrides[key]||(v.stage==='debrief'&&it.type==='job'?overrides[it.id+':after']:null)||{}
  const place={...whereOf(it),spot:o.spot||spotFor(v,it),at:o.at??(it.crash||it.until||.5)}
  let need=null
  if(o.load)Object.assign(place,o.load)
  const room=it.type!=='job'&&!o.load&&indoor.find(([re])=>re.test(it.when||''))?.[3]
  if(room)place.room=room
  const here=room||loaded&&loaded.n===place.n&&(place.r==null||loaded.r===place.r)
  // A job's run is loaded before its brief, since the job loads it next anyway.
  if(!here){
    if(it.type==='job'&&v.stage==='brief'||o.load)need={n:place.n,r:place.r??4,mode:place.mode,day:place.day}
    else return {key,id:it.id,fallback:'elsewhere'}
  }
  if(place.r==null)place.r=loaded?.r??4
  const you=sizeAt(it.age??20,it.small)
  // Speakers in the order they first talk; the ones with most to say are seen.
  const said=new Map()
  for(const [who] of lines)if(who!=='note'&&who!=='text')said.set(who,(said.get(who)||0)+1)
  const most=detail<1?1:3
  const marked=Object.entries(o.cast||{})
  const hidden=new Set(marked.filter(([,c])=>c.voice).map(([id])=>id))
  const ranked=[...said.keys()].filter(id=>!hidden.has(id)&&id!=='you').sort((a,b)=>said.get(b)-said.get(a))
  // Hand-blocked people who stand elsewhere and never speak here still appear.
  const extraIds=marked.filter(([id,c])=>c.silent&&!said.has(id)).map(([id])=>id)
  const seen=new Set([...ranked.slice(0,most),...(detail<1?[]:extraIds)])
  const cast=[{id:'you',name:'You',you:true,size:you,pose:o.cast?.you?.pose||'stand',slot:0}]
  for(const id of [...said.keys(),...extraIds])if(seen.has(id)){
    const w=dress(id),c=o.cast?.[id]||{}
    // A grown-up talking to a small child gets down to their height.
    const pose=c.pose||(you<.8&&cast.length===1&&w.size>=.9&&id!=='gamper'?'crouch':'stand')
    cast.push({id,name:nameOf(id),tint:w.tint,look:w.look,size:id==='gamper'&&you<1?you:w.size,pose,spot:c.spot||null,at:c.at??null,
      apart:!!c.apart,near:!!c.near||pose==='crouch',slot:cast.length})
  }
  // Nobody of the club stands about on a lite device.
  const extras=detail<1?0:o.extras||0
  const voices=new Map(marked.filter(([,c])=>c.voice).map(([id,c])=>[id,c.voice]))
  const on=id=>cast.find(c=>c.id===id)
  let inserts=0,last=null
  const beats=lines.map(([who,text],i)=>{
    const kind=who==='note'?'note':who==='text'?'text':on(who)?'say':'voice'
    // A first sight of a place is the place before anybody's face.
    let shot=i===0&&o.vista?'vista':Object.entries(o.shots||{}).find(([k])=>text.includes(k))?.[1]
    if(!shot){
      if(i===0)shot=o.vista?'vista':'wide'
      else if(kind!=='say')shot=kind==='voice'?'listen':'card'
      else if(!inserts&&it.type==='job'&&runWords.test(text)&&i>1){shot='piste';inserts++}
      else if(who===last)shot=i%2?'two':'close'
      else shot=i%3===1?'ots':'close'
    }
    if(room&&['piste','lip','empty','vista'].includes(shot))shot='close'
    // Lite: two set-ups and nothing that travels.
    if(detail<1&&!['wide','card','listen'].includes(shot))shot=kind==='say'?'close':'card'
    if(kind==='say'&&['listen','card'].includes(shot)&&!on(who))shot='listen'
    const to=kind==='say'&&last&&last!==who&&on(last)&&text.length<60?last:'you'
    const beat={who,name:kind==='note'?labels.note:kind==='text'?labels.text:nameOf(who),text,kind,shot,to,dur:dur(text),move:detail>0}
    if(kind==='text'){const m=/^([^:]{1,20}):\s*(.*)$/.exec(text);if(m){beat.from=m[1];beat.text=m[2]}}
    if(kind==='voice')beat.tag=voices.get(who)||'off'
    // Who somebody is, the first time they speak in a scene.
    if((kind==='say'||kind==='voice')&&!lines.slice(0,i).some(l=>l[0]===who))beat.role=people[who]?.[1]
    if(who!=='note'&&who!=='text')last=who
    return beat
  })
  const first=script.find(i=>i.part===it.part)===it
  return {key,id:it.id,title:it.title,when:it.when,open:v.stage==='debrief'||v.stage==='fail'?null:{role:v.role||'',soFar:first?soFar[it.part-1]:''},place,need,cast,extras,boots:!!o.boots,props:detail<1?[]:o.props||[],beats,detail,
    length:beats.reduce((s,b)=>s+b.dur,0)}
}

// Marks on the snow for a plan on a course: an anchor for the spot, the
// flattest free ground near it, and a loose half ring of people facing in.
// Course coordinates (x across, d downhill). `view` is the way the wide
// camera looks. Heading follows rider.js: 0 faces downhill.
export const heading=(fx,fd)=>Math.atan2(-fx,fd)
export function anchor(c,spot,at=.5){
  const {spots,hut,bench,sign}=crowdSpots(c),low=cable(c).nodes.at(-1)
  const len=c.length,side=(d,k)=>c.center(d)+k*c.half(d),edge=(d,s)=>c.center(d)+s*(c.half(d)-2.6)
  // The lift, its hut and the parked groomer stand in the trees beside the
  // piste: people wait on the open snow in front of them.
  const by=(x,d)=>Math.sign(x-c.center(d))||1
  switch(spot){
    case 'top':{const s=by(sign.x,sign.d),d=13;return {x:side(d,s*.55),d,view:[s*.5,1],avoid:spots}}
    case 'finish':{const d=len+7;return {x:side(d,.38),d,view:[-.2,-1],avoid:spots}}
    case 'queue':{const d=-low.z+2,s=by(low.x,d);return {x:edge(d,s),d,view:[s,-.25],avoid:[...spots,hut]}}
    case 'groomer':{const g=spots.find(s=>s.kind==='groomer'),s=by(g.x,g.d);return {x:edge(g.d,s),d:g.d,view:[s,-.3],avoid:spots}}
    case 'hut':{const s=by(hut.x,hut.d);return {x:edge(hut.d,s),d:hut.d,view:[s,.1],avoid:[...spots,hut]}}
    case 'bench':return {x:bench.x-1.6,d:bench.d,view:[1,.15],avoid:spots,bench}
    case 'net':{const d=len*at;return {x:side(d,.82),d,view:[-.55,-1],avoid:[],edge:true}}
    default:{const d=len*at;return {x:side(d,.6),d,view:[-.35,-1],avoid:[]}}
  }
}
// Open snow: the piste, and the wide finish area where no trees are planted (forest.js).
export function open(c,x,d,margin=1){
  if((c.trees||[]).some(t=>Math.abs(t.d-d)<2.5&&Math.abs(t.x-x)<2.5))return false
  const room=d>c.length-50&&d<c.length+44?11:d<30?2:1.6
  return Math.abs(x-c.center(Math.max(0,d)))<c.half(Math.max(0,d))+room-margin
}
// A mark is wider than its root: allow space for feet, elbows and equipment.
// Use the actual rounded prop shapes when the scene is played in the world;
// pure course callers need not build the scenery. Bench sitting is handled
// separately: that mark is deliberately placed on furniture, not in snow.
export function clearMark(c,x,d,r=.48){
  if(!open(c,x,d,Math.max(.5,r)))return false
  const all=c.solids
  if(!all?.length)return true
  const reach=all.reach
  let i=0,end=all.length
  if(Number.isFinite(reach)){
    while(i<end){const m=(i+end)>>1;if(all[m].d<d-reach-r)i=m+1;else end=m}
  }
  for(;i<all.length;i++){
    const o=all[i]
    if(Number.isFinite(reach)&&o.d>d+reach+r)break
    if(Math.abs(o.d-d)<o.R+r&&Math.abs(o.x-x)<o.R+r&&contact(o,x,d,r))return false
  }
  return true
}
// The way the wide shot looks: the spot's own, or the nearest turn of it
// that keeps the camera and its line of sight out of the trees.
export function aim(c,x,d,view,D){
  for(const turn of [0,25,-25,50,-50,80,-80,115,-115,180]){
    const k=turn*Math.PI/180,vx=view[0]*Math.cos(k)-view[1]*Math.sin(k),vd=view[0]*Math.sin(k)+view[1]*Math.cos(k)
    if([.35,.7,1].every(t=>open(c,x-vx*D*t,d-vd*D*t,1.2)))return [vx,vd]
  }
  return null
}
const norm=(x,d)=>{const l=Math.hypot(x,d)||1;return [x/l,d/l]}
// How steep the ground is under a person and their skis.
export function slope(c,x,d,r=1.2){
  const h=c.heightAt(x,d)
  return Math.max(...[[r,0],[-r,0],[0,r],[0,-r]].map(([u,v])=>Math.abs(c.heightAt(x+u,d+v)-h)/r))
}
// Which way the ground falls: rise per metre across (x) and down the hill (d).
export function grade(c,x,d,e=1){
  return [(c.heightAt(x+e,d)-c.heightAt(x-e,d))/(2*e),(c.heightAt(x,d+e)-c.heightAt(x,d-e))/(2*e)]
}
// The best ground near a spot for a group of radius R. A piste may fall
// steadily (skiers stand across it), but a bank, a lip or a hollow under
// somebody's skis is what shows, so unevenness counts most.
export function settle(c,a,reach=10,R=2){
  if(a.bench)return {x:a.x,d:a.d}
  let best=null
  const ring=[[R,0],[-R,0],[0,R],[0,-R],[.7*R,.7*R],[-.7*R,.7*R],[.7*R,-.7*R],[-.7*R,-.7*R]]
  for(let i=-reach;i<=reach;i+=2)for(let j=-reach;j<=reach;j+=2){
    const x=a.x+i,d=a.d+j,h=c.heightAt(x,d),[gx,gd]=grade(c,x,d,R*.7),fall=Math.hypot(gx,gd)
    if(!clearMark(c,x,d,.65))continue
    const rough=Math.max(...ring.map(([u,v])=>Math.abs(c.heightAt(x+u,d+v)-h-gx*u-gd*v)))
    const crowd=(a.avoid||[]).reduce((s,p)=>s+Math.max(0,R+2.4-Math.hypot(p.x-x,p.d-d)),0)
    const blocked=ring.reduce((n,[u,v])=>n+!clearMark(c,x+u,d+v,.6),0)
    const score=3*rough+.5*fall+6*Math.max(0,fall-.3)+(a.edge?.12:.012)*Math.hypot(i,j)+.5*crowd+.24*blocked
    if(!best||score<best.score)best={x,d,score,rough,fall}
  }
  return best||{x:a.x,d:a.d}
}
// How far the tips and tails of a pair of skis standing here would be from
// the snow, once the figure is tilted to the ground (as far as cutscene.js tilts).
export function lie(c,x,d,yaw,tilt=.2){
  const fx=-Math.sin(yaw),fd=Math.cos(yaw),y=c.heightAt(x,d)
  const pitch=Math.max(-tilt,Math.min(tilt,Math.atan2(c.heightAt(x+fx*.8,d+fd*.8)-c.heightAt(x-fx*.8,d-fd*.8),1.6)))
  return Math.max(...[-.9,.9].map(t=>Math.abs(c.heightAt(x+fx*t,d+fd*t)-y-Math.tan(pitch)*t)))
}
const radius=pose=>pose==='down'?.78:pose==='crouch'?.62:.49
const ski=pose=>pose!=='down'&&pose!=='sit'
// Try the authored position first, then in an expanding pinwheel. Cost
// favours easy sight lines for the head, level skis and the intended mark;
// crowding/scenery always outrank a slightly better stance or face angle.
function place(c,marks,m,x,d,face,reserve=[]){
  const r=radius(m.pose),flat=ski(m.pose)
  const minSpace=k=>r+radius(k.pose)+.27
  let best=null
  const tryAt=(u,v,dist)=>{
    const crowded=marks.some(k=>Math.hypot(k.x-u,k.d-v)<minSpace(k))
    const blocked=!clearMark(c,u,v,r)||reserve.some(p=>Math.hypot(u-p.x,v-p.d)<r+p.r)
    const y=c.heightAt(u,v),faceYaw=face(u,v)
    for(const t of [0,-.22,.22,-.43,.43,-.67,.67]){
      const yaw=faceYaw+t,fx=-Math.sin(yaw),fd=Math.cos(yaw)
      const gap=flat?lie(c,u,v,yaw):0
      const gear=flat&&[-.85,.85].some(s=>{
        const px=u+fx*s,pd=v+fd*s
        return !clearMark(c,px,pd,.26)||marks.some(k=>{
          if(Math.hypot(k.x-px,k.d-pd)<radius(k.pose)+.22)return true
          return ski(k.pose)&&[-.85,.85].some(t=>Math.hypot(k.x-Math.sin(k.yaw)*t-px,k.d+Math.cos(k.yaw)*t-pd)<.32)
        })
      })
      const cost=2.6*gap+dist*.11+Math.abs(t)*.07+(crowded?60:0)+(blocked?80:0)+(gear?20:0)
      if(!best||cost<best.cost)best={id:m.id,x:u,d:v,y,yaw,pose:m.pose,cost}
    }
  }
  tryAt(x,d,0)
  if(best.cost>.13)for(const rr of [.55,1.1,1.7,2.4,3.25,4.1,5.2,6.5]){
    for(let i=0;i<12;i++){
      const a=(i+(rr===.55?0:.5))*Math.PI/6
      tryAt(x+Math.cos(a)*rr,d+Math.sin(a)*rr,rr)
    }
    if(best.cost<.11*(rr+.7))break
  }
  delete best.cost
  return best
}
// Positions and headings for everybody in a plan: a loose half ring on
// the far side of the group from the camera, open toward it. The player
// stands at one end and whoever says most at the other, facing each other;
// the rest fill the middle. On a slope the camera looks along the fall line,
// so the two at the ends face across the hill, skis level, as skiers stand.
// Indoors: metres across and toward the back wall from the middle of the room,
// for the player and then the others, most talkative first.
export const roomSize={w:8,front:3.1,back:2.2,h:2.65}
const places={
  ward:[[0,1.0],[1.62,.62],[-1.62,.62],[-2.5,-.4]],
  kitchen:[[-1,.5],[1,.5],[0,1.45],[2.3,-.3]],
  hotel:[[-.8,.1],[.8,.1],[0,1.05],[1.95,-.6]],
  office:[[-.8,.2],[.85,.2],[.05,1],[2,-.5]],
  van:[[0,.34],[1.4,-.45],[-1.4,-.45],[2.4,-.95]]
}
export function roomBlock(c,plan){
  const d0=60,x0=c.center(d0),floor=c.heightAt(x0,d0)+18,kind=plan.place.room
  const said=id=>plan.beats.filter(b=>b.who===id).length
  // Whoever sits gets a chair before anybody stands.
  const rank=m=>m.you?99:said(m.id)+(m.pose==='sit'?20:0)
  const order=[...plan.cast].sort((p,q)=>rank(q)-rank(p))
  const marks=order.map((m,i)=>{
    const [x,d]=places[kind][i],[tx,td]=i?places[kind][0]:kind==='ward'||kind==='van'?[0,-9]:places[kind][1]
    // Two at the kitchen table face each other; the third looks over it at the room.
    return {id:m.id,x:x0+x,d:d0+d,y:floor,yaw:kind==='kitchen'&&i===2?heading(0,-1):heading(tx-x,td-d),pose:m.pose}
  })
  return {room:kind,floor,home:{x:x0,d:d0},view:[0,1],fall:[0,0],center:{x:x0,d:d0+.3},marks}
}
export function block(c,plan){
  if(plan.place.room)return roomBlock(c,plan)
  const local=plan.cast.filter(m=>!m.spot)
  const n=local.length,R=1.3+.18*n
  const a=anchor(c,plan.place.spot,plan.place.at),home=settle(c,a,a.edge?6:10,R+.9)
  const [gx,gd]=grade(c,home.x,home.d,1.5),fall=Math.hypot(gx,gd)
  let want=norm(...a.view)
  if(fall>.06){const up=[gx/fall,gd/fall],dot=up[0]*want[0]+up[1]*want[1];want=dot>=0?up:[-up[0],-up[1]]}
  const [vx,vd]=aim(c,home.x,home.d,want,7+1.6*n)||aim(c,home.x,home.d,want,5)||want,rx=vd,rd=-vx
  const marks=[]
  const you=local.find(m=>m.you),said=plan.beats?(id=>plan.beats.filter(b=>b.who===id).length):(()=>0)
  const main=local.filter(m=>!m.you).sort((p,q)=>said(q.id)-said(p.id))[0]
  const order=[...(you?[you]:[]),...local.filter(m=>m!==you&&m!==main),...(main?[main]:[])]
  const arcs={1:[0],2:[-80,80],3:[-85,0,85],4:[-100,-35,35,100]}[Math.min(n,4)]||[-100,-50,0,50,100]
  const at=(r,deg)=>{const k=deg*Math.PI/180;return [home.x+r*(Math.cos(k)*vx+Math.sin(k)*rx),home.d+r*(Math.cos(k)*vd+Math.sin(k)*rd)]}
  const down=you?.pose==='down'
  // Facing the middle of the group; on a steep pitch, across it with a turn toward the middle.
  const facing=(x,d,to=home)=>{
    let fx=to.x-x,fd=to.d-d
    if(fall>.2){const ux=-gd/fall,ud=gx/fall,sg=Math.sign(fx*ux+fd*ud)||1,l=Math.hypot(fx,fd)||1;fx=ux*sg+fx/l*.35;fd=ud*sg+fd/l*.35}
    return heading(fx,fd)
  }
  const ry=down?0:R*(you?.size<.8?.9:1),reserved=plan.props?.includes('crutches')?
    [-.5,.5].map(k=>({x:home.x+.58,d:home.d+k,r:.2})):[]
  order.forEach((m,i)=>{
    if(m.pose==='sit'&&a.bench){
      // The seat is about .42 m front-to-back; the seated rig's hips
      // sit .06 m behind its root. Keep them over the seat, not out front.
      marks.push({id:m.id,x:a.bench.x-.04,d:a.bench.d,y:c.heightAt(a.bench.x,a.bench.d),yaw:heading(-1,0),pose:m.pose})
      return
    }
    let deg=arcs[i]??0,r=R
    if(m===you){r=ry;if(down)deg=0}
    else if(m.apart)deg=deg<0?deg-35:deg+35
    // Down on one knee in front of a child, or beside somebody lying in the snow.
    if(m.near&&you){r=down?1.8:Math.max(.42,1.93-ry);deg=down?70:arcs[i]}
    const [x,d]=at(r,deg),ym=marks.find(k=>k.id===you?.id)
    const target=m.near&&ym?ym:home
    const face=m===you&&down?()=>heading(-vx,-vd):(u,v)=>facing(u,v,target)
    marks.push({...place(c,marks,m,x,d,face,reserved),near:m.near&&!!you})
  })
  const cx=marks.reduce((s,k)=>s+k.x,0)/Math.max(1,marks.length),cd=marks.reduce((s,k)=>s+k.d,0)/Math.max(1,marks.length)
  // Somebody blocked at another spot stands there, side by side with whoever they are with.
  for(const m of plan.cast.filter(m=>m.spot)){
    const b=anchor(c,m.spot,m.at??.5),p=settle(c,b,4,1.6),pair=plan.cast.filter(o=>o.spot===m.spot&&o.at===m.at),i=pair.indexOf(m)
    const [ux,ud]=grade(c,p.x,p.d,1.5),f=Math.hypot(ux,ud)||1,k=i-.5*(pair.length-1)
    const x=p.x-ud/f*k*1.5,d=p.d+ux/f*k*1.5
    const face=(u,v)=>heading(-b.view[0]+(p.x-u)*.4,-b.view[1]+(p.d-v)*.4)
    marks.push({...place(c,marks,m,x,d,face),away:true,view:b.view})
  }
  // Extras: the rest of a group, standing behind the one who speaks.
  for(let i=0;i<(plan.extras||0);i++){
    const k=(i-.5*(plan.extras-1))*1.6,x=home.x+vx*(R+1.8)+rx*k,d=home.d+vd*(R+1.8)+rd*k
    marks.push({...place(c,marks,{id:'extra'+i,pose:'stand'},x,d,(u,v)=>facing(u,v)),extra:true})
  }
  const view=aim(c,cx,cd,[vx,vd],7+1.6*n)||[vx,vd]
  return {home,view,fall:[gx,gd],center:{x:cx,d:cd},marks}
}
