// How the people of a story scene act (cutscene.js Film). A line of the script is read for what it asks of a body: who
// speaks, to whom, the words and the mood. That gives a few gestures, each on its own word; the listeners get
// theirs. All of it is blended on springs over a stance that breathes and shifts its weight.
// The same line always gives the same acting: every choice comes from the text, none from chance or the clock.
import * as T from 'three'
import {solveJoint} from './rider.js'
import {clamp,smooth} from './trails.js'
import {dress} from './scenes.js'
import {ACT,eye,strandAt} from './cabin-clothing.js'
import {grips,SIZE} from './hands.js'
const {sin,cos,atan2,hypot,max,min,abs,sqrt,PI}=Math
const v3=(x,y,z)=>new T.Vector3(x,y,z)

// ---- reading a line ----------------------------------------------------------------------------------------------
const hash=s=>[...String(s)].reduce((h,ch)=>Math.imul(h^ch.charCodeAt(0),16777619)>>>0,2166136261)
// What the words ask for, first match wins in each sentence.
const signs=[
  ['high',/\b(this high|hand’s width|eggs)/i],
  ['touch',/\b(it’s your leg|they’re only boxes|it’ll hold|and it was good|that’s what i saw|scared means|don’t have to test|allowed to say no|same again tomorrow)/i],
  ['down',/\b(torn|asleep|nurse|never saw mine|married twenty|four months on that sofa|drove home|isn’t anything|counted|tired|sorry|lost it|that whole|nobody came round|clock kept running|nine hours|only met|gone\b|wasn’t where|rang the hotel)/i],
  ['secret',/\b(don’t tell|doesn’t know|between us|he thinks|i’ll know|don’t talk to me)/i],
  ['point',/\b(see the|look at|there’s|over there|up there|down there|down to|as far as|at the (barn|bottom|lip|fence|trough|gate)|barn\b|la rocca|the box|this one|line and a box|squeeze my hand|the sled|that corner|cones?\b|corridor\b|roll above)/i],
  ['stop',/^(no|don’t|stop|wait|not |nobody|never|without|no snowplough|and no)\b/i],
  ['you',/^(you’re|you were|you’ll|you can|you did|you didn’t|you |your |it’s your|say it|and hands|hands\b)/i],
  ['face',/\b(i don’t know|no idea|i think|i suppose|thought|wondered|what’s \d|hm\b|let me)/i],
  ['shrug',/\b(fine\b|i’m only|anyway|which means nothing|that isn’t personal|a bit personal|it’ll do|shop’s quiet|points are points|doesn’t matter|whatever|still a name|lovely|biscuits|either\b|i’m supposed to|if you want|as i say|only boxes)/i],
  ['count',/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|sixty|forty|ninety|\d+)\b/i],
  ['both',/\b(everything|everybody|all of|both|whole|every|nothing|together|the course|sixty centimetres|same|round)/i],
  ['open',/\?$/]
]
const moods=[
  ['sad',/\b(torn|asleep|nurse|drove home|that sofa|twenty-five years|isn’t anything|nobody came round|clock kept running|never saw mine|married twenty|car(e|ry) him|panda|took his bib off|your father went|lost)/i],
  ['worry',/\b(careful|don’t move|ligament|heal stiff|swollen|the scan|disqualif|light’s gone|flat below|gamper’s down|be careful|scared|ambulance|icy?\b|froze|surgeon|operat|narrow|isn’t right|cancelled|fog\b|won’t see)/i],
  ['surprise',/\b(all twelve\?|at seven\?|hm\.|really|what’s 87|podium|from forty-one|from thirty|green at every|who taught you|nobody left up there)/i],
  ['stern',/^(again|no\b|more than|behind|two reds|thursdays|don’t\b|you left|you passed|you went|you stopped at)/i],
  ['warm',/\b(good\b|hot chocolate|proud|clean\b|well done|fastest|cup\b|medal|first one|six\.|twelve\.|barn\.|box\.|same both ways|cheering|smile|lovely|sock|keep the poles|congratulat|your name|learned|i’m saying it now|welcome|corduroy|under sixty the whole|flat\.)/i]
]
export function moodOf(text){return moods.find(([,re])=>re.test(text))?.[0]||'plain'}
// People have their own way: how they stand while they listen, how large they move, and the gesture they fall back on.
const manner={
  dad:['hang',.72,'chop'],mum:['clasp',.95,'open'],lena:['cross',.9,'chop'],hannes:['cross',.55,'chop'],ilaria:['clasp',1.1,'both'],margit:['hips',1,'open'],
  davide:['hip',1,'open'],gamper:['hip',.9,'shrug'],gerard:['hang',.9,'open'],marta:['hips',1,'chop'],pip:['clasp',1.05,'both'],morag:['clasp',1,'open'],
  kenji:['clasp',.6,'open'],dana:['hip',.9,'open'],corinne:['cross',.8,'open'],you:['hang',.6,'open']
}
const mannerOf=id=>manner[id]||[['hang','clasp','hip'][hash(id)%3],.85,'open']
const pace=.062 // seconds a spoken letter takes, about
// What a line does to everybody: {who:{mood,moves:[{g,at,hold,side,k}]}}. `also` are the others who are there.
export function direct(beat,also=[]){
  const text=beat.text||'',h=hash((beat.who||'')+text),mood=moodOf(text),out={mood}
  const [,size,habit]=mannerOf(beat.who),moves=[]
  let free=.1
  for(const m of text.matchAll(/[^.?!:]+[.?!:]*/g)){
    const said=m[0].trim();if(!said)continue
    const hit=signs.find(([,re])=>re.test(said)),word=hit?said.search(hit[1]):0,at=max(free,.12+(m.index+max(0,word))*pace)
    let g=hit?.[0]
    // A plain sentence gets the speaker's own small gesture, or none.
    if(!g){if(said.length<16||(h>>>moves.length)%3===0)continue;g=habit}
    if(g===moves.at(-1)?.g&&g!=='down')g=g==='open'?'both':'open'
    const hold=clamp(said.length*pace*.55,.5,1.7)
    // A hand on a shoulder comes after the step that brings it there, and stays a moment.
    const late=g==='touch'?.85:0
    moves.push({g,at:at+late,hold:late?1.3:hold,side:(h>>>(3+moves.length))&1?1:-1,k:late?1:size})
    free=at+late+hold+.75
    if(moves.length>3)break
  }
  // Yes and no go with the head as well as the hands.
  if(/^(yes|good|right|done|all right|flat|six|box|barn|twelve|correct)\b/i.test(text))moves.push({g:'nod',at:.1,hold:.7,side:1,k:.8})
  if(/^(no|not|don’t|nobody)\b/i.test(text)||/\b(never|isn’t|didn’t)\b/i.test(text)&&h%3===0)moves.push({g:'shake',at:.1,hold:.8,side:1,k:.7})
  if(/\b(secret|don’t tell|listen|look at me|it’s your leg|that’s what i saw)/i.test(text)||mood==='sad'&&h%2)moves.push({g:'lean',at:.3,hold:text.length*pace*.7,side:1,k:1})
  if(beat.kind==='say'&&text.length>70&&h%3===1)moves.push({g:'step',at:.5,hold:1,side:1,k:1})
  out[beat.who]={mood,moves}
  // Listeners: whoever is spoken to answers with the head, near the end of a thought; the rest a little later, and less.
  const long=.4+text.length*pace
  for(const id of also)if(id!==beat.who){
    const n=hash(id+text),to=id===beat.to,own=[]
    if(mood==='sad')own.push({g:'down',at:min(long*.5,1.6)+(n%5)*.12,hold:long*.35,side:1,k:to?1:.7})
    else if(n%(to?4:6)===0&&mood!=='plain')own.push({g:mood==='worry'?'face':mood==='warm'?'nod':'shake',at:long*.45,hold:1.1,side:n&8?1:-1,k:.8})
    else if(to?n%4<3:n%3===0)own.push({g:'nod',at:long*(.5+.08*(n%4)),hold:.6+.1*(n%3),side:1,k:to?.9:.55})
    if(to&&/\?$/.test(text)&&mood!=='sad')own.push({g:'tilt',at:max(.2,long-.8),hold:1,side:n&2?1:-1,k:1})
    out[id]={mood:mood==='stern'?'worry':mood,moves:own}
  }
  return out
}

