// Run identity: what makes each run its own. Every run has a
// signature shape (a bowl, a couloir, a road with tight bends, a dam and a
// frozen lake...), three named sections, and an honest difficulty colour
// measured from its real steepness (European marking: green, blue, red,
// black; itineraries yellow-orange and never groomed).
// Pure and three-free. trails.js composes these layers into the course; they
// have their own seeded noise and never touch the course's random sequence,
// so the gates (and so what the online service checks) stay as they were.
import {expansion} from './expansion.js'
import {expansion2} from './expansion-2.js'
import {moreRuns,like} from './more-runs.js'
import {soloRuns} from './solo-runs.js'
import {modes} from './config.js'

// The signature lives between `from` and the zone's end: clear of the start
// bench, the arch, the trail board and the summit gondola above, and of the
// finish area (and, on routes 0 and 4, the drag lift's track) below.
export const from=110
export const zoneEnd=(route,length)=>length-(route===0||route===4?215:90)
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)}
function noise(seed){
  return ()=>{
    seed=(seed+0x6D2B79F5)|0
    let t=Math.imul(seed^(seed>>>15),1|seed)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
// European grades. `index` is the shape the lists draw (style.css .grade-n):
// a circle for green and blue, a square for red, a diamond for black and a
// dashed diamond for an itinerary.
export const levels={
  green:{label:'Very easy',color:'#35b56a',paint:'#1e8f4d',index:4},
  blue:{label:'Easy',color:'#3ba9ff',paint:'#1f5fd1',index:0},
  red:{label:'Intermediate',color:'#ff574b',paint:'#d42a22',index:1},
  black:{label:'Expert',color:'#152035',paint:'#16181c',index:2},
  itinerary:{label:'Itinerary',color:'#f5a524',paint:'#e8a417',index:3}
}
// The thresholds: the mean gradient of the steepest 60 m (steepness below).
export const limits={green:.15,blue:.25,red:.40}
export const levelFor=steep=>steep<=limits.green?'green':steep<=limits.blue?'blue':steep<=limits.red?'red':'black'

// The table. Per run: `shape` (its archetype), `level`, `g` the mean gradient
// it is built to, `roll` how much of the mountain's broad rolls it keeps,
// `half` its half-width through the signature (metres), `bend` how much of the
// mountain's meander it keeps, `f` its features and `sec` its three sections.
// A feature's span is a share of the signature zone (from..zoneEnd):
//  pitch    ['p',u0,u1,k]          the gradient times 1+k (k<0 a bench or flat)
//           ['steps',u0,u1,n,up,flat] n benches, each a flat then a drop
//           ['ramp',u0,u1,k]       steepening steadily over the edge (a rollover)
//  height   ['roll',u0,u1,λ,h]     rollers λ apart, h high
//           ['bump',u,len,h]       one hump (a dam crest, a lip, a bridge)
//           ['debris',u0,u1,h]     an uneven field of humps, 22-46 m long (no kicker among them)
//  line     ['s',u0,waves,λ,amp]   S-bends; ['z',u0,u1,legs,deg,ease] zigzags
//           ['x',u0,u1,dx,ease]    a traverse or dogleg; ['arc',u0,u1,dx] one sweep out and back
//           ['bend',u0,u1,f]       the mountain's meander times f
//           ['turn',u0,u1,deg0,deg1,ease] one long curve: in to deg0 across the hill,
//                                  swinging steadily round to deg1, then out again
//  width    ['w',u0,u1,half,soft]
//  banks    ['wall'|'cut'|'rim',u0,u1,h,side,beat] (side -1 left, 1 right, 0 both)
//           ['drop',u0,u1,h,side], ['tilt',u0,u1,k], ['rough',u0,u1,h]
//           ['dish',u0,u1,h]       the edges h above the middle: a natural half-pipe, or a whale's back (h<0)
//  snow     ['ice'|'crust'|'powder',u0,u1,amount], ['calm',u0,u1,f] (rolls times f)
//  play     ['berm',u0,u1,h]       the outside of every bend banked up, h at the tightest
// A row may also carry `play`, for free ski alone: a score of side lines from top to bottom, one letter for each equal stretch of the run
// (a small letter on the left, a capital on the right, `.` nothing): w waves, g a weaving gully, b a bank to ride up,
// s a ridge that parts the way, u a short half-pipe across the whole piste. Beside w, b and g one half stays smooth: the easy way past.
const runs=[
  // Vento
  [{shape:'terraces',level:'green',g:.129,roll:.03,half:14,bend:.75,f:[['w',.3,.68,22,60],['steps',.06,.94,3,.06,-.16]],sec:[[.05,'Sun Deck'],[.38,'Larch Meadow'],[.72,'Nursery']]},
   {shape:'ridge',level:'red',g:.262,roll:.6,half:11.5,bend:.6,f:[['bend',.06,.56,.35],['drop',.08,.56,15,0],['crust',.08,.56,.7],['p',.06,.5,-.12],['p',.6,.9,.2],['s',.6,1.5,220,10]],sec:[[.07,'The Crest'],[.38,"Falcon's Perch"],[.64,'Larch Gate']]},
   {shape:'chute',level:'black',g:.322,roll:.55,half:11.5,bend:.8,f:[['w',.3,.48,7,40],['wall',.28,.5,12,0],['p',.5,.59,.95],['p',.62,.82,-.22],['rough',.62,.84,.18]],sec:[[.22,'The Gate'],[.49,'Rocca Wall'],[.64,'Scree Run']]},
   {shape:'couloir',level:'itinerary',g:.37,roll:.45,half:11,bend:.55,f:[['w',.27,.42,5.2,40],['wall',.23,.45,13,0],['p',.22,.5,.22],['ice',.34,.42,.55]],sec:[[.16,'Mouth'],[.37,'Ice Curtain'],[.6,'Gully Exit']]},
   {shape:'road',level:'green',g:.142,roll:.03,half:11,bend:.45,f:[['cut',.04,.96,4.5,-1],['drop',.04,.96,9,1],['s',.3,1.5,200,17],['p',.54,.59,-.15],['w',.82,.96,13,40]],sec:[[.3,"Woodcutter's Bend"],[.54,'Stream Bridge'],[.82,'Chapel Clearing']]}],
  // Arolla
  [{shape:'traverse',level:'blue',g:.168,roll:.45,half:12.5,bend:.15,f:[['x',0,.13,28,50],['x',.14,.6,-108,60],['tilt',.14,.6,-.07],['drop',.14,.6,12,1],['x',.66,.95,75,70],['w',.66,.95,17,60],['p',.68,.95,-.25]],sec:[[.11,'Balcony'],[.36,'Telescopes'],[.68,'Meadow']]},
   {shape:'lake',level:'red',g:.258,roll:.7,half:11,bend:.7,f:[['bump',.3,40,2.4],['p',.33,.48,-1.1,30],['calm',.33,.48,0],['w',.33,.48,17,40],['ice',.335,.475,.9],['rim',.33,.48,6,0],['p',.5,.62,.2]],sec:[[.27,'Dam Crest'],[.35,'Frozen Lake'],[.5,'Spillway']]},
   {shape:'schuss',level:'black',g:.34,roll:.4,half:12,bend:.12,f:[['p',.18,.52,.6],['p',.56,.64,-.55],['bend',.6,1,3],['calm',.18,.52,.5]],sec:[[.14,'Top of the Face'],[.36,'The Mast'],[.56,'Compression']]},
   {shape:'serac weave',level:'itinerary',g:.4,roll:.55,half:10,bend:.4,f:[['w',.3,.62,6.5,50],['s',.2,4,120,6],['wall',.18,.7,9,0,70],['rough',.7,.9,.22],['ice',.3,.62,.35]],sec:[[.1,'Wands'],[.3,'Serac Alley'],[.74,'Moraine']]},
   {shape:'terraced road',level:'green',g:.131,roll:.03,half:10,bend:.5,f:[['steps',.06,.94,5,.05,-.14],['x',.18,.4,34,50],['x',.56,.78,-34,50],['cut',.06,.94,2.2,-1]],sec:[[.07,'Upper Mayens'],[.42,'Granaries'],[.75,'Fountain']]}],
  // Kestrel
  [{shape:'boulevard',level:'blue',g:.158,roll:.35,half:17,bend:.2,f:[['arc',.55,.95,34],['p',.78,.96,-.4]],sec:[[.05,'Lookout'],[.24,'The Mile'],[.78,'Sundown Flats']]},
   {shape:'rollers',level:'red',g:.27,roll:.45,half:10.5,bend:.8,f:[['roll',.3,.72,60,2.2],['cut',.06,.94,2.4,0]],sec:[[.1,'Cedar Gate'],[.2,'Old Giant'],[.32,'Roller Coaster']]},
   {shape:'bowl',level:'black',g:.33,roll:.5,half:11.5,bend:.7,f:[['bump',.19,34,1.8],['w',.24,.58,36,70],['p',.22,.46,.45],['rim',.2,.62,16,0],['w',.63,.71,7.5,40],['cut',.63,.71,5,0],['powder',.24,.58,.6]],sec:[[.19,'Cornice Lip'],[.3,'The Bowl'],[.62,'Den Exit']]},
   {shape:'avalanche path',level:'itinerary',g:.385,roll:.45,half:10,bend:.1,f:[['w',.14,.5,7,50],['p',.12,.55,.28],['debris',.68,.88,1],['bend',.6,1,3]],sec:[[.08,'Start Zone'],[.3,'The Track'],[.68,'Debris Fan']]},
   {shape:'creek road',level:'green',g:.141,roll:.03,half:10,bend:.4,f:[['s',.12,3,300,10],['drop',.08,.92,3.5,-1],['p',.48,.53,-.15]],sec:[[.1,'Split Rail'],[.48,'Trestle'],[.78,'Homestead']]}],
  // Asahi
  [{shape:'lane',level:'green',g:.143,roll:.03,half:13,bend:.5,f:[['s',.04,3,200,6]],sec:[[.1,'Lantern Bend'],[.4,'Birch Hall'],[.78,'Village Gate']]},
   {shape:'mounds',level:'blue',g:.165,roll:.5,half:15,bend:.8,f:[['roll',.12,.86,70,1.3],['rough',.12,.86,.12],['powder',.1,.9,.35]],sec:[[.1,'Monster Field'],[.45,'Rime Hut'],[.62,'Mounds']]},
   {shape:'doglegs',level:'black',g:.32,roll:.5,half:11.5,bend:.45,f:[['x',.21,.28,32,40],['p',.28,.37,.65],['p',.45,.55,-.5],['x',.65,.72,-32,40],['p',.72,.8,.6]],sec:[[.2,'First Dogleg'],[.45,'Steam Pool'],[.65,'Fox Turn']]},
   {shape:'wind ridge',level:'itinerary',g:.37,roll:.55,half:10,bend:.55,f:[['w',.06,.4,6.5,50],['p',.1,.5,.2],['drop',.06,.6,12,1],['wall',.06,.6,4,-1],['crust',.06,.6,.8],['rough',.6,.92,.14],['w',.62,.92,12,50],['powder',.6,.92,.8]],sec:[[.08,'Wind Lip'],[.4,'Radar'],[.62,'Pillow Field']]},
   {shape:'snow corridor',level:'green',g:.143,roll:.03,half:10,bend:.5,f:[['cut',.28,.66,6,0],['s',.7,1,260,9]],sec:[[.28,'Snow Walls'],[.55,'Fire Ladder'],[.76,'Village Road']]}],
  // Lumière
  [{shape:'hummocks',level:'green',g:.136,roll:.03,half:16,bend:.7,f:[['roll',.14,.86,30,.42],['w',.2,.86,18,60]],sec:[[.08,'Pasture'],[.4,'Alpage'],[.6,'Dewdrop Rollers']]},
   {shape:'valley',level:'blue',g:.17,roll:.4,half:15,bend:.6,f:[['rim',.06,.94,20,0],['s',.18,2,420,13]],sec:[[.08,'Valley Mouth'],[.4,'Refuge Knoll'],[.62,'Meander']]},
   {shape:'headwall',level:'black',g:.335,roll:.45,half:11.5,bend:.6,f:[['p',.12,.2,.85],['steps',.24,.42,3,.35,-.35],['x',.46,.6,-48,50],['x',.82,.95,48,50],['p',.46,.6,-.15]],sec:[[.11,'Needle Wall'],[.24,'Granite Steps'],[.45,'Fast Traverse']]},
   {shape:'couloir',level:'itinerary',g:.385,roll:.45,half:10,bend:.45,f:[['w',.16,.44,4.6,40],['wall',.14,.46,15,0],['p',.2,.5,.28]],sec:[[.12,'North Gate'],[.35,'Old Lift'],[.62,'Couloir Exit']]},
   {shape:'lake road',level:'green',g:.13,roll:.03,half:10,bend:.45,f:[['s',.1,2,300,14],['p',.55,.66,-.8,30],['calm',.55,.66,0],['w',.55,.66,16,40],['ice',.555,.655,.9],['rim',.54,.67,3,0]],sec:[[.48,'Lakeside'],[.6,'Boathouse'],[.8,'Village Shore']]}],
  // Boreal
  [{shape:'bowl',level:'blue',g:.155,roll:.4,half:14,bend:.6,f:[['w',.24,.66,28,70],['rim',.2,.7,11,0],['p',.3,.55,.3]],sec:[[.22,'Star Bowl'],[.5,'Glass Cabin'],[.74,'Birch Edge']]},
   {shape:'traverse',level:'red',g:.285,roll:.6,half:11,bend:.3,f:[['x',0,.1,-42,50],['x',.12,.4,96,60],['cut',.04,.5,2,0],['x',.58,.95,-54,70],['p',.12,.4,.12]],sec:[[.05,'The Cut'],[.3,'H-Poles'],[.58,'Fjord Corner']]},
   {shape:'headwall',level:'black',g:.33,roll:.5,half:11.5,bend:.7,f:[['p',.34,.48,.75],['w',.6,.8,9,50],['s',.6,3,150,5]],sec:[[.1,'Floodlights'],[.33,'Midnight Wall'],[.6,'Dark Birches']]},
   {shape:'spur',level:'itinerary',g:.37,roll:.5,half:11,bend:.5,f:[['w',.1,.28,7,50],['drop',.06,.42,14,0],['ramp',.45,.72,.85],['crust',.06,.42,.6]],sec:[[.07,'The Spur'],[.44,'Rollover'],[.72,'Lighthouse View']]},
   {shape:'path',level:'green',g:.141,roll:.03,half:10,bend:.4,f:[['s',.06,5,160,6],['p',.45,.52,-.15]],sec:[[.08,'First Lantern'],[.45,'Turf Huts'],[.75,'Drying Racks']]}],
  // Tasman
  [{shape:'terraces',level:'blue',g:.16,roll:.35,half:17,bend:.6,f:[['steps',.08,.74,3,.35,-.5],['w',.76,.95,21,60]],sec:[[.08,'Tussock Flats'],[.42,'Woolshed'],[.76,'Creek Fan']]},
   {shape:'traverse',level:'red',g:.28,roll:.6,half:11.5,bend:.35,f:[['x',.12,.23,50,50],['x',.25,.5,-110,60],['tilt',.24,.54,.12],['x',.64,.94,60,70],['rough',.26,.5,.08]],sec:[[.08,'Rope Tow'],[.24,'Kea Hut'],[.5,'Long Traverse']]},
   {shape:'icefall',level:'black',g:.32,roll:.35,half:11.5,bend:.6,f:[['steps',.14,.8,3,.95,-.6],['ice',.14,.8,.4]],sec:[[.14,'First Step'],[.37,'Blue Cascade'],[.6,'Third Step']]},
   {shape:'sidehill',level:'itinerary',g:.39,roll:.5,half:10,bend:.6,f:[['w',.3,.55,6.5,50],['tilt',.04,.96,.16],['crust',.04,.96,.7],['rough',.5,.95,.14]],sec:[[.08,'Spine'],[.42,'Tin Hut'],[.66,'Sastrugi']]},
   {shape:'zigzags',level:'green',g:.141,roll:.03,half:10,bend:.3,f:[['z',.24,.76,8,31,85],['p',.86,.97,-.1]],sec:[[.06,'Top Gate'],[.24,'Zigzags'],[.86,"Musterer's Hut"]]}],
  // Cairn
  [{shape:'moor',level:'blue',g:.15,roll:.45,half:16,bend:.5,f:[['s',.1,2,340,15],['rough',.1,.9,.08]],sec:[[.08,'Snow Fences'],[.42,'The Cairn'],[.7,'Heather Brae']]},
   {shape:'corrie',level:'red',g:.26,roll:.45,half:12,bend:.6,f:[['p',.1,.26,.22],['w',.28,.6,22,60],['p',.3,.58,-.42],['rim',.18,.64,18,0],['bump',.64,40,1.6],['p',.68,.82,.1]],sec:[[.1,'Back Wall'],[.36,'Tors'],[.62,'Corrie Lip']]},
   {shape:'plateau',level:'black',g:.3,roll:.4,half:11.5,bend:.5,f:[['p',.02,.14,-.82,30],['calm',.02,.14,.1],['w',.02,.14,18,40],['p',.17,.38,.6],['x',.43,.51,30,45],['x',.8,.9,-30,45]],sec:[[.03,'Plateau'],[.15,'Weather Station'],[.42,'Dogleg']]},
   {shape:'cornice gap',level:'itinerary',g:.37,roll:.45,half:10,bend:.5,f:[['w',.08,.15,4.6,24],['cut',.07,.16,6,0],['p',.15,.3,.75],['rough',.7,.9,.1]],sec:[[.07,'Cornice Gap'],[.15,'The Wall'],[.7,'Bothy']]},
   {shape:'drove road',level:'green',g:.138,roll:.03,half:10,bend:.5,f:[['cut',.06,.94,1.3,0],['s',.08,2,360,12],['bump',.45,30,.4]],sec:[[.07,'Dykes'],[.44,'Stone Bridge'],[.75,'Shieling']]}],
  // Cóndor
  [{shape:'benches',level:'blue',g:.155,roll:.35,half:20,bend:.5,f:[['steps',.05,.94,4,.16,-.5]],sec:[[.05,'High Plain'],[.4,'Domes'],[.55,'Benches']]},
   {shape:'buttress',level:'red',g:.28,roll:.6,half:12,bend:.5,f:[['wall',.22,.58,20,-1],['x',.42,.5,-46,40],['x',.66,.95,46,60]],sec:[[.22,'Buttress'],[.34,'Eagle Ledge'],[.44,'Dogleg']]},
   {shape:'ledge',level:'black',g:.33,roll:.45,half:11.5,bend:.4,f:[['w',.1,.4,9,50],['wall',.1,.4,14,-1],['drop',.1,.4,22,1],['bend',.1,.4,.3],['p',.1,.4,-.15],['p',.42,.6,.72]],sec:[[.1,'The Ledge'],[.3,'Shrine'],[.42,'Drop']]},
   {shape:'funnel',level:'itinerary',g:.38,roll:.5,half:10,bend:.6,f:[['p',.28,.45,.35],['w',.04,.24,15,80],['rim',.04,.3,8,0],['w',.3,.42,4.8,40],['wall',.3,.42,12,0,30],['w',.5,.8,12,60]],sec:[[.08,'Funnel'],[.32,'The Choke'],[.52,'Fan']]},
   {shape:'zigzags',level:'green',g:.143,roll:.03,half:10,bend:.3,f:[['z',.2,.8,7,32,95],['cut',.2,.8,3,-1]],sec:[[.1,'Mine Road'],[.45,'Headframe'],[.82,'Corrals']]}]
]
// Routes 5 and 6: two more runs on every mountain, for solo play (trails.js
// `more`), remembered by their turns. Five kinds, each on three or four
// mountains, built differently on each: long even giant-slalom sweeps; short
// linked S-bends through the trees; a long traverse one way and a hard cut
// back across the fall line; one long banked curve round a shoulder; and a
// fast cruiser that falls away twice. About one blue and one red a mountain,
// filling the gap between the greens and the blacks. `k` is the first-three
// route the run is otherwise built like (width outside its signature, gates,
// moguls): 0 for a blue, 1 for a red.
const more=[
  // Vento
  [{shape:'larch slalom',level:'blue',k:0,g:.19,roll:.35,half:9.5,bend:.2,f:[['s',.08,11,128,10.5]],sec:[[.06,'Resin Corner'],[.42,'The Needles'],[.8,'Sawpit']]},
   {shape:'shoulder curve',level:'red',k:1,g:.3,roll:.5,half:11.5,bend:.25,f:[['x',.04,.18,40,50],['turn',.24,.56,-30,30,50],['tilt',.26,.54,-.07],['rim',.22,.58,10,1],['drop',.22,.58,8,-1],['x',.62,.86,-40,60]],sec:[[.1,'Approach'],[.3,'Round the Sasso'],[.66,'Scree Fan']]}],
  // Arolla
  [{shape:'giant slalom',level:'blue',k:0,g:.19,roll:.35,half:13.5,bend:.15,f:[['s',.08,9,200,20]],sec:[[.06,'First Beat'],[.42,'Hay Barns'],[.74,'Larch Ballroom']]},
   {shape:'cutback',level:'red',k:1,g:.3,roll:.5,half:11,bend:.2,f:[['x',.1,.28,-66,50],['x',.3,.4,132,45],['x',.46,.64,-66,60],['tilt',.12,.27,.06]],sec:[[.1,'The Channel'],[.3,'Sluice Gate'],[.48,'Return Leg']]}],
  // Kestrel
  [{shape:'shoulder curve',level:'blue',k:0,g:.19,roll:.35,half:13,bend:.25,f:[['x',.04,.2,-38,50],['turn',.26,.6,26,-26,60],['tilt',.28,.58,.06],['rim',.24,.62,12,-1],['x',.64,.9,38,60]],sec:[[.08,'Salt Lick'],[.3,'Bighorn Bend'],[.66,'Aspen Flats']]},
   {shape:'giant slalom',level:'red',k:1,g:.3,roll:.5,half:13,bend:.15,f:[['s',.1,8,230,24]],sec:[[.08,'Warm Wind'],[.4,'Long Sweeps'],[.72,'Spruce Bench']]}],
  // Asahi
  [{shape:'birch slalom',level:'blue',k:0,g:.19,roll:.35,half:9.5,bend:.2,f:[['s',.06,10,124,10]],sec:[[.06,'Shrine Steps'],[.4,'Cedar Weave'],[.78,'Tea House']]},
   {shape:'fall-aways',level:'red',k:1,g:.25,roll:.2,half:15,bend:.3,f:[['p',.18,.3,-.5],['ramp',.3,.42,.45],['p',.48,.6,-.5],['ramp',.6,.72,.45],['calm',.2,.75,.4]],sec:[[.18,'Gust Bench'],[.32,'First Drop'],[.62,'Second Drop']]}],
  // Lumière
  [{shape:'fall-aways',level:'blue',k:0,g:.155,roll:.2,half:16,bend:.35,f:[['p',.14,.28,-.5],['ramp',.28,.4,.45],['p',.52,.64,-.5],['ramp',.64,.76,.45],['w',.3,.8,18,60]],sec:[[.14,'Le Replat'],[.3,'First Dip'],[.66,'Second Dip']]},
   {shape:'cutback',level:'red',k:1,g:.3,roll:.5,half:11,bend:.2,f:[['x',.06,.21,70,50],['x',.25,.33,-140,40],['x',.38,.53,70,50],['drop',.06,.22,10,1]],sec:[[.08,'The Sash'],[.34,'Hairpin Cut'],[.5,'Glacier Window']]}],
  // Boreal
  [{shape:'shoulder curve',level:'blue',k:0,g:.19,roll:.35,half:12.5,bend:.25,f:[['x',.04,.2,36,50],['turn',.24,.6,-26,26,60],['tilt',.26,.58,-.06],['rim',.22,.62,9,1],['x',.64,.9,-36,60]],sec:[[.08,'Herd Fence'],[.3,'Reindeer Bend'],[.68,'Calving Hollow']]},
   {shape:'birch slalom',level:'red',k:1,g:.3,roll:.5,half:9,bend:.2,f:[['s',.07,10,128,11]],sec:[[.07,'Owl Gate'],[.4,'Pine Weave'],[.76,'The Lavvu']]}],
  // Tasman
  [{shape:'giant slalom',level:'blue',k:0,g:.19,roll:.35,half:14,bend:.15,f:[['s',.06,10,170,17]],sec:[[.07,'Fence Line'],[.4,'High Paddock'],[.75,'Dip Yard']]},
   {shape:'fall-aways',level:'red',k:1,g:.25,roll:.2,half:14,bend:.6,f:[['p',.12,.26,-.5],['ramp',.26,.36,.45],['p',.44,.56,-.45],['ramp',.56,.68,.45],['rough',.1,.3,.06],['arc',.06,.94,-16]],sec:[[.12,'Tussock Shelf'],[.27,'The Southerly'],[.57,'Second Gust']]}],
  // Cairn
  [{shape:'burn slalom',level:'blue',k:0,g:.19,roll:.35,half:10,bend:.2,f:[['s',.06,9,128,10],['cut',.06,.94,1.5,-1]],sec:[[.06,'Footbridge'],[.4,'Alder Bends'],[.78,'Mill Lade']]},
   {shape:'cutback',level:'red',k:1,g:.3,roll:.5,half:11,bend:.2,f:[['x',.05,.26,-68,50],['x',.3,.41,136,40],['x',.46,.67,-68,50],['wall',.06,.26,5,-1]],sec:[[.06,'Deer Fence'],[.44,'The Cutback'],[.62,'Larder Stone']]}],
  // Cóndor
  [{shape:'shoulder curve',level:'blue',k:0,g:.19,roll:.35,half:14,bend:.25,f:[['x',.04,.18,-40,50],['turn',.22,.56,27,-27,60],['tilt',.24,.54,.07],['rim',.2,.58,14,-1],['drop',.2,.58,10,1],['x',.62,.88,40,60]],sec:[[.08,'Puma Tracks'],[.28,'The Curve'],[.64,'Salt Pan']]},
   {shape:'giant slalom',level:'red',k:1,g:.3,roll:.5,half:15,bend:.15,f:[['s',.06,9,250,27]],sec:[[.07,'White Gate'],[.42,'Penitentes'],[.76,'Llama Flats']]}]
]
// Mountains and routes that keep the line they had before this table: none.
// The owner chose to reshape every run; old records stay, marked as from the
// earlier line (save.js recordKey with c.line).
export const lineVersion=2
// Solo free ski has more to do on the first seven pistes of the mountains in solo-runs.js; everything else keeps line 2.
export const soloLine=3
export const lineFor=(mode,route,n=0)=>mode==='free'&&soloRuns[n]?.[route]?soloLine:lineVersion
const added=[...expansion,...expansion2]
export const runOf=(n,r)=>r>6&&moreRuns[n]?moreRuns[n][r-7]:n>=runs.length?added[n-runs.length]?.rows[r]:r<5?runs[n]?.[r]:more[n]?.[r-5]
// Which of the first five a new run is peopled like, by its colour; routes up to 6 are themselves.
export const kindOf=(n,r)=>r>6?like[runOf(n,r).level]??0:r
// The grade as shown everywhere (lists, map, signs, run card). Cheap: no
// course is built.
export function levelOf(n,r){
  const run=runOf(n,r),level=run?run.level:['blue','red','black','itinerary','green'][r]??'black',l=levels[level]
  return {level,itinerary:level==='itinerary',color:l.color,paint:l.paint,label:l.label,index:l.index,steep:level==='itinerary'?'Steep':''}
}
// The colour shown in the run itself (poles, arch, plates, trail board, run
// card, HUD dot): the one the course being ridden earns (trails.js c.level,
// measured on it with its mode and Studio tuning), and a plain word when that
// is not the run's own, which the lists and maps keep showing. The Snow park
// is signed as a park: its lines carry their own S, M and L (park.js).
export const parkSign={label:'Snow park',color:'#b660e6',paint:'#8a3cc2',index:0}
export function levelOn(c){
  const own=levelOf(c.mountain,c.route)
  if(c.mode==='park')return {...parkSign,level:'park',itinerary:false,own:own.level,note:''}
  const level=c.level??own.level,l=levels[level],order=['green','blue','red','black']
  const tuned=c.tuning&&(c.tuning.pitch!==100||c.tuning.bends!==100)
  const note=c.open||level===own.level||own.itinerary?'':`${tuned?'Studio piste':modes[c.mode]+' line'}: ${order.indexOf(level)>order.indexOf(own.level)?'steeper':'gentler'} than the run's usual ${own.level}`
  return {level,itinerary:level==='itinerary',color:l.color,paint:l.paint,label:l.label,index:l.index,own:own.level,note}
}
// A run as it was up to 2.9 (line 1): none of its own shape. trails.js builds
// it only for the medal a best set then keeps (boards.js keptMedal).
export const asBefore=(n,r)=>({run:runOf(n,r),sections:[],from,to:from,meander:()=>1,line:()=>0,width:null,weight:()=>0,lift:()=>0,walls:null,cuts:null,rims:null,drops:null,beat:null,tilt:null,dish:null,rough:null,ice:null,crust:null,powder:null})
// In the Snow park the sections are the park's own parts, where park.js laid
// them: the S, M and L lines from their boards, the halfpipe, the big air.
export function parkSections(p,kicker){
  if(!p)return []
  const out=[{d:Math.round(p.boards[0]?.d??p.from),name:'Park lines'},{d:Math.round(p.pipe.a),name:'Halfpipe'}]
  if(kicker)out.push({d:Math.round(p.pipe.b),name:'Big Air'})
  return out
}

// Catmull-Rom through samples a metre apart; past either end, the end value.
function curve(a){
  const n=a.length-1
  return d=>{
    if(!(d>0))return a[0]
    if(d>=n)return a[n]
    const i=d|0,t=d-i,p0=a[i?i-1:0],p1=a[i],p2=a[i+1],p3=a[i+2<=n?i+2:n]
    return p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0)))
  }
}
function linear(a){
  const n=a.length-1
  return d=>{
    if(!(d>0))return a[0]
    if(d>=n)return a[n]
    const i=d|0
    return a[i]+(a[i+1]-a[i])*(d-i)
  }
}
const win=(d,a,b,soft)=>smooth(a-soft/2,a+soft/2,d)*(1-smooth(b-soft/2,b+soft/2,d))
// The heading the line may take across the hill: well inside what the
// physics frame and the steering aid handle (about 62 degrees).
export const maxHeading=52*Math.PI/180

