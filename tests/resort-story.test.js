import test from 'node:test'
import assert from 'node:assert/strict'
import {newStory,advanceStory,storyCard,decisions,order,roles,cast,version} from '../workspace/resort-story.js'
import {mountains} from '../src/trails.js'
import {peakCount} from '../src/config.js'

const cost={workshop:80,snow:100,patrol:135}
const wide='Wwwwwwwwwwwwwwwwwwwww'
const six=[wide,wide.replace('W','X'),wide.replace('W','Y'),'Dee','Eli','Fay']
const freeze=v=>{if(v&&typeof v==='object'){Object.freeze(v);Object.values(v).forEach(freeze)}return v}
// What the server does with a card before it reaches the lodge.
function brief(card,revision){
  if(!card)return null
  const label=(v,n)=>typeof v==='string'?v.trim().slice(0,n):''
  const choices=(Array.isArray(card.choices)?card.choices:[]).slice(0,4)
    .filter(c=>typeof c?.id==='string'&&/^[a-zA-Z0-9_-]{1,32}$/.test(c.id)).map(c=>({id:c.id,label:label(c.label,60)}))
  return {title:label(card.title,80),text:label(card.text,500),choices,revision}
}
// A resort that records events in the order the server does: every event
// goes through the reducer with the progress as it stands at that moment,
// inputs frozen, and the checkpoint has to stay small.
function resort({mountain=0,piste=0,crew=['Ana','Ben','Cy'],story=newStory()}={}){
  const p={day:1,opened:0,credits:0,stars:0,counts:Object.fromEntries(roles.map(r=>[r,0])),built:[],today:[],eventId:0,story}
  const s={round:1,r:piste,people:[],running:false,events:[],largest:0}
  const context=()=>({day:p.day,opened:p.opened,credits:p.credits,stars:p.stars,counts:{...p.counts},built:[...p.built],today:[...p.today],round:s.round,mountain,piste:s.r})
  const by=a=>a?{slot:'slot'+crew.indexOf(a),alias:a}:null
  function record(type,actor,fields={}){
    const e={id:++p.eventId,type,at:1e9+p.eventId*1500,day:p.day,round:s.round,n:mountain,r:s.r,by:by(actor),...fields}
    p.story=advanceStory(freeze(p.story),freeze(e),freeze(context()))
    s.largest=Math.max(s.largest,JSON.stringify(p.story).length)
    assert.ok(s.largest<=8192)
    s.events.push(e)
  }
  const g={p,s,context,record,
    raw:()=>storyCard(freeze(p.story),freeze(context())),
    card:()=>brief(g.raw(),p.eventId),
    create(){s.people.push(crew[0]);record('resort_created',crew[0]);crew.slice(1).forEach(g.join);return g},
    join(a){s.people.push(a);record('member_joined',a)},
    leave(a){s.people=s.people.filter(x=>x!==a);record('member_left',a)},
    start(){s.running=true;record('shift_started',s.people[0],{roles:[],seed:7,powder:24})},
    finish(a,role,stars=2){
      const success=stars>0,credits=success?25+10*stars:0
      if(success){p.credits+=credits;p.stars+=stars;p.counts[role]++;if(!p.today.includes(role))p.today.push(role)}
      record('duty_finished',a,{role,success,stars,credits,detail:success?'Done':'Back at the lodge'})
      if(p.today.length>=3&&p.opened<p.day){p.opened++;p.credits+=60;record('piste_opened',null,{bonus:60,roles:[...p.today]})}
    },
    next(){
      record('shift_ended',s.people[0],{served:[...p.today]})
      if(p.opened===p.day){p.day++;p.today=[]}
      s.running=false;s.round++;s.r=(piste+p.day-1)%mountains[0].runs.length
      record('lodge_opened',null)
    },
    build(id){p.credits-=cost[id];p.built.push(id);record('improvement_built',s.people[0],{project:id,cost:cost[id],voters:['slot0']})},
    // The server only records a choice the lead made from the card on show, between shifts.
    choose(id){
      const c=g.card()
      assert.ok(!s.running&&c?.choices.some(x=>x.id===id),'no choice '+id+' on '+c?.title)
      record('story_choice',s.people[0],{choice:id})
    },
    // One shift: every rider takes the next job not yet done today.
    shift(stars=2){
      g.start()
      const open=roles.filter(r=>!p.today.includes(r))
      s.people.forEach((a,i)=>open[i]&&g.finish(a,open[i],typeof stars==='function'?stars(a,open[i]):stars))
      g.next()
      return g.card()
    }}
  return g
}
// Plays to the lodge after `openings` signatures, answering column `col` of
// each question (3 leaves them unanswered). Returns every lodge card seen.
function season(options,col=0,openings=5,each=()=>{}){
  const g=resort(options).create(),cards=[g.card()]
  const see=()=>{const c=g.card();cards.push(c);each(c,g);return c}
  for(let guard=0;g.p.opened<openings&&guard<80;guard++){
    g.shift(typeof col==='object'?col.stars:2);see()
    const ask=g.p.story.ask,pick=typeof col==='object'?col[ask]:decisions[ask]?.[col]
    if(ask&&pick){g.choose(pick);see()}
  }
  return {g,cards}
}
const tidy=c=>{
  assert.ok(c.title&&c.title.length<=80&&c.text&&c.text.length<=500,c.title)
  assert.ok(c.choices.length<=4&&c.choices.every(x=>/^[a-zA-Z0-9_-]{1,32}$/.test(x.id)&&x.label&&x.label.length<=60))
  assert.doesNotMatch(c.title+c.text+c.choices.map(x=>x.label).join(' '),/[{}<>]|undefined|null|NaN|\[object/)
  // A scene cut short by the limit would stop in the middle of a word.
  assert.match(c.text,/[.?”]$/)
}

test('The reducer is pure: inputs are left alone and the same input gives the same checkpoint',()=>{
  const g=resort({crew:six}).create(),seen=[]
  for(let i=0;i<12;i++){
    g.shift((a,r)=>(i+roles.indexOf(r))%4)
    if(g.p.story.ask)g.choose(decisions[g.p.story.ask][i%3])
  }
  let s=newStory()
  assert.deepEqual(newStory(),newStory())
  for(const e of g.s.events){
    const context={day:e.day,opened:Math.max(0,e.day-1),credits:120,stars:9,counts:{rescue:1,crew:1,school:1,scout:0,supplies:2,survey:0},built:['snow'],today:['crew'],round:e.round,mountain:e.n,piste:e.r}
    const before=JSON.stringify([s,e,context])
    const a=advanceStory(freeze(s),freeze(e),freeze(context)),b=advanceStory(s,e,context)
    assert.deepEqual(a,b)
    assert.equal(JSON.stringify([s,e,context]),before)
    assert.notEqual(a,s)
    assert.equal(a.through,e.id)
    assert.deepEqual(storyCard(a,context),storyCard(freeze(a),freeze(context)))
    seen.push(JSON.stringify(a))
    s=a
  }
  assert.ok(new Set(seen).size>20)
  assert.deepEqual(JSON.parse(JSON.stringify(s)),s)
})
test('A retried or out-of-date event changes nothing, so a save conflict tells the same story',()=>{
  const g=resort({mountain:4,crew:six.slice(0,4)}).create()
  for(let i=0;i<7;i++){
    g.shift(i%3+1)
    if(g.p.story.ask)g.choose(decisions[g.p.story.ask][1])
  }
  const context=g.context()
  let once=newStory(),twice=newStory()
  g.s.events.forEach((e,i)=>{
    once=advanceStory(once,e,context)
    twice=advanceStory(advanceStory(twice,e,context),e,context)
    // The whole history up to here, sent again in any order, is ignored.
    for(const old of g.s.events.slice(Math.max(0,i-5),i+1).reverse())twice=advanceStory(twice,old,context)
    assert.deepEqual(twice,once)
  })
  assert.equal(once.through,g.s.events.at(-1).id)
  assert.deepEqual(advanceStory(once,{...g.s.events[3],type:'story_choice',choice:'keys'},context),once)
})
test('Nothing an event, a context or a checkpoint can hold makes the story throw',()=>{
  let seed=20261
  const rnd=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n
  const junk=[undefined,null,0,-1,1.5,NaN,Infinity,'','x','rescue','sell','<b>{L}</b>'.repeat(40),true,false,[],[1,2],{},{alias:5},{alias:'A\u0000<b>{C}'+wide.repeat(9),slot:{}},
    ()=>1,Symbol.iterator,1e21,'__proto__','constructor',['rescue',null],{rescue:-4,crew:'many'}]
  const any=()=>junk[rnd(junk.length)]
  const types=['resort_created','member_joined','member_left','shift_started','joined_shift','duty_finished','piste_opened','shift_ended','lodge_opened','improvement_built','story_choice','comet','',null,7]
  const picks=[...Object.values(decisions).flat(),...roles,'workshop','snow','patrol']
  let s=newStory(),id=0
  for(let i=0;i<6000;i++){
    const context=rnd(5)?{day:any(),opened:rnd(3)?rnd(9):any(),credits:any(),stars:any(),counts:rnd(2)?any():{rescue:rnd(3)},built:any(),today:any(),round:any(),mountain:rnd(4)?rnd(11)-1:any(),piste:rnd(3)?rnd(7):any()}:any()
    const event=rnd(9)?{id:rnd(7)?++id:any(),type:types[rnd(types.length)],by:any(),role:rnd(2)?roles[rnd(6)]:any(),success:rnd(3)?!rnd(3):any(),stars:rnd(2)?rnd(5):any(),
      project:rnd(2)?picks[rnd(picks.length)]:any(),choice:rnd(2)?picks[rnd(picks.length)]:any(),roles:any(),served:any()}:any()
    const from=rnd(40)?s:any()
    let next
    assert.doesNotThrow(()=>{next=advanceStory(from,event,context)})
    assert.equal(next.version,version)
    assert.ok(Number.isSafeInteger(next.through)&&JSON.stringify(next).length<2048)
    let card
    assert.doesNotThrow(()=>{card=storyCard(rnd(30)?next:any(),rnd(6)?context:any())})
    if(card)tidy(brief(card,1))
    s=next
  }
  for(const state of junk)for(const context of junk)assert.doesNotThrow(()=>storyCard(state,context))
  assert.doesNotThrow(()=>advanceStory(Object.create({get through(){throw Error('no')}}),{id:3,type:'lodge_opened'},null))
})
test('Six riders with long nicknames over a long winter keep the checkpoint small and the aliases short',()=>{
  const g=resort({mountain:8,piste:3,crew:six}).create()
  for(let i=0;i<70;i++){
    if(i%9===4){g.leave(six[5]);g.join(six[5])}
    g.shift((a,r)=>(i*7+roles.indexOf(r)*3+a.length)%4)
    const want=['workshop','snow','patrol'].find(k=>!g.p.built.includes(k))
    if(want&&i>6&&g.p.credits>=cost[want])g.build(want)
    if(g.p.story.ask&&i%2)g.choose(decisions[g.p.story.ask][i%3])
  }
  assert.ok(g.s.events.length>600&&g.p.opened>40)
  assert.ok(g.s.largest<1024,'largest checkpoint '+g.s.largest)
  const longest=text=>Math.max(...JSON.stringify(text).split('"').map(x=>x.length))
  assert.ok(longest(g.p.story)<=21)
  assert.equal(g.p.story.through,g.p.eventId)
})
test('Every card on every mountain fits the lodge: 80, 500 and 60 characters, plain text, safe ids',()=>{
  const titles=new Set()
  let cards=0
  for(let mountain=0;mountain<mountains.length;mountain++)for(let piste=0;piste<5;piste++)for(let col=0;col<4;col++)for(const size of [1,2,3,6]){
    const g=resort({mountain,piste,crew:six.slice(0,size)}).create()
    const see=()=>{const raw=g.raw(),c=g.card();assert.deepEqual({...raw,revision:c.revision},c);tidy(c);titles.add(c.title.replace(/^Day \d+ · /,''));cards++}
    see()
    for(let i=0;g.p.opened<10&&i<60;i++){
      g.start();see()
      const open=roles.filter(r=>!g.p.today.includes(r))
      g.s.people.forEach((a,k)=>{if(open[k]){g.finish(a,open[k],(i+k+col)%4);see()}})
      g.next();see()
      const want=['workshop','snow','patrol'].find(k=>!g.p.built.includes(k))
      if(want&&i%3===col%3&&g.p.credits>=cost[want]){g.build(want);see()}
      if(g.p.story.ask&&col<3){g.choose(decisions[g.p.story.ask][col]);see()}
      if(i===4){g.join('Late '+wide);see();g.leave('Late '+wide);see()}
    }
    assert.ok(g.p.opened>=10)
  }
  assert.ok(cards>60000&&titles.size>60)
  // A mountain the story has never heard of still gets a whole card.
  const lost=season({mountain:42,crew:six},1,7)
  lost.cards.forEach(tidy)
  assert.match(lost.cards[0].text,/the mountain/)
})
test('The scene and its question always fit whole, whoever is in it and whatever was answered',()=>{
  const ends=[null,'What am I telling them?”','Don’t let that decide it.”','or nobody does.”','Lot nine.”','who has it next winter.”']
  for(let mountain=0;mountain<mountains.length;mountain++)for(let piste=0;piste<5;piste++)for(let col=0;col<4;col++)
    season({mountain,piste,crew:six},col,5,(c,g)=>{
      const k=g.p.story.ask?order.indexOf(g.p.story.ask)+1:0
      if(!k)return
      assert.equal(c.choices.length,3)
      assert.deepEqual(c.choices.map(x=>x.id),decisions[order[k-1]])
      assert.ok(c.text.includes(ends[k]),c.title+' was cut on '+mountains[mountain].name)
      assert.ok(c.title.startsWith('Day '+(k+1)+' · '))
    })
})
test('A crew of three reaches the ending on the fifth signature, and the last scene pays everything off',()=>{
  const {g,cards}=season({mountain:0,crew:['Ana','Ben','Cy']},0)
  assert.equal(g.p.opened,5)
  assert.equal(g.s.round,6)
  const titles=cards.map(c=>c.title)
  assert.deepEqual(titles,['Day 1 · The lease','Day 2 · One','Day 2 · The window','Day 3 · The girl by the stove','Day 3 · Margit',
    'Day 4 · Fourteen months','Day 4 · The envelope','Day 5 · Number Two','Day 5 · One','Day 6 · Five','Day 6 · The first whole morning'])
  const last=cards.at(-1)
  assert.equal(last.choices.length,0)
  for(const part of ['You signed for next winter','two-metre-five skis','With an envelope','counted her change'])assert.ok(last.text.includes(part),part)
  assert.deepEqual(g.p.story.picks,{tickets:'sell',kid:'cat',pay:'wage',pump:'one',next:'again'})
  // The hill goes on. Each later signature has something small to say, then it settles.
  const later=[]
  for(let i=0;i<9;i++)later.push(g.shift())
  later.forEach(tidy)
  assert.deepEqual(later.slice(0,3).map(c=>c.title),['Day 7 · Margit','Day 8 · The window','Day 9 · Vento'])
  assert.match(later[2].text,/half past eleven/)
  assert.ok(later.every(c=>!c.choices.length))
  assert.ok(new Set(later.map(c=>c.text)).size>=6)
  assert.match(later.find(c=>c.title.endsWith('The second board')).text,/\d+ signatures, \d+ stars/)
})
test('Each of the five answers is remembered and changes what later cards say',()=>{
  const base={tickets:'sell',kid:'cat',pay:'wage',pump:'one',next:'again'}
  const told=picks=>{
    const {g,cards}=season({mountain:2,crew:['Ana','Ben','Cy','Dee']},picks)
    for(let i=0;i<8;i++)cards.push(g.shift())
    return cards
  }
  for(const id of order){
    const k=order.indexOf(id)
    // Cards after the lodge visit in which the answer was given: 2 cards a visit, plus the prologue.
    const tails=[...decisions[id],null].map(pick=>told({...base,[id]:pick}).slice(pick?2*k+3:2*k+2).map(c=>c.text))
    const more=(a,b)=>a.some(text=>!b.includes(text))
    tails.forEach((a,i)=>tails.forEach((b,j)=>{
      // Two answers each lead somewhere the other does not. Saying nothing is at least not the same as any answer.
      if(i<j)assert.ok(j<3?more(a,b)&&more(b,a):more(b,a),id+': '+i+' reads like '+j)
    }))
    // And nothing before the question depends on it.
    const heads=[...decisions[id],null].map(pick=>told({...base,[id]:pick}).slice(0,2*k+2).map(c=>c.text))
    heads.forEach(h=>assert.deepEqual(h,heads[0]))
  }
  // Answers meet: the man from the valley leaves his card, a partner signs the list himself.
  const loan=picks=>season({crew:['Ana','Ben','Cy']},{...base,pump:'valley',...picks}).cards.find(c=>c.title.endsWith('The loan')).text
  assert.match(loan({pay:'share'}),/level the table/)
  assert.match(loan({pay:'quiet'}),/in his jacket, with the letter/)
  const end=picks=>season({crew:['Ana','Ben','Cy']},{...base,next:'coop',...picks}).cards.at(-1).text
  assert.match(end({pay:'share'}),/Thirty-eight names by dark.*in his own writing/)
  assert.match(end({pay:'wage'}),/“Pichler, when asked”/)
})
test('A question the lead leaves unanswered is settled by the people in the lodge',()=>{
  const {g,cards}=season({mountain:7,crew:['Ana','Ben','Cy']},3)
  assert.deepEqual(g.p.story.picks,{})
  assert.equal(cards.length,6)
  for(const [k,line] of [[2,'so she said “soon”'],[3,'washing pots'],[4,'sticks out of his jacket'],[5,'Nobody chose, so Sandy']])assert.ok(cards[k].text.includes(line),line)
  // Choices are only on offer between shifts, and the answer goes with the shift.
  assert.equal(cards[5].choices.length,3)
  g.start()
  assert.equal(g.card().choices.length,0)
  assert.match(g.card().title,/Out on Heather Way/)
  const before=g.p.story
  g.record('story_choice',g.s.people[0],{choice:'keys'})
  assert.deepEqual({...g.p.story,through:0},{...before,through:0})
  roles.slice(0,2).forEach((r,i)=>g.finish(g.s.people[i],r))
  g.next()
  // The last scene is still owed, and comes once.
  const last=g.card()
  assert.equal(last.title,'Day 6 · The first whole morning')
  assert.match(last.text,/Nobody answered by Friday, so Ishbel signed your names/)
  assert.match(last.text,/counted her change/)
  const after=[g.shift(),g.shift(),g.shift()]
  assert.ok(after.every(c=>!c.title.includes('whole morning')))
  assert.match(after[0].text,/stopped washing pots/)
  // An answer that is not on the card is ignored.
  const h=season({crew:['Ana','Ben','Cy']},3,1).g
  h.record('story_choice','Ana',{choice:'keys'})
  h.record('story_choice','Ana',{choice:'<script>'})
  assert.deepEqual(h.p.story.picks,{})
  assert.equal(h.card().choices.length,3)
})
test('The lodge reacts to what the crew actually did on the hill',()=>{
  const g=resort({mountain:5,crew:['Ana','Ben']}).create()
  assert.match(g.card().text,/^The lifts at Boreal didn’t turn last winter/)
  g.start()
  g.finish('Ana','rescue',3)
  g.finish('Ben','supplies',0)
  g.next()
  let c=g.card()
  assert.equal(c.title,'Day 1 · First tracks')
  assert.match(c.text,/Lund watched Ana’s sled come down from the road/)
  assert.match(c.text,/Ben’s box of lift parts arrived as a box of smaller lift parts/)
  assert.match(c.text,/One job on the form for North Star/)
  // A job done for the first time later on gets its own line, once.
  g.start();g.finish('Ben','survey',2);g.next()
  c=g.card()
  assert.equal(c.title,'Day 1 · The form')
  assert.match(c.text,/First real entry in the snow book/)
  assert.match(c.text,/two filled in/)
  assert.doesNotMatch(c.text,/Ana’s sled/)
  g.start();g.finish('Ana','rescue',1);g.finish('Ben','survey',2);g.next()
  assert.doesNotMatch(g.card().text,/First /)
  g.start();g.finish('Ana','crew',2);g.next()
  c=g.card()
  assert.equal(c.title,'Day 2 · One')
  assert.match(c.text,/First time anyone but Arne has groomed here/)
  // The same news is not told again when the lead answers.
  g.choose('free')
  assert.doesNotMatch(g.card().text,/First time anyone/)
  // Somebody walking in, and somebody leaving, while the card is up.
  g.join('Cy')
  assert.match(g.card().text,/Cy (has just come in|is here)/)
  g.leave('Cy')
  assert.match(g.card().text,/Cy has gone down to the valley/)
  assert.doesNotMatch(g.card().text,/Cy (has just come in|is here)/)
  g.start()
  assert.doesNotMatch(g.card().text,/Cy/)
  // By the second signature a job nobody has ever done is mentioned, once a job.
  g.finish('Ana','rescue',2);g.finish('Ben','crew',2);g.next()
  g.start();g.finish('Ana','survey',2);g.next()
  assert.equal(g.p.opened,2)
  const said=[]
  for(let i=0;i<12;i++){
    if(g.p.story.ask)g.choose(decisions[g.p.story.ask][0])
    said.push(g.card().text)
    g.start();g.finish('Ana','rescue',2);g.finish('Ben',i%2?'crew':'survey',2);g.next()
  }
  // School, the poles and the lift parts (Ben never did get a box down whole).
  for(const line of ['list on the bar of eleven children','Nobody has swept the marker poles','still at the top station'])assert.equal(said.filter(t=>t.includes(line)).length,1,line)
  for(const line of ['Nobody has pulled the sled','Nobody has driven the cat','The snow book has had no entry'])assert.ok(!said.some(t=>t.includes(line)),line)
  assert.ok(said.every(t=>(t.match(/Nobody has (pulled|driven|swept)|still at the top station|eleven children|no entry since you came|credits in the tin/g)||[]).length<2))
})
test('A full tin is mentioned once, and each project built gets its scene without losing the question',()=>{
  const g=resort({mountain:0,crew:['Ana','Ben','Cy']}).create()
  let c=g.shift()
  assert.equal(c.title,'Day 2 · One')
  assert.doesNotMatch(c.text,/credits in the tin/)
  // Built while the lodge is waiting on the lead: the scene, a reminder, the same choices.
  g.build('workshop')
  c=g.card()
  assert.equal(c.title,'Day 2 · The workshop')
  assert.match(c.text,/Three walls and a roof/)
  assert.match(c.text,/I still need something to say at that window/)
  assert.deepEqual(c.choices.map(x=>x.id),decisions.tickets)
  g.choose('rope')
  assert.equal(g.card().title,'Day 2 · The window')
  // Two visits with enough for the next project and nothing bought.
  c=g.shift()
  assert.doesNotMatch(c.text,/credits in the tin/)
  g.choose('radio')
  c=g.shift()
  g.choose('share')
  assert.match(g.card().text,new RegExp(g.p.credits+' credits in the tin. Agnese rattles it'))
  c=g.shift()
  assert.doesNotMatch(c.text,/credits in the tin/)
  g.build('snow')
  c=g.card()
  assert.match(c.text,/He has put it at tower six/)
  assert.match(c.text,/The cat is still in pieces in the yard/)
  assert.equal(c.choices.length,3)
  g.build('patrol')
  c=g.card()
  assert.match(c.text,/Margit has moved the base radio in/)
  assert.equal(c.choices.length,3)
  g.choose('lot')
  assert.match(g.card().text,/forty left-hand gloves/)
  // On the hill the girl has the radio now.
  g.start()
  assert.match(g.card().text,/^Margit has the base radio and the form for Strada del Bosco: none of three so far\./)
  roles.slice(0,3).forEach((r,i)=>g.finish(g.s.people[i],r))
  assert.match(g.card().text,/three of three. Vanzo is walking up from the car park with the folder/)
  // Elsewhere the leaking gun goes by the garage, and a partner gets the bench.
  const h=season({mountain:3,crew:['Ana','Ben','Cy']},{tickets:'free',kid:'school',pay:'share'},3).g
  h.build('snow')
  assert.match(h.card().text,/It’s by the garage/)
  h.build('workshop')
  assert.match(h.card().text,/carved his initials in the bench/)
})
test('Checkpoints from before the story, empty ones and damaged ones all carry on',()=>{
  const context={day:1,opened:0,credits:0,stars:0,counts:{},built:[],today:[],round:1,mountain:1,piste:0}
  const blank=newStory()
  assert.equal(blank.version,version)
  assert.equal(blank.through,0)
  assert.ok(JSON.stringify(blank).length<256)
  for(const old of [null,undefined,{},{version:1,through:0,flags:{}},[],'x',7]){
    assert.equal(storyCard(old,context).title,'Day 1 · The lease')
    const s=advanceStory(old,{id:1,type:'resort_created',by:{slot:'a',alias:'Ana'}},context)
    assert.deepEqual(s,advanceStory(blank,{id:1,type:'resort_created',by:{slot:'a',alias:'Ana'}},context))
    assert.match(storyCard(s,context).text,/^The lifts at Arolla/)
  }
  // A resort that was three pistes in when the story arrived joins it there.
  const mid={day:4,opened:3,credits:210,stars:31,counts:{rescue:4,crew:3,school:2,scout:0,supplies:1,survey:1},built:['workshop'],today:['crew'],round:9,mountain:1,piste:3}
  assert.equal(storyCard({version:1,through:2,flags:{}},context).title,'Day 1 · The lease')
  assert.equal(storyCard({version:1,through:9,flags:{}},{...context,round:2}).title,'Day 1 · Glacier View')
  let s={version:1,through:57,flags:{}}
  const card=storyCard(s,mid)
  tidy(brief(card,57))
  assert.equal(card.title,'Day 4 · Sérac')
  assert.equal(card.choices.length,0)
  assert.equal(advanceStory(s,{id:57,type:'lodge_opened'},mid).card,'')
  s=advanceStory(s,{id:58,type:'shift_started',by:{slot:'a',alias:'Ana'}},mid)
  s=advanceStory(s,{id:59,type:'duty_finished',role:'rescue',success:true,stars:2,by:{slot:'a',alias:'Ana'}},mid)
  const next={...mid,day:5,opened:4,today:[],round:10,piste:4}
  s=advanceStory(s,{id:60,type:'piste_opened'},{...mid,opened:4})
  s=advanceStory(s,{id:61,type:'shift_ended'},{...mid,opened:4})
  s=advanceStory(s,{id:62,type:'lodge_opened'},next)
  const four=brief(storyCard(s,next),62)
  tidy(four)
  assert.equal(four.title,'Day 5 · Number Two')
  assert.deepEqual(four.choices.map(c=>c.id),decisions.pump)
  s=advanceStory(s,{id:63,type:'story_choice',choice:'valley',by:{slot:'a',alias:'Ana'}},next)
  assert.match(storyCard(s,next).text,/Heated workshop/)
  // One that arrives after the fifth signature is owed the last scene, then settles.
  const done={...mid,day:8,opened:7,round:20,piste:2}
  s=advanceStory({version:1,through:300,flags:{}},{id:301,type:'lodge_opened'},done)
  assert.equal(storyCard(s,done).title,'Day 8 · The first whole morning')
  s=advanceStory(s,{id:302,type:'shift_started'},done)
  s=advanceStory(s,{id:303,type:'lodge_opened'},{...done,day:9,opened:8})
  assert.equal(storyCard(s,{...done,day:9,opened:8}).title,'Day 9 · Maëlle')
  // Fields a newer or broken save might carry are dropped, not trusted.
  const odd=advanceStory({version:9,through:5,card:'<b>',ask:'next',picks:{tickets:'everything',kid:'cat'},news:{fail:['x'.repeat(99),'crew'],ace:'no'},seen:[1,'x'.repeat(40),'scout'],hi:{},ch:'3',extra:'x'.repeat(9000)},
    {id:6,type:'member_joined',by:{slot:'q',alias:'  Dee\n<i> '}},mid)
  assert.deepEqual(odd.picks,{kid:'cat'})
  assert.equal(odd.hi,'Dee i')
  assert.equal(odd.news.fail[0].length,21)
  assert.deepEqual(odd.seen,['scout'])
  assert.ok(!('extra' in odd)&&JSON.stringify(odd).length<400)
})
test('Each shared mountain has its own four people and its own pistes in the story',()=>{
  const names=new Set()
  mountains.slice(0,peakCount).forEach((m,n)=>{
    const who=cast(n),{cards,g}=season({mountain:n,piste:n%5,crew:['Ana','Ben','Cy']},n%3)
    Object.values(who).forEach(x=>names.add(x))
    const all=cards.map(c=>c.title+'\n'+c.text).join('\n')
    for(const x of [m.name,who.lodge,who.driver,who.inspector,who.girl,...m.runs.map(r=>r[0])])assert.ok(all.includes(x),x+' is missing on '+m.name)
    assert.match(cards[1].text,new RegExp(who.inspector+' skied '+m.runs[n%5][0]+' twice'))
    const later=[]
    for(let i=0;i<3;i++)later.push(g.shift())
    assert.equal(later[2].title,'Day 9 · '+m.name)
  })
  assert.equal(names.size,36)
  assert.deepEqual(cast(0),{lodge:'Agnese',driver:'Pichler',inspector:'Vanzo',girl:'Margit'})
  assert.equal(typeof cast(99).lodge,'string')
})
