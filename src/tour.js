// All state belongs to this optional tour. No changes to slope availability or rider saves.
// [title, who, line, mode, goal, ending, peak index, extra need]
// need.routes: distinct runs on that peak; need.route: one named run; need.jumps: clean landings in one run.
const acts = ['Winter atlas','Storm season','The long traverse']
export const chapters = Object.freeze([
  ['First light','Mira, lift operator','The first car is up. Take the valley run and tell me where the sun hits the snow.','free','Finish any free run.', 'Your pencil line catches the first patch of gold. Mira pins it above the ticket window.',0],
  ['Blue dye','Nico, course setter','The wind stole my course sketch. Follow the flags and I can draw it again.','race','Finish a timed run with no gate penalties.', 'Nico joins the blue dots on your sketch. The last bend curls like a question mark.',1],
  ['Between the bumps','Sol, patroller','Yesterday this slope was smooth. Listen for the quiet space between two bumps.','bumps','Finish a mogul run.', 'Sol shades in the troughs. For the first time, the bumps on the map look three-dimensional.',2],
  ['A second in the sky','June, photographer','I need a shot of the ridge from above the lip. One little hop will do.','park','Land a clean jump and finish a park run.', 'June catches the far ridge reflected in your goggles and tapes the print into the margin.',3],
  ['The long way home','Mira, lift operator','Two lines drop from this station. Where do they meet?','free','Finish two different runs in free mode.', 'The two lines meet by a shuttered café. You add a tiny cup to the map.',4,{routes:2}],
  ['Last chair','Nico, course setter','One blank corner left. Draw in the race course before the last chair leaves.','race','Finish a timed run with no gate penalties.', 'Six peaks, one hand-drawn map. Back at Vento, Mira unfolds it for a family catching the first lift.',5],
  ['Front line','Mira, lift operator','A storm front is due by noon. Run La Rocca through the flags before the cloud swallows the top station.','race','Finish La Rocca in a timed run with no gate penalties.','The first flakes arrive as you cross the line. Mira closes the top station behind you and stamps the date in red.',0,{route:2}],
  ['Three frames','June, photographer','One jump is a snapshot. Three is a story. Give me three clean landings in a single run.','park','Land three clean jumps in one park run.','June lays the three prints side by side. In the last one you are grinning.',1,{jumps:3}],
  ['Fresh moguls','Sol, patroller','The new snow built bumps overnight on two runs. Check both before the families arrive.','bumps','Finish two different mogul runs.','Sol ropes off the deepest trough and lets the rest open on schedule.',2,{routes:2}],
  ['Ridge light','Akira, snowcat driver','I groomed Asahi\'s longest run at dawn. Tell me if the corduroy holds after the wind.','free','Finish the third Asahi run in free mode.','Akira listens to your notes and draws a small sun in the corner of the grooming log.',3,{route:2}],
  ['Clockwork','Nico, course setter','Lumière\'s middle course is set tighter than any before. No penalties, no excuses.','race','Finish the second Lumière run with no gate penalties.','Nico clicks his stopwatch shut. "Again tomorrow," he says, but he is smiling.',4,{route:1}],
  ['After the storm','June, photographer','The storm left drifts like waves at Boreal. Two clean landings and I have my cover shot.','park','Land two clean jumps in one park run.','The cover shot goes up in the lodge. Under it, someone has pencilled your name.',5,{jumps:2}],
  ['Every line at Vento','Mira, lift operator','The atlas has blanks again. Ride all three Vento runs so the map is whole.','free','Finish all three Vento runs in free mode.','Vento is complete, every bend inked. Mira frames the first page.',0,{routes:3}],
  ['Flags on every face','Nico, course setter','Arolla hosts the championship next week. Test every course clean.','race','Finish all three Arolla runs with no gate penalties.','Nico signs off the courses. The race committee adds your initials to the setter list.',1,{routes:3}],
  ['The whole field','Sol, patroller','Every Kestrel run grows bumps now. Ski them all so I can mark the safe lines.','bumps','Finish all three Kestrel runs in mogul mode.','Sol paints three green arrows on the patrol board.',2,{routes:3}],
  ['Park tour','June, photographer','I want a landing on every Asahi run for the season book.','park','Land a clean jump and finish all three Asahi runs in park mode.','The season book has a full chapter now, and the last page is a picture of you.',3,{routes:3}],
  ['Lantern night','Akira, snowcat driver','Lumière lights its lanterns tonight. Ride all three runs so I know the tracks are safe.','free','Finish all three Lumière runs in free mode.','The lanterns glow along every run. Akira honks twice from the cat as you pass.',4,{routes:3}],
  ['The grand traverse','Everyone','The whole valley is watching. Race every Boreal course clean and the atlas is finished.','race','Finish all three Boreal runs with no gate penalties.','Eighteen runs, six peaks, one map. The whole crew signs the back cover, and Mira hangs it where the first lift begins.',5,{routes:3}]
].map(([title,who,line,mode,goal,ending,peak,need={}],i)=>Object.freeze({title,who,line,mode,goal,ending,peak,act:acts[Math.floor(i/6)],routes:need.routes||1,route:need.route,jumps:need.jumps||(mode==='park'?1:0)})))

