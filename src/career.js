// One winter at Vento. A season of work at a village lift co-operative,
// told through jobs on the snow, three spending decisions and a vote.
// All state belongs to this story. Records, cosmetics, the piste map and
// the Winter Atlas are never read or changed here.
export const members=38, majority=20
export const cast=Object.freeze({
  margit:['Margit Kofler','Operations manager'],
  ilaria:['Ilaria Bonatti','Ticket office and accounts'],
  davide:['Davide Zanon','Head of patrol'],
  hannes:['Hannes Pichler','Night groomer, member no. 7'],
  lena:['Lena Brandt','Coach, visiting race club'],
  dana:['Dana Whitford','Patrol, Kestrel'],
  morag:['Morag Sinclair','Lift supervisor, Cairn'],
  kenji:['Kenji Morita','Guide, Asahi'],
  corinne:['Corinne Aubry','Acquisitions, Valserena Group']
})
const start=Object.freeze({cash:-18400,guests:610,votes:9})
const yieldPerVisit=29, weeks=4.3, running=88000
// The hour and sky some jobs are ridden in, as a snow report key. The
// rest keep the mountain's own conditions.
const reports={first:'0-0',poles:'0-0',sweep:'4-0',forerun:'0-0',snake:'1-1',wind:'3-1',zonale:'2-0',trees:'1-2',offer:'3-0',cross:'1-3',closing:'4-0',coppa:'1-0'}
const job=(id,title,when,n,r,mode,goal,need,best,gain,brief,after)=>({type:'job',id,title,when,n,r,mode,day:reports[id]||'',goal,need,best,gain,brief,after})
const choice=(id,title,when,fund,brief,options)=>({type:'choice',id,title,when,fund,brief,options})
const close=(id,title,when,role,brief)=>({type:'close',id,title,when,role,brief})
// A line is [speaker, text]. The speaker "note" is paper left by Hannes
// and "text" is a message on the staff phone.
export const script=Object.freeze([
  job('first','First chair','6 December · 06:50',0,0,'free',
    'Ski Suncrest from top to bottom before the lifts open.',{},null,
    {good:{votes:1}},
    [['margit','You’re the one from the advert. Good. You’re also the only one from the advert.'],
     ['margit','Hannes groomed Suncrest at four. He says it’s perfect. He has said that every morning since 1994.'],
     ['margit','Ski it before the first chair, top to bottom. If it’s scraped anywhere I want to know which tower it’s next to. Not “somewhere near the middle”.'],
     ['ilaria','And wave at the webcam on the mid-station. It’s our whole marketing budget.']],
    {good:[['margit','Tower six, left side. You slowed down there, I watched you on the camera. That’s the leaking snow gun. Good eyes.'],
      ['note','Tower 6 is the gun, not the grooming. H.'],
      ['margit','He leaves notes. You’ll get used to it. Your jacket’s too big because the last piste hand was too big. Lunch is at half eleven.']]}),
  job('poles','Thirty poles','11 December · 08:15',0,1,'slalom',
    'Ski your own slalom on Falcon Ridge. Miss no more than two gates.',{misses:2},{misses:0},
    {ok:{cash:4200},good:{cash:4200,guests:15,votes:1}},
    [['lena','I booked a slalom lane, nine till twelve, six mornings. Thirty-one kids, all under sixteen, all awake since five. I was promised a course.'],
     ['margit','There is a course. It’s that bundle of poles on the sledge.'],
     ['margit','Set it down Falcon Ridge, then ski it yourself. If you can’t get through it, neither will a fourteen-year-old who had three hot chocolates for breakfast.'],
     ['lena','Two gates out is my limit. After that I reset it myself, and I charge for my time.']],
    {fail:[['lena','That’s more than two. I’m not sending children down something the person who set it can’t ski.'],
      ['margit','Move eleven and twelve half a metre and go again.']],
     ok:[['lena','It runs. Gate eleven is tight for the little ones, but they need to learn that life has a gate eleven.'],
      ['ilaria','She paid for the week. In advance. I’ve framed the transfer.']],
     good:[['lena','Clean. All right. I’ll be honest, I came here because the big place down the valley wanted double. I might come back because of the course.'],
      ['ilaria','She’s asked about February. I said yes before she finished the sentence.']]}),
  job('sweep','Sweep','17 December · 16:15',0,2,'glade',
    'Sweep the trees on La Rocca at closing. Touch no more than two.',{hits:2},{hits:0},
    {ok:{votes:1},good:{votes:2}},
    [['davide','Four fifteen. Lifts stop at half past. After that somebody skis every line and makes sure nobody’s sitting in the trees with a twisted knee and no signal.'],
     ['davide','Today somebody is you. Take the trees beside La Rocca. Go slowly enough that you’d actually see a person.'],
     ['davide','And don’t hit anything. If staff hit a tree I have to fill in a form. It’s four pages.']],
    {fail:[['davide','That’s a lot of bark on your jacket. Go again, and look where you want to go, not at the trunk. You steer at what you stare at.']],
     ok:[['davide','You found the trees, then. Nobody in there?'],
      ['davide','Fine. I’ll leave the form in your locker. Page three is where you draw the tree.']],
     good:[['davide','Nothing? Not a branch?'],
      ['davide','I told Hannes you’d come out with half a larch down your collar. Now I owe him a beer, and he’ll tell the whole bar why.']]}),
  choice('christmas','Christmas week','20 December · Ticket office',14000,
    [['ilaria','Season passes are in. After the diesel bill and the insurance there’s fourteen thousand euros I can’t immediately see a hole for. This has not happened since I started.'],
     ['margit','The nursery drag lift has been dead since the motor went in March. Half this village learned to ski on that thing.'],
     ['davide','Or we pay Hannes and a second driver to groom twice a night over the holidays. People forgive a small hill if the snow’s still good at two in the afternoon.'],
     ['ilaria','Or we leave it exactly where it is, and for once I walk into the bank in January without practising my face in the car.'],
     ['margit','You’ve been on the snow every day this month. What would you do?']],
    [{label:'Groom twice a night until Epiphany',detail:'€6,500 in overtime and diesel. Better snow in the afternoons.',cost:6500,gain:{guests:45},
      reply:[['note','Twice a night. Finally somebody asks the snow what it wants. H.'],['ilaria','Afternoon tickets are up. I checked twice.']]},
     {label:'Get the nursery drag lift running',detail:'€11,000 for a rebuilt motor. Beginners, and the families who own shares.',cost:11000,gain:{guests:15,votes:3},
      reply:[['margit','It ran at nine this morning. Six children and one grandfather, who says he’s supervising.']]},
     {label:'Leave it in the bank',detail:'Nothing spent. The overdraft shrinks.',cost:0,gain:{votes:1},
      reply:[['ilaria','The man at the bank offered me a coffee. A real one, from the machine behind the counter.']]}]),
  close('december','December accounts','31 December','Patroller',
    [['margit','Davide wants you on patrol from January. He asked nicely, which worried me. The red jacket’s in your locker.']]),
  job('exchange','Exchange','9 January · Kestrel, Canada',2,1,'bumps',
    'Ski the mogul field on Cedar Run to the bottom.',{},{medal:true},
    {ok:{cash:1500},good:{cash:3000,votes:1}},
    [['davide','Patrol exchange. Kestrel, five days. They send us somebody who’s never seen a drag lift, we send them you.'],
     ['dana','Welcome. We don’t groom Cedar Run after a storm. We let it bump up. People drive four hours for those bumps, and it saves me a cat driver three nights a week.'],
     ['dana','Ski it before you tell your boss it’s a good idea. Knees soft. Look three bumps ahead, not at the one you’re on.']],
    {ok:[['dana','You got down. Slowly, but you picked the line yourself. That’s most of it.'],
      ['text','Margit: Davide says you want to stop grooming La Rocca on Thursdays. Fine. One night of diesel. Don’t tell Hannes it was your idea.']],
     good:[['dana','OK, that was properly quick. You sure you people don’t have bumps at home?'],
      ['text','Margit: No grooming on La Rocca Thursdays and Sundays from now on. Hannes says it’s laziness. Ilaria says it’s nine hundred a month.']]}),
  job('forerun','Forerunner','16 January · 09:30',0,2,'downhill',
    'Forerun the downhill on La Rocca. Miss no more than one gate.',{misses:1},{misses:0,trap:90},
    {ok:{guests:20},good:{guests:35,votes:1}},
    [['margit','The regional committee is here to decide whether La Rocca can hold a downhill again. The last one was 2009. There’s a man with a clipboard and a woman with a speed gun.'],
     ['ilaria','A race weekend is two hundred entries, plus parents, and everybody eats.'],
     ['margit','They need a forerunner so they can watch the line and get a number off the speed trap. Stay inside the gates. And for once, don’t brake where I can see you.']],
    {fail:[['margit','You went outside two gates. He wrote it down. He underlined it.'],
      ['margit','They’re here until three. Go back up.']],
     ok:[['margit','Clipboard says the course is “acceptable”. Speed gun says you were having a careful day.'],
      ['margit','Acceptable gets us the race. I’ll take acceptable.']],
     good:[['margit','The woman with the gun showed me the number and raised her eyebrows. In a good way, I think. She’s from Belluno, it’s hard to tell.'],
      ['ilaria','They’ve confirmed the last weekend of February. I’m ordering more bread.']]}),
  job('snake','School week','22 January · 10:00',0,0,'free',
    'Lead the school group down Suncrest. Stay under 45 km/h the whole way.',{top:45},{top:40},
    {ok:{cash:5400},good:{cash:5400,guests:25,votes:2}},
    [['ilaria','School week. Sixty-two children from Trieste, most of whom saw snow for the first time on Monday.'],
     ['davide','Instructors go in the line, patrol goes in front and sets the speed. That’s you. Suncrest, one run, everybody together.'],
     ['davide','If your speedometer says more than forty-five, there are children behind you doing fifty with their eyes shut. Keep the brakes on. It’s harder than going fast.']],
    {fail:[['davide','You went over the limit on the steep part and the front ten followed you. Nobody fell.'],
      ['davide','Nobody fell, so we’re both going to stop shaking and do it again properly.']],
     ok:[['davide','Forty-four and a bit on the steep part. I’m choosing not to have seen that.'],
      ['ilaria','The teacher has paid. Sixty-two lift passes, sixty-two lunches, one lost glove.']],
     good:[['davide','Dead steady. One of them asked me if you were a robot.'],
      ['ilaria','The teacher wants the same week next year and she’s bringing the other class. I gave her a calendar and a pen before she could change her mind.']]}),
  job('wind','Wind hold','27 January · Cairn, Scotland',7,1,'race',
    'Finish the staff race on The Corrie.',{},{medal:true},
    {ok:{guests:5},good:{guests:10,votes:1}},
    [['margit','Twice this month the wind has shut our top lift and stripped the ridge to stones. Cairn has it worse and they still open. Go and find out how. I spoke to their lift supervisor on the phone. I understood about half.'],
     ['morag','It’s blowing forty. That’s a nice day. See the chestnut paling along the piste edge? Fences. The snow drops out of the wind behind them and stays where we want it.'],
     ['morag','Staff race is on regardless, and you’re entered. Keep low on the top section. The gusts come from your left.']],
    {ok:[['morag','You finished, which puts you ahead of two of my lifties and the chef.'],
      ['morag','I’ll email your boss the fence drawings. Tell her it’s posts and wire, not a moon landing.']],
     good:[['morag','Third. In that. On hired kit. I’ll be hearing about this in the staff room till Easter.'],
      ['morag','Fence drawings are in your bag. Tell your boss a kilometre of fence costs less than one day shut.']]}),
  choice('subsidy','The subsidy','30 January · Ticket office',22000,
    [['ilaria','The province has paid the lift subsidy. Twenty-two thousand. It’s three months late, so I’m treating it as a surprise.'],
     ['margit','Morag’s fences. Four hundred metres along the ridge, and the top lift stops closing every time somebody sneezes in Austria.'],
     ['ilaria','Lena’s club would come every winter if we had our own timing. Start gate, finish beam, a display board. We could hire the lane out properly.'],
     ['note','Pay the bank. My father signed that loan. H.']],
    [{label:'Snow fences on the ridge',detail:'€19,000 for posts, paling and a week of labour. The top stays open in wind.',cost:19000,gain:{guests:40,votes:1},
      reply:[['davide','Top lift ran all day in a north wind. I stood there and watched it like a man at a christening.']]},
     {label:'Timing for the race lane',detail:'€9,000, second-hand from a club that folded. Clubs can book the lane.',cost:9000,gain:{guests:30,cash:4000},
      reply:[['ilaria','Two clubs have booked for March. One asked if there’s a discount for groups. I said this is the discount.']]},
     {label:'Pay down the overdraft',detail:'All of it stays with the bank. The older members sleep better.',cost:0,gain:{votes:2},
      reply:[['note','Good. H.'],['margit','That’s the longest letter he’s ever written about money.']]}]),
  close('january','January accounts','31 January','Race office',
    [['margit','I’m sixty in April and my knees are seventy. I’ve told the board I’m going after this season. Don’t make a face.'],
     ['margit','From Monday you’re in the race office, and you sit in on the board meetings with me.']]),
  job('zonale','The Zonale','22 February · 13:40',0,1,'race',
    'Race the staff category on Falcon Ridge. Miss no more than one gate.',{misses:1},{misses:1,medal:true},
    {ok:{guests:20},good:{guests:35,votes:2}},
    [['ilaria','Two hundred and fourteen entries. I’ve sold out of bread twice and it’s ten o’clock.'],
     ['margit','The staff category runs last. Every lift company in the valley sends somebody. We haven’t sent anybody since Davide’s knee.'],
     ['davide','My knee is fine. It’s a tactical retirement.'],
     ['margit','You’re our entry. I don’t need you to win. I need you not to ski out in front of two hundred parents holding phones.']],
    {fail:[['margit','You straddled a gate. It happens. They’ve given you a rerun because the timing beam “may have been faulty”. It was not faulty. Go.']],
     ok:[['margit','Mid-table. Respectable. The man from the Sass Alto cable car came last and blamed his wax.'],
      ['ilaria','Nobody will remember your time. They’ll remember that the car park worked.']],
     good:[['margit','Podium in the staff race. There’s a salami and a certificate. The salami is yours. The certificate goes on the wall of the ticket office.'],
      ['note','Saw it from the cat. Not bad. H.']]}),
  job('park','Small jumps','25 February · 08:30',0,0,'park',
    'Test the new park line on Suncrest. Land at least one clean jump.',{landings:1},{landings:1,points:700},
    {ok:{guests:15},good:{guests:30,votes:1}},
    [['davide','The teenagers have built a jump behind the mid-station out of snow and a pallet. I’ve knocked it down three times. They rebuild it by lunch.'],
     ['margit','So we build them a proper one where patrol can see it. Hannes shaped three tables on the side of Suncrest last night. Complained the whole time. Did it beautifully.'],
     ['davide','Somebody over twenty-five has to test it before we open it. Land one clean and I’ll sign it off.']],
    {fail:[['davide','You’re meant to land on your feet. Again, and stay over the middle.']],
     ok:[['davide','One clean landing. Signed off. The second table’s a bit short, I’ll tell Hannes.'],
      ['davide','Actually, you tell Hannes.']],
     good:[['davide','All right, show-off. There are fourteen-year-olds over there pretending they weren’t watching.'],
      ['ilaria','Under-eighteen day passes are up a third this week. I’m not saying it’s the jumps. It’s the jumps.']]}),
  job('trees','Tree skiing','27 February · Asahi, Japan',3,1,'glade',
    'Ski Snow Garden through the trees. Touch no more than two.',{hits:2},{hits:0},
    {ok:{guests:10},good:{guests:20,votes:1}},
    [['margit','The board wants to know why people fly to Japan to ski between trees when we have trees. Kenji at Asahi has agreed to show you. Take notes. Bring back tea.'],
     ['kenji','We don’t cut runs here. We thin the birch a little in summer, mark a way in and a way out, and the snow does the rest. Guests pay extra to go in with a guide.'],
     ['kenji','Follow my track, then choose your own. Don’t look at the trees. Look at the white between them.']],
    {fail:[['kenji','That was several trees. Sit down for a minute. Then we go again, and this time you breathe out in the turn.']],
     ok:[['kenji','A little contact. The birch forgives. In your larch forest, I think, less.'],
      ['kenji','A marked entry, a marked exit, a guide. People like to know it’s on purpose.']],
     good:[['kenji','Clean. You skied the gaps. Most visitors ski the trees and are surprised when they arrive.'],
      ['kenji','I’ve written down how we mark the gates. Give it to your patrol leader. And here is the tea.']]}),
  job('offer','The offer','28 February · 15:00',0,3,'free',
    'Guide Corinne Aubry down Canalone.',{},null,
    {good:{votes:1}},
    [['corinne','I’m the person everybody in this village has been told not to talk to. I’d like to see the top. Margit says you’re the one who skis Canalone.'],
     ['margit','Take her. If she’s buying it she should know what it is.'],
     ['corinne','I’m not here to close it. We’d put in a six-seater and a car park, and it would make money for the first time in twenty years. I’d just like to see what’s up there before somebody draws on it.']],
    {good:[['corinne','That’s better than anything we own. And you can’t put two thousand people a day down it, which is why we’d never open it.'],
      ['corinne','The offer is fair. Your members should read it properly. Tell them I said that as well.'],
      ['margit','Well?'],
      ['margit','No, don’t tell me. Tell the assembly.']]}),
  choice('assembly','Before the assembly','1 March · Board room',0,
    [['margit','The assembly is the thirtieth of March. Thirty-eight households, one vote each, twenty to keep the lifts. Half of them haven’t seen the accounts since 2015, because nobody dared show them.'],
     ['ilaria','I’d show them. Every page. It’s bad, but it’s less bad than what they’re imagining, and it’s been getting better since December.'],
     ['davide','Or give them something to vote for. The other eight mountains on the exchange want a shared season pass. One pass, nine hills. Our name on the same list as Arolla.'],
     ['margit','There’s a third way. Corinne would take a minority stake instead. A hundred and twenty thousand in the account by Friday, and a stranger at every board meeting for ever.']],
    [{label:'Open the books to every member',detail:'No cost. Every household gets the accounts and an evening to ask questions.',cost:0,gain:{votes:3},
      reply:[['ilaria','Three hours. Forty-one questions. Old Pichler asked what a “deferred liability” was, and then explained it to the man next to him better than I had.']]},
     {label:'Sign the nine-mountain pass',detail:'€6,000 joining fee. Visitors from eight other resorts.',cost:6000,gain:{guests:60,votes:1},
      reply:[['ilaria','First pass scanned at the gate this morning. A couple from Norway. They asked where the rest of the resort was, and then they stayed all day.']]},
     {label:'Take the minority investment',detail:'€120,000 comes in. Some members will call it selling by the back door.',cost:-120000,gain:{votes:-3},
      reply:[['ilaria','The money arrived at nine. By eleven I’d had four phone calls from members, and none of them wanted to know the balance.']]}]),
  close('february','February accounts','2 March','Acting operations manager',
    [['margit','I’ve a hospital appointment about the knee on Monday, and after that I’m on a stick. You run the hill for March.'],
     ['margit','I’ll be in the office, pretending not to watch.']]),
  job('cross','Föhn','9 March · 08:40',0,1,'cross',
    'Test the Vento Cross course on Falcon Ridge before the village races it.',{},{medal:true},
    {ok:{guests:25,votes:1},good:{guests:40,votes:2}},
    [['davide','Föhn’s in. Plus nine at the top station at seven this morning. It’ll be ice till ten and soup after two.'],
     ['ilaria','And it’s the Vento Cross today. Banked turns, rollers, a barbecue. A hundred and forty entries, including the mayor.'],
     ['margit','Your call. You’re running the hill.'],
     ['davide','I’d go at nine, while it’s firm. Somebody should ride it first so we know the berms hold. You gave the order, so that’s you.']],
    {ok:[['davide','Berms held. The third roller’s soft on the landing, I’ll put a fence across it.'],
      ['ilaria','The mayor came ninety-first. He’s delighted. He thinks there were more people.']],
     good:[['davide','That’ll do. The berms held, and you’ve set a time the teenagers will spend all day failing to beat.'],
      ['ilaria','The mayor came ninety-first and bought a round. He’s asked what else the lift company needs. I have a list.']]}),
  job('closing','Closing','21 March · 16:40',0,3,'glade',
    'Sweep the Canalone trees at closing. Touch no more than three.',{hits:3},{hits:1},
    {ok:{votes:1},good:{votes:2}},
    [['ilaria','Davide’s broken his wrist.'],
     ['davide','On my own front steps. Carrying the recycling. Thirty years of skiing and I’m taken out by a box of bottles.'],
     ['davide','Somebody has to sweep Canalone tonight. There were tracks going into the trees at three, and I counted fewer coming out.'],
     ['margit','I can’t. You can.']],
    {fail:[['davide','You’re no use to them wrapped round a larch. Slower. They’re not going anywhere.']],
     ok:[['davide','Two snowboarders from Padova, sitting on a log, eating crisps. Lost, apparently. With a view of the car park.'],
      ['davide','You got them down. That’s the job.']],
     good:[['davide','Two snowboarders from Padova, sitting on a log, eating crisps. You were in and out in twenty minutes and you didn’t touch a thing.'],
      ['davide','I’ve done that sweep for eleven years. I’m telling the assembly you can have it.']]}),
  job('coppa','Coppa Vento','30 March · 10:00',0,2,'downhill',
    'Open the Coppa Vento on La Rocca. Miss no more than one gate.',{misses:1},{misses:1,medal:true},
    {ok:{votes:1},good:{votes:3}},
    [['margit','Last day of the season. The Coppa Vento goes down La Rocca at ten, the assembly sits at four. Every member will be at both.'],
     ['hannes','I groomed it twice. I don’t usually come out in daylight.'],
     ['margit','He wants you to open the course. It’s the driver’s choice who goes first. It’s been Davide since 2011.'],
     ['hannes','Don’t brake at the compression. It was fine in 1994 and it’s fine now.']],
    {fail:[['margit','Two gates. They’ll let the opener go again, nobody’s started the clock. Hannes is pretending he didn’t see.']],
     ok:[['hannes','You braked at the compression.'],
      ['hannes','Everybody does. You got down it. That’s enough for today.']],
     good:[['hannes','You didn’t brake.'],
      ['margit','That’s the most he’s said to anyone since his wedding. Go and get changed. The assembly starts at four and you’re sitting at the front.']]}),
  close('march','March accounts','30 March · 15:30','Acting operations manager',
    [['ilaria','That’s the season. I’m reading these numbers out at four, exactly as they are.']]),
  {type:'vote',id:'vote',title:'The assembly',when:'30 March · Village hall'}
])
// Who rings after a job, and what they say. Nothing in the story hangs on having answered.
export const phoneAfter=Object.freeze({
  first:['ilaria','The webcam’s had eleven visitors today. Nine of them were me. Wave next time anyway.'],
  poles:['margit','Bring the poles back when they’ve finished. There were thirty. I counted them before I gave them to you.'],
  sweep:['davide','Everybody’s down. I counted them in the bar. It’s the only place they stand still.'],
  exchange:['ilaria','Is it true they drive four hours for bumps? I’ve got people here who won’t walk from the car park.'],
  forerun:['davide','I watched from the patrol hut. My coffee went cold. Don’t let that go to your head.'],
  snake:['margit','One of the children asked if you live on the mountain. I said more or less.'],
  wind:['davide','The wind’s had the sign off the patrol hut. If it lands in Scotland, bring it home.'],
  zonale:['lena','I saw your race from the car park. I wasn’t watching. I just happened to have a stopwatch.'],
  park:['margit','Hannes would like to know if his jumps are all right. He won’t ask. So I’m asking.'],
  trees:['ilaria','Don’t tell me what the tea cost. Put the receipt in the box with the others.'],
  offer:['davide','I saw you go past with her. I haven’t told a soul. Four people have told me, though.'],
  cross:['margit','I was in the office all morning, pretending not to watch. You ran it well. I didn’t see a thing.'],
  closing:['margit','They’re down, then. I’ve been at this window since three. Go home. Get warm.'],
  coppa:['ilaria','I’ve kept you a chair at the front. Don’t sit by Davide. He’ll tell you about his wrist.']
})
export const roles=['Piste hand','Patroller','Race office','Acting operations manager']
// What a run has to show for each tier. Limits are "no more than" except
// landings, points and the speed trap, which are "at least".
export function judge(item,result){
  if(result?.finished!==true)return 'fail'
  const meets=rule=>{
    if(!rule)return false
    const r=result
    return !(rule.misses<r.misses||rule.hits<r.hits||rule.falls<r.falls||rule.top<r.top*3.6||
      rule.landings>r.landings||rule.points>r.points||rule.trap>(r.trap||0)*3.6||(rule.medal&&!(r.medal>=0))||(rule.gold&&r.medal!==0)||
      // Work jobs: share of the lane groomed (percent, at least), jolts to the sled and seconds taken (no more than).
      // A run that measured none of these (the job ridden as a plain descent) is not failed on them.
      rule.cover>(r.cover??rule.cover)||rule.jolts<r.jolts||rule.time<r.time)
  }
  if(!meets(item.need))return 'fail'
  return !item.best||meets(item.best)?'good':'ok'
}
// A few words for the start gate.
export function hint(item){
  const n=item?.need
  if(!n)return ''
  return n.top?'Stay under '+n.top+' km/h':n.hits!==undefined?'Touch no more than '+n.hits+(n.hits===1?' tree':' trees'):
    n.misses!==undefined?'No more than '+n.misses+' missed '+(n.misses===1?'gate':'gates'):n.landings?'Land one jump cleanly':
    n.cover?'Groom at least '+n.cover+'% of the lane':n.jolts!==undefined?'No more than '+n.jolts+' hard '+(n.jolts===1?'knock':'knocks')+' to the sled':
    n.time?'Down inside '+Math.floor(n.time/60)+':'+String(n.time%60).padStart(2,'0'):n.gold?'Only a gold-medal time wins':
    n.falls!==undefined?(n.falls?'No more than '+n.falls+(n.falls===1?' fall':' falls'):'Stay on your feet'):''
}
const whole=v=>Number.isInteger(v)
export function month(guests){
  const takings=Math.round(guests*weeks*yieldPerVisit/100)*100
  return {takings,running,net:takings-running}
}
export function tally(state){
  const bank=state.cash<0?-2:state.cash>=40000?1:0
  const votes=Math.max(0,Math.min(members,state.votes+bank))
  return {votes,against:members-votes,bank,kept:votes>=majority}
}
// The last scene depends on the count and on what the account looked like
// when Ilaria read it out.
export function finale(result,cash){
  const count=result.votes+' to '+result.against
  const bank=result.bank<0?[['ilaria','I had to read out the overdraft. Two people at the back changed their minds while I was still on the page.']]:
    result.bank>0?[['ilaria','I read out the balance twice, because the first time nobody believed me.']]:[]
  return result.kept?[...bank,
    ['ilaria',count+'. The lifts stay with the village.'],
    ['margit','The board has one more item. I’m retiring, which you know. They need an operations manager, and I’ve told them I’m not training another one.'],
    ['hannes','I proposed you. Davide seconded. He used his good hand.'],
    ['margit','Keys are on the hook. The radio’s on the other hook. Lunch is still at half eleven.']]:
  [...bank,
    ['ilaria',count+'. The offer is accepted.'],
    ['margit','It’s not the worst thing. They’ll build the six-seater and the car park, and people will come. It just won’t be ours.'],
    ['corinne','I meant what I said about the offer being fair. I also need somebody to run this mountain who knows where tower six leaks. The job’s yours if you want it.'],
    ['davide','Take it. Somebody has to tell them where not to put the car park.']]
}
// A book is one story for the engine below: its script, where the numbers
// start, how far a saved number may stray (range) and where a gain stops
// (hold), plus whatever its month ends and its last scene need.
export const vento=Object.freeze({id:'vento',title:'One winter at Vento',key:'alpineworld.career.v1',script,start,
  range:{cash:[-5e6,5e6],guests:[0,5000],votes:[-20,80]},hold:{guests:[0,Infinity]},
  role(step){
    let name=roles[0]
    for(let i=0;i<step;i++)if(script[i].type==='close')name=script[i].role
    return name
  },
  close(s){s.cash+=month(s.guests).net},
  view(out,s,item){
    const call=s.stage==='debrief'&&phoneAfter[item.id]
    if(call)out.phoneCall={key:'vento:'+item.id,id:call[0],text:call[1]}
    if(item.type==='close')out.statement=month(s.guests)
    if(item.type==='vote'){out.result=tally(s);out.lines=finale(out.result,s.cash)}
  }})
