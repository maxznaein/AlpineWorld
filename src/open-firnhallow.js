// Firnhallow: the second open mountain, laid by open-ground.js. The list reads as Tarnholt's does (open-mountain.js).
// A glacier fills the bowl under the summit, forest pistes drop from its shelf to the valley, and a long green runs home
// through the village. Behind the ridge on the right lies the back side: no pistes, no lift, and the valley at its foot.
import {clamp,mix,smooth} from './trails.js'
import {bell,folds,layMountain,profile,walls} from './open-ground.js'
import {tarnholt} from './open-mountain.js'
import {merrowfell} from './open-merrowfell.js'
const {abs,max,min,sin,cos,hypot,floor}=Math

const length=5000,wide=720
export const firnhallow={
  length,wide,id:'firnhallow',name:'Firnhallow',area:'Ebberin Range',country:'Open mountain',summit:3240,range:'arolla',skyline:'firnhallow-range',
  temp:-11,sky:'Sunny',type:'sun',snow:28,weather:0,forest:1,open:.3,pitch:.25,seed:6151,wind:[5.2,4.4,1.3],
  pistes:[
    {n:1,name:'Homelight',level:'blue',half:14,lift:'gondola',line:[[0,0],[65,5],[235,-215],[275,-215],[440,50],[660,30],[900,100],[1150,60],[1300,-90],[1440,30],[1560,45],[1700,30],[1838,-120],[1858,-120],[2045,140],[2065,140],[2235,-100],[2255,-100],[2425,140],[2445,140],[2625,-112],[2645,-112],[2840,135],[2865,132],[2975,60],[3080,120],[3290,90],[3450,20],[3650,-90],[3850,20],[4050,-60],[4250,-85],[4440,95],[4640,130],[4820,75],[4985,76]]},
    {n:2,name:'Old Ice',level:'red',half:14,lift:'firn',line:[[0,0],[60,5],[300,30],[620,-20],[900,-30],[1160,-20],[1330,-70],[1553,-75]]},
    {n:3,name:'Sundial',level:'blue',half:14,lift:'rim',line:[[0,0],[58,-14],[330,-440],[540,-405],[760,-470],[1130,-490],[1270,-600],[1400,-470],[1498,-425]]},
    {n:4,name:'Blackthaw',level:'black',half:11,lift:'firn',line:[[150,-105],[330,-280],[560,-330],[800,-345],[1160,-330],[1330,-250],[1470,-115],[1553,-75]]},
    {n:5,name:'Cradle',level:'green',half:17,lift:'drag',line:[[548,43],[694,-196],[770,-165],[890,-215],[1010,-150],[1133,-235]]},
    {n:6,name:'Halfmoon',level:'blue',half:14,lift:'rim',line:[[520,-560],[552,-520],[660,-405],[760,-470],[1130,-490],[1270,-600],[1400,-470],[1498,-425]]},
    {n:7,name:'Tin Whistle',level:'red',half:12,lift:'rim',line:[[520,-560],[610,-545],[740,-625],[900,-600],[1180,-590],[1330,-480],[1498,-425]]},
    {n:8,name:'Woodsmoke',level:'blue',half:14,lift:'timber',line:[[1498,-425],[1602,-555],[1622,-555],[1776,-352],[1804,-352],[1956,-568],[1984,-568],[2138,-350],[2166,-350],[2316,-572],[2344,-572],[2498,-350],[2526,-350],[2690,-575],[2860,-390],[2950,-425],[3040,-310],[3118,-270]]},
    {n:9,name:'Hammerbeam',level:'red',half:13,lift:'timber',line:[[1397,-237],[1560,-190],[1800,-230],[2100,-190],[2400,-235],[2700,-190],[2950,-245],[3118,-290]]},
    {n:10,name:'Deadfall',level:'black',half:11,lift:'timber',line:[[1420,128],[1560,190],[1780,225],[2050,200],[2350,235],[2600,190],[2700,110],[2790,0],[2950,-150],[3118,-262]]},
    {n:11,name:'Cartwheel',level:'red',half:12,lift:'timber',line:[[1498,-425],[1602,-555],[1740,-645],[1900,-660],[2200,-645],[2450,-665],[2780,-580],[2950,-430],[3040,-300],[3118,-268]]},
    {n:12,name:'Lamplighter',level:'green',half:17,lift:'gondola',line:[[3112,-250],[3250,-150],[3450,20],[3650,-90],[3850,20],[4050,-60],[4250,-85],[4440,95],[4640,130],[4820,75],[4985,76]]},
    {n:13,name:'Millrace',level:'green',half:15,lift:'gondola',line:[[3250,100],[3500,200],[3800,170],[4000,230],[4300,190],[4600,235],[4985,85]]},
    {n:14,name:'Doorstep',level:'green',half:15,lift:'firn',line:[[1424,134],[1448,130],[1486,80],[1553,-70]]},
    {n:15,name:'Sidestep',level:'green',half:14,lift:'firn',line:[[1397,-237],[1478,-128],[1553,-80]]},
    {n:16,name:'Candlewick',level:'blue',half:14,lift:'firn',line:[[1032,-160],[1106,-60],[1140,30],[1160,42],[1300,-90],[1440,30],[1484,34],[1553,-72]]}
  ],
  lifts:[
    {id:'gondola',kind:'gondola',name:'Firnhallow Gondola',from:[4985,36],to:[1390,100],board:[4982,58],leave:[1416,119],towers:[1506,1638,1770,1902,2036,2160,2284,2410,2530,2648,2766,2900,3036,3162,3288,3418,3550,3682,3814,3946,4078,4210,4342,4474,4606,4738,4884]},
    {id:'firn',kind:'chair',name:'Firn Chair',from:[1555,-130],to:[16,-36],board:[1553,-114],leave:[14,-22],towers:[42,128,194,262,330,398,460,524,588,652,716,780,844,910,976,1042,1108,1174,1240,1306,1372,1438,1518]},
    {id:'rim',kind:'chair',name:'Rim Chair',from:[1500,-480],to:[520,-590],board:[1498,-464],leave:[518,-576],towers:[562,626,690,752,814,876,940,1004,1068,1132,1198,1264,1342,1414,1476]},
    {id:'timber',kind:'chair',name:'Timber Chair',from:[3120,-330],to:[1395,-262],board:[3118,-314],leave:[1396,-246],towers:[1419,1481,1543,1605,1667,1729,1791,1853,1915,1977,2041,2105,2169,2233,2297,2361,2425,2489,2553,2617,2681,2745,2809,2873,2937,3001,3075]},
    {id:'drag',kind:'button',name:'Cradle Drag',from:[1130,-270],to:[640,-260],board:[1135,-264],leave:[644,-245],towers:[]}
  ],
  yards:[
    {from:[6,-20],to:[6,20],half:18},{from:[13,-36],to:[13,-23],half:13,level:true},
    {from:[1553,-128],to:[1553,-116],half:13,level:true},{from:[1540,-72],to:[1551,-108],half:12},
    {from:[1394,36],to:[1394,120],half:20,level:true},{from:[1416,120],to:[1446,130],half:10},
    {from:[517,-588],to:[517,-575],half:13,level:true},{from:[515,-575],to:[520,-548],half:10},
    {from:[1498,-478],to:[1498,-466],half:13,level:true},{from:[1486,-422],to:[1496,-458],half:12},
    {from:[1392,-260],to:[1392,-247],half:13,level:true},{from:[1390,-247],to:[1396,-222],half:10},
    {from:[3118,-328],to:[3118,-316],half:13,level:true},{from:[3106,-272],to:[3116,-308],half:12},
    {from:[1132,-273],to:[1132,-264],half:10,level:true},{from:[1142,-290],to:[1142,-240],half:12},
    {from:[642,-259],to:[1127,-269],half:2.2},{from:[640,-264],to:[640,-256],half:8,level:true},{from:[642,-252],to:[700,-205],half:10},
    {from:[628,520],to:[697,520],half:6},
    {from:[4976,50],to:[4976,96],half:20},{from:[4999,-30],to:[4999,60],half:7}
  ],
  areas:[
    {id:'bowl',name:'The Firn Bowl',kind:'bowl',d:[60,1160],x:[-660,190]},
    {id:'icefall',name:'The Icefall',kind:'ice',d:[1160,1400],x:[-440,-250]},
    {id:'back',name:'The Back Side',kind:'wild',d:[120,3100],x:[330,720]}
  ],
  finds:[
    {id:'sprint',kind:'line',name:'Anvil Sprint',piste:9,from:1900,to:2350},
    {id:'step',kind:'jump',name:'The Long Step',at:[700,520],half:5},
    {id:'hut',kind:'cabin',name:'Trapper\u2019s Rest',at:[2300,620],path:{from:[2060,582],to:[2288,611],half:4}},
    {id:'pipes',kind:'place',name:'The Organ Pipes',at:[1890,604],path:[{from:[1800,593],to:[1960,594],half:8},{from:[1838,628],to:[1915,604],half:16}]},
    {id:'alley',kind:'place',name:'Blue Alley',at:[1075,538]},
    {id:'wind',kind:'view',name:'The Wind Cross',at:[128,268],sign:[1,40]}
  ]
}

