// Merrowfell: the third open mountain, laid by open-ground.js. The list reads as Tarnholt's does (open-mountain.js).
// A bare fell over a fjord. A comb of rock with chutes between its teeth stands under the summit, then a high shelf with a
// frozen tarn, a broken step, and long slopes to a harbour. A headland with a chair of its own runs out to the lighthouse.
import {mix,smooth} from './trails.js'
import {bell,folds,layMountain,profile,walls} from './open-ground.js'
const {abs,max,min,sin,cos,hypot,floor}=Math

const length=4300,wide=690
export const merrowfell={
  length,wide,id:'merrowfell',name:'Merrowfell',area:'Hesper Sound',country:'Open mountain',summit:936,range:'vambril',skyline:'merrowfell-range',
  temp:-5,sky:'Sunny',type:'sun',snow:22,weather:0,forest:1,open:.3,pitch:.25,seed:7717,wind:[6.4,4.2,-2.1],
  pistes:[
    {n:1,name:'Landfall',level:'blue',half:14,lift:'gondola',line:[[0,0],[60,-10],[230,-300],[400,-500],[600,-590],[800,-480],[1000,-600],[1200,-480],[1400,-600],[1600,-480],[1800,-600],[2000,-470],[2200,-590],[2400,-440],[2600,-540],[2800,-360],[3000,-430],[3200,-250],[3400,-290],[3600,-120],[3800,-170],[4000,-60],[4070,-58],[4190,18],[4285,10]]},
    {n:2,name:'Gannet',level:'red',half:13,lift:'crown',line:[[0,0],[60,5],[250,190],[480,250],[700,200],[950,40],[1200,-10],[1400,-60],[1558,-80]]},
    {n:3,name:'Undertow',level:'black',half:11,lift:'crown',line:[[110,40],[300,75],[560,78],[760,40],[950,-30],[1200,-10],[1400,-60],[1558,-80]]},
    {n:4,name:'Spindrift',level:'blue',half:14,lift:'crown',line:[[600,-590],[700,-460],[790,-320],[870,-225],[960,-205],[1150,-205],[1300,-215],[1440,-150],[1558,-90]]},
    {n:5,name:'Slack Water',level:'green',half:16,lift:'drag',line:[[850,-285],[925,-195],[1030,-125],[1110,-140],[1210,-250],[1312,-300]]},
    {n:6,name:'Slipway',level:'green',half:15,lift:'crown',line:[[1420,99],[1474,98],[1512,18],[1558,-76]]},
    {n:7,name:'Gangway',level:'green',half:14,lift:'crown',line:[[1397,-248],[1440,-190],[1480,-135],[1558,-85]]},
    {n:8,name:'The Flume',level:'red',half:12,lift:'fell',line:[[1420,100],[1470,99],[1530,96],[1629,130],[1758,86],[1886,42],[2015,86],[2144,130],[2273,86],[2401,44],[2560,60],[2690,-10],[2820,-145],[2956,-196]]},
    {n:9,name:'Cormorant',level:'red',half:13,lift:'fell',line:[[1397,-246],[1500,-215],[1640,-205],[1850,-180],[2100,-215],[2350,-175],[2600,-220],[2800,-185],[2956,-200]]},
    {n:10,name:'Riptide',level:'black',half:11,lift:'fell',line:[[1420,101],[1470,112],[1570,215],[1750,260],[2000,235],[2250,250],[2400,185],[2530,25],[2650,-95],[2800,-130],[2956,-190]]},
    {n:11,name:'Driftwood',level:'red',half:13,lift:'fell',line:[[1397,-250],[1480,-235],[1600,-330],[1720,-430],[1850,-370],[2000,-450],[2200,-585],[2400,-440],[2600,-540],[2740,-340],[2840,-215],[2956,-200]]},
    {n:12,name:'Evening Tide',level:'green',half:17,lift:'gondola',line:[[2950,-190],[3080,-100],[3280,-180],[3440,-250],[3600,-120],[3800,-170],[4000,-60],[4070,-58],[4190,18],[4285,10]]},
    {n:13,name:'Beachcomber',level:'blue',half:14,lift:'cape',line:[[2880,425],[2955,425],[3050,330],[3170,310],[3300,250],[3420,245],[3560,205],[3700,280],[3850,200],[4000,270],[4110,330],[4266,350]]},
    {n:14,name:'Stormglass',level:'red',half:13,lift:'cape',line:[[2880,428],[3040,520],[3260,470],[3480,540],[3720,480],[3940,500],[4120,400],[4266,352]]},
    {n:15,name:'Causeway',level:'blue',half:14,lift:'cape',line:[[2250,250],[2400,390],[2560,240],[2720,150],[2900,170],[3080,60],[3280,100],[3460,185],[3560,205],[3700,280],[3850,200],[4000,270],[4110,330],[4266,350]]},
    {n:16,name:'Breakwater',level:'green',half:15,lift:'gondola',line:[[3850,200],[3960,130],[4110,110],[4285,24]]}
  ],
  lifts:[
    {id:'gondola',kind:'gondola',name:'Harbour Gondola',from:[4285,-20],to:[1400,70],board:[4282,2],leave:[1426,89],towers:[1516,1650,1786,1970,2096,2224,2352,2500,2654,2784,2914,3044,3174,3304,3434,3564,3694,3824,3954,4084,4214]},
    {id:'crown',kind:'chair',name:'Crown Chair',from:[1560,-130],to:[16,-36],board:[1558,-114],leave:[14,-22],towers:[42,106,170,234,298,362,426,490,554,618,682,746,810,874,938,1002,1066,1130,1194,1258,1322,1386,1450,1528]},
    {id:'fell',kind:'chair',name:'Fell Chair',from:[2960,-262],to:[1398,-285],board:[2958,-246],leave:[1399,-269],towers:[1444,1508,1572,1634,1696,1758,1820,1882,1944,2006,2070,2134,2198,2262,2326,2390,2454,2518,2582,2646,2710,2774,2844,2914]},
    {id:'cape',kind:'chair',name:'Cape Chair',from:[4270,300],to:[2880,385],board:[4268,316],leave:[2881,401],towers:[2906,2970,3036,3098,3160,3222,3284,3346,3408,3470,3532,3594,3656,3720,3784,3848,3912,3976,4040,4118,4182,4246]},
    {id:'drag',kind:'button',name:'Tarn Drag',from:[1302,-335],to:[850,-300],board:[1307,-329],leave:[854,-285],towers:[]}
  ],
  yards:[
    {from:[6,-20],to:[6,20],half:18},{from:[13,-36],to:[13,-23],half:13,level:true},
    {from:[1558,-128],to:[1558,-116],half:13,level:true},{from:[1545,-80],to:[1556,-108],half:12},
    {from:[1404,6],to:[1404,90],half:20,level:true},{from:[1426,90],to:[1456,98],half:10},
    {from:[1395,-283],to:[1395,-270],half:13,level:true},{from:[1393,-270],to:[1399,-248],half:10},
    {from:[2958,-260],to:[2958,-248],half:13,level:true},{from:[2946,-204],to:[2956,-240],half:12},
    {from:[2877,387],to:[2877,400],half:13,level:true},{from:[2875,400],to:[2881,425],half:10},
    {from:[4268,302],to:[4268,314],half:13,level:true},{from:[4256,350],to:[4266,322],half:12},
    {from:[1304,-338],to:[1304,-329],half:10,level:true},{from:[1314,-355],to:[1314,-305],half:12},
    {from:[852,-299],to:[1299,-334],half:2.2},{from:[850,-304],to:[850,-296],half:8,level:true},{from:[852,-292],to:[905,-240],half:10},
    {from:[1592,560],to:[1661,560],half:6},
    {from:[4276,-6],to:[4276,40],half:20},{from:[4299,-86],to:[4299,4],half:7}
  ],
  areas:[
    {id:'comb',name:'The Comb',kind:'chutes',d:[300,640],x:[290,680]},
    {id:'tarn',name:'Glass Tarn',kind:'bowl',d:[960,1200],x:[60,300]},
    {id:'weather',name:'The Weather Side',kind:'wild',d:[640,2700],x:[420,690]}
  ],
  finds:[
    {id:'sprint',kind:'line',name:'Fulmar Sprint',piste:9,from:1980,to:2420},
    {id:'leap',kind:'jump',name:'The Salt Leap',at:[1664,560],half:5},
    {id:'hut',kind:'cabin',name:'The Net Loft',at:[2920,-520],path:{from:[2740,-434],to:[2908,-514],half:4}},
    {id:'eye',kind:'place',name:'The Needle\u2019s Eye',at:[652,411]},
    {id:'slot',kind:'place',name:'Smuggler\u2019s Slot',at:[525,592]},
    {id:'light',kind:'view',name:'Lantern Point',at:[4236,572],sign:[14,3960]}
  ]
}

