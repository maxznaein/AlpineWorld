// Shared bind poses. Each vertex stores its anatomical region, side and dye slot.
// One motion vector per person drives both the visible pass and its shadow.
import * as T from 'three'
import {Parts,loft} from './mesh.js'
const ink='#182638',boot='#17202a',trim='#dfebed',metal='#8798ab'
const fabric=['#ffffff','#ff0000','#00ff00','#00ffff','#0000ff','#d79870','#462b1d','#39799c','#273752']
export function figure(kind,fine=false){
  const b=new Parts(),tag=[],seat=kind===3,walk=kind===2,board=kind===1
  const n=fine?10:5
  let side=0
  function piece(zone,dye,g,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    b.add(g,typeof dye==='string'?dye:fabric[dye],x,y,z,rx,ry,rz)
    for(let j=0;j<g.attributes.position.count;j++)tag.push(zone,side,typeof dye==='string'?0:dye)
  }
  function shell(zone,dye,profile,segments=n,...p){
    const g=loft(profile,segments)
    if(!fine&&zone!==2)g.setIndex(Array.from(g.index.array.slice(0,(profile.length-1)*segments*6)))
    piece(zone,dye,g,...p)
  }
  function pad(zone,dye,x,y,z,w,h,d,rx=0){
    shell(zone,dye,fine?[[-h,w*.45,d*.45],[-h*.55,w*.91,d*.92],[h*.37,w,d],[h,w*.55,d*.52]]:[[-h,w,d],[h,w*.78,d*.76]],fine?8:5,x,y,z,rx)
  }
  function limb(zone,dye,a,m,end,r){
    const rings=(fine?[[a,.88],[m,1.04],[end,.8]]:[[a,1],[end,.85]]).map(([p,k])=>[p[1],r*k,r*k*1.05,p[2],p[0]])
    shell(zone,dye,rings,fine?8:4)
  }
  const hip=seat?.43:walk?.92:.87,front=walk?0:board?.03:.13
  const top=hip+.57,hz=front+.048
  // Cinched hem, waist and insulated shoulders. Rotate the jacket on the board.
  const coat=[[-.075,.17,.125],[.035,.196,.148],[.18,.165,.13],[.36,.206,.153],[.46,.23,.142],[.51,.176,.12],[.57,.098,.093]]
  shell(1,1,(fine?coat:coat.filter((_,i)=>[0,2,4,6].includes(i))).map(([y,x,z])=>[y,x,z]),fine?12:6,0,hip,0,Math.atan2(front,.5),board?1.22:0)
  pad(1,2,0,hip-.012,0,board?.136:.18,.126,board?.19:.128)
  const headY=top+.087
  pad(2,5,0,headY,hz,.082,.109,.094)
  shell(2,3,(fine?[[-.025,.105,.12],[.045,.116,.135],[.098,.11,.121],[.132,.082,.09],[.15,.042,.052],[.154,.009,.012]]:[[-.028,.103,.117],[.082,.115,.13],[.146,.044,.05]]),fine?14:7,0,headY,hz-.01)
  pad(2,7,0,headY+.012,hz+.109,.1,.042,.036)
  pad(2,8,0,headY-.086,hz-.016,.094,.065,.112)
  if(fine){
    pad(2,5,0,headY-.024,hz+.092,.017,.025,.022)
    pad(2,6,0,headY-.042,hz-.074,.089,.046,.054)
    pad(2,trim,-.036,headY+.03,hz+.142,.031,.004,.003)
    pad(2,ink,0,headY+.01,hz-.018,.115,.016,.13)
    for(const s of [-1,1]){
      pad(2,ink,.043*s,headY+.127,hz+.042,.012,.005,.033,-.45)
      pad(2,6,.085*s,headY-.044,hz-.035,.014,.043,.045)
    }
    const yaw=board?1.22:0
    const panel=(dye,x,y,z,w,h,d,tilt=0)=>piece(1,dye,new T.BoxGeometry(w,h,d),x*Math.cos(yaw)+z*Math.sin(yaw),hip+y,z*Math.cos(yaw)-x*Math.sin(yaw)+front*y/.5,front*1.85,yaw,tilt)
    panel(ink,0,.226,.148,.014,.52,.018)
    panel(trim,0,.412,.168,.013,.044,.01)
    for(const s of [-1,1]){
      panel(ink,.104*s,.094,.119,.011,.111,.018,-s*.4)
      panel(ink,.126*s,.383,.121,.034,.246,.023,s*.12)
      panel(metal,.119*s,.321,.14,.042,.025,.013)
    }
    if(!seat){
      piece(1,8,loft([[-.218,.089,.057],[-.17,.153,.092],[.135,.142,.099],[.205,.102,.057]],10),-.18*Math.sin(yaw),hip+.245,-.184*Math.cos(yaw)+front*.49,front*1.8,yaw)
      panel(ink,0,.234,-.278,.01,.264,.01)
      panel(trim,0,.31,-.287,.086,.014,.009)
    }
  }
  if(board)piece(0,4,new T.BoxGeometry(.28,.033,1.51),0,.031,0)
  for(const s of [-1,1]){
    side=s
    const x=board?.014:s*.119,z=board?s*.245:0
    const knee=[board?.15:s*.131,seat?.41:.51,seat?.41:board?z:.17]
    const ankle=[x,.133,seat?.45:z]
    if(!walk&&!board)piece(3,4,new T.BoxGeometry(.087,.024,1.61),x,.018,ankle[2]+.12)
    pad(3,boot,x,.119,ankle[2]+.035,board?.137:.066,.109,board?.074:.153)
    if(seat)piece(4,2,new T.CylinderGeometry(.09,.079,.43,fine?9:4),x,.415,.203,Math.PI/2)
    else limb(4,2,knee,[x,.69,knee[2]*.45],[board?0:s*.11,hip+.015,board?s*.095:0],.091)
    limb(3,2,ankle,[x,.297,(ankle[2]+knee[2])*.5],knee,.08)
    const shoulder=[board?0:s*.196,top-.126,front+(board?s*.206:0)]
    const elbow=[board?.128:s*.286,top-.364,board?s*.43:walk?.02:.235]
    const hand=[board?.17:s*.29,top-(walk?.61:.467),board?s*.586:walk?.064:.402]
    limb(5,1,elbow,elbow.map((v,j)=>(v+shoulder[j])/2),shoulder,.076)
    if(board||!walk)piece(5,1,new T.CylinderGeometry(.067,.052,board?.2:.21,fine?8:4),...hand.map((v,j)=>(v+elbow[j])/2),board?s*-1:-1.02)
    else limb(5,1,hand,[hand[0],hand[1]+.11,hand[2]],elbow,.06)
    pad(5,ink,...hand,.053,.071,.062)
    if(!board&&!walk&&!seat)piece(6,metal,new T.CylinderGeometry(.009,.006,1.16,4),hand[0],hand[1]-.435,hand[2]-.283,.573)
    if(fine){
      pad(5,ink,hand[0],hand[1]+.047,hand[2]-(board?.054*s:walk?0:.061),.058,.043,.061)
      pad(4,2,...knee,.087,.095,.096)
      pad(5,1,...shoulder,.083,.086,.093)
      pad(5,1,...elbow,.074,.078,.079)
      for(let j=0;j<4;j++)pad(5,'#354456',hand[0]+s*.041,hand[1]-.034+j*.018,hand[2]+.016,.014,.009,.033)
      pad(5,boot,hand[0]-s*.027,hand[1],hand[2]+.047,.024,.031,.019)
      for(let j=0;j<2;j++)pad(3,metal,x,.123+.039*j,ankle[2]+.115,.056,.009,.02)
      if(!walk&&!board)pad(3,ink,x,.055,ankle[2]-.101,.055,.045,.048)
    }
  }
  const g=b.geo()
  g.setAttribute('joint',new T.Float32BufferAttribute(tag,3))
  return g
}

