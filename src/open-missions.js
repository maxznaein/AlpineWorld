// Side missions of the open mountains: somebody beside a piste needs a thing taken somewhere, up or down, by lift or on skis.
// Pure: no DOM and no Three.js. One mission at a time; its own storage key, and no record is ever read or written.
//   from, to   [piste number, metres down] at the edge of that piste, or for a search {at:[d,x]}, with a clue in place of a distance
//   limit      seconds on the snow (the lifts are free), `gentle` a top speed in km/h, `careful` not one fall
const {hypot,abs,max,round,sign,ceil}=Math

export const missions={
  tarnholt:[
    {id:'soup',name:'Hot soup',who:'Ansel, hut cook',from:[3,130],to:[7,2790],limit:300,ask:'Soup for the Larch Chair crew, while it is hot',thanks:'Still steaming. The crew says thank you'},
    {id:'fiddle',name:'The fiddle',who:'Oda',from:[1,3480],to:[2,330],careful:true,ask:'My sister plays at the summit hut tonight and left her fiddle here. Do not fall on it',thanks:'Not a scratch. Come and listen tonight'},
    {id:'battery',name:'Flat battery',who:'Patroller Ivo',from:[6,1660],to:[5,330],ask:'The radio above Ravenfall is dead. Take this battery up on the Crest Chair',thanks:'We hear them again. Good work'},
    {id:'eggs',name:'Two dozen eggs',who:'Berta',from:[8,1960],to:[11,3120],gentle:45,ask:'Eggs for the nursery kitchen. Over 45 km/h they are an omelette',thanks:'All twenty-four. Pancakes for everybody'},
    {id:'ski',name:'One ski short',who:'Milo',from:[9,2620],to:{at:[3218,404]},clue:'By the hut hidden in the trees',ask:'I lost a ski by a little hut in the woods and walked out. Can you find it?',thanks:'Found it! Milo will fetch it from the station'},
    {id:'card',name:'A birthday card',who:'Greta',from:[12,3010],to:[4,920],ask:'Papa is on lift duty up on The Spine and it is his birthday today',thanks:'He is reading it twice'},
    {id:'bell',name:'The lunch bell',who:'Marta',from:[2,1500],to:[8,3500],limit:310,ask:'The nursery bell came up here by mistake. Thirty children do not know it is lunchtime',thanks:'Ding ding! You have never seen skis come off so fast'},
    {id:'kitten',name:'Fast asleep',who:'Runa, vet',from:[1,900],to:[1,3700],gentle:40,ask:'This kitten has a new home down by the gondola. Over 40 km/h she wakes up',thanks:'Still snoring. She has already chosen her chair'},
    {id:'swan',name:'The ice swan',who:'Teodor',from:[4,1500],to:[11,3560],careful:true,ask:'I carved a swan for the party at Larkfield. If you fall, it is a duck',thanks:'Two wings and a beak. It is the star of the party'},
    {id:'view',name:'One for the view',who:'Nils',from:[4,1700],to:{at:[1016,-180]},clue:'At The Eyrie, beside The Spine',ask:'I took off my skis at The Eyrie to look at the view, and walked down with one',thanks:'There it is! Nils says the view was worth it'}
  ],
  firnhallow:[
    {id:'bread',name:'Fresh bread',who:'Lotte, baker',from:[2,160],to:[9,2900],limit:320,ask:'Bread for the Timber Chair hut. It should get there warm',thanks:'Warm all the way through. Thank you'},
    {id:'lens',name:'The good lens',who:'Rasmus',from:[12,4760],to:[3,340],careful:true,ask:'I left my best lens down here and I am filming up on Sundial. Please do not fall',thanks:'Perfect. The light is just right now'},
    {id:'cake',name:'Three tiers',who:'Lotte’s brother',from:[3,620],to:[8,2280],gentle:45,ask:'A wedding cake for the woods. Keep it under 45 km/h',thanks:'Three tiers, and all of them standing'},
    {id:'rope',name:'A dry rope',who:'Guide Sunniva',from:[13,3520],to:[4,720],ask:'My group is waiting above the icefall on Blackthaw and our rope is wet. Take them this one',thanks:'Just in time. We can go on'},
    {id:'ski',name:'Gone in the woods',who:'Emil',from:[8,1960],to:{at:[2276,602]},clue:'Trapper’s hut, on the Back Side',ask:'My ski ran away into the trees, near the old trapper’s hut',thanks:'There it is! Emil owes you a cocoa'},
    {id:'keys',name:'Church keys',who:'Old Henrik',from:[10,1720],to:[13,4480],limit:360,ask:'I still have the church keys and the choir is standing outside in the cold',thanks:'The door is open. Listen to them sing'},
    {id:'reel',name:'Reel two',who:'Karl',from:[9,1600],to:[12,4830],limit:400,ask:'The film has started down in the village, and I still have reel two',thanks:'Just in time for the chase. They kept you a seat'},
    {id:'bees',name:'Sleeping bees',who:'Alma, beekeeper',from:[1,700],to:[13,4000],gentle:40,ask:'My bees are asleep in this box. Over 40 km/h they will not be',thanks:'Not one buzz. There is honey for you in the spring'},
    {id:'cuckoo',name:'The cuckoo clock',who:'Vidar',from:[12,3900],to:[6,900],careful:true,ask:'A clock for my aunt up on Halfmoon. If you fall, it will cuckoo all night',thanks:'Cuckoo! Right on the hour'},
    {id:'gust',name:'One big gust',who:'Tove',from:[2,1300],to:{at:[136,262]},clue:'By the Wind Cross, near the summit',ask:'The wind took my ski at the summit. I think it stopped by the cross',thanks:'You found it! Tove is tying it on this time'}
  ],
  merrowfell:[
    {id:'post',name:'The mail boat',who:'Una, postmistress',from:[1,270],to:[8,2720],limit:350,ask:'This bag has to catch the mail boat. Hand it over by the Fell Chair',thanks:'It made the boat. Well skied'},
    {id:'glass',name:'Lamp glass',who:'The lampkeeper',from:[12,4040],to:[2,300],careful:true,ask:'New glass for the summit lamp. One fall and I start again',thanks:'The lamp is lit. You can see it from the harbour'},
    {id:'tea',name:'Tea for two',who:'Fenna',from:[4,800],to:[6,1470],gentle:40,ask:'A full pot for my mother. Under 40 km/h, or it spills',thanks:'Not a drop spilled'},
    {id:'flare',name:'Two flares',who:'Coastguard Jonna',from:[13,3180],to:[3,520],ask:'The lookout above Undertow is out of flares. Go up with the lifts',thanks:'Now the boats can find their way home'},
    {id:'ski',name:'Net Loft',who:'Pieter',from:[11,2220],to:{at:[2898,-507]},clue:'By the net loft, far left',ask:'I dropped a ski near the old net loft. It is hard to see from the piste',thanks:'You found it! Pieter is dancing'},
    {id:'ring',name:'The ring',who:'Joost',from:[15,2520],to:[16,4180],careful:true,ask:'She is waiting at the harbour and I am a terrible skier. Take the ring, and do not fall',thanks:'She said yes'},
    {id:'hammer',name:'Going, going',who:'Bram, auctioneer',from:[9,1700],to:[12,4180],limit:320,ask:'The fish auction is about to begin in the harbour, and my hammer is up here',thanks:'Sold! To the lady with the bucket'},
    {id:'lobster',name:'Mister Pinch',who:'Maud',from:[1,2000],to:[1,4120],gentle:40,ask:'This lobster is retiring to the harbour aquarium. Over 40 km/h he gets seasick',thanks:'He waved a claw. That means thank you'},
    {id:'bottle',name:'Ship in a bottle',who:'Captain Wessel',from:[14,3900],to:[4,1200],careful:true,ask:'For my old crew up on Spindrift. It took me thirty years, so please do not fall',thanks:'Not one mast broken. The whole crew is crying'},
    {id:'lantern',name:'The other ski',who:'Ida and Bo',from:[14,3300],to:{at:[4228,566]},clue:'Out at Lantern Point',ask:'We lost a ski watching the boats at Lantern Point. Now we have three between us',thanks:'Four again! Ida and Bo can both go home'}
  ]
}
const near={give:8,find:9,slow:2.8,call:220}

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
  let spots=[],active=null,rider=null,falls=0,called=null,c=null
  const stop=()=>{active=null}
  const over=(emit,text,good)=>{stop();emit('work',{text,level:good?'good':'',seconds:good?4.5:3.5})}
  const api={
    list,done,get active(){return active},get spots(){return spots},
    get count(){return list.filter(m=>done[m.id]).length},
    text:()=>api.count+' of '+list.length+' missions',
    begin(course){
      c=course;stop();rider=called=null
      spots=list.map(m=>({m,from:beside(c,m.from),to:!Array.isArray(m.to)?{x:m.to.at[1],d:m.to.at[0],side:1}:beside(c,m.to)}))
    },
    // Looks on after the ordinary step of the ride.
    step(r,dt,emit){
      if(!c||r.crash)return
      if(r!==rider){rider=r;falls=r.falls}
      const fell=r.falls>falls;falls=r.falls
      if(active){
        const {m,to}=active,gap=hypot(r.x-to.x,r.d-to.d)
        active.time+=dt;active.top=max(active.top,r.speed*3.6)
        if(m.careful&&fell)return over(emit,m.name+' · You fell. Go back to '+m.who+' to try again')
        if(m.gentle&&r.speed*3.6>m.gentle+1)return over(emit,m.name+' · Too fast. Go back to '+m.who+' to try again')
        if(m.limit&&active.time>m.limit)return over(emit,m.name+' · Too late. Go back to '+m.who+' to try again')
        if(gap<(m.clue?near.find:near.give)&&r.speed<near.slow&&r.contact){
          const first=!done[m.id];done[m.id]=(done[m.id]||0)+1
          try{storage.setItem(key,JSON.stringify(done))}catch{}
          over(emit,m.thanks+(first?' · '+api.count+' of '+list.length:''),true)
        }
        return
      }
      let best=null,gap=near.call
      for(const s of spots){const v=hypot(r.x-s.from.x,r.d-s.from.d);if(v<gap){best=s;gap=v}}
      if(best&&gap<near.give&&r.speed<near.slow&&r.contact){
        active={...best,time:0,top:0};called=null
        emit('work',{text:best.m.ask,level:'good',seconds:6})
      }else if(best&&best!==called&&best.from.d>r.d&&!done[best.m.id]){
        called=best;emit('work',{text:best.m.who+' is waving. Stop beside them',level:'',seconds:3})
      }
    },
    // For the line under the name of the mountain.
    hud(r){
      if(!active){
        const s=called;if(!s)return ''
        const gap=hypot(r.x-s.from.x,r.d-s.from.d)
        return gap<near.call&&s.from.d>r.d-10?s.m.who+' · '+round(gap)+' m'+(s.from.x<r.x-6?' · left':s.from.x>r.x+6?' · right':''):''
      }
      const {m,to}=active
      return m.name+' · '+(m.clue||way(map,r,to))+(m.limit?' · '+max(0,ceil(m.limit-active.time))+' s':m.gentle?' · under '+m.gentle+' km/h':m.careful?' · do not fall':'')
    },
    // For the maps: who still waits, or where the thing in hand goes. A search shows nothing: that is the game.
    marks(){
      if(active)return active.m.clue?[]:[{x:active.to.x,d:active.to.d,name:active.m.name,to:true}]
      return spots.map(({m,from})=>({x:from.x,d:from.d,name:m.name+' · '+m.who,done:!!done[m.id]}))
    }
  }
  return api
}
