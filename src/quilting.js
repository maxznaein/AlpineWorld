// A quilted mattress, shared by the mats at the piste (signage.js) and round the
// lift towers (homestead.js). `p` is metres along and up it, `h` its height.
export const quilting=noise=>`
  vec3 quilted(vec3 col,vec2 p,float h,float seed,float up,float close,out vec2 turn){
    vec2 cell=vec2(.42,h/max(2.,floor(h/.36+.3))),q=fract(p/cell)-.5,d=(.5-abs(q))*cell,aa=fwidth(p);
    float e=min(d.x,d.y),blur=aa.x+aa.y,thread=min(1.,.016/(blur+.001)),fine=${noise}(p*vec2(31.,37.)+seed*5.);
    // Each square is stuffed, puckered along its seams, and has been skied into.
    float along=d.x<d.y?p.y:p.x,pucker=(${noise}(vec2(along*30.,seed*9.+floor(p.x/cell.x)))-.5)*smoothstep(.09,.0,e)*close;
    turn=sign(q)*q*q*3.4+(d.x<d.y?vec2(.3,1.):vec2(1.,.3))*pucker*1.5;
    turn+=(vec2(${noise}(p*2.1+seed*7.),${noise}(p*2.1+seed*7.+31.))-.5)*.75;
    col*=(1.-.62*smoothstep(.013+blur,.0,e)*thread)*(1.-.24*smoothstep(.11,.0,e))*(.84+.26*${noise}(p*2.3+seed*11.));
    float scuff=smoothstep(.60,.74,.62*${noise}(p*vec2(1.7,8.)+seed*13.)+.38*${noise}(p*vec2(8.,41.)+seed));
    col=mix(col,col*.6+.17,scuff*.4*close);
    col=mix(col,vec3(.16,.16,.16),.42*smoothstep(.34,.0,p.y)*(.35+fine));
    // Two straps of webbing, each with its buckle.
    float s=min(abs(p.y-h*.20),abs(p.y-h*.80)),strap=smoothstep(.027+blur*.5,.021,s);
    col=mix(col,vec3(.022,.024,.028)*(.7+.6*step(.5,fract(p.x*70.)))*(1.+.5*fine),strap*.94);
    vec2 b=vec2(abs(fract(p.x/1.35+seed)-.5)*1.35,s);float steel=step(b.x,.05)*step(b.y,.036),slot=step(abs(b.x-.018),.007)*step(b.y,.024);
    col=mix(col,vec3(.42,.45,.48)*(.75+.5*fine),steel*(1.-slot));turn*=1.-.8*strap;
    // Snow along the top, hanging over in a ragged lip.
    float wave=.6*${noise}(vec2(p.x*4.6+seed*31.,3.))+.4*${noise}(vec2(p.x*15.,seed*9.)),hang=.13*(.15+wave)*smoothstep(.12,.3,h);
    float lie=max(smoothstep(.45,.7,up+.22*(fine-.5)),smoothstep(.02,-.012,h-p.y-hang)*step(-.5,up));
    turn*=1.-lie;
    return mix(col,vec3(.80,.86,.95),lie);
  }`
