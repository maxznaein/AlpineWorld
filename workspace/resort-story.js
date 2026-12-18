// The lease. The co-op story for an online resort: a crew signs a
// one-winter lease on a hill that was shut, and an inspector signs the
// pistes open one at a time. The reducer runs on the server before each
// versioned save and may run again on a write race, so everything here is
// pure: no clock, no randomness, no I/O, inputs never changed, and nothing
// throws whatever the event looks like. docs/CO-OP-STORY.md has the outline.
import {mountains} from '../src/trails.js'

export const version=2
export const roles=['rescue','crew','school','scout','supplies','survey']
// The lodge after the k-th signature asks order[k-1]. An answer the lead
// never gives before the next shift goes the way of `unsaid`.
export const decisions=Object.freeze({tickets:['sell','free','rope'],kid:['cat','radio','school'],
  pay:['wage','share','quiet'],pump:['one','valley','lot'],next:['again','coop','keys']})
export const order=Object.keys(decisions)
const unsaid={tickets:'rope',kid:'pots',pay:'quiet',pump:'one',next:'again'}
const projects=['workshop','snow','patrol'],costs={workshop:80,snow:100,patrol:135}
// Who is on each hill: lodge keeper, cat driver, inspector, the girl, the
// inspector's office, who grants the lease, households in the village.
// Vento is the winter the village took its lifts on, a generation before
// "One winter at Vento": the girl is Margit, the driver is old Pichler.
const places=[
  ['Agnese','Pichler','Vanzo','Margit','the province','the mayor','thirty-eight'],
  ['Odile','Firmin','Rey','Maëlle','the canton','the commune','twenty-seven'],
  ['Barb','Lyle','Dhillon','Jess','the province','the town','forty-four'],
  ['Fumiko','Tetsu','Ogawa','Nao','the prefecture','the town office','thirty-three'],
  ['Josiane','Aimé','Perrin','Lou','the préfecture','the mairie','twenty-nine'],
  ['Ragnhild','Arne','Lund','Ingrid','the county','the council','nineteen'],
  ['Ngaire','Murray','Parata','Tess','the regional office','the district council','sixteen'],
  ['Ishbel','Sandy','Rennie','Eilidh','the council','the estate','twenty-three'],
  ['Rosa','Lalo','Fuentes','Anto','the region','the municipality','thirty-one']
]
const nowhere=['Anna','Jon','Weiss','Mia','the region','the council','thirty']
export function cast(mountain){
  const [lodge,driver,inspector,girl]=places[mountain]||nowhere
  return {lodge,driver,inspector,girl}
}

