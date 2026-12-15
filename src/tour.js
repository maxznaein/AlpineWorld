// All state belongs to this optional tour. No changes to slope availability or rider saves.
export const chapters = Object.freeze([
  ['First light','Mira, lift operator','The first car is up. Take the valley run and tell me where the sun hits the snow.','free','Finish any free run.', 'Your pencil line catches the first patch of gold. Mira pins it above the ticket window.'],
  ['Blue dye','Nico, course setter','The wind stole my course sketch. Follow the flags and I can draw it again.','race','Finish a timed run with no gate penalties.', 'Nico joins the blue dots on your sketch. The last bend curls like a question mark.'],
  ['Between the bumps','Sol, patroller','Yesterday this slope was smooth. Listen for the quiet space between two bumps.','bumps','Finish a mogul run.', 'Sol shades in the troughs. For the first time, the bumps on the map look three-dimensional.'],
  ['A second in the sky','June, photographer','I need a shot of the ridge from above the lip. One little hop will do.','park','Land a clean jump and finish a park run.', 'June catches the far ridge reflected in your goggles and tapes the print into the margin.'],
  ['The long way home','Mira, lift operator','Two lines drop from this station. Where do they meet?','free','Finish two different runs in free mode.', 'The two lines meet by a shuttered café. You add a tiny cup to the map.'],
  ['Last chair','Nico, course setter','One blank corner left. Draw in the race course before the last chair leaves.','race','Finish a timed run with no gate penalties.', 'Six peaks, one hand-drawn map. Back at Vento, Mira unfolds it for a family catching the first lift.']
].map(([title,who,line,mode,goal,ending])=>Object.freeze({title,who,line,mode,goal,ending})))

export function createTour(peaks, storage) {
  if (!Array.isArray(peaks) || peaks.length !== chapters.length ||
      peaks.some(p=>!p || typeof p.id!=='string' || !p.id.trim() || typeof p.name!=='string' || !p.name.trim()) ||
      new Set(peaks.map(p=>p.id)).size !== peaks.length || peaks[0].name.trim().toLowerCase()!=='vento')
    throw new TypeError('Provide six unique mountains with Vento first')
  const route = peaks.map((p,i)=>Object.freeze({...chapters[i],peakId:p.id,name:p.name}))
  const key = 'alpineworld.tour.v1.'+JSON.stringify(route.map(p=>p.peakId))
  let index=0, runs=new Set(), active=null, saved=true
  try {
    const raw=storage.getItem(key)
    if (raw!=null) {
      const s=JSON.parse(raw)
      if(!Number.isInteger(s.index) || s.index<0 || s.index>6 || !Array.isArray(s.runs) ||
        s.runs.length>(s.index===4?1:0) || s.runs.some(id=>typeof id!=='string'||!id.trim())) throw Error()
      index=s.index
      runs=new Set(s.runs)
    }
  } catch { saved=false }
  function save(){
    try { storage.setItem(key,JSON.stringify({index,runs:[...runs]})); saved=true }
    catch { saved=false }
  }
  function view(){
    return {index,current:route[index]??null,completed:route.slice(0,index),runs:[...runs],saved}
  }
  // Call only from the story launch action. Keep the returned handle with this race.
  function begin({peakId,runId,mode}){
    active=null
    const c=route[index]
    if(!c || c.peakId!==peakId || mode!==c.mode || typeof runId!=='string'||!runId.trim()) return null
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
    if(c.mode==='park' && !(Number.isInteger(result.landedJumps)&&result.landedJumps>0))
      return {status:'retry',hint:'Land a clean jump before the finish.'}
    if(index===4){
      if(runs.has(handle.runId)) return {status:'repeat',hint:'Choose another run on this mountain.'}
      runs.add(handle.runId)
      if(runs.size<2){save();return {status:'partial',hint:'One more route to map.'}}
    }
    index++
    runs.clear()
    save()
    return {status:index===route.length?'complete':'advanced',ending:c.ending}
  }
  return {view,begin,finish,cancel(){active=null},save}
}
