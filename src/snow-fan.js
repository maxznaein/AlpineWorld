// The fan of loose snow an edge throws, grain by grain. There are thousands
// of them and the processor flies none: every 1/60 s of cutting leaves a row
// in a small table (where the edge was, which way and how hard it threw),
// and each grain works out from its own number which row it came with, how
// it left and where it is by now. Only at full detail; snow-flow.js decides
// how much is thrown, as for the rest of the spray.
import * as T from 'three'
import {clamp,mix} from './trails.js'
import {edgeOrigin,gearOf,bedNormal} from './snow-flow.js'

const {sin,cos,min}=Math
const rows=192,perRow=144,wide=6,every=1/60,longest=1.5
const vertexShader=`
uniform highp sampler2D thrown;
uniform float focal,sunK,now,newest;
uniform vec2 view,wind;
uniform vec3 sunlight,observer,lit,dim;
varying vec4 at,snow;
varying vec2 feel;
uvec3 scramble(uvec3 v){
  v=v*1664525u+1013904223u;
  v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
  v^=v>>16u;
  v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
  return v;
}
void main(){
  gl_Position=vec4(2.,2.,2.,1.);
  int row=(int(newest)-gl_InstanceID+${rows*2})%${rows},j=int(position.x);
  vec4 tail=texelFetch(thrown,ivec2(1,row),0);
  if(float(j)>=tail.w*${perRow}.)return;
  vec4 tip=texelFetch(thrown,ivec2(0,row),0),push=texelFetch(thrown,ivec2(2,row),0),way=texelFetch(thrown,ivec2(3,row),0);
  vec4 bed=texelFetch(thrown,ivec2(4,row),0),kind=texelFetch(thrown,ivec2(5,row),0);
  uvec3 h=scramble(uvec3(uint(j),uint(row),floatBitsToUint(tip.w)));
  vec3 a=vec3(h)*2.3283064e-10;h=scramble(h);
  vec3 b=vec3(h)*2.3283064e-10;h=scramble(h);
  vec3 c=vec3(h)*2.3283064e-10;
  float loose=kind.x,ice=kind.y,wet=kind.z,cut=push.w,slide=way.w,much=tail.w;
  // Rows are a sixtieth of a second apart; the snow of one fills the way to the next.
  float early=a.x*${every.toFixed(7)},age=now-tip.w+early;
  // Three sorts: flecks that fly in arcs, swarms of fine grains that spread as they go, and dust.
  // The air has the dust at once, and it hangs back where it was cut. A slow or icy edge makes little of it.
  float dusty=(.18+.3*loose+.22*min(1.,cut))*(1.-.75*ice)*(1.-.85*wet);
  bool dust=a.z<dusty,fleck=a.z>.8-.1*ice;
  float ttl=dust?(.3+.8*c.x*c.x)*(1.+.3*loose):.24+.5*c.x;
  if(age<0.||age>ttl)return;
  float old=age/ttl;
  // Snow comes off an edge in bursts, a hand wide.
  float burst=.5+.5*sin(b.x*19.+tip.w*31.)*sin(b.x*7.3-tip.w*17.+2.);
  if(b.y>.45+burst)return;
  float energy=mix(a.y,burst,.5),k=dust?4.+5.*c.y:fleck?.5:1.2+1.5*c.y;
  vec3 from=mix(tip.xyz,tail.xyz,mix(sqrt(b.x),b.x,slide))-way.xyz*early+push.xyz*(.05*b.y-.02)+bed.xyz*.02;
  float side=(.25+(1.1+5.2*energy)*cut)*(.8+.5*b.y)*(dust?1.5:.8);
  float rise=pow(b.z,1.5)*(.4+.9*burst);
  float lift=(.25+(.5+4.4*rise)*cut)*(.78+.5*loose)*(dust?1.6:.9);
  vec3 v=push.xyz*side+way.xyz*(.12+.42*c.y)*(1.-.4*slide)+bed.xyz*lift;
  vec3 air=vec3(wind.x,0.,wind.y)*.4,fall=vec3(0.,dust?2.6:9.81,0.);
  float left=exp(-k*age),gone=(1.-left)/k;
  vec3 place=from+(v-air)*gone+air*age-fall/k*(age-gone);
  vec3 speed=(v-air)*left+air-fall*gone;
  // Dust rolls and tears into threads: neighbours go the same way.
  vec3 q=from*2.7+vec3(0.,age*1.4,0.);
  if(dust)place+=.2*smoothstep(.03,.6,age)*(.6+.8*cut)*(vec3(sin(q.y*1.9+q.z*2.3+age*3.),.55*sin(q.x*2.7+q.z*1.7+age*2.),cos(q.x*2.1-q.y*1.3))+.5*sin(c*40.+age*4.));
  float above=dot(place-from,bed.xyz)+.02;
  if(above<0.)return;
  vec4 eye=viewMatrix*vec4(place,1.);
  if(eye.z>-.7)return;
  // What a short shutter sees of it: a streak along its way past the camera.
  vec3 blur=mat3(viewMatrix)*(speed-observer)*(dust?.008:.0045);
  float born=dust?.035+.045*c.z:.03+.03*c.z;
  float size=fleck?mix(.004,.012,c.z*c.z)*(1.+.8*wet):born*(1.+(dust?3.+1.6*loose:2.6)*sqrt(old)*(.5+c.y))*(.7+.5*cut);
  vec4 head=projectionMatrix*eye,foot=projectionMatrix*vec4(eye.xyz-blur,1.);
  vec2 p=head.xy/head.w*view,t=foot.xy/foot.w*view,d=p-t;
  float len=length(d);
  d=len>.01?d/len:vec2(1.,0.);
  float metre=focal/-eye.z,true_=size*metre,half_=.5*max(true_,1.2),reach=.5*len+half_*(dust?1.35:1.);
  vec2 mid=.5*(p+t)+d*position.y*reach+vec2(-d.y,d.x)*position.z*half_;
  // A soft puff that touches the snow is not cut off by it.
  vec4 near=projectionMatrix*(eye+vec4(0.,0.,fleck?.01:.4*size,0.));
  gl_Position=vec4(mid/view*head.w,near.z/near.w*head.w,head.w);
  at=vec4(position.yz,vec2(a.x+b.y,c.x+b.x)*7.+vec2(position.y*reach,position.z*half_)/metre*(dust?.8:.22));
  // Thin snow is thin, not a row of small clouds.
  float seen=fleck?min(1.,true_/1.2)*mix(1.,sqrt(half_/reach),.7)*(1.-smoothstep(.7,1.,old)):
    dust?min(.55,1.3*pow(born/size,.9))*mix(.3,1.,much)*(1.-.5*rise)*(1.-smoothstep(.3,1.,old))*smoothstep(0.,.09,above+.03):
    .95*(1.-smoothstep(.75,1.,old));
  seen*=smoothstep(0.,.02,age)*smoothstep(.7,1.9,-eye.z);
  // The top of the plume has the sun; its foot lies in the shade of the rest.
  float glow=sunK*pow(max(0.,dot(normalize(place-cameraPosition),sunlight)),4.);
  float thick=much*(1.-smoothstep(.1,.8,old));
  float key=mix(1.,.25+.75*smoothstep(0.,.5*cut+.1,above),thick)*(dust?1.:.75+.5*c.x);
  snow=vec4(mix(dim,lit*(1.+.25*glow),key*(1.-bed.w)),seen);
  feel=vec2(fleck?1.:dust?0.:2.,old);
}`
const fragmentShader=`
uniform sampler2D grain;
uniform vec3 lit,dim;
varying vec4 at,snow;
varying vec2 feel;
void main(){
  float r=dot(at.xy,at.xy),a=snow.w;
  vec3 c=snow.xyz;
  if(feel.x==1.)a*=1.-smoothstep(.35,1.,r);
  else{
    vec3 n=texture2D(grain,at.zw).rgb,big=texture2D(grain,at.zw,3.).rgb,fine=n-big;
    if(feel.x==0.){
      float d=1.-r+2.6*(fine.r+.6*fine.g)+.8*(big.g-.5)-.6*feel.y;
      a*=smoothstep(.05,.8,d)*(1.-smoothstep(.6,1.,r));
      c=mix(c,fine.b>0.?lit:dim,min(.6,2.4*abs(fine.b)));
    }else{
      // Grains of a swarm go out one by one.
      float d=fine.r+fine.g+.5*fine.b;
      a*=smoothstep(.02,.09,d-.13*feel.y-.1*r)*(1.-smoothstep(.7,1.,r));
    }
  }
  if(a<.004)discard;
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`

