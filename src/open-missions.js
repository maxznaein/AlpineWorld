// Side missions of the open mountains: somebody beside a piste needs a thing taken somewhere, up or down, by lift or on skis.
// Pure: no DOM and no Three.js. One mission at a time; its own storage key, and no record is ever read or written.
//   from, to   [piste number, metres down] at the edge of that piste, or for a search {at:[d,x]}, with a clue in place of a distance
//   after      what became of it, said when you come past again; `last` waits until the other ten are done, `along` is told on the way down
//   home       who rings, and what they say, the first time the whole mountain has been helped
//   limit      seconds on the snow (the lifts are free), `gentle` a top speed in km/h, `careful` not one fall
const {hypot,abs,max,round,sign,ceil}=Math

export const missions={
  tarnholt:[
    {id:'soup',name:'Hot soup',who:'Ansel, hut cook',from:[3,130],to:[7,2790],limit:300,ask:'Soup for the Larch Chair crew, while it is hot',thanks:'Still steaming. The crew says thank you',
      after:'Ansel: The crew brought the pot back licked clean'},
    {id:'fiddle',name:'The fiddle',who:'Oda',from:[1,3480],to:[2,330],careful:true,ask:'My sister plays at the summit hut tonight and left her fiddle here. Do not fall on it',thanks:'Not a scratch. Come and listen tonight',
      after:'Oda: She played until the lamps went out'},
    {id:'battery',name:'Flat battery',who:'Patroller Ivo',from:[6,1660],to:[5,330],ask:'The radio above Ravenfall is dead. Take this battery up on the Crest Chair',thanks:'We hear them again. Good work',
      after:'Ivo: The radio works. Now they never stop talking'},
    {id:'eggs',name:'Two dozen eggs',who:'Berta',from:[8,1960],to:[11,3120],gentle:45,oops:'Omelette',ask:'Eggs for the nursery kitchen. Over 45 km/h they are an omelette',thanks:'All twenty-four. Pancakes for everybody',
      after:'Berta: Two hens want to meet you'},
    {id:'ski',name:'One ski short',who:'Milo',from:[9,2620],to:{at:[3218,404]},clue:'By the hut hidden in the trees',ask:'I lost a ski by a little hut in the woods and walked out. Can you find it?',thanks:'Found it! Milo will fetch it from the station',
      after:'Milo: I tie them together now. Every time'},
    {id:'card',name:'A birthday card',who:'Greta',from:[12,3010],to:[4,920],ask:'Papa is on lift duty up on The Spine and it is his birthday today',thanks:'He is reading it twice',
      after:'Greta: Papa keeps it in his helmet'},
    {id:'bell',name:'The lunch bell',who:'Marta',from:[2,1500],to:[8,3500],limit:310,ask:'The nursery bell came up here by mistake. Thirty children do not know it is lunchtime',thanks:'Ding ding! You have never seen skis come off so fast',
      after:'Marta: Now they ring it when they are hungry. All day'},
    {id:'kitten',name:'Fast asleep',who:'Runa, vet',from:[1,900],to:[1,3700],gentle:40,oops:'She is awake, and she is cross',ask:'This kitten has a new home down by the gondola. Over 40 km/h she wakes up',thanks:'Still snoring. She has already chosen her chair',
      after:'Runa: She sleeps on the ticket machine'},
    {id:'swan',name:'The ice swan',who:'Teodor',from:[4,1500],to:[11,3560],careful:true,oops:'It is a duck now',ask:'I carved a swan for the party at Larkfield. If you fall, it is a duck',thanks:'Two wings and a beak. It is the star of the party',
      after:'Teodor: Nobody dares to put a drink near it'},
    {id:'view',name:'One for the view',who:'Nils',from:[4,1700],to:{at:[1016,-180]},clue:'At The Eyrie, beside The Spine',ask:'I took off my skis at The Eyrie to look at the view, and walked down with one',thanks:'There it is! Nils says the view was worth it',
      after:'Nils: Go and look. But keep your skis on'},
    {id:'table',last:true,name:'The long table',who:'Liv, Oda’s sister',from:[2,440],to:[11,3480],
      ask:'Everyone you helped is meeting at Larkfield tonight. I will play if you carry the fiddle down. It should be you',
      along:[[.2,'Ivo, on the radio: All lifts. Leave the lights on tonight'],[.45,'You can smell it from here. Ansel has made forty litres of soup'],[.7,'The nursery bell is ringing. Somebody has seen you coming']],
      thanks:'Soup, pancakes, a swan and a fiddle. And an empty chair, with your name on it',after:'Liv: Ansel says the chair stays. It is yours',
      home:['mum','Somebody called Liv rang the shop to ask what you like to eat, love. I said everything. Your father says have a second helping for him.']}
  ],
  firnhallow:[
    {id:'bread',name:'Fresh bread',who:'Lotte, baker',from:[2,160],to:[9,2900],limit:320,ask:'Bread for the Timber Chair hut. It should get there warm',thanks:'Warm all the way through. Thank you',
      after:'Lotte: They want the same tomorrow. And the day after'},
    {id:'lens',name:'The good lens',who:'Rasmus',from:[12,4760],to:[3,340],careful:true,ask:'I left my best lens down here and I am filming up on Sundial. Please do not fall',thanks:'Perfect. The light is just right now',
      after:'Rasmus: I got the light. I think you are in the picture'},
    {id:'cake',name:'Three tiers',who:'Lotte’s brother',from:[3,620],to:[8,2280],gentle:45,ask:'A wedding cake for the woods. Keep it under 45 km/h',thanks:'Three tiers, and all of them standing',
      after:'Lotte’s brother: They danced in ski boots'},
    {id:'rope',name:'A dry rope',who:'Guide Sunniva',from:[13,3520],to:[4,720],ask:'My group is waiting above the icefall on Blackthaw and our rope is wet. Take them this one',thanks:'Just in time. We can go on',
      after:'Sunniva: All seven came home. The rope is drying'},
    {id:'ski',name:'Gone in the woods',who:'Emil',from:[8,1960],to:{at:[2279,602]},clue:'Trapper’s hut, on the Back Side',ask:'My ski ran away into the trees, near the old trapper’s hut',thanks:'There it is! Emil owes you a cocoa',
      after:'Emil: I still owe you that cocoa'},
    {id:'keys',name:'Church keys',who:'Old Henrik',from:[10,1720],to:[13,4480],limit:360,ask:'I still have the church keys and the choir is standing outside in the cold',thanks:'The door is open. Listen to them sing',
      after:'Henrik: I have hung them on a nail. By the door this time'},
    {id:'reel',name:'Reel two',who:'Karl',from:[9,1600],to:[12,4830],limit:400,ask:'The film has started down in the village, and I still have reel two',thanks:'Just in time for the chase. They kept you a seat',
      after:'Karl: They clapped at the chase. Twice'},
    {id:'bees',name:'Sleeping bees',who:'Alma, beekeeper',from:[1,700],to:[13,4000],gentle:40,oops:'Bzzz. They are up',ask:'My bees are asleep in this box. Over 40 km/h they will not be',thanks:'Not one buzz. There is honey for you in the spring',
      after:'Alma: Shh. Still asleep'},
    {id:'cuckoo',name:'The cuckoo clock',who:'Vidar',from:[12,3900],to:[6,900],careful:true,oops:'Cuckoo! Cuckoo! Cuckoo!',ask:'A clock for my aunt up on Halfmoon. If you fall, it will cuckoo all night',thanks:'Cuckoo! Right on the hour',
      after:'Vidar: My aunt says it is four minutes fast. She likes it'},
    {id:'gust',name:'One big gust',who:'Tove',from:[2,1300],to:{at:[136,262]},clue:'By the Wind Cross, near the summit',ask:'The wind took my ski at the summit. I think it stopped by the cross',thanks:'You found it! Tove is tying it on this time',
      after:'Tove: One knot for each ski, and one for my hat'},
    {id:'winter',last:true,name:'The last reel',who:'Tilde, film cutter',from:[3,440],to:[13,4400],
      ask:'Rasmus filmed all winter and this is the last reel. The village is waiting in the church. Will you take it down?',
      along:[[.2,'Far below, the church windows light up one by one'],[.45,'Lotte has closed the bakery. She has never closed the bakery'],[.7,'The choir has stopped singing. They are listening for skis']],
      thanks:'Bread, a rope, a cake in the woods. And in every picture, somebody skiing through: you',after:'Tilde: They asked to see it again. Then once more',
      home:['dad','A woman called Tilde rang. She’s sending us a copy of the film. Your mother’s already hung a bed sheet over the ski rack.']}
  ],
  merrowfell:[
    {id:'post',name:'The mail boat',who:'Una, postmistress',from:[1,270],to:[8,2720],limit:350,ask:'This bag has to catch the mail boat. Hand it over by the Fell Chair',thanks:'It made the boat. Well skied',
      after:'Una: Three letters came back on the same boat'},
    {id:'glass',name:'Lamp glass',who:'The lampkeeper',from:[12,4040],to:[2,300],careful:true,ask:'New glass for the summit lamp. One fall and I start again',thanks:'The lamp is lit. You can see it from the harbour',
      after:'The lampkeeper: Eleven boats counted it last night'},
    {id:'tea',name:'Tea for two',who:'Fenna',from:[4,800],to:[6,1470],gentle:40,ask:'A full pot for my mother. Under 40 km/h, or it spills',thanks:'Not a drop spilled',
      after:'Fenna: Mother says you may come again. That is high praise'},
    {id:'flare',name:'Two flares',who:'Coastguard Jonna',from:[13,3180],to:[3,520],ask:'The lookout above Undertow is out of flares. Go up with the lifts',thanks:'Now the boats can find their way home',
      after:'Jonna: Quiet night. The best kind'},
    {id:'ski',name:'Net Loft',who:'Pieter',from:[11,2220],to:{at:[2898,-507]},clue:'By the net loft, far left',ask:'I dropped a ski near the old net loft. It is hard to see from the piste',thanks:'You found it! Pieter is dancing',
      after:'Pieter: I am still dancing'},
    {id:'ring',name:'The ring',who:'Joost',from:[15,2520],to:[16,4180],careful:true,ask:'She is waiting at the harbour and I am a terrible skier. Take the ring, and do not fall',thanks:'She said yes',
      after:'Joost: We are getting married on the quay. You are coming'},
    {id:'hammer',name:'Going, going',who:'Bram, auctioneer',from:[9,1700],to:[12,4180],limit:320,ask:'The fish auction is about to begin in the harbour, and my hammer is up here',thanks:'Sold! To the lady with the bucket',
      after:'Bram: I sold a bucket to the lady with the fish'},
    {id:'lobster',name:'Mister Pinch',who:'Maud',from:[1,2000],to:[1,4120],gentle:40,oops:'Mister Pinch feels sick',ask:'This lobster is retiring to the harbour aquarium. Over 40 km/h he gets seasick',thanks:'He waved a claw. That means thank you',
      after:'Maud: He has a rock of his own now. He pinches the other one'},
    {id:'bottle',name:'Ship in a bottle',who:'Captain Wessel',from:[14,3900],to:[4,1200],careful:true,ask:'For my old crew up on Spindrift. It took me thirty years, so please do not fall',thanks:'Not one mast broken. The whole crew is crying',
      after:'Wessel: They have asked me to build them another'},
    {id:'lantern',name:'The other ski',who:'Ida and Bo',from:[14,3300],to:{at:[4228,566]},clue:'Out at Lantern Point',ask:'We lost a ski watching the boats at Lantern Point. Now we have three between us',thanks:'Four again! Ida and Bo can both go home',
      after:'Ida and Bo: We hold hands now, so the skis stay put'},
    {id:'flame',last:true,name:'The mail boat is late',who:'Nel, at the summit lamp',from:[2,420],to:[16,4080],
      ask:'There is fog out at sea and the mail boat is not home. Take this flame down and light the lamp on the quay',
      along:[[.2,'Jonna has fired both flares. No answer yet'],[.45,'A horn, far out. Captain Wessel says that is her'],[.7,'The whole harbour is on the quay, looking up at your light']],
      thanks:'She saw it. The mail boat is turning for home, and everybody on the quay is shouting your name',after:'Nel: Una has put your picture up in the post office',
      home:['mum','It was on the radio here, love. A light on the quay, and a boat coming home. Your father’s had to go and look for something out the back.']}
  ]
}
// What is called out by somebody who wants you to stop.
export const hails=['Hello! Over here!','Excuse me! Can you help me?','Hey! Have you got a minute?']
// A line that begins with a name is said by that person, without the name.
export const spoken=(who,text)=>{const m=/^([^:]{2,30}): /.exec(text);return m?[m[1].split(',')[0],text.slice(m[0].length),/radio/.test(m[1])]:[who,text]}
const near={give:8,find:9,slow:2.8,call:220,greet:60}

