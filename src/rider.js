import * as T from 'three'
import {vec,up,PI,TAU,Parts,group,put,loft,disposeTree} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'

export const colors={
  jacket:[['Ember','#ff5016'],['Glacier','#209cde'],['Patrol','#ee2440'],['Spruce','#037567'],['Citron','#c3ed19'],['Aubergine','#763ebc'],['Chalk','#eeeae7'],['Carbon','#243040']],
  pants:[['Ink','#19263b'],['Copper','#c55822'],['Bark','#84684c'],['Ice','#d0dfec'],['Skylight','#1e65a1'],['Berry','#972345']],
  helmet:[['Carbon','#1c2634'],['Chalk','#f2f5f3'],['Fiery','#fe4816'],['Ocean','#006cb1'],['Volt','#e4fb2e'],['Rose','#ed6997']],
  goggles:[['Amber','#ff8513'],['Cobalt','#007bfb'],['Orchid','#ee4cfa'],['Emerald','#1be6cf'],['Silver','#c3d7ef'],['Red flash','#ff2c25']],
  deck:[['Lime','#d2fd13'],['Poppy','#ff3a11'],['Arctic','#24dbea'],['Gold','#ffab00'],['Violet','#8668fc'],['Bone','#faf7ed']],
  pack:[['Midnight','#203141'],['Rescue','#d93621'],['Khaki','#6a674b'],['Bluebird','#1372a1'],['Pollen','#f5af15'],['No pack','#ffffff']]
}
export const defaultSkier={jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0}
export const defaultBoard={jacket:1,pants:1,helmet:1,goggles:2,deck:2,pack:3}
const dark='#101925',black='#090f1a',slate='#364457',gray='#677286',ivory='#e9f1ed',silver='#b9c7d2',citron='#d7fb3b'
const tint=(color,n)=>new T.Color(color).multiplyScalar(n)
const addTo=(a,b,f)=>a.clone().addScaledVector(b,f)
const {sin,cos,sqrt,abs,max,min}=Math
const axisY=(yaw,lean=0)=>new T.Quaternion().setFromEuler(new T.Euler(-lean,yaw,0,'YXZ'))