// Every text is plain. {L} {C} {I} {K} are the four people, {M} the
// mountain, {N} the piste being worked, {P} the one signed last, {a} a
// rider's nickname. A card is one moment and at most 500 characters.
const prologue='The lifts at {M} didn’t turn last winter. {I}, the inspector from {O}, shut them, and the company left rather than fix anything. Now there’s a lease for one winter with your names on it.\n{L} kept the lodge stove lit anyway. {C} kept the snowcat alive, unpaid. Nobody told him to stop.\n{I} signs the pistes open one at a time. Each needs three different jobs logged.\n{I}: “I don’t mind which three. I count.”'
// The lodge after each signature: [heading, scene, labels for the choices].
const chapters=[null,
  ['One','{I} skied {P} twice, measured something with a folding rule, and signed.\n{I}: “One. You’re legal on {P}. Nowhere else.”\nBy dark there were four cars in the car park with their engines running. Somebody had seen the cat’s lights.\n{L}: “They’ll be at my window at eight asking if it’s true. What am I telling them?”',
    {sell:'Sell tickets. One piste, half price.',free:'Locals ski free until all five are open.',rope:'The rope stays up until all five are signed.'}],
  ['The girl by the stove','Two. {I} signed {P} without taking her skis off.\nThere’s a girl of fifteen by the stove with her own boots and a list. {K}. Every Sunday the hill was shut she walked up it carrying her skis.\n{K}: “Third pole below the bend on {N} is on the wrong side. I can work. Not for nothing.”\n{L}: “She’s my sister’s. Don’t let that decide it.”',
    {cat:'She rides in the cat with {C}.',radio:'She runs the base radio and the board.',school:'School first. She can ski here like anyone.'}],
  ['Fourteen months','Three. {I} signed {P} on the bonnet of her car, because the bar was covered in your gloves.\n{L} waited until {C} had gone out to the cat.\n{L}: “He’s owed fourteen months. The company never paid him for the shut winter and he never stopped coming in. He won’t ask. He hasn’t even been on skis since. So you lot say something, or nobody does.”',
    {wage:'Back pay, a bit every week, starting now.',share:'Put his name on the lease. Equal share.',quiet:'He hasn’t asked. Leave it.'}],
  ['Number Two','Four. {I} signed {P} and stood looking at the cat. Its engine cover was off and {C}’s legs stuck out underneath.\n{C}: “Hydraulic pump. No blade, no tiller.”\nThe cat is Number Two. Number One is behind the garage under a tarpaulin.\n{C}: “One has the same pump. I’m not saying take it.”\n{I}, to nobody: “I can’t tell you the depot sells its spares tonight. Lot nine.”',
    {one:'Take the pump out of Number One.',valley:'Borrow one from the big lifts down the valley.',lot:'Send {L} to the depot auction. Lot nine.'}],
  ['Five','{I} skied {P} top to bottom without stopping, which she has never done.\n{I}: “Five. That’s the hill.” She signed, and kept hold of the pen. “I shut this place on a Tuesday. It took four minutes. I’ve wanted the other form ever since.”\n{L}: “The lease stops when the snow does. {Ww} wants to know by Friday who has it next winter.”',
    {again:'Sign again. Same names, next winter.',coop:'A co-operative. One share a household.',keys:'One winter was the deal. Hand back the keys.'}]
]
// What an earlier answer has turned into by the next signature.
const since={
  tickets:{sell:'Eleven tickets yesterday. One man wanted his money back because it was the same piste each time. {L} sold him another.',
    free:'Nineteen locals on the hill yesterday. Somebody left a crate of apples at the lodge door, no note.',
    rope:'Six cars in the car park this morning. Nobody gets out. They watch the cat.',
    none:'Nobody told {L} what to say at the window, so she said “soon” and pulled the blind.'},
  kid:{cat:'{K} has learned to grease the tiller. {C} says she uses too much. He says it twice a day, so he’s checking.',
    radio:'{K} has given everybody a call sign. {C} is “Two”. So is the cat. She says it’ll be obvious which.',
    school:'{K} comes up after school and stands at the fence with a notebook. She has logged every lift stop since Monday.',
    pots:'Nobody said yes or no to {K}, so she’s washing pots in the lodge and hearing everything.'},
  pay:{wage:'{C} has had three envelopes now. The cat has had a fan belt, two hoses and a seat.',
    share:'{C} has read the lease twice since his name went on it. He’s corrected the spelling.',
    quiet:'The letter from the valley is still in {C}’s jacket. It has moved to the inside pocket.',
    none:'Nobody said a word to {C}. A letter from the big lifts down the valley sticks out of his jacket.'},
  pump:{one:'The cat says 12 on the door now. {C} groomed {P} twice with it and wouldn’t say why.',
    valley:'The borrowed pump whines on the steep bit. {C} says it’s homesick.',
    lot:'Half the car park is wearing two left-hand gloves. {I} hasn’t asked.',
    none:'Nobody chose, so {C} took the pump out of One by himself, at night, and painted a 1 in front of the 2.'}
}
// What happens in the lodge once the lead has answered: [heading, scene].
const replies={
  tickets:{
    sell:['The window','{L} found the old ticket roll in a biscuit tin. The price on it is eleven years out of date. She has decided that’s the half price.\n{C}: “Half price for a fifth of a hill.”\n{L}: “I’d call that generous.”\n{C}: “I’d call it a fifth.”'],
    free:['The window','{L} wrote LOCALS FREE on the back of a soup menu and taped it in the window.\n{C}: “Define local.”\n{L}: “Anyone who knows where the pump house key is.”\n{C}: “That’s three people and one of them is me.”\n{L}: “Then it’ll be a quiet morning.”'],
    rope:['The window','{C} hung the CLOSED sign back on the rope himself, and straightened it.\n{C}: “One piste isn’t open. One piste is a rumour.”\n{L}: “Then I tell them ‘soon’. I’ve said ‘soon’ through that window for a year. I’m good at it.”']},
  kid:{
    cat:['{K}','{C} looked at her for some time.\n{C}: “Seat’s on the left. Bring a cushion. The heater does one foot.”\n{K}: “Which foot?”\n{C}: “Depends on the day.”\nShe was in the cat before he’d found his gloves.'],
    radio:['{K}','{L} gave her the base set, the chalk and the stool.\n{K}: “Call signs. You can’t all be ‘me’.”\nBy the afternoon every pole on {N} had a number on the board, and there was a new column headed LATE.'],
    school:['{K}','{K} took it without arguing, which worried {L}.\n{L}: “She’ll be back on Saturday with a pass and a notebook.”\n{K}, from the door: “Third pole below the bend. Wrong side.”']},
  pay:{
    wage:['The envelope','{L} put the first envelope on the seat of the cat. {C} brought it back in.\n{C}: “What’s this.”\n{L}: “Wages. Last February’s. We’re doing them in order.”\nHe took it out again. By morning the cat had a new fan belt and the envelope was in the stove, empty.'],
    share:['The lease','{L} wrote his name on the lease under yours before he could see what she was doing.\n{C}: “I don’t sign things.”\n{L}: “It’s signed. It’s my writing, but it’s your name.”\n{C}: “Then put down that the garage roof leaks.”\n{L}: “Partners mend their own roof.”'],
    quiet:['Soup','Nobody said anything. {C} came in, looked at everybody not saying it, and ate his soup standing up.\n{C}: “What.”\n{L}: “Nothing.”\nThere’s a letter in his jacket from the big lifts down the valley. It has been there a week. He hasn’t hidden it very well.']},
  pump:{
    one:['One','{C} took the tarpaulin off Number One himself and didn’t want help. Getting the pump out took an hour, and most of that was standing.\n{C}: “My father drove that.”\nBy midnight Two was running. He had painted a 1 on the door in front of the 2.\n{L}: “Twelve?”\n{C}: “It’s not a joke.”'],
    valley:['The loan','A man from the big lifts drove the pump up himself, in a company jacket, and stayed for lunch. He looked at everything. He counted the towers.\nThe man: “Heated workshop, where I am. Four mechanics.”\n{C}: “Four. What do they all do?”\nThe pump’s in and the cat runs. The man left his card on the bar.'],
    lot:['Lot nine','{L} came back from the depot at ten with the pump on the passenger seat, belted in.\n{L}: “Lot nine was the pump and forty left-hand gloves. They wouldn’t split it.”\n{C} had it fitted by one. {I} has been told nothing, and has said twice that she knows nothing.\nThere’s a box by the door. Help yourselves. Left hands only.']}
}
// The card the big lifts left, by what was said to the driver.
const card={wage:'{L} is using it to level the table.',share:'{L} is using it to level the table.',quiet:'{C} put it in his jacket, with the letter.'}
// The last scene: what was signed, the driver, what he was owed, the inspector.
const finale={
  next:{again:'You signed for next winter on the bar, between the soup and the salt. {L} witnessed it in the wrong box and initialled the mistake.',
    coop:'There’s a list on the lodge door: one share a household. {Hh} names by dark. {L}’s is first. The second says “{C}, when asked”, in her writing.',
    cooped:'There’s a list on the lodge door: one share a household. {Hh} names by dark. {L}’s is first. The second is {C}’s, in his own writing.',
    keys:'You hung the keys back on the hook by the stove, where they were in the autumn.\n{L}: “I’ll keep the stove in. It’s what I do.”',
    none:'Nobody answered by Friday, so {L} signed your names for next winter herself. She did a different signature for each of you.'},
  skis:'Next morning {C} came out of the garage on a pair of two-metre-five skis with no varnish left on the tips, and took the first chair without looking at anyone.',
  pay:{wage:'He paid for his ticket. With an envelope.',share:'He didn’t buy a ticket. He says partners don’t.',quiet:'The letter from the valley was in the stove by nine. {L} found the stamp.'},
  form:'{I} came up at ten with skis and no folder. She bought a day ticket and counted her change.'
}
// Later days, one a signature: the girl, the window, the mountain itself.
const codas={
  kid:{cat:'{C} let {K} park the cat. In the yard, four metres, with him standing in front of it. She did it in one.\n{C}: “Again.”\nShe has now done it eleven times.',
    radio:'{K} calls first chair on the radio at eight exactly, every morning. {L} has stopped looking at the clock. {I} set her watch by it and says she didn’t.',
    school:'{K} was first in the queue on the first whole morning, with the exact money. Season pass number 1. She asked why the number wasn’t stamped straight.',
    pots:'{K} has stopped washing pots. Nobody hired her and nobody remembers her starting, but she has the key to the pole store and a pencil behind her ear.'},
  tickets:{sell:'The old ticket roll ran out on the first whole Saturday, with a queue at the window. {L} sold the rest of the day on the backs of soup menus, signed.',
    free:'Locals still ski free. It costs {L} forty tickets a day. So far she’s been paid two sacks of potatoes, a load of firewood and a goat she didn’t ask for.',
    rope:'The day the rope came down there were ninety cars. {L} ran out of soup at eleven and bread at twelve, and served the afternoon on apologies.'},
  place:[
    '{L} rings the bar bell for lunch at half past eleven, whoever is on the hill and whatever they’re doing. {K} has not been late for it once.',
    'Minus nineteen at the top station this morning. {C} says the cat started on the first turn. He has told everybody, one at a time.',
    'A school bus came up from town on Friday. {L} counted forty children on to the hill and forty-one off it. Nobody has claimed him. He seems happy.',
    'Sixty centimetres fell on Tuesday night. {C} groomed until five, looked back up the hill, and started again from the top.',
    'A man from the big lifts came up on his day off, paid full price and stayed for the last chair. He told {L} it was “quaint”. She’s had the word painted on a tray.',
    'It’s dark by two now. {C} has hung nine lamps down the home run on fence posts. {I} measured the gaps and said nothing, which is a pass.',
    'A kea took the rubber off the cat’s wipers, then the valve caps off {I}’s car. She has written it up. There is no box on the form for parrot.',
    'It blew sixty on Thursday and the CLOSED sign left for Norway. {L} says that’s the hill’s opinion on the matter.',
    'Two condors sat on the top station roof all Sunday. {C} says they’re waiting for the lift to break. {L} says they’re customers.']
}
// Once those are told, the hill just runs. One of these a day.
const after=[
  ['The second board','{L} has started a second board by the stove. The first is full: {opened} signatures, {stars} stars.\n{L}: “I’m not counting. I’m keeping a record. It’s different.”'],
  ['Next winter',{again:'Next winter’s lease is pinned up by the stove. It has your names on it and a soup stain the shape of the car park.',
    coop:'The list on the door has {H} households on it. {K} checks it for people who have signed twice. So far she’s found two, and a dog.',
    keys:'The keys are on the hook by the stove. Nobody has taken them down. Nobody has told you to stop coming in, either.'}],
  ['Day off','{I} doesn’t come up for the daily sheet any more. {L} signs it. {I} skis here on her day off, buys a ticket, and counts the poles on the way down.\n{I}: “Habit.”'],
  ['Inspection','{C} grooms {N} last now, at dawn, and then puts one track down the middle of it on the two-metre-fives.\n{L}: “That’s vandalism.”\n{C}: “It’s inspection.”']
]
// Back in the lodge with the piste still shut. The first visit of a day
// gets the day's own moment, later ones a word about the piste itself.
const first=['First tracks','{C} watched the whole shift from the garage door with his arms folded.\n{C}: “Nobody died.”\n{L}: “That’s him pleased. {jobs} on the form for {N}. {I} doesn’t round up.”']
const form=['The form','The form for {N} is on the bar, under the salt. Three boxes, {n} filled in.\n{C}: “She’ll want different handwriting in each.”\n{L}: “She’ll want a different job in each. Read it.”']
const between=[null,
  ['Tracks','There’s one track down the middle of {N}, put in before light, straight as a rule. {C} found it on his fresh corduroy.\n{C}: “Tourists.”\n{L}: “Tourists get up at nine.”'],
  ['Two metres five','The dawn track again, down the middle of {N}. {K} measured it with a pole.\n{K}: “Two metres five. Nobody has sold a ski that long since before I was born.”\n{C} went out to look at the cat.'],
  ['The pen','{I} has started leaving her pen on the bar between visits. {L} hasn’t mentioned it. She keeps it where the form goes.\n{L}: “She has shut four hills in her time. None of them came back. I think she’d like one to.”'],
  ['Listening','{C} runs the cat up {N} and back with his head out of the door, listening to the pump.\n{L}: “Well?”\n{C}: “It’s a pump.”\n{L}: “Is it a good pump?”\n{C}: “Ask me in March.”']
]
const grades=[
  '{N} is the gentle one.\n{I}: “Gentle is where people stop looking. So I look.”',
  '{N} has one bad corner.\n{C}: “Everybody finds it. That’s how you know where it is.”',
  '{N} is the steep one. {C} grooms it on the winch and doesn’t like being watched.\n{L}: “He does like it. He checks who’s watching.”',
  '{N} isn’t groomed and isn’t meant to be.\n{I}: “Ungroomed still gets signed. Poles, a snow depth, and a sled that can reach wherever somebody is lying.”',
  '{N} is the long way home.\n{L}: “Everybody ends the day on it, tired, in bad light, thinking about supper. Do that one properly.”'
]
const built={
  workshop:['The workshop','The lift workshop is the old ticket hut and two garage doors that don’t match. {C} built it in a day and a half.\n{C}: “Three walls and a roof.”\n{L}: “And the fourth?”\n{C}: “Weather.”',
    s=>choice(s,'kid')==='cat'?'{K} has a hook with her name on it. {C} spelled it wrong and she has left it.':
      choice(s,'pay')==='share'?'He has carved his initials in the bench. Partners can.':'The spare parts are off {L}’s bar at last. She has wiped it twice.'],
  snow:['Snow guns','Four snow guns came up on a flatbed, second-hand, from a hill that got a gondola. Three work.\n{C}: “The fourth leaks.”\n{L}: “Can you mend it?”\n{C}: “I can put it where I can see it.”',
    (s,c)=>c.mountain===0?'He has put it at tower six.':'It’s by the garage. It makes a small glacier every night and {L} salts it.'],
  patrol:['The patrol station','The patrol station is a shed with a stove, a stretcher rack and one window facing uphill. {I} inspected it for nine minutes.\n{I}: “Where does the sled live?”\n{L}: “On the rack.”\n{I}: “Good. Last time it was holding up a shelf.”',
    s=>said(s,'kid')==='radio'?'{K} has moved the base radio in and put a sign on the door: KNOCK.':'The sled used to live under the lodge stairs. {L} wants the space for potatoes.']
}
// If a project is built while the lodge is still waiting on the lead.
const waiting={tickets:'{L}: “Lovely. I still need something to say at that window.”',kid:'{K} is still standing by the stove, waiting.',
  pay:'{L}: “And nobody has said a word to {C} yet.”',pump:'The cat is still in pieces in the yard.',next:'{L}: “And {W} still wants a name by Friday.”'}
