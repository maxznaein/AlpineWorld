// Local navigation, in metres across (x) and down (d) the mountain. Panorama
// lanes are a resort illustration, not the coordinate system of the physics.
import {tarnholt,lines} from './open-mountain.js'
import {mapSymbolsEnabled,gradeSymbol,trailAttrs,symbolBadge,mapKey} from './map-symbols.js'
import {makePanorama,panoramaSvg,pointOnPiste} from './piste-map.js'
import {dragKind,liftNames} from './lifts.js'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.d)
const dist=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
const tint={green:'#238458',blue:'#337bba',red:'#bb4744',black:'#293844',itinerary:'#ba7c14'}
const norm=(x,d)=>{const l=Math.hypot(x,d);return l>1e-6?{x:x/l,d:d/l}:null}
export function viewBearing(q,yaw=0){
  // Horizontal projection of the camera's local -Z; game downhill is world -Z.
  return q&&norm(-2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y))||{x:Math.sin(yaw),d:Math.cos(yaw)}
}
const nearest=(xs,p)=>xs.reduce((best,x)=>{if(!valid(x.base))return best;const metres=dist(p,x.base);return !best||metres<best.metres?{...x,metres}:best},null)
export function courseLifts(c,chair){
  const out=[],g=c.lift
  if(valid(g?.M))out.push({name:'Gondola',base:g.M})
  if(valid(chair?.nodes?.at(-1)))out.push({name:'Chairlift',base:chair.nodes.at(-1)})
  if(c.tow)out.push({name:liftNames[dragKind(c)],base:{x:c.tow.at(c.tow.d1),d:c.tow.d1}})
  return out
}
function projectTo(line,p){
  let best=null,s=0
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b.x-a.x,dd=b.d-a.d,len=Math.hypot(dx,dd)
    if(!len)continue
    const t=clamp(((p.x-a.x)*dx+(p.d-a.d)*dd)/(len*len)),away=Math.hypot(p.x-a.x-t*dx,p.d-a.d-t*dd)
    if(!best||away<best.away)best={s:s+t*len,away,dir:{x:dx/len,d:dd/len}}
    s+=len
  }
  return best
}
// Optional course.openMountain or mountain.openMountain data contract. Piste
// points run summit to valley in *shared* world metres. Only explicit junctions
// connect pistes; crossing strokes alone never creates a route.
export function readNetwork(data){
  if(!Array.isArray(data?.pistes)||!Array.isArray(data.junctions)||!Array.isArray(data.lifts))return null
  const pistes=data.pistes.filter(p=>p&&p.id!=null&&Array.isArray(p.points)&&p.points.length>=2&&p.points.every(valid)&&p.points.some(v=>dist(v,p.points[0])>.01))
  if(!pistes.length)return null
  const junctions=data.junctions.filter(j=>valid(j)&&j.id!=null),lifts=data.lifts.filter(l=>valid(l?.base))
  const bounds=[Infinity,-Infinity,Infinity,-Infinity]
  function include(p){if(valid(p)){bounds[0]=Math.min(bounds[0],p.x);bounds[1]=Math.max(bounds[1],p.x);bounds[2]=Math.min(bounds[2],p.d);bounds[3]=Math.max(bounds[3],p.d)}}
  for(const p of pistes)p.points.forEach(include)
  for(const j of junctions)include(j)
  for(const l of lifts){include(l.base);include(l.top)}
  if(Array.isArray(data.chartBounds))data.chartBounds.forEach(include)
  const [x0,x1,d0,d1]=bounds,w=Math.max(1,x1-x0),l=Math.max(1,d1-d0),k=Math.min(910/w,510/l)
  // The chart is a schematic: a long, narrow mountain gets a tall sheet, with its own scale across and down.
  const height=l>2*w?950:600,[kx,kd]=height>600?[860/w,870/l]:[k,k]
  return {pistes,junctions,lifts,height,turn:look=>Math.atan2(-look.x*kx,-look.d*kd)*180/Math.PI,project:p=>({x:500-(p.x-(x0+x1)/2)*kx,y:height/2+(p.d-(d0+d1)/2)*kd})}
}
// An open mountain's own list in that shape.
const nets=new Map()
const openNetwork=({map,lines})=>nets.get(map)||nets.set(map,{
  // Firnhallow's skiable blue-ice alley lies well beyond its easternmost piste.
  chartBounds:map.id==='firnhallow'?[{x:-map.wide,d:0},{x:map.wide,d:map.length}]:undefined,
  pistes:lines.map(q=>({id:q.n-1,name:q.name,level:q.level,points:Array.from(q.cx,(x,i)=>({x,d:q.from+i*(q.to-q.from)/(q.count-1)})).filter((_,i)=>i%10===0||i===q.count-1)})),
  junctions:map.junctions.map((j,i)=>({id:i,x:j.x,d:j.d,name:{split:'Fork',join:'Junction',cross:'Crossing'}[j.kind],pistes:j.pistes.map(n=>n-1)})),
  lifts:map.lifts.map(({name,board,to})=>({name,base:{x:board[1],d:board[0]},top:{x:to[1],d:to[0]}}))
}).get(map)
const shares=(j,p)=>j.pistes?.includes(p.id)||p.junctions?.includes(j.id)
const metres=m=>Math.round(m)+' m'
export function networkFix(net,pos,look,active,length=metres){
  let here=null
  for(const p of net.pistes){const q=projectTo(p.points,pos);if(q&&(!here||q.away<here.away-1||(Math.abs(q.away-here.away)<=1&&p.id===active)))here={...q,p}}
  const along=here.dir.x*look.x+here.dir.d*look.d,forward=along>=0?1:-1
  let next=null
  for(const j of net.junctions)if(shares(j,here.p)){
    const delta=(projectTo(here.p.points,j).s-here.s)*forward
    if(delta>=-1&&(!next||delta<next.metres))next={j,metres:Math.max(0,delta)}
  }
  const options=next?net.pistes.filter(p=>p!==here.p&&shares(next.j,p)&&
    // A branch that ends here has no downhill continuation; reverse when looking uphill.
    dist(p.points[forward>0?p.points.length-1:0],next.j)>1).map(p=>p.name||String(p.id)):[]
  return {piste:here.p.name||String(here.p.id),ahead:next?(next.j.name||'Junction')+' · '+length(next.metres)+(options.length?' → '+options.join(' / '):''):here.p.name+' · '+(forward>0?'to the base':'to the top'),
    lift:nearest(net.lifts,pos),map:net.project(pos),arrow:net.turn(look)}
}
function onPaper(ctx,c,p){
  const clampD=d=>clamp(d,0,c.length),d=clampD(p.d)
  // Offset the marker across the piste too. The longitudinal scale follows
  // the painted line's local derivative; valley-facing art reverses X.
  const line=dd=>pointOnPiste(ctx.pan,c.route,clampD(dd)/c.length)
  const a=line(d-1),b=line(d+1),m=line(d),span=clampD(d+1)-clampD(d-1)
  const dx=(b.x-a.x)/span,dy=(b.y-a.y)/span,k=Math.max(.04,Math.hypot(dx,dy))
  const cross=p.x-c.center(d),slope=(c.center(clampD(d+1))-c.center(clampD(d-1)))/span
  return {x:clamp(m.x-cross*k,10,990),y:clamp(m.y,10,590),d,dx,dy,k,slope}
}
function ordinaryFix(ctx,c,p,look){
  const map=onPaper(ctx,c,p),{d,dx,dy,k,slope}=map
  const uphill=look.x*slope+look.d<0
  const section=(uphill?[...(c.sections||[])].reverse():c.sections||[]).find(s=>uphill?s.d<d-1:s.d>d+1)
  const a0=dx*look.d-(look.x-slope*look.d)*k,a1=dy*look.d
  return {piste:c.name,ahead:c.name+' · '+(section?section.name:uphill?'Start':'Lift base'),
    lift:nearest(ctx.lifts,p),map,arrow:Math.atan2(a0,-a1)*180/Math.PI}
}
const stationMark='<g data-nav-base><rect x="-17" y="-17" width="34" height="34" rx="7" fill="#7b480c" stroke="white" stroke-width="4"/><path d="M-10 -6L8 -10M0 -7v6M-7 0H7v7H-7z" fill="none" stroke="#fff3c8" stroke-width="3"/></g>'
const marker='<g data-live-fix><circle r="26" fill="#fff" opacity=".9"/><circle r="18" fill="#075267" stroke="#083845" stroke-width="3"/><path data-live-arrow d="M 0 -33 L 13 -9 L 0 -15 L -13 -9 Z" stroke="#fff" stroke-width="4" fill="#0d596c"/><circle r="5" fill="#fff"/></g>'
// Keep friend marks in the same projection as the rider. Nothing changes in
// the panorama geometry, and the map costs nothing while the phone is shut.
function friendDots(ctx,s){
  return (s.friends||[]).filter(valid).map(p=>{
    const q=ctx.net?ctx.net.project(p):onPaper(ctx,s.c,p)
    return '<circle data-friend-dot cx="'+q.x.toFixed(2)+'" cy="'+q.y.toFixed(2)+'" r="11" fill="#edb54c" stroke="#462d13" stroke-width="4"><title>'+esc(p.name)+'</title></circle>'
  }).join('')
}
// Who waits for help on an open mountain, or where the thing in hand goes (open-missions.js).
const missionMarks=(net,jobs)=>!net||!jobs?'':jobs.marks().map(k=>{
  const p=net.project(k),ink=k.ink||(k.danger?'#d6202a':k.to?'#2f6fd0':k.done?'#9fb0a8':'#f26a1b')
  return '<g data-mission transform="translate('+p.x.toFixed(1)+' '+p.y.toFixed(1)+') scale(2)"><title>'+esc(k.name)+'</title><path d="M0 0v-34" stroke="#223d3c" stroke-width="5"/><path d="M0-36l28 10-28 10z" fill="'+ink+'" stroke="#fff" stroke-width="3"/></g>'
}).join('')
function networkSvg(n,clarity){
  const pt=p=>{const q=n.project(p);return q.x.toFixed(1)+','+q.y.toFixed(1)}
  return '<svg aria-hidden="true" viewBox="0 0 1000 '+n.height+'"><g data-panorama-world><rect width="1000" height="'+n.height+'" fill="#d9e6e3"/>'+
    n.pistes.map(p=>{
      const sym=clarity&&gradeSymbol(p.level),points=p.points.map(pt).join(' ')
      return '<polyline fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="'+(sym?.ink||tint[p.level]||tint.blue)+'" stroke-width="9"'+trailAttrs(sym)+' points="'+points+'"/>'
    }).join('')+
    (clarity?n.pistes.map((p,i)=>{
      const s=gradeSymbol(p.level);if(!s)return ''
      // Place the shape on the real line. Stagger badges to reduce overlap on parallel runs.
      const pos=(p.points.length-1)*([.32,.51,.69][i%3]),j=Math.floor(pos),f=pos-j,a=p.points[j],b=p.points[j+1]
      const q=n.project({x:a.x+(b.x-a.x)*f,d:a.d+(b.d-a.d)*f})
      return '<g transform="translate('+q.x.toFixed(1)+' '+q.y.toFixed(1)+')"><title>'+esc(p.name+' · '+s.label)+'</title>'+symbolBadge(s)+'</g>'
    }).join(''):'')+
    n.lifts.map(l=>{const q=n.project(l.base);return (valid(l.top)?'<polyline fill="none" stroke="#675641" stroke-width="6" stroke-dasharray="9 6" points="'+pt(l.base)+' '+pt(l.top)+'"/>':'')+'<rect x="'+(q.x-8)+'" y="'+(q.y-8)+'" width="16" height="16" fill="#675641"/>'}).join('')+
    n.junctions.map(j=>{const p=n.project(j);return '<circle cx="'+p.x+'" cy="'+p.y+'" r="7" fill="#fff" stroke="#364b58" stroke-width="4"/>'}).join('')+'</g></svg>'
}
const trialInk={gold:'#f2bc4a',silver:'#c7d4d3',bronze:'#d38f64',none:'#fbf6e8'}
export function trialSymbols(net,trials){
  if(!net||!trials)return ''
  return trials.sites.map((s,i)=>{
    const p=net.project(s.start),m=trials.marks[s.id]?.medal||'none'
    return '<g data-trial-sign="'+esc(s.id)+'" transform="translate('+p.x.toFixed(1)+' '+p.y.toFixed(1)+')"><title>'+esc(s.name)+' · '+(m==='none'?'Not yet medalled':m)+'</title><path d="M0 0v-31" stroke="#223d3c" stroke-width="5"/><rect x="-13" y="-40" width="37" height="27" rx="6" fill="'+(trialInk[m]||trialInk.none)+'" stroke="#21443f" stroke-width="3"/><text x="5" y="-20" font-family="sans-serif" font-size="19" font-weight="bold" text-anchor="middle" fill="#183b38">'+(i+1)+'</text></g>'
  }).join('')
}
export function trialGuide(trials,r,clarity=mapSymbolsEnabled(),course={map:tarnholt,lines},jobs=null){
  const net=readNetwork(openNetwork(course)),p=net.project(r)
  const map=networkSvg(net,clarity).replace('</svg>',trialSymbols(net,trials)+missionMarks(net,jobs)+'<circle cx="'+p.x+'" cy="'+p.y+'" r="12" fill="#075267" stroke="white" stroke-width="5"/></svg>')
  return '<p class="sub">Find the numbered poles on the snow. Slow beside one and push off to ride. Your best medals stay here.'+(jobs?' Orange flags are people who need a hand: '+jobs.text()+'.':'')+'</p>'+(clarity?mapKey():'')+'<div class="trial-guide"><div class="trial-chart">'+map+'</div><ol>'+trials.sites.map((s,i)=>{
    const m=trials.marks[s.id]?.medal||'none';return '<li><span class="trial-ordinal">'+(i+1)+'</span><div><strong>'+esc(s.name)+'</strong><small>'+esc(s.piste)+' · '+(m==='none'?'No medal yet':m+' medal')+'</small></div><i class="trial-medal '+esc(m)+'" aria-hidden="true"></i></li>'
  }).join('')+'</ol></div>'
}
function info(ctx,state,length){
  const {c,world,r,onLift}=state,eye=world.camera,cp=eye.position
  // Lifts use a passenger-eye camera (the ski simulation is parked). Drag
  // rides retain a visible skier, unlike the chair and cabin.
  const lifted=(onLift&&world.liftRide==='drag'&&!world.boarding)?world.rider?.root?.position:cp
  const pos=onLift?{x:lifted.x,d:-lifted.z}:r
  if(!valid(pos))return null
  const view=viewBearing(eye.quaternion,r?.yaw),f=ctx.net?networkFix(ctx.net,pos,view,c.pisteId??c.route,length):ordinaryFix(ctx,c,pos,view)
  if(!ctx.net&&state.summit)f.ahead='Summit trail board · '+ctx.pan.routes.map(route=>route.name).join(' / ')
  const side=Math.abs(view.x)>.71,dir=side?(view.x>0?'across to skier’s right':'across to skier’s left'):(view.d>=0?'toward the valley':'toward the summit')
  const cross=ctx.net?0:Math.round(pos.x-c.center(clamp(pos.d,0,c.length)))
  const base=f.lift?.base
  const toward=base&&norm(base.x-pos.x,base.d-pos.d)
  const sideOf=toward?(Math.abs(toward.x)>.71?(toward.x>0?'right':'left'):(toward.d>0?'downhill':'uphill')):'here'
  const liftPoint=!base?null:ctx.net?ctx.net.project(base):onPaper(ctx,c,base)
  return {...f,view:'Looking '+dir,position:onLift?'On the lift':ctx.net?'On the mountain':length(Math.max(0,pos.d))+' down · '+(cross?length(Math.abs(cross))+' '+(cross>0?'right':'left'):'centre line'),
    station:f.lift?(f.lift.name||'Lift')+' · '+length(f.lift.metres)+' '+sideOf:'None mapped',liftPoint}
}
const row=(key,label)=>'<p><small>'+label+'</small><b data-nav="'+key+'"></b></p>'
// No animation loop, websocket change or renderer objects. The phone asks for
// markup on opening and moves only its marker/labels on its existing open tick.
export function createRideMap(state,readClarity=mapSymbolsEnabled){
  let ctx
  function panel(root,length=metres){
    const s=state();if(!s||!s.c||!s.world?.camera)return null
    const c=s.c,data=c.open?openNetwork(c):c.openMountain||c.m.openMountain||(c.m.pistes&&c.m)
    if(!ctx||ctx.c!==c||ctx.data!==data){
      const net=readNetwork(data)
      ctx={c,data,net,pan:net?null:makePanorama(s.courses()),lifts:net?null:courseLifts(c,s.world.lift?.chairs?.track?.plan)}
    }
    const f=info(ctx,s,length);if(!f)return null
    const xy='translate('+f.map.x.toFixed(2)+' '+f.map.y.toFixed(2)+')',ang='rotate('+f.arrow.toFixed(1)+')'
    const friends=friendDots(ctx,s),dots=missionMarks(ctx.net,s.missions)+friends
    const stationXY=f.liftPoint?'translate('+f.liftPoint.x.toFixed(2)+' '+f.liftPoint.y.toFixed(2)+')':null
    if(root){
      const h=root.querySelector('[data-ride-nav]');if(!h)return
      const emblems=h.querySelector('[data-trial-signs]')
      if(emblems&&s.trials&&emblems._marks!==s.trials.revision){emblems.innerHTML=trialSymbols(ctx.net,s.trials);emblems._marks=s.trials.revision}
      const crew=h.querySelector('[data-friend-dots]')
      if(crew&&crew._shown!==dots){crew.innerHTML=dots;crew._shown=dots}
      const legend=h.querySelector('[data-friend-key]');if(legend)legend.hidden=!friends
      if(stationXY)h.querySelector('[data-nav-base]')?.setAttribute('transform',stationXY)
      h.querySelector('[data-live-fix]')?.setAttribute('transform',xy)
      h.querySelector('[data-live-arrow]')?.setAttribute('transform',ang)
      for(const k of ['piste','position','view','ahead','station']){
        const e=h.querySelector('[data-nav="'+k+'"]');if(e&&e.textContent!==f[k])e.textContent=f[k]
      }
      return
    }
    const clarity=readClarity()
    if(ctx.clarity!==clarity){ctx.art=null;ctx.clarity=clarity}
    const raw=ctx.art??=(ctx.net?networkSvg(ctx.net,clarity):panoramaSvg(ctx.pan,{route:c.route,interactive:false,clarity}))
    // A top-level overlay shares the overview SVG viewBox (1000 × 600); don't
    // activate the planner's tap-to-start controls while someone is skiing.
    const svg=raw.replace(/<\/svg>\s*$/,(ctx.net&&s.trials?'<g data-trial-signs>'+trialSymbols(ctx.net,s.trials)+'</g>':'')+(stationXY?stationMark.replace('data-nav-base','data-nav-base transform="'+stationXY+'"'):'')+marker.replace('data-live-fix','data-live-fix transform="'+xy+'"').replace('data-live-arrow','data-live-arrow transform="'+ang+'"')+'<g data-friend-dots>'+dots+'</g></svg>')
    return ('<section data-ride-nav aria-label="Live piste map"><header><small>'+esc(c.m.name)+' / FIELD MAP</small><h3 data-nav="piste"></h3></header><div class="ride-chart"'+(ctx.net?.height>600?' style="aspect-ratio:1000/'+ctx.net.height+'"':'')+' aria-hidden="true" inert>'+svg+'</div>'+(ctx.net&&s.trials?'<button type="button" class="trial-map-link" data-do="trial-map">Field map · '+s.trials.sites.length+' trial poles</button>':'')+'<div class="ride-map-facts">'+row('position','YOU ARE HERE')+row('view','VIEW ARROW')+row('ahead','PISTES AHEAD')+row('station','NEAREST LIFT BASE · DIRECT DISTANCE')+'</div><small class="ride-map-key">Live map · G to close<span data-friend-key'+(friends?'':' hidden')+'> · Gold dot: friend</span></small>'+(clarity?mapKey():'')+'</section>').replace(/(<(?:b|h3) data-nav="(\w+)">)/g,(_,start,k)=>start+esc(f[k]))
  }
  return panel
}
