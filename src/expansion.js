// Three standalone mountains, appended after the nine shared resorts.
// Course lengths, weather and signature layers follow the original atlas schema.
const row=(shape,level,g,roll,half,bend,f,sec,k)=>({shape,level,g,roll,half,bend,f,sec,...(k==null?{}:{k})})

export const expansion=[
  { mountain:{
    id:'vambril',name:'Vambril',area:'The Shale Crown',country:'High Divide',summit:3580,temp:-10,
    sky:'High blue',type:'sun',snow:20,weather:1,forest:.28,open:.64,pitch:.262,seed:1927,wind:[5.8,4.2,1.31],
    light:['#052f63','#c1dcf4','#a6bfd8','#b6d6ff','#cce5fa','#fff3de',.0048,'#fff3cc',34,24,1.81,3.3,'#f0f5ff'],
    runs:[['Sky Ledger',1720],['The Long Fold',2560],['Hammer Face',2880],['Glass Notch',2740],['Survey Road',3100]],
    more:[['Marshal’s Sweep',2320],['Two Plunges',2740]]
  }, rows:[
    row('rim boulevard','blue',.185,.22,15,.2,[['x',.2,.5,64,75],['rim',.2,.52,9,-1],['p',.56,.84,.15]],[ [.08,'The Benchmark'],[.31,'Shale Balcony'],[.59,'Open Traverse'] ]),
    row('long fall line','red',.283,.32,15,.14,[['p',.13,.56,.23],['calm',.13,.56,.6],['arc',.57,.88,-28]],[ [.13,'Long Fold'],[.36,'The Chalk Band'],[.61,'Broad Runout'] ]),
    row('stacked headwalls','black',.349,.31,15,.19,[['p',.14,.40,.66],['p',.43,.55,-.38],['p',.58,.81,.45],['wall',.22,.35,10,-1]],[ [.13,'First Face'],[.43,'Hammer Shelf'],[.59,'The Second Face'] ]),
    row('glass slot','itinerary',.367,.41,10,.28,[['w',.23,.47,6.1,60],['wall',.24,.47,10,0],['p',.25,.53,.42],['crust',.26,.48,.45],['arc',.56,.86,24]],[ [.12,'Slot Approach'],[.25,'Glass Notch'],[.56,'Debris apron'] ]),
    row('survey road','green',.130,.024,11,.24,[['z',.2,.76,6,29,100],['cut',.18,.79,3,-1],['bump',.76,45,.32]],[ [.14,'Triangulation Post'],[.32,'Stone Switchbacks'],[.75,'Survey Bridge'] ]),
    row('long giant sweeps','blue',.188,.23,14,.16,[['s',.1,7,245,20],['arc',.78,.94,25]],[ [.09,'Open Start'],[.38,'Marshal’s Mark'],[.77,'Flag Bench'] ],0),
    row('paired fallaways','red',.264,.24,14,.19,[['p',.19,.3,-.29],['p',.31,.46,.38],['p',.56,.62,-.38],['p',.63,.8,.39],['calm',.26,.8,.52],['arc',.63,.93,-18]],[ [.19,'First Bench'],[.31,'High Plunge'],[.63,'Low Plunge'] ],1)
  ]},
  { mountain:{
    id:'thimbrake',name:'Thimbrake',area:'The Needle Basin',country:'Mistwood',summit:1860,temp:-5,
    sky:'Snow mist',type:'snow',snow:36,weather:3,forest:1.48,open:.025,pitch:.219,seed:2239,wind:[2.7,2.3,-1.47],
    light:['#566a78','#dce9e4','#b8cfd0','#c7e5e2','#bbd4d4','#fff6e7',.0128,'#fbf5dc',-33,15,2.41,1.11,'#d2e7e8'],
    runs:[['Needle Gate',1140],['Switchfin',1590],['Bramble Spine',1970],['Whisper Slot',2180],['Fern Ferry',2550]],
    more:[['Twigthread',1740],['The Bent Bough',2080]]
  }, rows:[
    row('grove lane','blue',.167,.18,10,.20,[['s',.08,5,153,7],['w',.28,.61,8.7,50],['cut',.36,.66,1.5,-1]],[ [.08,'Needle Gate'],[.35,'The Close Firs'],[.72,'Fern Clearing'] ]),
    row('double-sided switch','red',.258,.29,9.8,.18,[['z',.21,.8,7,21,82],['tilt',.28,.55,-.05],['p',.62,.81,.12]],[ [.17,'Upper Weave'],[.37,'Switchfin Steps'],[.76,'Low Cedars'] ]),
    row('wooded spine','black',.322,.39,10.5,.17,[['s',.08,5.5,162,8],['p',.36,.58,.55],['drop',.39,.58,8,1],['w',.54,.73,8.5,50]],[ [.1,'Bramble Gate'],[.36,'Spine Pitch'],[.63,'Snag Alley'] ]),
    row('wooded slot','itinerary',.361,.37,10,.19,[['w',.19,.49,6.2,60],['s',.11,8,113,8],['wall',.22,.48,6,0],['p',.27,.49,.29],['powder',.54,.81,.55]],[ [.16,'Under the Branches'],[.28,'Whisper Slot'],[.60,'Needle Fan'] ]),
    row('fern zigzags','green',.127,.022,10,.14,[['s',.08,11,166,10],['cut',.16,.66,2,1],['p',.58,.62,-.11]],[ [.11,'Fern Banks'],[.51,'The Ferry Cut'],[.76,'Moss Landing'] ]),
    row('tight fir slalom','blue',.179,.24,9.1,.13,[['s',.07,12,119,8],['w',.36,.75,8.4,55]],[ [.08,'Wren Post'],[.34,'Twigthread'],[.77,'Small Meadow'] ],0),
    row('bough cutback','red',.267,.23,10.8,.17,[['x',.12,.31,-49,65],['x',.35,.47,98,56],['x',.53,.72,-49,65],['s',.73,4,102,6],['wall',.21,.35,4,-1],['w',.30,.53,15,60],['p',.34,.48,-.37],['p',.51,.70,.29]],[ [.12,'Crooked Approach'],[.35,'Bent Bough'],[.73,'Finishing Weave'] ],1)
  ]},
  { mountain:{
    id:'purliven',name:'Purliven',area:'The Ripple Plateau',country:'Sunward Reach',summit:2440,temp:-6,
    sky:'Apricot dusk',type:'sunset',snow:28,weather:2,forest:.43,open:.48,pitch:.216,seed:2677,wind:[3,2.8,-.87],
    light:['#304b94','#ffd6b1','#a9b8de','#a2b9f7','#c4d1f2','#ffca91',.0069,'#ffe7ac',-28,12,2.08,4.34,'#e6dce9'],
    runs:[['Low Ripple',1320],['Tilted Bowl',1840],['Kite Ramp',2130],['Drift Spout',2210],['Apricot Way',2620]],
    more:[['Skipstone',1760],['Pillow Step',2260]]
  }, rows:[
    row('soft wave field','blue',.173,.15,24,.21,[['roll',.16,.72,67,.90],['w',.24,.81,28,70],['arc',.55,.89,22]],[ [.12,'Small Waves'],[.39,'Low Ripple'],[.76,'Lemon Flats'] ]),
    row('bermed play bowl','red',.245,.22,24,.27,[['w',.21,.72,32,78],['rim',.20,.69,8,1],['roll',.28,.71,69,1.38],['bump',.62,36,1.24],['arc',.22,.78,25]],[ [.18,'West Berm'],[.40,'Tilted Bowl'],[.64,'Round Lip'] ]),
    row('landing shelves','black',.310,.26,23,.19,[['p',.29,.49,.49],['roll',.52,.77,71,1.45],['bump',.28,42,2.18],['bump',.60,37,1.28],['w',.23,.78,27,70]],[ [.15,'Kite Inrun'],[.29,'Ramp and Landing'],[.59,'Tail Waves'] ]),
    row('wide-mouth spout','itinerary',.363,.28,19,.24,[['w',.22,.43,6.4,62],['wall',.22,.44,8,0],['p',.31,.54,.27],['w',.48,.82,29,65],['debris',.56,.83,.65]],[ [.16,'The Curled Mouth'],[.29,'Drift Spout'],[.54,'Pillow Fan'] ]),
    row('wide meadows','green',.127,.018,21,.22,[['roll',.18,.82,70,.26],['w',.22,.79,25,68],['steps',.28,.76,3,.04,-.11]],[ [.15,'Apricot Meadow'],[.41,'Three Low Rises'],[.76,'Evening Road'] ]),
    row('skipping rollers','blue',.169,.17,23,.18,[['roll',.18,.78,57,.92],['bump',.55,34,.65],['s',.10,6,219,12]],[ [.12,'Round Stones'],[.38,'Skips'],[.72,'The Landing Field'] ],0),
    row('offset pillows','red',.246,.21,24,.23,[['roll',.21,.69,64,1.48],['bump',.35,38,1.28],['bump',.68,43,1.54],['x',.30,.51,31,78],['x',.63,.86,-31,78]],[ [.16,'Pillow Approach'],[.35,'First Table'],[.68,'Last Pop'] ],1)
  ]}
]