function insignia(b,x,y,z,size,side=1,c=ivory){
  const at=(u,v)=>[x+size*u,y+size*v,z]
  const r=size*.081
  b.bar(c,r,at(-.52,-.27),at(-.066,.39))
  b.bar(c,r,at(-.075,.38),at(.33,-.26))
  b.bar(c,r,at(.115,-.27),at(.365,.12))
  b.bar(c,r,at(.336,.12),at(.596,-.27))
}
function makeDeck(width,len,board,color) {
  // Taper, sidecut, rocker and a bevelled steel running edge.
  const b=new Parts(),profiles=[],n=48
  for(let i=0;i<=n;i++){
    const k=2*i/n-1
    const end=abs(k),r=end>.90?(end-.90)/.10:0
    const y=.010+.085*Math.pow(smooth(.69,1.08,-k),2)+.042*Math.pow(smooth(.72,1.04,k),2)+.004*(1-k*k)
    const w=width*(.4+.118*k*k)*sqrt(max(.0002,1-r*r*.999))
    const z=k*len*.5-(board?0:.076)
    profiles.push({w,y,z})
  }
  const g=new T.BufferGeometry(),p=[],cs=[],indices=[]
  for(let i=0;i<n;i++){
    const a=profiles[i],d=profiles[i+1],k=i/n
    const paint=(k<.185 || (k>.29&&k<.73) || k>.87)?color:k<.215|| (k>.79&&k<.825)?ivory:dark
    function quad(tl,tr,bl,br,c) {
      const start=p.length/3
      const cc=new T.Color(c)
      for(const a of [tl,tr,bl,br]){p.push(...a);cs.push(cc.r,cc.g,cc.b)}
      indices.push(start,start+2,start+1,start+1,start+2,start+3)
    }
    const row=(v,sgn,dy)=>[v.w*sgn,v.y+dy,v.z]
    const top=board?.011:.016
    quad(row(a,-1,top),row(a,1,top),row(d,-1,top),row(d,1,top),paint)
    quad(row(a,1,0),row(a,-1,0),row(d,1,0),row(d,-1,0),dark)
    for(const s of [-1,1]){
      const c0=s<0?0:top,c1=top-c0
      quad(row(a,s,c0),row(a,s,c1),row(d,s,c0),row(d,s,c1),slate)
      const edge=k<.1||k>.8?dark:ivory
      const e=s<0?[-1,-.895]:[.895,1]
      quad(row(a,e[0],top+.0006),row(a,e[1],top+.0006),row(d,e[0],top+.0006),row(d,e[1],top+.0006),edge)
    }
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(cs,3))
  g.computeVertexNormals()
  b.add(g,null)
  for(const s of [-1,1]){
    for(let k=0;k<3;k++){
      const z=len*s*(.312+k*.02)-(board?0:.076)
      b.bar(k?color:ivory,width*.025,[-.25*width,.031,z-width*.09],[.25*width,.031,z+width*.09])
    }
  }
  return b
}
function makeBoot(board,accent){
  const b=new Parts()
  b.block(black,0,.052,-.022,.136,.047,.327,.014)
   .block(silver,0,.069,-.036,.135,.022,.297,.009)
   .block(slate,0,.111,-.049,.137,.10,.285,.042)
   .block(black,0,.117,-.144,.143,.086,.127,.035)
   .add(loft([[.077,.072,.106,-.02],[.14,.079,.106,-.027],[.22,.077,.083,-.012],[.303,.085,.093,-.033],[.31,.08,.083,-.033]]),board?slate:dark)
   .block(gray,0,.158,.064,.111,.144,.056,.015,-.13)
   .block(black,0,.202,.073,.102,.021,.046,.004,-.10)
   .block(ivory,0,.214,.092,.062,.006,.006,0,-.1)
   .block(accent,0,.179,.094,.077,.043,.012,.004,-.11)
  for(const y of [.142,.184,.224,.269]){
    b.block(y>.233?accent:silver,0,y,-.126+(y-.142)*.18,.118,.019,.032,.006,-.18)
    for(const s of [-1,1])b.block(gray,s*.058,y,-.081,.018,.022,.083,.005,.25)
  }
  for(const s of [-1,1]){
    b.oval(gray,.075*s,.154,.008,.008,.014,.014)
    b.block(dark,s*.069,.069,.02,.025,.062,.139,.008)
  }
  if(board){
    b.block(black,0,.144,.106,.16,.233,.032,.015,-.19)
    b.block(accent,0,.219,.106,.166,.032,.026,.008,-.19)
    b.block(black,0,.158,-.118,.171,.046,.037,.016)
  }else{
    for(const s of [-1,1])b.block(slate,0,.043,.19*s-.031,.114,.051,.125,.009)
    b.block(black,0,.067,.158,.105,.092,.105,.011)
    b.block(accent,0,.11,.161,.087,.015,.065,.006)
    b.block(gray,0,.072,-.221,.115,.072,.087,.018)
    b.block(accent,0,.101,-.221,.094,.015,.057,.005)
  }
  for(const s of [-1,1]){
    for(let i=0;i<4;i++)b.block('#555e6a',.065*s,.089,.019*i-.032,.026,.012,.008)
    b.line('#758293',.0028,[.074*s,.11,-.127],[.073*s,.124,-.093],[.074*s,.142,-.039])
  }
  return b
}
function makeGlove(accent,s){
  const b=new Parts()
  b.oval(black,0,.007,0,.052,.077,.065)
  b.block(slate,.026*s,.002,.004,.062,.091,.087,.023,-.2)
  b.oval(dark,-s*.029,.02,-.038,.031,.045,.042,.36)
  for(let i=0;i<4;i++)b.oval(black,.003,-.041+i*.021,-.041,.042,.015,.026,.05)
  b.block(accent,s*.057,.022,.008,.009,.012,.041,.003)
  return b
}
function makePole(accent){
  const b=new Parts()
  b.bar(black,.016,[0,.068,0],[0,-.112,0],.018,10)
   .bar(slate,.009,[0,-.1,0],[0,-1.12,0],.006,8)
   .bar(accent,.0095,[0,-.128,0],[0,-.36,0],.0088,8)
   .bar(ivory,.0095,[0,-.38,0],[0,-.412,0])
   .bar(silver,.0055,[0,-1.11,0],[0,-1.20,0],.003)
   .add(new T.CylinderGeometry(.047,.042,.009,12),black,0,-1.105,0)
  b.line(black,.005,[0,.046,.009],[0,.021,.102],[0,-.084,.083],[0,-.091,0])
  return b
}
function makeBody(c) {
  const b=new Parts(),shell=c.jacket,shade=tint(shell,.56),lite=tint(shell,1.14)
  const profile=[[-.083,.167,.139,.002],[-.074,.209,.157,.002],[-.064,.219,.161,.007],[-.048,.22,.160,.002],[-.032,.211,.161],[-.014,.211,.161],[.01,.197,.15],[.027,.199,.138],[.05,.19,.141],[.072,.193,.143],[.081,.184,.143],[.097,.188,.135],[.119,.181,.135],[.145,.183,.142],[.168,.188,.138],[.195,.188,.143],[.226,.202,.146],[.264,.209,.155],[.294,.214,.16],[.345,.218,.155],[.371,.216,.154],[.414,.222,.148],[.439,.225,.141],[.465,.223,.134],[.492,.212,.13],[.513,.18,.12],[.54,.123,.10],[.544,.093,.095]]
  b.add(loft(profile,40,(v,i,a)=>{
    const f=(.0031+.0051*(1-smooth(6,16,i)))*sin(5*a+1.4*i)
    if(i<8){v.z-=.019*max(0,-sin(a))*(1-i/8);v.x*=1.035}
    v.x+=cos(a)*f
    v.z+=sin(a)*f+.004*sin(9*a-i*.58)
    v.y+=.009*sin(a*3+i*.40)+.005*sin(a*6+i*.5)
    return v
  }),shell)
  b.add(loft([[-.086,.163,.13,.002],[-.079,.215,.159,.002],[-.065,.222,.167,.004],[-.057,.217,.157,.004]],32),shade)
  // Baffled high collar, folded storm hood, continuous zip and storm flaps.
  b.add(loft([[.44,.151,.124],[.505,.141,.134],[.57,.146,.143,-.018],[.612,.135,.132,-.025],[.617,.112,.112,-.025]],32),shell)
  b.add(loft([[.585,.121,.128,-.023],[.618,.126,.126,-.023],[.629,.108,.106,-.023]],32),dark)
  b.oval(shade,0,.485,.114,.189,.089,.096,.3)
  b.oval(lite,0,.51,.105,.186,.085,.112,.30)
  b.oval(shell,0,.533,.101,.16,.076,.107,.38)
  b.line(shade,.005,[-.152,.536,.15],[-.098,.544,.194],[0,.552,.202],[.091,.53,.194],[.144,.53,.164])
  const zipper=[[-.003,-.079,-.159],[-.004,-.014,-.165],[0,.072,-.147],[0,.15,-.148],[0,.25,-.159],[0,.303,-.166],[0,.39,-.152],[0,.438,-.149],[0,.50,-.139],[0,.571,-.165],[0,.61,-.159]]
  b.line(dark,.0062,...zipper)
  b.block(silver,0,.565,-.169,.013,.051,.007,.002,.07)
  for(const s of [-1,1]){
    b.line(shade,.003,[s*.135,-.07,-.106],[s*.132,.109,-.100],[s*.14,.219,-.103],[s*.161,.307,-.102],[s*.175,.376,-.09])
    b.line(dark,.005,[s*.11,.00,-.132],[s*.127,.074,-.113],[s*.145,.165,-.102])
    b.block(black,s*.148,.149,-.102,.01,.033,.006,.002,-.08,.57*s,.09*s)
    b.line(lite,.003,[s*.116,.48,-.105],[s*.165,.45,-.105],[s*.198,.427,-.075])
  }
  b.line(shade,.005,[.071,.219,-.144],[.068,.31,-.157],[.076,.374,-.144])
  insignia(b,-.082,.358,-.157,.057,-1)
  if(c.pack!=='#ffffff'){
    const pack=c.pack
    for(const s of [-1,1]){
      // Shoulder webbing and hip belt.
      const strap=[[s*.128,.282,.174],[s*.177,.461,.089],[s*.161,.51,.021],[s*.146,.504,-.078],[s*.151,.451,-.115],[s*.164,.336,-.121],[s*.181,.21,-.08],[s*.191,.14,.048],[s*.142,.115,.163]]
      b.line(dark,.027,...strap)
      b.line(slate,.012,...strap.map(([x,y,z])=>[x+.017*s,y+.01,z]))
      b.block(black,.168*s,.287,-.121,.049,.047,.026,.004,.12,.48*-s)
      b.block(gray,.164*s,.291,-.137,.041,.013,.013,.003,.10,.48*-s)
      b.line(dark,.013,[s*.159,.339,-.137],[s*.067,.327,-.169],[0,.328,-.173])
      b.line(black,.019,[s*.141,.084,.171],[s*.196,.086,.053],[s*.171,.088,-.074],[s*.095,.084,-.13],[0,.082,-.152])
    }
    b.block(dark,0,.083,-.157,.071,.045,.018,.004)
    b.block(slate,.005,.329,-.18,.045,.033,.017,.004)
    b.line(dark,.011,[-.039,.485,.197],[-.036,.54,.201],[.032,.54,.201],[.039,.486,.197])
    b.block(black,0,.267,.176,.321,.46,.155,.066,-.045)
    b.block(pack,0,.28,.214,.293,.467,.163,.072,-.038)
    b.block(tint(pack,.76),0,.184,.259,.265,.251,.102,.044,-.045)
    b.block(tint(pack,1.43),0,.31,.265,.241,.283,.09,.044,-.058)
    b.block(pack,0,.291,.29,.216,.283,.076,.037,-.029)
    b.line(black,.005,[-.108,.168,.3],[-.115,.33,.299],[-.104,.413,.298],[0,.449,.293],[.104,.413,.298],[.115,.328,.299],[.109,.166,.305])
    b.block(dark,0,.123,.298,.231,.065,.029,.014,-.062)
    for(const s of [-1,1]){
      b.block(black,.117*s,.202,.28,.021,.246,.044,.006,-.053,.04*s)
      b.block(black,.139*s,.238,.253,.041,.029,.109,.004,-.025,-s*.27)
      b.block(slate,.139*s,.24,.302,.034,.035,.021,.005,0,.34*s)
      b.block(gray,.109*s,.171,.307,.011,.056,.008,0,0,0,.04*s)
      b.block(citron,.078*s,.367,.329,.008,.053,.006,.002,.06)
      b.block(dark,.072*s,.212,.329,.013,.086,.01)
      for(const dy of [-.023,.015])b.block(tint(pack,1.5),.072*s,.211+dy,.336,.014,.008,.008)
    }
    insignia(b,0,.35,.334,.068,1,ivory)
    b.block(citron,0,.131,.316,.076,.009,.007)
    b.block(gray,0,.302,.331,.048,.005,.007)
    b.block(slate,0,.084,.308,.087,.02,.007,.002)
  } else {
    insignia(b,0,.34,.165,.148,1,ivory)
  }
  return b
}

