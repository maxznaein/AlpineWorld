// Four new standalone mountains follow the original atlas at indices 12–15.
// Mountain metadata, routes and profile rows use the first expansion's schema.
// Routes 7–11 are appended solo pistes; the existing seven also remain
// available in direct friend rooms, just as on v58.
export const firstSoloExpansionRoute=7

const row=(shape,level,g,roll,half,bend,f,sec,k)=>({shape,level,g,roll,half,bend,f,sec,...(k==null?{}:{k})})

export const expansion2=[
  { mountain:{
    id:'isvel',name:'Isvel',area:'The Glassfall',country:'Rimeward Divide',summit:4050,temp:-15,
    sky:'Glacial blue',type:'sun',snow:24,weather:1,forest:.32,open:.57,pitch:.153,seed:3049,wind:[4.6,3.8,1.17],
    light:['#12376c','#c1deef','#a7cadc','#afd3ee','#bbe2f1','#e7f4ff',.0044,'#e9fbff',-28,33,2.15,3.35,'#d1edf0'],
    runs:[['Ribbon of Glass',2350],['Blue Reach',2880],['Crownfall',3040],['Broken Glacier',3240],['Moraine Road',2570]],
    more:[['Crystal Traverse',2720],['The Hidden Ledge',3520],
          ['Snowglass Way',2780],['Frostpine Passage',2390],['Glacier Gully',2820],['Twin-Horizon Ridge',3420],['Serac Labyrinth',3710]]
  }, rows:[
    row('broad glacial apron','blue',.184,.027,20,.18,[['arc',.10,.53,-48],['arc',.61,.91,37],['w',.22,.66,22,110],['wall',.065,.36,7,-1,96],['p',.57,.81,.12]],[[.08,'Glassfall Balcony'],[.41,'Fan of Rime'],[.76,'Gleam Field']]),
    row('banked moraine traverse','red',.285,.19,14,.24,[['arc',.13,.49,50],['arc',.55,.96,-48],['p',.16,.42,.17],['p',.58,.73,-.22],['wall',.17,.37,8,1,113]],[[.12,'Moraine Ribbon'],[.42,'Ice Window'],[.77,'Long Run-out']]),
    row('stepped icefall headwall','black',.347,.32,13,.19,[['p',.15,.36,.67],['p',.41,.63,-.29],['p',.71,.82,.37],['wall',.10,.38,12,-1,88],['arc',.51,.82,34],['ice',.21,.34,.66]],[[.11,'High Ice'],[.38,'Crownfall Bench'],[.72,'Sleeping Wall']]),
    row('serac couloir','itinerary',.326,.30,13,.21,[['wall',.08,.25,12,1,79],['wall',.26,.53,18,0,97],['w',.25,.52,6.4,85],['s',.19,5,173,10],['p',.25,.48,.43],['powder',.56,.78,.52]],[[.09,'Blue Gate'],[.28,'Broken Glacier'],[.60,'Moraine Fan']]),
    row('shallow scenic traverses','green',.118,.017,16,.16,[['z',.13,.84,10,14,88],['cut',.16,.82,3.7,-1],['p',.25,.39,-.12],['p',.70,.83,-.09],['w',.74,.92,18,90]],[[.10,'Survey Shelter'],[.34,'Glacier Bridge'],[.79,'Low Moraine']]),
    row('broad crystal meanders','blue',.183,.027,13,.16,[['s',.11,5,281,11],['arc',.64,.88,-28],['p',.33,.42,-.15],['w',.53,.71,15.4,100]],[[.11,'Ice Lantern'],[.38,'Crystal Traverse'],[.77,'Lower Ribbon']],0),
    row('offset flank shelves','red',.268,.16,9.8,.17,[['arc',.13,.39,50],['arc',.40,.76,-56],['p',.17,.28,.23],['p',.40,.58,-.13],['p',.64,.77,.21],['wall',.34,.58,6.5,-1]],[[.09,'Polished Stone'],[.41,'Hidden Ledge'],[.76,'Pale Sluice']],1),
    row('wide linked family traverses behind low moraine banks','green',.109,.012,17.8,.17,[['z',.12,.86,7,11,85],['w',.23,.52,22,105],['cut',.17,.60,3.7,-1],['p',.50,.63,-.11],['arc',.69,.85,18]],[[.09,'Snowglass Gate'],[.43,'Family Meadow'],[.82,'Glacier Tow Flats']],-.53),
    row('blue fall line threading the low frostpine stands','blue',.163,.023,11.6,.16,[['arc',.11,.38,-44],['arc',.44,.65,31],['s',.54,4,157,8],['cut',.28,.43,3.3,1],['w',.49,.74,11,70],['p',.71,.82,.15]],[[.11,'Shelter Pines'],[.42,'Frostpine Arcade'],[.76,'Lower Glade']],.34),
    row('banked glacial gully with a shelf between two drops','red',.245,.12,13.2,.16,[['p',.18,.35,.26],['p',.35,.46,-.28],['p',.52,.67,.22],['w',.23,.58,8.4,85],['wall',.16,.54,14,0,87],['arc',.57,.84,-38]],[[.12,'Gully Mouth'],[.39,'Knife Ice Shelf'],[.73,'Pebble Fan']],.96),
    row('long exposed crest with alternating fallaways and viewing terraces','red',.260,.061,11.9,.16,[['x',.09,.38,47,80],['x',.40,.69,-101,118],['x',.71,.92,54,85],['drop',.20,.47,12,-1],['drop',.49,.76,12,1],['rim',.35,.51,8,1],['w',.60,.81,15,110]],[[.14,'Two Glaciers Overlook'],[.41,'Twin-Horizon Saddle'],[.70,'Western Fan']],.87),
    row('unforgiving ice headwalls linked by one banked traverse','itinerary',.363,.22,11.9,.20,[['p',.14,.36,.50],['p',.37,.50,-.31],['p',.54,.76,.38],['wall',.16,.46,19,-1,88],['wall',.47,.77,14,1,72],['w',.20,.48,6.6,82],['ice',.22,.33,.56],['arc',.53,.82,-33],['powder',.70,.83,.32]],[[.13,'Blue Corridor'],[.40,'The Frozen Traverse'],[.72,'Broken Steps']],1.22)
  ]},
  { mountain:{
    id:'karnvoss',name:'Karnvoss',area:'The Ember Bowl',country:'Cinderward Reach',summit:3260,temp:-7,
    sky:'Cinder dawn',type:'sunset',snow:17,weather:4,forest:.47,open:.46,pitch:.149,seed:3719,wind:[6.0,5.1,-.94],
    light:['#424476','#f6ba9f','#b49eaa','#c1b8cf','#c8bad2','#ffc59a',.0052,'#ffbb8d',49,17,1.81,4.21,'#cdbad0'],
    runs:[['Rim Parade',2250],['Obsidian Sweep',2840],['Caldera Steps',2940],['The Spent Vent',3250],['Cinder Carriageway',2590]],
    more:[['Basalt Ferry',2640],['Foundry Flanks',3370],
          ['Warmstone Way',2600],['Juniper Embers',2420],['Coal Creek Cut',2870],['Two Calderas',3270],['Cinderscar',3580]]
  }, rows:[
    row('open crater rim','blue',.181,.025,19,.15,[['arc',.09,.44,46],['arc',.50,.88,-45],['rim',.11,.56,10,-1],['p',.37,.56,.11],['w',.44,.79,20,95]],[[.09,'First Rim'],[.41,'Sun on Cinders'],[.77,'Hearth Flats']]),
    row('arched lava terraces','red',.280,.17,13.5,.19,[['x',.11,.29,-50,97],['x',.38,.62,100,121],['x',.68,.92,-50,97],['p',.30,.45,.16],['p',.57,.72,-.21],['wall',.30,.56,7,-1,119]],[[.08,'Obsidian Brow'],[.41,'Lava Bends'],[.76,'Slide Brook']]),
    row('caldera headwall steps','black',.358,.33,14,.24,[['p',.13,.32,.70],['p',.36,.51,-.47],['p',.58,.81,.37],['rim',.35,.53,11,0],['w',.36,.53,21,80],['arc',.51,.84,42]],[[.12,'Black Crown'],[.38,'Cold Crater Shelf'],[.67,'The Cooled Face']]),
    row('deep volcanic chute','itinerary',.326,.25,12,.21,[['wall',.11,.29,11,-1,106],['wall',.30,.51,15,0,87],['w',.27,.52,6.32,80],['p',.23,.51,.44],['arc',.62,.88,-35],['debris',.65,.82,.30]],[[.11,'Rim Wands'],[.29,'The Spent Vent'],[.65,'Ash Fan']]),
    row('long road around the bowl','green',.116,.016,16,.16,[['arc',.08,.37,-41],['arc',.43,.75,48],['arc',.76,.95,-29],['p',.25,.37,-.08],['p',.63,.72,-.14],['cut',.16,.84,3,-1]],[[.07,'Ashen Refuge'],[.40,'Juniper Shoulder'],[.79,'Cinder Bridge']]),
    row('wide basalt sidehill','blue',.179,.028,12.9,.20,[['s',.11,5,284,11],['arc',.67,.91,39],['w',.32,.66,15.6,110],['p',.28,.40,-.12],['cut',.46,.68,4.2,1]],[[.10,'The Dark Step'],[.39,'Basalt Ferry'],[.75,'South Apron']],0),
    row('horseshoe flank ledges','red',.256,.18,17.6,.22,[['arc',.10,.41,-50],['arc',.44,.77,56],['p',.17,.34,.24],['p',.40,.57,-.24],['p',.65,.76,.20],['rim',.26,.58,9,1]],[[.10,'Ember Balcony'],[.41,'Foundry Ledges'],[.77,'Cinder Run-out']],1),
    row('long family road on the sheltered inner rim','green',.108,.011,17.6,.18,[['arc',.10,.37,-47],['arc',.40,.64,55],['arc',.69,.91,-33],['p',.35,.52,-.11],['cut',.16,.62,4.2,-1],['w',.61,.84,20,80]],[[.12,'Warmstone Gate'],[.45,'Ashwood Rest'],[.80,'Coalbank Flats']],-.54),
    row('blue winter glade with staggered turns and an open run-out','blue',.168,.022,12.6,.19,[['s',.12,5,206,9],['arc',.57,.82,38],['w',.24,.55,11.2,85],['p',.29,.43,-.12],['p',.62,.75,.14],['rim',.22,.47,4,1]],[[.10,'Juniper Arch'],[.41,'Ember Glade'],[.77,'Warm Needle Apron']],.35),
    row('red river-cut with a banked double elbow and lava walls','red',.248,.12,13.5,.19,[['arc',.14,.39,43],['arc',.43,.65,-37],['w',.26,.62,9.2,90],['wall',.23,.60,14,0,89],['p',.20,.42,.24],['p',.47,.58,-.22],['p',.58,.73,.20]],[[.13,'Coal Creek Gate'],[.42,'Twin Elbows'],[.75,'Cold Lava Fan']],1.02),
    row('separate exposed bowls divided by a long blade of basalt','red',.263,.074,11.8,.17,[['x',.07,.34,-50,104],['x',.37,.67,104,118],['x',.72,.93,-54,96],['drop',.14,.46,14,1],['drop',.49,.75,11,-1],['rim',.40,.60,7,0],['w',.66,.86,15,100]],[[.10,'Near Caldera'],[.43,'Basalt Blade'],[.75,'Far Caldera']],.94),
    row('hard volcanic scar split by short uneven lava aprons','itinerary',.355,.21,12.4,.21,[['p',.13,.34,.55],['p',.37,.48,-.27],['p',.53,.74,.32],['wall',.14,.47,19,0,89],['w',.27,.56,7,90],['arc',.49,.82,27],['crust',.18,.33,.57],['debris',.66,.78,.24]],[[.11,'Cinderscar Wands'],[.42,'Bitter Stone Step'],[.70,'Spatter Apron']],1.24)
  ]},
  { mountain:{
    id:'ildervale',name:'Ildervale',area:'The Wispwood',country:'Silven Reach',summit:3690,temp:-13,
    sky:'Silver frost',type:'sun',snow:52,weather:1,forest:.96,open:.018,pitch:.123,seed:4921,wind:[2.1,2.8,.46],
    light:['#103858','#d8e8ef','#bdcbd6','#d5e1ed','#dbe5ee','#fff4df',.00345,'#fbefd3',-46,22,2.30,3.18,'#f7f9fb'],
    runs:[['Whitewood Promenade',1840],['Summit Window',2710],['Silent Spire',3040],['Rime Chimney',2250],['Lantern Road',1660]],
    more:[['Birch Cadence',2380],['Ice Mirror',3380],
          ['Paperbark Boulevard',2320],['Silver Weave',2590],['Wispwater Gully',2980],['Lone Crown Ridge',3160],['Pale Needle',3520]]
  }, rows:[
    row('gentle birch lane and clearing','green',.112,.013,10.9,.11,[['s',.11,4,227,8],['arc',.56,.91,27],['w',.27,.42,16.8,80],['p',.67,.81,-.05]],[[.09,'First Silver Grove'],[.42,'Lone Crown Window'],[.79,'Whitewood Yard']]),
    row('broad high powder shelf and fall line','red',.269,.125,18.2,.19,[['arc',.08,.37,-41],['p',.28,.52,.16],['cut',.30,.54,5,-1],['p',.58,.69,-.14],['w',.40,.84,20.3,100],['arc',.64,.88,34]],[[.10,'Summit Window'],[.43,'Frost Veil'],[.75,'Silver Glade']]),
    row('wind-packed granite ridge','black',.339,.24,12,.19,[['p',.14,.31,.58],['p',.39,.53,-.29],['p',.61,.77,.46],['w',.18,.41,10,78],['cut',.46,.73,10,1],['arc',.47,.85,-26]],[[.10,'Crown Cornice'],[.41,'Telescope Shelf'],[.69,'Quiet Headwall']]),
    row('open-mouth powder chimney','itinerary',.360,.23,12,.19,[['w',.24,.53,6.9,78],['wall',.24,.53,15,0,97],['p',.27,.48,.35],['arc',.57,.92,26],['powder',.59,.81,.48]],[[.11,'Rime Mouth'],[.29,'The Chimney'],[.64,'Snowcap Fan']]),
    row('long flowing lantern avenue','green',.118,.013,15.8,.14,[['arc',.10,.32,44],['arc',.34,.60,-49],['arc',.64,.89,37],['w',.62,.92,18,100],['p',.46,.56,-.08],['cut',.20,.48,2,-1]],[[.11,'Sable Bridge'],[.40,'Lantern Avenue'],[.81,'Gentle Landing']]),
    row('wide linked birch turns','blue',.178,.019,14.2,.16,[['s',.10,6,271,13],['arc',.66,.94,-24],['w',.53,.86,16.5,110],['p',.34,.46,-.12]],[[.11,'The First Fork'],[.41,'Birch Cadence'],[.78,'Long Opening']],0),
    row('cutback to an open white bench','red',.267,.15,13.7,.22,[['x',.10,.32,55,109],['x',.36,.63,-107,135],['x',.69,.94,52,109],['p',.23,.37,.24],['p',.44,.58,-.16],['rim',.32,.56,6,-1]],[[.08,'Mirror Approach'],[.42,'Pale Traverse'],[.78,'The Last Silver Turn']],1),
    row('open paperbark road with roomy gentle bends','green',.105,.012,15.8,.15,[['arc',.11,.40,46],['arc',.44,.70,-44],['arc',.72,.90,29],['w',.34,.70,19.8,105],['p',.42,.55,-.13],['cut',.18,.71,2.8,-1]],[[.09,'Paperbark Gate'],[.42,'Silver Picnic Meadow'],[.80,'Lower Whitewood']],-.27),
    row('silvery forest weave through three linked birch rooms','blue',.161,.020,11.4,.17,[['s',.10,6,183,8.5],['w',.23,.63,10.5,74],['arc',.60,.88,-36],['p',.37,.49,-.12],['p',.57,.73,.12],['cut',.26,.62,3.8,1]],[[.11,'Upper Birch Room'],[.39,'The Silver Weave'],[.77,'Lone Grove']],.55),
    row('old stream bed with narrow corners between granite banks','red',.241,.109,13.8,.17,[['arc',.14,.35,-39],['arc',.38,.64,37],['w',.23,.60,8.55,86],['wall',.26,.61,12.7,0,103],['p',.23,.43,.25],['p',.47,.60,-.22]],[[.11,'Wispwater Mouth'],[.43,'Granite Bend'],[.78,'Thawed Fan']],1.12),
    row('high narrow ridge of bare granite with two open views','red',.220,.068,11.8,.15,[['x',.08,.34,43,90],['x',.38,.62,-89,117],['x',.67,.92,46,94],['drop',.18,.46,11,-1],['drop',.49,.77,11,1],['w',.56,.84,15,110],['p',.60,.75,.17]],[[.12,'East Crown Lookout'],[.42,'The Crown Saddle'],[.73,'West Crown Lookout']],1.05),
    row('frosted granite notch and a long exposed steep pitch','itinerary',.346,.19,11.7,.17,[['p',.14,.35,.57],['p',.39,.49,-.29],['p',.55,.77,.38],['wall',.19,.49,17,0,96],['w',.23,.51,6.75,93],['arc',.50,.85,-36],['powder',.62,.81,.49]],[[.12,'Frost Pinnacle'],[.43,'The Needle Notch'],[.70,'White Run-out']],1.32)
  ]},
  { mountain:{
    id:'sereclast',name:'Sereclast',area:'The Red Sail Country',country:'The Dry Meridian',summit:3440,temp:-8,
    sky:'Copper noon',type:'sun',snow:12,weather:0,forest:.055,open:.65,pitch:.155,seed:5813,wind:[7.2,4.8,-1.24],
    light:['#063b72','#ebd1b1','#bdc9d9','#baceeb','#dfcee0','#ffc382',.0028,'#ffd09c',39,32,2.03,4.04,'#e9d9d1'],
    runs:[['Mesa Loop',1950],['Copper Traverse',2910],['Sunknife',3000],['Echo Slot',2510],['Ochre Road',2540]],
    more:[['Two Lanterns',2600],['Braid Bluff',3570],
          ['Ochre Caravan',2490],['Salt Juniper Way',2760],['Redwash Slot',2830],['Wind-Window Divide',3320],['Saffron Notch',3650]]
  }, rows:[
    row('wide bench around sandstone sails','blue',.178,.021,17,.14,[['arc',.09,.46,-52],['arc',.51,.89,46],['w',.23,.73,21,110],['rim',.17,.45,7,1],['p',.59,.76,.10]],[[.10,'First Red Sail'],[.42,'Mesa View'],[.77,'Ochre Apron']]),
    row('long linked copper shelves','red',.274,.14,13.6,.18,[['x',.09,.30,-48,112],['x',.34,.62,98,136],['x',.67,.94,-50,117],['wall',.24,.49,10,-1,106],['p',.23,.39,.19],['p',.62,.76,-.17]],[[.09,'Three Sails'],[.41,'Copper Balcony'],[.76,'Dust Run-out']]),
    row('exposed desert ridge and steep face','black',.344,.24,12.4,.18,[['p',.16,.31,.64],['p',.39,.50,-.33],['p',.58,.77,.41],['w',.23,.37,9,80],['rim',.31,.50,12,-1],['arc',.51,.83,38]],[[.11,'Sunknife Crest'],[.41,'Quartz Shelf'],[.68,'Dry Headwall']]),
    row('narrow winding sandstone slot','itinerary',.368,.27,11.5,.20,[['w',.23,.57,6.35,72],['wall',.21,.55,18,0,101],['p',.25,.51,.27],['arc',.57,.89,-34],['crust',.49,.70,.34]],[[.12,'Rim Wands'],[.28,'Echo Slot'],[.65,'Whistlesands Fan']]),
    row('long evenly sloped contour road','green',.109,.012,16,.14,[['arc',.10,.34,50],['arc',.35,.67,-53],['arc',.69,.95,31],['w',.65,.91,18.3,105],['p',.32,.44,-.08],['cut',.48,.69,2.7,-1]],[[.10,'Scupper House'],[.43,'Ochre Bench'],[.81,'Wide Basin']]),
    row('gentle double-bay sweeper','blue',.182,.024,15.2,.15,[['arc',.10,.42,-36],['arc',.45,.78,42],['w',.23,.72,17.9,106],['p',.39,.50,-.13],['p',.62,.74,.12]],[[.10,'First Lantern'],[.41,'The Broad Elbow'],[.79,'Second Lantern']],0),
    row('broad braided foothill ribbons','red',.267,.13,18.5,.18,[['arc',.11,.37,-48],['arc',.39,.64,50],['arc',.67,.93,-40],['p',.21,.36,.23],['p',.37,.47,-.14],['p',.60,.77,.15],['rim',.37,.55,7,1],['w',.20,.64,21.8,107]],[[.08,'Braid Approach'],[.43,'The Red Ribbons'],[.76,'Low Divide']],1),
    row('broad low-gradient family shelf under ochre sails','green',.105,.010,17.5,.15,[['arc',.09,.33,-48],['arc',.37,.64,46],['arc',.69,.93,-36],['w',.29,.68,20.5,87],['cut',.22,.53,3.6,-1],['p',.52,.65,-.16]],[[.10,'Ochre Caravan Gate'],[.42,'Breadstone Shelf'],[.81,'Caravan Court']],-.64),
    row('wide blue benches above the sparse sheltered junipers','blue',.170,.020,12.9,.16,[['s',.11,5,202,8],['arc',.65,.89,32],['w',.33,.68,12.1,85],['p',.41,.52,-.13],['p',.56,.72,.11],['rim',.28,.64,6.3,-1]],[[.10,'Dry-Ledge Gate'],[.42,'Salt Junipers'],[.79,'Sandstone Apron']],.33),
    row('banked red wash cut between close sandstone fins','red',.247,.114,13.4,.16,[['arc',.16,.43,41],['arc',.46,.70,-38],['w',.24,.62,8.4,76],['wall',.21,.59,16,0,92],['p',.21,.43,.29],['p',.48,.62,-.24],['crust',.59,.75,.27]],[[.11,'Copper Sill'],[.43,'The Redwash Slot'],[.78,'Dust Basin']],.96),
    row('exposed blade-like divide between two sandstone basins','red',.262,.067,12.0,.15,[['x',.10,.34,-45,95],['x',.38,.64,92,115],['x',.69,.93,-47,90],['drop',.18,.47,13,1],['drop',.50,.79,13,-1],['rim',.34,.59,8.4,0],['w',.58,.84,15,105]],[[.11,'Wind-Window Arch'],[.43,'The Divide'],[.78,'West Sail View']],.92),
    row('very steep orange headwall below a narrow sandstone gate','itinerary',.357,.216,12.5,.19,[['p',.14,.34,.59],['p',.40,.50,-.27],['p',.54,.76,.43],['wall',.20,.57,17,0,101],['w',.24,.57,6.7,79],['arc',.54,.85,-31],['crust',.33,.56,.56]],[[.12,'Saffron Gate'],[.42,'The Knife Notch'],[.74,'Copper Sand Fan']],1.31)
  ]},
]