// ---- the big moments ----------------------------------------------------------------------------------------------
// Moves staged by hand, by scene (scenes.js keyOf) and a few words of the line, as scenes.js names its shots.
//   go    walk there: [x, d] in the room's metres, {near: who, gap} up to somebody, or {by: who, at: [x, z]} beside somebody lying, in their own frame; `via` points on the way, `face` a point or a person
//   way   then sit down on the bed (bed) or in the snow (floor), down on the haunches (squat), on one knee (kneel), or get up (up, stand)
//   g     a gesture, as below; `with` whom, `to` whose side of the body, `far` the hand on the other side. `at` counts seconds into the line, or names the words it waits for.
const barn={
  'So I thought, straight':{dad:[{at:.2,g:'straight',hold:1.3}]},
  'That’s all it was':{dad:[{at:.1,way:'floor'}],you:[{at:1.4,g:'down',hold:2.5}]},
  'Same again tomorrow':{dad:[{at:0,way:'stand'},{at:1.1,g:'touch',hold:1.6}]}
}
const corner={
  'nobody came round':{lena:[{at:'nobody came',g:'point',hold:1.4}],you:[{at:2,g:'down',hold:2}]},
  'That’s what I saw':{lena:[{at:.1,go:{near:'you',gap:.7}},{at:1.5,g:'touch',hold:2}]}
}
const hands={you:[{at:.45,g:'hands',hold:1.5}]}
export const stagings={
  // Mum tells what nobody talks about; then she gets up, comes round the table and stands by you.
  kitchen:{
    'It was the hip first':{mum:[{at:'Five weeks',g:'down',hold:2.4}]},
    'took his bib off':{mum:[{at:'took his bib',g:'chop',hold:1.2}],you:[{at:3,g:'down',hold:2}]},
    'We’ve been married':{mum:[{at:1.2,way:'up'},{at:2.1,go:{near:'you',gap:.66},via:[[.66,-.52],[-.55,-.5]]},{at:'I’m telling you how',g:'touch',hold:2.6}]},
    'Green wax':{mum:[{at:0,g:'touch',hold:9}]}
  },
  // Dad cannot fix the knee, so he fixes the bed.
  ward:{
    'The wheel on this bed':{dad:[{at:.1,go:[1.0,.46],face:[.96,1.1]},{at:1.5,way:'squat'},{at:1.9,g:'mend',hold:9}]},
    'I’ve fixed it':{dad:[{at:0,g:'mend',hold:.7},{at:1.2,way:'stand',face:'you'}]},
    'I brought your bag':{gamper:[{at:.2,go:{near:'you',gap:1.05}}]}
  },
  // He sits down beside you, on the edge of the same bed, and leaves it to you.
  knee:{
    'They did mine':{dad:[{at:.1,go:[-.60,.55],face:[-.60,-5]},{at:1.9,way:'bed'}]},
    'It’s your leg':{dad:[{at:.35,g:'touch',hold:2}]}
  },
  'face:ok':corner,'face:good':corner,
  road:{'hands where you':{dad:[{at:.3,g:'hands',hold:2}],...hands}},
  // The same words as at six, on the first day back.
  barn:{'Hands.':{dad:[{at:.1,g:'hands',hold:1.6}],...hands}},
  'barn:ok':barn,'barn:good':barn,
  'games:good':{
    'Green at every split':{lena:[{at:.3,g:'cheer',hold:1.6}],you:[{at:1.1,g:'fist',hold:1.7}],mum:[{at:.9,g:'cheer',hold:1.1}]},
    'going to sit down':{lena:[{at:'I’m going to',way:'floor'},{at:3.4,g:'face',hold:1.4}]},
    'Three hundredths':{gamper:[{at:'Three',g:'down',hold:1.3}]},
    'Don’t say anything nice':{gamper:[{at:.1,go:{near:'you',gap:.7}},{at:1.5,g:'touch',hold:1.3}]},
    'He’s walking down':{mum:[{at:0,go:{near:'you',gap:.39}},{at:2.6,g:'hug',with:'you',hold:3.2}],you:[{at:2.8,g:'hug',with:'mum',hold:2.9}]}
  },
  // In the net: Gérard comes over, kneels, holds you still, takes one hand and then the other. Lena kneels on your other side.
  'lumiere:good':{
    'Don’t move':{gerard:[{at:0,go:{by:'you',at:[-.74,.42]}},{at:.4,g:'stop',hold:1.0},{at:1.5,way:'kneel'},{at:'Leave the',g:'touch',hold:9}],
      you:[{at:.3,g:'rise',hold:.7},{at:2.4,g:'shut',hold:1.2}],lena:[{at:.6,g:'face',hold:3}]},
    'Squeeze my hand':{gerard:[{at:.2,g:'both',hold:.8},{at:'Squeeze',g:'hold',with:'you',hold:1.5},{at:'Good',g:'nod',hold:.4},{at:'The other',g:'hold',with:'you',far:true,hold:2}],
      you:[{at:'Squeeze',g:'give',to:'gerard',hold:1.6},{at:'The other',g:'over',to:'gerard',far:true,hold:2}],lena:[]},
    'a metre right':{gerard:[{at:.3,g:'high',hold:1.2},{at:'I don’t need',g:'down',hold:1.8}],you:[{at:'I don’t need',g:'shut',hold:2.2}]},
    'You were on the blue':{gerard:[{at:.2,g:'touch',hold:1.7},{at:'wasn’t where',g:'eyes',hold:1.1},{at:'That’s the light',g:'shake',hold:.8}],you:[{at:'That’s the light',g:'shut',hold:1.6}]},
    'It’s the knee':{lena:[{at:0,go:{by:'you',at:[.76,.32]}},{at:.6,way:'kneel'},{at:'The sled’s',g:'point',hold:.7},{at:'I’m coming',g:'hold',with:'you',hold:9}],
      you:[{at:.3,g:'knee',side:-1,hold:1.8},{at:'I’m coming',g:'give',to:'lena',hold:9}],gerard:[{at:'It’s the knee',g:'nod',hold:.5},{at:'The left',g:'down',hold:1.6}]},
    'We saw':{lena:[{at:-2,g:'hold',with:'you',hold:9}],you:[{at:-2,g:'give',to:'lena',hold:9},{at:2.2,g:'shut',hold:9}],gerard:[{at:.4,g:'touch',with:'you',hold:9}]}
  },
  end:{
    'sign going up':{margit:[{at:.2,g:'point',hold:1.6}]},
    'The edges were mine':{dad:[{at:.1,go:{near:'you',gap:.39}},{at:2.9,g:'hug',with:'you',hold:9}],you:[{at:3.1,g:'hug',with:'dad',hold:9}]},
    'as far as the barn':{dad:[{at:-2,g:'hug',with:'you',hold:2},{at:1.5,go:{near:'you',gap:1.05}},{at:'look at your',g:'nod',hold:1}],you:[{at:-2,g:'hug',with:'dad',hold:1.8},{at:'I want to look',g:'hands',hold:2.4}]}
  }
}
const handsToo=new Set(['open','both','chop','you','count','point','stop','face','shrug','secret','high','touch','step'])
// The staged moves of one line laid over what its words asked for.
export function staged(key,beat,cue){
  const [,set]=Object.entries(stagings[key]||{}).find(([k])=>beat.text?.includes(k))||[]
  if(!set)return cue
  const out={...cue}
  for(const who in set){
    const moves=set[who].map(v=>({side:hash(who)&1?1:-1,k:1,hold:1,...v,at:typeof v.at==='string'?.12+Math.max(0,beat.text.indexOf(v.at))*pace:v.at}))
    out[who]={mood:cue[who]?.mood||cue.mood,moves:[...(cue[who]?.moves||[]).filter(v=>!handsToo.has(v.g)),...moves]}
  }
  return out
}

// ---- the body ----------------------------------------------------------------------------------------------------
// Hands are given in the frame of the chest, from the middle of the hips: outward, up, forward, for either side alike.
// `pole` is where the elbow points, `roll` turns the palm up (+) and `bend` folds the wrist.
const REST={hand:[.250,-.180,.055],pole:[.12,-.2,-1],roll:-.1,bend:.10}
// With ski poles in them the hands stay in front, a little apart.
const HELD={hand:[.33,.02,.17],pole:[.35,-.6,-1],roll:0,bend:0}
const stances={
  hang:{both:REST},held:{both:HELD},
  clasp:{main:{grip:'hold',hand:[.03,-.045,.245],pole:[1,-.35,-.35],roll:-.45,bend:.2},other:{grip:'hold',hand:[.035,-.03,.275],pole:[1,-.35,-.35],roll:-.3,bend:.2}},
  cross:{main:{grip:'flat',hand:[-.026,.095,.265],pole:[.48,-1.58,-.30],roll:-.60,bend:.21},other:{grip:'flat',hand:[-.024,.145,.268],pole:[.88,-1.27,.18],roll:-.35,bend:-.18},lean:-.03},
  hips:{both:{grip:'flat',hand:[.257,-.015,.02],pole:[1,.05,-.55],roll:-.5,bend:.02}},
  hip:{main:{grip:'flat',hand:[.257,-.015,.02],pole:[1,.05,-.55],roll:-.5,bend:.02},other:REST},
  // Sat down, hands on the thighs; down on the haunches, forearms over the knees.
  sit:{both:{grip:'flat',hand:[.13,.075,.30],pole:[.8,-.4,-.6],roll:-1.1,bend:.1}},
  bed:{both:{grip:'flat',hand:[.13,.075,.30],pole:[.8,-.4,-.6],roll:-1.1,bend:.1}},up:{both:REST},stand:{both:REST},
  floor:{both:{grip:'rest',hand:[.17,.30,.40],pole:[.9,-.6,-.2],roll:-.8,bend:.35}},squat:{both:{hand:[.17,.12,.40],pole:[.9,-.5,-.3],roll:-.7,bend:.2}},
  crouch:{both:{grip:'rest',hand:[.20,.09,.37],pole:[.9,-.5,-.3],roll:-.7,bend:.2}},kneel:{both:{grip:'flat',hand:[.19,.05,.36],pole:[.9,-.5,-.3],roll:-.7,bend:.2}},
  // On the back: one hand on the belt, the other one in the snow.
  down:{main:{hand:[.36,-.07,.02],pole:[1,.1,-.5],roll:-.9,bend:.1},other:{hand:[.10,-.02,.27],pole:[1,-.4,-.4],roll:-1.0,bend:.15}}
}
const gestures={
  open:{main:{grip:'open',hand:[.29,.13,.33],pole:[.6,-1,-.35],roll:1.15,bend:-.15},twist:.05},
  both:{main:{grip:'open',hand:[.31,.13,.31],pole:[.6,-1,-.35],roll:1.05,bend:-.15},other:{grip:'open',hand:[.30,.10,.29],pole:[.6,-1,-.35],roll:1.05,bend:-.15},lean:.03},
  chop:{main:{grip:'flat',hand:[.17,.10,.36],pole:[.6,-1,-.4],roll:.1,bend:0}},
  you:{main:{grip:'open',hand:[.17,.20,.42],pole:[.7,-1,-.2],roll:.8,bend:-.1},lean:.03},
  count:{main:{grip:'point',hand:[.19,.30,.30],pole:[.6,-1,-.2],roll:-.5,bend:.1}},
  point:{main:{grip:'point',aim:1,pole:[.7,-1,-.1],roll:.35,bend:-.05},twist:.12},
  stop:{main:{grip:'flat',hand:[.23,.24,.40],pole:[.8,-1,-.2],roll:-1.45,bend:-.85}},
  face:{main:{grip:'flat',hand:[.035,.492,.205],pole:[.5,-1,.25],roll:.5,bend:.15},other:{hand:[.02,.10,.235],pole:[.7,-1,.1],roll:-.9,bend:.1},pitch:-.05,tilt:.07},
  shrug:{main:{grip:'open',hand:[.35,.12,.24],pole:[.5,-1,-.5],roll:1.35,bend:-.3},other:{grip:'open',hand:[.35,.12,.24],pole:[.5,-1,-.5],roll:1.35,bend:-.3},shrug:.032,tilt:.10},
  secret:{main:{grip:'cup',hand:[.13,.26,.36],pole:[.7,-1,-.1],roll:-.4,bend:.1},lean:.12,tilt:.05},
  high:{main:{grip:'flat',hand:[.27,.0,.33],pole:[.7,-.8,-.6],roll:-1.45,bend:-.1},pitch:-.1},
  touch:{main:{grip:'drape',aim:2,pole:[.7,-.8,-.1],roll:-1.2,bend:.06},lean:.05},
  down:{pitch:-.38,lean:.06},
  lean:{lean:.13},
  tilt:{tilt:.13},
  // Straight down the hill with the flat of the hand; both hands where they can be seen.
  straight:{main:{grip:'flat',hand:[.10,.20,.50],pole:[.7,-1,-.1],roll:.0,bend:0},lean:.05},
  hands:{main:{grip:'open',hand:[.25,.22,.42],pole:[.8,-1,-.2],roll:-1.4,bend:-.1},other:{grip:'open',hand:[.25,.22,.42],pole:[.8,-1,-.2],roll:-1.4,bend:-.1}},
  cheer:{main:{grip:'open',hand:[.30,.92,.10],pole:[1,.1,.2],roll:.3,bend:0},other:{grip:'open',hand:[.33,.86,.13],pole:[1,.1,.2],roll:.3,bend:0},lean:-.09,pitch:.16},
  fist:{main:{grip:'fist',pump:1,hand:[.25,.66,.20],pole:[1,-.6,.1],roll:.2,bend:0},lean:-.02},
  mend:{main:{grip:'hold',aim:4,pole:[.8,-.3,-.5],roll:-.4,bend:.1},other:{grip:'hold',aim:4,pole:[.8,-.3,-.5],roll:-.4,bend:.1},pitch:-.32,lean:.12,slow:.9},
  hug:{main:{grip:'flat',aim:3},other:{grip:'flat',aim:3},roll:.10,shift:-.055,pitch:-.12,lean:.05,slow:.8},
  // For somebody lying in the snow and whoever kneels by them.
  rise:{lean:.30,pitch:-.10},shut:{},give:{main:{grip:'open',hand:[.17,.10,.42],pole:[1,-.6,-.3],roll:.5,bend:-.1}},over:{main:{grip:'open',hand:[-.15,.15,.40],pole:[1,-.6,-.3],roll:.3,bend:-.1}},knee:{main:{grip:'cup',hand:[.13,-.17,.36],pole:[1,.2,-.4],roll:-.9,bend:.2},lean:.12},
  hold:{main:{grip:'hold',aim:5,pole:[.8,-.7,-.2],roll:-.7,bend:.15},lean:.08},eyes:{main:{grip:'flat',hand:[.10,.60,.24],pole:[.8,-1,.1],roll:-.6,bend:.2}},
  nod:{nod:1},shake:{shake:1},step:{}
}
// Everything that is blended: both hands and elbows, wrists, trunk, head, hips, shoulders.
const R=0,L=8,LEAN=16,ROLL=17,TWIST=18,PITCH=19,YAW=20,TILT=21,HX=22,HY=23,HZ=24,LIFT=25,FINGERS=26,N=FINGERS+2*SIZE
const quick=[...Array(16).fill(10),6,5,5,8,8,6,3.2,4,4,9,...Array(2*SIZE).fill(12)],fingersOf=side=>side>0?FINGERS:FINGERS+SIZE
const lay=(t,side,part,w)=>{
  const o=side>0?R:L
  for(let i=0;i<3;i++){t[o+i]+=(part.hand[i]-t[o+i])*w;t[o+3+i]+=(part.pole[i]-t[o+3+i])*w}
  t[o+6]+=(part.roll-t[o+6])*w;t[o+7]+=(part.bend-t[o+7])*w
  const g=grips[part.grip||'rest'],f=fingersOf(side);for(let i=0;i<SIZE;i++)t[f+i]+=(g[i]-t[f+i])*w
}
const wave=(e,rate)=>sin(e*rate)
// Hips, feet and knees of each way to be: standing at ease, sat on something, down on the haunches.
const seats={
  // Sat down from standing, with the feet where they were; got up from a chair, over the feet.
  bed:{hip:[0,.63,.47],foot:[.135,0],knee:.12,lean:.10},floor:{hip:[0,.125,.36],foot:[.15,-.08],knee:.3,lean:.16},squat:{hip:[0,.40,.21],foot:[.15,-.02],knee:.6,lean:.62},up:{hip:[0,1.043,-.41],foot:[.105,-.41],knee:.05,lean:.01},
  stand:{hip:[0,1.043,0],foot:[.105,0],knee:.05,lean:.01},sit:{hip:[0,.63,.06],foot:[.135,-.41],knee:.12,lean:.05},crouch:{hip:[0,.53,.15],foot:[.15,-.03],knee:.5,lean:.34},
  // `split`: the front and the back foot by themselves, [z, y, pitch]. On one knee; on the back, propped by the pack, toes up.
  kneel:{hip:[0,.47,.02],foot:[.13,0],knee:.12,lean:.44,split:[-.30,0,0,.37,.13,-1.0]},down:{hip:[0,.175,.24],foot:[.13,-.53],knee:.10,lean:-1.25,split:[.02,.075,1.12,-.05,.075,.98]}}
