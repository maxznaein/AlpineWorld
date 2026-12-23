import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {expansion2} from '../src/expansion-2.js'
import {isNewMountain,makeCourse,mountains,runCount,soloRun} from '../src/trails.js'
import {peakCount,routeCount,validCourse,defaults} from '../src/config.js'
import {levelOf,limits,runOf} from '../src/identity.js'
import {liftFor} from '../src/lifts.js'
import {dragLine} from '../src/chairlift.js'
import {propsOf,sceneryPlan} from '../src/scenery.js'
import {contact,shape} from '../src/solids.js'
import {recordKey} from '../src/save.js'
import {readRun,runCode} from '../src/share-code.js'

const prefix=['vento','arolla','kestrel','asahi','lumiere','boreal','tasman','cairn','condor','vambril','thimbrake','purliven']
const select=(n,r,mode='free')=>makeCourse(n,r,{},mode)
const rows=()=>mountains.slice(12,14).flatMap((m,i)=>m.all.slice(0,7).map((_,r)=>[12+i,r,m]))

// Sample actual snow in world X/Z, not nominal row.grade or d-axis distance.
// Linear interpolation finds exactly 60 horizontal m from each half-metre start.
function maxGrade(c){
  const n=c.length*2,s=new Float64Array(n+1),y=new Float64Array(n+1)
  let x0=c.center(0),peak=0,rapid=0
  for(let i=0;i<=n;i++){
    const d=i/2,x=c.center(d)
    y[i]=c.heightAt(x,d)
    if(i>0)s[i]=s[i-1]+Math.hypot(.5,x-x0)
    x0=x
    if(i>=12)rapid=Math.max(rapid,(y[i-12]-y[i])/(s[i]-s[i-12]))
  }
  for(let i=0,j=1;s[n]-s[i]>=60&&i<n;i++){
    const end=s[i]+60
    while(s[j]<end)j++
    const t=(end-s[j-1])/(s[j]-s[j-1])
    peak=Math.max(peak,(y[i]-y[j-1]-(y[j]-y[j-1])*t)/60)
  }
  return {peak,rapid}
}

test('second expansion appends the new resorts without expanding shared rooms or changing legacy IDs',()=>{
  assert.deepEqual(mountains.slice(0,12).map(m=>m.id),prefix)
  assert.deepEqual(mountains.slice(12).map(m=>m.id),expansion2.map(e=>e.mountain.id))
  assert.deepEqual(mountains.slice(12,14).map(m=>m.id),['isvel','karnvoss'])
  assert.equal(new Set(mountains.map(m=>m.id)).size,mountains.length)
  assert.deepEqual([peakCount,routeCount],[9,5])
  assert.equal(validCourse('8-4'),true)
  assert.equal(isNewMountain(11),false)
  for(const [n,r,m] of rows()){
    const c=select(n,r)
    assert.ok(isNewMountain(n)&&soloRun(r,n))
    assert.equal(validCourse(n+'-'+r),false)
    assert.equal(runCount(n),12)
    assert.equal(c.identity.shape,runOf(n,r).shape)
    assert.ok(c.length>=1500&&c.distance<=4000)
    const decoded=readRun(runCode(n,r,defaults(m)))
    assert.deepEqual([decoded.n,decoded.r],[n,r])
    assert.match(recordKey(c,'free',{board:false,prefs:{assist:false}}),new RegExp('^best[.]'+m.id+'[.]'+r+'[.]free[.]'))
    assert.equal(c.sections.length,3)
  }
})

test('Isvel and Karnvoss earn their Free Ride signs with margin; there are no hidden 60 m start or finish exceptions',()=>{
  for(const [n,r] of rows()){
    const label=levelOf(n,r).level
    for(const mode of ['free','race','slalom','downhill','cross','bumps','glade']){
      const c=select(n,r,mode),{peak,rapid}=maxGrade(c),at=c.name+' '+mode
      if(mode==='free'){
        assert.equal(c.level,label,at)
        if(label==='green'||label==='blue'){
          // Through every 6m (outside explicit event disciplines) no
          // start lip, cliff or abrupt pitch hides behind a 60m average.
          assert.ok(rapid<=limits[label]+.025,at+' 6m value '+rapid)
          for(let d=0;d+8<=c.length;d++)
            assert.ok(c.heightAt(c.center(d+8),d+8)<=c.heightAt(c.center(d),d)+.065,at+' abrupt uphill crest at '+d)
          // A 1.64m eye above the center line can see a 40cm piste cue
          // at least 25m ahead even on the strongest crest.
          for(let d=0;d+25<=c.length;d+=2){
            const x1=c.center(d),x2=c.center(d+25)
            const y1=c.heightAt(x1,d)+1.64,y2=c.heightAt(x2,d+25)+.40
            for(let j=1;j<25;j++){
              const u=j/25,x=x1+(x2-x1)*u
              assert.ok(c.heightAt(x,d+j)<y1+(y2-y1)*u,at+' blind sightline at '+d)
            }
          }
        }
      }
      if(limits[label])assert.ok(peak<=limits[label],at+' steepest 60m = '+peak)
    }
  }
})

test('every new N1a Free Ski piste has a real finish tow, clear piste and grounded signature refuge',()=>{
  const all=new Set()
  for(const [n,r] of rows()){
    const c=select(n,r),l=dragLine(c),plan=sceneryPlan(c),rockAndTrees=propsOf(c,plan).filter(p=>p.kind==='tree'||p.kind==='rock')
    assert.ok(l&&l===c.tow&&l.d1===c.length-28&&l.d1-l.d0>=120,c.name)
    assert.ok(['button','tbar'].includes(liftFor(c)))
    for(let d=l.d0;d<=l.d1;d+=2)assert.ok(c.center(d)-c.half(d)-l.at(d)>7.95,c.name+' finish tow crossed piste')
    const h=plan.sections.flatMap(q=>q.chalets).find(p=>p.landmark===c.m.id)
    assert.ok(h&&h.piers.length>=4,c.name+' missing landmark')
    for(const p of rockAndTrees)if(p.d>=0&&p.d<=c.length){
      const o=shape(p)
      if(Math.abs(p.x-c.center(p.d))-o.R>c.half(p.d)+3)continue
      for(let d=Math.max(0,p.d-o.R);d<=Math.min(c.length,p.d+o.R);d+=.25){
        const x=c.center(d),w=c.half(d),near=Math.max(x-w,Math.min(x+w,p.x))
        assert.ok(!contact(o,near,d,0),c.name+' '+p.kind+' '+d+' on snow inside piste edge')
      }
    }
    // Broad projected radius through the user-authored core, not device steering.
    for(let d=112;d<c.length-100;d+=2){
      const acc=Math.abs(c.center(d-6)-2*c.center(d)+c.center(d+6))/36
      const dx=(c.center(d+1)-c.center(d-1))/2
      assert.ok(acc<1e-9||(1+dx*dx)**1.5/acc>=30,c.name+' sharp turn at '+d)
    }
    all.add(c.m.id)
  }
  for(const id of all){
    const bytes=readFileSync(new URL('../public/assets/'+id+'.webp',import.meta.url))
    assert.equal(bytes.toString('ascii',0,4),'RIFF')
    assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X')
    assert.ok(bytes[20]&16)
    assert.deepEqual([bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1],[2048,768])
  }
})
