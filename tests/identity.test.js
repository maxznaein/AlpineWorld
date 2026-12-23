// Run identity (identity.js): every one of the 45 runs has a signature shape
// you can measure, three named sections, and the colour its steepness earns
// (European marking). The park keeps the line 2.9 built.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeCourse,mountains,reach} from '../src/trails.js'
import {modes} from '../src/config.js'
import {runOf,levelOf,levelFor,levels,limits,steepness,sectionAt,sectionCue,from,zoneEnd,maxHeading} from '../src/identity.js'

const deg=Math.PI/180
const every=f=>{for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++)f(n,r)}
const free=new Map()
const course=(n,r)=>{const k=n+'-'+r;if(!free.has(k))free.set(k,makeCourse(n,r,{},'free'));return free.get(k)}
const heading=(c,d)=>Math.atan((c.center(d+1)-c.center(d-1))/2)
// The longest stretch (metres) of the signature zone where `ok(d)` holds.
function longest(c,ok){
  let run=0,best=0
  for(let d=from;d<=c.length-90;d++){run=ok(d)?run+1:0;best=Math.max(best,run)}
  return best
}
const rise=(c,d,s,out)=>{const x=c.center(d)+s*c.half(d);return c.heightAt(x+s*out,d)-c.heightAt(x,d)}

test('every run has a signature, a grade and three named sections',()=>{
  every((n,r)=>{
    const run=runOf(n,r),c=course(n,r),l=levelOf(n,r)
    assert.ok(run&&run.shape&&levels[run.level],`${n}-${r}`)
    assert.equal(l.level,run.level)
    assert.equal(l.itinerary,r===3,'route 3 is the itinerary')
    for(const k of ['color','paint','label'])assert.equal(l[k],levels[run.level][k])
    assert.equal(c.level,l.level);assert.equal(c.itinerary,l.itinerary);assert.equal(c.line,2)
    assert.equal(c.identity.shape,run.shape)
    assert.equal(c.sections.length,3,c.name)
    c.sections.forEach((s,i)=>{
      assert.ok(s.name&&typeof s.name==='string')
      assert.ok(s.d>110&&s.d<c.length-90,`${c.name} ${s.name} at ${s.d}`)
      if(i)assert.ok(s.d>c.sections[i-1].d+20,`${c.name}: sections in order`)
    })
    // The park keeps its 2.9 piste, but its features and halfpipe are new (park.js),
    // so its records start a new line too; the 2.9 ones are kept as the earlier line.
    assert.equal(makeCourse(n,r,{},'park').line,2,'the park is a new line')
  })
  // On one mountain all five shapes differ; a shape on two mountains is built differently.
  const seen=new Map()
  for(let n=0;n<mountains.length;n++){
    assert.equal(new Set([0,1,2,3,4].map(r=>runOf(n,r).shape)).size,5,mountains[n].name)
    for(let r=0;r<5;r++){
      const run=runOf(n,r),key=JSON.stringify(run.f)
      for(const other of seen.get(run.shape)||[])assert.notEqual(key,other,run.shape+' twice alike')
      seen.set(run.shape,[...(seen.get(run.shape)||[]),key])
    }
  }
  // Home runs and nursery slopes green; the blacks black; one itinerary per mountain.
  every((n,r)=>{
    const want=r===4?['green']:r===3?['itinerary']:r===2?['black']:r===1?['red','blue']:['green','blue']
    assert.ok(want.includes(levelOf(n,r).level),`${n}-${r} ${levelOf(n,r).level}`)
  })
})