// Furniture that hands and feet keep clear of, by room: middle x and d, half sizes, top (scenes.js roomBlock's metres).
const solid={kitchen:[[0,.5,.42,.65,.765],[-1,.5,.24,.24,.5],[1,.5,.24,.24,.5],[-.2,1.88,2.75,.34,.9]],ward:[[0,1.42,1.07,.46,.52]],hotel:[[2.05,2,.5,.24,.8]],
  office:[[-.6,1.62,1.85,.27,1.05]],van:[[-.2,1.2,2.8,.95,2]]}

const a1=v3(),a2=v3(),a3=v3(),palm=v3(),pole=v3(),lower=v3(),upper=v3(),side=v3(),front=v3(),elbowUp=v3(),right=v3(),q=new T.Quaternion(),q2=new T.Quaternion(),e=new T.Euler(),m=new T.Matrix4(),world=v3()
const wrap=a=>atan2(sin(a),cos(a))
export class Acting{
  constructor(plan,lay,calm=false,course=null){
    this.plan=plan;this.lay=lay;this.calm=calm;this.course=course
    this.cues=new Map();this.solid=(solid[lay?.room]||[]).map(([x,d,hx,hd,top])=>({x:lay.home.x+x,d:lay.home.d+d,hx,hd,top:lay.floor+top}))
  }
  cue(beat){
    let c=this.cues.get(beat)
    if(!c)this.cues.set(beat,c=this.calm?direct(beat,(this.plan.cast||[]).map(k=>k.id)):staged(this.plan.key,beat,direct(beat,(this.plan.cast||[]).map(k=>k.id))))
    return c
  }
  // A figure (cutscene.js) for this frame. `st` is its held rider state; `now` is {beat,t:seconds into it,speaker,toward,figures}.
  pose(f,st,time,dt,now){
    const r=f.rider,a=f.act??=this.start(f),{beat,t}=now,cue=this.cue(beat)[f.id]||{mood:'plain',moves:[]}
    const how=a.way,seat=seats[how]||seats.stand,talking=f===now.speaker,calm=this.calm
    const goal=a.goal,stance=this.stance||mannerOf(f.id)[0],turn=a.main
    // The stance: a listener keeps their own, a speaker has the hands free, a sad moment lets them hang.
    goal.fill(0);a.held=0;a.under=false
    const own=how==='stand'||how==='up',at=stances[how!=='stand'?how:f.held?'held':talking||cue.mood==='sad'||f.extra?'hang':stance]
    for(const s of [1,-1])lay(goal,s,at.both||(s===turn?at.main:at.other),1)
    goal[LEAN]=seat.lean+(at.lean||0);goal[HX]=seat.hip[0];goal[HY]=seat.hip[1];goal[HZ]=seat.hip[2]
    if(!calm){
      // Breath, and the weight going over to the other foot every few seconds.
      const lying=how==='down',breath=sin(time*(lying?2.6:1.55)+a.seed)*(lying?2.4:1),slow=a.seed*3+time*.16*(talking?1.5:1),over=sin(2*PI*slow),lazy=smooth(-.35,.35,over)*2-1
      goal[LEAN]+=.007*breath;goal[LIFT]+=.0035*breath
      if(own){goal[HX]+=.036*lazy;goal[HY]-=.003+.003*breath;goal[ROLL]-=.045*lazy;goal[TWIST]+=.05*sin(time*.23+a.seed)}
      else goal[ROLL]+=.02*sin(time*.31+a.seed)
      goal[YAW]+=.03*sin(time*.41+a.seed*2);goal[TILT]+=.02*sin(time*.29+a.seed)-.4*goal[ROLL]
      for(const o of [R,L]){goal[o]+=.006*sin(time*.7+a.seed+o);goal[o+1]+=.004*breath}
      if(talking)goal[LEAN]+=.03
    }
    if(cue.mood==='sad'){goal[LEAN]+=.03;goal[PITCH]-=.06}
    // Whoever taps on early skips the words, not where people end up.
    if(a.last!==cue){for(const g of a.last?.moves||[])if((g.go||g.way)&&!a.done.has(g)){a.done.add(g);a.queue.push(g)}a.last=cue}
    // Gestures of this line, one after another.
    if(!calm)for(const g of cue.moves){
      if(g.go||g.way){if(t>=g.at&&!a.done.has(g)){a.done.add(g);a.queue.push(g)}continue}
      const slow=gestures[g.g]?.slow||.42,w=g.k*smooth(g.at,g.at+slow,t)*(1-smooth(g.at+slow+g.hold,g.at+slow+.6+g.hold,t))
      if((g.g==='step'||g.g==='touch')&&t>=g.at-(g.g==='touch'?.85:0)&&a.stepped!==beat){a.stepped=beat;this.step(f,now,g.g==='touch'?.67:1.12)}
      if(w<=0)continue
      const d=gestures[g.g],n=t-g.at,mate=g.with?now.figures.find(o=>o.id===g.with):now.toward||now.speaker
      // With poles in the hands, or sat with something to say, the hands stay lower and nearer.
      const reach=own||a.way==='bed'||a.way==='kneel'||a.way==='down'||g.with||g.g==='mend'?1:.85,main=g.to?(g.far?-1:1)*this.sideOf(f,now.figures.find(o=>o.id===g.to)):d.main?.aim===2||d.main?.aim===5?(t<g.at+.05||!a.near?a.near=this.nearer(f,now,d.main.aim===5?g.far?2:1:0,mate):a.near):g.side
      if(d.main&&!(f.held&&d.main.hand&&d.main.hand[1]>.4)){
        let part=d.main,k=1
        if(part.aim===1)part=this.aim(f,main,now,part)
        else if(part.aim===3){[part,k]=this.embrace(f,main,mate,main>0,n);if(k<=0)continue}
        else if(part.aim===4)part=this.mend(f,main,part)
        else if(part.pump)part={...part,hand:[part.hand[0],part.hand[1]-.34*smooth(.42,.62,n)*(1-smooth(.75,.98,n))-.34*smooth(1.12,1.32,n),part.hand[2]+.05]}
        else if(part.aim){[part,k]=this.touch(f,main,now,part,part.aim===5?g.far?2:1:0,mate);if(k<1)lay(goal,main,gestures.open.main,w*(1-k)*.8)}
        lay(goal,main,part,min(1,w*1.05)*reach*k)
        // The hand works with the words: small strokes, never a loop that repeats itself.
        goal[(main>0?R:L)+1]+=w*(.022*wave(n,7.3)+.014*wave(n,4.1+a.seed%1))*(g.g==='face'||d.main.aim>1?0:1)
        if(d.other)lay(goal,-main,d.other.aim===3?this.embrace(f,-main,mate,main<0,n)[0]:d.other.aim===4?this.mend(f,-main,d.other):d.other,min(1,w*1.05)*reach*k)
        else if(at===stances.cross||at===stances.clasp)lay(goal,-main,REST,min(1,w))
      }
      goal[LEAN]+=w*(d.lean||0);goal[TWIST]-=w*main*(d.twist||0);goal[PITCH]+=w*(d.pitch||0)*a.bow;goal[TILT]+=w*main*(d.tilt||0);goal[LIFT]+=w*(d.shrug||0);goal[ROLL]+=w*(d.roll||0);goal[HX]+=w*(d.shift||0)
      if(g.g==='hug')a.held=w
      else if(g.g==='mend')a.under=true
      if(d.nod)goal[PITCH]-=w*.11*max(0,wave(n,8.2))
      if(d.shake)goal[YAW]+=w*.16*wave(n,7.4)
    }
    // Getting up and sitting down the chest goes forward over the feet.
    if(!calm&&!a.fresh)goal[LEAN]+=min(.55,1.5*abs(a.x[HY]-goal[HY]))
    // Springs carry one line into the next.
    const x=a.x,v=a.v
    for(let i=0;i<N;i++){
      if(a.fresh||calm){x[i]=goal[i];v[i]=0;continue}
      // Down goes quicker than up.
      const w=(i===HY||i===HZ)&&a.way!=='stand'&&a.way!=='up'&&goal[HY]<x[HY]-.02?6.5:quick[i],s=x[i]-goal[i],k=Math.exp(-w*dt),u=(v[i]+w*s)*dt
      // No hand is thrown faster than an arm would.
      const was=x[i],far=i<16?2.8*dt:9
      v[i]=clamp((v[i]-w*u)*k,-3,3);x[i]=was+clamp(goal[i]+(s+u)*k-was,-far,far)
    }
    a.fresh=false;this.near=now.figures;a.now=calm?0:dt
    this.next(f,a,now)
    this.walk(f,a,dt)
    // Upright on a slope: the ankles take it, not the back.
    const p=r.root.rotation.x,feet=a.feet,ease=a.fresh0||calm?1:1-Math.exp(-7*dt);a.fresh0=false
    for(const i of [0,1])a.foot[i]+=(seat.foot[i]-a.foot[i])*ease
    const split=a.split??=seat.split?[...seat.split]:[0,0,0,0,0,0];for(let i=0;i<6;i++)split[i]+=((seat.split?.[i]||0)-split[i])*ease
    for(const [i,s] of [[0,-1],[1,1]]){
      const b=feet[i],out=f.skis?0:own?.2:.1
      b.x=s*a.foot[0]*(f.skis?1.15:1);b.y=0;b.z=a.foot[1]+(f.skis?s*.02:s*a.main*.035);b.rx=0;b.ry=-s*out;b.rz=0
      const leg=s===a.main?0:3;b.z+=split[leg];b.y+=split[leg+1];b.rx=split[leg+2]
      if(how==='down')b.ry=s<0?.62:-.22 // the left one lies turned out
      if(a.stride){b.x+=a.stride[i][0];b.y+=a.stride[i][1];b.z+=a.stride[i][2]}
    }
    const key=a.key
    key.hip[0]=x[HX];key.hip[1]=x[HY];key.hip[2]=x[HZ]-x[HY]*sin(p)*(own?1:.4)
    // On the back the knees point at the sky, and the slope carries the trunk.
    key.knee[1]+=((how==='down'?1:how==='floor'?.2:0)-key.knee[1])*ease;key.knee[2]=how==='down'?-.2:-1
    key.torso[0]=x[LEAN]+(how==='down'?0:p);key.torso[1]=x[ROLL];key.torso[2]=x[TWIST]+a.turn
    key.knee[3]+=(seat.knee-key.knee[3])*ease // the knees go up and out as somebody sits down, not in one step
    st.key=key
    r.pose(time,st,'ride')
    for(const s of [-1,1]){this.arm(f,a,s);r.grip(s>0?1:0,f.held?grips.pole:x.subarray(fingersOf(s),fingersOf(s)+SIZE))}
    if(r.parts[0].pole)this.poles(f,a)
  }
  start(f){
    const n=hash(f.id),key={on:1,walk:0,stomp:0,side:0,tracks:false,off:[0,0],kind:'stand',phase:'rest',stride:0,hip:[0,1.03,0],torso:[0,0,0],knee:[0,0,-1,.06],hand:[[-.25,.86,-.1],[.25,.86,-.1]],pivot:[0,0,0],ax:0,az:0,head:0}
    const foot=()=>({x:0,y:0,z:0,rx:0,ry:0,rz:0}),feet=key.feet=[foot(),foot()]
    f.home=f.rider.root.position.clone()
    // Whoever lies in the snow lies along it, however steep it is there.
    if(f.m.pose==='down'&&this.course){const o=f.rider.root,s=.8*sin(o.rotation.y),k=.8*cos(o.rotation.y),y=u=>this.course.heightAt(o.position.x+u*s,-(o.position.z+u*k));o.rotation.x=atan2(y(-1)-y(1),1.6)}
    // Long hair is stiff: with a deep bow it would stand out behind.
    return {bow:f.you||dress(f.id).tail?.45:1,seed:n%628/100,main:n&4?1:-1,goal:new Float64Array(N),x:new Float64Array(N),v:new Float64Array(N),fresh:true,key,feet,turn:0,gaze:null,way:f.m.pose||'stand',planted:[],palm:{},queue:[],done:new Set(),foot:[.1,0],fresh0:true,held:0}
  }
  // An open hand toward what is meant: down the hill outside, the room or the listener inside.
  aim(f,s,now,part){
    const r=f.rider,to=now.toward,body=r.body
    if(this.lay?.room||!this.lay?.fall)world.copy(to?to.eye:f.eye).add(a1.set(s*.7,-.35,-.5))
    else world.set(f.eye.x-this.lay.fall[0]*20+(to?(f.eye.x-to.eye.x)*2:0),f.eye.y-2.5,f.eye.z+this.lay.fall[1]*20-6)
    r.spinGroup.worldToLocal(world).sub(body.position).applyQuaternion(q.copy(body.quaternion).invert())
    const dx=clamp(world.x*s,-.1,4),dy=world.y-.443,dz=max(.3,-world.z),l=hypot(dx-.19,dy,dz)||1
    return {...part,hand:[.19+.52*(dx-.19)/l,.443+.52*clamp(dy/l,-.55,-.02),.52*dz/l]}
  }
  // Which side of f somebody is on: 1 right, -1 left.
  sideOf(f,o){return o&&f.rider.root.worldToLocal(a3.copy(o.rider.root.position)).x<0?-1:1}
  nearer(f,now,palm,who){return this.touch(f,1,now,{},palm,who)[2]<=this.touch(f,-1,now,{},palm,who)[2]?1:-1}
  // A hand on the other one's shoulder, once it is near enough to reach.
  // Or in it: `palm` 1 for the nearer one, 2 for the other.
  touch(f,s,now,part,palm=0,who=now.toward){
    const r=f.rider,o=who?.rider,body=r.body
    if(!o)return [part,0,9]
    // Side by side on a bed there is no room for a hand on the shoulder: it lies on the other one's hand.
    let far=9;const sat=f.act.way==='bed'||palm>0,side=palm&&this.sideOf(who,f)*(palm>1?-1:1)
    for(const p of o.parts){
      if(side&&p.s!==side)continue
      a1.copy(sat?p.glove.position:p.shoulder);a1.y+=palm?.045:sat?.06:.072;o.spinGroup.localToWorld(a1);r.spinGroup.worldToLocal(a1)
      a1.sub(body.position).applyQuaternion(q.copy(body.quaternion).invert())
      const d=hypot(a1.x-.19*s,a1.y-.443,a1.z);if(d<far){far=d;world.copy(a1)}
    }
    return [{...part,...sat&&!palm&&stances.bed.both,hand:[world.x*s,world.y,-world.z]},smooth(.95,.74,far),far]
  }
  // A step nearer to whoever is spoken to, in shoes and where nothing is in the way.
  step(f,now,near=1.12){
    const to=now.toward,a=f.act,p=f.rider.root.position
    if(f.skis||!to||a.way!=='stand'||a.path||a.queue.length)return
    const o=to.rider.root.position,dx=o.x-p.x,dz=o.z-p.z,far=hypot(dx,dz),go=min(near<1?1.3:.42,far-near)
    if(go<.2)return
    const x=p.x+dx/far*go,z=p.z+dz/far*go
    if(!this.clear(x,z,f,now.figures,to))return
    this.path(f,a,[v3(x,p.y,z)],null)
  }
  clear(x,z,f,figures,to,room=.62){
    return this.solid.every(b=>abs(x-b.x)>b.hx+.07||abs(-z-b.d)>b.hd+.07)&&(figures||[]).every(o=>o===f||o===to||hypot(o.rider.root.position.x-x,o.rider.root.position.z-z)>room)
  }
  // The next staged move, once the one before it is over.
  next(f,a,now){
    if(a.path||!a.queue.length)return
    const g=a.queue[0],root=f.rider.root,x=a.x,k=root.scale.x||1
    if(abs(x[HY]-(seats[a.way]||seats.stand).hip[1])>.05)return
    a.queue.shift()
    if(g.go){
      // Up from a chair the body stands over the feet: from here on that is where the person is.
      if(a.way==='up'){const z=seats.up.foot[1];root.position.x+=sin(root.rotation.y)*z*k;root.position.z+=cos(root.rotation.y)*z*k;x[HZ]-=z;a.foot[1]-=z;a.way='stand'}
      const who=g.go.near&&now.figures.find(o=>o.id===g.go.near),here=root.position,room=p=>v3(this.lay.home.x+p[0],0,-this.lay.home.d-p[1]),via=(g.via||[]).map(room),from=via.at(-1)||here
      let to
      if(g.go.by){
        const o=now.figures.find(o=>o.id===g.go.by).rider.root;to=o.localToWorld(v3(g.go.at[0],0,g.go.at[1]));const face=o.localToWorld(v3(0,0,g.go.at[1]))
        this.path(f,a,[to],atan2(-(face.x-to.x),-(face.z-to.z)));return
      }
      if(who){
        const o=who.rider.root.position,dx=from.x-o.x,dz=from.z-o.z,l=hypot(dx,dz)||1;to=v3(o.x+dx/l*g.go.gap,0,o.z+dz/l*g.go.gap)
        if(abs(l-g.go.gap)<.12&&!via.length)return
      }else to=room(g.go)
      const at=who?who.rider.root.position:room(g.face||[0,1])
      this.path(f,a,[...via,to],atan2(-(at.x-to.x),-(at.z-to.z)))
    }else{
      a.way=g.way
      if(g.face){const o=now.figures.find(o=>o.id===g.face)?.rider.root.position;if(o)a.yaw=atan2(-(o.x-root.position.x),-(o.z-root.position.z))}
    }
  }
  path(f,a,points,yaw){
    const from=f.rider.root.position.clone(),nodes=[from,...points],long=[0]
    for(let i=1;i<nodes.length;i++)long.push(long[i-1]+hypot(nodes[i].x-nodes[i-1].x,nodes[i].z-nodes[i-1].z))
    const L=long.at(-1),k=f.rider.root.scale.x||1
    a.path={nodes,long,L,u:0,time:.55+L/.95,steps:max(2,Math.round(L/(.36*k))),yaw:yaw??f.rider.root.rotation.y}
  }
  along(w,s,out){
    let i=1;while(i<w.long.length-1&&w.long[i]<s)i++
    const k=clamp((s-w.long[i-1])/max(1e-6,w.long[i]-w.long[i-1]))
    return out.lerpVectors(w.nodes[i-1],w.nodes[i],k)
  }
  // On foot: one is down on the ground while the other one travels, and the body goes on between them.
  walk(f,a,dt){
    const w=a.path,root=f.rider.root;a.stride=null
    const turn=(yaw,rate)=>{root.rotation.y+=clamp(wrap(yaw-root.rotation.y)*(1-Math.exp(-rate*dt)),-3.2*dt,3.2*dt)}
    if(!w){if(a.yaw!=null){turn(a.yaw,4);if(abs(wrap(a.yaw-root.rotation.y))<.01)a.yaw=null}return}
    w.u=min(1,w.u+dt/w.time)
    const u=w.u*w.u*(3-2*w.u),s=u*w.L,ground=(x,z)=>this.course&&!this.lay.room?this.course.heightAt(x,-z)+.01:w.nodes[0].y
    this.along(w,s,world);root.position.set(world.x,ground(world.x,world.z),world.z)
    // A long way is walked facing it, a step or two facing the other one.
    if(w.L>.9&&s<w.L-.4){this.along(w,min(w.L,s+.3),a2);turn(atan2(-(a2.x-world.x),-(a2.z-world.z)),7)}else turn(w.yaw,6)
    const k=root.scale.x||1,c=cos(root.rotation.y),n=sin(root.rotation.y),l=w.L/w.steps,at=u*(w.steps+1),lead=a.main>0?1:0
    a.stride=[0,1].map(i=>{
      // This foot moves in every other step, two lengths at a time, and only half that in its first and last.
      const mine=(Math.floor(at)+(i===lead?0:1))%2===0,step=Math.floor(at),frac=at-step
      const down=q=>clamp(q*l,0,w.L),last=mine?step-1:step,to=mine?step+1:step
      const p=step>w.steps?w.L:down(last)+(down(to)-down(last))*smooth(0,1,frac),up=mine&&step<=w.steps?.06*sin(PI*frac):0
      this.along(w,p,a1);const x=(a1.x-world.x)/k,z=(a1.z-world.z)/k
      return [c*x-n*z,up,n*x+c*z]
    })
    if(w.u>=1){a.path=null;a.stride=null;if(abs(wrap(w.yaw-root.rotation.y))>.01)a.yaw=w.yaw}
  }
  // Both arms round somebody: this one over their shoulder or under their arm, the hand flat on the back.
  embrace(f,s,o,over,n){
    const r=f.rider,body=r.body
    if(!o||o===f)return [stances.hang.both,0]
    const b=o.rider,far=hypot(b.root.position.x-r.root.position.x,b.root.position.z-r.root.position.z)
    // The hand goes round the other body, from beside it to the back, and only once that is near.
    const shut=smooth(.45,1.5,n)*smooth(.58,.46,far),turn=(.36+.51*shut)*PI,wide=(o.indoor?1:1.12)*(1.9-.74*shut)
    a1.set(-s*sin(turn)*.235*wide,over?.40:.19,-cos(turn)*.20*wide).applyQuaternion(b.body.quaternion).add(b.body.position);b.spinGroup.localToWorld(a1)
    r.spinGroup.worldToLocal(a1).sub(body.position).applyQuaternion(q.copy(body.quaternion).invert())
    return [{grip:'flat',hand:[a1.x*s,a1.y,-a1.z],pole:over?[1,.55,-.1]:[1,-.75,-.1],roll:over?-.3:.2,bend:.32},smooth(1.1,.8,far)]
  }
  // Both hands on the wheel of the bed.
  mend(f,s,part){
    const r=f.rider,body=r.body
    world.set(this.lay.home.x+.94,this.lay.floor+.15,-this.lay.home.d-.93);r.spinGroup.worldToLocal(world).sub(body.position).applyQuaternion(q.copy(body.quaternion).invert())
    return {...part,hand:[world.x*s+.055,world.y,-world.z]}
  }
  arm(f,a,s){
    const r=f.rider,p=r.parts[s>0?1:0],x=a.x,o=s>0?R:L,limb=r.shape,body=r.body,qb=body.quaternion
    if(x[LIFT]){p.shoulder.add(a1.set(0,x[LIFT],0).applyQuaternion(qb))}
    palm.set(x[o]*s,x[o+1],-x[o+2])
    this.free(f,palm)
    palm.applyQuaternion(qb).add(body.position)
    if(!a.under)this.above(f,palm,a.way==='stand'?.095:.05)
    this.apart(f,palm)
    if(a.way==='kneel'||a.way==='crouch')this.offKnees(r,palm)
    pole.set(x[o+3]*s,x[o+4],-x[o+5]).applyQuaternion(qb)
    // Pushed aside by somebody, it still moves like a hand.
    const held=a.palm[o]??=v3().copy(palm).sub(body.position);a1.copy(palm).sub(body.position).sub(held)
    const far=a1.length(),go=a.now*3.6;if(a.now&&far>go)palm.copy(body.position).add(held).addScaledVector(a1,go/far)
    held.copy(palm).sub(body.position)
    let elbow
    for(let pass=0;;pass++){
      a1.copy(palm).sub(p.shoulder)
      palm.copy(p.shoulder).add(a1.setLength(clamp(a1.length(),limb.near,.985*(limb.fore+limb.upper))))
      if(pass)this.apart(f,palm)
      elbow=solveJoint(palm,p.shoulder,pole,limb.fore,limb.upper,p.elbow)
      if(pass===5)break
      // The forearm stays out of the chest as well: hand and elbow give way together.
      let hit=0
      for(const u of [.25,.5,.75,1]){
        a1.copy(palm).lerp(elbow,u).sub(body.position).applyQuaternion(q.copy(qb).invert());a2.copy(a1)
        if(!this.free(f,a2,u<1?0:-.02))continue
        a2.sub(a1).applyQuaternion(qb);palm.addScaledVector(a2,1.15);pole.addScaledVector(a2,6);hit++
      }
      if(!hit)break
    }
    lower.copy(elbow).sub(palm).normalize();upper.copy(p.shoulder).sub(elbow).normalize()
    right.set(1,0,0).applyQuaternion(qb)
    this.bone(p.arm[0],elbow,lower);this.bone(p.arm[2],elbow,upper)
    this.bone(p.arm[1],elbow,elbowUp.copy(lower).add(upper).normalize())
    this.bone(p.glove,palm,lower)
    p.glove.quaternion.multiply(q.setFromEuler(e.set(0,-s*x[o+6],-s*x[o+7],'YZX')))
    // It folds at the wrist, inside the cuff, not in the palm.
    p.glove.position.addScaledVector(lower,.065).sub(a1.set(0,.065,0).applyQuaternion(p.glove.quaternion))
  }
  bone(b,at,axis){
    front.crossVectors(right,axis)
    // An arm straight out to the side has no front of its own.
    if(front.lengthSq()<.02)front.set(0,0,1)
    front.normalize();side.crossVectors(axis,front)
    b.position.copy(at);b.quaternion.setFromRotationMatrix(m.makeBasis(side,axis,front))
  }
  // Out of one's own chest: the trunk is an oval, wider in a ski jacket.
  free(f,h,more=0){
    if(h.y<-.2||h.y>.50)return false
    const wide=(f.indoor?.205:.225)+.03+more,deep=(f.indoor?.15:.175)+.045+more,k=hypot(h.x/wide,h.z/deep)
    if(k>=1)return false
    if(k<.05)h.z=-deep;else{h.x/=k;h.z/=k}
    return true
  }
  // Down on a knee a hand rests on the thigh, not in it.
  offKnees(r,h){
    for(const {hip,knee} of r.parts){
      const u=clamp(a1.copy(knee).sub(hip).dot(a2.copy(h).sub(hip))/a1.lengthSq());a1.multiplyScalar(u).add(hip)
      const near=1-smooth(.09,.17,hypot(h.x-a1.x,h.z-a1.z));h.y+=max(0,a1.y+.125-h.y)*near
    }
  }
  // And out of everybody else's.
  apart(f,h){
    const g=f.rider.spinGroup,p=f.rider.root.position
    for(const o of this.near||[]){
      if(o===f||hypot(o.rider.root.position.x-p.x,o.rider.root.position.z-p.z)>1.25)continue
      const b=o.rider.body
      g.localToWorld(a1.copy(h));o.rider.spinGroup.worldToLocal(a1).sub(b.position).applyQuaternion(q2.copy(b.quaternion).invert())
      if(this.free(o,a1,.028))g.worldToLocal(h.copy(o.rider.spinGroup.localToWorld(a1.applyQuaternion(b.quaternion).add(b.position))))
    }
  }
  // Above the table, not through it.
  above(f,h,over0=.05){
    if(!this.solid.length)return
    const g=f.rider.spinGroup
    world.copy(h);g.localToWorld(world)
    for(const b of this.solid){
      const over=min(b.hx+.12-abs(world.x-b.x),b.hd+.12-abs(-world.z-b.d)),up=b.top+over0-world.y
      if(over>0&&up>0&&up<.45){world.y+=up*smooth(0,.12,over);g.worldToLocal(h.copy(world))}
    }
  }
  // Poles stand in the snow beside their owner. The player's own stay in the hands, points down.
  poles(f,a){
    const g=f.rider.spinGroup;f.rider.root.updateMatrixWorld(true)
    f.rider.parts.forEach((p,i)=>{
      // Whoever fell lost them: they lie where they went.
      if(a.way==='down'){
        const ground=(x,z)=>{const w=g.localToWorld(v3(x,0,z));if(this.course)w.y=this.course.heightAt(w.x,-w.z)+.035;return w}
        const [from,to]=a.planted[i]??=p.s>0?[ground(1.15,-.35),ground(.70,-1.45)]:[ground(-1.25,-.45),ground(-1.65,-1.50)]
        g.worldToLocal(p.pole.position.copy(from));g.worldToLocal(a1.copy(to)).sub(p.pole.position).normalize();p.pole.quaternion.setFromUnitVectors(a2.set(0,-1,0),a1);return
      }
      if(!f.held){
        const low=f.m.pose==='crouch',at=a.planted[i]??=g.localToWorld(v3(p.s*(low?.66:.47),1.13,low?.12:-.10))
        g.worldToLocal(p.pole.position.copy(at));p.pole.rotation.set(.06,0,p.s*-.05);return
      }
      p.pole.position.copy(p.glove.position)
      const tilt=Math.acos(clamp((p.glove.position.y+.01)/1.19,.2,.997))
      p.pole.rotation.set(-tilt,p.s*-1.1,0,'YXZ')
    })
  }
  // The face: the mood of the line, the sound on the lips, and eyes that get there before the head does.
  express(f,at,dt,now){
    const face=f.face
    if(!face)return
    const {beat,t,sound}=now,cue=this.cue(beat)[f.id],talking=f===now.speaker&&!this.calm,g=face.goal,seed=f.act?.seed??hash(f.id)%628/100,time=now.time
    const mood=f.m.pose==='down'?t<1.2||cue?.moves.some(m=>m.g==='knee'||m.g==='rise')?'effort':'worry':cue?.moves.some(m=>(m.g==='cheer'||m.g==='fist')&&t>m.at-.2&&t<m.at+m.hold+1.2)?'joy':cue?.mood||'plain',set=looks[mood]
    g.fill(0);for(const i in looks.plain)g[i]=looks.plain[i]
    const on=smooth(.05,.6,t)*(talking?1:.75);for(const i in set)g[i]+=(set[i]-(looks.plain[i]||0))*on
    if(!this.calm){
      // The brows go with the hands.
      for(const m of cue?.moves||[]){const w=m.k*smooth(m.at,m.at+.18,t)*(1-smooth(m.at+.35,m.at+.8,t));if(m.g==='shrug'||m.g==='open'||m.g==='count'||m.g==='tilt')g[UP]+=.5*w;else if(m.g==='chop'||m.g==='stop'||m.g==='point')g[KNIT]+=.35*w}
      if(talking){
        const s=sound?.speech,m=s?.data&&!s.over?mouthOfVoice(s):null
        let o,w,p
        if(m){const i=max(0,min(m.length/3-1,Math.floor((sound.ctx.currentTime-s.start+.03)*50)))*3;[o,w,p]=[m[i],m[i+1],m[i+2]]}
        else [o,w,p]=s?.over?quietMouth:mouthOfText(beat.text||'',t/max(.5,beat.dur*.6))
        // A smile stays while somebody talks, and keeps the mouth from being pulled flat.
        const glad=max(0,g[SMILE]);g[OPEN]=max(o,g[OPEN]*(.4+.6*glad));g[WIDE]+=w*(1-.75*min(1,glad));g[PUCKER]+=p*(1-.6*min(1,glad));g[SMILE]*=glad?.9:.72
      }
      // A blink every few seconds, and with a quick look elsewhere.
      const slot=Math.floor(time/3.1+seed),wait=(hash(f.id+slot)%1000)/1000*2.6,into=(time/3.1+seed-slot)*3.1-wait
      if(into>0&&into<.13)g[SHUT]=1.15
      // Eyes hold a face, but never still: from one eye to the other, down to the mouth, aside for a thought.
      const k=Math.floor(time*1.15+seed*3),n=hash(f.id+'e'+k)
      g[LX]=((n%7)/6-.5)*.22;g[LY]=-((n>>>4)%3)*.10
      if(talking&&t<.9&&(beat.text||'').length>60){g[LX]+=(n&8?1:-1)*.45;g[LY]+=.35}
      for(const m of cue?.moves||[])if(m.g==='shut')g[SHUT]=max(g[SHUT],smooth(m.at,m.at+.3,t)*(1-smooth(m.at+m.hold,m.at+m.hold+.4,t)))
      if(f.act?.held>.3){g[SHUT]=max(g[SHUT],.95*f.act.held);g[SMILE]+=.2}
      if(cue?.moves.some(m=>m.g==='down'&&t>m.at&&t<m.at+m.hold+.5))g[LY]-=.7
    }
    if(at){
      a1.copy(at);f.rider.head.worldToLocal(a1)
      const flat=max(.05,-a1.z)
      g[LX]+=clamp(-atan2(a1.x,flat)/.42,-1,1);g[LY]+=clamp(atan2(a1.y,hypot(a1.x,flat))/.38,-1,1)
    }
    g[LX]=clamp(g[LX],-1,1);g[LY]=clamp(g[LY],-1,1)
    // Lids follow the eyes down.
    if(g[SHUT]<1)g[SHUT]+=.38*max(0,-g[LY])
    face.settle(dt,this.calm)
  }
  // The head toward a point, as far as a neck goes; the chest follows part of the way, the gestures of the head on top.
  look(f,at,dt,now={beat:{},t:0,time:0}){
    const head=f.rider.head,a=f.act
    if(!head||!a)return
    const body=head.parent,x=a.x
    body.getWorldQuaternion(q)
    a1.set(0,0,-1).applyQuaternion(q)
    const chest=atan2(-a1.x,-a1.z)
    let want=chest,pitch=a.way==='down'?.8:0 // lying, the head rests
    // Over the other one's shoulder, not into the face.
    if(a.held>.3)at=null
    if(at){
      const dx=at.x-f.eye.x,dz=at.z-f.eye.z,flat=hypot(dx,dz)
      if(flat>.05){want=chest+clamp(wrap(atan2(-dx,-dz)-chest),-1.05,1.05);pitch=clamp(atan2(at.y-f.eye.y,flat),a.way==='down'?.42:a.bow<1&&!f.you?-.30:-.6,a.way==='down'?1:.5)
        // Feet stay; the trunk gives a part of the turn.
        const own=f.rider.root.rotation.y,part=a.way==='down'?0:clamp(wrap(atan2(-dx,-dz)-own)*.42,-.42,.42)
        a.turn+=(part-a.turn)*(this.calm?1:1-Math.exp(-dt*3.2))}
    }
    const g=a.gaze??={yaw:want,pitch},k=this.calm?1:1-Math.exp(-dt*7)
    g.yaw+=wrap(want-g.yaw)*k;g.pitch+=(pitch-g.pitch)*k
    q2.setFromEuler(e.set(clamp(g.pitch+x[PITCH],-.85,a.way==='down'?1.1:.6),g.yaw+x[YAW],x[TILT],'YXZ'))
    head.quaternion.copy(q.invert()).multiply(q2)
    // The same turn is also written with every sign the other way round; from there the way to no turn at all goes through nothing.
    const neck=f.face?.u.uNeck.value.copy(head.quaternion).conjugate();if(neck?.w<0)neck.set(-neck.x,-neck.y,-neck.z,-neck.w)
    head.updateMatrixWorld(true)
    this.express(f,at,dt,now)
  }
}