// At the edge of a piste, on the side with room, where nothing solid stands.
function beside(c,[n,d]){
  const q=c.lines[n-1],step=2 // open-ground.js `cell`
  const at=v=>{const k=max(0,Math.min(q.count-1.001,(v-q.from)/step)),i=Math.floor(k);return q.cx[i]+(q.cx[i+1]-q.cx[i])*(k-i)}
  for(let k=0;k<24;k++){
    const e=d+4*(k>>1),side=k&1?-1:1,x=at(e)+side*(q.half*hypot(1,(at(e+2)-at(e-2))/4)-1.8)
    if(!c.obstacles?.some(o=>hypot(o.x-x,o.d-e)<1.9+hypot(o.hx||0,o.hz||0)))return {x,d:e,side}
  }
  return {x:at(d),d,side:1}
}
// Which way: metres and a side when it is further down, and the next lift to take when it is above.
export function way(map,r,to){
  const gap=hypot(to.x-r.x,to.d-r.d),dx=to.x-r.x
  if(to.d>r.d-15)return round(gap)+' m'+(abs(dx)>45&&abs(dx)>.35*(to.d-r.d)?dx<0?' · left':' · right':' · ahead')
  const lifts=map.lifts.filter(l=>l.kind!=='button').sort((a,b)=>b.leave[0]-a.leave[0])
  // Of the lifts that reach high enough, the one whose gate comes first.
  const last=lifts.filter(l=>l.leave[0]<=to.d),up=last.filter(l=>l.board[0]>=r.d-20).sort((a,b)=>a.board[0]-b.board[0])[0]
    ||lifts.find(l=>l.board[0]>=r.d-20&&last.some(k=>l.leave[0]<=k.board[0]))
  return (up?'take the '+up.name:'above you')
}