test('each run is the colour its own steepness earns (European: green to 15%, blue to 25%, red to 40%, black beyond)',()=>{
  every((n,r)=>{
    const c=course(n,r),s=steepness(c),l=levelOf(n,r)
    if(l.itinerary){
      // Its own marking at any steepness, but steep, narrow somewhere and never groomed.
      assert.ok(s.steep>limits.red,`${c.name}: an itinerary is steep (${(100*s.steep).toFixed(1)}%)`)
      assert.ok(s.narrow<=7.05,`${c.name}: narrows to ${s.narrow.toFixed(1)} m`)
      assert.ok(c.wild)
    }else assert.equal(levelFor(s.steep),l.level,`${c.name}: steepest 60 m ${(100*s.steep).toFixed(1)}%`)
    // A green is gentle everywhere a beginner rides it, start and finish too.
    if(l.level==='green')assert.ok(steepness(c,100,15).steep<=limits.green,c.name+' finish')
  })
})

test('the signature of every run can be measured on it',()=>{
  const by=shape=>{const out=[];every((n,r)=>{if(runOf(n,r).shape===shape)out.push(course(n,r))});assert.ok(out.length,shape);return out}
  const both=(c,d,out,h)=>rise(c,d,-1,out)>=h&&rise(c,d,1,out)>=h
  // Couloirs and the chute: rock walls at least 6 m high either side, close by, for 150 m and more.
  for(const c of [...by('couloir'),...by('chute')])assert.ok(longest(c,d=>both(c,d,13.5,6)&&c.half(d)<=7.6)>=150,c.name+' walls')
  // A snow corridor between cut walls 4 m high and more, for 300 m.
  for(const c of by('snow corridor'))assert.ok(longest(c,d=>both(c,d,9.5,4))>=300,c.name)
  // Headwalls, faces, ledges and stepped icefalls: a steepest 60 m of 50% (26.6 degrees) or more.
  for(const shape of ['headwall','chute','schuss','ledge','icefall','cornice gap'])for(const c of by(shape))assert.ok(steepness(c).steep>=.5,c.name+' '+steepness(c).steep)
  // Bowls open out to well over half again as wide as the run.
  for(const c of by('bowl'))assert.ok(Math.max(...Array.from({length:c.length},(_,d)=>c.half(d)))>=1.8*runOf(c.mountain,c.route).half,c.name)
  // A lake: 150 m and more with the floor within 3 degrees of level.
  for(const c of [...by('lake'),...by('lake road')])assert.ok(longest(c,d=>Math.abs(c.middle(d-10)-c.middle(d+10))/20<Math.tan(3*deg))>=150,c.name)
  // A traverse runs at 12 degrees or more across the hill for 250 m.
  for(const c of by('traverse'))assert.ok(longest(c,d=>Math.abs(heading(c,d))>=12*deg)>=250,c.name)
  // A schuss: 300 m and more within 4 degrees of the fall line.
  for(const c of [...by('schuss'),...by('boulevard'),...by('avalanche path')])assert.ok(longest(c,d=>Math.abs(heading(c,d))<4*deg)>=300,c.name)
  // A ridge or a spur falls away 4 m and more on both sides; a ledge or a road cut on one.
  for(const c of [...by('ridge'),...by('spur')])assert.ok(longest(c,d=>rise(c,d,-1,18)<=-4&&rise(c,d,1,18)<=-4)>=200,c.name)
  for(const c of [...by('ledge'),...by('road'),...by('wind ridge')])assert.ok(longest(c,d=>rise(c,d,1,18)<=-4)>=250,c.name)
  // A sidehill leans across the whole piste, one in ten and more.
  for(const c of by('sidehill'))assert.ok(longest(c,d=>{const x=c.center(d),w=c.half(d)*.8;return Math.abs(c.heightAt(x-w,d)-c.heightAt(x+w,d))/(2*w)>=.1})>=600,c.name)
  // Zigzags: six legs and more at 25 degrees across the hill, turning one way then the other.
  for(const c of by('zigzags')){
    let flips=0,last=0
    for(let d=from;d<c.length-90;d++){const h=heading(c,d);if(Math.abs(h)>=25*deg&&Math.sign(h)!==last){flips++;last=Math.sign(h)}}
    assert.ok(flips>=6,c.name+' '+flips)
  }
  // Doglegs: two sharp turns, each from the fall line to 25 degrees and more within 80 m.
  for(const c of by('doglegs')){
    let turns=0
    for(let d=from;d<c.length-170;d+=4)if(Math.abs(heading(c,d))<5*deg&&Math.abs(heading(c,d+80))>=25*deg){turns++;d+=150}
    assert.ok(turns>=2,c.name+' '+turns)
  }
  // Rollers: six and more crests in a row, about 60 m apart.
  for(const c of by('rollers')){
    const crest=[]
    for(let d=from+2;d<c.length-90;d++){const f=x=>c.middle(x)+x*c.grade;if(f(d)>f(d-2)&&f(d)>=f(d+2)){crest.push(d);d+=20}}
    let row=1,best=1
    for(let i=1;i<crest.length;i++){const gap=crest[i]-crest[i-1];row=gap>45&&gap<75?row+1:1;best=Math.max(best,row)}
    assert.ok(best>=6,c.name+' '+best)
  }
  // Benches and steps: three flats (under 60% of the run's mean) each followed by a pitch.
  for(const shape of ['icefall','benches','terraces'])for(const c of by(shape)){
    if(levelOf(c.mountain,c.route).level==='green')continue
    let benches=0,flat=false
    const mean=steepness(c).mean
    for(let d=from;d<c.length-120;d+=5){const g=(c.middle(d)-c.middle(d+30))/30;if(!flat&&g<.6*mean)flat=true;else if(flat&&g>1.1*mean){benches++;flat=false}}
    assert.ok(benches>=3,c.name+' '+benches)
  }
})

