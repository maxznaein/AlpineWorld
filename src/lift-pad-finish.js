// Premium lift furniture only. One round vinyl sleeve, pinched under the webbing,
// not a stack of pads. All pieces join the mast's existing static render batch.
import * as T from 'three'
import {touchy} from './ios.js'
const TAU=2*Math.PI,{sin,cos,exp,max,min}=Math
const pad=25
// p: distance round the wrap, height up it, turn angle in radians. Used only by the sleeves.
export const sleeveShader=touchy()?'':`
  vec3 sleeveCloth(vec3 col,vec3 p,float h,float seed,float close,out vec2 turn){
    float u=p.z/6.2831853,y=p.y/h,lip=fract(u+.51),w=sin(p.z+seed*6.);
    float a=.23+.013*w,b=.75+.020*sin(p.z*2.+seed*7.),d=min(abs(y-a),abs(y-b))*h;
    float aa=max(.0006,fwidth(p.y)),web=1.-smoothstep(.019-aa,.023+aa,d);
    // A single folded join with two stitched hems, not square quilting across the face.
    float join=(lip-.5)*6.2831853*.50,hem=abs(abs(join)-.016);
    float seam=1.-smoothstep(.0005,.0032+aa,hem);
    float stitches=seam*(.3+.7*smoothstep(.20,.4,fract(p.y*68.)))*close;
    vec2 wrinkle=vec2(p.x*6.+p.y*.7,p.y*32.+sin(p.x*7.)*1.8);
    float fold=sin(wrinkle.y)*exp(-abs(p.y-h*.47)*2.3)*(.2+.8*n2(vec2(p.x*1.4,seed*13.)));
    float rub=smoothstep(.49,.75,n2(p.xy*vec2(3.4,7.)+seed*41.))*(1.-smoothstep(.1,.65,abs(y-.5)))*(.45+.55*w);
    col*=.95+.08*n2(p.xy*vec2(38.,12.)+seed*17.)+.065*fold*close;
    col=mix(col,vec3(.75,.39,.22),rub*.31*close);
    col*=1.-.28*(1.-smoothstep(.002,.010+aa,abs(join)));
    col=mix(col,vec3(.72,.50,.30),stitches*.65);
    vec3 belt=vec3(.020,.024,.024)*(.75+.40*n2(p.xy*50.)+.20*sin(p.x*105.)*close);
    col=mix(col,belt,web);turn=vec2(.12*fold,.16*fold)*(1.-web)*close;
    return col;
  }`
export const sleeveCase=touchy()?'':`}else if(kind==25.){
          vec2 turn;vec3 N=normalize(vFacing);col=sleeveCloth(col,vAt,vCraft.z,seed,1.-far,turn);
          homeTurn=vec3(N.z*turn.x,turn.y,-N.x*turn.x);
        `
