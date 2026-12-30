// A mountain range grown the way ranges grow: rock pushed up in a ring round the skier and worn down by the water that
// runs off it (stream power, solved from the sea upwards, after Braun and Willett 2013), with slopes that slip when too steep.
//   g++ -O3 -march=native art/skyline.cpp -o skyline && ./skyline <seed> <height, km> <file> [how far right of straight ahead one great mountain stands, km] [how far up it a table of hard rock lies, of 1; or, less than 0, how deep a notch splits it in two]
// Which way the water goes has some chance in it, or every gully would run along one of eight lines.
// In the game: merrowfell 7 2.1, firnhallow 5 2.7, tarnholt 12 2.4, isvel 3 2.3 with its mountain at -.2, ildervale 8 2.5 at -.65, purliven 4 2.2 at -.2 with its table (3), vambril 9 2.9 at -.1 split by -.55, vento 32 2.7 at .5, arolla 36 2.7 at .7, kestrel 24 2.6 at .4, asahi 46 1.9 at -.3, lumiere 48 2.9 at .3 split by -.6, boreal 45 1.9 at .3, tasman 47 2.9 at 0 split by -.7, cairn 41 1.7, condor 33 2.7 at -.9 split by -.4, thimbrake 52 2.4 at .3, sereclast 61 2.6 at 0 with its towers (2); each rendered at 2048 wide with 24 samples (merrowfell, firnhallow and tarnholt before there were low ranges all round, and hills and woods in the valley).
// The file: n*n floats, metres above the sea, on a square `span` km wide with the skier in the middle. art/skyline.py renders it.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
using namespace std;
const int n=2000;const double span=44,cell=span*1000/n;
unsigned seed;
double rnd(int x,int y,int k){unsigned h=x*374761393u+y*668265263u+(seed+k)*2246822519u;h=(h^(h>>13))*1274126177u;h^=h>>16;return h/4294967295.;}
double noise(double x,double y,int k){int i=floor(x),j=floor(y);double a=x-i,b=y-j;a=a*a*a*(a*(a*6-15)+10);b=b*b*b*(b*(b*6-15)+10);
  return (rnd(i,j,k)*(1-a)+rnd(i+1,j,k)*a)*(1-b)+(rnd(i,j+1,k)*(1-a)+rnd(i+1,j+1,k)*a)*b;}
