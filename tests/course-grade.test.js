// The colour shown in a run is the one the course being ridden earns (its
// mode and Studio tuning included); the lists keep the run's own. The Snow
// park is signed as a park and names its own parts, not the run's sections.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {modes} from '../src/config.js'
import {levelOf,levelOn,levelFor,levels,steepness,sectionCue,parkSign} from '../src/identity.js'
import {poleColor,runCard,cardText} from '../src/signage.js'

const every=f=>{for(let n=0;n<mountains.length;n++)for(let r=0;r<5;r++)f(n,r)}

test('in the run, every mode and tuning shows the colour its own steepness earns',()=>{
  for(const t of [{},{pitch:125},{pitch:80}])for(const mode of Object.keys(modes)){
    if(mode==='park')continue
    const wrong=[]
    every((n,r)=>{
      const c=makeCourse(n,r,t,mode),own=levelOf(n,r),l=levelOn(c)
      const want=own.itinerary?'itinerary':levelFor(steepness(c).steep)
      if(l.level!==want||c.level!==want)wrong.push(`${n}-${r} ${l.level}/${want}`)
      assert.equal(l.color,levels[l.level].color);assert.equal(poleColor(c),levels[l.level].paint)
      // Said in plain words when it is not the run's own colour.
      assert.equal(!!l.note,l.level!==own.level,c.name+' '+mode)
    })
    assert.deepEqual(wrong,[],JSON.stringify(t)+' '+mode)
  }
})

test('a Moguls, a Downhill and a Studio run say why their colour is not the usual one',()=>{
  const bumps=makeCourse(0,0,{},'bumps')
  assert.equal(levelOf(0,0).level,'green','the lists keep Suncrest green')
  assert.equal(levelOn(bumps).level,'red')
  assert.equal(levelOn(bumps).note,"Moguls line: steeper than the run's usual green")
  assert.ok(runCard(bumps).includes('--paint:'+levels.red.color)&&runCard(bumps).includes("<small>Moguls line: steeper than the run's usual green</small>"))
  assert.equal(cardText(bumps),"Run 1, Suncrest. Vento, Intermediate. Moguls line: steeper than the run's usual green.")
  assert.equal(levelOn(makeCourse(0,1,{},'downhill')).note,"Downhill line: steeper than the run's usual red")
  assert.equal(levelOn(makeCourse(1,0,{pitch:125},'race')).note,"Studio piste: steeper than the run's usual blue")
  assert.equal(levelOn(makeCourse(2,2,{pitch:80},'race')).note,"Studio piste: gentler than the run's usual black")
  // The usual colour: nothing to say.
  const plain=makeCourse(0,0,{},'race')
  assert.equal(levelOn(plain).note,'');assert.ok(!runCard(plain).includes('usual'))
  assert.equal(cardText(plain),'Run 1, Suncrest. Vento, Very easy.')
})

test('the Snow park is signed as a park, and its sections are its own parts where park.js put them',()=>{
  const signature=new Set()
  every((n,r)=>makeCourse(n,r,{},'free').sections.forEach(s=>signature.add(s.name)))
  every((n,r)=>{
    const c=makeCourse(n,r,{},'park'),l=levelOn(c),p=c.layout.pipe
    assert.equal(l.level,'park');assert.equal(l.label,'Snow park');assert.equal(poleColor(c),parkSign.paint)
    assert.ok(runCard(c).includes('Snow park')&&!runCard(c).includes('usual'))
    assert.deepEqual(c.sections.map(s=>s.name),['Park lines','Halfpipe','Big Air'],c.name)
    assert.ok(c.sections.every(s=>!signature.has(s.name)))
    const [lines,pipe,air]=c.sections.map(s=>s.d)
    assert.ok(lines<=c.layout.items[0].from,'the lines are named at their boards')
    assert.ok(pipe>c.layout.linesEnd&&pipe<=p.d0,'the halfpipe is named before its drop-in')
    assert.ok(air>=p.d1&&air<c.kicker.d,'the big air after the pipe, before its lip')
    // No toast fires inside the pipe but its own.
    for(const s of c.sections)assert.ok(s.name==='Halfpipe'||s.d<p.d0||s.d>p.d1,c.name+' '+s.name)
  })
  // Without the big kicker (studio jumps off) there is no big air to name.
  assert.deepEqual(makeCourse(1,1,{jumps:0},'park').sections.map(s=>s.name),['Park lines','Halfpipe'])
  // And the HUD says them, once each.
  const c=makeCourse(1,1,{},'park'),said=[],h={},r={d:0,ended:false}
  for(let d=0;d<c.length;d+=5){r.d=d;sectionCue(c,r,h,false,t=>said.push(t))}
  assert.deepEqual(said,['Blue Ice · Park lines','Blue Ice · Halfpipe','Blue Ice · Big Air'])
})
