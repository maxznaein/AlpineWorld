import {expansion} from './expansion.js'
import {expansion2} from './expansion-2.js'
import {moreRuns} from './more-runs.js'
import {buildMoguls} from './moguls.js'
import {peakCount,settingsFor} from './config.js'
import {makeWind,windOf} from './wind.js'
import {conditions,lights,pisteLight} from './day.js'
import {looks} from './piste-looks.js'
import {liftPlan,bedded} from './lift-plan.js'
import {gondolaPlan,top as liftTop,length as liftLength} from './gondola.js'
import {layout as parkLayout} from './park.js'
import {layers,bank,levelOf,lineVersion,lineFor,runOf,asBefore,levelFor,steepness,parkSections} from './identity.js'
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, k) => a + (b - a) * k
export const damp = (a, b, rate, dt) => mix(a, b, -Math.expm1(-dt * rate))
export const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k) }
// Edges of the ice in the picture: without it every patch is a smooth oval. The ice that is ridden keeps
// its own, a metre or so off: every target time and medal was won on it.
export const fray=(x,d)=>.36*Math.sin(.83*x+1.9*Math.sin(.21*d))*Math.sin(.37*d-.44*x+1.3*Math.sin(.29*x))
export function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// The fourth line on every mountain is an itinerary: marked and patrolled,
// but narrow, steep and never groomed. The fifth is the home run: a long,
// gentle road that winds through the forest down to the village. Each run's
// own shape, sections and honest colour are in identity.js (levelOf); these
// two lists by route are kept for old callers.
export const grades = ['Easy', 'Intermediate', 'Expert', 'Itinerary', 'Home run']
export const gradeColors = ['#3ba9ff', '#ff574b', '#152035', '#f5a524', '#35b56a']
// The 3D panoramas use real elevation samples. Routes are designed for play.
export const mountains = [
  { id: 'vento', name: 'Vento', area: 'Dolomites', country: 'Italy', summit: 2840, temp: -6, sky: 'Sunny', type: 'sun', snow: 19, weather: 0, forest: 1, open: 0.1, pitch: .225, seed: 131, 
    runs: [['Suncrest', 1020], ['Falcon Ridge', 1490], ['La Rocca', 1670], ['Canalone', 1760], ['Strada del Bosco', 2620]], more: [['Lariceto', 1840], ['Giro del Sasso', 2160]] },
  { id: 'arolla', name: 'Arolla', area: 'Valais', country: 'Switzerland', summit: 3420, temp: -11, sky: 'Clear', type: 'sun', snow: 12, weather: 1, forest: .45, open: 0.3, pitch: .255, seed: 362, 
    runs: [['Glacier View', 1190], ['Blue Ice', 1380], ['La Face', 2080], ['Sérac', 2240], ['Chemin des Mayens', 2840]], more: [['La Valse', 2240], ['Le Bisse', 1960]] },
  { id: 'kestrel', name: 'Kestrel', area: 'Rockies', country: 'Canada', summit: 2580, temp: -8, sky: 'Sunset', type: 'sunset', snow: 27, weather: 2, forest: 1.1, open: 0.1, pitch: .24, seed: 571, 
    runs: [['Golden Mile', 1530], ['Cedar Run', 1820], ['Grizzly Bowl', 1910], ['Avalanche Path', 2050], ['Homesteader', 2760]], more: [['Bighorn Bend', 1980], ['Chinook', 2310]] },
  { id: 'asahi', name: 'Asahi', area: 'Nagano', country: 'Japan', summit: 2180, temp: -5, sky: 'Snowfall', type: 'snow', snow: 46, weather: 3, forest: 1.28, open: 0.06, pitch: .215, seed: 446, 
    runs: [['Birch Path', 870], ['Snow Garden', 1470], ['White Fox', 1660], ['Kitakaze', 1790], ['Yukimichi', 2480]], more: [['Tsuzura', 1560], ['Hayate', 1940]] },
  { id: 'lumiere', name: 'Lumière', area: 'Chamonix', country: 'France', summit: 3210, temp: -4, sky: 'Sunrise', type: 'sunset', snow: 16, weather: 4, forest: .74, open: 0.2, pitch: .26, seed: 237, 
    runs: [['Rosée', 940], ['Vallon Blanc', 1720], ['Aiguille', 2280], ['Couloir Nord', 2360], ['Route du Lac', 2900]], more: [['Le Toboggan', 2060], ['L’Écharpe', 2420]] },
  { id: 'boreal', name: 'Boreal', area: 'Lyngen', country: 'Norway', summit: 1280, temp: -14, sky: 'Aurora', type: 'moon', snow: 23, weather: 5, forest: .82, open: 0.17, pitch: .23, seed: 769, 
    runs: [['North Star', 1130], ['Polar Line', 1370], ['Midnight', 1700], ['Fjordfall', 1880], ['Lantern Trail', 2540]], more: [['Reindeer Bend', 1760], ['Snow Owl', 1620]] },
  // Beyond the six peaks of the Winter Atlas. Each has its own snowpack,
  // tree line and prevailing wind (mean and gust in m/s, bearing in radians).
  { id: 'tasman', name: 'Tasman', area: 'Southern Alps', country: 'New Zealand', summit: 2310, temp: -7, sky: 'First light', type: 'sunset', snow: 31, weather: 4, forest: .36, open: 0.36, pitch: .25, seed: 905, wind: [5.2,5.6,2.05],
    runs: [['Tussock', 1210], ['Kea Traverse', 1640], ['Icefall', 2150], ['The Nor’wester', 2420], ['Musterer’s Track', 2700]], more: [['Merino', 2120], ['The Southerly', 2280]] },
  { id: 'cairn', name: 'Cairn', area: 'Cairngorms', country: 'Scotland', summit: 1245, temp: -3, sky: 'Blizzard', type: 'snow', snow: 22, weather: 3, forest: .16, open: 0.62, pitch: .2, seed: 1187, wind: [9.4,7.2,-1.32],
    runs: [['Heather Way', 980], ['The Corrie', 1350], ['Ptarmigan', 1580], ['Headwall', 1690], ['Drovers’ Road', 2380]], more: [['Burnside', 1460], ['Stalkers’ Path', 1780]] },
  { id: 'condor', name: 'Cóndor', area: 'Andes', country: 'Chile', summit: 3670, temp: -9, sky: 'Alpenglow', type: 'sunset', snow: 14, weather: 2, forest: .05, open: 0.9, pitch: .265, seed: 1466, wind: [4.6,4.8,.62],
    runs: [['Altiplano', 1360], ['Las Águilas', 1810], ['Cornisa', 2190], ['El Embudo', 2480], ['Camino del Valle', 3100]], more: [['Curva del Puma', 2380], ['Viento Blanco', 2640]] },
  ...expansion.map(({mountain})=>mountain),
  ...expansion2.map(({mountain})=>mountain)
]
// `more`: two runs on every mountain (routes 5 and 6) that only this copy of
// the game knows. The online service (workspace/) imports `mountains` and
// takes routes 0-4 from `runs`, so they stay out of that list: `all` holds
// every run, and rooms and the co-op resort only ever get a route under `shared`.
export const shared = 5
export const isNewMountain=n=>n>=mountains.length-expansion2.length&&n<mountains.length
// Routes 7 to 11 are solo runs too: in more-runs.js, and on the newest mountains among `more`.
for (const [n,m] of mountains.entries()) m.all = [...m.runs, ...m.more, ...(moreRuns[n]||[]).map(row=>row.run)]
export const runCount = n => mountains[n]?.all.length ?? 0
export const soloRun = (r,n=0) => n >= peakCount || r >= shared
// The first six are the Winter Atlas story, in this order.
export const atlasPeaks = mountains.slice(0,6)
export const timed = mode => mode==='race'||mode==='slalom'||mode==='downhill'

