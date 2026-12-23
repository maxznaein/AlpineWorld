// Ten independent local marks on Firnhallow. d is metres down THIS mountain;
// piste routes read the same surveyed centre samples used by its rendered snow.
import {lines} from './open-firnhallow.js'
export const firnhallowTrialSaveKey='alpineworld.firnhallow.fieldmarks.v1'
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v))
function pisteRail(name){
  const q=lines.find(p=>p.name===name)
  if(!q)throw new Error('Unknown Firnhallow piste: '+name)
  const ds=(q.to-q.from)/(q.cx.length-1)
  return d=>{
    const k=clamp((d-q.from)/ds,0,q.cx.length-1),i=Math.min(q.cx.length-2,Math.floor(k)),slope=(q.cx[i+1]-q.cx[i])/ds
    return {x:q.cx[i]+(k-i)*ds*slope,d,slope}
  }
}
const sample=fn=>d=>({x:fn(d),d,slope:(fn(d+.25)-fn(d-.25))/.5})
// Blue Alley's moving centre between its existing left/right serac walls,
// identical to the native gully over this reach. The church pocket is tucked
// west of the actual church (x -28, d 4452), clear of its doorway and houses.
const alley=sample(d=>560+34*Math.sin(d/300+2)),church=sample(d=>-44+.045*(d-4390))
const lamp=pisteRail('Lamplighter')
// Bend from Lamplighter onto the existing gondola forecourt, not its cabin.
const lastLift=sample(d=>{let u=clamp((d-4900)/78,0,1);u*=u*(3-2*u);return lamp(d).x*(1-u)+64*u})
const definitions=[
  {id:'alley-thread',name:'Blue Alley Thread',piste:'Blue Alley',rail:alley,from:988,to:1148,kind:'ribbon',half:9,unit:'%',tiers:[52,74,91],desc:'Follow the ribbon between the blue ice walls. Ride within four metres of its centre.'},
  {id:'sexton-stop',name:'The Sexton’s Step',piste:'Village church',rail:church,from:4391,to:4450,kind:'stop',half:9,unit:'m off',less:true,tiers:[12,6,2.5],posts:[[1,0,2.5]],desc:'Brake to a standstill between the finish flags west of the church. Aim for the centre of the pocket.'},
  {id:'serac-windows',name:'Serac Windows',piste:'Blackthaw',from:1158,to:1309,kind:'needles',half:11,unit:'points',tiers:[3,6,9],posts:[[.27,-3.2,5],[.54,2.6,4],[.81,-1.8,3.4]],desc:'Pick the openings along the icefall’s eastern rim. Each narrowing gate pays one to three points for centring it.'},
  {id:'timber-weave',name:'Timber Weave',piste:'Hammerbeam',from:1830,to:2010,kind:'slalom',half:13,unit:'gates',tiers:[2,4,5],posts:[[.16,-4,4],[.34,4,4],[.52,-4,4],[.70,4,4],[.88,-4,4]],desc:'Zigzag through five pairs of poles between the pines. Only a pass between the poles counts.'},
  {id:'firn-split',name:'Firn Bowl Split',piste:'Old Ice',from:355,to:590,kind:'speed',half:14,unit:'km/h',tiers:[36,57,76],posts:[[.74,0,12],[1,0,12]],desc:'Build speed in the upper bowl, then cross both timing gates. The split measures your average, not your peak.'},
  {id:'rim-watch',name:'Rimkeeper’s Watch',piste:'Tin Whistle',from:842,to:1060,kind:'regularity',half:12,unit:'s off',less:true,tiers:[10,4,1.5],desc:'Give the Rim Chair keeper an even thirty-second run. Both early and late arrivals miss the mark.'},
  {id:'cradle-escort',name:'Cradle Escort',piste:'Cradle',from:782,to:982,kind:'pace',half:17,unit:'%',tiers:[42,63,80],desc:'Set a ski-school pace down the green. Keep between 22 and 32 km/h; distance at that pace counts.'},
  {id:'forest-stitch',name:'Forest Stitch',piste:'Deadfall',from:1740,to:2078,kind:'links',half:11,unit:'turns',tiers:[3,6,9],desc:'Stitch alternating arcs into the forest snow. Hold each edge cleanly rather than skidding.'},
  {id:'mill-skips',name:'Millrace Skips',piste:'Millrace',from:3565,to:3750,kind:'hops',half:15,unit:'hops',tiers:[1,2,3],posts:[[.24,0,6],[.50,0,6],[.76,0,6]],desc:'Pop between each pair of flags on the valley meadow. Land each hop before the finish.'},
  {id:'last-lift',name:'Last Lift',piste:'Lamplighter',rail:lastLift,from:4710,to:4978,kind:'race',half:17,unit:'s',less:true,tiers:[52,39,31],desc:'Follow Lamplighter through the village and beat the clock to the Firnhallow Gondola forecourt. No boarding needed.'}
]
let cached
export function firnhallowTrialSites(){
  return cached??=definitions.map(s=>{
    const path=s.rail??pisteRail(s.piste),start=path(s.from),end=path(s.to)
    const gates=(s.posts||[]).map(([fraction,side,half])=>{
      const p=path(s.from+fraction*(s.to-s.from))
      return {...p,x:p.x+side*Math.hypot(1,p.slope),half,width:2*half}
    })
    // Read-only visual cues; they never advance the scored gate counter.
    let marks=[],kind='trail',half=1
    if(s.kind==='ribbon'){marks=[.12,.30,.48,.66,.84,.96];kind='ribbon';half=4}
    else if(s.kind==='stop'){marks=[1];kind='pocket';half=2.5}
    else if(s.kind==='race')marks=[.16,.32,.48,.64,.74,.82,.90,.96]
    else if(['regularity','links','pace'].includes(s.kind))marks=[.18,.36,.54,.72,.90]
    const waymarks=marks.map(f=>({...path(s.from+(s.to-s.from)*f),kind,half}))
    return {id:'fh-'+s.id,name:s.name,piste:s.piste,kind:s.kind,half:s.half,start,end,path,gates,waymarks,fieldDay:false,
      unit:s.unit,better:s.less?'less':'more',thresholds:s.tiers.slice(),description:s.desc+' Bronze '+s.tiers[0]+' / Silver '+s.tiers[1]+' / Gold '+s.tiers[2]+' '+s.unit+(s.less?' or less.':' or more.')}
  })
}