export function createMissions(storage,map){
  const list=missions[map.id]||[],key='alpineworld.missions.'+map.id+'.v1',done={}
  try{const v=JSON.parse(storage.getItem(key));for(const {id} of list)if(Number.isInteger(v?.[id])&&v[id]>0&&v[id]<1e6)done[id]=v[id]}catch{}
  let spots=[],active=null,rider=null,falls=0,called=null,c=null,news=null,greeted=new Set()
  const jobs=list.filter(m=>!m.last),last=list.find(m=>m.last)
  const stop=()=>{active=null}
  const over=(emit,text,good,seconds=4.5,voice)=>{stop();emit('work',{text,voice,level:good?'good':'',seconds:good?seconds:3.5})}
  const api={
    list,done,
    // The last one is there only once everybody else has been helped.
    waits:m=>!m.last||api.count===jobs.length,
    get active(){return active},get spots(){return spots},
    get count(){return jobs.filter(m=>done[m.id]).length},
    text:()=>api.count+' of '+jobs.length+' missions'+(last&&api.waits(last)?done[last.id]?' · '+last.name:' · '+last.who+' is waiting':''),
    begin(course){
      c=course;stop();rider=called=news=null;greeted.clear()
      spots=list.map(m=>({m,from:beside(c,m.from),to:!Array.isArray(m.to)?{x:m.to.at[1],d:m.to.at[0],side:1}:beside(c,m.to)}))
    },
    // Looks on after the ordinary step of the ride.
    step(r,dt,emit){
      if(!c||r.crash)return
      if(r!==rider){rider=r;falls=r.falls}
      const fell=r.falls>falls;falls=r.falls
      if(news&&(news.wait-=dt)<=0){if(news.home)emit('call',{key:'open:'+map.id,id:news.home[0],text:news.home[1]});else emit('work',{text:news.text,level:'good',seconds:6});news=null}
      if(active){
        const {m,from,to}=active,gap=hypot(r.x-to.x,r.d-to.d)
        active.time+=dt;active.top=max(active.top,r.speed*3.6)
        if(m.careful&&fell)return over(emit,m.name+' · '+(m.oops||'You fell')+(m.oops?.endsWith('!')?' ':'. ')+'Go back to '+m.who+' to try again')
        if(m.gentle&&r.speed*3.6>m.gentle+1)return over(emit,m.name+' · '+(m.oops||'Too fast')+'. Go back to '+m.who+' to try again')
        if(m.limit&&active.time>m.limit)return over(emit,m.name+' · Too late. Go back to '+m.who+' to try again')
        const told=m.along?.[active.told]
        if(told&&r.d>from.d+(to.d-from.d)*told[0]){active.told++;emit('work',{text:told[1],voice:spoken(m.who,told[1]),level:'',seconds:4.5})}
        if(gap<(m.clue?near.find:near.give)&&r.speed<near.slow&&r.contact){
          const first=!done[m.id],open=last&&api.waits(last);done[m.id]=(done[m.id]||0)+1
          try{storage.setItem(key,JSON.stringify(done))}catch{}
          over(emit,m.thanks+(first&&!m.last?' · '+api.count+' of '+jobs.length:''),true,m.last?9:4.5,m.clue?undefined:['the one who waits for '+m.name,m.thanks])
          if(last&&!open&&api.waits(last))news={wait:5,text:'That is everybody. Now '+last.who+', is asking for you'}
          if(first&&m.home)news={wait:11,home:m.home}
        }
        return
      }
      let best=null,gap=near.call
      for(const s of spots){if(!api.waits(s.m))continue;const v=hypot(r.x-s.from.x,r.d-s.from.d);if(v<gap){best=s;gap=v}}
      if(best&&gap<near.give&&r.speed<near.slow&&r.contact){
        active={...best,time:0,top:0,told:0};called=news=null
        // Somebody already helped has said all that: it is only for the fun of it.
        emit('work',done[best.m.id]?{text:best.m.name+' · Once more',level:'good',seconds:3}:{text:best.m.ask,voice:[best.m.who,best.m.ask],level:'good',seconds:6})
      }else if(best&&best!==called&&best.from.d>r.d&&!done[best.m.id]){
        called=best;emit('work',{text:best.m.who+' is waving. Stop beside them',voice:[best.m.who,hails[list.indexOf(best.m)%3]],level:'',seconds:3})
      }else if(best&&gap<near.greet&&done[best.m.id]&&!greeted.has(best.m.id)){
        greeted.add(best.m.id);emit('work',{text:best.m.after,voice:[best.m.who,spoken('',best.m.after)[1]],level:'',seconds:4})
      }
    },
    // For the line under the name of the mountain.
    hud(r){
      if(!active){
        const s=called,end=last&&api.waits(last)&&!done[last.id]&&spots.find(s=>s.m===last)
        const gap=s?hypot(r.x-s.from.x,r.d-s.from.d):Infinity
        if(end&&!(s&&s!==end&&gap<near.call))return last.who.split(',')[0]+' · '+way(map,r,end.from)
        return gap<near.call&&s.from.d>r.d-10?s.m.who+' · '+round(gap)+' m'+(s.from.x<r.x-6?' · left':s.from.x>r.x+6?' · right':''):''
      }
      const {m,to}=active
      return m.name+' · '+(m.clue||way(map,r,to))+(m.limit?' · '+max(0,ceil(m.limit-active.time))+' s':m.gentle?' · under '+m.gentle+' km/h':m.careful?' · do not fall':'')
    },
    // For the maps: who still waits, or where the thing in hand goes. A search shows nothing: that is the game.
    marks(){
      if(active)return active.m.clue?[]:[{x:active.to.x,d:active.to.d,name:active.m.name,to:true}]
      return spots.filter(s=>api.waits(s.m)).map(({m,from})=>({x:from.x,d:from.d,name:m.name+' · '+m.who,done:!!done[m.id]}))
    }
  }
  return api
}