test('on each mountain the twelve runs (the five and the seven solo runs) are told apart by their numbers alone',()=>{
  const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(p*(s.length-1))]}
  const print=c=>{
    const half=[],pitch=[],head=[]
    for(let d=from;d<c.length-90;d+=3){half.push(c.half(d));pitch.push((c.middle(d-15)-c.middle(d+15))/30);head.push(Math.abs(heading(c,d)))}
    const walls=[];for(let d=from;d<c.length-90;d+=9)walls.push(Math.min(rise(c,d,-1,13.5),rise(c,d,1,13.5)))
    // Widths in metres over 4, gradients in percent over 6, headings in degrees over 6, walls in metres over 4.
    return [pct(half,.1)/4,pct(half,.5)/4,pct(half,.9)/4,pct(pitch,.1)*100/6,pct(pitch,.5)*100/6,pct(pitch,.9)*100/6,pct(head,.5)/deg/6,pct(head,.9)/deg/6,pct(walls,.5)/4,pct(walls,.9)/4]
  }
  for(let n=0;n<mountains.length;n++){
    const courses=mountains[n].all.map((_,r)=>course(n,r)),p=courses.map(print)
    assert.equal(p.length,12)
    // For append-only trails the location of traverses matters as well
    // as their overall distribution. Six normalized plan-view stations
    // capture that order; the original seven keep the original metric.
    const plan=courses.map(c=>[.15,.30,.45,.60,.75,.90].map(t=>(c.center(t*c.length)-c.center(0))/22))
    for(let a=0;a<p.length;a++)for(let b=a+1;b<p.length;b++){
      const appended=b>=7
      const extent=appended?(courses[a].distance-courses[b].distance)/400:0
      const along=appended?plan[a].map((v,i)=>v-plan[b][i]):[]
      const dist=Math.hypot(...p[a].map((v,i)=>v-p[b][i]),extent,...along)
      assert.ok(dist>=1.2,`${mountains[n].name}: ${course(n,a).name} and ${course(n,b).name} are ${dist.toFixed(2)} apart`)
    }
  }
})