function makeHead(parent,c,env,mat) {
  const b=new Parts(),helmet=c.helmet
  // Balaclava, brow, neck, ear pads and a wrapped helmet strap.
  b.oval(dark,0,-.046,-.014,.109,.145,.119)
   .oval(black,0,-.024,-.051,.096,.11,.108)
   .oval(dark,0,-.081,-.095,.086,.065,.069)
   .oval(slate,0,-.037,-.14,.022,.024,.029)
  for(const s of [-1,1]){
    b.oval(black,.109*s,-.02,-.012,.023,.075,.066,.18)
     .oval(dark,.116*s,-.025,.002,.024,.062,.053,.08)
     .oval(slate,.131*s,-.027,.007,.01,.039,.035)
    b.line(dark,.009,[.124*s,-.038,.012],[.091*s,-.119,-.016],[.025*s,-.151,-.051])
    b.block(black,.1*s,-.089,-.013,.022,.023,.032,.005,.22)
  }
  const shell=[[-.055,.06,.079,.062],[-.038,.103,.108,.028],[-.011,.126,.128,.01],[.02,.134,.149],[.047,.137,.154],[.070,.137,.158,-.007],[.092,.131,.152,-.008],[.11,.119,.134,-.006],[.13,.099,.108],[.143,.078,.085],[.152,.051,.056],[.157,.018,.016],[.158,.002,.002]]
  const lift=(v,i,a)=>{v.y+=smooth(6,0,i)*.073*max(0,-sin(a));return v}
  b.add(loft(shell,42,lift),helmet)
  b.add(loft([[-.043,.075,.085,.052],[-.021,.125,.129,.012],[.018,.136,.152,-.001],[.042,.139,.156,-.002]],42,lift),black)
  b.oval(dark,0,.070,-.118,.126,.015,.068,.03)
  b.oval(helmet,0,.078,-.118,.126,.016,.067,.03)
  for(const s of [-1,1]){
    for(const j of [0,1,2]){
      b.oval(black,s*(.048+.012*j),.144-.0048*j,.032-j*.009,.0046,.0035,.038,-.15,.10*s,-.34*s)
    }
    b.oval(black,.116*s,.09,.046,.004,.006,.021,-.3,.38*s,-.22*s)
    b.oval(slate,.116*s,.087,.045,.004,.002,.017,-.3,.38*s,-.22*s)
    b.block(silver,.137*s,.046,.003,.005,.013,.041,.002,.02)
  }
  b.block(dark,0,.023,.151,.039,.062,.018,.004,-.07)
  b.block(gray,0,.01,.163,.024,.029,.006)
  b.block(ivory,0,.076,.148,.046,.007,.006,.003,-.26)
  // A dark gasket and a separate, curved reflective lens.
  for(const s of [-1,1]){
    const strap=[[s*.106,.006,-.118],[s*.139,.009,-.054],[s*.138,.010,.031],[s*.11,.012,.1],[s*.052,.014,.141],[0,.014,.15]]
    for(let j=-2;j<=2;j++)b.line((j===-2||j===2)?black:dark,.007,...strap.map(([x,y,z])=>[x,y+.009*j,z]))
    b.block(ivory,s*.145,.013,-.009,.006,.011,.037,.002,.16)
    b.block(c.deck,s*.145,.012,.037,.006,.013,.016,.002,.16)
    b.oval(black,s*.094,.007,-.113,.029,.057,.031,.02)
  }
  function shield(w,h,z){
    const p=[],idx=[],uv=[],g=new T.BufferGeometry(),n=44,jmax=8
    for(let i=0;i<=n;i++){
      const t=i/n*2-1,r=abs(t),x=w*Math.sin(t*1.16)
      const edge=r>.84?sqrt(max(.02,1-((r-.84)/.16)**2)):1
      for(let j=0;j<=jmax;j++){
        const v=j/jmax
        const yy=.009+h*edge*(2*v-1)+.016*(1-v)*Math.exp(-t*t*19)
        p.push(x,yy,-z*Math.cos(t*1.014)-.018+(.009*v*v-.006*v)-.005*Math.sin(v*PI))
        uv.push(i/n,v)
        if(i<n&&j<jmax){
          const k=i*(jmax+1)+j
          idx.push(k,k+1,k+jmax+1,k+jmax+1,k+1,k+jmax+2)
        }
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  b.add(shield(.14,.060,.165),dark)
  b.mesh(parent,mat)
  const goggle=new T.ShaderMaterial({
    uniforms:{ peaks:{value:env},tint:{value:new T.Color(c.goggles)} },
    vertexShader:`
      varying vec3 V; varying vec3 N; varying vec2 U;
      void main(){
        V=(modelViewMatrix*vec4(position,1.)).xyz;
        N=normalMatrix*normal;
        U=uv;
        gl_Position=projectionMatrix*vec4(V,1.);
      }`,
    fragmentShader:`
      uniform sampler2D peaks;
      uniform vec3 tint;
      varying vec3 V; varying vec3 N; varying vec2 U;
      void main(){
        vec3 r=reflect(normalize(V),normalize(N));
        vec4 m=texture2D(peaks,vec2(.48+.41*r.x,clamp(.51+.45*(U.y-.36)+r.y*.13,.2,.91)));
        vec3 base=mix(mix(tint,.62*tint+.21,U.y),m.rgb*tint*1.65+vec3(.014,.012,.02),.82*m.a);
        base+=.28*pow(1.-abs(dot(normalize(N),normalize(V))),2.);
        base+=vec3(1.,.93,.87)*pow(max(0.,dot(r,normalize(vec3(-.42,.46,.84)))),94.);
        gl_FragColor=vec4(base,1.);
        #include <colorspace_fragment>
      }`
  })
  put(parent,shield(.136,.054,.170),goggle)
}

// Bend each limb through a pole vector. The fixed bone lengths determine the
// joint position. Nothing is parented to an unplanted boot or free-floating knee.
export function solveJoint(a,b,pole,lower,upper) {
  const axis=b.clone().sub(a)
  const d=max(.001,axis.length())
  axis.multiplyScalar(1/d)
  const along=clamp((lower*lower-upper*upper+d*d)/(2*d),0,d)
  const offset=sqrt(max(.000005,lower*lower-along*along))
  const lateral=pole.clone().addScaledVector(axis,-axis.dot(pole)).normalize()
  return a.clone().addScaledVector(axis,along).addScaledVector(lateral,offset)
}
const legShape=[[.035,.064],[.067,.083],[.076,.093],[.095,.092],[.121,.087],[.135,.093],[.16,.092],[.20,.082],[.235,.09],[.264,.083],[.29,.086],[.32,.082],[.354,.081],[.401,.085],[.43,.089],[.46,.09],[.49,.095],[.518,.095],[.546,.093],[.574,.098],[.61,.095],[.64,.1],[.67,.107],[.70,.104],[.74,.108],[.78,.11],[.82,.101],[.87,.094],[.92,.083],[.97,.078],[1,.076],[1.04,.06]]
const armShape=[[.04,.046],[.086,.06],[.103,.061],[.136,.055],[.15,.064],[.19,.066],[.24,.071],[.31,.073],[.35,.074],[.40,.071],[.45,.074],[.48,.078],[.52,.077],[.546,.074],[.59,.08],[.64,.079],[.68,.082],[.73,.081],[.8,.083],[.88,.082],[.94,.084],[1,.079],[1.06,.058],[1.096,.025],[1.10,.005]]
class Flexible {
  constructor(root,isLeg,color,s,mat){
    const profile=isLeg?legShape:armShape,n=18
    const g=loft(profile.map(([t,r])=>[t,r,r]),n)
    this.mesh=put(root,g,mat)
    this.mesh.frustumCulled=false
    this.mesh.geometry.boundingSphere=new T.Sphere(vec(0,.86,0),1.45)
    this.attr=g.attributes.position
    this.attr.setUsage(T.DynamicDrawUsage)
    const co=[],samples=[]
    for(let i=0;i<profile.length;i++){
      const [t,r]=profile[i],ring=[]
      for(let j=0;j<n;j++){
        const a=TAU*j/n, x=cos(a), z=sin(a)
        const seam=(s*x>.91)
        const v=sin(a*3.0+i*1.57+sin(a+i*.63))+sin(a*5+i*.53)*.61
        const crease=1+v*(isLeg?.041:.031)+.017*sin(a*9-i*.54)
        const r2=crease*r
        const shade=(seam?.82:1)*(.936+.107*v)
        const col=tint(color,shade)
        if(isLeg){
          if(t<.14 || (t<.34&&x*s<-.42))col.set(dark)
          else if(t<.148)col.multiplyScalar(.67)
          if(t>.365&&t<.57&&z<-.22)col.multiplyScalar(.81)
          if(t>.93||t>.73&&x*s<-.59)col.multiplyScalar(.65)
          if(t>.64&&t<.74&&s*x>.88&&z<0)col.multiplyScalar(.53)
          if(t>.40&&t<.46&&s*x>.90)col.multiplyScalar(1.28)
          if(t>.663&&t<.804&&x*s>.7)col.multiplyScalar(.74)
          if(t>.772&&t<.82&&x*s>.84)col.multiplyScalar(.79)
        }else {
          if(t<.137)col.set(dark)
          if(t>=.135&&t<.18)col.set(slate)
          if(t>.59&&t<.94&&s*x>.15&&z>.12)col.multiplyScalar(.78)
          if(t>.71&&t<.80&&s*x>.77&&s===-1)col.set(slate)
          if(t>.72&&t<.74&&s*x>.93&&s===-1)col.set(ivory)
          if(t>.29&&t<.38&&s*x>.65&&s===1)col.multiplyScalar(.44)
          if(t>.89&&s*x<-.56)col.multiplyScalar(.55)
        }
        co.push(col.r,col.g,col.b)
        const seamWave=sin(a*2.0+i*.74)*.008+sin(a*5.0+i*.37)*.004
        ring.push([x*r2,z*r2*(isLeg?(1+t*.115):1),seamWave])
      }
      samples.push({t,ring})
    }
    this.samples=samples
    g.setAttribute('color',new T.Float32BufferAttribute(co,3))
  }
  update(a,k,b,right){
    const ab=k.clone().sub(a),bc=b.clone().sub(k)
    const v=vec(),w=vec(),u=vec(),m=vec()
    let index=0
    for(const {t,ring} of this.samples){
      const fac=smooth(.34,.67,t)
      v.copy(ab).lerp(bc,fac).normalize()
      w.crossVectors(right,v).normalize()
      u.crossVectors(v,w).normalize()
      if(t<.5)m.copy(a).addScaledVector(ab,2*t)
      else m.copy(k).addScaledVector(bc,2*t-1)
      if(t>.38&&t<.62)m.addScaledVector(bc,.052*(1-abs(t-.5)/.12)).addScaledVector(ab,-.052*(1-abs(t-.5)/.12))
      for(const [x,z,y] of ring){
        this.attr.setXYZ(index++,m.x+x*u.x+y*v.x+z*w.x,m.y+x*u.y+y*v.y+z*w.y,m.z+x*u.z+y*v.z+z*w.z)
      }
    }
    this.attr.needsUpdate=true
    this.mesh.geometry.computeVertexNormals()
  }
}
function fabric(){
  const cloth=new T.MeshStandardMaterial({roughness:.89,metalness:.012,vertexColors:true})
  cloth.onBeforeCompile=source=>{
    source.vertexShader='varying vec3 vTextile;\n'+source.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTextile=position;')
    source.fragmentShader='varying vec3 vTextile;\n'+source.fragmentShader
    source.fragmentShader=source.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // A subtle ripstop grid follows the seams. Fade it smoothly into
      // the material when it becomes smaller than a screen pixel.
      vec2 p=vec2(vTextile.x+.613*vTextile.z,vTextile.y-.24*vTextile.z);
      vec2 ring=abs(fract(p*71.)-.5);
      float line=1.-smoothstep(.00,.093,min(ring.x,ring.y));
      float gap=1.-smoothstep(.0023,.0065,length(fwidth(p)));
      float pile=fract(sin(dot(floor(p*357.),vec2(11.231,7.845)))*5248.123);
      diffuseColor.rgb*=1.+gap*((pile-.50)*.104-.084*line);
    `).replace('#include <opaque_fragment>',`
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=rim*(diffuseColor.rgb*.25+vec3(.023,.03,.041));
      #include <opaque_fragment>
    `)
  }
  return cloth
}
export class Rider {
  constructor(parent,isBoard,look,env){
    this.root=group(parent)
    this.spinGroup=group(this.root)
    this.board=isBoard
    this.body=group(this.spinGroup)
    this.head=group(this.body,0,.675,-.055)
    const clothes=fabric()
    const gear=new T.MeshStandardMaterial({roughness:.45,metalness:.23,vertexColors:true})
    gear.side=T.DoubleSide
    const color=Object.fromEntries(Object.keys(colors).map(k=>[k,colors[k][look[k]]?.[1]||colors[k][0][1]]))
    this.colors=color
    makeBody(color).mesh(this.body,clothes)
    makeHead(this.head,color,env,gear)
    const trouser=new Parts()
    trouser.oval(color.pants,0,-.048,-.003,.18,.128,.123)
    trouser.mesh(this.body,clothes)
    this.parts=[]
    this.boardBase=group(this.spinGroup)
    if(isBoard)makeDeck(.308,1.63,true,color.deck).mesh(this.boardBase,gear)
    for(const s of [-1,1]){
      const base=group(isBoard?this.boardBase:this.spinGroup),boot=group(base)
      if(!isBoard)makeDeck(.129,1.85,false,color.deck).mesh(base,gear)
      makeBoot(isBoard,color.deck).mesh(boot,gear)
      const glove=makeGlove(color.deck,s).mesh(this.spinGroup,clothes)
      const pole=!isBoard?makePole(color.deck).mesh(this.spinGroup,gear):null
      this.parts.push({s,base,boot,glove,pole,
        leg:new Flexible(this.spinGroup,true,color.pants,s,clothes),
        arm:new Flexible(this.spinGroup,false,color.jacket,s,clothes)})
    }
    this.pose(0)
  }
  pose(time,state=null,mode='menu'){
    const riding=mode==='ride', r=riding?state:null,board=this.board
    const glide=r?clamp(r.speed/17):0, speed=glide*glide*(3-2*glide)
    const reversed=r?.switch?-1:1
    // A lost edge puts the rider on the uphill hip with the skis or board
    // across the slope: the same lean as a carve taken past the point of
    // balance, held until the slide slows and they push back up.
    const downTime=r?.down||0
    const fallen=downTime>0?smooth(0,.17,1.25-downTime)*smooth(0,.45,downTime):0
    const fallSide=(r?.downSide||1)*reversed
    const edge=mix((r?.edge||0)*reversed,fallSide,fallen)
    const lean=mix((r?.lean??r?.edge??0)*reversed,fallSide,fallen)
    // Inclination grows faster than the edge signal near the limit, where
    // a rider holding two g is laid over well past forty-five degrees.
    const deep=1+.36*edge*edge
    const toe=board?max(0,lean):0, heel=board?max(0,-lean):0
    const wobble=r?.wobble||0
    const grab=r?.grab||0, grabKind=r?.grabKind||0
    const transfer=(r?.edgeRate||0)*reversed
    const mass=abs(lean), pressure=r?.press??mass
    const air=smooth(.002,.84,r?.jump||0)
    const tuck=(r?.tuck||0)*(1-.83*air),brake=(r?.brake||0)*(1-air)
    const load=r?.terrainLoad||0,land=r?.land||0,pop=r?.takeoff||0
    const prepare=r?.launch>0?1-clamp(r.launch/.088):0
    const elapsed=r?.time??time
    const shake=sin(elapsed*13.7),sway=sin(elapsed*9.3+1.1)
    const stroke=(r?.pumping||0)*(1-.74*abs(edge))
    const plant=sin(elapsed*7.82-.57)
    const breathe=sin(time*2.17+.38)
    const rough=r?sin(r.d*1.32)*.006+sin(r.d*.78-.25)*.008:0
    const quiet=riding?0:sin(time*.83+.45)
    const airborneTurn=clamp((r?.spinVelocity||0)/7.4,-1,1)
    const bounce=.0055*breathe+.013*quiet+speed*rough+.041*pop
    const stance=(board?.09:.100)*speed+(board?.049:.122)*mass+(board?.041:.053)*pressure
    // Draw the knees up ahead of contact instead of snapping into a squat.
    const anticipate=r&&!r.contact&&r.vy<0?smooth(.04,.34,r.air)*(1-smooth(.1,1.18,r.jump)):0
    // Heel side is a seat on a low chair. Toe side drives both knees at
    // the snow with the hips forward over the edge and the back long.
    const compress=stance+.052*anticipate+.113*(r?.bump||0)+.105*tuck+.175*land+.087*prepare+.081*brake+.139*air+.051*load+.026*stroke*plant
      +.07*heel+.04*toe+.15*grab+.05*wobble*(1+shake)
    const crouch=clamp(compress,-.014,(board?.309:.389)+.14*grab+.05*heel)
    const upright=board?max(.643+.091*abs(edge)+.03*toe-.21*grab,.93-crouch+bounce):.982-crouch+bounce
    const pelvisY=mix(upright,board?.42:.37,fallen)
    const bodySway=lean*((board?.434:.484)+.11*toe)*mix(1,deep,.55)+.042*edge-.018*transfer+.05*wobble*sway+.17*fallen*fallSide
    const back=board?.007+.052*brake-.036*speed+.034*air:.038+.026*speed+.44*crouch-.049*stroke*plant-.07*wobble
    const hips=vec(bodySway+.019*quiet-(board?.039+.223*crouch:0),pelvisY,back)
    const stanceYaw=board?-1.37+.082*lean:lean*.238+transfer*.045
    const pelvisRight=vec(1,0,0).applyQuaternion(axisY(stanceYaw))
    const pelvisPitch=board?.014*transfer-.045*lean:-.048*lean
    this.spinGroup.rotation.y=(reversed<0?PI:0)+(r?.spin||0)-(r?.skid||0)
    const skew=(r?.skid||0)*reversed
    const boardRoll=-(.578*edge*deep-.361*skew*(1-fallen))*(1-air)
    // Pull the board up to the hand. A tail grab pokes the nose down.
    this.boardBase.rotation.set(air*(.091*sin(elapsed*4.3)-.085)-(grabKind===3?.34:grabKind===0?-.1:.08)*grab,0,boardRoll+(grabKind===2?.3:grabKind<2?-.24:0)*grab,'YXZ')
    this.boardBase.position.y=.122*abs(sin(boardRoll))+.012*air+.17*grab

    // Mount first, then solve both legs against the same pelvis. The
    // outside leg sets the highest reachable hip position during a carve.
    for(const part of this.parts){
      const {s,base}=part
      const inside=s*edge
      if(board){
        base.position.set(0,0,.281*s)
        base.rotation.y=-PI/2-.252*s
      }else{
        // A learner's plough is the same shape as the braking wedge, held all the way down.
        const plough=(r?.wedge||0)*(1-air)
        const wedge=max(brake*(1-clamp(abs(skew)*1.5)),1.6*plough)
        const amount=-(.55*edge*deep+.082*lean+s*wedge*.22-.34*skew*(1-fallen))*(1-air)
        const spread=.186+.022*speed+.135*max(brake,plough)-.021*tuck+.043*air+.021*mass+.05*wobble
        // Each grab has its own shape: a safety tucks both skis up level,
        // a mute crosses the tips, a japan folds one knee in behind, and
        // a tail grab drops the tips so the tail comes up to the hand.
        const cross=grabKind===1?.4*grab:0
        const fold=grabKind===2&&s>0?grab:0
        const tips=grabKind===3?-.42*grab:0
        // Inside boot leads. A snowplough brings the tips together.
        base.rotation.set(air*(s*.079+.073)+tips+.3*fold,s*wedge*.18-edge*.021+s*stroke*plant*.047+s*air*.084-s*cross+.5*fold,amount-.35*fold,'YXZ')
        base.position.set(s*spread-.1*fold,.049*abs(sin(amount))+.031*air*(1+s)+.15*grab+.1*fold,s*(.022-.109*lean+.031*air+.056*stroke*plant)+.12*fold)
      }
      const ankle=vec(0,.171,-.008).applyQuaternion(base.quaternion).add(base.position)
      const footRight=vec(1,0,0).applyQuaternion(base.quaternion)
      const bend=vec(0,0,-1).applyQuaternion(base.quaternion)
      if(board){
        ankle.applyQuaternion(this.boardBase.quaternion).add(this.boardBase.position)
        footRight.applyQuaternion(this.boardBase.quaternion)
        bend.applyQuaternion(this.boardBase.quaternion)
        bend.z+=s*.147-.072*edge+.071*airborneTurn
        bend.x+=.42*toe-.12*heel
        bend.multiplyScalar(.63).add(vec(0,.92,0).applyQuaternion(this.boardBase.quaternion))
      }else{
        bend.x+=edge*.61+.21*transfer+s*(.07+.17*brake+.079*air)
      }
      const offset=pelvisRight.clone().multiplyScalar(s*.098)
      offset.y+=s*pelvisPitch
      if(!board)offset.z+=.027+.021*speed
      const dx=hips.x+offset.x-ankle.x, dz=hips.z+offset.z-ankle.z
      const reach=sqrt(max(.01,.863*.863-dx*dx-dz*dz))
      hips.y=min(hips.y,ankle.y+reach-offset.y)
      part.ankle=ankle
      part.offset=offset
      part.bend=bend
      part.footRight=footRight
    }

    const shoulderCounter=board?-.961+.20*lean-.132*transfer:.267*lean+.075*transfer
    const backwards=reversed<0&&!board
    const torsoAngle=shoulderCounter+skew*(board?.57:.4)+(riding?.095*airborneTurn:board?.056+.057*quiet:-.077+.038*quiet)+(backwards?.56:0)
    const bodyPitch=(board?.181:.161)+speed*(board?.18:.264)+tuck*(board?.18:.452)+.107*land+.097*brake+.115*prepare+.044*mass+.116*air+.088*stroke*plant
      -.15*toe+.1*heel+(board?.3:.36)*grab+wobble*(.11*shake-.17)-(board?.1:.3)*fallen
    const sideBend=-(board?.331:.26)*lean-.081*edge+.027*quiet+.07*wobble*sway-.5*fallen*fallSide
    // Rotate around the fall line as well as the athlete's local waist.
    // This preserves a counter-rotated chest above the downhill ski.
    this.body.position.copy(hips)
    this.body.quaternion.setFromAxisAngle(vec(0,0,1),sideBend)
      .multiply(axisY(torsoAngle,bodyPitch))
    const watch=riding?-(r.gaze||0)-.11*transfer+.49*skew:.55+.15*sin(time*.69)
    const aim=board?(reversed<0?-1.18:.95)+watch*.57-.17*lean:backwards?1.04:watch-.21*lean
    this.head.rotation.set(bodyPitch*.83-(riding?.067:.021)+.023*quiet,mode==='edit'?(board?.89:.11):clamp(aim,-1.23,1.23),-.65*sideBend,'YXZ')
    const torsoRight=vec(1,0,0).applyQuaternion(this.body.quaternion)
    const torsoFront=vec(0,0,-1).applyQuaternion(this.body.quaternion)
    for(const part of this.parts){
      const {s,glove,pole,leg,arm,ankle,offset,bend,footRight}=part
      const hip=hips.clone().add(offset)
      const knee=solveJoint(ankle,hip,bend,.428,.444)
      part.knee=knee
      part.hip=hip
      leg.update(ankle,knee,hip,footRight)
      const shoulder=vec(.19*s,.443,.011).applyQuaternion(this.body.quaternion).add(hips)
      const leading=board?-s*reversed:s*edge
      const follow=sin(elapsed*3.09+s*.7)*.019+sin(time*1.73+s*2.1)*.012
      const plantSide=clamp(.82*abs(transfer)-s*transfer)
      const armWidth=board?
         .321+.114*mass+.122*air+.061*brake-.062*tuck+.058*leading*edge:
         .134+.099*mass+.24*air+.073*brake-.185*tuck+.005*quiet
      const forward=board?
         .096-.08*leading+.104*edge+.09*airborneTurn*s+.084*tuck:
         .266+.153*tuck+.086*plantSide-.036*brake+s*(.103*edge+.075*transfer)-.29*stroke*plant
      const palm=shoulder.clone().addScaledVector(torsoRight,s*(armWidth+follow)-edge*.024)
        .addScaledVector(torsoFront,forward+follow)
      const drop=board?
        -.374+.111*speed+.205*air+.052*brake-.19*lean*s+.096*airborneTurn*s+.057*leading:
        -.46+.112*speed+.209*air+.266*tuck-.074*edge*s+.026*land+.101*stroke*(1-abs(plant))-.091*plantSide
      palm.y+=drop+.018*breathe+.023*quiet*s
      // During a low carve the trailing hand approaches the snow without
      // dragging the shoulder below the hips. Pull both hands in for a spin.
      if(board){
        const trail=clamp(-leading)
        palm.y-=trail*mass*.19
        palm.x+=lean*.24*trail+.034*transfer
      }
      if(airborneTurn){
        palm.lerp(hips.clone().add(vec(.19*s,.32,-.34)),abs(airborneTurn)*.86)
      }
      // Saving a stumble: both arms fly out and circle against the fall.
      if(wobble){
        palm.addScaledVector(torsoRight,s*.2*wobble)
        palm.y+=wobble*(.24+.15*sin(elapsed*11.3+s*2.6))
      }
      if(fallen){
        // The uphill hand drags in the snow and the other one balances.
        const uphill=s*fallSide>0||board
        palm.x+=fallSide*.22*fallen
        palm.y=mix(palm.y,uphill?.09:hips.y+.5,fallen)
      }
      if(grab){
        let hold=null
        if(board){
          // Indy: back hand, toe edge. Mute: front hand, toe edge. Melon:
          // front hand, heel edge. Tail: back hand on the tail.
          const hand=grabKind===0||grabKind===3?1:-1
          if(s===hand)hold=vec(grabKind===2?-.17:grabKind===3?0:.17,.035,grabKind===3?.78:grabKind===0?.07:-.08)
            .applyQuaternion(this.boardBase.quaternion).add(this.boardBase.position)
        }else{
          const right=this.parts[1].base,left=this.parts[0].base
          if(grabKind===0&&s>0)hold=vec(.085,.075,.04).applyQuaternion(right.quaternion).add(right.position)
          if(grabKind===1&&s>0)hold=vec(.02,.075,-.36).applyQuaternion(left.quaternion).add(left.position)
          if(grabKind===2&&s<0)hold=vec(-.07,.085,.14).applyQuaternion(right.quaternion).add(right.position)
          if(grabKind===3&&s>0)hold=vec(0,.05,.56).applyQuaternion(right.quaternion).add(right.position)
        }
        if(hold)palm.lerp(hold,grab)
        else{
          // The free arm goes out and up for balance and for style.
          palm.addScaledVector(torsoRight,s*.16*grab)
          palm.y+=.2*grab
        }
      }
      palm.y=max(.072,palm.y)
      const delta=palm.clone().sub(shoulder)
      palm.copy(shoulder).add(delta.setLength(clamp(delta.length(),.22,.631)))
      const elbowPole=torsoRight.clone().multiplyScalar(s*(.40+.19*tuck)).addScaledVector(torsoFront,-1)
      elbowPole.y-=.51+.25*tuck
      const elbow=solveJoint(palm,shoulder,elbowPole,.32,.325)
      part.shoulder=shoulder
      part.elbow=elbow
      arm.update(palm,elbow,shoulder,torsoRight)
      glove.position.copy(palm)
      glove.rotation.set(-.39-.28*tuck+.25*air,torsoAngle+s*.18,s*.18+.23*edge)
      if(pole){
        pole.position.copy(palm)
        const poleY=clamp((palm.y+.018)/1.20,.16,.997)
        const trail=Math.acos(poleY)
        const clear=speed*.153+.213*tuck+.28*air+.076*brake
        const contact=max(plantSide,.79*stroke*clamp(plant+.32))
        const poleAng=min(1.62,trail+clear*(1-contact)+.29*stroke*max(0,-plant))
        pole.rotation.set(-poleAng,s*(.268+.21*plantSide+.13*brake)+.119*edge+(backwards?PI:0),0,'YXZ')
      }
    }
  }
  firstPerson(enabled){
    this.body.visible=!enabled
    for(const part of this.parts){
      part.leg.mesh.visible=part.arm.mesh.visible=part.glove.visible=!enabled
      if(part.pole)part.pole.visible=!enabled
    }
  }
  dispose(){disposeTree(this.root)}
}