// The layers of one course. `base` holds the mountain's own line before the
// signature: center(d), half(d), and roll(d) the broad rolls of its floor.
// Returns functions trails.js adds or blends in:
//  meander(d) times the mountain's meander, line(d) metres across,
//  width(d) the half-width it blends to by weight(d), lift(d) metres added to
//  the floor, banks for heightAt off the piste, and the snow flags.
export function layers(n,r,length,o){
  const row=runOf(n,r),gain=o.solo&&soloRuns[n]?.[r],run=gain?{...row,play:gain[0],f:[...row.f,...gain[1]],marks:gain[2]}:row
  if(!run)return null
  const {mode,bends=1,downhill=false,grade,base,snake=()=>0}=o
  const d0=from,d1=zoneEnd(r,length),Z=d1-d0,N=Math.ceil(length)+2,at=u=>d0+u*Z
  const rng=noise(((n+1)*977+r*31+7)|0)
  const park=mode==='park'
  const fz=new Float64Array(N+1)
  // Weight of the signature: in by 60 m into the zone, out by its end.
  const weight=new Float64Array(N+1),broad=new Float64Array(N+1)
  for(let i=0;i<=N;i++){weight[i]=smooth(d0,d0+60,i)*(1-smooth(d1-60,d1,i));broad[i]=smooth(d0,d0+150,i)*(1-smooth(d1-150,d1,i))}
  const feats=run.f
  const each=(kind,fn)=>{for(const f of feats)if(f[0]===kind)fn(f)}
  // Pitch: the gradient's multiplier, and how much of the broad rolls stays.
  const P=new Float64Array(N+1).fill(1),R=new Float64Array(N+1).fill(run.roll),lift=new Float64Array(N+1)
  const pitch=(a,b,k,soft=40)=>{for(let i=0;i<=N;i++){const w=win(i,a,b,soft);if(w>0){P[i]+=k*w;if(k<0)R[i]*=1+k*w}}}
  each('p',([,u0,u1,k,soft])=>pitch(at(u0),at(u1),k,soft))
  each('steps',([,u0,u1,count,up,flat])=>{
    const len=(u1-u0)*Z/count
    for(let j=0;j<count;j++){const a=at(u0)+j*len;pitch(a,a+len/2,flat,28);pitch(a+len/2,a+len,up,28)}
  })
  each('ramp',([,u0,u1,k])=>{const a=at(u0),b=at(u1);for(let i=0;i<=N;i++){const w=win(i,a,b,30);if(w>0)P[i]+=k*w*clamp((i-a)/(b-a))}})
  each('calm',([,u0,u1,f])=>{for(let i=0;i<=N;i++){const w=win(i,at(u0),at(u1),40);if(w>0)R[i]*=1-(1-f)*w}})
  for(let i=0;i<=N;i++)P[i]=1+(P[i]-1)*weight[i]
  // The extra gradient is spread back over the zone, so `grade` stays the mean.
  let sp=0,sw=0
  for(let i=d0;i<=d1;i++){sp+=P[i]-1;sw+=weight[i]}
  const shift=sw?sp/sw:0
  // The run keeps its share of the mountain's rolls from top to bottom, so a
  // green is gentle in its start and finish areas too.
  for(let i=0;i<=N;i++)P[i]=Math.max(.06,P[i]-shift*weight[i])
  // Heights: rollers, humps, debris. Whole waves, so each is zero at both ends.
  each('roll',([,u0,u1,l,h])=>{const a=at(u0),m=Math.floor((at(u1)-a)/l);for(let i=Math.ceil(a);i<=a+m*l;i++)lift[i]+=h*.5*(1-Math.cos((i-a)*2*Math.PI/l))})
  each('bump',([,u,len,h])=>{const a=at(u);for(let i=Math.ceil(a);i<=a+len;i++)lift[i]+=h*.5*(1-Math.cos((i-a)*2*Math.PI/len))})
  each('debris',([,u0,u1,h])=>{let a=at(u0);while(a<at(u1)-20){const l=22+rng()*24,k=h*(.45+rng()*.75);for(let i=Math.ceil(a);i<=a+l;i++)lift[i]+=k*.5*(1-Math.cos((i-a)*2*Math.PI/l));a+=l+rng()*12}})
  // The line across: slopes integrated (traverses, doglegs, zigzags) plus shapes.
  const slope=new Float64Array(N+1),X=new Float64Array(N+1),M=new Float64Array(N+1).fill(1)
  each('x',([,u0,u1,dx,ease=40])=>{
    const a=at(u0),b=at(u1),s=[]
    let sum=0
    for(let i=0;i<=N;i++){const w=smooth(a,a+ease,i)*(1-smooth(b-ease,b,i));s.push(w);sum+=w}
    for(let i=0;i<=N;i++)slope[i]+=dx*s[i]/sum
  })
  each('z',([,u0,u1,legs,deg,ease])=>{
    // Half a leg out, whole legs across and back, half a leg home: it ends where it began.
    const a=at(u0),b=at(u1),leg=(b-a)/legs,t=Math.tan(deg*Math.PI/180),cuts=[a,a+leg/2]
    for(let j=1;j<legs;j++)cuts.push(a+leg/2+j*leg)
    cuts.push(b)
    for(let i=0;i<=N;i++){
      if(i<a-ease||i>b+ease)continue
      let v=0
      for(let j=0;j+1<cuts.length;j++)v+=(j%2?-1:1)*smooth(cuts[j]-ease/2,cuts[j]+ease/2,i)*(1-smooth(cuts[j+1]-ease/2,cuts[j+1]+ease/2,i))
      slope[i]+=t*v
    }
  })
  each('turn',([,u0,u1,deg0,deg1,ease=60])=>{
    const a=at(u0),b=at(u1)
    for(let i=0;i<=N;i++){const w=smooth(a-ease,a,i)*(1-smooth(b,b+ease,i));if(w>0)slope[i]+=w*Math.tan((deg0+(deg1-deg0)*clamp((i-a)/(b-a)))*Math.PI/180)}
  })
  for(let i=1;i<=N;i++)X[i]=X[i-1]+(slope[i]+slope[i-1])/2
  // Whatever a zigzag leaves over is taken out evenly along it.
  if(X[N]!==0&&feats.some(f=>f[0]==='z')){const e=X[N];for(let i=0;i<=N;i++)X[i]-=e*clamp((i-d0)/Z)}
  each('s',([,u0,waves,l,amp])=>{const a=at(u0),b=a+waves*l;for(let i=Math.ceil(a);i<=b;i++)X[i]+=amp*Math.sin((i-a)*2*Math.PI/l)*smooth(a,a+l/2,i)*(1-smooth(b-l/2,b,i))})
  each('arc',([,u0,u1,dx])=>{const a=at(u0),b=at(u1);for(let i=Math.ceil(a);i<=b;i++)X[i]+=dx*Math.sin(Math.PI*(i-a)/(b-a))**2})
  for(let i=0;i<=N;i++)M[i]=run.bend
  each('bend',([,u0,u1,f])=>{for(let i=0;i<=N;i++)M[i]*=1+(f-1)*win(i,at(u0),at(u1),80)})
  for(let i=0;i<=N;i++)M[i]=1+(M[i]-1)*broad[i]
  // Studio bends stretch the signature too; then it is eased back until the
  // line never runs further across the hill than maxHeading, nor out of
  // the band the online service accepts (|x| < 120).
  // A downhill is set on the straightest line the run has.
  let k=park?0:bends*(downhill?.55:1)
  const centre=(i,k)=>base.center(i)*(park?1:M[i])+k*X[i]+snake(i)
  for(let tries=0;tries<12&&k>0;tries++){
    let worst=0,wide=0
    for(let i=d0-10;i<=d1+10;i+=2){worst=Math.max(worst,Math.abs(centre(i+1,k)-centre(i-1,k))/2);wide=Math.max(wide,Math.abs(centre(i,k)))}
    if(worst<=Math.tan(maxHeading)&&wide<=72)break
    k*=.88
  }
  const line=new Float64Array(N+1)
  for(let i=0;i<=N;i++)line[i]=k*X[i]
  // The floor: the gradient and rolls as built, less those of the mountain's
  // own line. The first 60 m (the start, the arch, the summit gondola's top
  // station) keep the mountain's; the run-out past the finish eases back to it.
  const H=new Float64Array(N+1),own=i=>smooth(60,110,i)*(1-smooth(length,length+40,i))
  // A road keeps its gradient along the way it winds, as real roads do: the
  // fall line is steeper where it runs across the hill.
  if(run.level==='green'&&!park)for(let i=d0;i<=d1;i++){const c=(centre(i+1,k)-centre(i-1,k))/2;P[i]*=1+(Math.hypot(1,c)-1)*weight[i]}
  if(!park){
    let b0=base.roll(0)
    for(let i=1;i<=N;i++){
      const b1=base.roll(i),m=i-.5,t=own(m),pm=(P[i]+P[i-1])/2,rm=1+((R[i]+R[i-1])/2-1)*t
      H[i]=H[i-1]-(grade*pm-base.grade)*t+(rm-1)*(b1-b0)
      b0=b1
    }
    for(let i=0;i<=N;i++)H[i]+=lift[i]
  }
  // Width: the run's own, widened or pinched by its features, and opened by
  // the heading so a road at 45 degrees is as wide as it is straight.
  const W=new Float64Array(N+1)
  const wob=rng()*6,wob2=rng()*6
  for(let i=0;i<=N;i++)W[i]=run.half*(1+.06*Math.sin(.021*i+wob)+.04*Math.sin(.053*i+wob2))
  each('w',([,u0,u1,h,soft=50])=>{for(let i=0;i<=N;i++){const w=win(i,at(u0),at(u1),soft);if(w>0)W[i]+=(h-W[i])*w}})
  for(let i=1;i<N;i++){const c=(centre(i+1,k)-centre(i-1,k))/2;W[i]*=Math.hypot(1,c)*(downhill?1.16:1)}
  W[0]=W[1];W[N]=W[N-1]
  // Banks off the piste and the snow on it.
  const band=()=>new Float64Array(N+1)
  const sides={wall:[band(),band()],cut:[band(),band()],rim:[band(),band()],drop:[band(),band()]},used=new Set()
  const beat=new Float64Array(N+1).fill(1)
  for(const kind of Object.keys(sides))each(kind,([,u0,u1,h,side=0,b=0])=>{
    used.add(kind)
    for(let i=0;i<=N;i++){
      const w=win(i,at(u0),at(u1),kind==='rim'?80:30)
      if(!w)continue
      if(side<=0)sides[kind][0][i]+=h*w
      if(side>=0)sides[kind][1][i]+=h*w
      // Serac blocks and buttresses: the wall comes and goes along the run.
      if(b)beat[i]=1-w*.6*(1-Math.max(0,Math.sin(i*2*Math.PI/b)))
    }
  })
  const flag=kind=>{let a=null;each(kind,([,u0,u1,v,soft=30])=>{a??=band();for(let i=0;i<=N;i++)a[i]+=v*win(i,at(u0),at(u1),soft)});return a}
  // The park keeps its piste as it was designed: only the banks beyond it change.
  const tilt=park?null:flag('tilt'),rough=park?null:flag('rough'),ice=park?null:flag('ice'),crust=park?null:flag('crust'),powder=park?null:flag('powder')
  const dish=park?null:flag('dish')
  // A cross course builds walls of its own round every bend (trails.js).
  const play=park||mode==='cross'?null:playOf(run,at,i=>centre(i+8,k)-2*centre(i,k)+centre(i-8,k),
    i=>base.grade-(base.roll(i+6)-base.roll(i-6)+H[Math.min(N,i+6)]-H[i-6])/12,band,mode==='free')
  const L=fn=>fn?linear(fn):null
  const sections=run.sec.map(([u,name])=>({d:Math.round(at(u)),name}))
  return {
    run,sections,from:d0,to:d1,
    meander:park?()=>1:curve(M),line:curve(line),width:park?null:curve(W),weight:park?()=>0:curve(weight),lift:park?()=>0:curve(H),
    walls:used.has('wall')?[L(sides.wall[0]),L(sides.wall[1])]:null,ledged:r>6||o.solo,
    cuts:used.has('cut')?[L(sides.cut[0]),L(sides.cut[1])]:null,
    rims:used.has('rim')?[L(sides.rim[0]),L(sides.rim[1])]:null,
    drops:used.has('drop')?[L(sides.drop[0]),L(sides.drop[1])]:null,
    beat:L(beat),tilt:L(tilt),dish:L(dish),play,rough:L(rough),ice:L(ice),crust:L(crust),powder:L(powder)
  }
}
// What the banked bends and the side lines add to the snow at `o` metres from the middle of a piste `w` wide each way,
// or null for none. `turn` is how hard the line bends (+ to the right) metre by metre, `pitch` its gradient. Every shape
// is zero at both its ends, a wave is only as high as the flattest snow under it allows, so that hardly anybody has to climb
// it, and all are broad enough across for a rider who turns over them at 55 km/h to stay near the snow. On a green or a blue
// waves and gullies are lower, so that they hide no snow. A gully grows with the piste.
const TAU=2*Math.PI
const shapes={
  w:(o,t,w,q)=>t<q.n*q.l?q.each[Math.floor(t/q.l)]*.5*(1-Math.cos(t*TAU/q.l))*smooth(0,.6,o/w):0,
  g:(o,t,w,q)=>{
    const k=Math.max(1,w/16),v=Math.abs(o-.52*w-k*Math.min(2.6,.16*w)*Math.sin(t*TAU/q.l))/k
    return v<9?q.h*(.36*Math.exp(-(((v-4.8)/2)**2))-(v<4.4?(1-(v/4.4)**2)**2:0)):0
  },
  b:(o,t,w,q)=>o>0?Math.min(q.h,.36*w)*Math.min(1,o*o/(w*w)):0,
  s:(o,t,w,q)=>{const v=(o-.1*w)/Math.max(3.8*Math.sqrt(q.h),.12*w);return Math.abs(v)<2.6?q.h*Math.exp(-v*v):0},
  u:(o,t,w,q)=>Math.min(q.h,.36*w)*Math.min(1,o*o/(w*w))
}
function playOf(run,at,turn,pitch,band,free){
  const list=[],score=free&&run.play||'',slot=1/score.length,soft={green:.45,blue:.55}[run.level]??1
  let berm=null
  for(const [kind,u0,u1,h] of run.f)if(kind==='berm'){
    const a=at(u0),b=at(u1)
    let top=0
    berm??=band()
    for(let i=Math.ceil(a);i<b;i++)top=Math.max(top,Math.abs(turn(i)))
    for(let i=0;i<berm.length;i++)berm[i]-=h*Math.sign(turn(i))*smooth(.12,.75,Math.abs(turn(i))/(top||1))*win(i,a,b,30)
  }
  // Short bends would bank up in a step: spread over 30 m.
  berm&&=berm.map((_,i)=>{let y=0;for(let j=-15;j<=15;j++)y+=berm[i+j]??0;return y/31})
  for(let j=0;j<score.length;j++){
    const kind=score[j].toLowerCase()
    if(!shapes[kind])continue
    const a=at((j+.06)*slot),L=Math.min(150,at((j+.94)*slot)-a)
    let g=0
    for(let i=Math.ceil(a);i<a+L;i++)g+=pitch(i)/L
    const l=kind==='g'?62:Math.min(46,Math.max(30,52-60*g)),big=k=>k[0]+k[1]*g,each=[]
    if(kind==='w')for(let n=0;(n+1)*l<=L;n++){
      let low=1
      for(let i=Math.ceil(a+n*l);i<a+(n+1)*l;i++)low=Math.min(low,pitch(i))
      each.push((soft<1?.5:.8)*Math.max(0,low)*l/Math.PI)
    }
    list.push({kind,a,L,side:score[j]===kind?-1:1,y:shapes[kind],l,each,n:each.length,
      h:kind==='w'?Math.max(...each):kind==='g'?Math.min(1.9,big([.9,5.5]))*soft:kind==='s'?big([1,4.5])*(run.level==='green'?.5:1):big([2.2,9])})
  }
  if(!berm&&!list.length)return null
  const lean=berm&&linear(berm)
  return Object.assign((o,d,w)=>{
    let y=0
    if(lean){const h=lean(d),e=h>0?o/w:-o/w;if(h&&e>0)y+=Math.abs(h)*Math.min(1,e*e)}
    for(const q of list){const t=d-q.a;if(t>0&&t<q.L)y+=q.y(o*q.side,t,w,q)*(q.y===shapes.w?1:smooth(0,30,t)*(1-smooth(q.L-34,q.L,t)))}
    return y
  },{lines:list})
}
// The height the banks add off the piste: `off` metres past the edge (as
// trails.js counts it, from 0.4 m inside), on the side `s` (0 left, 1 right),
// over `y` the mountain's own bank there. They begin past `clear`, so the
// band a rider can reach (trails.js reach) keeps the mountain's own banks;
// walls rise only past `foot`, beyond any boulder that reaches into that
// band (scenery.js keeps a boulder's centre within 7.1 m of the edge then).
export const clear=4.65,foot=7.2
// The walls of routes 7 to 11 and of solo free ski climb in three faces that step in and out along the piste, with ledges between them
// flat enough to hold snow. Every 50 m or so a gully full of snow comes down through them.
const ledges=(t,d)=>{
  const a=t-.8-.5*Math.sin(.23*d)-.3*Math.sin(.61*d+1),b=t-5.6-.9*Math.sin(.13*d+2)-.5*Math.sin(.47*d),c=t-11.6-1.4*Math.sin(.09*d+4)-.6*Math.sin(.37*d)
  const gully=smooth(.8,.96,Math.sin(.12*d+2*Math.sin(.031*d))),tall=.8+.2*Math.sin(.051*d+1)
  const face=.39*smooth(0,1.6,a)+.09*clamp((a-1.6)/3)+tall*(.29*smooth(0,2,b)+.08*clamp((b-2)/3.6)+.15*smooth(0,3,c))
  return face+(.6*clamp(t/17)-face)*gully
}
export function bank(id,d,off,s,y,x){
  if(off<=clear)return y
  let v=y
  if(id.drops){
    const h=id.drops[s](d)
    if(h>0){const k=clamp(h/8);v=y*(1-k*smooth(clear,clear+6,off))-h*smooth(clear,clear+15,off)}
  }
  if(id.walls){const h=id.walls[s](d);if(h>0&&id.ledged)v*=1-.6*clamp(h/8)*smooth(foot,foot+4,off);if(h>0)v+=h*id.beat(d)*(id.ledged?ledges(off-foot,d+37*s):smooth(foot,foot+6,off))*(1+.12*Math.sin(.31*d+.7*x)+.08*Math.sin(.9*x-.17*d))}
  if(id.cuts){const h=id.cuts[s](d);if(h>0)v+=h*smooth(foot,foot+1.8,off)}
  if(id.rims){const h=id.rims[s](d);if(h>0)v+=h*smooth(foot,foot+28,off)}
  return v
}
// The mean gradient of the steepest `win` metres along the centre line,
// leaving out the start bench and the finish, plus the mean and the
// narrowest half-width there. What a run's colour is measured from.
export function steepness(c,start=100,tail=60,span=60){
  const a0=start,b0=c.length-tail,n=Math.floor(b0-a0)
  const s=new Float64Array(n+1),y=new Float64Array(n+1)
  for(let i=0;i<=n;i++){const d=a0+i;y[i]=c.middle(d);if(i)s[i]=s[i-1]+Math.hypot(1,c.center(d)-c.center(d-1))}
  let steep=0,where=0,j=0,narrow=1e9
  for(let i=0;i<=n;i++){
    narrow=Math.min(narrow,c.half(a0+i))
    while(j<n&&s[j]-s[i]<span)j++
    if(s[j]-s[i]<span)continue
    const g=(y[i]-y[j])/(s[j]-s[i])
    if(g>steep){steep=g;where=a0+i}
  }
  return {steep,where,mean:(y[0]-y[n])/s[n],narrow}
}
// The section a rider at d is in (-1 before the first).
export function sectionAt(c,d){
  const all=c.sections||[]
  let i=-1
  while(i+1<all.length&&d>=all[i+1].d)i++
  return i
}
// Called each frame from the HUD: entering a section says its name once per
// run ("Canalone · Ice Curtain") through #notify, which is role=status, and
// keeps it beside the run's name (the HUD row's flex gap gives the space). No toast in a cut scene or a lesson.
export function sectionCue(c,r,h,quiet,say){
  if(!h||!c.sections)return
  const i=sectionAt(c,r.d)
  if(i===h.section)return
  h.section=i
  const name=i<0?'':c.sections[i].name
  const mark=h.mark??=h.surface?.querySelector('#section')
  if(mark)mark.textContent=name?'· '+name:''
  if(i<0||quiet||r.ended)return
  h.said??=new Set()
  if(h.said.has(i))return
  h.said.add(i)
  say(c.name+' · '+name,'',2.2)
}