test('the start area is the mountain\'s own and the park keeps the 2.9 line exactly',()=>{
  // The arch, the trail board and the summit gondola's top station stand where they did.
  every((n,r)=>{
    const c=course(n,r),p=makeCourse(n,r,{},'park')
    for(let d=-10;d<=55;d+=2.5)for(const k of ['center','half','middle'])assert.equal(c[k](d),p[k](d),`${c.name} ${k} at ${d}`)
  })
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/park-line.json',import.meta.url)))
  assert.equal(fixture.courses.length,45)
  for(const {n,r,points} of fixture.courses){
    const c=makeCourse(n,r,{},'park')
    points.forEach(([x,w,y],i)=>{const d=c.length*i/20;assert.deepEqual([c.center(d),c.half(d),c.middle(d)],[x,w,y],`park ${n}-${r} at ${d}`)})
  }
})

test('every line stays inside what the physics and the online service accept',()=>{
  for(const tuning of [{},{bends:135},{bends:135,pitch:125},{pitch:80}])for(const mode of Object.keys(modes))every((n,r)=>{
    const c=makeCourse(n,r,tuning,mode)
    let head=0,wide=0
    for(let d=-20;d<c.length+40;d+=3){head=Math.max(head,Math.abs(heading(c,d)));wide=Math.max(wide,Math.abs(c.center(d))+c.half(d)+reach)}
    // The steering aid aims within 62 degrees of the fall line; validPose takes |x| < 120.
    assert.ok(head<=maxHeading+.01,`${mode} ${n}-${r} heading ${(head/deg).toFixed(1)}`)
    assert.ok(wide<116,`${mode} ${n}-${r} reaches ${wide.toFixed(1)} m across`)
    assert.ok(Number.isFinite(c.drop)&&c.drop>40&&c.drop<1500)
  })
  // Bends a rider can hold: no turn on the centre line tighter than 30 m.
  every((n,r)=>{
    const c=course(n,r)
    for(let d=from;d<zoneEnd(r,c.length);d+=2){
      const k=Math.abs(c.center(d-6)-2*c.center(d)+c.center(d+6))/36,slope=(c.center(d+1)-c.center(d-1))/2
      assert.ok(k<1e-9||Math.pow(1+slope*slope,1.5)/k>=30,`${c.name} bends at ${d}`)
    }
  })
})

test('the same run is built the same every time',()=>{
  for(const [n,r,mode] of [[0,3,'free'],[6,4,'race'],[8,2,'downhill'],[3,1,'cross']]){
    const a=makeCourse(n,r,{},mode),b=makeCourse(n,r,{},mode)
    assert.deepEqual(a.sections,b.sections);assert.deepEqual(a.identity,b.identity)
    for(let d=0;d<a.length;d+=7.3)for(const x of [-30,-9,0,4,22])assert.equal(a.heightAt(a.center(d)+x,d),b.heightAt(b.center(d)+x,d))
  }
})

test('entering a section names it once, beside the run name and in #notify, never in a cut scene or a lesson',()=>{
  const c=course(0,3),said=[],mark={textContent:''},h={surface:{querySelector:()=>mark}},r={d:0,ended:false}
  const say=(t,l,s)=>said.push([t,l,s])
  assert.equal(sectionAt(c,0),-1)
  for(let d=0;d<c.length;d+=5){r.d=d;sectionCue(c,r,h,false,say)}
  assert.deepEqual(said.map(s=>s[0]),c.sections.map(s=>'Canalone · '+s.name))
  assert.equal(mark.textContent,'· '+c.sections[2].name)
  // Back up the hill (a walk to a lost ski) and down again: not said twice.
  r.d=c.sections[1].d-30;sectionCue(c,r,h,false,say);r.d=c.sections[2].d+5;sectionCue(c,r,h,false,say)
  assert.equal(said.length,3)
  const quiet=[],h2={}
  for(let d=0;d<c.length;d+=5){r.d=d;sectionCue(c,r,h2,true,(...a)=>quiet.push(a))}
  assert.equal(quiet.length,0)
  assert.equal(sectionAt(c,c.sections[1].d),1)
})