// One line each for what the last shift did, by job.
const lines={
  ace:{rescue:'{I} watched {a}’s sled come down from the road. She wrote “smooth” on the form and underlined it.',
    crew:'{C} walked {a}’s corduroy with a torch, looking for a stripe. He went back and looked again.',
    school:'{a}’s pupil wants to know if there’s a lesson tomorrow. And the day after.',
    scout:'Every pole on {a}’s sweep was where the map says. {I} checked the map.',
    supplies:'{a} brought the lift parts down so quietly that {C} opened the box to see if it was empty.',
    survey:'{a}’s snow survey had depths to the centimetre. {I} kept the sheet.'},
  fail:{rescue:'{a}’s casualty got bored and skied down by himself. {L} gave him soup.',
    crew:'{a} left the cat halfway up with its lights on. {C} hasn’t said anything, which is worse.',
    school:'{a}’s pupil says she learned a lot about standing still.',
    scout:'{a} missed half the poles. {I} counted the other half herself, out loud.',
    supplies:'{a}’s box of lift parts arrived as a box of smaller lift parts.',
    survey:'{a}’s snow survey came back as one word. The word was “deep”.'},
  first:{rescue:'First sled down this hill since it shut. {L} rang the bell behind the bar.',
    crew:'First time anyone but {C} has groomed here since it shut. He stood and looked at it for a while.',
    school:'First lesson on this hill since it shut. The pupil fell over nine times and wants a season pass.',
    scout:'First time the poles have been counted since {I} counted them shut.',
    supplies:'First spare parts down from the top station. {C} laid them out on the bar by size. {L} moved them.',
    survey:'First real entry in the snow book since it shut. The one before says “plenty”.'},
  nag:{rescue:'Nobody has pulled the sled yet. {I} keeps asking who would, and it isn’t a question.',
    crew:'Nobody has driven the cat except {C}. He has noticed. He hasn’t said he minds.',
    school:'There’s a list on the bar of eleven children who want a lesson. Nobody has picked it up.',
    scout:'Nobody has swept the marker poles. {I} mentions poles the way other people mention the weather.',
    supplies:'The spare lift parts are still at the top station. {C} says they’re maturing.',
    survey:'The snow book has had no entry since you came. {L} has been writing “white”.'},
  rich:{workshop:'{cr} credits in the tin, and {C} is still mending the cat on his back in the snow.',
    snow:'{cr} credits in the tin. {L} rattles it whenever anyone says “snow guns”. She says it a lot.',
    patrol:'{cr} credits in the tin, and the rescue sled still lives under the lodge stairs.'}
}
const hello=['{a} has just come in.\n{L}: “Boots off the bench. Soup’s on the stove.”','{a} is here. {L} has put out another bowl and added a line to the rota.']
const goodbye='{a} has gone down to the valley. {L} left the bowl out.'
const radio={work:'{who} has the base radio and the form for {N}: {n} of three so far.',signed:'{N}: three of three. {I} is walking up from the car park with the folder.',
  sheet:'The morning sheet for {N}: {n} of three. {L} signs it herself now.',chalked:'{N}: three of three. {L} has chalked it open.'}

