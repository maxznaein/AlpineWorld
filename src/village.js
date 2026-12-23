// Village footprints are independent of Three.js, the renderer and time of
// day. Use these same oriented envelopes for siting, forest and skiing.
const {abs,cos,sin,hypot,min,max,sqrt}=Math
const profile=(style,roof,wall,trim,stone,top,hx,hz,wallH,lift,signature)=>({style,roof,wall,trim,stone,top,hx,hz,wallH,lift,signature})
export const finishArchitecture={
  vento:profile('stucco','hip','#c6af84','#497458','#807e72','#4c5959',4.0,3.4,4.2,1.7,'arcade'),
  arolla:profile('timber','gable','#684932','#a85344','#898b88','#4d5965',3.9,3.6,4.5,2.2,'balcony'),
  kestrel:profile('stone','cross','#80634b','#376147','#6d706b','#4b594c',4.8,3.7,3.85,2.15,'cross'),
  asahi:profile('timber','swept','#534037','#a44032','#808187','#373a50',4.5,3.6,3.60,2.5,'screens'),
  lumiere:profile('stucco','mansard','#cfb893','#60809a','#868273','#495569',4.4,3.5,4.65,1.9,'dormers'),
  boreal:profile('boards','gable','#a54638','#eee7d5','#8e8f88','#252f3f',3.35,4.15,4.15,2.55,'porch'),
  tasman:profile('boards','shed','#6a7d74','#ac5748','#83867f','#546762',4.7,3.7,3.25,1.3,'veranda'),
  cairn:profile('stone','gable','#817d72','#385770','#747771','#3b495a',3.65,3.2,3.1,2.22,'byre'),
  condor:profile('stucco','parapet','#b98258','#687a68','#8a7560','#ad643e',4.8,3.35,3.45,.65,'vigas'),
  vambril:profile('stone','lean','#86908f','#435f6a','#686d71','#3e4c5a',4.0,3.75,4.15,1.48,'cornerGlass'),
  thimbrake:profile('timber','cross','#755241','#8a925b','#686e64','#475c52',4.18,3.67,3.72,2.1,'timberFrame'),
  purliven:profile('stucco','hip','#d0b99a','#a66d4b','#8d8179','#795e63',4.65,3.45,3.62,1.55,'gallery'),
  isvel:profile('stone','lean','#889ca4','#46859b','#73848e','#3f6577',4.35,3.8,3.55,1.52,'glacierGlass'),
  karnvoss:profile('stone','gable','#69625d','#ab6c4c','#565156','#615151',4.5,3.8,3.8,2.05,'basalt'),
  ildervale:profile('boards','gambr','#7e887b','#cba88e','#6b786f','#56687a',3.8,3.6,4.05,2.45,'oculus'),
  sereclast:profile('stucco','steps','#ba845e','#875149','#92735f','#ac7254',4.8,3.54,3.5,1.3,'adobe')
}
const town={
  church:profile('stone','gable','#ada99a','#675847','#7b7d74','#515f58',5.8,9.3,5.9,3.0,'bell'),
  hotel:profile('stucco','mansard','#cbb698','#54716d','#787e7b','#455a61',11.3,7.9,8.45,2.4,'hotel'),
  bakery:profile('boards','gable','#9b5948','#e8d8b7','#817b71','#594754',5.2,4.45,4.0,2.2,'shops'),
  shop:profile('timber','hip','#867057','#739085','#797970','#526864',6.2,4.7,4.8,1.75,'shops'),
  farm:profile('timber','gambr','#705442','#a36b50','#737d72','#5e625a',6.7,4.9,3.8,2.6,'barn'),
  farmhouse:profile('boards','swept','#b78364','#ded1b1','#7d7d72','#666762',4.7,4.8,4.1,2.05,'porch'),
  home:profile('timber','cross','#926a51','#6d7f71','#857e73','#68615d',4.9,4.4,4.7,1.7,'timberFrame'),
  cottage:profile('stucco','gable','#b7af97','#779580','#7b847b','#4c5b59',4.3,4.05,3.8,1.95,'balcony'),
  yard:profile('boards','shed','#696b5a','#a07560','#69716e','#47574e',5.95,4.3,3.25,1.30,'veranda')
}
export const villageModels=town
const loft=p=>p.wallH+p.lift
export const villageRadius=h=>hypot(h.hx,h.hz)
function home(x,d,scale,yaw,form,tag,ground){
  const p=form,hx=(p.hx+.65)*scale,hz=(p.hz+.60)*scale
  const h={x,d,scale,yaw,form,tag,hx,hz,h:(loft(p)+(p.signature==='bell'?6.9:1.75))*scale}
  const ys=footprint(h).map(([u,v])=>ground(u,v))
  h.y=max(...ys)+.12
  h.base=min(...ys)-h.y-.22
  return h
}
export function footprint(h){
  const {x,d,hx,hz,yaw}=h,c=cos(yaw),s=sin(yaw)
  return [[0,0],[-hx,-hz],[-hx,0],[-hx,hz],[0,-hz],[0,hz],[hx,-hz],[hx,0],[hx,hz]].map(([u,v])=>[x+u*c+v*s,d+u*s-v*c])
}
export function villageSolid(site,ground){
  const {x,d,hx,hz,yaw,h,tag}=site
  return {kind:tag==='groomer'?'machine':'building',x,d,hx,hz,a:yaw,h:site.y+h-ground(x,d),village:tag}
}
function footprintGap(h,x,d){
  const dx=x-h.x,dd=d-h.d,c=cos(h.yaw),s=sin(h.yaw)
  return hypot(max(0,abs(dx*c+dd*s)-h.hx),max(0,abs(dx*s-dd*c)-h.hz))
}
export function segmentGap(x,d,a,b){
  const u=b[1]-a[1],v=b[0]-a[0],t=max(0,min(1,((x-a[1])*u+(d-a[0])*v)/(u*u+v*v||1)))
  return hypot(x-a[1]-t*u,d-a[0]-t*v)
}
export function villageLiftClear(lifts,x,d,r=0){
  return lifts.every(({from,to})=>hypot(x-from[1],d-from[0])>=40+r&&hypot(x-to[1],d-to[0])>=40+r&&segmentGap(x,d,from,to)>=14+r)
}
function runout(spec,x,d,r){
  return spec.pistes.every(p=>{
    const end=p.line.at(-1),finish=[end[0]+(end[0]>=spec.pistes[0].line.at(-1)[0]-100?145:56),end[1]]
    return segmentGap(x,d,end,finish)>=p.half+12+r
  })
}
const townLots=[
  // Street edges and the joined square. Facades on opposite sides face each other
  // instead of all the gables looking at the skier.
  ['church',-106,3900,.93,0,'Bell on the Common'],['hotel',-29,3914,.94,.14,'Rime Bank Hotel'],
  ['bakery',-66,3883,1.02,.07,'Hearth Bakery'],['shop',-47,3878,1.10,-.05,'Tarn Mercantile'],
  ['home',-145,3900,.98,.06],['cottage',-173,3907,.91,-.15],['home',-194,3854,.95,3.03],
  ['cottage',-151,3862,1.06,3.3],['farm',-217,3905,1.10,.24],['farmhouse',-237,3867,.96,2.98],
  ['yard',-89,3917,1.05,.18],['cottage',-11,3883,.88,-.37],['home',14,3920,.89,-.12],
  // A second hamlet and long plots on the other side of the completely open piste runout.
  ['farm',177,3882,1.13,-.20],['farmhouse',198,3865,.91,-2.88],
  ['cottage',172,3917,1.05,.1],['home',207,3902,.96,.13],['farm',239,3888,.90,.34],
  ['cottage',219,3932,.84,-.10],['yard',-210,3939,1.0,-.1],
]
const roads=[
  {w:7.2,role:'street',line:[[3868,-226],[3883,-184],[3938,-119],[3939,-79],[3928,-16],[3897,14]]},
  {w:5.0,role:'lane',line:[[3882,-119],[3905,-130],[3922,-143],[3937,-179],[3940,-214]]},
  {w:5.5,role:'street',line:[[3852,176],[3867,185],[3887,189],[3903,197],[3923,211],[3939,217]]},
  {w:3.0,role:'lane',line:[[3890,-87],[3908,-80],[3925,-68],[3942,-56]]},
  {w:3.1,role:'approach',line:[[3838,8],[3862,2],[3882,7],[3897,14]]},
]
const seeds=[[-112,3885],[-79,3894],[-52,3902],[-16,3891],[-169,3874],[-200,3883],[-218,3926],[185,3906],[207,3917]]
function lamp(x,d,ground){
  return {x,d,y:ground(x,d),hx:.23,hz:.23,h:3.5,yaw:0,scale:1,tag:'lamp'}
}
export function openVillage(spec,ground,edge){
  const sites=[],paths=[]
  const clear=(x,d,r)=>edge(x,d)>=r+2.2&&runout(spec,x,d,r)&&villageLiftClear(spec.lifts,x,d,r)
  const empty=(h,pad=3)=>sites.every(o=>hypot(o.x-h.x,o.d-h.d)>=villageRadius(o)+villageRadius(h)+pad)
  const moves=[[0,0],[-8,0],[8,0],[0,8],[0,-8],[-16,4],[16,4],[-12,12],[12,12],[0,18],[0,-15],[-20,15],[20,15],[0,24]]
  for(const [tag,x,d,k,yaw,name] of townLots){
    for(const [i,j] of moves){
      const site=home(x+i,d+j,k,yaw,town[tag],tag,ground)
      if(clear(site.x,site.d,villageRadius(site))&&empty(site)){sites.push({...site,name});break}
    }
  }
  for(const [x,d] of seeds){
    const h=lamp(x,d,ground)
    if(clear(x,d,.4)&&empty(h,.4))sites.push(h)
  }
  for(const [x,d,yaw] of [[-89,3929,.18],[-171,3925,-.18],[228,3912,1.40]]){
    const h={x,d,y:ground(x,d)+.10,hx:3.55,hz:5.1,h:4.8,scale:1,yaw,tag:'groomer'}
    if(clear(x,d,villageRadius(h))&&empty(h,2)){sites.push(h);break}
  }
  // Ground-only surfaces: a cut road, cobbled square and door tracks. At a
  // piste or lift exclusion they stop instead of changing the piste snow.
  const strip=(line,w,role)=>{
    for(let j=1;j<line.length;j++){
      const a=line[j-1],b=line[j],dx=b[1]-a[1],dd=b[0]-a[0],n=max(1,Math.ceil(hypot(dx,dd)/3)),points=[]
      for(let i=0;i<=n;i++){
        const x=a[1]+dx*i/n,d=a[0]+dd*i/n
        points.push({x,d,ok:clear(x,d,w*.66)&&sites.every(h=>footprintGap(h,x,d)>w*.62+.24)})
      }
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i]
        if(!a.ok||!b.ok)continue
        // Sample the full cut, not just its endpoints. The small extra
        // verge keeps the inset snow edge clear between samples, too.
        const samples=Math.max(1,Math.ceil(hypot(a.x-b.x,a.d-b.d)/.4))
        let room=true
        for(let j=0;j<=samples;j++){
          const t=j/samples,x=a.x+(b.x-a.x)*t,d=a.d+(b.d-a.d)*t
          if(!clear(x,d,w*.66+.23)||sites.some(h=>footprintGap(h,x,d)<w*.62+.24)){room=false;break}
        }
        if(room)paths.push({a,b,w,role})
      }
    }
  }
  roads.forEach(({line,w,role})=>strip(line,w,role))
  for(const h of sites)if(h.form){
    const dz=cos(h.yaw),dx=sin(h.yaw),z=h.hz+.5
    const a=[h.d-z*dz,h.x+z*dx],end=[h.d-(z+16)*dz,h.x+(z+16)*dx]
    strip([a,end],2.25,h.tag==='hotel'||h.tag==='church'?'square':'door')
  }
  return {sites,paths}
}
export function finishVillage(course,liftClear){
  const {m,length,heightAt,center,half}=course,f=finishArchitecture[m.id],out=[]
  if(!f)return out
  const ground=(x,d)=>heightAt(x,d)
  // Six old chalet slots become two little groups. Both retain a wide clear
  // finish approach on the existing terrain and avoid all lift envelopes.
  for(let k=0;k<6;k++){
    const side=k%2?-1:1,j=k>>1, tag=j===0?'inn':j===1?'home':'barn'
    for(const [t,extra] of [[length+20+15*j,0],[length+25+16*j,3],[length+31+16*j,6],[length+36+16*j,10]]){
      const s=(j===0?1:j===1?.76:.84),a=-side*(1.22+(j-1)*.14)
      const x=center(t)+side*(half(t)+9+hypot(f.hx+.65,f.hz+.60)*s+extra),h=home(x,t,s,a,f,tag,ground),r=villageRadius(h)
      if(!out.every(o=>hypot(o.x-h.x,o.d-h.d)>villageRadius(o)+r+2))continue
      // Include the full circular envelope and every sample along the adjacent
      // groomed corridor, so a bend can't cut through a roof or porch.
      let safe=true
      for(let d=t-r;d<t+r+.01;d+=.5)if(side*(x-center(d))<half(d)+6+sqrt(max(0,r*r-(d-t)**2))){safe=false;break}
      if(!safe||!liftClear(h,r))continue
      // The uphill half often backs into a bank. Put the threshold at the
      // snow on the piste-facing door, rather than building a tall blank
      // retaining wall up to the highest rear eave. The buried side stays
      // inside the same fully solid surveyed envelope.
      const ca=cos(a),sa=sin(a),at=(u,v)=>ground(x+s*(u*ca+v*sa),t+s*(u*sa-v*ca))
      const ys=footprint(h).map(([xx,dd])=>ground(xx,dd))
      const door=at(0,f.hz),rear=max(...[-f.hx,0,f.hx].map(u=>at(u,-f.hz)))
      h.y=min(h.y,max(door+.23,rear-s*(f.wallH+.29*f.lift)))
      // The floor stays within 4.5 m of the ground 3 m to either side.
      const side3=[ground(x-3,t),ground(x+3,t)]
      h.y=min(max(h.y,max(...side3)-4.4),min(...side3)+4.4)
      h.base=min(-.20,min(...ys)-h.y-.20)
      out.push(h);break
    }
  }
  return out
}