// motion = phase, speed fraction, edge inclination, child factor.
// Joint offsets go to zero at shared endpoints so knees and wrists stay closed.
// fall = a skier or boarder who has been knocked over (folk.js sprawl):
//   x  arms thrown out, 0..1 (the balance grab)
//   y  sit, 0..1: the hips come down behind the boots and the legs fold
//      under them at hip and knee, the boots and skis left where they are
//   z  lean, rad: everything above the hips pitched about them, + forward
//      (toward the ski tips; a boarder's toes)
//   w  bend, rad: and tipped about them sideways, + the same way a roll of
//      the whole figure goes (so -roll sits the body up off its side)
// Lying on a side is the whole figure rolled over by its matrix. lieDown
// takes a point (w 1) or a direction (w 0: the normal, so the light falls
// on a lying figure as it lies). All zero is the figure as it was.
const motionGLSL=`
attribute vec3 joint;
attribute vec4 motion;
attribute vec4 look;
uniform vec3 dyes[16];
#if ROLE < 2
attribute vec4 fall;
vec2 turned(vec2 v,float c,float s){return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
vec3 lieDown(vec3 p,float w){
  if(dot(fall,fall)<1e-7)return p;
  int j=int(joint.x+.5);
  float side=joint.y;
  // Ankle, knee and hip of the bind pose as (height, forward). A boarder
  // stands across the figure: forward for the legs is its x.
  #if ROLE == 1
    vec3 q=p.zyx;
    const vec2 A=vec2(.133,.014),K=vec2(.51,.15),H=vec2(.885,0.);
  #else
    vec3 q=p;
    const vec2 A=vec2(.133,0.),K=vec2(.51,.17),H=vec2(.885,0.);
  #endif
  vec2 H2=H+fall.y*vec2(-.7,-.42);
  if(j==3||j==4){
    // Two bones from the ankle to where the hip now is; the knee goes
    // forward, and up as the hips come down.
    float a=length(K-A),b=length(H-K);
    vec2 d=H2-A;
    float L=min(length(d),a+b-.002);
    vec2 u=normalize(d);
    float ca=clamp((a*a+L*L-b*b)/(2.*a*L),-1.,1.),sa=sqrt(1.-ca*ca);
    vec2 K2=A+a*(ca*u+sa*vec2(-u.y,u.x));
    if(j==3){
      // (The boot and the ski stay: the shin turns from above the ankle.)
      vec2 e0=normalize(K-A),e1=normalize(K2-A);
      float ang=atan(e0.x*e1.y-e0.y*e1.x,dot(e0,e1))*smoothstep(.1,.27,q.y);
      q.yz=A*w+turned(q.yz-A*w,cos(ang),sin(ang));
    }else{
      vec2 e0=normalize(H-K),e1=normalize(H2-K2);
      q.yz=K2*w+turned(q.yz-K*w,dot(e0,e1),e0.x*e1.y-e0.y*e1.x);
    }
  }else if(j!=0){
    if(j>=5){
      // Arms (and poles) out and up about the shoulder.
      vec2 S=vec2(side*.2,1.314)*w;
      float ang=side*fall.x*1.2;
      q.xy=S+turned(q.xy-S,cos(ang),sin(ang));
    }
    q.yz+=(H2-H)*w;
    q.yz=H2*w+turned(q.yz-H2*w,cos(fall.z),sin(fall.z));
    vec2 W=vec2(0.,H2.x)*w;
    q.xy=W+turned(q.xy-W,cos(fall.w),sin(fall.w));
  }
  #if ROLE == 1
    return q.zyx;
  #else
    return q;
  #endif
}
#endif
vec3 cloth(vec3 base){
  int zone=int(joint.z+.5);
  int id=int(look.y);
  if(zone==1)return dyes[int(look.x)];
  if(zone==2)return dyes[int(look.z)];
  if(zone==3)return dyes[(id+7)&15];
  if(zone==4)return dyes[id];
  if(zone==5)return mix(vec3(.19,.066,.035),vec3(.95,.58,.36),fract(look.y*.382+.3));
  if(zone==6)return mix(vec3(.036,.014,.009),vec3(.41,.21,.065),fract(look.y*.67));
  if(zone==7)return mix(vec3(.06,.39,.67),vec3(.94,.32,.043),fract(look.x*.79));
  if(zone==8)return dyes[(id+11)&15]*.56;
  return base;
}
vec3 animatePerson(vec3 p){
  int j=int(joint.x+.5);
  float side=joint.y,t=motion.x,v=motion.y,edge=motion.z,child=motion.w;
  float swing=sin(t)*side;
  float bend=v*(.036+.027*cos(2.*t))+.112*abs(edge);
  float sway=sin(t*.42)*.022*(1.-v);
  #if ROLE == 3
    if(j==3){
      float angle=.094*swing+.062*cos(.76*t);
      vec2 q=p.yz-vec2(.41,.45);
      p.yz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q+vec2(.41,.45);
    }
    bend=0.;
  #elif ROLE == 2
    if(j==3||j==4){
      p.z+=.31*swing*v*(1.-smoothstep(.09,.93,p.y));
      p.y+=.115*max(0.,cos(t)*side)*v*(1.-smoothstep(.12,.91,p.y));
    }
    if(j==5)p.z-=.22*swing*v*(1.-smoothstep(.87,1.36,p.y));
    bend=.024*v*abs(sin(t));
  #else
    if(j==3||j==4){
      float knee=max(0.,1.-abs(p.y-.51)/.39);
      #if ROLE == 1
        p.x+=knee*bend*.62;
      #else
        p.z+=knee*bend*.64;
      #endif
      p.y-=bend*smoothstep(.12,.87,p.y);
    }
    #if ROLE == 1
      if(j==5){
        float reach=smoothstep(.18,.56,abs(p.z));
        p.y+=reach*side*(edge*.27+.083*sin(t*.81)*v);
        p.x+=reach*.11*sin(t*.61)*v;
      }
    #else
      if(j==5||j==6){
        float plant=smoothstep(.12,.98,swing)*v;
        float reach=j==6?1.:1.-smoothstep(.99,1.32,p.y);
        p.z+=plant*reach*.114;
        p.y+=plant*reach*.03;
        if(j==6){
          float lever=clamp(.97-p.y,0.,1.);
          p.z+=lever*(.36*plant-.15*v);
          p.y+=lever*(bend+.063-.082*plant);
        }
      }
    #endif
  #endif
  if(j==2){
    float yaw=.32*sin(t*.39)*(1.-v)-.43*edge;
    p.xz=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p.xz;
    p.x*=1.+child*.25;
    p.y+=child*(p.y-1.42)*.21;
  }
  if(j==1||j==2||j==5||j==6){
    p.y-=bend;
    p.x+=sway*smoothstep(.85,1.52,p.y);
  }
  #if ROLE < 2
    p=lieDown(p,1.);
  #endif
  return p;
}`
export function batch(parent,kind,fine,capacity,palette){
  const g=figure(kind,fine)
  for(const name of ['motion','look','fall'])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage))
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const tones=palette.map(c=>new T.Color(c))
  for(const m of [mat,depth]){
    m.defines={...m.defines,ROLE:kind}
    m.onBeforeCompile=s=>{
      s.uniforms.dyes={value:tones}
      s.vertexShader=motionGLSL+'\n'+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=animatePerson(position);')
      if(m===mat)s.vertexShader=s.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\n vColor.rgb=cloth(vColor.rgb);')
        .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n#if ROLE < 2\n objectNormal=lieDown(objectNormal,0.);\n#endif')
    }
    m.customProgramCacheKey=()=>'crowdV3'+kind+(m===mat?'color':'depth')
  }
  const mesh=new T.InstancedMesh(g,mat,capacity)
  mesh.count=0;mesh.frustumCulled=false;mesh.customDepthMaterial=depth
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.castShadow=fine
  parent.add(mesh)
  return mesh
}
// `fall` is [arms, sit, lean, bend] for someone knocked over (see above);
// left out, the figure stands as it always did.
export function person(m,matrix,look,phase,speed,edge,child,fall){
  const i=m.count++
  m.setMatrixAt(i,matrix)
  m.geometry.attributes.look.array.set(look,4*i)
  m.geometry.attributes.motion.setXYZW(i,phase,speed,edge,child)
  if(fall)m.geometry.attributes.fall.setXYZW(i,fall[0],fall[1],fall[2],fall[3])
  else m.geometry.attributes.fall.setXYZW(i,0,0,0,0)
}
export function flush(meshes){
  for(const m of meshes)if(m.count){
    m.instanceMatrix.needsUpdate=true
    m.geometry.attributes.look.needsUpdate=m.geometry.attributes.motion.needsUpdate=m.geometry.attributes.fall.needsUpdate=true
  }
}
