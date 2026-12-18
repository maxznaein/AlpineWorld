// Snow-laden spruce. Rasterize the 3D branch structure once for a cheap,
// depth-tested grove in the game. The seed controls age, wind and snow load.
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <random>
using namespace std;
constexpr int W=1536,H=3072;
struct V{
 float x,y,z;
 V operator+(const V& v) const {return {x+v.x,y+v.y,z+v.z};}
 V operator*(float s) const {return {x*s,y*s,z*s};}
};
float sat(float x){return min(1.f,max(x,0.f));}
mt19937 rng;
float R(float a=0,float b=1){return a+(b-a)*rng()*(1.f/4294967296);}
struct P{float depth,normal,mat;};
struct B{uint8_t r,g,b,a;};
P fb[H][W];B out[H][W];
int sampleView=0;
void oval(V p, float w, float h,float d,float mat){
 float x=W*.5+p.x*H,y=H*(.985-.979*p.y),z=p.z;
 if(sampleView){
   // Independent sides and top views of a laden bough for the near tree mesh.
   x=H*(.016+p.x)*1.89f;
   if(sampleView==1){y=H*(.066-p.y)*1.89f;}
   if(sampleView==2){y=H*(.088+p.z)*1.89f; z=p.y;}
   w*=1.89f; h*=1.89f;
 }
 float rx=max(.81f,w*H),ry=max(.81f,h*H);
 for(int j=max((int)(y-ry),0);j<=min((int)(y+ry),H-1);j++){
  float yy=(y-j)/ry,dx=sqrtf(max(0.f,1-yy*yy));
  for(int i=max(0,(int)(x-dx*rx));i<=min((int)(x+dx*rx),W-1);i++){
   float xx=(i-x)/rx,zz=sqrtf(max(0.f,1-yy*yy-xx*xx));
   if(z+d*zz>fb[j][i].depth)fb[j][i]={z+d*zz,xx*.48f+yy*.76f-.17f*zz,mat};
  }
 }
}
void limb(V a,V b,float r,float rr,float m) {
 const int n=1+int(max(abs(a.x-b.x),abs(a.y-b.y))*H);
 for(int i=0;i<=n;i++){
  float f=float(i)/n,k=(1-f)*r+f*rr;
  oval(a*(1-f)+b*f,k,k,k,m);
 }
}
float bend;
V trunk(float h){return {sinf(h*7)*.002f+bend*h*h,h,0};}
void spray(V p,V direction,float scale,float load) {
 V a=p;
 float t=R(-.002f,.003f),s=R(.4f,1.3f);
 for(int k=1;k<=10;k++){
  float u=k*.1f;
  V q=p+direction*u+V{t*u,scale*(.007f*u*u-.004f*u),0};
  limb(a,q,.0016f*scale,.0012f*scale,R(.15,.4));
  for(int i=0;i<7;i++){
   V v{R(-.007f,.007f)*scale,R(-.008f,.008f)*scale,R(-.004f,.004f)*scale};
   limb(q,q+v+direction*.1f,.00057f,.00016f,R(.08,.58));
  }
  if(load>.06 && u<R(.74,1.28)){
   float l=scale*load*s*R(.76f,1.1f)*(.98f-.27f*u);
   oval(q+V{0,.006f*l,.001f},.009f*l,.0058f*l,.007f*l,1);
  }
  a=q;
 }
}
// Winter larch: needles shed, so only the open whorls of thin limbs and
// hanging twigs are left, with a line of snow on the upper sides.
void larch(float spread,float base,float snow){
 float age=R(.82,1.1);
 bend=R(-.018f,.016f);
 for(int i=0;i<495;i++){
  float y=i*.002f;
  limb(trunk(y),trunk(y+.002f),(.0095f-.0089f*y)*age,(.0095f-.0089f*y)*age,-.3f);
 }
 float angle=0;
 for(float y=base;y<.975f;y+=R(.022f,.05f)){
  float len=(.15f*spread*powf(1-y,.86f)+.012f)*R(.7f,1.16f);
  angle+=R(1.7f,2.7f);
  int n=roundf(R(3.6f,6.4f)-y*1.8f);
  for(int b=0;b<n;b++){
   if(R()<.24f)continue;
   float a=angle+b*6.283185f/n+R(-.4,.4),l=len*R(.6f,1.18f),rise=R(.05f,.4f),droop=R(.3f,.75f);
   V prev=trunk(y);
   for(int k=1;k<=9;k++){
    float t=k/9.f,w=a+R(-.12f,.12f);
    V p=prev+V{cosf(w)*l/9,l/9*(rise-droop*t*1.6f),sinf(w)*l/9};
    limb(prev,p,.0024f*(1-t)+.0005f,.002f*(1-t)+.0004f,-.3f);
    for(int j=0;j<4;j++){
     float u=R(.01f,.034f)*(1.15f-.5f*t),c=w+R(-1.4f,1.4f);
     limb(p,p+V{cosf(c)*u*.5f,-u*R(.3f,1.1f),sinf(c)*u*.5f},.0005f,.0002f,-.3f);
    }
    if(snow>.08f&&R()<.5f)oval(p+V{0,.0026f,0},.004f*snow,.002f*snow,.0033f*snow,1);
    prev=p;
   }
  }
 }
}
// A dead spruce: a bleached, broken stem with stubs that shorten upward and
// a few bare limbs still holding a little snow.
void snag(float spread,float snow){
 float age=R(.85,1.15),top=R(.6f,.84f);
 bend=R(-.03f,.03f);
 for(float y=0;y<top;y+=.002f)limb(trunk(y),trunk(y+.002f),(.0105f-.0094f*y)*age,(.0105f-.0094f*y)*age,-.5f);
 V tip=trunk(top);
 limb(tip,tip+V{R(-.012f,.012f),.022f,R(-.004f,.004f)},.0045f*age,.0009f,-.5f);
 float angle=0;
 for(float y=.07f;y<top-.015f;y+=R(.016f,.044f)){
  angle+=R(1.7f,2.7f);
  int n=roundf(R(1.6f,4.2f));
  for(int b=0;b<n;b++){
   float a=angle+b*6.283185f/n+R(-.5,.5);
   float l=(.012f+.15f*spread*powf(1-y/top,.7f)*R(.2f,1.f))*(y<.3f&&R()<.7f?R(.2f,.5f):1.f);
   V p=trunk(y),d=V{cosf(a)*l,-l*R(.05f,.5f),sinf(a)*l};
   limb(p,p+d,.0024f,.0007f,-.5f);
   if(l>.05f)for(int j=0;j<3;j++){
    V m=p+d*R(.4f,.9f);
    float w=a+R(-.8f,.8f);
    limb(m,m+V{cosf(w)*.02f,R(-.012f,.004f),sinf(w)*.02f},.0009f,.0003f,-.5f);
   }
   if(snow>.08f&&R()<.7f)oval(p+d*.55f+V{0,.0024f,0},.007f*snow*l/.06f+.002f,.0022f*snow,.004f*snow,1);
  }
 }
}
void bough(float angle,float h,float len,float sag,float snow) {
 V orig=sampleView?V{0,0,0}:trunk(h);
 V prev=orig;
 float sway=R(-.25,.25), curve=R(.32f,.57f);
 float span=.70f+len*2;
 float spacing=max(.0039f,min(.008f,len/13));
 for(float r=spacing;r<len;r+=spacing){
  float t=r/len,ang=angle+t*sway;
  V p=orig+V{cosf(ang)*r, sag*r*(curve*t-1)+.011f*sinf(5*t),sinf(ang)*r};
  limb(prev,p,.0038f*(1-t)+.0009f,.0033f*(1-t)+.0009f,.05f);
  float load=snow*R(.76f,1.25f);
  if(load>.12f)oval(p+V{0,.0065f*load,0},.012f*load,.0091f*load,.011f*load,1);
  for(int sign:{-1,1}){
   float a=ang+sign*R(.4,1.3),size=R(.72,1.12)*span*(1.14f-.46f*t);
   float l=(.014f+.19f*len*(1-t))*R(.72f,1.25f);
   V dir={cosf(a)*l,-l*R(.1f,.84f)+.005f,sinf(a)*l};
   spray(p,dir,size,load);
   if(t<.76f){
    V q=p+dir*.71f;
    spray(q,V{cosf(a-.3f*sign)*.011f,-l*R(.09f,.85f),sinf(a-.3f*sign)*.011f},size*.83f,load*.78f);
   }
  }
  if(t>.74)spray(p,{cosf(ang)*.018f,.007f,sinf(ang)*.018f},.64f,load);
  prev=p;
 }
}
int main(int argc,char**argv){
 int seed=atoi(argv[1]);rng.seed(seed);
 float snow=atof(argv[2]),spread=atof(argv[3]),base=atof(argv[4]);
 for(auto&row:fb)for(auto&px:row)px.depth=-1;
 sampleView=argc>6?atoi(argv[6]):0;
 int kind=argc>7?atoi(argv[7]):0;
 if(kind==1)larch(spread,base,snow);
 else if(kind==2)snag(spread,snow);
 else if(sampleView){
   bough(.013f,.38f,.192f,.448f,snow);
   bough(-.069f,.38f,.161f,.613f,snow*.81f);
 }else{
 float age=R(.69,1.19);
 bend=R(-.024f,.021f);
 for(int i=0;i<497;i++){
  float y=i*.002f;
  limb(trunk(y),trunk(y+.002f),(.011f-.0101f*y)*age,(.011f-.0101f*y)*age,-.1f);
 }
 for(float u=base*.43;u<base+.06;u+=R(.017,.075)){
   V p=trunk(u);
   float a=R(-1.8,3.5),l=R(.008,.036)*spread;
   limb(p,p+V{l*cosf(a),-l*R(.04,.66),l*sinf(a)},.0023,.00067,-.13);
 }
 float angle=0;
 for(float y=base;y<.982f;y+=R(.019f,.044f)*age){
  float len=.183f*spread*powf(1-y,.782f)*R(.73f,1.14f);
  angle+=R(1.7f,2.7f);
  int branches=roundf(R(4.f,7.4f)-y*1.6f);
  for(int b=0;b<branches;b++){
   float l=len*R(.67f,1.17f);
   float cap=(1-y)*8;
   if(y>.93f){
     float a=angle+b*6.283185f/branches;
     V p=trunk(y),q=p+V{cosf(a)*l,.008f+sinf(a)*l*.14f,sinf(a)*l};
     limb(p,q,.0033f,.0012f,.22f);
     spray(p,q+V{-p.x,-p.y-.001f,0},min(.58f,cap),snow*.74f);
   }else{
    bough(angle+b*6.283185f/branches+R(-.29,.29),y+R(-.01f,.009f),l,R(.20f,1.16f)-.6f*y,snow*R(.65f,1.28f)*(1-.22f*y));
   }
  }
 }
 }
 auto val=[](float v){return uint8_t(max(0.f,min(255.f,v)));};
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
  auto p=fb[y][x]; if(p.depth<-.5)continue;
  float light=0,open=0;
  for(int k=0;k<6;k++){
   float phi=k*.44f+.44f;
   float dx=cosf(phi),dy=sinf(phi);
   float o=1;
   for(float i=4;i<208;i=i*1.48f+2){
    int xx=x+int(i*dx),yy=y-int(i*dy);
    if(yy<0||xx<0||xx>=W)break;
    o=min(o,sat(.55f-(fb[yy][xx].depth-p.depth)*H/i));
   }
   open+=o/6;
  }
  for(int k=0;k<6;k++){
   float o=1;
   for(float i=8;i<1024;i=i*1.14f+3){
    int xx=x+int(i*(.83f+k*.017f)),yy=y-int(i*(.54f-k*.011f));
    if(yy<0||xx>=W)break;
    o=min(o,sat(.83f-(fb[yy][xx].depth-p.depth)*H/i-.36f));
   }
   light+=o/6;
  }
  float vis=.33f+.47f*open+.19f*(p.depth*4.f+.62f)+.17f*p.normal;
  float direct=light*sat(p.normal+.42f);
  V col;
  if(p.mat==1){
   col=V{165,198,236}*(vis*1.067f)+V{194,157,112}*direct+V{9,13,18}*R(.45f,1.22f);
  }else if(p.mat<-.4f){
   float groove=R(.84,1.08f)+sinf(y*.09f+sinf(x*.3f))*.12f;
   col=V{104,101,97}*(vis*groove)+V{96,86,70}*direct;
  }else if(p.mat<-.28f){
   // Bare larch twigs: grey with a little warmth, not the spruce's brown bark.
   col=V{92,86,82}*(vis*R(.86f,1.08f))+V{84,74,60}*direct;
  }else if(p.mat<0){
   float groove=R(.81,1.10f)+sinf(x*.26f+cosf(y*.021f))*.15f;
   col=V{77,63,58}*(vis*groove)+V{74,61,45}*direct;
  }else{
   col=V{27,44,50}*(vis*(.6f+p.mat))+V{64,73,53}*(direct*(.4f+p.mat))+V{5,12,16};
  }
  out[y][x]={val(col.x),val(col.y),val(col.z),255};
 }
 FILE*f=fopen(argv[5],"wb");fwrite(out,4,H*W,f);fclose(f);
}