double fbm(double x,double y,int k,int o){double s=0,a=.5;for(;o--;a*=.5,x=x*2.03+7.1,y=y*2.03+3.7,k++)s+=a*noise(x,y,k);return s;}
double step(double a,double b,double x){x=min(1.,max(0.,(x-a)/(b-a)));return x*x*(3-2*x);}
int main(int c,char**v){
  seed=atoi(v[1]);const double tall=atof(v[2])*1000;const int N=n*n;
  vector<float> h(N),up(N),hard(N),area(N);vector<int> to(N),order(N),first(N+1),kids(N);
  for(int j=0;j<n;j++)for(int i=0;i<n;i++){
    const double x=(i+.5)/n*span-span/2,y=(j+.5)/n*span-span/2,r=hypot(x,y)+3.2*(fbm(x*.16,y*.16,1,4)-.47);
    // Separate massifs with low ground between them, not one wall; never none at all, or the horizon is a ruled line there.
    const double mass=.45+.55*step(.32,.58,fbm(x*.105+4,y*.105,20,3)),ring=step(6.4,12.5,r)*(1-step(14.5,18.5,r)),
      peaks=step(.30,.70,fbm(x*.30+9,y*.30,80,3));
    double u=ring*mass*(.42+1.3*peaks*peaks);
    // One great mountain straight ahead, with the ranges low round it.
    if(c>4){const double X=x-atof(v[4]),Y=y-10,q=hypot(X*(1+.25*step(0,3,X)),Y*1.1)+2.2*(fbm(x*.42,y*.42,100,4)-.47);u=max(u*(.25+.75*step(3,8,hypot(X,Y))),2.6*(1-step(.3,3.3,q))*(.35+1.3*step(.3,.7,fbm(x*.55,y*.55,120,3))));}
    // Or that mountain split down the middle, by a fault the frost has opened.
    if(c>5&&atof(v[5])<0){const double X=x-atof(v[4])-.25*(fbm(y*.9,3,160,3)-.47),near=1-step(2.5,4,hypot(X,y-10));u*=1-near*(-atof(v[5]))*exp(-X*X/.16);}
    up[j*n+i]=u<.05?0:u;
    hard[j*n+i]=.55+.9*fbm(x*.5,y*.5,40,5);
    h[j*n+i]=up[j*n+i]*30*fbm(x*1.7,y*1.7,60,6);
  }
  const int dx[8]={1,-1,0,0,1,1,-1,-1},dy[8]={0,0,1,-1,1,-1,1,-1};
  for(int t=0;t<100;t++){
    #pragma omp parallel for
    for(int p=0;p<N;p++){
      const int i=p%n,j=p/n;to[p]=p;if(up[p]<=0||!i||!j||i==n-1||j==n-1)continue;
      double best=0;for(int k=0;k<8;k++){const int q=p+dy[k]*n+dx[k];const double s=(h[p]-h[q])/(k<4?1:M_SQRT2)*(.55+.9*rnd(p,k,t*8+99));if(s>best){best=s;to[p]=q;}}
    }
    // From the outlets upwards: each cell after the one it drains to.
    fill(first.begin(),first.end(),0);for(int p=0;p<N;p++)if(to[p]!=p)first[to[p]+1]++;
    for(int p=0;p<N;p++)first[p+1]+=first[p];
    {vector<int> at(first.begin(),first.end()-1);for(int p=0;p<N;p++)if(to[p]!=p)kids[at[to[p]]++]=p;}
    int m=0;for(int p=0;p<N;p++)if(to[p]==p)order[m++]=p;
    for(int k=0;k<m;k++)for(int q=first[order[k]];q<first[order[k]+1];q++)order[m++]=kids[q];
    fill(area.begin(),area.end(),1.f);for(int k=m-1;k>=0;k--){const int p=order[k];if(to[p]!=p)area[to[p]]+=area[p];}
    for(int k=0;k<m;k++){
      const int p=order[k],q=to[p];h[p]+=up[p]*tall*.03;if(q==p)continue;
      const double f=.30*pow(area[p],.44)/hard[p];h[p]=(h[p]+f*h[q])/(1+f);
      const double far=cell*(abs(p-q)==1||abs(p-q)==n?1:M_SQRT2),lean=1.15+1.3*(hard[p]-.55);
      if(h[p]>h[q]+far*lean)h[p]=h[q]+far*lean;
    }
    // Frost and creep round what water leaves sharp, and hide that it only ran eight ways.
    vector<float> was=h;
    #pragma omp parallel for
    for(int p=n;p<N-n;p++)if(up[p]>0)h[p]+=.05f*(was[p-1]+was[p+1]+was[p-n]+was[p+n]-4*was[p]);
  }
  float top=0;for(float q:h)top=max(top,q);
  // Or a table mountain: a bed of hard rock lies level through it at this part of its height, with a cliff under it and a ledge half way down.
  if(c>5&&atof(v[5])>0&&atof(v[5])<2)for(int p=0;p<N;p++){
    const double x=(p%n+.5)/n*span-span/2,y=(p/n+.5)/n*span-span/2,near=1-step(3.4,5.2,hypot(x-atof(v[4]),y-10)),// The beds sag and dip, and the ledge is broken: ruled lines look cut with a knife.
      bed=atof(v[5])+.016*(x-atof(v[4]))+.11*(fbm(x*.55,y*.55,170,3)-.44),q=h[p]/top,w=.10*(fbm(x*1.7,y*1.7,140,5)-.47),ledge=step(.36,.52,fbm(x*.8+3,y*.8,180,3));
    const double cap=.70*min(q,bed-.16)+.20*(ledge*step(bed-.16+w,bed-.125+w,q)+(1-ledge)*step(bed-.17+w,bed-.02+w,q))+.05*max(0.,min(q,bed)-bed+.125)+.26*step(bed-.03+w,bed+w,q)+.10*max(0.,q-bed);
    h[p]=top*(q+(cap-q)*near);
  }
  // Or towers of sandstone (2): what is left of one bed, each worn back in steps to a ledge or two, on an apron of scree.
  if(c>5&&atof(v[5])>=2){
    const double T[2][8][4]={{{-3.1,9.8,.95,.60},{-1.75,9.2,.30,.74},{-.95,9.7,.62,1.},{.15,9.0,.21,.66},{.70,9.6,.50,.86},{1.75,9.3,.27,.62},{2.55,10.,.80,.70},{4.1,10.2,.42,.54}},
      // Or, (3), a table: broad plates of the bed that still join, and two buttes that no longer do.
      {{-3.0,10.2,1.00,.66},{-1.9,9.7,1.15,.90},{-.75,10.1,1.20,1.},{.30,9.6,.85,.93},{1.05,10.,.55,.70},{2.25,9.5,.34,.84},{3.3,10.1,.62,.62},{-3.9,9.4,.30,.50}}};
    for(int p=0;p<N;p++){
      const double x=(p%n+.5)/n*span-span/2-atof(v[4]),y=(p/n+.5)/n*span-span/2;if(hypot(x,y-9.7)>7)continue;
      // Deep joints run in from the edge, so no wall is round or smooth.
      const double crack=.55*(fbm(x*2.3,y*2.3,200,6)-.47)+.62*(fabs(2*noise(x*4.4+y*1.9,y*4.4-x*1.9,210)-1)-.5),big=fbm(x*1.1,y*1.1,220,4)-.47;
      double all=.30*top*(1-step(.4,4.2,hypot(x*.8-.3,y-9.7)))*(.75+.7*fbm(x*1.4,y*1.4,230,6));
      for(auto&t:T[atof(v[5])>=3]){
        const double q=hypot(x-t[0],(y-t[1])*.8)/t[2]+crack*(.16+.05/t[2])+.4*big,ragged=.13*(fbm(x*4.1,y*4.1,240,4)-.47)+.09*big+.05*(x-t[0]);
        const double wall=.40*(1-step(.96,1.12,q))+.24*(1-step(.80,.93,q+.5*big))+.36*(1-step(.52,.76,q-.3*big)),scree=.24*(1-step(1.,2.5,q));
        all=max(all,top*(scree+(t[3]+ragged-.24)*wall));
      }
      const double near=1-step(4.6,6.6,hypot(x,y-9.7));
      h[p]=max(h[p]*(1-.72*near),all);
    }
  }
  top=0;for(float q:h)top=max(top,q);
  for(float&q:h)q*=tall/top;
  FILE*f=fopen(v[3],"wb");fwrite(h.data(),4,N,f);fclose(f);printf("top %.0f m before scaling\n",top);
}