// Down the hill: the summit, the headwall, the glacier, the lip of the shelf, the shelf, the forest, the valley.
const steps=list=>d=>list.reduce((g,[at,to,w],i)=>g+(to-(i?list[i-1][1]:0))*smooth(at-w,at+w,d),0)
const front=profile(steps([[-900,.05,1],[60,.34,30],[440,.2,80],[640,.11,60],[1170,.36,40],[1400,.11,50],[1700,.31,60],[2970,.13,70],[3120,.105,40],[4850,.05,60],[5000,.015,30]]),length)
const back=profile(steps([[-900,.05,1],[125,.4,40],[900,.2,120],[1450,.31,100],[2900,.16,100],[3250,.105,60],[4850,.05,60],[5000,.015,30]]),length)
const level=front(3400)-back(3400)
// The middle of the ridge, of the gully behind it and of the valley floor.
export const gully=d=>560+34*sin(d/300+2)-190*smooth(2500,3150,d)
const ridge=d=>345+34*sin(d/420+.5)+15*sin(d/170),floorAt=d=>25+75*sin(d/235-.4)*smooth(3050,3500,d)*(1-smooth(4500,4850,d))
const pipes={kind:'rock',form:'pipes',x:630,d:1890,hx:32,hz:.8,a:1.9,h:4,seed:77}
// A terrain mesh asks for many heights on exactly the same d. Reuse just
// the current row's exact factors, not interpolated heights or a growing cache.
let oldD=NaN,slow,icy,wood,lagK,r0,overK,ridgeK,ridgeY,ridgeW,ridgeIce,crossK,spurK,spurX,
    faceA,faceB,gullyY,gullyK,shelfK,windD,floorX,valleyK,valleyFade
