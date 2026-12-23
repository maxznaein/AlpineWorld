// The resort's fold-out guide. Coordinates are a valley-facing panorama, not survey
// coordinates: preserve the legacy relief and real piste bends, with readable lanes.
import {mapSymbolsEnabled,gradeSymbol,trailAttrs,symbolBadge,mapKey} from './map-symbols.js'
import {Relief,mapLine,laneOf,fan} from './relief.js'
import {random} from './trails.js'
import {levelOf} from './identity.js'
import {liftFor,liftNames} from './lifts.js'

const bound=(n,a,b)=>Math.max(a,Math.min(b,n)),rnd=n=>+n.toFixed(1)
const pt=p=>rnd(p.x)+','+rnd(p.y), esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const project=(x,z,h)=>({x:500+x*(40+z*.92),y:331+z*20.5-h*13.5})
export function makePanorama(courses){
  if(!courses?.length)return null
  const longest=Math.max(...courses.map(c=>c.distance)),seed=courses[0].seed||1
  const H=Relief.heightSampler(random(seed+49)),proj=(x,z)=>project(x,z,H(x,z))
  const sorted=[...courses].sort((a,b)=>laneOf(a.route)-laneOf(b.route)||a.route-b.route)
  const routes=courses.map(c=>{
    const {level,paint,label}=levelOf(c.mountain,c.route)
    const rank=sorted.indexOf(c),lane=sorted.length===1?0:(rank/(sorted.length-1)-.5)*7.26
    const factor=Math.min(1,12/courses.length)
    const line=mapLine(c,longest,72).map(({x,z},i)=>{
      const f=fan(i/72)
      return proj(lane*f+(x-laneOf(c.route)*f)*factor,z)
    })
    const kind=liftFor(c)
    return {id:c.route,name:c.name,distance:c.distance,drop:c.drop,level,paint,label,kind,c,line,rank,lane}
  })
  return {n:courses[0].mountain,m:courses[0].m,seed,routes,H,proj}
}
export function pointOnPiste(model,route,fraction=0){
  const r=model?.routes.find(r=>r.id===route);if(!r)return null
  const f=bound(Number.isFinite(fraction)?fraction:0,0,1)*(r.line.length-1),i=Math.floor(f),a=r.line[i],b=r.line[Math.min(i+1,r.line.length-1)]
  return {x:a.x+(b.x-a.x)*(f-i),y:a.y+(b.y-a.y)*(f-i)}
}
const blend=(a,b,t)=>'#'+a.map((v,i)=>Math.round(v+(b[i]-v)*bound(t,0,1)).toString(16).padStart(2,'0')).join('')
// Print the height field in small coloured facets. Group faces with the same
// pigment into one path, so the phone never creates a DOM node per triangle.
function illustration(model){
  const {H,proj,seed,routes,m}=model,rand=random(seed+724),groups=new Map
  const brush=(c,d)=>groups.set(c,(groups.get(c)||'')+d)
  const vcache=new Map
  const vertex=(i,j)=>{
    const key=i+":"+j;if(vcache.has(key))return vcache.get(key)
    const x=-17+i*.64+(.32*((j%2+2)%2)),z=-8.85+j*.64
    const point={...proj(x,z),xw:x,zw:z,h:H(x,z)};vcache.set(key,point);return point
  }
  for(let j=0;j<37;j++)for(let i=0;i<54;i++){
    const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1)
    for(const [p,q,r] of (j%2?[[a,b,c],[b,d,c]]:[[a,b,d],[a,d,c]])){
      const x=(p.xw+q.xw+r.xw)/3,z=(p.zw+q.zw+r.zw)/3
      const dx=(H(x+.46,z)-H(x-.46,z))/.92,dz=(H(x,z+.46)-H(x,z-.46))/.92
      const slope=Math.hypot(dx,dz),tone=bound(.73+dx*.31-dz*.21,0,1)
      const t=Math.round(tone*10)/10,rock=slope>1.45&&p.h>3.2
      const col=rock?blend([104,128,150],[212,218,217],t):blend([125,158,186],[251,246,226],t)
      brush(col,'M'+pt(p)+'L'+pt(q)+' '+pt(r)+'Z')
    }
  }
  let art='<rect width="1000" height="600" fill="#c4dfe2"/><path fill="#f2e2c2" d="M0 76Q210 28 400 57T1000 39V165H0Z"/><path fill="#8caabc" d="M0 97l75-27 48 18 56-49 39 24 41-14 54 32 63-21 38 13 68-43 73 39 54-15 32 21 54-43 62 36 61-26 48 11 69-30 65 28v79H0Z"/>'
  for(const [c,d] of groups)art+='<path d="'+d+'" fill="'+c+'" stroke="'+c+'" stroke-width=".85" stroke-linejoin="round"/>'
  // Short dry-brush marks follow the fall of each face. They break the mesh
  // into bands of snow and exposed shale rather than a field of wire triangles.
  let crags='',snow=''
  for(let i=0;i<1800;i++){
    const x=(rand()-.5)*28,z=rand()*14-8.9,h=H(x,z),dx=H(x+.32,z)-H(x-.32,z),dz=H(x,z+.32)-H(x,z-.32)
    if(h<2.35||Math.abs(dx)+Math.abs(dz)<.49)continue
    const len=.48+rand()*.45,p=proj(x,z),q=proj(x-dx*len,z-dz*len),mid={x:p.x*.45+q.x*.55+rand()*2.8,y:p.y*.45+q.y*.55}
    const dab='M'+pt(p)+'Q'+pt(mid)+' '+pt(q)+'q1 1.1 2 1.3Q'+pt({x:mid.x+1.1,y:mid.y})+' '+pt(p)+'Z'
    if(dx<-.13)crags+=dab;else snow+=dab
  }
  art+='<path d="'+crags+'" fill="#728a9f" opacity=".44"/><path d="'+snow+'" fill="#fffdf0" opacity=".82"/>'
  // Tree stands thin with altitude and disappear along the ribbons. A single
  // cut-paper silhouette per colour; the cartographer adds light on one flank.
  const forest=['','',''],tips=['','',''],samples=routes.flatMap(r=>r.line.filter((_,i)=>i%2===0))
  for(let i=0;i<Math.round(1850*(m.forest??.7));i++){
    const x=(rand()-.5)*26,z=rand()*16.3-3.6,h=H(x,z),p=proj(x,z)
    if(h>4.24||Math.sin(x*1.47+z*.55)+Math.cos(z*1.39-x*.58)>1.06||samples.some(q=>Math.abs(p.x-q.x)<10&&Math.abs(p.y-q.y)<8))continue
    const k=Math.floor(rand()*3),s=1.9+rand()*3.8+Math.max(0,z)*.25,w=s*.47,y=p.y,xp=p.x
    forest[k]+='M'+pt({x:xp,y:y-s*1.8})+'l'+rnd(w*.73)+','+rnd(s*.9)+'h-'+rnd(w*.40)+'l'+rnd(w*.75)+','+rnd(s*.83)+'q-'+rnd(w)+','+rnd(s*.35)+' -'+rnd(2*w)+',0l'+rnd(w*.75)+',-'+rnd(s*.83)+'h-'+rnd(w*.38)+'Z'
    tips[k]+='M'+pt({x:xp,y:y-s*1.58})+'l-'+rnd(w*.53)+','+rnd(s*.71)+' '+rnd(w*.57)+',-'+rnd(s*.29)+'Z'
  }
  forest.forEach((d,i)=>art+='<path fill="'+['#527c78','#406a68','#668a7b'][i]+'" d="'+d+'"/><path fill="#a7c2ab" d="'+tips[i]+'"/>')
  const house=(x,y,s,roof)=>'<g transform="translate('+rnd(x)+' '+rnd(y)+') scale('+s+')"><path fill="#5b777c" opacity=".45" d="M-6 4l15-2 6 3-17 3z"/><path fill="#e6c29a" d="M-7-4l7-6 7 5v10L-7 4Z"/><path fill="#80675c" d="M0-9l7 5v9L0 4Z"/><path fill="'+roof+'" d="M-10-3l9-9 11 9-3 1-8-6-7 7Z"/><path fill="#435b68" d="M-4-2h2v3h-2zm6 2h2v4H2z"/></g>'
  art+='<path d="M-15 544Q130 493 245 511T476 486Q554 464 667 483T1015 443" fill="none" stroke="#b1cace" stroke-width="9"/><path d="M-15 543Q130 492 245 510T476 485Q554 463 667 482T1015 442" fill="none" stroke="#ddedec" stroke-width="3"/><path d="M-12 474Q129 444 259 462T472 460Q589 426 693 451T1012 426" fill="none" stroke="#b29e86" stroke-width="5"/><path d="M-12 474Q129 444 259 462T472 460Q589 426 693 451T1012 426" fill="none" stroke="#f7eace" stroke-width="3"/>'
  const floor=455;let village=''
  for(let i=0;i<15;i++)village+=house(260+(i%8)*23+rand()*12,floor+Math.floor(i/8)*13+rand()*6,.87+rand()*.45,i%3?'#b96846':'#596e7a')
  art+=village+'<text x="344" y="503" class="pano-caption" text-anchor="middle">VALLEY VILLAGE</text>'
  const hut=pointOnPiste(model,routes[0].id,.55)
  return art+house(hut.x-25,hut.y-3,1,'#a6573a')+'<text x="'+rnd(hut.x-30)+'" y="'+rnd(hut.y-17)+'" class="pano-caption" text-anchor="end">HUT</text>'
}
const contour=line=>'M'+line.map(pt).join('L')
const actionAttrs=(on,kind,id,title)=>on?' role="button" tabindex="0" aria-label="'+esc(title)+'" data-map-'+kind+'="'+id+'"':''
const path=(d,extra)=>'<path d="'+d+'" '+extra+'/>'
const liftGlyph={chair:'M-5-7h10M1-7l-1 6M-4-2v5h8V0',gondola:'M-5-7h10M0-7v3M-4-3h8l2 3-1 5h-10l-1-5zM0-3v4',button:'M-5-7h10M0-7v9M-3 3h6',tbar:'M-5-7h10M0-7v9M-4 4q4-4 8 0'}
export function panoramaSvg(model,{route=0,interactive=false,clarity=mapSymbolsEnabled()}={}){
  if(!model)return ''
  const routes=model.routes,origin=routes.find(r=>r.id===route)||routes[0]
  const art=model.art??=illustration(model)
  let ribbons='',lifts='',markers='',stations=''
  for(const r of routes){
    const pts=r.line,d=contour(pts),sel=origin===r
    const symbol=clarity&&gradeSymbol(r.level),ink=symbol?.ink||r.paint, dash=symbol?trailAttrs(symbol):r.level==='itinerary'?' stroke-dasharray="8 5"':''
    ribbons+='<g class="pano-route" data-map-route="'+r.id+'"'+(interactive?' role="button" tabindex="0" aria-label="Details: '+esc(r.name+(symbol?', '+symbol.label+', '+symbol.name:''))+'"':'')+'>'+path(d,'fill="none" stroke="#fffaf0" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(sel?11:8)+'"')+path(d,'fill="none" stroke="'+ink+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(sel?6:4)+'"'+dash)+(interactive?path(d,'fill="none" stroke="transparent" stroke-width="20"'):'')+'</g>'
    const a=pts[0],b=pts.at(-1),mid=pointOnPiste(model,r.id,.67+(r.rank%3)*.07),side=r.rank%2?1:-1
    const la={x:a.x+side*10,y:a.y+6},lb={x:b.x+side*24,y:b.y-1},lp={x:la.x*.28+lb.x*.72,y:la.y*.28+lb.y*.72}
    const ld=contour([la,lb]);lifts+=path(ld,'stroke="#fffaf0" stroke-width="3.5" fill="none"')+path(ld,'stroke="#4e6067" stroke-width="1.8" stroke-dasharray="6 3" fill="none"')
    lifts+='<g transform="translate('+pt(b)+')"><path d="M-8 0l17-3 2 5-18 2Z" fill="#e3d0aa" stroke="#826d59" stroke-width="1"/><path d="M-10 0l6-7L9-6l3 4Z" fill="#996b4d" stroke="#f9f4dd" stroke-width="1.2"/></g>'
    const title=liftNames[r.kind]+' · '+r.name
    stations+='<g'+actionAttrs(interactive,'start','lift:'+r.id,'Board '+title)+'><title>'+esc(title)+'</title>'+path(ld,'stroke="transparent" stroke-width="6" fill="none"')+'<g transform="translate('+pt(lp)+')"><rect x="-10" y="-11" width="20" height="22" rx="5" fill="#fff6df" stroke="#54676a"/>'+path(liftGlyph[r.kind],'stroke="#344c55" stroke-width="1.7" fill="none" stroke-linejoin="round"')+'</g></g>'
    const topLabel='Start at piste '+(r.id+1)+' top: '+r.name
    stations+='<g transform="translate('+pt(a)+')"'+actionAttrs(interactive,'start','top:'+r.id,topLabel)+'><title>'+esc(topLabel)+'</title><circle r="9" fill="#fffaf0" stroke="'+ink+'" stroke-width="2"/><path d="M-4 3l4-7 4 7Z" fill="'+ink+'"/></g>'
    markers+='<g class="pano-badge" data-run-badge="'+r.id+'" transform="translate('+pt(mid)+')"'+actionAttrs(interactive,'route',r.id,'Piste '+(r.id+1)+': '+r.name+(symbol?', '+symbol.label+', '+symbol.name:''))+'><title>'+esc(r.name)+'</title>'+(symbol?symbolBadge(symbol,sel):'<circle r="'+(sel?14:12)+'" fill="'+ink+'" stroke="#fff9e7" stroke-width="'+(sel?4:2)+'"/>')+'<text text-anchor="middle" y="4.8" fill="white" font-size="13" font-weight="800">'+(r.id+1)+'</text></g>'
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" class="pano-art" viewBox="0 0 1000 600" role="group" aria-label="'+esc(model.m.name)+' painted piste map"><g data-panorama-world="">'+art+lifts+ribbons+stations+markers+'</g></svg>'
}
// Everything outside the paper (including the skier camera) is untouched by zoom.
export function zoomBox(pose,z=pose.zoom,cx=pose.cx,cy=pose.cy){
  pose.zoom=bound(z,1,4)
  const h=600/pose.zoom,w=(pose.aspect>0&&pose.aspect<1.15?Math.min(1000,600*pose.aspect):1000)/pose.zoom
  pose.cx=bound(cx,w/2,1000-w/2);pose.cy=bound(cy,h/2,600-h/2)
  return [rnd(pose.cx-w/2),rnd(pose.cy-h/2),rnd(w),rnd(h)]
}
export const newPaperPose=()=>({zoom:1,cx:500,cy:300})
export function mountPanorama(el,model,route,mode,best,pose,select,launch){
  if(!el||!model)return
  const r=model.routes.find(r=>r.id===route)||model.routes[0]
  const distance=r.distance<1000?r.distance+' m':(r.distance/1000).toFixed(2)+' km'
  el.classList.add('pano')
  el.innerHTML='<div class="pano-mast"><div><small>ALPINEWORLD &nbsp;/&nbsp; MOUNTAIN GUIDES</small><b>'+esc(model.m.name)+'</b></div><button class="pano-find" data-do="piste-find:map">Find a piste</button><span>'+esc(model.m.summit)+' m<br>SUMMIT</span></div><div class="pano-sheet">'+panoramaSvg(model,{route,interactive:true})+(mapSymbolsEnabled()?mapKey():'')+'<div class="pano-zooms"><button aria-label="Expand printed map" data-expand-paper>⛶</button><button aria-label="Zoom in on map" data-map-zoom="1">+</button><button aria-label="Zoom out on map" data-map-zoom="-1">−</button></div></div><div class="pano-detail" aria-live="polite"><div><small>PISTE '+(r.id+1)+' · '+esc(r.level.toUpperCase())+'</small><strong>'+esc(r.name)+'</strong><span>'+distance+' · ↓ '+r.drop+' m · Best: '+esc(best(r.c,mode)||'none yet')+'</span></div><div class="pano-departs"><button data-map-start="top:'+r.id+'">Ski from top</button><button data-map-start="lift:'+r.id+'">Board '+esc(liftNames[r.kind].toLowerCase())+'</button></div></div>'
  const svg=el.querySelector('.pano-art'),points=new Map
  const update=()=>{
    pose.aspect=pose.expanded?svg.clientWidth/Math.max(1,svg.clientHeight):0
    svg.setAttribute('viewBox',zoomBox(pose).join(' '))
  }
  update()
  const expand=el.querySelector('[data-expand-paper]')
  const fold=on=>{
    if(on&&!pose.expanded){const here=pointOnPiste(model,r.id,.52);pose.cx=here.x;pose.cy=here.y}
    pose.expanded=on;el.parentElement.classList.toggle('map-folio-open',on)
    update();expand.textContent=on?'×':'⛶';expand.setAttribute('aria-expanded',String(on))
    expand.setAttribute('aria-label',on?'Return to piste picker':'Expand printed map')
  }
  fold(!!pose.expanded)
  expand.addEventListener('click',()=>fold(!pose.expanded))
  el.addEventListener('keydown',e=>{if(e.key==='Escape'&&pose.expanded){e.stopPropagation();e.preventDefault();fold(false);expand.focus()}})
  const at=(x,y)=>{
    const p=svg.createSVGPoint();p.x=x;p.y=y
    return p.matrixTransform(svg.getScreenCTM().inverse())
  }
  const zoom=(newZ,p)=>{
    const z=bound(newZ,1,4),f=pose.zoom/z
    zoomBox(pose,z,p.x+(pose.cx-p.x)*f,p.y+(pose.cy-p.y)*f);update()
  }
  let blockClick=false,moved=false
  svg.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    points.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY})
    if(points.size===1){blockClick=false;moved=false}
  })
  svg.addEventListener('pointermove',e=>{
    const old=points.get(e.pointerId);if(!old)return
    if(!moved&&Math.hypot(e.clientX-old.startX,e.clientY-old.startY)<4)return
    moved=true;blockClick=true
    if(!svg.hasPointerCapture(e.pointerId))svg.setPointerCapture(e.pointerId)
    const other=[...points.entries()].find(([id])=>id!==e.pointerId)?.[1]
    const mx=other?(e.clientX+other.x)/2:e.clientX,my=other?(e.clientY+other.y)/2:e.clientY
    const prev=at(other?(old.x+other.x)/2:old.x,other?(old.y+other.y)/2:old.y),next=at(mx,my)
    zoomBox(pose,pose.zoom,pose.cx+prev.x-next.x,pose.cy+prev.y-next.y);update()
    if(other){const oldD=Math.hypot(old.x-other.x,old.y-other.y),d=Math.hypot(e.clientX-other.x,e.clientY-other.y);if(oldD>3&&d>3)zoom(pose.zoom*d/oldD,at(mx,my))}
    old.x=e.clientX;old.y=e.clientY
  })
  for(const event of ['pointerup','pointercancel','lostpointercapture','pointerleave'])svg.addEventListener(event,e=>{
    if(event!=='pointerleave'||!svg.hasPointerCapture(e.pointerId))points.delete(e.pointerId)
  })
  svg.addEventListener('wheel',e=>{e.preventDefault();zoom(pose.zoom*(e.deltaY<0?1.18:1/1.18),at(e.clientX,e.clientY))},{passive:false})
  const activate=e=>{
    const a=e.target.closest?.('[data-map-route],[data-map-start],[data-map-zoom]')
    if(!a||!el.contains(a))return
    if(e.type==='keydown'&&(!a.closest('svg')||!['Enter',' '].includes(e.key)))return
    e.preventDefault();e.stopPropagation()
    if(blockClick&&e.type==='click'&&svg.contains(a)){blockClick=false;return}
    if(a.hasAttribute('data-map-zoom')){zoom(pose.zoom*(+a.dataset.mapZoom>0?1.5:1/1.5),{x:pose.cx,y:pose.cy});return}
    if(a.hasAttribute('data-map-route')){const id=Number(a.dataset.mapRoute);select(id);if(e.type==='keydown')document.querySelector('[data-run-badge=\"'+id+'\"]')?.focus();return}
    const [where,raw]=a.dataset.mapStart.split(':');launch(where,Number(raw))
  }
  el.addEventListener('click',activate);el.addEventListener('keydown',activate)
}
