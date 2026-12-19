// Snow that people have skied on all day is not the smooth sheet the
// groomer left: it is crossed with old cuts, side-slips and edge scratches.
// A carved-snow map (art/cut-snow.cpp: red and green are the slope of the
// cuts, blue their height) is laid over the piste twice and lit by the
// same sun as everything else. Pure: no DOM and no Three.js.
const {min,max}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)}

// How scuffed a run is, 0 to about 1.1. Free ride is open to everybody and
// a race lane to nobody; the groomer wipes it clean overnight, new snow
// buries it, and a deep winter's powder never shows it at all.
export function scuffed(c){
  const m=c.m,day=c.day
  const open=c.wild?.3:c.mode==='free'?1:c.mode==='bumps'?.8:c.mode==='park'?.7:c.mode==='glade'?.55:c.mode==='cross'?.4:.26
  const used=day?day.fresh?.2:.08+1.15*smooth(0,.75,day.traffic):.85
  return clamp(open*used*(1-smooth(.35,.85,m.snow/61)),0,1.15)
}

export const crustShader=`
uniform sampler2D cutSnow;
uniform float scuff;
// Two reads. The first is warped slowly down the fall line, the second
// crosses it at an angle with its slopes turned to match, and noise picks
// between them, so a long run never shows the same set of grooves twice.
vec3 cutSurface(vec2 at,float trailX,vec3 macrograin,vec3 detail){
  vec2 path=vec2(mix(at.x,trailX,.44),at.y);
  path+=vec2(.36*sin(at.y*.51+.12*at.x),.23*cos(at.x*.76+at.y*.13));
  vec3 a=texture2D(cutSnow,path/12.).rgb-vec3(.5,.5,.533);
  mat2 crossed=mat2(.812,.584,-.584,.812);
  vec3 b=texture2D(cutSnow,crossed*at/9.77+vec2(.41,.37)).rgb-vec3(.5,.5,.533);
  b.rg=crossed*b.rg;
  float scatter=smoothstep(.24,.68,macrograin.b*.64+.36*detail.g);
  return mix(a,b,.06+.82*scatter)+.29*(a+b);
}
float needle(vec2 p,vec2 a,vec2 b,float w,float aa){
  vec2 stem=b-a;
  float f=clamp(dot(p-a,stem)/dot(stem,stem),0.,1.);
  return (1.-smoothstep(w*.33,w+aa,length(p-a-f*stem)))*w/(w+aa);
}
// A fir twig with its side shoots, half buried, lying any way round. At
// most one to a cell, a hand's breadth across, so nearly every fragment
// leaves at one of the first three tests. Gone once thinner than a pixel.
float pineScatter(vec2 at,float cover,float aa){
  float fade=1.-smoothstep(.011,.041,aa);
  if(cover*fade<.015)return 0.;
  vec2 cell=floor(at/.62);
  vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  vec3 rnd=fract((h.xyx+h.yzz)*h.zyx);
  if(rnd.z>.75*cover)return 0.;
  // Kept far enough inside its cell that no twig is cut off at the edge.
  vec2 p=at-(cell+.3+.4*rnd.xy)*.62;
  if(dot(p,p)>.03)return 0.;
  float a=rnd.x*16.48;
  p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  float twig=needle(p,vec2(-.066,-.014),vec2(.074,.026),.0048,aa);
  twig=max(twig,needle(p,vec2(.008,.006),vec2(.049,-.037),.0029,aa));
  if(rnd.y>.32){
    twig=max(twig,needle(p,vec2(.084,-.072),vec2(.14,-.069),.0034,aa));
    twig=max(twig,needle(p,vec2(-.06,.065),vec2(-.033,.024),.0032,aa));
  }
  return twig*fade;
}`
