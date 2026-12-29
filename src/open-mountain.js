// Tarnholt: one big open mountain. Twelve pistes on one piece of ground that
// split, join and cross; the rider steers from one to the next. open-ground.js
// lays the ground after this list, and Firnhallow's after open-firnhallow.js.
//
// `tarnholt` is the plain data list. Everything is in course metres: x across
// (right is plus, looking downhill), d down the hill (world z = -d).
//   length     metres from the summit to the end of the pistes; `wide` from the middle to either side bound
//   pistes     {n number, name, level, half, line:[[d,x],...], lift}
//              `half` is the half width square to the piste, `line` its bends,
//              `lift` the id of the lift it ends at.
//   lifts      {id, kind 'gondola'|'chair'|'button', name, from:[d,x] bottom,
//              to:[d,x] top, board:[d,x] where a rider gets on, leave:[d,x]
//              where they are set free at the top, towers:[d,...]}, all of it
//              on one straight line from `from` to `to`
//   yards      the groomed snow round the lifts and before the big jump, {from:[d,x], to:[d,x], half}:
//              a strip with round ends; `level` ones are dug in flat
//   areas      off-piste places {id, name, kind, d:[from,to], x:[from,to]}
//   finds      things to find or do on the way {id, kind, name, ...}: a timed
//              'line' {piste, from, to}, a 'jump' {at:[d,x] of its lip, half},
//              a 'cabin' or 'place' {at, path: the gap in the trees, one or
//              a list}, a 'view' {at}; `sign` is [piste, d] where a board
//              says which way
//   junctions  {d, x, kind 'split'|'join'|'cross', pistes:[n,n]}, worked out
//              from the lines below when first read, so it cannot drift.
//   signs      {x, d, a turn, boards:[{n piste or 0, name, level, to -1 left | 0 on | 1 right}]}
//              top board first, worked out from the junctions the same way
import {smooth} from './trails.js'
import {openVillage} from './village.js'
import {bell,layMountain,profile,walls} from './open-ground.js'
const {abs,sin,hypot}=Math