export function createTour(peaks, storage) {
  if (!Array.isArray(peaks) || peaks.length !== 6 ||
      peaks.some(p=>!p || typeof p.id!=='string' || !p.id.trim() || typeof p.name!=='string' || !p.name.trim()) ||
      new Set(peaks.map(p=>p.id)).size !== peaks.length || peaks[0].name.trim().toLowerCase()!=='vento')
    throw new TypeError('Provide six unique mountains with Vento first')
  const route = chapters.map(c=>Object.freeze({...c,peakId:peaks[c.peak].id,name:peaks[c.peak].name}))
  // Same key as the six-chapter atlas, so earlier saves continue into the new acts.
  const key = 'alpineworld.tour.v1.'+JSON.stringify(peaks.map(p=>p.id))
  let index=0, runs=new Set(), active=null, saved=true
  try {
    const raw=storage.getItem(key)
    if (raw!=null) {
      const s=JSON.parse(raw)
      if(!Number.isInteger(s.index) || s.index<0 || s.index>route.length || !Array.isArray(s.runs) ||
        s.runs.length>=(route[s.index]?.routes??1) || s.runs.some(id=>typeof id!=='string'||!id.trim())) throw Error()
      index=s.index
      runs=new Set(s.runs)
    }
  } catch { saved=false }
  function save(){
    try { storage.setItem(key,JSON.stringify({index,runs:[...runs]})); saved=true }
    catch { saved=false }
  }
  function view(){
    return {index,total:route.length,current:route[index]??null,completed:route.slice(0,index),runs:[...runs],saved}
  }
  // Call only from the story launch action. Keep the returned handle with this race.
  function begin({peakId,runId,mode}){
    active=null
    const c=route[index]
    if(!c || c.peakId!==peakId || mode!==c.mode || typeof runId!=='string'||!runId.trim() ||
      (c.route!=null && runId!==String(c.route))) return null
    const handle=Object.freeze({peakId,runId,mode})
    active=handle
    return handle
  }
  function finish(handle,result){
    if(!active || active!==handle) return {status:'ignored'}
    active=null
    const c=route[index]
    if(result?.finished!==true) return {status:'unfinished'}
    if(c.mode==='race' && result.gatePenalties!==0) return {status:'retry',hint:'Pass every gate.'}
    if(c.jumps && !(Number.isInteger(result.landedJumps)&&result.landedJumps>=c.jumps))
      return {status:'retry',hint:c.jumps>1?`Land ${c.jumps} clean jumps in one run.`:'Land a clean jump before the finish.'}
    if(c.routes>1){
      if(runs.has(handle.runId)) return {status:'repeat',hint:'Choose another run on this mountain.'}
      runs.add(handle.runId)
      const left=c.routes-runs.size
      if(left>0){save();return {status:'partial',hint:left===1?'One more route to map.':`${left} more routes to map.`}}
    }
    index++
    runs.clear()
    save()
    const act=route[index]&&route[index].act!==c.act?route[index].act:null
    return {status:index===route.length?'complete':'advanced',ending:c.ending,act}
  }
  return {view,begin,finish,cancel(){active=null},save}
}