const pipeCos=cos(pipes.a),pipeSin=sin(pipes.a)
function hill(x,d){
  if(d!==oldD){
    oldD=d;slow=smooth(150,420,d)*(1-smooth(3000,3300,d));icy=1-smooth(1330,1560,d)
    wood=smooth(1650,1850,d)*(1-smooth(2700,2950,d));lagK=smooth(60,300,d)*(1-smooth(650,1300,d))
    r0=ridge(d);overK=1-smooth(3000,3350,d)
    if(d>170&&d<3060){
      ridgeK=smooth(170,460,d)*(1-smooth(2500,3060,d));ridgeY=44+30*sin(d/230+1);ridgeW=62+14*sin(d/140)
      ridgeIce=1-.93*bell(d-1600,60);crossK=bell(d-798,14)
    }
    if(d>760&&d<1760){spurK=9*smooth(760,900,d)*(1-smooth(1560,1760,d));spurX=14*sin(d/90)}
    faceA=smooth(1120,1245,d);faceB=smooth(2020,2205,d)
    gullyK=smooth(250,500,d)*(1-smooth(2450,3050,d));if(gullyK)gullyY=gully(d)
    shelfK=smooth(560,690,d);if(wood)windD=40*sin(d/300)
    if(d>2550){floorX=floorAt(d);valleyK=1-smooth(4250,4450,d);valleyFade=smooth(3200,3500,d)}
  }
  const u=x+240,ice=icy*(1-smooth(230,330,x)),lag=lagK*(190*min(1.4,(u/430)**2)-59),over=smooth(r0-75,r0+50,x)*overK
  let y=front(d-lag+(slow?slow*(1-.75*ice-.55*wood)*(34*sin(x/150+1.1)+17*sin(x/71+d/410)):0))
  if(over)y=mix(y,back(d+(slow?slow*(28*sin(x/90+.4)+15*sin(x/53-d/300)):0))+level*smooth(1450,2900,d),over)
  // Where a factor is zero, skip only that term. Keep every nonzero sum in its original order.
  if(d>170&&d<3060&&abs(x-r0)<520)y+=ridgeK*(ridgeY+40*folds(x/120+d/300,d/120)+7*folds(x/41,d/41))*bell(x-r0,ridgeW)*ridgeIce-2.5*bell(x-309,12)*crossK
  if(d>760&&d<1760)y+=spurK*bell(x+655+spurX,13)
  if(wood)y+=wood*(8*bell(x+455,80)-7*bell(x+300,70)+3*bell(x+90+windD,70)-3*bell(x-120,70))
  if(d>1120&&d<2285)y+=8*bell(x+275,58)*faceA*(1-smooth(1245,1335,d))+13*bell(x-228,55)*faceB*(1-smooth(2210,2285,d))
  if(over&&gullyK)y+=gullyK*(24*(min(170,abs(x-gullyY))/120)**1.6-20)*over
  if(d>560&&d<800)y+=19*bell(x-520,75)*shelfK*(1-smooth(703,800,d))
  const v1=(d-pipes.d)*pipeCos-(x-pipes.x)*pipeSin
  if(v1>-95&&v1<4){
    const u1=(x-pipes.x)*pipeCos+(d-pipes.d)*pipeSin
    y+=14*bell(u1,44)*smooth(-95,-8,v1)*(1-smooth(-5,4,v1))
  }
  if(slow)y+=slow*(1-.8*ice)*(1.7*sin(x/31+d/67)*sin(d/53-x/88+2)+1.1*sin(x/19-d/29+.6)*(.5+.5*sin(d/120+x/75)))
  if(d>2550){
    const side=max(0,abs(x-floorX)-185)
    y+=smooth(2900-350*smooth(-60,60,x),3500,d)*(.0005*side*side+valleyK*3.5*sin(x/47+d/90)*sin(d/61-x/130)*valleyFade)
  }
  let wall=-1
  if(u<0&&d<600){const r=hypot(u/430,(d-600)/620);wall=(r-1)*r/hypot(u/430**2,(d-600)/620**2)}
  return walls(y,x,d,max(abs(x)-665,wall),u<0?-1:-d-22,d-length-210,1-.4*smooth(3000,3700,d))
}
// The houses [d, x, size]: along the two pistes that run through the village, and behind the end of them.
const village=[[4236,-112,1],[4237,-49,.98],[4259,-108,.93],[4255,-39,1.03],[4304,-72,.93],[4303,4,.97],[4327,-55,1.05],[4325,31,1.03],[4348,-32,1.07],[4376,-9,.94],[4376,74,1.03],[4397,10,1.07],[4396,97,1],[4420,112,1.04],[4443,125,1.02],[4467,70,1.03],[4463,127,1.02],[4488,74,1.01],[4485,131,.98],[4508,78,1.04],[4510,140,.97],[4535,81,1.02],[4535,145,.95],[4556,87,.98],[4556,148,.98],[4579,88,.98],[4581,152,1.03],[4601,91,.96],[4604,154,1.06],[4625,154,.99],[4650,94,1.01],[4646,158,1],[4674,149,.95],[4696,84,1.06],[4697,145,.95],[4717,72,1.06],[4720,136,.95],[4740,70,1.03],[4738,132,.93],[4762,60,1.02],[4762,125,1.03],[4788,54,.95],[4786,114,.99],[4813,110,1],[4835,106,1.02],[4857,105,.94],[4236,168,.93],[4277,165,.96],[4319,164,1.05],[4314,223,1.05],[4355,168,1.02],[4357,230,1.04],[4399,174,.97],[4400,235,1.02],[4442,181,.99],[4442,242,.95],[4481,189,1.06],[4483,247,1.04],[4519,191,.97],[4523,255,.96],[4561,202,1.03],[4564,259,1.06],[4604,203,.95],[4605,261,.96],[4645,185,.94],[4646,249,.95],[4687,169,1.02],[4686,235,.98],[4729,152,1.02],[4727,218,1.04],[4769,202,.94],[4807,186,1.02],[4850,170,1.02],[4893,153,1],[4236,-130,1.02],[4237,-31,1.03],[4261,-10,.93],[4294,-113,1.03],[4321,-84,.95],[4353,-58,1.04],[4351,75,1.05],[4381,-28,1.04],[4381,105,1.01],[4406,129,.98],[4440,146,1.06],[4468,149,.93],[4495,153,.99],[4523,58,.96],[4526,162,1],[4555,64,1],[4583,70,1.04],[4580,169,.95],[4615,74,1.01],[4612,171,.93],[4640,76,1.02],[4671,168,1.03],[4698,61,.97],[4725,54,1.07],[4755,145,.94],[4784,135,.98],[4813,126,.96],[5083,-190,1.06],[5087,-153,1.07],[5093,-116,.93],[5102,-79,1.04],[5096,-42,.96],[5107,-5,.98],[5113,69,1.02],[5107,106,.95],[5107,143,1.03],[5106,180,1.03],[5094,217,.99],[5090,254,1.06]]
// The icefall where the glacier breaks over the lip: rows of blocks across the hill, always with a way between two of them.
const blocks=[],hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}
for(let j=0;j<10;j++)for(let i=0;i<9;i++){
  const k=hash(i+3,j+1),d=1180+17.5*j+6*(k-.5),x=-462+15*(i+.5*(j%2))+4*(hash(j,i)-.5),h=2.2+7*hash(i,j+7)**1.6*bell((i-4)/4.5,1)
  if(x>-342||hash(i+9,j)<.12)continue
  blocks.push({kind:'rock',form:'serac',x,d,hx:1.9+1.9*k,hz:1.7+1.7*hash(j+2,i),a:.5*(hash(i,j)-.5),h,seed:i*31+j*7})
}
// Blue Alley: two walls of ice with a lane between them, wide at its mouth.
for(let j=0;j<11;j++)for(const s of [-1,1]){
  const d=1012+11.6*j,at=d=>gully(d)+s*(10.4+16*(1-smooth(1000,1060,d))),k=hash(j,s+5)
  blocks.push({kind:'rock',form:'serac',whole:true,x:at(d),d,hx:2.8+k,hz:6.4,a:Math.atan((at(d-6)-at(d+6))/12),h:4.5+5.5*hash(s+2,j)*bell(d-1080,60)+1.5*k,seed:400+j*3+s})
}
blocks.push(pipes,{kind:'building',form:'church',x:-28,d:4452,hx:4,hz:8.6,a:-.35,h:12},{kind:'sign',form:'cross',x:300,d:124,hx:.4,hz:.4,a:0,h:4.6})
export const {lines,openCourse}=layMountain(firnhallow,{hill,village,blocks,bare:[1200,1750],
  wood:{from:1400,wide:960,line:x=>1650+60*sin(x/60)+40*sin(x/23+2),thick:(x,d,clump)=>{
    const meadow=smooth(3150,3400,d)*(1-smooth(200,330,abs(x-20)+30*sin(d/37)))*(1-smooth(length+130,length+190,d+22*sin(x/41)))
    // An avalanche track down the left side to where the valley begins: the trees must not close the way round that corner.
    const track=smooth(400,470,-x)*smooth(2940,3030,d)*(1-smooth(3460,3580,d))
    return (clump>1.55?.1:clump<-1.2?.9:.7)*(1-.97*meadow)*(1-.85*track)*(abs(x)>wide?.45:1)
  }},
  stones:{tries:7000,most:760,wide:700,long:3000,chance:(steep,d,x)=>d<1500&&x<230&&x>-600?0:smooth(.34,.62,steep)*(d<1700?1:.5)+(d<1600?.05:.008)}
})
export const openMountains=[tarnholt,firnhallow,merrowfell]