// Down the hill: the summit, the headwall, the shelf, its rim, the long slopes, the shore. On either side a valley falls evenly.
const steps=list=>d=>list.reduce((g,[at,to,w],i)=>g+(to-(i?list[i-1][1]:0))*smooth(at-w,at+w,d),0)
const shore=[4300,.09,40],front=profile(steps([[-900,.05,1],[50,.2,30],[345,.88,20],[448,.14,30],[900,.115,60],[1590,.4,50],[2150,.3,80],[2950,.128,90],shore]),length)
const sides=profile(steps([[-900,.05,1],[50,.26,30],[2950,.128,90],shore]),length)
// The chutes in the headwall [x, half its width, how far it leans across for each metre down]; between two of them a tooth
// of rock runs out from the slope above. The headwall is a horseshoe: `down` counts from its rim.
const chutes=[[-345,30,-.15],[-228,13,.22],[-55,26,0],[78,15,0],[245,46,0],[362,7,.2],[428,9,-.12],[492,12,.1],[592,5,.16],[655,10,-.1]]
const rim=x=>min(95,58*((x-90)/330)**2)
const tooth=(x,down)=>chutes.reduce((t,[at,half,lean])=>min(t,smooth(half,half+15,abs(x-at-lean*(down-430)))),1)
// The middle of the gorge below the shelf, and of the gully on the weather side.
const flume=d=>86+42*sin((d-1500)/82),gully=d=>565+38*sin(d/170)
const eye={kind:'rock',x:411,d:652,a:.12}
const tarn=(x,d)=>hypot((x-180)/92,(d-1075)/58)
// Skerries out in the fjord [x, d, radius, height].
const isles=[[-420,4760,70,30],[-250,4850,38,22],[210,4790,46,24],[330,4900,90,38],[40,5010,60,27],[-90,4690,16,17.5]]
function hill(x,d){
  const slow=smooth(150,420,d)*(1-smooth(3000,3300,d)),X=x+22*sin(d/240)*slow,down=d-rim(x)
  const west=smooth(-475,-385,X),east=1-smooth(400,500,X)*smooth(860,980,d),mid=west*east*(1-.55*bell(x-245,60)*(1-smooth(640,800,d)))
  const out=d<960&&down>290?tooth(x,down)*smooth(-430,-360,x)*smooth(300,345,down)*(1-smooth(560,860,d)):0,wave=slow*(24*sin(x/140+.7)+12*sin(x/67-d/380))
  let y=mid<1?sides(d+wave):0;if(mid)y=mix(y,front(d-rim(x)*(1-smooth(560,900,d))-out*(40+16*sin(x/61+1)+9*sin(x/19))+wave*(1-smooth(200,330,d)*(1-smooth(480,900,d)))),mid)
  if(out){
    // Broken tops, then ledges: beds of rock that dip a little across the hill, each with a face below it.
    y+=out*(2+20*folds(x/29,d/95)**2+8*folds(x/13+3,d/40))*bell(down-425,85)
    const bed=(y+.16*x+5*folds(x/43,d/43))/6.5,k=floor(bed)
    y+=6.5*(k+smooth(.35,.95,bed-k)-bed)*smooth(.3,.75,out)*bell(down-430,110)
  }
  // The gorge the tarn drains through, and the gully and brow on the weather side.
  if(d>1540&&d<2700)y-=13*smooth(1560,1700,d)*(1-smooth(2350,2700,d))*bell(x-flume(d),34)
  if(x>300&&d>850&&d<2900)y+=smooth(850,1400,d)*(1-smooth(2400,2900,d))*(-12*bell(x-gully(d),62)+18*folds(x/90,d/110)*bell(x-440,45))+20*bell(x-560,75)*smooth(1200,1580,d)*(1-smooth(1660,1754,d))
  // The face that makes Riptide black, and the headland with its ridge to the lighthouse.
  y+=9*bell(x-245,58)*smooth(1700,1850,d)*(1-smooth(1850,1950,d))
  if(d>2100)y+=42*bell(hypot((x-410)/190,(d-2880)/250),1)+24*smooth(2850,3200,d)*(1-smooth(4385,4590,d))*bell(x-450-.11*(d-3000),110)
  if(slow)y+=slow*(1-.8*bell(d-1240,330)*mid)*(1.8*sin(x/31+d/67)*sin(d/53-x/88+2)+1.2*sin(x/19-d/29+.6)*(.5+.5*sin(d/120+x/75)))
  // Old beaches and folds in the turf: long rounded ribs that run down to the shore.
  if(d>2900)y+=smooth(2900,3300,d)*(1-smooth(3750,4300,d))*(6.5*sin(x/62+.8*sin(d/330)+1)+2.6*sin(x/37+d/90)*sin(d/61-x/130))
  // Wind tails of snow where the arch stands in the slope, and the tarn.
  if(d>600&&d<710)for(const s of [-1,1])y+=2*bell(x-eye.x-9.5*s,5)*bell(d-eye.d-4,15)
  if(d>980&&d<1170)y=mix(y,front(1075)-.03*(d-1075),1-smooth(.7,1.35,tarn(x,d)))
  // Out into the fjord: the bed drops away from the shore, and the far side stands up out of the water.
  if(d>length)y=mix(y,sea-16,smooth(-5,55,d-coast(x)))
  if(d>length+200)for(const [a,b,r,h] of isles)y+=h*bell(hypot(x-a,d-b)*(1+.25*sin(3*Math.atan2(x-a,d-b)+a)),r)*(.8+.35*folds(x/23,d/23))
  return walls(y,x,d,abs(x)-635-1100*smooth(length-60,length+620,d),-d-22,d-length-1150,1-.35*smooth(3300,4300,d))
}
// A bay with a harbour in it between the cape on the right and the skerries.
const coast=x=>length+172+110*bell(x-590,70)+90*smooth(460,680,-x)+16*sin(x/38+1)+12*sin(x/91)
const sea=-946
// The houses of the harbour [d, x, size], in the colours such houses have: walls, two boards, roof.
const village=[[4433,-290,1.05],[4431,-268,1.05],[4432,-251,0.98],[4433,-232,1.06],[4430,-209,1],[4432,-191,1.06],[4430,-170,0.95],[4429,-151,0.93],[4431,-131,1.07],[4433,-108,0.94],[4432,-91,0.92],[4427,-70,0.98],[4432,-49,1.04],[4429,92,0.94],[4432,109,1.05],[4429,131,1],[4430,149,0.95],[4432,171,1.08],[4433,189,1.07],[4429,211,1.01],[4427,229,1.06],[4432,251,1.07],[4433,271,1.04],[4430,290,1.05],[4429,309,0.99],[4397,-290,1.02],[4397,-267,1],[4397,-245,1],[4401,-220,0.93],[4397,-200,1.05],[4400,-176,1.01],[4400,-151,1.03],[4396,-130,0.96],[4397,-107,1.08],[4397,-81,0.92],[4401,-59,1.01],[4399,80,0.92],[4397,99,1],[4398,126,0.98],[4398,148,1.02],[4396,169,0.97],[4398,192,0.98],[4399,218,0.94],[4397,239,1.02],[4401,261,0.97],[4399,287,1.02],[4395,307,0.94],[4016,-91,1.04],[4018,-31,1.05],[4071,-85,1.05],[4097,-74,0.94],[3988,97,1.04],[3989,156,1.05],[4040,92,0.97],[4041,148,1.02],[4070,146,1.05],[4118,72,0.97],[4121,134,1.06],[4196,95,0.98],[4093,-96,1.04],[4092,8,1.05],[4142,-64,1],[4142,38,1.07],[4169,52,1.03],[4194,-39,1],[4223,-34,0.99],[4060,70,1.04],[4058,167,1.06],[4088,65,1.06],[4163,33,1.01],[4165,133,0.99],[4191,117,0.95],[4218,106,1.07],[4242,94,0.95],[4268,81,0.94]]
const paints=[['#8c2f26','#7d2820','#9b382d','#1f2226'],['#c4893a','#b37a30','#d29a48','#33363a'],['#dedbd2','#cfccc2','#e8e5dc','#2b2f33'],['#4f6a7a','#435c6b','#5d7989','#24282c'],['#8c2f26','#7d2820','#9b382d','#3b3f42']]
const leg=s=>({...eye,x:eye.x+s*8.6*cos(eye.a),d:eye.d+s*8.6*sin(eye.a),hx:4.45+.6*s,hz:4.2+.95*s,h:9})
const blocks=[
  {...leg(-1)},{...leg(1)},{...leg(1),form:'arch',x:eye.x,d:eye.d,hx:.01,hz:.01,h:-9,span:8.4,tall:13.5,seed:5},
  {kind:'building',form:'lighthouse',x:597,d:4350,a:.4,hx:2.6,hz:2.6,h:15},
  {kind:'building',form:'jetty',x:32,d:4504,a:0,hx:2.4,hz:35,h:1.5},
  {kind:'building',form:'boat',x:26.6,d:4507,a:.02,hx:1.6,hz:4.6,h:2,seed:0},{kind:'building',form:'boat',x:37.6,d:4517,a:3.1,hx:1.8,hz:5.2,h:2,seed:1},
  {kind:'building',form:'boat',x:37.2,d:4501,a:.05,hx:1.4,hz:4,h:2,seed:2},{kind:'building',form:'boat',x:-78,d:4552,a:.9,hx:1.6,hz:4.8,h:2,seed:3},{kind:'building',form:'boat',x:128,d:4575,a:2.3,hx:1.9,hz:5.6,h:2,seed:0}
]
export const {lines,openCourse}=layMountain(merrowfell,{hill,village,paints,blocks,ice:(x,d)=>.95*(1-smooth(.8,1.02,tarn(x,d)+.12*sin(x/9+d/7))),sea:{level:sea,d0:length+140,d1:length+2400,wide:1750},bare:[1700,2700],
  wood:{from:1900,wide:900,line:x=>2250+90*sin(x/80)+50*sin(x/23+2),thick:(x,d,clump)=>(.03+.3*smooth(.2,1.5,clump))*(1-.6*smooth(3300,3700,d))*(1-.97*smooth(3450,3900,d)*(x>0?1:1-smooth(330,520,-x)))*(1-smooth(length+40,length+90,d))},
  stones:{tries:7000,most:760,wide:670,long:3900,chance:(steep,d,x)=>d>length+90||d<960&&tooth(x,d-rim(x))<.2?0:smooth(.34,.62,steep)*(1-smooth(.85,1.1,steep))*(d<900?1:.6)+(d<1700?.03:.012)}
})