const limit=500,counted=['none','one','two','three'],jobs=['Nothing','One job','Two jobs','Three jobs']
const kinds=['pro','ch','re','built','mid','epi','last','']
const whole=(v,max=1e6)=>Number.isFinite(v)?Math.max(0,Math.min(max,Math.floor(v))):0
// A nickname is the only thing a player wrote that ever reaches a card.
const alias=by=>typeof by?.alias==='string'?by.alias.replace(/[\u0000-\u001f\u007f<>{}]/g,' ').replace(/\s+/g,' ').trim().slice(0,21):''
const said=(s,id)=>decisions[id].includes(s.picks[id])?s.picks[id]:''
const choice=(s,id)=>said(s,id)||unsaid[id]
const upper=t=>t[0].toUpperCase()+t.slice(1)
const fill=(text,v)=>text.replace(/\{(\w+)\}/g,(all,k)=>k in v?v[k]:all)
// The scene always goes in. Lines around it go in while there is room.
function fit(scene,before=[],behind=[]){
  let room=limit-scene.length
  const take=l=>!!l&&l.length<room&&(room-=l.length+1,true)
  const a=before.filter(take),b=behind.filter(take)
  return [...a,scene,...b].join('\n').slice(0,limit)
}
// Any earlier or damaged checkpoint becomes a whole one. Missing means initial.
function load(previous){
  const o=previous&&typeof previous==='object'&&!Array.isArray(previous)?previous:{}
  const through=Number.isSafeInteger(o.through)&&o.through>0?o.through:0
  const pair=v=>Array.isArray(v)&&roles.includes(v[1])?[alias({alias:v[0]}),v[1]]:null
  const picks={},news={},n=o.news&&typeof o.news==='object'?o.news:{}
  for(const id of order)if(decisions[id].includes(o.picks?.[id]))picks[id]=o.picks[id]
  for(const k of ['ace','fail'])if(pair(n[k]))news[k]=pair(n[k])
  for(const k of ['first','nag'])if(roles.includes(n[k]))news[k]=n[k]
  if(projects.includes(n.rich))news.rich=n.rich
  return {version,through,at:o.at==='hill'?'hill':'lodge',
    card:kinds.includes(o.card)?o.card:through?'':'pro',ch:whole(o.ch),ask:order.includes(o.ask)&&!picks[o.ask]?o.ask:'',
    picks,mids:whole(o.mids),epi:whole(o.epi),shifts:whole(o.shifts),tin:whole(o.tin,9),aced:whole(o.aced,63),told:o.told===true,
    project:projects.includes(o.project)?o.project:'',won:Number.isInteger(o.won)&&o.won>=0&&o.won<5?o.won:-1,news,
    seen:Array.isArray(o.seen)?[...new Set(o.seen.filter(k=>typeof k==='string'&&/^[a-z0-9]{1,10}$/.test(k)))].slice(0,12):[],
    hi:alias({alias:o.hi}),bye:alias({alias:o.bye})}
}
function scene(context){
  const o=context&&typeof context==='object'?context:{},counts={}
  for(const r of roles)counts[r]=whole(o.counts?.[r])
  const list=v=>Array.isArray(v)?v.filter(x=>typeof x==='string'):[]
  return {day:Math.max(1,whole(o.day)),opened:whole(o.opened),credits:whole(o.credits),stars:whole(o.stars),counts,
    built:list(o.built),today:list(o.today).filter(r=>roles.includes(r)),round:whole(o.round),
    mountain:Number.isInteger(o.mountain)&&places[o.mountain]?o.mountain:-1,piste:whole(o.piste)%5}
}
export function newStory(){
  return load(null)
}
function apply(s,e,c){
  const who=alias(e.by),role=roles.includes(e.role)?e.role:''
  switch(e.type){
    case 'resort_created':s.at='lodge';break
    case 'member_joined':s.hi=who;s.bye='';break
    case 'member_left':s.bye=who;if(s.hi===who)s.hi='';break
    case 'shift_started':
      // Out of the door. Whatever the lodge was waiting to hear goes unsaid.
      Object.assign(s,{at:'hill',card:'',ask:'',project:'',news:{},hi:'',bye:'',shifts:Math.min(s.shifts+1,1e6)})
      break
    case 'duty_finished':
      if(!role)break
      if(e.success===true){
        // A three-star line is told once for each job, so it never comes round again.
        const bit=1<<roles.indexOf(role)
        if(e.stars>=3&&s.news.ace?.[1]!=='rescue'&&!(s.aced&bit)){s.news.ace=[who,role];s.aced|=bit}
        // On the first shift everything is a first, so nothing is.
        if(c.counts[role]===1&&s.shifts>1)s.news.first=role
      }else if(e.success===false)s.news.fail=[who,role]
      break
    case 'piste_opened':if(Number.isInteger(e.r)&&e.r>=0&&e.r<5)s.won=e.r;break
    case 'lodge_opened':{
      s.at='lodge'
      s.ask=''
      if(c.opened>s.ch&&c.opened<=5){
        s.ch=c.opened;s.mids=0;s.card='ch'
        if(!said(s,order[s.ch-1]))s.ask=order[s.ch-1]
      // Next winter went unanswered: the last scene is still owed, once.
      }else if(Math.max(c.opened,s.ch)>=5&&!s.told){s.ch=Math.max(c.opened,s.ch);s.mids=0;s.card='last';s.told=true}
      else if(c.opened>s.ch){s.ch=c.opened;s.mids=0;s.card='epi';s.epi=Math.min(s.epi+1,1e6)}
      else{s.card='mid';s.mids=Math.min(s.mids+1,1e6)}
      // A full tin and a job nobody has ever done each get said once, one
      // of them a visit. The tin counts as full when the crew could have
      // paid for the next project, went out instead, and still can.
      const want=projects.find(p=>!c.built.includes(p)),key='tin'+c.built.length
      const idle=c.opened>=2&&roles.find(r=>!c.counts[r]&&!s.seen.includes(r)&&s.news.fail?.[1]!==r)
      s.tin=want&&c.credits>=costs[want]?Math.min(s.tin+1,9):0
      if(s.tin>1&&!s.seen.includes(key)){s.news.rich=want;s.seen.push(key)}
      else if(idle){s.news.nag=idle;s.seen.push(idle)}
      break
    }
    case 'improvement_built':
      s.tin=0
      if(projects.includes(e.project)&&s.at==='lodge'){s.card='built';s.project=e.project;delete s.news.rich}
      break
    case 'story_choice':
      if(s.at==='lodge'&&s.ask&&decisions[s.ask].includes(e.choice)){
        s.picks[s.ask]=e.choice
        s.card=s.ask==='next'?'last':'re'
        if(s.ask==='next')s.told=true
        s.ask=''
      }
      break
  }
}
// Events are applied in order of id. One that was already applied, or has
// no usable id, changes nothing, so a retried save tells the same story.
export function advanceStory(previous,event,context){
  let s
  try{
    s=load(previous)
    if(!event||typeof event!=='object'||!Number.isSafeInteger(event.id)||event.id<=s.through)return s
    apply(s,event,scene(context))
    s.through=event.id
    return s
  }catch{
    // Nothing a player sends should get here. If it does, the save goes through and the story stands still.
    s=load(null)
    try{s=load(previous)}catch{}
    try{if(Number.isSafeInteger(event.id)&&event.id>s.through)s.through=event.id}catch{}
    return s
  }
}
function words(s,c){
  const p=places[c.mountain]||nowhere,runs=mountains[c.mountain]?.runs,run=i=>runs?.[i]?.[0]||'the piste'
  const done=Math.min(3,c.today.length)
  return {L:p[0],C:p[1],I:p[2],K:p[3],O:p[4],W:p[5],H:p[6],Ww:upper(p[5]),Hh:upper(p[6]),M:mountains[c.mountain]?.name||'the mountain',
    N:run(c.piste),P:run(s.won<0?(c.piste+4)%5:s.won),cr:c.credits,opened:c.opened,stars:c.stars,n:counted[done],jobs:jobs[done]}
}
// What the last shift did, at most two lines, and what the lodge has noticed.
function report(s,v){
  const n=s.news,line=(set,key,a)=>set[key]?fill(set[key],{...v,a:a||'Somebody'}):''
  return {hill:[n.ace&&line(lines.ace,n.ace[1],n.ace[0]),n.fail&&line(lines.fail,n.fail[1],n.fail[0]),n.first&&line(lines.first,n.first)].filter(Boolean).slice(0,2),
    lodge:[n.rich?line(lines.rich,n.rich):n.nag?line(lines.nag,n.nag):''].filter(Boolean)}
}
function door(s,v){
  return [s.hi&&fill(hello[s.ch%2],{...v,a:s.hi}),s.bye&&fill(goodbye,{...v,a:s.bye})].filter(Boolean)
}
function last(s,v){
  const next=s.picks.next==='coop'&&said(s,'pay')==='share'?'cooped':said(s,'next')||'none'
  return fit(fill([finale.next[next],finale.skis,finale.pay[choice(s,'pay')],finale.form].join('\n'),v))
}
function show(s,c){
  const v=words(s,c),news=report(s,v),day='Day '+c.day+' · ',out=(title,text,choices)=>({title:fill(day+title,v).slice(0,80),text,choices:choices||[]})
  if(s.at==='hill'){
    const open=c.opened>=c.day,late=c.opened-open>=5
    const who=said(s,'kid')==='radio'?v.K:v.L
    return out('Out on {N}',fill(radio[open?late?'chalked':'signed':late?'sheet':'work'],{...v,who}))
  }
  const asked=()=>s.ask?Object.entries(chapters[order.indexOf(s.ask)+1][2]).map(([id,label])=>({id,label:fill(label,v).slice(0,60)})):[]
  const chapter=()=>{
    const k=Math.min(s.ch,5),[title,text]=chapters[k],was=k>1?order[k-2]:''
    const then=was&&(since[was][said(s,was)||'none']||since[was][choice(s,was)])
    return [title,fill((then?then+'\n':'')+text,v)]
  }
  const standing=()=>out('{N}',fit(fill(grades[c.piste],v),[],[fill('The form says {n} of three.',v),...door(s,v)]))
  switch(s.card){
    case 'pro':return out('The lease',fit(fill(prologue,v),[],door(s,v)))
    case 'ch':{
      if(s.ch<1)return standing()
      const [title,text]=chapter()
      return out(title,fit(text,news.hill,door(s,v)),asked())
    }
    case 're':{
      const id=order[Math.min(s.ch,5)-1],to=id&&replies[id]?.[said(s,id)]
      if(!to)return standing()
      const text=id==='pump'&&s.picks.pump==='valley'?to[1]+' '+card[choice(s,'pay')]:to[1]
      // Shift news the question card had room for is not told twice.
      const told=fit(chapter()[1],news.hill).split('\n'),fresh=news.hill.filter(l=>!told.includes(l))
      return out(to[0],fit(fill(text,v),[],[...fresh,...news.lodge,...door(s,v)]))
    }
    case 'built':{
      const b=built[s.project]
      if(!b)return standing()
      return out(b[0],fit(fill(b[1],v),[],[fill(b[2](s,c),v),s.ask&&fill(waiting[s.ask],v),...door(s,v)]),asked())
    }
    case 'mid':{
      const [title,text]=s.ch>=5?after[(c.day+s.mids)%after.length]:s.mids>1?[s.ch?'{N}':form[0],s.ch?grades[c.piste]:form[1]]:s.ch?between[s.ch]:first
      const body=typeof text==='string'?text:text[choice(s,'next')]
      return out(title,fit(fill(body,v),news.hill,[...news.lodge,...door(s,v)]))
    }
    case 'last':return out('The first whole morning',last(s,v))
    case 'epi':{
      const [title,text]=[['{K}',codas.kid[choice(s,'kid')]],['The window',codas.tickets[choice(s,'tickets')]],['{M}',codas.place[c.mountain]]][s.epi-1]||[]
      const [name,told]=text?[title,text]:after[s.epi%after.length]
      return out(name,fit(fill(typeof told==='string'?told:told[choice(s,'next')],v),[],[...news.hill,...news.lodge,...door(s,v)]))
    }
  }
  // A resort saved before the story existed: start it if nothing has happened yet.
  return c.opened||c.round>1||s.shifts?standing():out('The lease',fit(fill(prologue,v),[],door(s,v)))
}
// What the whole crew reads in the lodge, or null to show nothing. Only the
// lead can answer, once, and only between shifts, so choices are offered
// only there.
export function storyCard(state,context){
  try{
    return show(load(state),scene(context))
  }catch{
    return null
  }
}
