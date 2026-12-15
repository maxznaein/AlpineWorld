// Polar height field renderer for the panoramic backplates.
// Values are metres east, north, and up from the observation point.
#include <algorithm>
#include <vector>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
using namespace std;
struct C {float r,g,b; C operator+(const C&c) const {return {r+c.r,g+c.g,b+c.b};} C operator*(float k) const {return {r*k,g*k,b*k};} C operator*(const C&c) const{return {r*c.r,g*c.g,b*c.b};}};
float sat(float t){return max(0.f,min(1.f,t));}
float mix(float a,float b,float f){return a+(b-a)*f;}
C mix(C a,C b,float f){return a*(1-f)+b*f;}
float smooth(float a,float b,float x){float v=sat((x-a)/(b-a));return v*v*(3-2*v);}
float rand2(int x,int y){
 unsigned int h=(unsigned(x)*0x9e3779b9u)^(unsigned(y)*0x5f356495u);
 h^=h>>16; h*=0x7feb352d;h^=h>>15;h*=0x846ca68b;h^=h>>16;return float(h)*4.656612873e-10f-1;
}
float noise(float x,float y) {
 int i=floorf(x),j=floorf(y); x-=i;y-=j;x=x*x*(3-2*x);y=y*y*(3-2*y);
 return mix(mix(rand2(i,j),rand2(i+1,j),x),mix(rand2(i,j+1),rand2(i+1,j+1),x),y);
}
float cubic(float* a,int d,float t){
 float m=.5f*(a[d]-a[-d]),n=.5f*(a[2*d]-a[0]),k=a[d]-a[0];
 return a[0]+t*(m+t*(3*k-2*m-n+t*(n+m-2*k)));
}
struct Pixel{uint8_t r,g,b,a;};
vector<float> dem;
int W,H,mode;
float cx,cy,mx,my,h0,heading,exag,snowline,sunx,suny,sunz,slope;
const float rad=0.01745329252f;
float raw(float x,float y){
 float u=cx+x*mx,v=cy-y*my;
 int i=int(u),j=int(v); if(i<1||j<1||i>W-3||j>H-3)return -200;
 float q[4],*a=&dem[(j-1)*W+i];
 for(int k=0;k<4;k++)q[k]=cubic(a+k*W,1,u-i);
 return cubic(q+1,1,v-j);
}
float surface(float x,float y){
 float warp=noise(x*.007,y*.014);
 float xx=x+warp*5+noise(x*.071,y*.061)*1.45f,yy=y+noise(x*.009,y*.01)*4;
 float e=raw(xx,yy);
 float fine=7*(.42-abs(noise(xx*.026,yy*.031)))+3.4f*noise(x*.07+warp,y*.09)+1.7f*noise(x*.187,y*.155)+.7f*noise(x*.42,y*.39)+.24f*noise(x*.97,y*.82);
 return e+fine*(.22f+.78f*smooth(snowline-550,snowline+750,e));
}
float shadow(float x,float y,float h){
 float shadow=1;
 for(float s=26;s<6200;s=s*1.19f+12){
  float a=raw(x+s*sunx,y+s*suny);
  shadow=min(shadow,.55f+(h-a+s*slope+3)/(.025f*s+9.f));
  if(shadow<=0)break;
 }
 return sat(shadow);
}
Pixel shade(float x,float y,float h,float r,float fp){
 float step=max(.52f,fp*.42f);
 float dx=(surface(x+step,y)-surface(x-step,y))*.5f/step;
 float dy=(surface(x,y+step)-surface(x,y-step))*.5f/step;
 const float d=24;
 float a=raw(x-d,y),b=raw(x+d,y),c=raw(x,y-d),e=raw(x,y+d);
 float vx=(b-a)/(2*d),vy=(e-c)/(2*d);
 float sl=sqrtf(vx*vx+vy*vy),ss=sqrtf(dx*dx+dy*dy);
 float detail=noise(x*1.8f,y*1.8f)*.58f+noise(x*.34f,y*.43f)*.39f;
 float nl=(sunz-(sunx*dx+suny*dy)*exag)/sqrtf(1+ss*ss*exag*exag);
 float ao=sat(.76f+(h-(a+b+c+e)*.25f)*.032f);
 float ambient=max(.45f,ao*.37f+.64f-.11f*ss+.03f*detail);
 float levels=noise(h*.103f+.009f*x+y*.012f,0);
 float tr=1-smooth(snowline-210,snowline+110,h+noise(x*.004,y*.003)*52+detail*116);
 float cliffs=sl*.61f+ss*.39f+detail*.24f-.12f*levels;
 float snow=1-smooth(.80f,1.03f,cliffs-.17f*(1-ao));
 float shade=shadow(x,y,h);
 float lit=shade*sat(nl)*.96f;
 float ridge=1/(.55f+sl);
 float forest=sat(tr*(1-smooth(.54f,1.08f,sl))*(.80f+detail*.32f+.12f*noise(x*.003f,y*.002f)));
 float tone=.96f+.11f*levels+.12f*detail;
 C sky{184,210,237},ambientLight{136,170,212},directLight{184,151,113};
 C rock{.23f,.239f,.265f},wood{.21f,.284f,.32f};
 float density=.000058f;
 if(mode==1){sky={174,205,238};ambientLight={145,176,219};density=.000065f;}
 if(mode==2){sky={239,213,196};ambientLight={154,165,193};directLight={231,152,85};density=.000096f;}
 if(mode==3){sky={205,218,227};ambientLight={174,197,222};directLight={95,88,80};density=.00024f;}
 if(mode==4){sky={250,196,186};ambientLight={154,144,182};directLight={240,136,100};density=.000103f;}
 if(mode==5){sky={48,80,117};ambientLight={67,100,146};directLight={66,78,74};density=.000112f;}
 C material=mix(mix(rock*tone,C{.984,1,1},snow),wood*(tone+.33f*detail),forest);
 C light=ambientLight*(ambient*(.90f+.2f/(1+sl*sl)))+directLight*lit;
 C result=material*light;
 float fog=1-expf(-density*(max(0.f,r-240.f)+500.f)*(1+.56f*tr));
 float mist=sat((r-2200.f)/7200.f)*smooth(snowline+180,snowline-450,h)*.49f;
 result=mix(result,sky,1-(1-sat(fog))*(1-mist));
 float close=sat((2600-r)/1150);
 result=mix(result,sky*(.62f+.05f*noise(x*.004f,y*.006f)+.04f*detail),smooth(.12f,.62f,close));
 result=mix(result,sky,smooth(.16f,.93f,close)*.67f);
 auto toByte=[](float x){return uint8_t(min(255.f,max(0.f,x+.5f)));};
 return {toByte(result.r),toByte(result.g),toByte(result.b),255};
}
int main(int argc,char**argv){
 H=atoi(argv[2]);W=atoi(argv[3]);cx=atof(argv[4]);cy=atof(argv[5]);mx=atof(argv[6]);my=atof(argv[7]);
 dem.resize(W*H);
 FILE* f=fopen(argv[1],"rb");if(fread(dem.data(),4,W*H,f)!=(size_t)W*H)return 1;fclose(f);
 h0=atof(argv[8]);heading=atof(argv[9]);exag=atof(argv[10]);snowline=atof(argv[11]);
 float az=(heading+atof(argv[12]))*rad,el=atof(argv[13])*rad;
 mode=atoi(argv[14]);
 sunx=sin(az);suny=cos(az);sunz=tan(el);slope=tan(el)/exag;
 int width=atoi(argv[15]),height=width*3/8;
 vector<Pixel> out(width*height);
 const float range=216.f*rad/width;
 #pragma omp parallel for schedule(dynamic,32)
 for(int i=0;i<width;i++){
  float angle=(i+.5f-.5f*width)*range+heading*rad;float vx=sin(angle),vy=cos(angle);
  int scan=height-1;
  float prev=-2.f,prevR=0,prevH=0;
  for(float r=850;r<22300;r+=max(.52f,r*range*.67f)){
   float h=surface(r*vx,r*vy)-1900.f*powf(sat((2600.f-r)/1750.f),2.45f);
   float tanAlt=(h-h0)*exag/r;
   if(tanAlt>prev){
    int row=max(0,int(ceilf(height*.5f-atanf(tanAlt)/range-.5f)));
    if(row<=scan){
     for(int j=scan;j>=row;j--){
      float weight=prevR>0?sat((tanf((height*.5f-j-.5f)*range)-prev)/(tanAlt-prev)):1;
      float dist=mix(prevR,r,weight);
      out[i+width*j]=shade(dist*vx,dist*vy,mix(prevH,h,weight),dist,dist*range);
     }
     scan=row-1;
    }
   }
   if(scan<0)break;
   prev=tanAlt;prevR=r;prevH=h;
  }
 }
 f=fopen(argv[16],"wb");fwrite(out.data(),4,out.size(),f);fclose(f);
}