export const length=3800,wide=480
export const tarnholt={
  length,wide,id:'tarnholt',name:'Tarnholt',area:'Vessen Range',country:'Open mountain',summit:2460,range:'tasman',skyline:'tarnholt-range',
  temp:-6,sky:'Sunny',type:'sun',snow:21,weather:0,forest:1,open:.3,pitch:.25,seed:4207,wind:[3.4,3.6,1.7],
  pistes:[
    {n:1,name:'Wanderer',level:'blue',half:14,lift:'gondola',line:[[0,0],[65,5],[300,298],[577,-50],[855,298],[1132,-50],[1340,205],[1480,70],[1840,85],[1920,90],[2120,330],[2360,45],[2600,330],[2800,110],[3000,300],[3300,190],[3600,150],[3800,85]]},
    {n:2,name:'Cloudberry',level:'blue',half:14,lift:'crest',line:[[0,0],[60,-8],[410,-425],[590,-215],[770,-430],[950,-215],[1130,-430],[1300,-240],[1430,-230],[1700,-110],[1840,-5]]},
    {n:3,name:'Stormcock',level:'red',half:13,lift:'crest',line:[[0,0],[60,5],[330,95],[640,60],[960,110],[1270,60],[1560,10],[1840,0]]},
    {n:4,name:'The Spine',level:'red',half:12,lift:'crest',line:[[0,0],[60,-5],[260,-120],[600,-150],[960,-140],[1240,-150],[1500,-62],[1640,0],[1840,0]]},
    {n:5,name:'Ravenfall',level:'black',half:11,lift:'crest',line:[[200,165],[430,350],[760,370],[1040,350],[1330,300],[1620,130],[1840,8]]},
    {n:6,name:'Skylark',level:'green',half:16,lift:'crest',line:[[1335,185],[1420,240],[1530,190],[1680,90],[1840,10]]},
    {n:7,name:'Foxglove',level:'red',half:13,lift:'larch',line:[[1840,0],[2010,-35],[2250,25],[2520,-25],[2740,15],[2895,105]]},
    {n:8,name:'Juniper',level:'blue',half:14,lift:'gondola',line:[[1836,-8],[1885,-62],[1935,-150],[2060,-300],[2231,-95],[2402,-300],[2573,-95],[2745,-300],[2900,-190],[3060,10],[3220,-25],[3400,28],[3600,-22],[3800,65]]},
    {n:9,name:'Kingfisher',level:'blue',half:13,lift:'drag',line:[[2350,58],[2760,-400],[2900,-360],[3080,-380],[3400,-275],[3700,-168]]},
    {n:10,name:'Black Adder',level:'black',half:11,lift:'larch',line:[[1790,60],[2000,330],[2130,425],[2380,430],[2570,415],[2690,375],[2850,170],[2900,118]]},
    {n:11,name:'Larkfield',level:'green',half:16,lift:'drag',line:[[2905,-180],[3040,-70],[3180,-140],[3330,-60],[3500,-130],[3700,-102]]},
    {n:12,name:'Duckling',level:'green',half:17,lift:'gondola',line:[[2890,112],[3050,128],[3220,40],[3400,100],[3600,55],[3800,75]]}
  ],
  lifts:[
    {id:'gondola',kind:'gondola',name:'Tarnholt Gondola',from:[3835,36],to:[2,44],board:[3832,58],leave:[28,60],towers:[68,234,354,476,608,740,872,1004,1138,1272,1488,1608,1728,1866,2004,2142,2282,2416,2550,2684,2820,2936,3054,3172,3310,3448,3562,3676,3790]},
    {id:'crest',kind:'chair',name:'Crest Chair',from:[1842,-62],to:[16,-36],board:[1840,-46],leave:[14,-22],towers:[54,152,216,280,344,408,472,538,604,670,736,802,868,934,1000,1066,1132,1198,1264,1330,1396,1462,1552,1612,1672,1732,1800]},
    {id:'larch',kind:'chair',name:'Larch Chair',from:[2935,78],to:[1345,145],board:[2933,94],leave:[1346,161],towers:[1373,1439,1505,1573,1657,1725,1793,1861,1915,1975,2035,2097,2159,2221,2283,2359,2433,2497,2561,2625,2689,2753,2817,2891]},
    {id:'drag',kind:'button',name:'Nursery Drag',from:[3700,-134],to:[2960,-218],board:[3705,-128],leave:[2964,-203],towers:[]}
  ],
  yards:[
    {from:[6,-20],to:[6,64],half:20},{from:[13,-36],to:[13,-23],half:13,level:true},{from:[28,60],to:[57,51],half:9},{from:[57,51],to:[74,24],half:9},
    {from:[1840,-60],to:[1840,-48],half:13,level:true},{from:[1826,2],to:[1838,-40],half:12},
    {from:[1343,147],to:[1343,160],half:13,level:true},{from:[1341,160],to:[1346,190],half:10},
    {from:[2933,80],to:[2933,94],half:13,level:true},{from:[2892,112],to:[2928,98],half:13},
    {from:[3702,-137],to:[3702,-128],half:10,level:true},{from:[3712,-164],to:[3712,-104],half:13},{from:[3718,-100],to:[3842,-30],half:10},
    {from:[2962,-216.9],to:[3697,-133.4],half:2.2},{from:[2960,-222],to:[2960,-214],half:8,level:true},{from:[2962,-210],to:[2978,-140],half:8},
    {from:[3826,50],to:[3826,96],half:20},{from:[3849,-30],to:[3849,60],half:7},
    {from:[420,366],to:[468,390],half:5},{from:[468,390],to:[501,390],half:5}
  ],
  areas:[
    {id:'owl',name:'Owl Bowl',kind:'bowl',d:[250,1200],x:[-460,-200]},
    {id:'cauldron',name:'The Cauldron',kind:'bowl',d:[280,1200],x:[150,460]},
    {id:'spine',name:'The Spine',kind:'ridge',d:[200,1250],x:[-190,-110]},
    {id:'whisper',name:'Whisper Glade',kind:'glade',d:[1880,2700],x:[-465,-330]}
  ],
  finds:[
    {id:'sprint',kind:'line',name:'Merlin Sprint',piste:7,from:1930,to:2300},
    {id:'leap',kind:'jump',name:'Raven\u2019s Leap',at:[505,390],half:5,sign:[5,420]},
    {id:'cabin',kind:'cabin',name:'Hollow Hut',at:[3240,420],path:{from:[3010,305],to:[3228,412],half:4}},
    {id:'view',kind:'view',name:'The Eyrie',at:[1010,-172],sign:[4,930]}
  ]
}

