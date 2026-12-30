// The Ember Bowl below Karnvoss: a volcano with its near side blown open, worn by water and frost as in art/skyline.cpp,
// through beds of hard lava and soft ash, which is what leaves cliffs and gullies on it.
//   g++ -O3 -march=native art/crater.cpp -o crater && ./crater <file>
// The file: 1200 * 800 floats, metres above the foot, one every 3 m: x to the right, z toward the skier. art/crater.py bakes it.
#include <cmath>
#include <cstdio>
#include <vector>
#include <algorithm>
using namespace std;
const int nx=1200,nz=800,N=nx*nz;const double cell=3;
double rnd(int x,int y,int k){unsigned h=x*374761393u+y*668265263u+(k+3719)*2246822519u;h=(h^(h>>13))*1274126177u;h^=h>>16;return h/4294967295.;}
double noise(double x,double y,int k){int i=floor(x),j=floor(y);double a=x-i,b=y-j;a=a*a*a*(a*(a*6-15)+10);b=b*b*b*(b*(b*6-15)+10);
  return (rnd(i,j,k)*(1-a)+rnd(i+1,j,k)*a)*(1-b)+(rnd(i,j+1,k)*(1-a)+rnd(i+1,j+1,k)*a)*b;}
double fbm(double x,double y,int k,int o){double s=0,a=.5;for(;o--;a*=.5,x=x*2.03+7.1,y=y*2.03+3.7,k++)s+=a*noise(x,y,k);return s;}
double step(double a,double b,double x){x=min(1.,max(0.,(x-a)/(b-a)));return x*x*(3-2*x);}
int main(int c,char**v){
  vector<float> h(N),area(N),soft(N);vector<int> to(N),order(N),first(N+1),kids(N);
  for(int j=0;j<nz;j++)for(int i=0;i<nx;i++){
    const double x=(i+.5-nx/2)*cell,z=(j+.5-nz/2)*cell,X=x/1480+.16*(fbm(x/520,z/520,1,4)-.47),Z=z/1010+.16*(fbm(x/520,z/520,31,4)-.47);
    const double r=hypot(X,Z),a=atan2(X,Z),front=step(-.2,.95,cos(a+.2)),breach=1-step(.12,.95,fabs(a-.08));
    // Higher teeth on the rim here and there, a lower lip in front and the gap the blast left in it.
    const double rim=.40+.05*(noise(5*cos(a),5*sin(a),50)-.5),teeth=fbm(3.4*cos(a)+9,3.4*sin(a),60,4)-.47;
    const double lip=1010-130*front-190*breach+330*teeth,out=lip*pow(1-min(1.,max(0.,(r-rim)/(1.02-rim))),1.25),in=350+(lip-350)*pow(step(.12,rim,r),.8);
    // Old flows run down the flanks as broad ribs.
    const double flows=70*step(.42,.6,r)*(1-step(.75,1,r))*(noise(a*4.2+40,r*2,70)-.4);
    h[j*nx+i]=max(0.,(r<rim?in:out)+flows+26*(fbm(x/90,z/90,80,5)-.47)*(1-step(.85,1.02,r)));
  }
  const int dx[8]={1,-1,0,0,1,1,-1,-1},dz[8]={0,0,1,-1,1,-1,1,-1};
  for(int t=0;t<70;t++){
    #pragma omp parallel for
    for(int p=0;p<N;p++){
      const int i=p%nx,j=p/nx;const double x=i*cell,z=j*cell;
      // Beds a few dozen metres thick, dipping away from the vent and broken by faults.
      const double bed=h[p]/74+.0011*x-.0007*z+1.5*fbm(x/330,z/330,90,3),f=bed-floor(bed);
      soft[p]=.5+.9*step(.35,.60,f)*(1-step(.85,1,f))*(.2+1.1*fbm(x/140,z/140,95,3));
      to[p]=p;if(h[p]<=0||!i||!j||i==nx-1||j==nz-1)continue;
      double best=0;for(int k=0;k<8;k++){const int q=p+dz[k]*nx+dx[k];const double s=(h[p]-h[q])/(k<4?1:M_SQRT2)*(.55+.9*rnd(p,k,t*8+99));if(s>best){best=s;to[p]=q;}}
    }
    fill(first.begin(),first.end(),0);for(int p=0;p<N;p++)if(to[p]!=p)first[to[p]+1]++;
    for(int p=0;p<N;p++)first[p+1]+=first[p];
    {vector<int> at(first.begin(),first.end()-1);for(int p=0;p<N;p++)if(to[p]!=p)kids[at[to[p]]++]=p;}
    int m=0;for(int p=0;p<N;p++)if(to[p]==p)order[m++]=p;
    for(int k=0;k<m;k++)for(int q=first[order[k]];q<first[order[k]+1];q++)order[m++]=kids[q];
    fill(area.begin(),area.end(),1.f);for(int k=m-1;k>=0;k--){const int p=order[k];if(to[p]!=p)area[to[p]]+=area[p];}
    for(int k=0;k<m;k++){
      const int p=order[k],q=to[p];if(q==p)continue;
      const double f=.0062*soft[p]*pow(area[p],.52);h[p]=(h[p]+f*h[q])/(1+f);
      const double far=cell*(abs(p-q)==1||abs(p-q)==nx?1:M_SQRT2),lean=soft[p]>.9?1.05:2.1;
      if(h[p]>h[q]+far*lean)h[p]+=.5*(h[q]+far*lean-h[p]);
    }
    vector<float> was=h;
    #pragma omp parallel for
    for(int p=nx;p<N-nx;p++)h[p]+=.06f*(was[p-1]+was[p+1]+was[p-nx]+was[p+nx]-4*was[p]);
  }
  FILE*f=fopen(v[1],"wb");fwrite(h.data(),4,N,f);fclose(f);printf("top %.0f m\n",*max_element(h.begin(),h.end()));
}