export class SnowFan{
  // `lighting` are the uniforms of the rest of the spray (snow-clouds.js).
  constructor(root,lighting){
    const corners=new Float32Array(perRow*12),index=[]
    for(let i=0;i<perRow;i++){
      for(let k=0;k<4;k++)corners.set([i,k&1?1:-1,k&2?1:-1],12*i+3*k)
      index.push(...[0,1,2,2,1,3].map(k=>4*i+k))
    }
    const g=this.geom=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(corners,3))
    g.setIndex(index)
    g.instanceCount=0
    this.table=new T.DataTexture(new Float32Array(rows*wide*4),wide,rows,T.RGBAFormat,T.FloatType)
    this.uniforms={...lighting,thrown:{value:this.table},now:{value:0},newest:{value:0},view:{value:new T.Vector2(800,450)},wind:{value:new T.Vector2()}}
    const mesh=this.mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:this.uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false}))
    mesh.frustumCulled=false
    mesh.castShadow=false
    mesh.renderOrder=13
    root.add(mesh)
    this.a={x:0,z:0};this.b={x:0,z:0};this.up={}
    this.clear()
  }
  clear(){
    this.table.image.data.fill(0)
    this.table.needsUpdate=true
    this.next=0;this.odd=false
    this.mesh.visible=false
  }
  // One step of the moving edge (snow-flow.js release): `r` the rider there and then, `load` what the edge does, `t` when.
  throw(r,load,surface,t,impact,cover){
    // The source runs at 120 steps a second, half of them make a row.
    if(!impact&&(this.odd=!this.odd))return
    const {force,slide,dominant,loose,ice,wet,motion}=load
    const cut=min(1.6,force+.84*impact)
    const cy=cos(r.yaw),sy=sin(r.yaw),run=cos(r.pitch),grade=sin(r.pitch),cross=sin(r.bank),spin=sin(r.skid),roll=cos(r.skid)
    const up=bedNormal(r,this.up)
    for(const side of [-1,1]){
      const share=impact?.5:.5+.5*side*dominant
      const amount=min(1,motion*(.05+force*(.6+1.3*loose)+.5*slide+.2*loose)*(1-.6*ice)*(1-.35*wet)*share+impact*(.4+.6*loose))
      if(amount*perRow<1)continue
      const {a,b}=this,data=this.table.image.data
      const waist=gearOf(r.board).waist
      edgeOrigin(r,side,mix(-.55,-.76,Math.max(slide,impact)),a,-.3*waist)
      edgeOrigin(r,side,mix(.86,.74,slide),b,-.3*waist)
      const ox=side*roll*cy-side*spin*sy,oz=side*roll*sy+side*spin*cy
      data.set([a.x,surface(a.x,-a.z)+.012,a.z,t, b.x,surface(b.x,-b.z)+.012,b.z,amount,
        ox,side*roll*cross-side*spin*grade,oz,cut, sy*run*r.speed,grade*r.speed,-cy*run*r.speed,clamp(slide),
        up.x,up.y,up.z,cover, loose,ice,wet,r.fallen||0],this.next*wide*4)
      this.next=(this.next+1)%rows
      this.table.needsUpdate=true
    }
  }
  draw(clock,wind,width,height){
    const u=this.uniforms,data=this.table.image.data
    let n=0
    while(n<rows&&data[((this.next-1-n+rows)%rows)*wide*4+7]&&clock-data[((this.next-1-n+rows)%rows)*wide*4+3]<longest)n++
    this.mesh.visible=n>0
    this.geom.instanceCount=n
    u.newest.value=this.next-1
    u.now.value=clock
    u.view.value.set(width/2,height/2)
    u.wind.value.set(wind.x,wind.z)
  }
}