// ---- the face ----------------------------------------------------------------------------------------------------
// One baked head (cabin-clothing.js faceParts) that moves: the vertex shader shifts brows, lids, eyes, cheeks, jaw and the
// corners of the mouth, and the lips are painted on the skin where they are open. One draw, and nothing to upload.
const {SKIN,HAIR,IRIS,GLINT,LID,UNDER,STILL,WHITE,NECK}=ACT
// Call on the parts of a face before they are baked: adds the lids and says which vertex is what.
export function faceTags(h,skin,fem=.5){
  const tags=h.parts.map(g=>({n:g.attributes.position.count,id:g.userData.act??STILL,detail:g.userData.detail}))
  // Lids: strips from the socket to the lashes, laid over the eyeball by the shader. Row 7 is the thickness of the edge, 8 and 9 the lashes.
  const flesh=new T.Color(skin).lerp(new T.Color('#a84f41'),.10),lash=new T.Color('#1d1512'),cols=10
  for(const id of [LID,UNDER]){
    const p=[],col=[],ix=[],v=[]
    for(const s of [-1,1]){
      const at=p.length/3
      for(let j=0;j<=9;j++)for(let i=0;i<=cols;i++){
        const u=i/cols*2-1
        p.push(s*(eye.x+u*.0185),eye.y,.08+(id===LID?.0034+.0026*fem:.0014+.0010*fem)*(.45+.55*smooth(-.7,.6,u)));v.push(j/10)
        const c=flesh.clone().multiplyScalar(id===LID?[.80,.88,.97,1,1,.97,.90,.78][min(j,7)]:[.90,.95,.99,1,1,1,1.02,1.02][min(j,7)])
        // The edge is skin in shadow with the roots of the lashes in it; the lashes themselves are single hairs (faceMaterial).
        if(j===7)c.lerp(lash,id===LID?.62+.18*fem:.16);else if(j===6&&id===LID)c.lerp(lash,.10)
        if(j>7)col.push(...strandAt(i/cols,j-8,id===LID?96:56,s>0?.3:.6));else c.toArray(col,col.length)
        // The lashes are a sheet of their own.
        if(i&&j&&j!==8){const k=at+j*(cols+1)+i,out=s>0===(id===LID);ix.push(...out?[k,k-cols-1,k-1,k-1,k-cols-1,k-cols-2]:[k,k-1,k-cols-1,k-1,k-cols-2,k-cols-1])}
      }
    }
    const g=new T.BufferGeometry().setIndex(ix).setAttribute('position',new T.Float32BufferAttribute(p,3)).setAttribute('color',new T.Float32BufferAttribute(col,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(p.map((_,i)=>i%3===2?1:0),3))
    h.add(g,null);tags.push({n:v.length,id,v})
  }
  return tags
}
const mouthShape=`
uniform float uFull;
// The lips: how wide and where their line runs at |x|/W=t, and how thick the upper and the lower are.
float lipWide(){return .0246*(1.+.15*uMouth.y*(1.-.6*max(uMouth.z,0.))+.09*max(uMouth.z,0.)-.34*uMouth.w);}
float lipLine(float t,float smile){return -.0645+mix(.0062,.0084,step(0.,smile))*smile*(t*t*mix(1.,t,.35)-.18)-.0010*(1.-t);}
vec2 lipThick(float t,float s){return vec2(.0060*uFull*pow(s,.7)*(1.-.22*exp(-t*t*60.)),.0078*uFull*pow(s,.8))*(1.+.45*uMouth.w);}`
const field=`
uniform vec4 uMouth,uBrow,uEye,uNeck;uniform vec2 uMore;
attribute float act;attribute vec2 skinAt;varying vec2 vSkin;varying vec3 vRest,vSmooth;varying float vAct,vLid;
${mouthShape}
vec3 turned(vec3 p,vec4 q){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}
float hill(float d,float w){return exp(-d*d/(w*w));}
const vec3 EYE=vec3(${eye.x},${eye.y.toFixed(4)},${eye.z}),BALL=vec3(${eye.a},${eye.b},${eye.c});
float ball(vec2 d,float up){vec2 q=d/(BALL.xy+up);return EYE.z-${eye.turn}*d.x+(BALL.z+up)*sqrt(max(0.,1.-dot(q,q)));}
// The skin round the mouth, on the cheeks and over the brows, by where it was at rest. q looks along +z.
vec3 flesh(vec3 q){
  vec3 o=q;float ax=abs(o.x),sx=o.x<0.?-1.:1.,open=uMouth.x,smile=uMouth.z*(1.+.12*sx),inner=1.-smoothstep(.016,.050,ax),fore=smoothstep(.02,.05,o.z);
  // Lips stand out from their bed, thickest near the line between them, which draws in; open, the dark behind them falls back.
  float W=lipWide(),t=ax/W;
  if(t<1.25&&fore>0.&&o.y>-.085&&o.y<-.045){
    float s=sqrt(max(0.,1.-t*t)),d=o.y-lipLine(min(t,1.),smile),up=.0034*open*s,low=.0088*open*s;vec2 k=lipThick(t,s)+1e-5;
    float a=clamp((d-up)/k.x,0.,1.35),b=clamp((-low-d)/k.y,0.,1.35);
    float over=d>up?.0036*sin(min(1.,.22+a*.78)*3.1416)*step(a,1.)+.0009*hill(a-1.,.16):0.,under=d<-low?.0050*sin(min(1.,.20+b*.80)*3.1416)*step(b,1.):0.;
    q.z+=(over+under)*s*(.55+.5*uFull);
    q.z-=.0010*hill(d,.0009+.3*open*.004)*(1.-smoothstep(.95,1.2,t))+.0075*smoothstep(0.,.0012,min(d+low,up-d))*step(.02,open)*s;
  }
  q.y-=(.0125*open+.002*uMouth.w)*smoothstep(-.058,-.078,o.y)*smoothstep(-.03,.03,o.z);
  float c=hill(ax-.026,.012)*hill(o.y+.063,.012)*fore;
  q.x+=sx*c*(.0050*smile+.0035*uMouth.y-.0065*uMouth.w);q.y+=c*(.0060+.0030*step(0.,smile))*smile;q.z-=c*.0062*max(smile,0.);
  q.z+=.0055*uMouth.w*hill(o.x,.016)*hill(o.y+.0645,.013)*fore;
  // A smile lifts the cheek and folds the skin beside the wing of the nose.
  float k=hill(ax-.045,.017)*hill(o.y+.025,.017)*fore,raise=max(uBrow.w,0.);
  q.y+=.0066*uBrow.w*k;q.z+=.0070*uBrow.w*k;
  float along=clamp((-.036-o.y)/.026,0.,1.);
  q.z-=.0019*min(raise,1.)*hill(ax-mix(.0205,.0325,along),.0028)*smoothstep(-.068,-.058,o.y)*smoothstep(-.030,-.040,o.y)*fore;
  // Brows and the skin that carries them; lines across the forehead when they go up, between them when they knit.
  float b=hill(o.y-.030,.016)*(1.-smoothstep(.052,.074,ax))*fore;
  q.y+=b*(.0068*uBrow.x+inner*(.0046*uBrow.y-.0048*uBrow.z)-(1.-inner)*(.0022*uBrow.y-.0012*uBrow.z));q.x-=sx*b*inner*.0036*uBrow.z;q.z+=.0022*b*inner*uBrow.z;
  float wy=o.y-9.*o.x*o.x;q.z-=.0010*hill(mod(wy-.040,.0105)-.00525,.0018)*smoothstep(.040,.046,o.y)*(1.-smoothstep(.066,.074,o.y))*(1.-smoothstep(.024,.046,ax))*(max(uBrow.x-.3,0.)+.45*uBrow.y*(1.-smoothstep(.012,.032,ax)))*fore;
  q.z-=.0018*hill(ax-.0062,.0016)*smoothstep(.010,.017,o.y)*(1.-smoothstep(.030,.040,o.y))*uBrow.z*fore;
  return q;
}
// How far under the edge of the upper lid a point of the eye lies.
float underLid(vec2 d){float u=clamp(d.x/.0154,-1.,1.),w=sqrt(1.-u*u);return .05*d.x+mix(.0051+.0034*uMore.x+.0022*uEye.w-.0010*uBrow.w,-.0040,uEye.x)*pow(w,.85)*(1.-.12*u)-d.y;}
vec3 acting(vec3 q,float a){
  float ax=abs(q.x),sx=q.x<0.?-1.:1.,id=floor(a+.01);
  if(id==${SKIN}.||id==${HAIR}.)return flesh(q);
  if(id==${IRIS}.||id==${GLINT}.){
    vec2 d=vec2(q.x-sx*EYE.x,q.y-EYE.y),to=d+(id==${IRIS}.?1.:.45)*vec2(.0070*uEye.z,.0030*uEye.w);
    vec2 side=vec2(sx,1.);return vec3(sx*EYE.x+to.x,EYE.y+to.y,q.z-ball(d*side,0.)+ball(to*side,0.));
  }
  if(id==${LID}.||id==${UNDER}.){
    float row=floor((a-id)*10.+.5),v=min(row,7.)/7.,u=clamp((ax-EYE.x)/.0185,-1.,1.),dx=(ax-EYE.x)*mix(1.,.835,smoothstep(0.,.8,v));
    float wide=sqrt(max(0.,1.-u*u)),arch=pow(wide,.85)*(1.-.12*u),lash=row>8.5?q.z-.08:0.,puff=.0016+.0006*sin(v*3.14);
    float edge,far,tilt=.05*dx;
    if(id==${LID}.){far=.0128*wide;edge=mix(.0051+.0034*uMore.x+.0022*uEye.w-.0010*uBrow.w,-.0040,uEye.x)*arch;edge=min(edge,far-.001*wide);}
    else{far=-.0112*wide;edge=mix(-.0048+.0040*uEye.y+.0008*uEye.w,-.0043,uEye.x)*arch;}
    vec2 d=vec2(dx,tilt+mix(far,edge,row>6.5?1.:row/6.));
    float z=ball(d,row==7.?.0002:puff*mix(.55,1.,v));
    if(row<.5)z-=.0034;
    // Lashes: out over the eye, and up or down at the tips.
    if(row>8.5){float up=id==${LID}.?mix(.55,-.65,uEye.x):-.7;d.y+=lash*up;d.x+=lash*.35*u;z+=lash*.85;}
    return vec3(sx*(EYE.x+d.x),EYE.y+d.y,z);
  }
  return q;
}`
const paint=`
uniform vec4 uMouth,uBrow,uEye;uniform vec3 uLip;uniform sampler2D uSkin,uSkinTurn;uniform mat3 normalMatrix;varying vec2 vSkin;varying vec3 vRest,vSmooth;varying float vAct,vLid;${mouthShape}`
const lips=`
if(vAct<.5)diffuseColor.rgb=texture2D(uSkin,vSkin).rgb;
// The upper lid and its lashes shade the eye under them.
if(abs(vAct-float(${IRIS}))<.5||abs(vAct-float(${WHITE}))<.5)diffuseColor.rgb*=mix(vec3(.30,.24,.23),vec3(1.),smoothstep(-.0004,.0058,vLid));
if(vAct<.5&&vRest.z>.03){
  float x=vRest.x,ax=abs(x),y=vRest.y,open=uMouth.x,smile=uMouth.z*(1.+.12*sign(x)),aa=fwidth(y)*.8+.00015;
  float W=lipWide(),t=clamp(ax/W,0.,1.),s=sqrt(1.-t*t),up=.0034*open*s,low=.0088*open*s,d=y-lipLine(t,smile);vec2 thick=lipThick(t,s);float tu=thick.x,tl=thick.y;
  float inW=1.-smoothstep(W-.0012,W+.0004,ax);
  // Their red fades into the skin: outward over a millimetre or two, more toward the corners.
  float soft=aa+.0010+.0008*t;inW=1.-smoothstep(W*.80,W+.0006,ax);
  float upper=smoothstep(up-aa,up+aa,d)*(1.-smoothstep(up+tu-soft*1.7,up+tu+soft*.7,d));
  float under=smoothstep(-low-tl-soft*.7,-low-tl+soft*1.9,d)*(1.-smoothstep(-low-aa,-low+aa,d));
  diffuseColor.rgb=mix(diffuseColor.rgb,uLip*(.80+.10*(d-up)/max(tu,.0005)),upper*inW*.86);
  diffuseColor.rgb=mix(diffuseColor.rgb,uLip*(1.02+.16*exp(-pow((d+low+tl*.45)/.0014,2.))),under*inW*.74);
  // Between the lips: the dark, the upper teeth, a tongue; shut, one soft line that runs a little past the corners.
  inW=1.-smoothstep(W-.0012,W+.0004,ax);
  float gap=smoothstep(-low-aa,-low+aa,d)*(1.-smoothstep(up-aa,up+aa,d))*inW*smoothstep(.02,.10,open);
  vec3 inside=vec3(.055,.012,.012);
  float teeth=smoothstep(up-.0034,up-.0026,d)*(1.-smoothstep(.66,.82,t));
  inside=mix(inside,vec3(.44,.40,.34)*(1.-.45*t),teeth*smoothstep(.10,.30,open+.25*uMouth.y)*(1.-.7*clamp(uMouth.w,0.,1.)));
  inside=mix(inside,vec3(.30,.07,.07),(1.-smoothstep(-low+.0015,-low+.0035,d))*(1.-t));
  diffuseColor.rgb=mix(diffuseColor.rgb,inside,gap);
  float shut=(1.-smoothstep(.0003,.0011+aa,abs(d)))*(1.-smoothstep(W-.001,W+.0022,ax))*(1.-smoothstep(.04,.16,open));
  diffuseColor.rgb=mix(diffuseColor.rgb,uLip*.38,shut*.55*(1.-.45*t));
  // Crow's feet come and go with the cheeks; the other lines are folds in the skin itself.
  float crow=exp(-pow((mod(y+.012,.007)-.0035)/.0009,2.))*smoothstep(.054,.058,ax)*(1.-smoothstep(.064,.069,ax))*step(-.012,y)*step(y,.016)*max(uBrow.w-.3,0.);
  diffuseColor.rgb*=1.-.16*crow;
}`
// open, wide, smile, pucker | brows up, inner ends up, knitted, cheeks | lids shut, lower lids up, look x, look y | eyes wide
export const OPEN=0,WIDE=1,SMILE=2,PUCKER=3,UP=4,INNER=5,KNIT=6,CHEEK=7,SHUT=8,LOWER=9,LX=10,LY=11,AGAPE=12,F=13
const pull=[26,20,5,22,7,6,7,5,30,6,26,24,7]
const looks={
  plain:{[SMILE]:.30,[SHUT]:.05},
  warm:{[SMILE]:.85,[CHEEK]:.95,[UP]:.30,[LOWER]:.72,[SHUT]:.16},
  joy:{[SMILE]:.92,[CHEEK]:1.1,[UP]:.60,[LOWER]:.70,[SHUT]:.10,[OPEN]:.26},
  sad:{[SMILE]:-.34,[INNER]:.70,[UP]:.08,[SHUT]:.30,[LOWER]:.12},
  worry:{[SMILE]:-.18,[INNER]:.50,[KNIT]:.35,[UP]:.35,[SHUT]:.05,[LOWER]:.2},
  surprise:{[SMILE]:.12,[UP]:1,[AGAPE]:.9,[OPEN]:.16},
  stern:{[SMILE]:-.28,[KNIT]:.8,[LOWER]:.35,[SHUT]:.16},
  effort:{[SMILE]:-.2,[KNIT]:1,[LOWER]:.95,[SHUT]:.42,[CHEEK]:.85,[WIDE]:.7,[INNER]:.35}
}
// The mouth of a letter: open, wide, pucker.
const letters={a:[.75,.25,0],e:[.42,.6,0],i:[.28,.75,0],o:[.6,-.1,.65],u:[.32,-.2,.9],y:[.3,.5,.1],m:[0,0,.05],b:[0,0,.1],p:[0,0,.1],f:[.08,.25,0],v:[.10,.25,0],w:[.2,-.2,.8],l:[.35,.2,0],r:[.25,0,.35],
  s:[.12,.55,0],z:[.12,.5,0],c:[.15,.4,0],t:[.16,.35,0],d:[.2,.3,0],n:[.18,.3,0],k:[.26,.25,0],g:[.26,.2,0],h:[.35,.2,0],j:[.18,0,.5],q:[.2,0,.6],x:[.15,.45,0]}
const quietMouth=[0,0,0]
export function mouthOfText(text,u){return u<0||u>=1?quietMouth:letters[text[Math.floor(u*text.length)].normalize('NFD')[0].toLowerCase()]||quietMouth}
// What a recorded line does to the mouth, 50 times a second: loudness opens it, a dark sound rounds it, a bright one spreads it
// and a hiss nearly shuts it on the teeth. Read once from the samples audio.js say() keeps.
const heard=new WeakMap()
export function mouthOfVoice(speech){
  let out=heard.get(speech.data)
  if(out)return out
  const {data,rate}=speech,step=max(1,Math.round(rate/50)),n=Math.ceil(data.length/step),k=hz=>1-Math.exp(-2*PI*hz/rate),A=k(420),B=k(1100),C=k(2900)
  out=new Float32Array(n*3);let a=0,b=0,c=0,top=1e-6
  const bands=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    let dark=0,mid=0,bright=0,hiss=0
    for(let j=i*step,e=min(data.length,j+step);j<e;j++){const x=data[j];a+=(x-a)*A;b+=(x-b)*B;c+=(x-c)*C;dark+=a*a;mid+=(b-a)**2;bright+=(c-b)**2;hiss+=(x-c)**2}
    bands.set([dark,mid,bright,hiss],i*4);top=max(top,dark+mid+bright)
  }
  for(let i=0;i<n;i++){
    const [dark,mid,bright,hiss]=bands.subarray(i*4,i*4+4),all=dark+mid+bright+hiss+1e-9,loud=clamp(sqrt((dark+mid+bright)/top)*1.25),s=smooth(.45,.8,hiss/all)*smooth(.02,.08,sqrt(all/top))
    out[i*3]=loud*(1-.75*s)*(.45+.75*smooth(.12,.45,mid/all));out[i*3+1]=max(s*.6,loud*1.3*smooth(.10,.35,bright/all));out[i*3+2]=loud*smooth(.55,.85,dark/all)*.8
  }
  heard.set(data,out)
  return out
}
// What a face is doing: each part moves toward `goal` at its own pace; show() puts it on the head that is worn.
export class Springs{
  constructor(){this.x=new Float64Array(F);this.v=new Float64Array(F);this.goal=new Float64Array(F);this.fresh=true}
  settle(dt,still){
    const {x,v,goal}=this
    for(let i=0;i<F;i++){
      if(this.fresh||still){x[i]=goal[i];v[i]=0;continue}
      const w=pull[i],s=x[i]-goal[i],k=Math.exp(-w*dt),t=(v[i]+w*s)*dt
      v[i]=(v[i]-w*t)*k;x[i]=goal[i]+(s+t)*k
    }
    this.fresh=false
    this.show()
  }
}
export class Face extends Springs{
  constructor(mesh,tags,skin,full=.4){
    super()
    const g=mesh.geometry,n=g.attributes.position.count,act=new Float32Array(n).fill(STILL),at=new Float32Array(2*n);let k=0,detail
    for(const t of tags){if(t.detail){detail=t.detail;at.set(detail.uv,2*k)}for(let i=0;i<t.n;i++)act[k++]=t.id+(t.v?.[i]||0)}
    g.setAttribute('act',new T.BufferAttribute(act,1)).setAttribute('skinAt',new T.BufferAttribute(at,2))
    const u=this.u={uMouth:{value:new T.Vector4()},uBrow:{value:new T.Vector4()},uEye:{value:new T.Vector4()},uMore:{value:new T.Vector2()},uNeck:{value:new T.Quaternion()},uSkin:{value:detail.colour},uSkinTurn:{value:detail.normal},uLip:{value:new T.Color(skin).lerp(new T.Color('#9c4440'),.24+.40*full)},uFull:{value:.72+.4*full}}
    const m=mesh.material,skinShader=m.onBeforeCompile
    m.addEventListener('dispose',()=>{detail.colour.dispose();detail.normal.dispose()})
    m.onBeforeCompile=q=>{
      skinShader.call(m,q)
      Object.assign(q.uniforms,u)
      q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\n'+field)
        .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
vec3 rest=vec3(-position.x,position.y,-position.z),moved=acting(rest,act);vRest=rest;vAct=act;vSkin=skinAt;vSmooth=normal;vLid=underLid(vec2(abs(moved.x)-EYE.x,moved.y-EYE.y));
if(act<.5){vec3 n0=vec3(-objectNormal.x,objectNormal.y,-objectNormal.z),t1=normalize(cross(n0,vec3(.13,.97,.21))),t2=cross(n0,t1);
  vec3 bent=cross(flesh(rest+t1*.0009)-moved,flesh(rest+t2*.0009)-moved);bent=normalize(bent)*sign(dot(cross(t1,t2),n0));objectNormal=vec3(-bent.x,bent.y,-bent.z);}
else if(act<${UNDER+1}.&&act>=${LID}.){vec3 n0=(moved-vec3(rest.x<0.?-EYE.x:EYE.x,EYE.yz))/(BALL*BALL);objectNormal=normalize(vec3(-n0.x,n0.y,-n0.z));}
// The foot of the neck stays in the collar while its top goes with the head.
vec4 neck=normalize(mix(vec4(0.,0.,0.,1.),uNeck,act>${NECK}.-.5?1.-smoothstep(-.150,-.070,position.y):0.));objectNormal=turned(objectNormal,neck);`)
        .replace('#include <begin_vertex>','vec3 transformed=turned(vec3(-moved.x,moved.y,-moved.z),neck);')
      q.fragmentShader=q.fragmentShader.replace('#include <common>','#include <common>\n'+paint).replace('#include <color_fragment>','#include <color_fragment>\n'+lips)
        // What the few points of the skin leave out of its shape: how the finer one turns away from them.
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
if(vAct<.5)normal=normalize(normal+normalMatrix*(texture2D(uSkinTurn,vSkin).xyz*vec3(-1.,1.,-1.)-normalize(vSmooth))*faceDirection);`)
    }
    m.customProgramCacheKey=()=>'story-face'
    this.skin=skin
  }
  show(){
    const {x,u}=this
    u.uMouth.value.set(x[OPEN],x[WIDE],x[SMILE],x[PUCKER]);u.uBrow.value.set(x[UP],x[INNER],x[KNIT],x[CHEEK]);u.uEye.value.set(clamp(x[SHUT]),x[LOWER],x[LX],x[LY]);u.uMore.value.set(x[AGAPE],0)
  }
}