// `version` 1 builds a run as it was up to 2.9 (no signature, the 2.9 park), only
// to judge a best set there by the reference it had then (boards.js keptMedal).
export function makeCourse(mountain = 0, route = 0, patch = {}, mode = 'race', day = null, version = lineVersion) {
  const newPeak = isNewMountain(mountain)
  const tuning = settingsFor(mountains[mountain],patch)
  const solo = version > lineVersion && lineFor(mode,route,mountain) > lineVersion
  // What this piste looks like beside its neighbours (piste-looks.js); the first seven only where they have line 3.
  // Everywhere else those seven keep their trees, rocks and fences where they were, and take only its paint.
  const full = looks[mountain]?.[route], look = solo || route > 6 ? full : full && version > 1 ? {side:full.side,turn:full.turn,trees:full.trees,stone:full.stone} : null
  const m = {...mountains[mountain], snow:tuning.powder}, [name, length] = m.all[route]
  if(look?.by){m.forest=look.wood;m.open=look.line}
  const seed = m.seed + route * 123, rng = random(seed)
  const {abs, max, min, sin, cos, exp} = Math
  const p = rng() * 6, q = rng() * 6
  // An itinerary is a little steeper than the black beside it and much
  // narrower. A downhill course is set on the steepest, widest line. Each
  // run is built to its own mean gradient (identity.js) below its start
  // area, which keeps the mountain's (`fall`), except in the park, which
  // keeps the line it was designed on.
  // Routes from 5 on say in their row which of the first five they are built like (`k`).
  const like = route < shared ? route : runOf(mountain, route)?.k ?? route, wild = like===3, green = like===4, k = wild ? 2.55 : green ? -1 : like
  const downhill = mode==='downhill', cross = mode==='cross', park = mode==='park'
  const earlier = version < 2, own = park || earlier ? null : runOf(mountain, route)
  const difficulty = newPeak?runOf(mountain,route)?.level:null
  const easy = difficulty==='green'||difficulty==='blue'
  const fall = (m.pitch + k * .065)*tuning.pitch/100*(downhill?1.13:1)
  // Moguls are set where the run is steep enough to keep a rider moving through them.
  // In solo free ski a green falls a little less, so that its waves and ridges too stay within what a green may be.
  const grade = own ? Math.max(own.g*(solo&&own.level==='green'?.94:1)*tuning.pitch/100*(downhill?1.13:1), mode==='bumps' ? fall : 0) : fall, width = (wild ? 11.2 : green ? 12.6 : 16 - k * 2.15)*(downhill?1.16:1)
  const amp = (13 + k * 3.25)*(green?2.1:1)*tuning.bends/100, freq = (.85 + .22 * rng()) / (76 - k * 5)
  const taper = d => smooth(4, 108, d)
  // A chosen hour and sky change the snowpack, the light and the wind.
  // With none, the mountain keeps its own signature conditions.
  const cond = conditions(mountains[mountain], day, grade*length)
  if(cond){
    m.wind = windOf(mountains[mountain]).map((v,i)=>i<2?v*cond.wind:v)
    m.snow += cond.fresh
    Object.assign(m,{temp:cond.air,weather:cond.look,light:cond.set,snowing:cond.snowing,sky:cond.label,type:cond.look===5?'moon':cond.sky.type})
  }
  else{
    const own=pisteLight(m,route)
    if(own){m.light=own.set;m.hour=own.hour}
  }
  // It faces the other way: the sun stands on its other side.
  if(look?.side<0)m.light=(m.light||lights[m.weather]).map((v,i)=>i===8?-v:v)
  // A cross course snakes: a tight S every ninety metres, each one banked.
  const wiggle = cross ? 5.4*tuning.bends/100 : 0, pace = .068
  const snake = d => wiggle*smooth(70,150,d)*(1-smooth(length-120,length-50,d))
  // The mountain's own meander, width and broad rolls; the run's signature
  // (identity.js) is laid over them between the start and the finish areas.
  const curl = d => taper(d) * amp * (sin(d*freq+p) + .42 * sin(.0237*d+q) + .11*sin(.047*d+p*3))
  const swing = d => snake(d)*sin(d*pace+q)
  const breadth = d => width + (1.62*sin(.021*d+q) + 1.10*sin(d*.048+p))*smooth(10,80,d) + 4*smooth(length-80,length,d) - 4.3*(1-smooth(2,54,d))
  // On the pistes of more-runs.js it comes in over a longer stretch: nobody pushes off toward snow they cannot see.
  const swell = d => (easy?.20:1)*(2.1*sin(.030*d+q)+1.3*sin(.049*d+p)+.33*sin(.115*d+q))*smooth(4,moreRuns[mountain]&&route>6||solo?130:52,d)
  const id = earlier ? asBefore(mountain, route) : layers(mountain, route, length, {mode, bends:tuning.bends/100, downhill, grade, snake:swing, solo, base:{center:curl, half:breadth, roll:swell, grade:fall}})
  // A long shallow park can crawl up the kicker lip instead of
  // leaving it. Ease into a proper descent near the park's end only;
  // ordinary piste geometry and the shared launch bench are unchanged.
  const parkPitch=newPeak&&park&&tuning.jumps>0?max(fall,.197):fall
  const parkExtra=parkPitch-fall
  // Lantern Road's exceptionally shallow Park needs its same grade
  // preparation through the halfpipe, after the line of jibs.
  const parkStart=length-(newPeak&&park&&m.id==='ildervale'&&green?750:595)
  const parkDrop=d=>{
    if(!parkExtra||d<parkStart)return 0
    const t=clamp((d-parkStart)/120)
    return parkExtra*(120*(t*t*t-.5*t*t*t*t)+max(0,min(d,length)-parkStart-120))
  }
  const {meander, line:across, width:wide, weight, lift:raise} = id
  // The airborne bypass of The Spent Vent used to curve into the
  // Large wall-ride. Ease this section's bend, not the optional jib.
  const parkBypass=newPeak&&park&&m.id==='karnvoss'&&route===3
  const center = d => curl(d)*meander(d)*(parkBypass?1-.62*smooth(398,483,d)*(1-smooth(650,767,d)):1) + across(d) + swing(d)
  const direction = d => Math.atan((center(d+1)-center(d-1))*.5)
  const half = d => { const w = weight(d), b = breadth(d); return w > 0 ? b + (wide(d) - b)*w : b }
  function middle(d) {
    // Short launch bench, broad rolls, steeper traverse, then a run-out.
    const u = max(0,d)
    const a = (fall-.043)*13*(1-exp(-u/13))
    return -fall*u + a + swell(d) + raise(d) - min(d,0)*.043 + (fall-.06)*max(0,d-length-5)-parkDrop(d)
  }
  // Share of the descent above the forest. The first part of every run is
  // open and wind-exposed, then stunted trees thicken into mature forest.
  const open=m.open??.15
  const exposure=d=>1-smooth(length*open*.55,length*open*1.3+36,d)
  const wind=makeWind(m,seed)
  const moguls=mode==='bumps'?buildMoguls(length,green?0:wild?3:k,seed,tuning.moguls/100):null
  // What the snow is like under the rider. A piste is not one material:
  // the steeper pitches are scraped to hard, shiny ice where every edge
  // sets, the loose snow that was pushed off them collects in soft piles
  // toward the sides, and above the trees the wind packs a rippled crust.
  // Thin, cold snowpacks scrape out soonest. Deep fresh snow hides the ice.
  // Every pass scrapes a little more off the steeps, so a piste that is
  // grippy at nine can be boilerplate by three.
  const packed=own&&own.level==='green'?.6:0
  const icy=clamp(clamp(1.08-m.snow/34)*(.56+.2*k)*(timed(mode)?.8:1)*(moguls||wild?0:1)*(cond?.4+1.6*cond.traffic:1),0,1.12)
  const busy=cond?.55+.9*cond.traffic:1
  // New snow lies over everything until enough people have packed it.
  const powder=cond?clamp(cond.fresh/45)*(1-.4*cond.traffic):0
  const windy=clamp((wind.mean-2.6)/3.6)
  function surface(x,d,out={},c=center(d),w=half(d),ragged=false){
    const offset=x-c,v=abs(offset)
    const on=(1-smooth(w-1.3,w+.5,v))*smooth(46,96,d)*(1-smooth(length-64,length-22,d))
    const steep=smooth(-.01,.09,-(.063*cos(.030*d+q)+.0637*cos(.049*d+p)))
    const n=sin(.047*d+p*2.1)*sin(.19*x+.023*d+q)+.55*sin(.083*d-.27*x+p)+(ragged?fray(x,d):0)
    let ice=icy>0?on*smooth(1.26-icy*.92,1.5-icy*.92,.6*n+.56*steep):0
    // A frozen lake, an icefall: ice whatever the snowpack.
    if(id.ice){const v=id.ice(d);if(v>0)ice=max(ice,on*v*clamp(.72+.28*n))}
    // Meltwater softens ice, and snow that thawed and froze again sets
    // into wide hard sheets, worst where the pitch is steep.
    const local=cond?cond.at(clamp(d/length),out):null
    const wetness=local?local.wet:0,frozen=local?local.refrozen:0
    if(local)ice=max(ice,on*frozen*smooth(-.9,.5,n+.8*steep))*(1-.85*wetness)
    const pile=smooth(w*.52,w-.4,v)*(.3+m.snow/58)*busy
    const patch=smooth(.52,1.05,sin(.071*d+q*1.7)*sin(.23*x-.04*d+p)+.4*sin(.13*d+.31*x))*m.snow/52+(wild?.5+.3*sin(.05*d+.2*x+p):0)
    const wet=wetness*(1-ice)*smooth(20,70,d)
    // The greens are the beginners' way down: groomed through the night after
    // a storm, so the fresh snow on them is packed, not deep.
    const soft=clamp(max(pile,patch,powder,id.powder?id.powder(d)*(.7+.3*sin(.11*d+.4*x+q)):0)+.35*wet)*(1-ice)*smooth(20,70,d)*(1-packed*on)
    const ripple=.5+.5*sin((x*wind.dx-d*wind.dz)*.42+1.8*sin((x*wind.dz+d*wind.dx)*.057+p))
    // Off the piste a refreeze leaves a crust that breaks under a ski.
    const crust=max(on*max(exposure(d)*windy,id.crust?id.crust(d):0)*smooth(.42,.8,ripple),(1-on)*frozen*.8)*(1-ice)*(1-soft)
    // Untouched corduroy holds an edge better than anything else all day.
    const cord=cond?on*(1-cond.traffic)*(1-ice)*(1-soft):0
    out.ice=ice;out.soft=soft;out.crust=crust;out.wet=wet
    // Edge hold and base friction relative to packed snow. Wet snow grabs
    // at the base, and very cold dry snow is slow as well.
    out.grip=1-.4*ice-.1*soft-.05*crust-.06*wet+.05*cord
    out.glide=1-.4*ice+.75*soft+.3*crust+.5*wet+(cond?.14*cond.cold:0)
    return out
  }
  const rolls = []
  for(let d=183+rng()*50; d<length-90; d+=202+rng()*95){
    rolls.push({d, x: (rng()-.5)*width*.85, size: (easy?.16:1)*(1.03+.21*k)*(.93+rng()*.34)*tuning.jumps/100*(downhill?1.3:1)})
  }
  // A roll is a lip that takes the weight off the skis, as on the 2.9 runs,
  // where the slope below always fell away faster than the lip rose (its
  // steepest rise is .129 per metre of size): on a reshaped run's gentler
  // stretches, and on a hump of its own, it is kept that low, so it does not
  // throw a rider at 50 km/h. Jumps turned up past 100 (the studio, the
  // resort's park line) ask for kickers, and get the full size.
  if(own&&tuning.jumps<=100)for(const roll of rolls){
    let g=1
    for(let u=-14;u<=4;u+=3)g=Math.min(g,(middle(roll.d+u-3)-middle(roll.d+u+3))/6)
    roll.size=Math.min(roll.size,Math.max(.3,(g-.07)/.129)*tuning.jumps/100*(downhill?1.3:1))
  }
  if(moguls)rolls.length=0
  // Cross: sets of rollers to pump or double, between the banked turns.
  const waves = []
  if(cross)for(let d=150+rng()*30; d<length-150; d+=165+rng()*70)waves.push({d, n: 4+Math.floor(rng()*3), size: (.5+.07*k)*(.9+rng()*.3)*tuning.jumps/100})
  // Tree run: firs standing on the piste itself, with one winding lane
  // always left open between them.
  const trees = []
  const lane = mode==='glade' ? d => center(d)+half(d)*.46*sin(d*.019+p*1.3)+1.5*sin(d*.071+q) : null
  if(lane){
    for(let d=96; d<length-74; d+=(5.4-.5*k)+rng()*5){
      const w=half(d), near=rolls.some(roll=>d>roll.d-9&&d<roll.d+30)
      for(let n=0;n<2;n++){
        const x=center(d)+(rng()*2-1)*(w-1.1), h=4.5+rng()*8.5, dd=d+rng()*3
        if(near||abs(x-lane(dd))<3.2+.5*rng())continue
        // Two trunks never stand closer than a rider can pass between.
        const r=.34+h*.024
        if(trees.slice(-10).some(t=>Math.hypot(t.x-x,t.d-dd)<t.r+r+1.7))continue
        trees.push({x, d:dd, h, r})
      }
    }
    trees.sort((a,b)=>a.d-b.d)
  }
  // The park ends on one big-air kicker: a long in-run, a lip, a flat
  // table to a rounded knuckle and a long steep landing that gives back to
  // the run-out. Sized from the run's pitch so that at a good speed there
  // is time for a cork 720, and a straight air always lands on snow.
  // Above it, the terrain park (park.js): small, medium and large lines of
  // rails, boxes, jibs and kickers, then a halfpipe. Its snow is the one
  // hook in terrain() below; laid out over the snow without it.
  let kicker=null,parkPlan=null
  if(mode==='park'){
    rolls.length=0
    const lip=length-265
    if(earlier)for(let d=118; d<(tuning.jumps>0?lip-200:length-75); d+=120+rng()*46)rolls.push({d,x:Math.sin(d*.075)*2.95,size:(2.45+k*.24)*(.92+rng()*.26)*tuning.jumps/100,park:true})
    if(tuning.jumps>0)kicker=kickerAt(lip,parkPitch,middle)
    if(!earlier)parkPlan=parkLayout({seed,length,tuning,kicker,center,half,middle,grade},(x,d)=>terrain(x,d))
  }
  // The tow track of the beginner drag lift is groomed (towTrack below); it
  // lies wholly outside the band a rider can reach, so this is the snow
  // everywhere that can be skied.
  function terrain(x, d, c = center(d), floor = middle(d), w = half(d)) {
    const offset=x-c, v=abs(offset), off=max(0,v-w+.4), fall=sin(.024*d+p)
    let y=floor
    const t=smooth(2,44,d)
    y+=t*(offset*.038*fall + .0035*min(550,offset*offset)*(.55+.45*fall)+.067*sin(.37*x+.064*d)*cos(.19*d))
    const drift=sin(.61*x-.43*d+q)*cos(.24*x+.518*d)+.47*cos(.41*x+.28*d+p)*sin(.57*x-.62*d)
    const fluff=(mode==='free'?.044:.011)+.081*smooth(w-2.62,w+1.18,v)
    y+=t*fluff*drift*(.29+tuning.powder/49)
    if(moguls)y+=moguls.bump(offset,d,w)
    // A sidehill leans the whole slope across; sastrugi and pillows ruffle it.
    if(id.tilt)y+=id.tilt(d)*offset
    // A natural half-pipe or a whale's back, level from its edge on.
    if(id.dish)y+=id.dish(d)*min(1,offset*offset/(w*w))
    // Banked bends, side lines, a ridge that parts the way.
    if(id.play)y+=id.play(offset,d,w)
    if(id.rough){const h=id.rough(d);if(h>0)y+=h*(sin(.83*x+.29*d)*sin(.27*x-.71*d)+.45*sin(1.37*x-.23*d+p))}
    if(cross){
      // The outside of each S-bend is built up into a wall to ride round.
      const s=snake(d)
      if(s>0){
        const turn=sin(d*pace+q), out=offset*turn
        if(out>0)y+=s/5.4*abs(turn)*1.75*Math.pow(smooth(.6,w+1,out),1.6)
      }
      for(const wave of waves){
        const u=d-wave.d
        if(u>0&&u<wave.n*9.5)y+=wave.size*.5*(1-cos(u*6.2832/9.5))*(1-smooth(w-1,w+2,v))
      }
    }
    // A gradual lip takes the weight off the skis without an abrupt step.
    if (d>100) for (const roll of rolls) {
      const dz = d-roll.d
      if(abs(dz)<14) {
        const lip=roll.park ? Math.pow(smooth(-14,1.62,dz),2.42)*(1-smooth(-.54,3.7,dz)) : smooth(-11.9,-.25,dz)*(1-smooth(-.25,6.9,dz))
        y+=roll.size*lip*(1-smooth(roll.park?3.4:2.5,roll.park?6.1:8.5,abs(offset-roll.x)))
      }
    }
    if(kicker){
      const dz=d-kicker.d
      if(dz>kicker.from&&dz<kicker.to)y+=kicker.rise(dz,v,w,d,floor)
    }
    if(parkPlan)y=parkPlan.terrain(x,d,offset,v,w,floor,y)
    if(off>0){
      const ridge=smooth(0,4,off)*(.74+.28*sin(d*.35+x*.3)+.22*cos(d*.77+x))
      const cliff=off*(.22 + .059*k + .175*sin(.021*d+q+Math.sign(offset)*2.54))
      const humps=sin(.18*x+.093*d+p)*.55+cos(.061*x-.14*d)*1.2+sin(.34*d+q-.63*x)*.23
      const spine=1-abs(sin(.064*x+.054*d+p+.26*sin(.067*d)))
      const walls=.21+.135*sin(q+.096*x+d*.026)+.074*cos(x*.174-d*.092)+.27*spine*spine
      const natural=ridge+smooth(0,14,off)*(cliff+humps+.16*drift)+max(0,off-10)*walls
      // The run's own banks: couloir walls, a ridge falling away, a road cut.
      y+=id.walls||id.cuts||id.rims||id.drops?bank(id,d,off,offset<0?0:1,natural,x):natural
    }
    return y
  }
  // Outside the band, the drag lift's track and the gondola's station pads
  // are groomed level into the snow (towTrack, gondola.js gondolaPlan).
  let tow=null,lift=null,chair=null
  const plan=()=>lift??=gondolaPlan(center, half, terrain, route>6 ? .8 : 1)
  function bare(x, d, c = center(d), floor = middle(d), w = half(d)) {
    let y=terrain(x, d, c, floor, w)
    const v=abs(x-c)
    if(v<=w+reach)return y
    if(tow)y=tow.lay(x, d, y, v, w)
    if(d>liftTop-40&&d<liftTop+liftLength+40)y=plan().lay(x, d, y, v, w)
    return y
  }
  // And the beds of the chairlift's two stations, whose place is found on the snow as it was (`bare`).
  function heightAt(x, d, c = center(d), floor = middle(d), w = half(d)) {
    const y=bare(x, d, c, floor, w),v=abs(x-c)
    return v<=w+reach?y:bedded(chair??=liftPlan(course), x, d, y, v, w)
  }
  heightAt.bare=bare
  const line=towLine(route, length, center, half, newPeak)
  if(line)tow=towTrack(line, terrain)
  const gates=[]
  let i=0
  // Slalom is a quick rhythm of narrow gates either side of the fall line.
  // Downhill has a few very wide ones that only shape the fastest line.
  const slalom=mode==='slalom'
  const spacing=slalom?27+2.6*k:downhill?128:60-7*k, jitter=slalom?5:downhill?34:12
  for(let d=54;d<length-36;d+=spacing+Math.round(rng()*jitter)){
    const bend=(i%2?1:-1)*(slalom?2.15+rng()*.8:downhill?3.4+rng()*3.2:4.2+k*1.08+rng()*2.6)
    // Inside the piste, however narrow the run is there.
    const x=center(d)+Math.sign(bend)*min(abs(bend),earlier?abs(bend):max(1.6,half(d)-2.2))*smooth(48,125,d)
    gates.push({d,x,index:i,half:(slalom?1.85:downhill?8.4:5.85-k*.95)*tuning.gates/100,red:i%2===1})
    i++
  }
  // A hundred metres of timing lights on the fastest part of a downhill.
  let trap=null
  if(downhill){
    let best=-1
    for(let d=length*.3;d<length-240;d+=20){
      const drop=middle(d)-middle(d+100)
      if(drop>best){best=drop;trap={start:d,end:d+100}}
    }
  }
  const drop=Math.round(-middle(length)), distance = Math.round(Math.hypot(length,drop))
  // `line` 2: the reshaped runs and the 2.10 park with its features
  // (records made on 2.9 are kept apart as the earlier line).
  const {level,itinerary}=levelOf(mountain,route)
  const identity={shape:id.run.shape,level,itinerary,from:id.from,to:id.to,lines:id.play?.lines||[],
    marks:(id.run.marks||[]).map(([kind,a,b=a,side=0])=>({kind,side,a:id.from+a*(id.to-id.from),b:id.from+b*(id.to-id.from)}))}
  // `level` is the colour this course earns as built (its mode, Studio tuning),
  // measured when first asked; identity.level is the run's own (identity.js levelOn).
  let earned=null
  const course={mountain, route, m, look, tuning, mode, seed, name, length, distance, grade, width, drop, center, direction, half, middle, heightAt, terrain, tow:line, towY:tow&&tow.y, get lift(){return plan()}, exposure, wind, surface, day:cond, dayKey:cond?cond.key:'', moguls, gates:timed(mode)?gates:[], rolls, waves, trees, lane, trap, wild, kicker, layout:parkPlan,
    line:earlier?1:park?2:solo?version:lineVersion, get level(){return earned??=itinerary?'itinerary':levelFor(steepness(this).steep)}, itinerary, sections:park?parkSections(parkPlan,kicker):id.sections, identity}
  return course
}
// The big-air kicker as a height added to the run, by metres past the lip
// (dz) and across (v from the middle, w the half width). Under it the run
// is laid straight from well up the in-run to the end of the run-out, so it
// meets the speed and the angle it was shaped for whatever rolls the run
// has there. A curved ramp to the lip, kicked up so the top of the flight
// at the speed this run gives (`speed`: faster on a steeper run) is about
// eleven metres out; a table; a knuckle rounded over before that flight
// comes back down to it; a long landing that steepens to about 45
// degrees in all; a rounded bottom and a run-out that fills back in to the
// run. The ramp and table are narrower than the run; the landing is its
// whole width and the banks beside it come down with it.
export function kickerAt(d,grade,middle){
  const {max,min,pow}=Math
  const speed=12+45*grade,top=11,s=clamp(top*9.81/(speed*speed),.12,.42),h=2.6,p=2.2,ramp=h*p/s
  // The landing follows a flight a little below it until it is as steep as
  // a landing should be, then runs on straight. A tucked rider comes off
  // the lip at anything from a little under `speed` to a fifth over it, so
  // the flight it follows is a slower one at the knuckle and ever faster
  // ones further down: each rider meets the snow about where their own
  // flight does, at a shallow angle, and not on the flat beyond.
  const steep=-max(.45,1-grade),clear=.6,deep=20
  const fit=dz=>speed*(.95+.3*clamp((dz-20)/80)),flight=dz=>h+s*dz-4.905*dz*dz/(fit(dz)*fit(dz))
  let touch=0
  while(touch<200&&flight(touch+.25)-flight(touch)>steep*.25)touch+=.25
  const low=flight(touch)-clear
  const knuckle=s*fit(0)*fit(0)/4.905,bottom=touch+(low+deep)/-steep,run=deep/.14
  // A smooth min, so the knuckle and the bottom are rounded.
  const soft=(a,b,k)=>{const t=clamp(.5+.5*(b-a)/k);return b+(a-b)*t-k*t*(1-t)}
  const shape=dz=>{
    if(dz<=0)return h*pow(clamp((dz+ramp)/ramp),p)
    const fly=dz<touch?flight(dz)-clear*smooth(0,6,dz):low+steep*(dz-touch)
    const land=soft(h-.6*smooth(0,4,dz),fly,3*smooth(0,9,dz))
    return -soft(-land,deep*(1-smooth(bottom-4,bottom+run,dz)),5)
  }
  const edge=w=>min(w-1.5,9.5)
  const from=-ramp-120,to=bottom+run+10,a=d+from,b=d+to,ya=middle(a),yb=middle(b)
  const rise=(dz,v,w,at,floor)=>{
    const y=shape(dz),line=ya+(yb-ya)*(at-a)/(b-a)
    const lay=(line-floor)*smooth(from,from+100,dz)*(1-smooth(to-12,to,dz))
    return lay+(y>0?y*(1-smooth(edge(w),edge(w)+3.2,v)):y*(1-smooth(w+2,w+26,v)))
  }
  // Whether a rider at v from the middle is on the ramp (and so is thrown
  // off the lip, whatever the run's pitch does around it).
  const on=(v,w)=>v<edge(w)+1.6
  return {d,h,speed,ramp,from,to,knuckle,bottom,shape,rise,on}
}
// The beginner drag lift: a straight line up the last stretch of the easy
// run and the home run, on the left, its track (sheave side, `at`+.9) at
// least eight metres outside the piste edge.
export const towSheave=.9
export function towLine(route,length,center,half,finishLift=false){
  if(!finishLift&&route!==0&&route!==4)return null
  const d0=length-205,d1=length-28,edge=d=>center(d)-half(d)
  let xa=edge(d0)-10,xb=edge(d1)-10,push=0
  const at=d=>xa+(xb-xa)*(d-d0)/(d1-d0)
  for(let d=d0;d<=d1;d+=2)push=Math.max(push,at(d)-(edge(d)-9))
  xa-=push;xb-=push
  return {d0,d1,at}
}
// Beyond this, measured from the piste edge, no rider ever stands: the side
// bound in physics.js is 3.45 m; the groomer keeps another 0.75 m clear.
export const reach=3.45+.75
// The tow track is groomed into the bank: one smooth climb from the bottom
// wheel to the top, a gentle start and finish and a steady middle between
// 15 and 40 percent, level across. It is laid over the natural snow only
// outside `reach`, so the piste and the band beside it keep every height.
export function towTrack(line,terrain){
  const {d0,d1,at}=line,xr=d=>at(d)+towSheave,from=d0-40,n=Math.round(d1-d0)+81
  // The bank it is cut into, metre by metre and blurred over some forty metres.
  const blur=(a,r)=>{for(let pass=0;pass<3;pass++){const b=a.slice();for(let i=0;i<n;i++){let s=0,k=0;for(let j=Math.max(0,i-r);j<=Math.min(n-1,i+r);j++){s+=b[j];k++}a[i]=s/k}}return a}
  const bank=blur(Array.from({length:n},(_,i)=>terrain(xr(from+i),from+i)),8)
  // Its climb per metre uphill, held between 11 and 38 percent, eased off
  // at both wheels and smoothed again so the pitch never changes with a jolt.
  const ease=d=>Math.max(smooth(d0-6,d0+16,d)*(1-smooth(d1-16,d1+6,d)),.001)
  const climb=blur(Array.from({length:n},(_,i)=>{const d=from+i,g=i<n-1?bank[i]-bank[i+1]:bank[i-1]-bank[i];return mix(.12,clamp(g,.11,.38),ease(d))}),4)
  // Laid from the bottom up, then set at the height that best fits the bank.
  const lane=new Float64Array(n)
  for(let i=n-2;i>=0;i--)lane[i]=lane[i+1]+climb[i]
  let off=0
  for(let i=0;i<n;i++)off+=bank[i]-lane[i]
  off/=n
  for(let i=0;i<n;i++)lane[i]+=off
  const y=d=>{
    const f=clamp(d-from,0,n-1),i=Math.min(n-2,Math.floor(f))
    return lane[i]+(lane[i+1]-lane[i])*(f-i)+(d<from?climb[0]*(from-d):d>from+n-1?-climb[n-1]*(d-from-n+1):0)
  }
  function lay(x,d,ground,v,w){
    if(v<=w+reach||d<d0-20||d>d1+22)return ground
    // Wider at both ends for the huts and, at the bottom, the queue.
    const pad=Math.max(1-smooth(d0+2,d0+8,d),smooth(d1-8,d1-3,d)),out=-2.6-3.4*pad,u=x-xr(d)
    const k=(1-smooth(1.5,4.1,u))*smooth(out-5,out,u)*smooth(d0-20,d0-7,d)*(1-smooth(d1+9,d1+22,d))*smooth(w+reach,w+reach+1,v)
    return k>0?ground+k*(y(d)-ground):ground
  }
  return {y,lay}
}