// The mountain before anybody built on it: two steep faces with a bench
// between them and a wide meadow above the village.
const grade=d=>.05*(1-smooth(20,70,d))+.33*smooth(20,70,d)*(1-smooth(1265,1360,d))+.12*smooth(1265,1360,d)*(1-smooth(1830,1930,d))
  +.33*smooth(1830,1930,d)*(1-smooth(2730,2850,d))+.12*smooth(2730,2850,d)*(1-smooth(3730,3800,d))+.015*smooth(3730,3800,d)
const table=profile(grade,length)
function hill(x,d){
  const slow=smooth(150,420,d)*(1-smooth(3300,3700,d)),upper=smooth(130,360,d)*(1-smooth(960,1290,d)),lower=smooth(1900,2060,d)*(1-smooth(2560,2790,d))
  // Benches and breaks of slope wander across the hill instead of running level like steps.
  let y=table(d+slow*(34*sin(x/150+1.1)+17*sin(x/71+d/410)))
  // The Spine with a bowl on either side, and the headwall under the crest of The Cauldron.
  y+=upper*(23*bell(x+150,58)-15*bell(x+335,105)-15*bell(x-300,120))
  y+=17*bell(x-365,88)*smooth(330,480,d)*(1-smooth(500,590,d))
  // Below the bench a spur down the middle, and the gully of Black Adder with its own step.
  y+=lower*(11*bell(x-20,70)-9*bell(x-395,60)-6*bell(x+380,90))+17*bell(x-395,75)*smooth(2090,2230,d)*(1-smooth(2245,2335,d))
  y+=slow*(1.7*sin(x/31+d/67)*sin(d/53-x/88+2)+1.1*sin(x/19-d/29+.6)*(.5+.5*sin(d/120+x/75)))
  // Valley sides close the mountain in, crags stand behind the summit, and past the village the far side climbs away.
  return walls(y,x,d,abs(x)-425,-d-22,d-4010,1-.5*smooth(2700,3500,d))
}
// The refuges [d, x, size]: two high on the open mountain; the hidden cabin is one of the finds.
const village=[[1812,-150,1.05],[118,120,.95]]

const glade=tarnholt.areas.find(a=>a.kind==='glade')
export const {lines,openCourse}=layMountain(tarnholt,{hill,village,town:(ground,edge)=>openVillage(tarnholt,ground,edge),bare:[900,1420],
  wood:{from:880,wide:760,line:x=>1250+55*sin(x/60)+40*sin(x/23+2),
    thick(x,d,clump){
      const open=glade.d[0]<d&&d<glade.d[1]&&glade.x[0]<x&&x<glade.x[1]
      // The meadow of the village: free where the pistes run out, a few firs between the houses, forest again behind them.
      const meadow=smooth(3560,3700,d)*(1-smooth(290,400,abs(x)+30*sin(d/37)))*(1-smooth(3935,3990,d+22*sin(x/41)+12*sin(x/13)))
      return (open?.3:clump>1.55?.1:clump<-1.2?.96:.78)*(1-meadow*(hypot(x/210,(d-3790)/110)>1&&clump<.3?.86:1))
    }},
  // In the bowls, on the ridge and under the crags.
  stones:{tries:5200,most:620,wide:580,long:3000,chance:(steep,d)=>smooth(.34,.62,steep)*(d<1350?1:.5)+(d<1250?.05:.008)}
})
