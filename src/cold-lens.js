// A thin, transparent rim in clip space; not a post-process and never a VR overlay.
import * as T from 'three'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const N=8
const shader=`
varying vec2 glass;
uniform vec4 beads[8];
uniform vec4 optics;
uniform vec2 sunAt;
void main(){
 vec2 a=abs(glass);
 // Rounded foam, a little deeper over the nose, not a dark circle across the hill.
 vec2 aa=a*a;vec2 a4=aa*aa;float outer=a4.x+a4.y*a.y;
 float rim=smoothstep(.83,1.18,outer);
 float nose=(1.-smoothstep(.08,.32,a.x))*smoothstep(.86,1.,-glass.y);
 float edge=max(.072*rim,.063*nose);
 float fringe=smoothstep(.40,1.03,outer);
 float mist=fringe>0.&&optics.y>.0005?optics.y*fringe*(.69+.23*cos(8.*glass.x+4.*glass.y)):0.;
 vec2 pos=glass*vec2(optics.x,1.);
 float flare=fringe>0.&&optics.z>.0005?optics.z*exp(-3.*length(pos-sunAt))*fringe:0.;
 float white=0.;
 for(int i=0;i<8;i++){
   vec4 b=beads[i];if(b.z<=0.)continue;
   vec2 q=(glass-b.xy)*vec2(optics.x,1.)/max(.001,b.w);float ds=dot(q,q);if(ds>1.11)continue;
   float d=sqrt(ds);float a6=cos(6.*atan(q.y,q.x)+float(i));
   white+=b.z*(1.-smoothstep(.38,.83,d*(1.-.20*a6)));
 }
 float ice=min(.22,white),alpha=clamp(edge+mist+flare+ice,0.,.24);
 vec3 col=(vec3(.095,.11,.13)*edge+vec3(.76,.84,.90)*mist+vec3(1.,.77,.52)*flare+vec3(.81,.89,.94)*ice)/max(.0001,alpha);
 gl_FragColor=vec4(col,alpha);
}`
export class ColdLens{
  constructor(scene,seed=1){
    this.randState=(seed|0)^0x6bb12a3;this.credit=0;this.mist=0;this.lastSpeed=0
    this.drops=Array.from({length:N},()=>({age:0,ttl:0,x:0,y:0,size:0}))
    this.beads=Array.from({length:N},()=>new T.Vector4(3,3,0,.001))
    this.optics=new T.Vector4();this.sunAt=new T.Vector2(3,3);this.facing=new T.Vector3();this.aim=new T.Vector3()
    const g=new T.BufferGeometry()
    // A real hole means no lens fragments are shaded over the central line of sight.
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0,-.60,-.48,0,.60,-.48,0,.60,.48,0,-.60,.48,0],3))
    g.setIndex([0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7])
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:false,
      uniforms:{beads:{value:this.beads},optics:{value:this.optics},sunAt:{value:this.sunAt}},
      vertexShader:'varying vec2 glass;void main(){glass=position.xy;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:shader})
    m.toneMapped=false
    this.mesh=new T.Mesh(g,m);this.mesh.name='Inner goggle glass';this.mesh.visible=false;this.mesh.renderOrder=1000;this.mesh.frustumCulled=false;scene.add(this.mesh)
  }
  random(){this.randState=(Math.imul(this.randState,1664525)+1013904223)>>>0;return this.randState/4294967296}
  hide(){this.mesh.visible=false;this.mist=this.credit=0;this.lastSpeed=0;for(const d of this.drops)d.ttl=0}
  update(w,r,dt,snow){
    const speed=Math.max(0,r.speed||0),wind=w.fx?.air?.speed||0
    if(!this.mesh.visible){this.mist=.035;this.lastSpeed=speed}
    // When a hot rider stops, a short veil escapes up the sides, then vents.
    const slowing=clamp(this.lastSpeed-speed,0,2)
    this.mist=clamp(this.mist*Math.exp(-(0.27+speed*.09+wind*.06)*dt)+slowing*.0055,0,.078)
    this.lastSpeed=speed;this.mesh.visible=true
    const allow=snow&&w.snowFX!==false
    this.credit=allow?this.credit+dt*.93:0
    while(this.credit>=1){
      this.credit--
      const d=this.drops.find(q=>q.ttl<=0);if(!d)continue
      // Leave the central 66% x 54% of the glass completely clear.
      let x=this.random()*1.78-.89,y=this.random()*1.65-.78
      if(Math.abs(x)<.66&&Math.abs(y)<.55){if(this.random()<.62)x=(x<0?-1:1)*(.69+.23*this.random());else y=(y<0?-1:1)*(.58+.25*this.random())}
      Object.assign(d,{age:0,ttl:1.8+this.random()*1.5,x,y,size:.011+.011*this.random()})
    }
    for(let i=0;i<N;i++){
      const d=this.drops[i],v=this.beads[i]
      if(d.ttl<=0){v.z=0;continue}
      const blow=clamp((speed-6)/15)+clamp((wind-4)/14)
      d.age+=dt;d.ttl-=dt*(1+4.5*blow);d.x+=dt*blow*(d.x<0?-1:1)*.24;d.y+=dt*(.06*blow-.012)
      v.set(d.x,d.y,.19*clamp(d.age/.12)*clamp(d.ttl/.58),d.size)
    }
    const u=w.sky?.material?.uniforms,sun=u?.sunDir?.value,cam=w.camera;let glare=0
    if(sun&&sun.y>0&&sun.y<.50){
      cam.getWorldDirection(this.facing);const facing=this.facing.dot(sun)
      glare=(u.sunSeen?.value??1)*clamp((.50-sun.y)/.32)*clamp((facing-.76)/.23)*.066
      if(glare>0){cam.updateMatrixWorld();this.aim.copy(cam.position).addScaledVector(sun,100).project(cam);this.sunAt.set(this.aim.x*cam.aspect,this.aim.y)}
    }
    this.optics.set(cam.aspect,this.mist,glare,0)
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose()}
}
