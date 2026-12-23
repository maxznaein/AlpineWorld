import {touchy} from './ios.js'
// Even a manually forced Ultra on an iPad keeps the old rock path. VR uses rung 4.
export const dryScreen=(env=globalThis)=>!touchy(env)

// One joint dies into a bedding plane; the next bed slips sideways rather
// than drawing a grid through it. x = hollow, y = catching edge, z = slab tone.
// Coordinates are tied to the mountain; broad, distant seams soften together.
export const fractureGLSL=`
vec3 beddingBreak(float bed, float across, vec2 grain, float footprint){
  float row=floor(bed), layer=fract(bed);
  float shift=fract(fract(row*.37831+.143)*fract(row*.07119+.652)*31.713);
  float offset=across*(.84+.28*shift)+shift*2.9+.16*layer+.18*(grain.y-.5);
  float block=floor(offset), seam=fract(offset);
  float age=fract(fract(block*.1931+row*.531+.374)*fract(block*.423+row*.119+.581)*31.137);
  float aa=clamp(footprint,.005,.18);
  float bedCut=(1.-smoothstep(.012,.076+aa,min(layer,1.-layer)))*smoothstep(.27,.67,grain.x);
  float split=(1.-smoothstep(.009,.041+aa,min(seam,1.-seam)))
    *smoothstep(.04,.20,layer)*smoothstep(.24,.62,.61*age+.39*grain.y);
  float lip=(1.-smoothstep(.027,.105+aa,layer))*(.38+.62*grain.x);
  float chipped=(1.-smoothstep(.014,.085+aa,seam))*(1.-smoothstep(.52,.94,age));
  return vec3(max(bedCut,split),max(lip,chipped)*(1.-max(bedCut,split)),age);
}
`

// On large near boulders only: two or three fallen wedges near the downhill
// corners, anchored to the same snow and wholly inside the old prop footprint.
// Omit any buried wedge rather than lifting it onto the bank. Face normals
// are deliberately split so a fresh break sits beside a softened main rock.
export function footChips(mesh,s,form,ground,random){
  if(s.r<1.05)return
  const {P,N,E,Q,I}=mesh,{min:lo,max:hi}=s.box
  const wx=hi[0]-lo[0],wz=hi[2]-lo[2],r=Math.min(wx,wz)
  const cs=(k,n)=>random(k,44,n),start=Math.floor(4*cs(7,0))
  for(let k=0;k<2+Number(s.r>1.8);k++){
    const j=(start+k)%4
    const X=lo[0]+wx*(j%2?.83+.07*cs(k,1):.10+.07*cs(k,1))
    const Z=lo[2]+wz*(j<2?.11+.05*cs(k,2):.84+.05*cs(k,2))
    const w=r*(.049+.047*cs(k,3)),l=w*(.58+.29*cs(k,4)),h=w*(.35+form[0]*.27+.34*cs(k,5))
    const a=cs(k,6)*6.28,co=Math.cos(a),si=Math.sin(a)
    const center=ground(X,Z),rim=[[-1,-.23],[-.28,-1],[.97,-.42],[.62,.70],[-.38,1]]
    const ring=(f,top)=>rim.map(([u,v])=>{
      const x=X+f*(co*u*w-si*v*l),z=Z+f*(si*u*w+co*v*l)
      const y=top?center+h*(.8+.23*u-.11*v):ground(x,z)-.045
      return [x,y,z]
    })
    const base=ring(1,false),cap=ring(.70,true)
    if(cap.some(([x,y,z])=>y>hi[1]||y<ground(x,z)+.017))continue
    function tri(a,b,c){
      const [u,v,t]=b.map((n,i)=>n-a[i]),[x,y,z]=c.map((n,i)=>n-a[i])
      const n=[v*z-t*y,t*x-u*z,u*y-v*x],m=Math.hypot(...n)||1,at=P.length/3
      for(const p of [a,b,c]){
        P.push(...p);N.push(...n.map(i=>i/m))
        Q.push(p[0]-X,(p[1]-center+(p[0]-X)*form[4])/form[0],p[2]-Z,1+cs(k,8))
        E.push(.1,p[1]-ground(p[0],p[2]))
      }
      I.push(at,at+1,at+2)
    }
    for(let i=0;i<5;i++){
      const j=(i+1)%5
      tri(base[i],cap[j],base[j]);tri(base[i],cap[i],cap[j])
    }
    for(let i=1;i<4;i++)tri(cap[0],cap[i+1],cap[i])
  }
}

export const cliffBreaks=`
        // Visible stone only. An undercut bed, a cross-joint stopped by the
        // next bed and a chipped light edge; no change to snow or collisions.
        if(border>12.&&towLane<.01&&(rockMask>.015||slope>.04||vCond.x<-.5)){
          float lens=1.-smoothstep(.11,.42,max(length(bankDx),length(bankDy)));
          if(lens>.001){
            vec3 averaged=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
            float up=clamp(averaged.y,0.,1.);
            float bed=dot(vCoord,vec3(.054+.089*bedJoints.x,1.,-.043-.10*bedJoints.y))
              /(.64+1.45*bedJoints.w)+.59*(detail.g-.5)+.87*(macrograin.b-.5);
            float along=dot(vCoord.xz,vec2(.28+.13*bedJoints.z,.16-.36*bedJoints.x))
              +.062*vCoord.y+.38*(detail.r-.5);
            vec3 cut=beddingBreak(bed,along,vec2(.55*detail.r+.45*macrograin.r,surface.b),
              .022+.13*(1.-lens));
            float side=smoothstep(.20,.65,1.-up),weight=lens*smoothstep(12.,22.,border);
            vec3 exposed=mix(bedDark*.72,bedLight*.87,.22+.53*cut.z+.2*detail.r);
            rock=mix(exposed,rock,smoothstep(.015,.24,rockMask));
            rock*=mix(1.,.75+.42*cut.z-.62*cut.x+.39*cut.y,weight*(.45+.55*side));
            // A steep panel is stone. On an upward-facing shelf the snow lies
            // in broken islands, never a white stripe continuing over a wall.
            float trace=.38*detail.r+.41*macrograin.g+.21*cut.z-.5;
            float shoulder=smoothstep(.05,.40,1.-up+trace*.66);
            float ledge=smoothstep(.58,.92,up)*smoothstep(.27,.74,.56*macrograin.b+.44*cut.y);
            float panel=shoulder*(1.-.84*ledge);
            rockMask=mix(rockMask,panel,weight*(.68+.15*side));
            if(vCond.x<-.5){
              rock=mix(bedDark*.80,bedLight*.90,.16+.44*cut.z+.32*detail.r)
                *(.78+.47*surface.r-.51*cut.x+.29*cut.y);
              rockMask=1.-smoothstep(.49,.87,up)*(.73+.27*detail.r);
            }
          }
        }
`