// The last item of a script is its ending: the vote, or "end".
const last=item=>item.type==='vote'||item.type==='end'
export function createCareer(storage,key=vento.key,book=vento){
  const {script,range}=book,names=Object.keys(book.start)
  const fresh=()=>({step:0,stage:'brief',tier:'',run:'',pick:-1,...book.start,picks:{},tiers:{}})
  let s=fresh(),saved=true,active=null,stood=false
  try{
    const raw=storage.getItem(key)
    if(raw!=null){
      const v=JSON.parse(raw)
      if(!whole(v.step)||v.step<0||v.step>=script.length||!['brief','fail','debrief'].includes(v.stage)||
        !['','ok','good'].includes(v.tier)||!whole(v.pick)||!names.every(k=>whole(v[k])&&v[k]>=range[k][0]&&v[k]<=range[k][1])||
        typeof v.picks!=='object'||!v.picks||typeof v.tiers!=='object'||!v.tiers)throw Error()
      const item=script[v.step]
      if(v.stage==='debrief'&&(item.type==='job'?!item.after[v.tier]:item.type==='choice'?!item.options[v.pick]:true))throw Error()
      s={step:v.step,stage:v.stage,tier:v.tier,run:['fell','medal'].includes(v.run)?v.run:'',pick:v.pick,picks:{},tiers:{}}
      for(const k of names)s[k]=v[k]
      for(const it of script){
        if(it.type==='choice'&&whole(v.picks[it.id])&&it.options[v.picks[it.id]])s.picks[it.id]=v.picks[it.id]
        if(it.type==='job'&&['ok','good'].includes(v.tiers[it.id]))s.tiers[it.id]=v.tiers[it.id]
      }
    }
  }catch{saved=false}
  // Winning the main story opens free roam, for good.
  const unlock=()=>{if(book.unlock&&script[s.step].type==='end')try{storage.setItem(book.unlock,'1')}catch{}}
  unlock()
  function save(){
    try{storage.setItem(key,JSON.stringify(s));saved=true}catch{saved=false}
  }
  const apply=gain=>{
    for(const k of names)if(gain?.[k]){
      const [low,high]=book.hold?.[k]||[-Infinity,Infinity]
      s[k]=Math.max(low,Math.min(high,s[k]+gain[k]))
    }
  }
  // "knee:2" is true when that decision went that way, "last:good" when
  // that job ended on that tier, "run:fell" and "run:medal" how the run they
  // are talking about went ("run:" neither), and "!" turns any of them round. A line or a
  // whole job can depend on one.
  const met=rule=>{
    const not=rule[0]==='!',[id,value]=rule.slice(+not).split(':')
    return (String(id==='run'?s.run:s.picks[id]??s.tiers[id]??'')===value)!==not
  }
  const said=lines=>lines.filter(l=>!l[2]||met(l[2])).map(([who,text])=>[who,text])
  // A job that is only for one branch of a decision, or for a rider short of a number.
  const skipped=it=>(it.only&&!met(it.only))||(!!it.skip&&Object.keys(it.skip).every(k=>s[k]>=it.skip[k]))
  function view(){
    const item=script[s.step]
    const counted=i=>i.type==='job'&&(!(i.only||i.skip)||!!s.tiers[i.id]||i===item)
    const out={book:book.id,title:book.title,step:s.step,total:script.length,item,stage:s.stage,tier:s.tier,pick:s.pick,role:book.role(s.step,s),saved,
      jobs:script.filter(counted).length,done:script.slice(0,s.step).filter(counted).length}
    for(const k of names)out[k]=s[k]
    if(item.type==='job'){
      if(s.stage==='debrief')out.gain=item.gain[s.tier]||null
      // The last try failed, and the result from before it still counts: what a run needs.
      if(stood&&s.stage==='debrief')out.stood=hint(item)||'Finish the run'
      out.lines=said(s.stage==='debrief'?item.after[s.tier]:s.stage==='fail'&&item.after.fail?item.after.fail:item.brief)
    }else if(item.type==='choice'){
      const o=item.options[s.pick]
      if(s.stage==='debrief')out.gain='cash' in s?{...o.gain,cash:(o.gain.cash||0)+item.fund-o.cost}:o.gain||null
      out.lines=said(s.stage==='debrief'?o.reply:item.brief)
    }else if(item.brief){
      out.lines=said(item.brief)
      if(item.gain)out.gain=item.gain
    }
    book.view?.(out,s,item,said)
    return out
  }
  // Call only from the story's own start action and keep the handle with
  // that run, so an ordinary ride can never move the story on.
  function begin({n,r,mode}){
    active=null;stood=false
    const item=script[s.step]
    if(item.type!=='job'||item.n!==n||item.r!==r||item.mode!==mode)return null
    return active=Object.freeze({id:item.id})
  }
  function finish(handle,result){
    if(!active||active!==handle)return {status:'ignored'}
    active=null
    const item=script[s.step],tier=judge(item,result),run=result.falls>0?'fell':result.medal>=0?'medal':''
    if(tier==='fail'){
      // A worse second attempt never takes away a result already earned.
      if(s.stage==='debrief')stood=true
      else{s.stage='fail';s.run=run;save()}
      return {status:'retry',tier}
    }
    if(s.stage!=='debrief'||tier==='good'||tier===s.tier){s.stage='debrief';s.tier=tier;s.run=run;save()}
    return {status:'done',tier:s.tier}
  }
  function choose(i){
    const item=script[s.step]
    if(item.type!=='choice'||s.stage!=='brief'||!item.options[i])return false
    const o=item.options[i]
    s.pick=i;s.picks[item.id]=i;s.stage='debrief'
    if('cash' in s)s.cash+=(item.fund||0)-(o.cost||0)
    apply(o.gain)
    save()
    return true
  }
  function advance(){
    const item=script[s.step]
    if(last(item))return false
    stood=false
    if(item.type==='job'){
      if(s.stage!=='debrief')return false
      s.tiers[item.id]=s.tier
      apply(item.gain[s.tier])
    }else if(item.type==='choice'){
      if(s.stage!=='debrief')return false
    }else if(item.type==='close')book.close(s)
    else apply(item.gain)
    do s.step++;while(skipped(script[s.step]))
    s.stage='brief';s.tier=s.run='';s.pick=-1
    save()
    unlock()
    return true
  }
  function reset(){
    s=fresh()
    active=null;stood=false
    save()
  }
  // How much of their strength the rider has on a job: 1, unless the book keeps a form.
  const fitness=()=>book.fitness?book.fitness(s):1
  return {book,view,begin,finish,choose,advance,reset,fitness,cancel(){active=null}}
}
