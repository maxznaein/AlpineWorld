// A seamless 12 metre patch of carved snow. Build outside the source tree.
// g++ -std=c++17 -O3 art/cut-snow.cpp -o /path/to/cut-snow
// /path/to/cut-snow | convert ppm:- -quality 88 -define webp:method=6 public/assets/cut-snow.webp
// Red and green store the +/- gradients. Blue carries the surface height
// and a short range cavity term. The shader lights them on the mountain.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
using namespace std;
constexpr int N=1536;
constexpr float span=12.f, m=N/span, pi=3.14159265f;
uint32_t seed=17204117;
float unit(){
  seed^=seed<<13; seed^=seed>>17; seed^=seed<<5;
  return (seed>>8)*(1.f/16777216.f);
}
float range(float a,float b){return a+(b-a)*unit();}
float sq(float x){return x*x;}
float sat(float x){return clamp(x,0.f,1.f);}
int at(int x,int y){return (x+2*N)%N+N*((y+2*N)%N);}
vector<float> h(N*N),temp(N*N);

// Rounded pieces of broken crust, scattered with their long axes along
// the prevailing direction. Ellipses have no edge discontinuities.
void deposit(float x,float y,float a,float b,float bearing,float lift){
  x*=m; y*=m; a*=m; b*=m;
  float cs=cosf(bearing),sn=sinf(bearing);
  int rx=ceilf(abs(cs)*a+abs(sn)*b),ry=ceilf(abs(sn)*a+abs(cs)*b);
  for(int j=int(y)-ry;j<=int(y)+ry;j++){
    float dy=j-y;
    for(int i=int(x)-rx;i<=int(x)+rx;i++){
      float dx=i-x;
      float q=1-sq((dx*cs+dy*sn)/a)-sq((dy*cs-dx*sn)/b);
      if(q>0)h[at(i,j)]+=lift*q*q;
    }
  }
}

void cut(float radius,float length,float angle,float height,int pair){
  float x=range(0,span),y=range(0,span);
  const float bend=range(-.123,.123),ripple=range(0,pi*2),angle0=angle;
  const float separation=range(.151,.236),pressure=range(-.65,.65);
  const float step=.011f;
  const int first=pair?-1:0,last=pair?1:0;
  for(float dist=0;dist<length;dist+=step){
    float fade=sat(dist/(length*.17f))*sat((length-dist)/(length*.22f));
    float u=dist-length*.5f;
    angle=angle0+u*bend+.033f*sinf(dist*1.89f+ripple)+.006f*cosf(dist*8.33f);
    const float dx=sinf(angle),dy=cosf(angle);
    x+=step*dx; y+=step*dy;
    for(int ski=first;ski<=last;ski+=2){
      float f=(separation+.025f*sinf(dist*1.6f))*ski;
      float px=x+dy*f,py=y-dx*f;
      float energy=fade*(1+pressure*ski)*(.64f+.31f*sinf(dist*3.25f+ripple+ski)+.11f*cosf(dist*8.82f+ripple));
      float s=height*max(.014f,energy);
      float w=radius*(1+.136f*sinf(dist*4.7f+ripple)+.07f*cosf(dist*12.81f));
      float base=-angle;
      // The ski compresses a smooth trough. A steel edge leaves sharper
      // scratches inside it. Roll displaced snow onto the outside bank.
      deposit(px,py,w*1.25f,.039f,base,-s*.27f);
      for(int side: {-1,1}){
        float rim=side*w*(1.13f+.042f*sinf(dist*13.f+side));
        float lifted=s*(.35f+side*pressure*.29f)*range(.68f,1.2f);
        deposit(px+rim*dy,py-rim*dx,.52f*w,.031f,base,lifted);
        float rail=w*.69f*side;
        deposit(px+rail*dy,py-rail*dx,.018f,.038f,base,-s*.161f);
        if(unit()<.37f){
          float out=side*w*range(1.16,1.91);
          deposit(px+out*dy,py-out*dx,range(.015,.066),range(.036,.146),
                  base+range(-.27,.27),lifted*range(.26,1.17));
        }
      }
      if(!pair&&radius>.09f&&unit()<.22f){
        const float offset=w*range(-.82,.82);
        deposit(px+offset*dy,py-offset*dx,.018f,.22f,base,-s*.102f);
      }
    }
  }
}

int main(){
  // Broad wind streaks, ski scuffs in the fall line, side slips and short
  // traverses. Short strikes overlap longer lines as on a busy forest run.
  for(int i=0;i<2800;++i){
    float w=range(.027,.184),l=w*range(1.34,6.73);
    deposit(unit()*span,unit()*span,w,l,range(-.39,.07),range(-.08,.108)*w);
  }
  for(int i=0;i<21;i++)cut(range(.041,.081),range(3.1,9.7),range(-.44,.39),range(.009,.024),1);
  for(int i=0;i<28;i++)cut(range(.088,.218),range(1.3,5.1),range(-.88,.81),range(.008,.022),0);
  for(int i=0;i<58;i++)cut(range(.018,.051),range(.48,3.56),range(-.93,.76),range(.004,.011),0);
  for(int i=0;i<8200;i++){
    float x=range(0,span),y=range(0,span);
    float k=range(.006,.053);
    deposit(x,y,k,range(1.02,2.6)*k,range(-.83,.67),range(.001,.006));
  }
  for(int pass=0;pass<3;pass++){
    for(int j=0;j<N;j++)for(int i=0;i<N;i++)
      temp[i+j*N]=(h[at(i-1,j)]+h[at(i+1,j)]+h[at(i,j-1)]+h[at(i,j+1)]+h[i+j*N]*4)*.125f;
    h.swap(temp);
  }
  vector<unsigned char> rgb(3*N*N);
  auto encode=[](float x){return uint8_t(127.5f+127.f*tanhf(x));};
  for(int j=0;j<N;j++)for(int i=0;i<N;i++){
    const int k=at(i,j);
    float dx=(h[at(i+1,j)]-h[at(i-1,j)])*m*.5f;
    float dy=(h[at(i,j+1)]-h[at(i,j-1)])*m*.5f;
    float cavity=h[k]-.25f*(h[at(i-7,j)]+h[at(i+7,j)]+h[at(i,j-7)]+h[at(i,j+7)]);
    rgb[k*3]=encode(dx*1.72f);
    rgb[k*3+1]=encode(dy*1.72f);
    rgb[k*3+2]=encode(h[k]*29.f+cavity*53.f);
  }
  printf("P6\n%d %d\n255\n",N,N);
  fwrite(rgb.data(),1,rgb.size(),stdout);
}