export function liftPad(b,r,lo,hi,seed,x=0,z=0,number=null,ground=null){
  if(!sleeveShader)return false // even a manually selected Ultra on a touch device keeps its stock mesh
  const h=hi-lo,k=(sin(seed*15.719)*4733.6%1+1)%1,phase=TAU*k,n=14
  const pos=[],ids=[],attrs=[],at=[],rgb=[],snow='#dfebf4',vinyl='#de5925'
  const vert=(a,v,rad,height,kind,color)=>{
    const i=pos.length/3
    pos.push(rad*sin(a),height,rad*cos(a));attrs.push(kind,k,h);at.push(a*r,v*h,a)
    new T.Color(color).toArray(rgb,i*3);return i
  }
  const radii=(a,v)=>{
    const lean=exp(-(((v-.54)/.19)**2))*(1+cos(a-phase))*.5
    const under=(v===.23||v===.75)?-.036:0
    return r*(.985+.067*sin(Math.PI*v)-.12*lean+under+.014*sin(3*a+phase)*sin(Math.PI*v))
  }
  const height=(a,v)=>h*v+(v===.23?.013*h*sin(a+phase):v===.75?.020*h*sin(2*a+7*k):v===1?.025*sin(2*a+phase):0)
  const ring=(v,kind,color,rad,Y)=>{
    const begin=pos.length/3
    for(let j=0;j<=n;j++){const a=j/n*TAU;vert(a,v,rad(a),Y(a),kind,color)}
    return begin
  }
  const connect=(a,b)=>{for(let j=0;j<n;j++)ids.push(a+j,a+j+1,b+j,a+j+1,b+j+1,b+j)}
  let prev
  for(const v of [0,.09,.23,.53,.75,.93,1]){
    const end=ring(v,pad,vinyl,a=>radii(a,v),a=>height(a,v))
    if(prev!=null)connect(prev,end);prev=end
  }
  // Uneven roll of snow on the leeward shoulder. The central sleeve is open for the steel.
  const lee=a=>.5+.5*cos(a-.6),edge=ring(1,3,snow,a=>radii(a,1)+.006+.017*lee(a),a=>height(a,1)-.012-.045*lee(a))
  const crown=ring(1,3,snow,a=>r*.87,a=>height(a,1)+.02+.06*lee(a))
  const throat=ring(1,3,snow,a=>r*.33,a=>h+.012+.035*lee(a))
  connect(edge,crown);connect(crown,throat)
  // A lopsided drift against the tow mast, with its outer edge tucked into the
  // rendered slope (not a flat, floating disc). On a chair the pad is on a plinth.
  if(ground){
    let a0
    for(let j=0;j<=8;j++){
      const t=j/8,a=.6+(t-.5)*3.1,lobe=sin(Math.PI*t)**1.5,inner=radii(a,.1)+.007,outer=inner+.38*lobe+.035
      const foot=R=>ground(x+R*sin(a),z+R*cos(a))-lo
      const i=vert(a,0,inner,foot(inner)+.025+.32*lobe,3,snow)
      vert(a,0,outer,foot(outer)-.04,3,snow)
      if(j)ids.push(a0,a0+1,i,i,a0+1,i+1)
      a0=i
    }
  }
  const g=new T.BufferGeometry().setIndex(ids)
  for(const [name,data] of [['position',pos],['color',rgb],['craft',attrs],['craftAt',at]])g.setAttribute(name,new T.Float32BufferAttribute(data,3))
  g.computeVertexNormals()
  // Weld the normals on the UV join without joining the material coordinates.
  const s=g.attributes.normal,v=new T.Vector3(),e=new T.Vector3()
  for(let i=0;i<=throat;i+=n+1){v.fromBufferAttribute(s,i).add(e.fromBufferAttribute(s,i+n)).normalize();s.setXYZ(i,v.x,v.y,v.z);s.setXYZ(i+n,v.x,v.y,v.z)}
  b.add(g,null,x,lo,z)
  // One simple weathered cam buckle on each web, not a sparkling repeated metal pattern.
  for(const v of [.23,.75]){
    const a=.54+.34*k,R=radii(a,v)+.015,y=lo+height(a,v),X=x+sin(a)*R,Z=z+cos(a)*R
    b.as(5,'#8e9390',X,y,Z,.102,.063,.019,0,0,a)
    b.as(12,'#393e3a',X+sin(a)*.012,y,Z+cos(a)*.012,.063,.025,.012,0,0,a)
  }
  // The chair masts already carry numbered enamel plates, bolts and a railed ladder.
  // On a tow replace the stock black rectangle with its true sequential tower number.
  if(number!=null){
    const glyph=['1110111','0010010','1011101','1011011','0111010','1101011','1101111','1010010','1111111','1111011']
    const digits=String(number),Y=hi+.5,ink='#172b39'
    for(const f of [-1,1]){
      b.as(14,'#dce3df',x,Y,z+f*.2,.34,.28,.03)
      for(const [i,ch] of [...digits].entries())for(const [j,[u,v,W,H]] of [[0,.077,.072,.013],[-.04,.04,.013,.073],[.04,.04,.013,.073],[0,0,.072,.013],[-.04,-.04,.013,.073],[.04,-.04,.013,.073],[0,-.077,.072,.013]].entries()){
        if(glyph[+ch][j]==='1'){b.made=14;b.add(new T.PlaneGeometry(W,H),ink,x+f*((i-(digits.length-1)/2)*.115+u),Y+v,z+f*.216,0,f<0?Math.PI:0);b.made=0}
      }
    }
  }
  return true
}
