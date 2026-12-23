// The crowd's bodies, modelled bone by bone (crowd-pose.js) from the same tables at three levels: 0 far, 1 near, 2 the
// nearest few on High and Ultra. One shape sampled more or less finely, so a change of level does not change the person.
import * as T from 'three'
import {Parts,loft,tube,PI} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'
import {PELVIS,SPINE,CHEST,NECK,HEAD,HEM,THIGH,KNEE,SHIN,FOOT,SKI,SHOULDER,UPPER,ELBOW,FORE,HAND,POLE,TOOL,GROUND,at,upper,fore,shin,ankle} from './crowd-pose.js'

const {sin,cos,abs,max,min,sqrt,exp}=Math
const ink='#182638',boot='#1b222b',sole='#0d1116',metal='#8798ab',trim='#dfebed'
// Dye slots by joint.z: 1 jacket, 2 trousers, 3 helmet, 4 ski, 5 skin, 6 hair, 7 lens, 8 buff or pack.
const fabric=['#ffffff','#ff0000','#00ff00','#00ffff','#0000ff','#d79870','#462b1d','#39799c','#273752']
// Rows of [height, half width, half depth, set forward], read at any height through a smooth curve.
function row(table,y){
  let i=0
  while(i<table.length-2&&table[i+1][0]<y)i++
  const k=clamp((y-table[i][0])/(table[i+1][0]-table[i][0])),get=(q,j)=>table[clamp(q,0,table.length-1)][j]??0
  return [y,...[1,2,3].map(j=>{const a=get(i-1,j),b=get(i,j),c=get(i+1,j),d=get(i+2,j)
    // Keep to the values either side: no overshoot at a hem.
    return clamp(b+.5*k*(c-a+k*(2*a-5*b+4*c-d+k*(3*(b-c)+d-a))),min(b,c),max(b,c))})]
}
const coat=[[-.165,.15,.12,.004],[-.155,.196,.165,.006],[-.09,.2,.168,.004],[0,.192,.152,-.006],[.1,.182,.133,-.004],[.17,.18,.129,0],[.26,.187,.134,.002],[.35,.2,.137,-.002],[.42,.2,.124,-.01],[.465,.184,.108,-.016],[.5,.138,.094,-.016],[.53,.094,.084,-.01],[.555,.083,.082,-.002],[.6,.079,.081,.006]]
const sleeve=[[-.243,.036,.037],[-.236,.049,.05],[-.2,.048,.049],[-.13,.052,.053],[-.05,.057,.059],[0,.059,.063,-.004],[.06,.059,.062],[.14,.063,.067],[.21,.066,.072],[.26,.061,.068],[.3,.046,.053],[.322,.012,.014]]
const leg=[[-.42,.06,.07,.004],[-.345,.07,.076,.004],[-.337,.084,.093,.004],[-.28,.077,.083,-.002],[-.2,.072,.077,-.01],[-.11,.073,.079,-.01],[-.05,.073,.079,-.003],[0,.076,.083,.003],[.05,.077,.083,.004],[.13,.083,.089,.002],[.22,.09,.097],[.3,.088,.095,-.006],[.38,.076,.078,-.014],[.44,.055,.05,-.02]]
// The front of the skirt goes with the thighs, the back hangs over the seat.
const onCoat=(y,x,z)=>y<.05?[PELVIS,HEM,smooth(.05,-.12,y)*mix(.25,1,smooth(-.08,.08,z))]:y<.2?[PELVIS,SPINE,smooth(.04,.2,y)]:[SPINE,CHEST,smooth(.2,.36,y)]
const onLimb=(a,m,c,r)=>(y)=>y>0?[m,a,smooth(0,r,y)]:[m,c,smooth(0,-r,y)]
// A height for the snow side of a ski or a board: a strip of stations [along 0..1, width factor, lift] ; `base` closes it underneath, where the tip turns up.
function plank(w,L,h,stations,base){
  const pos=[],cut=[],idx=[]
  stations.forEach(([a,k,lift],i)=>{
    for(const [sx,top] of [[-1,1],[1,1],[-1,0],[1,0]]){pos.push(sx*w/2*k,lift+h*top,(a-.5)*L);cut.push(sx,top,a)}
    if(i){const p=4*i-4,q=4*i;idx.push(p,q,p+1,p+1,q,q+1,p+2,q+2,p,p,q+2,q,p+1,q+1,p+3,p+3,q+1,q+3);if(base)idx.push(p+2,p+3,q+2,p+3,q+3,q+2)}
  })
  const e=pos.length/3-4
  if(base)idx.push(2,1,3,2,0,1,e+2,e+3,e+1,e+2,e+1,e)
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  return {g,cut}
}
// The front of a goggle: a curved band [half width, half height, radius], less round for a smaller `flat`, with a notch for the nose. Faces +z.
// `span` is how much of the way round it goes, `back` how far its rim is turned back to the face.
function shield(w,h,z,n,m,y0,flat=1,span=1,back=0){
  const p=[],uv=[],idx=[]
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    const t=2*i/n-1,r=abs(t),q=back?[0,.1,.5,.9,1][j]:j/m,u=t*span,rim=i%n&&j%m?0:back,edge=r>.7?sqrt(max(.1,1-((r-.7)/.3)**2)):1
    p.push(w*sin(u*1.16),y0+h*edge*(2*q-1)+.018*(1-q)*exp(-u*u*19),z*cos(u*1.02)**flat+.006*sin(q*PI)*edge*edge-rim);uv.push(i/n,q)
    if(i<n&&j<m){const k=i*(m+1)+j;idx.push(k,k+m+1,k+1,k+1,k+m+1,k+m+2)}
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  return g
}
// A flat strap along a path round the body, 2w broad and h thick, its open side to the coat.
function webbing(path,s,w,h,n){
  const line=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p))),p=[],uv=[],idx=[],out=new T.Vector3(),side=new T.Vector3()
  for(let i=0;i<=n;i++){
    const at=line.getPoint(i/n)
    out.set(at.x,at.y-min(at.y,.44),at.z).normalize()
    side.crossVectors(line.getTangent(i/n),out).normalize().multiplyScalar(s)
    ;[[-1,-.4],[-.75,1],[.75,1],[1,-.4]].forEach(([a,b],j)=>{
      p.push(...at.clone().addScaledVector(side,a*w).addScaledVector(out,b*h));uv.push(i/n,j/3)
      if(i<n&&j<3){const k=4*i+j;idx.push(...(s>0?[k,k+1,k+4,k+1,k+5,k+4]:[k,k+4,k+1,k+1,k+4,k+5]))}
    })
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()
  return g
}
// Zones (joint.x): 1 torso, 2 head, 3 boot and ski, 4 leg, 5 arm and glove, 6 pole, 7 pack (hidden on some), 0 board.
// `cut` is where a vertex sits on its garment: (cos, sin) round it and how far along (hem to collar 0..1, ankle to hip
// and wrist to shoulder 0..2, tail to tip 0..1); -1 along means plain. `skin` is two bones and the share of the second.
export function body(kind,level){
  const b=new Parts(),tag=[],cut=[],skin=[],far=level===0,seat=kind===3,board=kind===1,ski=kind===0
  const pick=(...a)=>a[level]
  let side=0
  function piece(zone,dye,g,bone,along=null){
    const p=g.attributes.position,uv=g.attributes.uv,count=p.count,own=Array.isArray(along)?along:null
    for(let i=0;i<count;i++){
      const y=p.getY(i),a=uv?uv.getX(i)*(dye===7?1:2)*PI:0
      skin.push(...(typeof bone==='function'?bone(y,p.getX(i),p.getZ(i)):[bone,bone,0]))
      if(own)cut.push(own[3*i],own[3*i+1],own[3*i+2])
      else cut.push(cos(a),sin(a),along?along(y,uv?.getY(i)):-1)
      tag.push(zone,side,typeof dye==='string'?0:dye)
    }
    b.add(g,typeof dye==='string'?dye:fabric[dye])
  }
  // A closed shape read from a table at the given heights. A shape of few sides is let out to cover the round one.
  function shape(table,ys,n,shift=null,open=0){
    const out=1+.6*(1/cos(PI/n)-1),g=loft(ys.map(y=>{const r=row(table,y);return [y,r[1]*out,r[2]*out,r[3]]}),n,shift)
    // Ends that are never seen cost nothing: 1 leaves both open, 2 the lower one, 3 the upper.
    if(open){
      const all=Array.from(g.index.array),wall=(ys.length-1)*n*6
      g.setIndex(open===1?all.slice(0,wall):all.filter((_,i)=>i<wall||((i-wall)%6>2)===(open===2)))
    }
    return g
  }
  const between=(table,k)=>table.flatMap(([y],i)=>i===table.length-1?[y]:Array.from({length:k},(_,j)=>mix(y,table[i+1][0],j/k)))
  const heights=(table,list)=>pick(list,between(table,1),between(table,2))
  // ---- jacket
  const square=(v,i,a)=>{ // flatter front and back than an ellipse, shoulders falling forward of the ears
    const k=.05*sin(2*a)**2
    v.x*=1+k;v.z*=1+k
    // The hem is cut higher over the thighs than behind.
    v.y+=.07*max(0,sin(a))*smooth(-.02,-.15,v.y)
    return v
  }
  piece(1,1,shape(coat,heights(coat,[-.155,.05,.38,.48,.6]),pick(6,16,36),square,far),onCoat,y=>clamp((y+.155)/.777))
  if(!far)piece(1,2,shape([[-.17,.09,.09,.0],[-.12,.15,.11,.002],[.0,.15,.11,.0]],pick(0,[-.17,-.12,0],[-.17,-.15,-.12,-.05,0]),pick(0,8,20),null,1),PELVIS)
  // ---- head: helmet, goggles, face, neck
  const head=(y,x,z)=>[NECK,HEAD,smooth(-.06,.0,y)]
  const jaw=[[-.1,.056,.06,-.012],[-.05,.052,.058,-.004],[-.03,.046,.064,.012],[-.012,.05,.086,.012],[.02,.066,.092,.012],[.06,.076,.096,.012],[.1,.079,.098,.01],[.135,.078,.096,.01]]
  const bell=(q,w)=>exp(-q*q/(w*w))
  const face=v=>{
    if(v.z>.02){
      const x=abs(v.x),y=v.y
      v.z+=.019*bell(x,.013)*smooth(.022,.038,y)*clamp((.108-y)/.062)+.008*bell(x-.042,.024)*bell(y-.048,.024)+.011*bell(x,.022)*bell(y+.012,.012)-.008*bell(x-.03,.016)*bell(y-.083,.016)
    }
    return v
  }
  const crowd=(v,i,a)=>{ // points gather round the nose
    if(!far&&abs(cos(a))>1e-6&&abs(sin(a))>1e-6){
      let d=a-PI/2;if(d>PI)d-=2*PI
      d=Math.sign(d)*PI*(abs(d)/PI)**1.45
      const r=row(jaw,v.y);v.x=r[1]*cos(d+PI/2);v.z=r[3]+r[2]*sin(d+PI/2)
    }
    return face(v)
  }
  const skull=shape(jaw,pick([-.09,.16],[-.09,-.05,-.03,-.015,0,.015,.026,.036,.048,.062,.085,.12],[-.1,-.07,-.05,-.035,-.025,-.015,-.006,.003,.012,.02,.027,.034,.041,.049,.058,.07,.085,.1,.12]),pick(6,14,24),crowd,1)
  // From afar nobody sees the back of the neck, inside buff and helmet.
  if(far)skull.setIndex(Array.from(skull.index.array).filter((_,i)=>i<24||i>=30))
  piece(2,5,skull,head)
  const buff=[[-.115,.066,.07,-.014],[-.06,.068,.074,-.006],[-.03,.066,.086,.006],[0,.071,.107,.012],[.028,.081,.115,.012],[.034,.077,.107,.012]]
  piece(2,8,shape(buff,pick([-.1,.03],between(buff,1),between(buff,2)),pick(4,12,20),(v,i,a)=>{if(far)v.set((v.x-v.z)*.707,v.y,(v.x+v.z)*.707);v.y+=.02*(1-max(0,sin(a)))*smooth(-.03,.03,v.y);return v},1),head)
  const shell=[[.034,.085,.095],[.045,.106,.119],[.08,.111,.127],[.12,.112,.13],[.15,.111,.129],[.18,.103,.121],[.205,.086,.102],[.222,.06,.072],[.231,.032,.038],[.234,.006,.007]]
  // Cut away over the face, down over the ears.
  const lid=(v,i,a)=>{v.y+=max(0,sin(a))**.7*.092*(1-smooth(.034,.15,v.y));return v}
  piece(2,3,shape(shell.map(r=>[...r,.006]),pick([.04,.15,.222],between(shell,1),between(shell,2)),pick(6,15,36),lid,far?2:1),HEAD,y=>clamp((y-.034)/.2))
  // The lining, seen beside the face when the goggles are up.
  if(!far)piece(2,ink,shape([[.03,.08,.088,.004],[.09,.097,.104,.004],[.15,.1,.115,.004]],[.03,.09,.15],12,(v,i,a)=>{v.z=Math.min(v.z,.052+.4*max(0,v.y-.1));return v},1),HEAD,()=>0)
  if(!far)piece(2,ink,shield(.104,.049,.133,pick(0,10,40),pick(0,1,4),.094,pick(1,1,.75),1,pick(0,0,.016)),HEAD)
  piece(2,7,shield(far?.1:.106,far?.042:.038,far?.158:.139,pick(2,8,36),pick(1,2,6),.094,pick(1,1,.75),far?1:.86),HEAD,(y,q)=>q)
  if(!far){
    // A folded hood behind the collar, and long hair down the back of some (the shader puts both away on the others).
    const hood=[[.36,.02,.015,-.14],[.4,.08,.035,-.142],[.47,.105,.05,-.125],[.53,.09,.035,-.095],[.565,.045,.01,-.066]]
    piece(1,1,shape(hood,between(hood,level),pick(0,7,14),v=>{v.z+=.05*(v.x/.1)**2;return v},1),CHEST)
    const hair=[[-.215,.006,.006,-.168],[-.18,.021,.017,-.162],[-.12,.031,.024,-.148],[-.07,.033,.026,-.128],[-.03,.026,.02,-.104],[.03,.04,.03,-.06]]
    piece(2,6,shape(hair,between(hair,level),pick(0,6,14),null,1),head)
  }
  if(level===2){
    // The strap of the helmet, from both ears to under the chin, the tab of the zip at the collar.
    piece(2,ink,tube([[-.086,.05,.008],[-.064,0,.026],[-.047,-.033,.042],[-.022,-.05,.062],[0,-.054,.068],[.022,-.05,.062],[.047,-.033,.042],[.064,0,.026],[.086,.05,.008]],.0042,6),HEAD,()=>.9)
    piece(1,metal,new T.BoxGeometry(.008,.026,.004).rotateX(-.35).translate(0,.482,.09),CHEST)
  }
  // ---- pack
  if(!seat){
    const sack=[[-.02,.1,.05,-.17],[0,.13,.075,-.185],[.12,.145,.09,-.195],[.3,.135,.08,-.185],[.4,.1,.06,-.17],[.42,.05,.03,-.16]]
    piece(7,8,shape(sack,pick([0,.4],between(sack,1),between(sack,2)),pick(4,10,26),v=>{v.z-=.03;return v},far?2:0),y=>[SPINE,CHEST,smooth(0,.3,y)],y=>clamp((y+.02)/.44)) // its foot stays against the back when they bend
    // Its straps lie on the coat, from inside the pack over the shoulder and under the arm back into it.
    const lie=(x,y,way)=>{const [,w,d,z]=row(coat,y);return [x,y,z+way*(d*sqrt(max(0,1-(x/w)**2))+pick(0,.016,.009))]}
    if(!far)for(const s of [-1,1])piece(7,ink,webbing([[.08,.4,-.18],lie(.1,.49,-1),[.102,.524,-.014],lie(.1,.49,1),lie(.1,.42,1),lie(.106,.34,1),lie(.12,.25,1),lie(.146,.17,1),[.196,.1,.02],[.165,.075,-.09],[.09,.06,-.19]].map(([x,y,z])=>[x*s,y,z]),s,.021,.008,pick(0,8,26)),onCoat)
  }
  if(board){
    const deck=plank(.28,1.51,.03,far?[[0,.55,.05],[.14,1,0],[.86,1,0],[1,.55,.05]]:[[0,.1,.062],[.02,.66,.045],[.07,.95,.014],[.2,1,0],[.5,.9,0],[.8,1,0],[.93,.95,.014],[.98,.66,.045],[1,.1,.062]],!far)
    deck.g.translate(0,.016,0);piece(0,4,deck.g,at(SKI,-1),deck.cut)
  }
  for(const s of [-1,1]){
    side=s
    const j=(...n)=>n.map(q=>at(q,s))
    // ---- trousers, boot, ski
    piece(4,2,shape(leg,heights(far?leg:leg.slice(1),[-.42,-.12,.05,.4]),pick(5,9,20),null,far),onLimb(...j(THIGH,KNEE,SHIN),.12),y=>(y+shin)/shin)
    // The shell of the boot is lofted along the foot (z), its cuff goes with the shin.
    const last=[[-.095,.03,.04,-.062],[-.08,.046,.056,-.056],[-.02,.052,.06,-.054],[.05,.051,.046,-.066],[.12,.049,.036,-.076],[.175,.04,.027,-.083],[.195,.018,.012,-.09]]
    const foot=shape(last,pick([-.09,.15],between(last,1),between(last,2)),pick(4,7,14),null,far?2:0)
    foot.applyMatrix4(new T.Matrix4().set(1,0,0,0,0,0,1,0,0,1,0,0,0,0,0,1)) // y and z change places
    const ix=foot.index.array;for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]]
    foot.computeVertexNormals()
    piece(3,boot,foot,at(FOOT,s),y=>clamp((y+.12)/.12))
    if(!far){
      const cuff=[[-.44,.05,.058,.0],[-.4,.054,.064,.0],[-.33,.056,.064,-.002],[-.28,.056,.06,-.006]]
      piece(3,boot,shape(cuff,between(cuff,level),pick(0,9,16),null,1),at(SHIN,s),y=>1+(y+.44)/.16)
      if(level===1)for(let k=0;k<2;k++)piece(3,metal,new T.BoxGeometry(.085,.009,.014).rotateX(.35).translate(0,-.02-.028*k,.066+.034*k),at(FOOT,s))
      if(level===2){
        piece(3,sole,new T.BoxGeometry(.092,.02,.28).translate(0,-.113,.045),at(FOOT,s))
        const over=(x,y0,y1,y2,z)=>[[-x,y0,z-.012],[-.72*x,y1,z],[0,y2,z+.004],[.72*x,y1,z],[x,y0,z-.012]]
        if(board){
          // A soft boot in its binding: two padded straps with ratchets, and the high back behind the calf.
          for(const [x,y0,y1,y2,z] of [[.064,-.1,-.028,-.008,.045],[.058,-.1,-.047,-.033,.128]]){
            piece(3,ink,tube(over(x,y0,y1,y2,z),.011,5),at(FOOT,s))
            piece(3,metal,new T.BoxGeometry(.012,.022,.03).translate(s*.8*x,y1-.018,z),at(FOOT,s))
          }
          piece(3,ink,new T.BoxGeometry(.105,.21,.014).rotateX(-.12).translate(0,-.01,-.108),at(FOOT,s))
        }else{
          // Four buckles, each a strap across with its lever on the outside; and the wide strap round the top.
          for(const [bone,x,y0,y1,y2,z] of [[FOOT,.052,-.075,-.034,-.018,.055],[FOOT,.049,-.082,-.048,-.036,.105],[SHIN,.056,-.375,-.372,-.37,.064],[SHIN,.057,-.33,-.328,-.326,.062]]){
            const shank=bone===SHIN,path=shank?[[-x,y0,.01],[-.7*x,y1,.045],[0,y2,z+.004],[.7*x,y1,.045],[x,y0,.01]]:over(x,y0,y1,y2,z)
            piece(3,sole,tube(path,.0065,4),at(bone,s))
            piece(3,metal,new T.BoxGeometry(.009,.013,.044).rotateY(shank?-s*.5:0).translate(s*(shank?.052:.88*x),shank?y1:y0+.024,shank?.03:z-.004),at(bone,s))
          }
          piece(3,sole,shape([[-.312,.0575,.0665,-.002],[-.286,.0585,.0645,-.005]],[-.312,-.286],16,null,1),at(SHIN,s))
        }
        if(ski){
          // Toe piece and heel piece of the binding, with the lever that lets them out.
          piece(3,sole,new T.BoxGeometry(.066,.042,.05).translate(0,-.083,.222),at(SKI,s))
          piece(3,metal,new T.BoxGeometry(.05,.008,.036).rotateX(.35).translate(0,-.06,.226),at(SKI,s))
          piece(3,sole,new T.BoxGeometry(.056,.055,.06).translate(0,-.077,-.128),at(SKI,s))
          piece(3,metal,new T.BoxGeometry(.034,.008,.062).rotateX(-.45).translate(0,-.036,-.148),at(SKI,s))
        }
      }
    }
    if(ski||seat){
      const blade=plank(.087,1.61,.02,far?[[0,.9,.004],[.82,1,0],[1,.5,.06]]:[[0,.82,.012],[.04,1,0],[.5,.9,0],[.8,1.03,0],[.9,.98,.008],[.955,.86,.034],[.985,.6,.056],[1,.1,.066]],!far)
      blade.g.translate(0,-ankle+.004,.12);piece(3,4,blade.g,at(SKI,s),blade.cut)
    }
    // ---- sleeve and glove
    const arm=onLimb(...j(UPPER,ELBOW,FORE),.09)
    piece(5,1,shape(sleeve,heights(sleeve,[-.236,0,.3]),pick(4,9,22),null,far),y=>y>.17?[at(UPPER,s),at(SHOULDER,s),smooth(.17,.33,y)]:arm(y),y=>y<0?(y+fore)/fore:1+y/upper)
    // A half-closed hand: the back of the glove, then fingers curled round the grip and a thumb.
    const mitt=[[-.108,.012,.016,.022],[-.1,.028,.03,.016],[-.075,.034,.036,.008],[-.045,.035,.034,.002],[-.012,.031,.031],[.012,.036,.036],[.034,.042,.043]]
    const curl=(v)=>{v.z+=.018*smooth(-.04,-.1,v.y);return v},onHand=y=>clamp((y+.11)/.15)
    if(level<2)piece(5,ink,shape(mitt,pick([-.09,.02],between(mitt,1)),pick(4,9),curl,far?3:0),at(HAND,s),onHand)
    if(level===1)piece(5,ink,tube([[-s*.02,-.022,.018],[-s*.032,-.045,.034],[-s*.022,-.07,.046]],.0135,4),at(HAND,s))
    if(level===2){
      // A fist round an upright grip: the back of the hand outward, four fingers one below the other, the thumb over them.
      const palm=[[-.074,.012,.03,.004],[-.066,.02,.037,.004],[-.045,.024,.039,.004],[-.012,.026,.034,.002],[.008,.029,.032],[.024,.037,.039],[.042,.042,.043]]
      piece(5,ink,shape(palm,between(palm,2),16,v=>{v.x+=s*.01*smooth(0,-.05,v.y);return v}),at(HAND,s),onHand)
      for(let k=0;k<4;k++){
        const z=.034-.0205*k,q=k===3?.88:k===1?1.05:1
        piece(5,ink,tube([[s*.02,-.05,z],[s*.022,-.05-.04*q,z],[s*.002,-.056-.052*q,z],[-s*.02,-.054-.04*q,z],[-s*.03,-.064,z],[-s*.018,-.05,z]],k===3?.0098:.0112,7),at(HAND,s),()=>.2)
      }
      piece(5,ink,tube([[-s*.008,-.012,.03],[-s*.026,-.034,.044],[-s*.026,-.062,.05],[-s*.008,-.084,.05]],.0128,7),at(HAND,s),()=>.2)
    }
    // A phone, held up to film (crowd-rig.js shows it only then).
    if(!far&&s>0)piece(8,ink,new T.BoxGeometry(.15,.075,.009).translate(-.05,-.115,.035),at(HAND,s))
    if(!far&&s>0){
      // A piste map, folded down the middle, held out in both hands.
      const g=new T.PlaneGeometry(.44,.3,2,1),p=g.attributes.position,on=[]
      for(let i=0;i<p.count;i++){on.push(p.getX(i)/.44+.5,p.getY(i)/.3+.5,.5);p.setZ(i,.035*(1-abs(p.getX(i))/.22))}
      g.computeVertexNormals()
      const back=g.clone();back.index.array.reverse();back.attributes.normal.array.forEach((v,i,a)=>{a[i]=-v})
      for(const q of [g,back])piece(9,trim,q.translate(-.17,-.13,.05),at(HAND,s),on)
    }
    if(ski){
      const rod=new T.CylinderGeometry(.009,.006,1.16,far?3:6,1,far).translate(0,-.53,0)
      piece(6,metal,rod,at(POLE,s))
      if(!far){piece(6,ink,new T.CylinderGeometry(.045,.045,.01,8).translate(0,-1.05,0),at(POLE,s));piece(6,ink,new T.CylinderGeometry(.016,.015,.12,7).translate(0,.0,0),at(POLE,s))}
    }
  }
  if(kind===0||kind===2){
    // What the staff work with (zones from 10 on, one of them shown at a time: crowd-rig.js). The low hand is at the origin.
    side=0
    const rod=(a,b)=>new T.CylinderGeometry(.013,.013,b-a,far?3:7,1,far).translate(0,(a+b)/2,0),box=(w,h,d,x,y,z,a=0)=>new T.BoxGeometry(w,h,d).rotateX(a).translate(x,y,z)
    piece(10,'#a8763e',rod(-.52,.32),TOOL);piece(10,'#c43324',box(.44,.36,.016,0,-.66,.02,-.16),TOOL)
    if(!far){
      piece(11,'#a8763e',rod(-.96,.36),TOOL);piece(11,'#2f6f9f',box(.42,.05,.06,0,-.97,0),TOOL);piece(11,'#c9a55a',box(.4,.1,.045,0,-1.04,0),TOOL)
      piece(10,ink,box(.13,.026,.03,0,.38,0),TOOL);for(const s of [-1,1])piece(10,ink,box(.02,.08,.026,s*.055,.345,0),TOOL)
      for(const s of [-1,1])piece(10,'#a02a1e',box(.016,.35,.05,s*.215,-.66,.04,-.16),TOOL)
      piece(10,metal,box(.44,.014,.024,0,-.838,.048),TOOL)
      // A mug in the right hand (its z is up when the arm is level) and a camera with a long lens.
      piece(12,'#c43324',new T.CylinderGeometry(.04,.036,.09,10).rotateX(PI/2).translate(-.035,-.075,.035),at(HAND,1))
      piece(12,'#3b2216',new T.CylinderGeometry(.035,.035,.004,10).rotateX(PI/2).translate(-.035,-.075,.079),at(HAND,1))
      // A bowl in the left hand with a spoon in the right one, and something to eat.
      piece(21,'#e9e2d2',new T.CylinderGeometry(.075,.045,.055,pick(0,7,14),1,true).rotateX(PI/2).translate(.03,-.085,.04),at(HAND,-1));piece(21,'#b4582a',new T.CircleGeometry(.068,pick(0,7,14)).translate(.03,-.085,.067),at(HAND,-1))
      piece(21,metal,box(.009,.009,.15,-.03,-.075,.09),at(HAND,1));piece(21,metal,box(.028,.02,.036,-.03,-.075,.17),at(HAND,1))
      piece(23,'#7a5030',new T.CylinderGeometry(.19,.18,.014,pick(0,10,16)),TOOL);for(const [x,z] of [[-.08,.03],[.07,.07],[.03,-.08]])piece(23,'#c43324',new T.CylinderGeometry(.04,.036,.09,pick(0,5,10)).translate(x,.052,z),TOOL)
      piece(22,'#5a3520',box(.022,.035,.075,-.03,-.08,.07),at(HAND,1));piece(22,'#d8b23c',box(.026,.039,.045,-.03,-.08,.045),at(HAND,1))
      piece(13,ink,box(.14,.095,.06,0,0,0),TOOL);piece(13,ink,box(.05,.03,.05,0,.06,0),TOOL)
      piece(13,sole,new T.CylinderGeometry(.036,.032,.13,10).rotateX(PI/2).translate(0,-.005,.09),TOOL);piece(13,'#dfe3e2',new T.CylinderGeometry(.0375,.0375,.012,10).rotateX(PI/2).translate(0,-.005,.12),TOOL)
    }
    // A snowboard under the arm or upright beside them, for those on foot in the skiers' batch (station-queue.js).
    if(kind===0){const deck=plank(.28,1.51,.03,far?[[0,.6,0],[.14,1,0],[.86,1,0],[1,.6,0]]:[[0,.1,.05],[.02,.66,.036],[.07,.95,.01],[.2,1,0],[.5,.9,0],[.8,1,0],[.93,.95,.01],[.98,.66,.036],[1,.1,.05]],!far);piece(18,4,deck.g,TOOL,deck.cut)}
    // A cowbell, hanging from the hand that rings it.
    if(!far){piece(19,'#c9973a',new T.CylinderGeometry(.035,.062,.11,8,1,true).scale(1,1,.72).translate(0,-.1,0),TOOL);piece(19,'#6b4a1c',new T.CircleGeometry(.055,8).rotateX(PI/2).scale(1,1,.72).translate(0,-.145,0),TOOL);piece(19,'#a02a1e',box(.075,.035,.03,0,-.02,0),TOOL)}
    if(!far)piece(20,'#182638',new T.CylinderGeometry(.014,.017,.075,4).rotateX(PI/2).translate(-.012,-.03,.085),at(HAND,1))
    // On the snow beside them, each round its own middle. The snowman and the small sledge belong to children: in their size.
    const ball=(q,y,x=0,z=0)=>new T.SphereGeometry(q,pick(5,9,16),pick(3,6,10)).scale(1,.92,1).translate(x,y,z),snow='#eef4fb',wood='#9a6a3c'
    piece(14,snow,ball(.56,.4),GROUND);piece(14,snow,ball(.4,1.13),GROUND);if(!far)piece(14,snow,ball(.27,1.66),GROUND)
    piece(15,wood,box(.5,.04,1.36,0,.27,0),GROUND)
    piece(16,'#d9542b',box(.62,.2,1.75,0,.2,0),GROUND);piece(16,'#23303d',box(.52,.12,1.35,0,.34,-.05),GROUND)
    piece(17,wood,box(1.5,.05,.13,0,.86,0),GROUND)
    if(!far){
      piece(14,'#d9682a',new T.ConeGeometry(.045,.26,7).rotateX(PI/2).translate(0,1.66,.36),GROUND)
      for(const s of [-1,1]){
        piece(14,sole,box(.05,.05,.05,s*.1,1.75,.235),GROUND)
        piece(14,'#5b4330',tube([[s*.3,1.2,.02],[s*.86,1.56,.04]],.018,4),GROUND)
      }
      for(let k=0;k<3;k++)piece(14,sole,box(.06,.06,.04,0,1.0+.14*k,.4-.015*k),GROUND)
      piece(14,'#b52b35',new T.CylinderGeometry(.27,.3,.12,12,1,true).translate(0,1.45,0),GROUND)
      piece(14,'#2c4f7c',new T.CylinderGeometry(.2,.24,.2,12).translate(0,1.95,0),GROUND)
      // Runners that curl up in front, slats, and the rope to the hand of whoever pulls.
      for(const s of [-1,1]){
        piece(15,wood,tube([[s*.22,.03,-.7],[s*.22,.03,.5],[s*.22,.27,.76]],.022,4),GROUND)
        for(const z of [-.42,.36])piece(15,wood,box(.035,.24,.05,s*.22,.15,z),GROUND)
        piece(15,'#b52b35',box(.13,.02,1.38,s*.17,.297,0),GROUND)
        piece(16,'#23303d',tube([[s*.24,.22,.85],[s*.2,.62,1.35],[s*.2,.72,1.62]],.017,4),GROUND)
        piece(17,wood,box(.05,1.2,.05,s*.6,.28,.155,-.24),GROUND);piece(17,wood,box(.05,1.2,.05,s*.6,.28,-.155,.24),GROUND)
        piece(17,ink,box(.05,.09,.1,s*.5,.92,0),GROUND)
      }
      piece(15,ink,tube([[0,.27,.74],[.12,.55,1.4],[.26,1.1,1.95]],.012,3),GROUND)
      piece(16,'#23303d',box(.4,.03,.03,0,.72,1.62),GROUND)
      // The white cross of a mountain rescue, on the cover; straps across it.
      piece(16,'#eef2f2',box(.34,.012,.1,0,.405,.1),GROUND);piece(16,'#eef2f2',box(.1,.012,.34,0,.406,.1),GROUND)
      for(const z of [-.45,.45])piece(16,'#e8b52e',box(.54,.14,.05,0,.34,z),GROUND)
      // A ski on the wax bench, base up, and the iron on it.
      const ski=plank(.087,1.61,.02,[[0,.82,.012],[.04,1,0],[.5,.9,0],[.8,1.03,0],[.9,.98,-.008],[.955,.86,-.034],[1,.1,-.06]],true)
      piece(17,'#2f6f9f',ski.g.rotateY(PI/2).translate(0,.965,0),GROUND)
      piece(17,metal,box(.17,.03,.09,.42,1.01,0),GROUND);piece(17,ink,box(.12,.035,.035,.42,1.05,0),GROUND)
    }
  }
  const g=b.geo()
  g.setAttribute('joint',new T.Float32BufferAttribute(tag,3))
  g.setAttribute('cut',new T.Float32BufferAttribute(cut,3))
  g.setAttribute('skin',new T.Float32BufferAttribute(skin,3))
  return g
}
