// The rooms the story talks in: Mum's kitchen, a hospital room, a hotel
// corridor, the ticket office and the garage with the team van. Built round the origin on a flat floor,
// back wall at -z with a real window onto the mountain that is loaded.
// scenes.js (roomBlock) says where people stand; cutscene.js puts it up.
import * as T from 'three'
import {Parts,loft} from './mesh.js'
import {roomSize} from './scenes.js'
const {w:W,front:F,back:B,h:H}=roomSize
const thick=.12 // walls
const styles={
  kitchen:{wall:'#e9dfcc',low:'#b98a5a',floor:'#a8794d',win:[-.2,2.2,.95,2.15]},
  ward:{wall:'#e6edec',low:'#a9c6c4',floor:'#b9c2c4',win:[-.2,2.6,1,2.3]},
  hotel:{wall:'#dfd0b8',low:'#7d4f31',floor:'#7c2f34',win:[3.05,1.1,.9,2.25]},
  office:{wall:'#e4dccb',low:'#9a7350',floor:'#8d8478',win:[2.35,1.6,1,2.2]},
  van:{wall:'#cfd2d0',low:'#7e8a90',floor:'#8f9190',win:[3.2,1.1,1.15,2.2]}
}
// Nothing in a lived-in room has a knife edge: blocks come rounded, and roomMaterial() wears the paint and the wood away there.
class Things extends Parts{
  block(c,x,y,z,w,h,d,r=Math.min(w,h,d)<.012?0:Math.min(.011,.32*Math.min(w,h,d)),rx=0,ry=0,rz=0,n=1){
    // Its normals are three long, which light does not see: so roomMaterial() knows a hard thing that wears from cloth that does not.
    super.block(c,x,y,z,w,h,d,r,rx,ry,rz,n);if(r)this.parts.at(-1).attributes.normal.array.forEach((v,i,a)=>a[i]=3*v);return this
  }
  // A turned thing: [height, radius] up a line at (x, z).
  turned(c,x,y,z,rows,n=16){return this.add(loft(rows.map(([h,r])=>[h,r,r]),n),c,x,y,z)}
  // Cloth or paper: a sheet of w by d whose points `at(u,v)` (0 to 1) lifts to [x, y, z]; seen from both sides.
  sheet(c,nu,nv,at){
    const p=[],i=[];for(let v=0;v<=nv;v++)for(let u=0;u<=nu;u++){p.push(...at(u/nu,v/nv));if(u&&v){const k=v*(nu+1)+u;i.push(k-nu-2,k-1,k,k-nu-2,k,k-nu-1)}}
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(p,3)).setIndex(i);g.computeVertexNormals()
    const back=g.clone().setIndex([...i].reverse());back.attributes.normal.array.forEach((n,k,a)=>a[k]=-n)
    return this.add(g,c).add(back,c)
  }
}
const plank='#8a5c38',dark='#2a3038',steel='#b8c0c6',white='#f1f3f3'
function shell(b,s){
  const [x,w,y0,y1]=s.win,z=-B-thick/2,l=x-w/2,r=x+w/2,half=W/2
  b.block(s.floor,0,-thick/2,(F-B)/2,W,thick,F+B)
  b.block('#f3f1ea',0,H+thick/2,(F-B)/2,W,thick,F+B)
  // The back wall in four pieces round the opening.
  b.block(s.wall,(l-half)/2,H/2,z,l+half,H,thick).block(s.wall,(r+half)/2,H/2,z,half-r,H,thick)
   .block(s.wall,x,y0/2,z,w,y0,thick).block(s.wall,x,(y1+H)/2,z,w,H-y1,thick)
  for(const k of [-1,1])b.block(s.wall,k*(half+thick/2),H/2,(F-B)/2,thick,H,F+B)
  b.block(s.wall,0,H/2,F+thick/2,W,H,thick)
  // Panelling and skirting.
  b.block(s.low,(l-half)/2,.45,-B+.015,l+half,.9,.03).block(s.low,(r+half)/2,.45,-B+.015,half-r,.9,.03).block(s.low,x,.45,-B+.015,w,.9,.03)
  for(const k of [-1,1])b.block(s.low,k*(half-.015),.45,(F-B)/2,.03,.9,F+B)
  // Window frame, glazing bar and sill.
  for(const k of [l,r,x])b.block(white,k,(y0+y1)/2,-B,.06,y1-y0+.06,.1)
  for(const k of [y0,y1])b.block(white,x,k,-B,w+.06,.06,.1)
  for(const [m,q] of [[(l+x)/2,x-l],[(x+r)/2,r-x]]){
    for(const k of [-1,1])b.block(white,m+k*(q/2-.050),(y0+y1)/2,-B+.012,.045,y1-y0-.06,.05).block(white,m,(y0+y1)/2+k*((y1-y0)/2-.050),-B+.012,q-.08,.045,.05)
  }
  b.block(steel,x-.035,(y0+y1)/2-.12,-B+.06,.022,.07,.012).bar(steel,.008,[x-.035,(y0+y1)/2-.12,-B+.075],[x-.035,(y0+y1)/2-.23,-B+.080])
  b.block(white,x,y0-.05,-B+.1,w+.2,.04,.24)
  // Rail on the panelling, skirting board and the cornice under the ceiling.
  for(const [y,h,t] of [[.91,.035,.04],[.05,.1,.04],[H-.035,.07,.05]]){
    const c=y>1?'#f3f1ea':s.low
    b.block(c,(l-half)/2,y,-B+t/2,l+half,h,t).block(c,(r+half)/2,y,-B+t/2,half-r,h,t).block(c,x,y,-B+t/2,w,h,t)
    for(const k of [-1,1])b.block(c,k*(half-t/2),y,(F-B)/2,t,h,F+B)
  }
}
// A painted view: a ridge line on a flat sheet, `up` the heights across it from 0 to 1.
const ridge=(b,color,up,w,h,x,y,z,ry=0)=>{
  const p=new T.Shape([new T.Vector2(-w/2,0),new T.Vector2(w/2,0),...up.map((v,i)=>new T.Vector2(w/2-w*i/(up.length-1),v*h))])
  b.add(new T.ShapeGeometry(p),color,x,y,z,0,ry)
}
const far=[.5,.62,.55,.8,.66,.9,.7,.78,.52,.6,.44],hill=[.2,.34,.3,.5,.62,.48,.4,.26,.34,.22,.3]
// A framed picture on a side wall (side -1 or 1).
function picture(b,side,z,y,w,h,frame=plank){
  const at=k=>side*(W/2-k)
  b.block(frame,at(.015),y,z,.03,h+.09,w+.09,.006).block('#f4f1e8',at(.031),y,z,.004,h,w).block('#bcd6e6',at(.034),y,z,.004,h-.09,w-.09)
  for(const [c,up,k] of [['#8fa9bd',far,.037],['#eef4f8',hill,.038]])ridge(b,c,up,w-.09,h-.09,at(k),y-h/2+.045,z,-side*Math.PI/2)
}
const curtains=(b,color,win)=>{
  const [x,w,,y1]=win
  b.bar(steel,.012,[x-w/2-.34,y1+.1,-B+.09],[x+w/2+.34,y1+.1,-B+.09])
  // Pushed aside in uneven pleats, wider at the hem.
  for(const k of [-1,1])b.sheet(color,42,6,(u,v)=>{const w=.30+.06*(1-v),p=u*6.5*2*Math.PI+k;return [x+k*(w0(w)+(u-.5)*w),.97+v*(y1+.09-.97),-B+.085+.020*Math.sin(p)+.008*Math.sin(p*.37+3*v)]})
  function w0(a){return w/2+.02+a/2}
  for(const k of [-1,1])for(let i=0;i<7;i++)b.add(new T.TorusGeometry(.018,.0035,5,10).rotateY(Math.PI/2),steel,x+k*(w/2+.05+i*.043),y1+.092,-B+.09)
}
const chair=(b,x,z,turn,color=plank)=>{
  // turn 1 looks along +x, -1 along -x
  for(const u of [-.17,.17])for(const v of [-.17,.17])b.bar(color,.015,[x+u*1.12,0,z+v*1.08],[x+u,.46,z+v],.021,10)
  for(const v of [-.18,.18])b.bar(color,.010,[x-.185,.20,z+v],[x+.185,.20,z+v],.010,7)
  b.block(color,x,.475,z,.42,.036,.42,.016)
  for(const v of [-.18,.18])b.bar(color,.0195,[x-turn*.195,.47,z+v],[x-turn*.250,.965,z+v],.015,10)
  for(const [y,t] of [[.70,.223],[.90,.245]])b.block(color,x-turn*t,y,z,.018,.085,.36,.008,0,0,turn*.11)
}
function door(b,x,color,label){
  b.block(white,x,1.05,-B+.02,1.02,2.12,.05).block(color,x,1.03,-B+.045,.88,2.04,.04).block(steel,x+.35,1.02,-B+.068,.045,.19,.008).bar(steel,.009,[x+.35,1.05,-B+.07],[x+.35,1.05,-B+.115]).bar(steel,.010,[x+.355,1.05,-B+.113],[x+.235,1.045,-B+.113],.009)
  for(const y of [.28,1.05,1.8])b.bar(steel,.009,[x-.445,y-.045,-B+.068],[x-.445,y+.045,-B+.068])
  b
  if(label)b.block('#d8b45c',x,1.62,-B+.07,.16,.09,.01)
}
// What people leave lying about. No brands, no words: pictures and lines only.
const mug=(b,c,x,y,z,turn=0,drink='#4a2f22')=>b.turned(c,x,y,z,[[0,.036],[.004,.040],[.092,.042],[.096,.040],[.092,.037],[.074,.036]],18).add(new T.CircleGeometry(.036,16).rotateX(-Math.PI/2),drink,x,y+.076,z).add(new T.TorusGeometry(.024,.0055,6,12).rotateY(turn),c,x+.052*Math.cos(turn),y+.048,z-.052*Math.sin(turn))
const plate=(b,c,x,y,z,r=.105)=>b.turned(c,x,y,z,[[0,r*.55],[.006,r*.62],[.016,r],[.019,r*.985],[.010,r*.66],[.009,.001]],24)
const boot=(b,c,x,z,ry,h=.27)=>{const q=new Things();q.block('#1b1d20',0,.012,-.02,.095,.024,.29,.010).add(loft([[-.13,.026,.020,.040],[-.10,.042,.034,.050],[-.03,.046,.046,.062],[.05,.043,.058,.076],[.11,.036,.050,.070]].map(([z,w,h,y])=>[z,w,h,-y]),14).rotateX(Math.PI/2),c,0,.012,-.03).add(loft([[.07,.045,.056],[.13,.046,.055],[h-.02,.052,.060],[h,.055,.063],[h-.01,.047,.054],[h-.08,.043,.050]],14),c,0,0,.045);b.add(q.geo(),null,x,0,z,0,ry)}
const paper=(b,x,y,z,ry,w=.21,d=.297,c='#eceae2',lines=8)=>{b.block(c,x,y,z,w,.0015,d,0,0,ry);for(let i=0;i<lines;i++){const k=(i/(lines-1)-.5)*d*.74,l=w*(.55+.2*((i*7)%3)/2);b.block('#9aa1a8',x+k*Math.sin(ry),y+.0014,z+k*Math.cos(ry),l,.0006,.0035,0,0,ry)}}
const glass='#cfe0e4'
const lived={
  kitchen(b){
    // On the table: the paper folded over, a knife and crumbs by the loaf, butter, keys, a plate pushed aside.
    for(let i=0;i<3;i++)b.block(['#d9d6cc','#e2dfd6','#d4d1c8'][i],.17,.766+.004*i,-.12+.004*i,.24,.004,.31,0,0,.32+.03*i)
    for(let i=0;i<9;i++)b.block('#8d9298',.17+(i-4)*.030*Math.sin(.38),.7775,-.112+(i-4)*.030*Math.cos(.38),.19-.03*(i%3),.0006,.004,0,0,.38)
    b.block('#6f7f8c',.150,.7778,-.165,.085,.0006,.060,0,0,.38)
    b.block(steel,.27,.769,-.90,.022,.002,.20,0,0,.5).bar('#33261d',.010,[.225,.772,-.985],[.175,.772,-1.075],.009,8)
    for(let i=0;i<26;i++){const a=i*2.4,q=.05+.012*i**.8;b.block('#c08a4c',.02+q*1.5*Math.cos(a),.7755+(q<.2?.002:-.010),-.93+q*Math.sin(a)*.7,.006,.004,.005,0,a,a)}
    for(let i=0;i<3;i++)b.block('#b77a40',-.155-.012*i,.782+.007*i,-.935+.02*i,.105,.013,.085,.005,0,.2*i)
    plate(b,'#e9e6dc',-.22,.763,-.10);b.block('#b77a40',-.24,.785,-.09,.06,.014,.05,.005,0,.6).block('#d9b04a',-.16,.779,-.07,.05,.030,.035,.006,0,.3)
    b.bar(steel,.0022,[.33,.768,-.44],[.318,.768,-.452]).add(new T.TorusGeometry(.017,.0018,5,16).rotateX(Math.PI/2),steel,.335,.768,-.42).block('#b99a4c',.312,.769,-.465,.012,.003,.045,0,0,.7).block(steel,.352,.769,-.462,.012,.003,.045,0,0,-.5).oval('#c94f3d',.352,.772,-.40,.013,.006,.019,0,.5,0,8)
    // Worktop: a kettle, a pan on the stove, plates in the rack, the washing-up, apples, the radio.
    b.turned('#aab4bb',-1.98,.905,-B+.30,[[0,.085],[.01,.092],[.09,.086],[.15,.066],[.17,.040],[.178,.012],[.190,.014],[.196,.006]],22).bar('#aab4bb',.013,[-1.90,.985,-B+.30],[-1.845,1.045,-B+.30],.008).add(new T.TorusGeometry(.060,.009,6,14,Math.PI),dark,-1.98,1.085,-B+.30)
    b.turned('#33383d',-2.38,.931,-B+.36,[[0,.105],[.045,.118],[.049,.116],[.012,.100],[.012,.001]],24).bar('#22262a',.010,[-2.38,.972,-B+.475],[-2.33,.990,-B+.66],.011)
    for(let i=0;i<4;i++){b.add(new T.TorusGeometry(.024,.006,6,14).rotateX(-Math.PI/2),'#c9ced2',-2.72+i*.14,.905,-B+.655)}
    b.block(steel,.98,.912,-B+.30,.36,.012,.26)
    for(let i=0;i<6;i++)b.add(loft([[0,.004,.004],[.002,.085,.085],[.012,.098,.098],[.009,.080,.080],[.007,.001,.001]],20).rotateZ(Math.PI/2+.16),i%3?'#e9e6dc':'#9fb7c4',.86+i*.036,1.012,-B+.30)
    for(let i=0;i<7;i++)b.bar(steel,.0028,[.84+i*.037,.915,-B+.40],[.83+i*.037,1.0,-B+.40],.0028,5)
    b.bar('#7fb069',.028,[.42,.905,-B+.14],[.42,1.03,-B+.14],.026,12).bar(white,.010,[.42,1.03,-B+.14],[.42,1.065,-B+.14]).block('#d8b84a',.52,.918,-B+.16,.10,.030,.06,.008,0,.3).block('#6f9a6a',.52,.936,-B+.16,.10,.008,.06,.003,0,.3)
    b.turned('#b58b5a',1.62,.905,-B+.32,[[0,.060],[.02,.075],[.075,.135],[.080,.132],[.030,.072],[.026,.001]],24)
    for(const [x,z,y,c] of [[1.57,.30,.965,'#b23a2c'],[1.67,.35,.965,'#c0902f'],[1.63,.25,.968,'#a83428'],[1.62,.32,1.02,'#b9452f'],[1.70,.28,.975,'#8f9a3a']])b.oval(c,x,y,-B+z,.039,.036,.039,0,0,0,12).bar('#4c3a28',.002,[x,y+.03,-B+z],[x+.006,y+.047,-B+z],.002,4)
    b.block('#7c5236',2.18,1.005,-B+.26,.30,.19,.09,.016).block('#d9cba8',2.12,1.005,-B+.307,.16,.13,.006).bar('#2a2f35',.016,[2.27,1.045,-B+.30],[2.27,1.045,-B+.325],.015,12).bar('#2a2f35',.016,[2.27,.975,-B+.30],[2.27,.975,-B+.325],.015,12).bar(steel,.002,[2.30,1.10,-B+.24],[2.42,1.40,-B+.22],.0015,5)
    // The sill: a plant leaning to the light, a jam jar of pencils.
    b.turned('#b4623f',-.35,.93,-B+.12,[[0,.050],[.085,.066],[.090,.071],[.105,.071],[.105,.062],[.092,.060],[.090,.001]],18)
    for(let i=0;i<17;i++){const a=i*2.4,l=.10+.06*((i*5)%4)/3;b.sheet(i%3?'#4f7a43':'#64904f',3,5,(u,v)=>{const w=(u-.5)*.036*Math.sin(Math.PI*Math.min(1,v*.9+.1)),q=l*v;return [-.35+Math.cos(a)*q*.8-Math.sin(a)*w,1.02+q*1.15-3.2*q*q,-B+.12+Math.sin(a)*q*.55+Math.cos(a)*w-.02*v]})}
    b.bar(glass,.030,[.62,.93,-B+.12],[.62,1.02,-B+.12],.030,14);for(let i=0;i<5;i++)b.bar(['#c94f3d','#d8b45c','#3f7294','#56684a','#2a3038'][i],.0036,[.612+.004*i,.935,-B+.12],[.585+.018*i,1.075+.012*(i%2),-B+.10+.012*(i%3)],.0036,6)
    // The fridge: a child's drawing of the mountain, a list, magnets. Beside it the hooks, boots on the mat in their melt water.
    b.block('#f4f1e6',3.20,1.42,-B+.42,.002,.20,.27,0)
    b.add(new T.ShapeGeometry(new T.Shape([new T.Vector2(-.11,-.06),new T.Vector2(.11,-.06),new T.Vector2(.05,.02),new T.Vector2(.02,-.01),new T.Vector2(-.03,.06)])),'#5a86b5',3.197,1.42,-B+.42,0,-Math.PI/2).add(new T.CircleGeometry(.018,14),'#e5b02c',3.197,1.485,-B+.50,0,-Math.PI/2)
    for(const [y,z,c] of [[1.515,.42,'#c94f3d'],[1.34,.30,'#3f7294'],[1.34,.56,'#d8b45c']])b.bar(c,.011,[3.219,y,-B+z],[3.193,y,-B+z],.011,10)
    b.block('#efe6b8',3.36,1.45,-B+.693,.085,.13,.002,0);for(let i=0;i<5;i++)b.block('#7b8087',3.36,1.49-.02*i,-B+.6945,.055-.012*(i%2),.003,.001,0)
    {const e=b,q=b=new Things()
    b.block(plank,3.965,1.70,.55,.03,.10,.95)
    for(const z of [.18,.42,.66,.90])b.bar(steel,.007,[3.95,1.70,z],[3.895,1.685,z]).bar(steel,.007,[3.895,1.685,z],[3.885,1.72,z])
    b.sheet('#46586a',16,14,(u,v)=>{const a=(u-.5)*2.6,w=.11+.07*v;return [3.94-w*.55*Math.cos(a)-.02*Math.sin(v*9+u*20)*.4,1.69-v*.78,.18+Math.sin(a)*w+.010*Math.sin(u*26+v*3)]})
    b.sheet('#b5533f',8,14,(u,v)=>[3.885-.012*Math.sin(u*9+v*5),1.70-v*.62,.60+u*.12+.014*Math.sin(v*4)])
    b.turned('#d8c9a8',3.86,1.60,.90,[[0,.095],[.02,.105],[.06,.100],[.11,.070],[.135,.025],[.15,.028],[.165,.006]],20)
    b.block('#4a4640',3.62,.012,.62,.55,.018,.95,.008)
    boot(b,'#5b4030',3.68,.36,1.35);boot(b,'#5b4030',3.66,.50,1.75);boot(b,'#33404b',3.70,.74,1.5,.22);boot(b,'#33404b',3.63,.90,1.1,.22)
    e.add(q.geo(),null,0,0,1.25);b=e}
    // Tea towels, a calendar with its days ruled off, and a cardigan over the empty end of the worktop.
    b.block(white,-3.968,1.62,1.35,.006,.42,.30,0).block('#89a9bf',-3.963,1.73,1.35,.004,.18,.27,0);for(let i=0;i<5;i++)for(let j=0;j<7;j++)b.block(i*7+j<16?'#b9bec3':'#6e757c',-3.963,1.60-.032*i,1.465-.038*j,.003,.014,.020,0)
  },
  ward(b){
    // Above the bed: the rail with its sockets, a reading lamp, the bell on its cord over the pillow.
    b.block('#dfe6e7',-1.55,1.32,-B+.035,1.0,.13,.06).block('#c4cfd1',-1.55,1.32,-B+.068,.96,.03,.008)
    for(const x of [-1.95,-1.80,-1.40])b.block(white,x,1.32,-B+.072,.075,.075,.012).bar(dark,.004,[x-.012,1.32,-B+.079],[x-.012,1.32,-B+.080]).bar(dark,.004,[x+.012,1.32,-B+.079],[x+.012,1.32,-B+.080])
    b.bar(steel,.008,[-1.18,1.34,-B+.07],[-1.10,1.58,-B+.17],.008).bar('#e4ebec',.05,[-1.12,1.60,-B+.15],[-1.05,1.56,-B+.26],.034,14)
    b.line('#e4e8e8',.004,[-1.80,1.30,-B+.09],[-1.50,.92,-B+.13],[-1.12,.86,-1.72],[-.86,.62,-1.62],[-.70,.605,-1.46]).block('#f3f5f5',-.68,.612,-1.44,.035,.018,.085,.008,0,.4).bar('#d6533f',.009,[-.675,.620,-1.455],[-.675,.625,-1.455],.008,10)
    // The drip bag's line, the chart on the foot of the bed.
    b.line('#e8f0f2',.0028,[-1.5,1.74,-1.85],[-1.48,1.35,-1.84],[-1.42,1.10,-1.84],[-1.25,1.05,-1.80],[-1.05,.80,-1.62]).oval('#e8f0f2',-1.495,1.62,-1.85,.012,.028,.012)
    b.block('#7a5a3c',1.085,.62,-1.30,.010,.30,.22,.004).block('#f1f1ec',1.092,.60,-1.30,.003,.25,.19,0).block(steel,1.095,.755,-1.30,.010,.03,.07);for(let i=0;i<7;i++)b.block('#9aa3aa',1.0945,.70-.028*i,-1.30,.001,.004,.13-.03*(i%3),0)
    b.line('#c4483a',.0016,[1.0955,.55,-1.37],[1.0955,.59,-1.33],[1.0955,.56,-1.29],[1.0955,.62,-1.25],[1.0955,.60,-1.22])
    // On the cabinet: flowers past their best, a jug, a cup, cards, grapes, a phone on its lead.
    b.turned(glass,1.86,.84,-B+.17,[[0,.036],[.05,.042],[.12,.030],[.15,.034]],14)
    for(let i=0;i<9;i++){const a=i*2.4,q=.055+.012*(i%3),t=.98+.05*((i*3)%4)/3+.12;b.line('#5d7f4a',.0025,[1.86,.86,-B+.17],[1.86+.4*q*Math.cos(a),1.0,-B+.17+.4*q*Math.sin(a)],[1.86+q*1.5*Math.cos(a),t,-B+.18+q*Math.sin(a)])
      for(let k=0;k<5;k++)b.oval(['#e8b7a4','#efe2b0','#d98c84'][i%3],1.86+q*1.5*Math.cos(a)+.012*Math.cos(k*1.26),t+.004,-B+.18+q*Math.sin(a)+.012*Math.sin(k*1.26),.010,.005,.010,0,0,0,6)}
    for(const [x,z,ry,c] of [[2.08,.12,.25,'#e9d9b8'],[2.19,.16,-.2,'#bcd3dd']]){for(const s of [-1,1])b.block(c,x+s*.004,.915,-B+z+.012*s,.105,.145,.002,0,s*.14,ry)
      b.block(c==='#bcd3dd'?'#f4f7f8':'#c26a55',x,.925,-B+z+.024,.05,.05,.001,0,.14,ry)}
    for(let i=0;i<15;i++){const a=i*2.4,q=.008+.0045*i**.75*1.6;b.oval(i%4?'#5d3a55':'#6f4763',2.02+q*Math.cos(a),.852+.010*(i%3===0?1:0),-B+.38+q*.8*Math.sin(a),.0105,.0115,.0105,0,0,0,8)}
    b.block('#15181c',1.85,.846,-B+.40,.072,.008,.148,.004,0,.35).line(white,.0022,[1.87,.846,-B+.33],[1.80,.845,-B+.25],[1.74,.70,-B+.20],[1.72,.30,-B+.06])
    b.block('#eef0ee',2.16,.875,-B+.40,.12,.062,.075,.006,0,-.15).sheet(white,5,4,(u,v)=>[2.16+(u-.5)*.06,.905+.055*v-.03*Math.abs(u-.5),-B+.40+.012*Math.sin(u*7+v*3)])
    // Slippers half under the bed, a bin, gel and gloves by the door, a coat on the chair, a magazine and a paper cup on the sill.
    for(const [x,z,ry] of [[-.40,-.93,.2],[-.27,-.90,-.25]])b.add(loft([[-.13,.030,.012,-.012],[-.09,.044,.014,-.014],[.02,.040,.014,-.014],[.10,.036,.014,-.014],[.125,.020,.010,-.010]],14).rotateX(Math.PI/2),'#4d6f86',x,.004,z,0,ry).add(loft([[-.125,.020,.012,-.030],[-.08,.044,.030,-.034],[-.02,.046,.036,-.036],[.0,.044,.036,-.036]],14).rotateX(Math.PI/2),'#5f86a0',x,.004,z,0,ry)
    b.turned('#aeb9bd',2.42,0,-B+.20,[[0,.095],[.30,.120],[.305,.125],[.31,.118],[.29,.112]],20)
    b.block('#eef2f2',2.50,1.24,-B+.05,.10,.20,.08,.012).block('#9fc7cc',2.50,1.21,-B+.092,.05,.06,.004).block(steel,2.50,1.13,-B+.075,.055,.012,.05)
    for(let i=0;i<3;i++)b.block(['#7fa8bf','#89b39a','#c9a7b0'][i],3.72+.0*i,1.42-.10*i,-B+.055,.24,.088,.09,.005).oval('#e8f1f4',3.72,1.42-.10*i,-B+.102,.05,.018,.012,0,0,0,10)
    b.sheet('#3d4a57',20,16,(u,v)=>{const q=(u-.5)*.40,t=v*.80-.26;return [3.3+.245+(t<0?-.034-.012*Math.cos(q*9):.028+.016*Math.sin(q*28+v*3)),.985-Math.abs(t)*.92+.018*Math.cos(q*8),-1.2+q*(1+.16*Math.abs(t))]})
    b.block('#d9dfe2',.55,.963,-B+.14,.20,.004,.27,0,0,.5).block('#a9543f',.55,.966,-B+.14,.19,.003,.26,0,0,.55).block('#e8d9b0',.53,.968,-B+.12,.11,.001,.10,0,0,.55)
    b.turned('#e9e4da',-.62,.962,-B+.13,[[0,.026],[.085,.036],[.088,.038],[.090,.035],[.070,.033],[.068,.001]],16)
  },
  van(b){
    // The bench where the skis are done: a vice, the iron, wax, files, shavings, rags, somebody's mug. Tools on their board.
    const y=.912
    {const e=b,q=b=new Things()
    b.block('#6d5136',3.3,1.50,-B+.025,1.25,.72,.03)
    for(let i=0;i<6;i++){const x=2.80+i*.15,l=.12+.025*(i%3);b.bar(i%2?'#c8372d':'#2f5f8a',.012,[x,1.74,-B+.055],[x,1.74-l*.5,-B+.055],.013,8).bar(steel,.0055,[x,1.74-l*.5,-B+.055],[x,1.74-l*1.35,-B+.055],.004,7)}
    for(let i=0;i<5;i++)b.bar(steel,.007,[2.82+i*.10,1.44,-B+.052],[2.82+i*.10,1.30-.018*i,-B+.052],.007,6).add(new T.TorusGeometry(.015+.001*i,.005,6,12),steel,2.82+i*.10,1.455,-B+.052).add(new T.TorusGeometry(.015+.001*i,.005,6,12,4.4),steel,2.82+i*.10,1.285-.018*i,-B+.052)
    b.bar('#8a6238',.014,[3.52,1.45,-B+.06],[3.52,1.22,-B+.06],.012,8).block('#3a4047',3.52,1.47,-B+.06,.13,.042,.036,.008)
    b.add(new T.TorusGeometry(.075,.012,8,20),'#d8a32e',3.76,1.42,-B+.06).add(new T.TorusGeometry(.060,.012,8,20),'#d8a32e',3.76,1.41,-B+.075)
    e.add(q.geo(),null,W/2-B,0,-4.65,0,-Math.PI/2);b=e}
    for(const x of [2.78,3.80])b.block('#2b4a63',x,y+.055,-1.66,.07,.11,.10,.010).block(steel,x,y+.115,-1.66,.09,.016,.06)
    b.block('#3b4148',3.28,y+.022,-1.72,.17,.018,.095,.008).block('#1e2226',3.28,y+.055,-1.72,.12,.05,.05,.014).line('#1e2226',.005,[3.36,y+.06,-1.72],[3.48,y+.03,-1.80],[3.56,y+.01,-1.98],[3.50,1.10,-B+.05])
    for(const [x,z,c] of [[3.44,-1.62,'#3a7a4a'],[3.49,-1.66,'#c23b33'],[3.41,-1.68,'#3f6fae']])b.block(c,x,y+.012,z,.075,.022,.035,.006,0,x*9)
    b.block(steel,3.12,y+.004,-1.62,.020,.005,.24,0,0,.7).block('#7a5a3c',3.20,y+.010,-1.53,.024,.018,.09,.006,0,.7)
    for(let i=0;i<34;i++){const a=i*2.4,q=.02+.030*i**.55;b.block(i%4?'#cdd8d2':'#3a7a4a',3.10+q*1.7*Math.cos(a),i%5?y+.003:.004,-1.66+q*Math.sin(a)*(i%5?.8:2.4)+(i%5?0:.52),.014,.002,.004,0,0,a,.5)}
    b.sheet('#a8472f',9,8,(u,v)=>[3.62+(u-.5)*.17+.02*Math.sin(v*5),y+.012+.018*Math.abs(Math.sin(u*8+v*4)),-1.56+(v-.5)*.15])
    mug(b,'#e3dccb',3.05,y-.002,-1.90,.8)
    // On the floor: oil, a tyre tread's worth of melt water, a jerry can, a broom, a crate of straps, boots by the van.
    for(const [x,z,q] of [[.55,.62,.22],[.88,.76,.09],[.30,.90,.05]])b.add(new T.ShapeGeometry(new T.Shape([...Array(26)].map((_,i)=>{const a=i/26*2*Math.PI,k=q*(1+.22*Math.sin(3*a+q*40)+.12*Math.sin(7*a));return new T.Vector2(k*1.4*Math.cos(a),k*Math.sin(a))}))).rotateX(-Math.PI/2),'#595857',x,.003,z)
    b.block('#b9382e',2.45,.20,-1.98,.30,.37,.16,.030).block('#b9382e',2.45,.405,-1.98,.16,.025,.05).bar('#26292d',.024,[2.34,.38,-1.98],[2.34,.43,-1.98],.024,12)
    b.bar('#a37c4a',.012,[-3.80,.10,-1.95],[-3.86,1.42,-2.10],.012,8).block('#7c5236',-3.80,.10,-1.94,.09,.045,.36,.010).block('#c9ae72',-3.79,.045,-1.94,.07,.085,.35,.012)
    b.block('#3f5c49',-3.45,.14,2.62,.52,.03,.36).block('#3f5c49',-3.45,.17,2.445,.52,.26,.025).block('#3f5c49',-3.45,.17,2.795,.52,.26,.025).block('#3f5c49',-3.70,.17,2.62,.025,.26,.36).block('#3f5c49',-3.20,.17,2.62,.025,.26,.36)
    for(let i=0;i<4;i++)b.add(new T.TorusGeometry(.07+.012*(i%2),.011,6,16).rotateX(1.2+.3*i),['#d8a32e','#26292d','#c8372d','#2364c4'][i],-3.60+i*.10,.25,2.62+.04*(i%2))
    boot(b,'#33404b',-1.05,-.05,.3);boot(b,'#33404b',-.90,-.03,-.2)
  }
}
const furnish={
  kitchen(b){
    curtains(b,'#b5533f',styles.kitchen.win)
    picture(b,1,.2,1.62,.8,.56);picture(b,-1,-.4,1.66,.6,.46);picture(b,-1,.55,1.6,.44,.6)
    // Tiles behind the worktop, a clock, a tea towel, a rug and beams.
    b.block('#d9ddd6',-.2,.985,-B+.012,5.5,.17,.024)
    b.bar(dark,.15,[1.32,2.32,-B],[1.32,2.32,-B+.03],.15,28).bar(white,.135,[1.32,2.32,-B+.03],[1.32,2.32,-B+.036],.135,28)
     .block(dark,1.32,2.365,-B+.04,.01,.09,.004).block(dark,1.35,2.32,-B+.04,.06,.01,.004)
    b.block('#c94f3d',-1.75,.62,-B+.665,.26,.4,.012).block(white,-1.75,.5,-B+.672,.26,.03,.004)
    b.block('#8f4238',0,.006,-.5,2.7,.012,1.9).block('#d9c39a',0,.009,-.5,2.5,.012,1.7).block('#8f4238',0,.011,-.5,2.38,.012,1.58)
    for(const z of [-1.3,.3,1.9])b.block(plank,0,H-.06,z,W,.12,.14)
    // Table with two mugs and a loaf, worktop, stove and shelves behind.
    b.block(plank,0,.74,-.5,.84,.045,1.3,.01)
    for(const u of [-.35,.35])for(const v of [-1.05,.05])b.block(plank,u,.36,v,.06,.72,.06)
    for(const [x,z,c] of [[-.24,-.42,'#c94f3d'],[.25,-.6,'#3f7294']])b.bar(c,.042,[x,.765,z],[x,.86,z],.045,14).block(c,x,.815,z+.055,.012,.05,.03)
    b.oval('#b97a3f',.02,.81,-.95,.16,.065,.085).block('#d9b98a',.02,.768,-.95,.42,.012,.24)
    chair(b,-1.0,-.5,1);chair(b,1.0,-.5,-1)
    b.block('#d7c7a6',-.2,.43,-B+.32,5.4,.86,.6).block('#5b636a',-.2,.88,-B+.32,5.5,.045,.64)
    for(let i=0;i<7;i++)b.block('#c6b48f',-2.5+i*.77,.45,-B+.63,.7,.66,.02).bar(dark,.01,[-2.75+i*.77,.7,-B+.655],[-2.55+i*.77,.7,-B+.655])
    b.block('#22282d',-2.5,.915,-B+.32,.62,.03,.5).bar(steel,.09,[-2.62,.93,-B+.32],[-2.62,1.08,-B+.32],.1,16)
    b.bar(steel,.014,[.1,.9,-B+.16],[.1,1.2,-B+.16]).bar(steel,.012,[.1,1.2,-B+.16],[.1,1.16,-B+.34])
    for(const y of [1.45,1.85]){
      b.block(plank,-2.5,y,-B+.15,1.5,.035,.26).block(plank,2.4,y,-B+.15,1.5,.035,.26)
      for(let i=0;i<5;i++)b.bar(['#e8e2d2','#8fa9b3','#c9704e','#e8e2d2','#6f8a62'][i],.05,[-3+i*.25,y+.02,-B+.15],[-3+i*.25,y+.13+.03*(i%2),-B+.15],.055,12)
       .block(['#7a3b34','#3d5a72','#d8b45c','#56684a','#8b5a7a'][i],1.95+i*.13,y+.14,-B+.15,.05+.02*(i%2),.24,.17)
    }
    b.block('#f4f6f6',3.55,.95,-B+.36,.66,1.9,.66,.03).block(steel,3.29,1.2,-B+.71,.03,.4,.03)
    // The lamp over the table.
    b.bar(dark,.006,[0,2.05,-.5],[0,H,-.5]).turned('#d9812e',0,1.88,-.5,[[0,.205],[.004,.212],[.02,.205],[.10,.140],[.16,.075],[.195,.045],[.20,.030]],28).oval('#fff3d2',0,1.925,-.5,.035,.045,.035)
    lived.kitchen(b)
  },
  ward(b){
    picture(b,1,.4,1.6,.8,.56,'#c9d2d6');picture(b,-1,1.1,1.6,.7,.5,'#c9d2d6')
    // The radiator under the window and the light panels.
    for(let i=0;i<14;i++)b.block(white,-1.05+i*.13,.5,-B+.09,.1,.62,.07,.02)
    for(const x of [-1.9,1.9])b.block('#fbfdff',x,H-.015,.4,1.2,.03,.6)
    // The bed along the window wall: they sit on the edge of it.
    b.block(steel,0,.27,-1.42,2.06,.05,.86).block(white,0,.41,-1.42,2.04,.17,.88,.05)
    // A blanket somebody has sat on, the sheet turned down over it, a pillow with the dent of a head.
    const wrinkle=(x,z)=>.007*Math.sin(x*17+4*Math.sin(z*5))*Math.sin(z*11+2*x)+.006*Math.exp(-((x-.1)**2)/.12)*Math.sin(z*26+x*14)
    b.sheet('#8fb7c9',38,24,(u,v)=>{const x=-.30+u*1.30,e=v*1.16-.58,over=Math.max(0,Math.abs(e)-.445);return [x,.527+wrinkle(x,e)-over*1.25-.012*Math.exp(-((x-0)**2)/.09)*(e>0?1:.3)-.03*Math.max(0,u-.97)/.03,-1.42+Math.sign(e)*Math.min(Math.abs(e),.447+over*.16)+.006*Math.sin(x*19)*(over>0?1:0)]})
    b.sheet('#e9eff0',10,24,(u,v)=>{const x=-.42+u*.17,e=v*1.10-.55,over=Math.max(0,Math.abs(e)-.45);return [x,.533+.006*Math.sin(u*3.14)+.004*Math.sin(e*23)-over*1.2,-1.42+Math.sign(e)*Math.min(Math.abs(e),.452+over*.16)]})
    b.sheet(white,22,18,(u,v)=>{const p=u*2-1,q=v*2-1,f=(1-Math.abs(p)**3.2)*(1-Math.abs(q)**3.2),x=-.74+p*.23,z=-1.47+q*.31;return [x,.500+.120*Math.max(0,f)**.55-.045*Math.exp(-(p*p+q*q)/.16)+.004*Math.sin(p*13+q*5)*f,z]})
    for(const k of [-1,1]){b.block(steel,k*1.05,.62,-1.42,.04,.62,.88,.01);for(const v of [-1.8,-1.05])b.bar(steel,.018,[k*.94,.07,v],[k*.94,.28,v]).oval(dark,k*.94,.05,v,.05,.05,.03)}
    // Zip tie on the wheel that would not lock.
    b.block('#f2d21f',.94,.12,-1.0,.06,.012,.05)
    b.bar(steel,.014,[-1.4,0,-1.85],[-1.4,2.05,-1.85]).bar(steel,.01,[-1.52,2.05,-1.85],[-1.28,2.05,-1.85]).block('#dce9ee',-1.5,1.86,-1.85,.12,.24,.03,.02)
    b.block('#e9edee',2.0,.42,-B+.26,.5,.84,.44,.02).block(steel,2.0,.6,-B+.49,.2,.02,.02).block('#d6533f',1.94,.92,-B+.28,.1,.15,.02).bar('#cfe4ea',.03,[2.12,.84,-B+.28],[2.12,.97,-B+.28],.034,12)
    b.block(dark,-2.0,1.65,-B+.12,.44,.32,.1,.02).block('#123b36',-2.0,1.66,-B+.18,.38,.25,.01)
    b.bar('#59e0a0',.006,[-2.17,1.66,-B+.19],[-2.05,1.66,-B+.19]).bar('#59e0a0',.006,[-2.05,1.66,-B+.19],[-2.01,1.75,-B+.19]).bar('#59e0a0',.006,[-2.01,1.75,-B+.19],[-1.96,1.6,-B+.19]).bar('#59e0a0',.006,[-1.96,1.6,-B+.19],[-1.83,1.66,-B+.19])
    // Curtain on its rail, a chair for whoever stays the night, the door.
    b.bar(steel,.012,[-3.9,2.35,-.9],[-2.5,2.35,-.9])
    for(let i=0;i<9;i++)b.bar('#9cc3c0',.055,[-3.85+i*.1,.35,-.9+.03*(i%2)],[-3.85+i*.1,2.34,-.9+.03*(i%2)],.05,8)
    chair(b,3.3,-1.2,-1,'#5b7f8c')
    door(b,3.1,'#8fb0b0')
    lived.ward(b)
    for(const k of [-.13,.13])b.bar('#9aa6b2',.013,[1.28+k*.4,.02,-1.05],[1.22+k*.4,1.12,-1.62]).block(dark,1.22+k*.4,1.13,-1.63,.05,.04,.17,.015)
  },
  hotel(b){
    picture(b,1,.4,1.6,1,.66);picture(b,-1,.4,1.6,1,.66)
    door(b,-2.9,'#6b4128',1);door(b,-1.2,'#6b4128',1);door(b,.6,'#6b4128',1)
    b.block('#4f1d22',0,.012,.4,W,.012,1.9).block('#d8b45c',0,.02,1.28,W,.008,.05).block('#d8b45c',0,.02,-.5,W,.008,.05)
    for(const x of [-2.05,-.3,1.55])b.block('#d8b45c',x,1.72,-B+.05,.06,.18,.05).bar('#ffe7b8',.07,[x,1.76,-B+.12],[x,1.92,-B+.12],.1,14)
    b.block(plank,2.05,.72,-B+.2,.9,.04,.34).bar('#4d6a7a',.06,[2.05,.74,-B+.2],[2.05,.98,-B+.2],.04,14)
    for(const a of [-.5,0,.5])b.bar('#567044',.006,[2.05,.95,-B+.2],[2.05+a*.3,1.3,-B+.22]).oval('#e9e2d0',2.05+a*.3,1.32,-B+.22,.05,.05,.05)
    for(const x of [1.7,2.4])b.block(plank,x,.36,-B+.2,.05,.72,.3)
  },
  office(b){
    picture(b,1,.1,1.66,1.05,.7);picture(b,1,1.5,1.6,.6,.8);picture(b,-1,.4,1.62,1,.7)
    // The counter with its till, the piste map and the rack of leaflets.
    b.block(plank,-.6,.5,-1.62,3.6,1,.42).block('#d9c7a2',-.6,1.02,-1.62,3.75,.05,.56,.01)
    b.block(dark,-1.5,1.2,-1.66,.4,.3,.05,.01).block('#8fc3e0',-1.5,1.2,-1.63,.36,.25,.01).block(dark,-1.5,1.06,-1.62,.16,.04,.16)
    b.block(steel,.5,1.12,-1.66,.34,.16,.3,.02).block(white,.5,1.24,-1.62,.09,.09,.01)
    b.block(plank,-1.3,1.72,-B+.03,2.3,1.15,.05).block('#dcebf4',-1.3,1.72,-B+.06,2.18,1.03,.02)
    ridge(b,'#a9c3d4',far,2.18,.95,-1.3,1.22,-B+.072);ridge(b,'#f7fbfd',[.1,.3,.62,.78,.6,.46,.7,.9,.72,.5,.6,.38,.2],2.18,.86,-1.3,1.22,-B+.074)
    for(const [c,x,y,u] of [['#2f9b57',-1.8,1.35,-1.5],['#d8372e',-1.35,1.9,-1.1],['#2364c4',-.75,1.7,-.95],['#1d232a',-1.42,1.95,-1.75]])b.bar(c,.014,[x,y+.05,-B+.1],[u,1.26,-B+.1])
    // The list in the window.
    b.block(white,1.85,1.55,-B+.09,.24,.34,.01)
    for(let i=0;i<4;i++)b.block(dark,1.85,1.65-i*.06,-B+.1,.16,.014,.004)
    for(let i=0;i<4;i++)for(let j=0;j<3;j++)b.block(['#d8372e','#2364c4','#e8b02e','#2f9b57'][(i+j)%4],-3.6+i*.2,1.1+j*.32,-B+.08,.15,.22,.03)
    for(const x of [3.4,3.6])b.block('#c8372d',x,.9,-B+.12,.07,1.8,.03,.01)
  },
  van(b){
    lived.van(b)
    // The van, side on, with its door slid back: near side at z=-.3, the step in the middle.
    const paint='#e9ecec',stripe='#c8372d',glass='#26343f',z=-.3,near=z-.03
    for(const [x,w] of [[-1.72,1.9],[1.58,1.6]]){
      b.block(paint,x,.72,near,w,.76,.06,.02).block(paint,x,1.9,near,w,.2,.06,.02).block(stripe,x,.98,near+.032,w,.09,.006)
      for(const s of [-1,1])b.block(paint,x+s*(w/2-.05),1.45,near,.1,.74,.06)
      b.block(glass,x,1.45,near-.012,w-.18,.72,.03)
    }
    b.block(paint,-.2,2.0,-1.2,5.1,.1,1.84,.045).block(paint,-.2,1.2,-2.1,5.1,1.6,.05).block(paint,2.36,1.2,-1.2,.06,1.6,1.8)
    // The nose: bonnet, sloping windscreen, bumper and a lamp.
    b.block(paint,-3.0,.78,-1.2,.72,.62,1.8,.1).block(glass,-2.78,1.45,-1.2,.05,.95,1.6,.01,0,0,-.42).block(dark,-3.3,.5,-1.2,.16,.2,1.84,.05).block('#fff3d2',-3.3,.86,near-.12,.1,.16,.2,.04)
    b.block(dark,-2.2,1.18,near+.1,.1,.2,.16,.03)
    // The door on its rail.
    b.block(dark,1.4,1.12,z+.012,2.0,.025,.03).block(paint,1.56,1.2,z+.05,1.5,1.62,.05,.03).block(glass,1.56,1.52,z+.07,1.24,.66,.02,.01).block(stripe,1.56,.98,z+.077,1.5,.09,.006).block(dark,.96,1.06,z+.085,.16,.035,.03,.01)
    // Inside: floor and step, lining, a row of seats, kit bags and the reading lamp.
    b.block('#3d444a',-.2,.43,-1.2,4.9,.07,1.78).block(steel,0,.475,z-.03,1.5,.022,.1).block('#59626a',-.2,1.2,-2.06,4.9,1.5,.02).block('#b9bdba',-.2,1.94,-1.2,4.9,.02,1.7)
    for(const x of [-.42,.3])b.block('#34506a',x,.68,-1.55,.54,.18,.5,.05).block('#34506a',x,1.08,-1.83,.52,.72,.14,.06,-.12).block('#2a4157',x,1.52,-1.9,.3,.18,.1,.04)
    b.block('#d8a32e',-1.0,.62,-1.0,.4,.3,.62,.1).block('#2f7f6a',1.0,.62,-1.2,.42,.32,.66,.1).block('#fff1cf',0,1.925,-1.1,.4,.02,.12)
    for(const x of [-2.25,1.55]){
      b.bar('#14181c',.35,[x,.35,z-.26],[x,.35,z+.015],.35,28).bar(steel,.2,[x,.35,z],[x,.35,z+.03],.18,20).bar(dark,.05,[x,.35,z],[x,.35,z+.04],.05,12)
      b.bar('#14181c',.35,[x,.35,-2.1],[x,.35,-1.85],.35,20)
    }
    b.block(dark,-.2,.33,-1.2,4.4,.12,1.6)
    // Race skis in their rack, spare tyres, the bench under the window, the strip light.
    for(const y of [.35,1.55])b.block(plank,-3.9,y,1.2,.1,.07,2.2)
    for(let i=0;i<9;i++)b.block(['#d8372e','#e8b02e','#2364c4'][i%3],-3.86,1.02,.25+i*.23,.03,2.0,.07,.01).block(white,-3.843,1.3,.25+i*.23,.004,.5,.04)
    for(let i=0;i<3;i++)b.bar('#1b1f23',.32,[3.5,.02+i*.21,1.9],[3.5,.21+i*.21,1.9],.32,24)
    b.block(plank,3.3,.88,-1.85,1.3,.06,.62).block(plank,2.72,.43,-1.65,.07,.86,.07).block(plank,3.88,.43,-1.65,.07,.86,.07).block('#b9382e',3.0,1.0,-1.9,.42,.18,.22,.02).block(steel,3.62,.98,-1.7,.12,.14,.2,.02)
    b.block('#fffbe8',0,H-.05,.6,2.6,.05,.14)
  }
}
export function roomGeometry(kind){
  const b=new Things(),walls=new Parts(),s=styles[kind]
  shell(walls,s);b.add(walls.geo(),null) // the walls keep their edges, or daylight comes in at the corners
  furnish[kind](b)
  return b.geo()
}

// The paint of a room standing at (x, floor, z): corners and the feet of the furniture fall into shade, and the
// floor is boards, lino, carpet or tiles.
const floors={kitchen:0,ward:1,hotel:2,office:3,van:1}
// What stands on the floor and darkens it: middle x, z and half sizes.
const feet={
  kitchen:[[0,-.5,.34,.55],[-.2,-1.88,2.7,.3],[3.55,-1.84,.33,.33],[-1,-.5,.2,.2],[1,-.5,.2,.2]],
  ward:[[0,-1.42,1,.42],[2,-1.94,.25,.22],[3.3,-1.2,.2,.2]],
  hotel:[[2.05,-2,.45,.17]],
  office:[[-.6,-1.62,1.8,.21]],
  van:[[-.2,-1.2,2.7,.95],[3.3,-1.85,.65,.3],[3.5,1.9,.32,.32]]
}
// Where hands have been: a point, and how far round it the marks go (metres squared).
const hands={
  kitchen:[[3.29,1.2,-1.49,.030],[3.96,1.55,1.80,.060],[1.32,.95,-2.2,.020]],
  ward:[[3.42,1.05,-2.15,.016],[2.0,.60,-1.71,.014],[2.6,1.10,-2.2,.012],[1.05,.90,-1.42,.030]],
  hotel:[[-2.56,1.05,-2.15,.016],[-.86,1.05,-2.15,.016],[.94,1.05,-2.15,.016]],
  office:[[-.6,.95,-1.41,.050]],
  van:[[.96,1.06,-.215,.030],[3.3,.86,-1.54,.050],[-2.2,1.18,-.2,.020]]
}
export function roomMaterial(kind,x,y,z,sun){
  // The tint is the lamps.
  const m=new T.MeshLambertMaterial({vertexColors:true,color:'#f0e6d4',emissive:'#443a2c'}),[wx,ww,wy0,wy1]=styles[kind].win
  m.onBeforeCompile=q=>{
    q.uniforms.roomAt={value:new T.Vector4(x,y,z,floors[kind])}
    q.uniforms.roomSun={value:sun}
    q.uniforms.roomWin={value:new T.Vector4(wx-ww/2,wx+ww/2,wy0,wy1)}
    q.uniforms.roomFeet={value:Array.from({length:5},(_,i)=>new T.Vector4(...feet[kind][i]||[99,99,0,0]))}
    q.uniforms.roomHands={value:Array.from({length:4},(_,i)=>new T.Vector4(...hands[kind]?.[i]||[99,0,0,.01]))}
    q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\nuniform vec4 roomAt;varying vec3 vRoom,vRoomN;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvRoom=position-roomAt.xyz;vRoomN=normal;')
    q.fragmentShader=q.fragmentShader.replace('#include <common>',`#include <common>
uniform vec4 roomAt,roomWin,roomFeet[5],roomHands[4];uniform vec3 roomSun;varying vec3 vRoom,vRoomN;
// 1 where the sun comes in through the glass, past the frame and the bar in the middle.
float roomLit(vec3 p){
  if(roomSun.z>-.05)return 0.;
  float t=(${(-B).toFixed(2)}-p.z)/roomSun.z,e=.012+.012*t;
  vec2 h=p.xy+roomSun.xy*t,a=smoothstep(-e,e,h-roomWin.xz)*smoothstep(-e,e,roomWin.yw-h);
  return a.x*a.y*smoothstep(.03-e,.03+e,abs(h.x-(roomWin.x+roomWin.y)*.5));
}
float roomHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float roomNoise(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(roomHash(i),roomHash(i+vec2(1,0)),f.x),mix(roomHash(i+vec2(0,1)),roomHash(i+1.),f.x),f.y);}
float roomShade(float d){return 1.-.42*exp(-max(d,0.)/.22);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
{ vec3 p=vRoom,n=abs(normalize(vRoomN));
  float shade=mix(roomShade(p.y),1.,n.y)*mix(roomShade(${H.toFixed(2)}-p.y),1.,n.y)*mix(roomShade(${(W/2).toFixed(2)}-abs(p.x)),1.,n.x)
    *mix(roomShade(p.z+${B.toFixed(2)}),1.,n.z)*mix(roomShade(${F.toFixed(2)}-p.z),1.,n.z);
  float clean=roomAt.w>.5&&roomAt.w<1.5&&roomWin.w>2.25?.45:1.; // a hospital is mopped every day
  if(p.y<.004&&n.y>.9){
    vec2 w=fwidth(p.xz)+.0005;float k=1.;
    if(roomAt.w<.5){float row=floor(p.z/.14),x=p.x+roomHash(vec2(row,3.))*1.6,end=floor(x/1.6);
      k=.80+.3*roomHash(vec2(row,end))+.12*(roomNoise(vec2(x*4.,p.z*70.))-.5);
      k*=mix(.55,1.,smoothstep(.002,.002+w.y,abs(fract(p.z/.14+.5)-.5)*.14))*mix(.6,1.,smoothstep(.002,.002+w.x,abs(fract(x/1.6+.5)-.5)*1.6));}
    else if(roomAt.w<1.5)k=.95+.1*roomNoise(p.xz*90.)*(1.-smoothstep(.004,.02,w.x+w.y))+.05*roomNoise(p.xz*3.);
    else if(roomAt.w<2.5)k=.86+.22*roomNoise(p.xz*160.)*(1.-smoothstep(.003,.012,w.x+w.y))+.06*roomNoise(p.xz*5.);
    else{vec2 g=abs(fract(p.xz/.45+.5)-.5)*.45;k=(.9+.16*roomHash(floor(p.xz/.45)))*mix(.6,1.,smoothstep(.003,.003+max(w.x,w.y),min(g.x,g.y)));}
    diffuseColor.rgb*=k;
    for(int i=0;i<5;i++){vec2 d=max(abs(p.xz-roomFeet[i].xy)-roomFeet[i].zw,0.);diffuseColor.rgb*=1.-.42*exp(-length(d)/.13);}
    // Trodden: a duller track where people walk, grit along the walls, dried drops by the way in.
    float track=roomNoise(p.xz*1.3+3.)*.6+roomNoise(p.xz*4.1)*.4,grit=roomNoise(p.xz*38.)*roomNoise(p.xz*11.+7.);
    diffuseColor.rgb*=1.-clean*.15*smoothstep(.35,.80,track)-clean*.22*smoothstep(.30,.62,grit)*exp(-min(min(${(W/2).toFixed(2)}-abs(p.x),p.z+${B.toFixed(2)}),${F.toFixed(2)}-p.z)/.45);
    vec2 cell=floor(p.xz*2.3),drop=fract(p.xz*2.3)-.5-.6*(vec2(roomHash(cell),roomHash(cell+9.))-.5);float ring=length(drop)/(.05+.13*roomHash(cell+4.));
    diffuseColor.rgb*=1.-.13*step(.72,roomHash(cell+2.))*(smoothstep(1.,.93,ring)*.35+smoothstep(.12,.0,abs(ring-.95)))*smoothstep(.2,1.4,p.z);
  }else{
    vec3 c=diffuseColor.rgb;
    // Rounded edges are where paint and varnish go first; boots mark what stands on the floor, hands what they open.
    float edge=smoothstep(.02,.16,1.-max(n.x,max(n.y,n.z)))*step(p.y,${(H-.3).toFixed(2)})*step(1.6,length(vRoomN)),chip=roomNoise(vec2(p.x+p.z,p.y)*vec2(34.,34.)+p.zy*21.);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.45+.015,edge*smoothstep(.38,.72,chip)*.55);
    if(n.y<.5){
      float scuff=roomNoise(vec2((p.x+p.z)*9.,p.y*46.))*roomNoise(vec2((p.x-p.z)*3.,p.y*8.)+5.);
      diffuseColor.rgb*=1.-clean*.34*smoothstep(.20,.55,scuff)*exp(-p.y/.075);
      for(int i=0;i<4;i++){vec3 h=(p-roomHands[i].xyz)*vec3(1.,.75,1.);diffuseColor.rgb*=mix(vec3(1.),vec3(.80,.77,.72),exp(-dot(h,h)/roomHands[i].w)*(.55+.6*roomNoise((p.xy+p.zz)*24.)));}
      if(roomAt.w<.5&&p.z<${(-B+.7).toFixed(2)}&&p.y<.86&&p.x<2.6){vec2 h=vec2((fract((p.x+2.65)/.77+.5)-.5)*.77,p.y-.70);diffuseColor.rgb*=1.-.20*exp(-dot(h*vec2(.6,1.),h*vec2(.6,1.))/.006)*(.5+.8*roomNoise(p.xy*30.));}
    }
    // Bare wood by its colour: long grain with darker rings, and tongue and groove on the walls.
    if(c.r>c.g*1.3&&c.g>c.b*1.4&&c.b>c.r*.09){
      vec2 g=n.y>.5?vec2(p.z,p.x):vec2(p.x+p.z,p.y);
      float w=fwidth(g.x)+.0003,bend=roomNoise(vec2(g.x*5.,g.y*1.3));
      float fine=roomNoise(vec2(g.x*130.+bend*7.,g.y*3.))*(1.-smoothstep(.003,.012,w));
      diffuseColor.rgb*=.80+.20*fine+.26*roomNoise(vec2(g.x*26.+bend*5.,g.y*.9));
      if(p.y<.89&&n.y<.5&&(p.z<${(-B+.04).toFixed(2)}||abs(p.x)>${(W/2-.04).toFixed(2)})){
        float along=n.x>.5?p.z:p.x,row=floor(along/.115);
        diffuseColor.rgb*=(.88+.22*roomHash(vec2(row,7.)))*mix(.5,1.,smoothstep(.002,.002+fwidth(along)+.002,abs(fract(along/.115+.5)-.5)*.115));
      }
    }else if(n.y<.5)diffuseColor.rgb*=.975+.05*roomNoise((p.xy+p.zz)*vec2(2.2,1.7));
  }
  // Sky through the two panes falls on what faces them, less with distance; where the sun lands it glows back up, warm.
  vec3 m=normalize(vRoomN);float sky=0.;
  for(int i=0;i<2;i++){vec3 l=vec3(mix(roomWin.x,roomWin.y,i==0?.25:.75),(roomWin.z+roomWin.w)*.5,${(-B).toFixed(2)})-p;float r2=dot(l,l)+.10;l/=sqrt(r2);sky+=max(dot(m,l)*.86+.14,0.)*max(-l.z+.06,0.)*.5*(roomWin.y-roomWin.x)*(roomWin.w-roomWin.z)/(r2+.55);}
  diffuseColor.rgb*=vec3(.80)+min(sky,1.)*vec3(1.05,1.16,1.32);
  if(roomSun.z<-.05&&roomSun.y>.05){vec3 s=vec3((roomWin.x+roomWin.y)*.5,(roomWin.z+roomWin.w)*.5,${(-B).toFixed(2)});s-=roomSun*min(s.y/roomSun.y,(${(F+B).toFixed(2)})/-roomSun.z);vec3 l=s-p;float r2=dot(l,l)+.35;diffuseColor.rgb*=1.+vec3(.34,.25,.15)*max(dot(m,l)/sqrt(r2)*.8+.2,0.)/r2;}
  if(roomAt.w<.5)diffuseColor.rgb*=1.+vec3(.50,.33,.12)*exp(-dot(p.xz-vec2(0,-.5),p.xz-vec2(0,-.5))/.9)*step(p.y,1.9);
  if(roomAt.w>1.5&&roomAt.w<2.5)for(int i=0;i<3;i++){vec3 q=p-vec3(-2.05+1.75*float(i)+.1*float(i/2),1.95,${(-B).toFixed(2)});diffuseColor.rgb*=1.+vec3(.95,.62,.26)*exp(-dot(q,q)/.32);}
  diffuseColor.rgb*=shade;
  // Only the lamps are painted this bright.
  if(vColor.r>.955)totalEmissiveRadiance+=vColor.rgb*.7; }`)
      // Walls stop the sun; only the window lets it in.
      .replace('#include <lights_fragment_begin>','#include <lights_fragment_begin>\nreflectedLight.directDiffuse*=mix(.42,1.35,roomLit(vRoom));')
  }
  m.customProgramCacheKey=()=>'story-room'
  return m
}

// The one set outdoors: what lies round a racer in the net (cutscene.js props). The rescue sled at `sled`, the patrol's skis
// crossed in the snow above as a warning, the racer's own where they came off, the coach's side by side. [x, d] on the course.
export function rescue(c,{sled,yaw,above,lost,coach},[patrol,racer,trainer]){
  const b=new Things(),stand=(g,x,d,turn=0,rx=0,rz=0,up=0)=>b.add(g,null,x,c.heightAt(x,d)+up,-d,rx,turn,rz)
  const lay=(g,x,d,turn)=>{ // along the ground, whichever way it leans there
    const s=Math.sin(turn),k=Math.cos(turn),y=(u,v)=>c.heightAt(x+u*k+v*s,d+u*s-v*k)
    b.add(g,null,x,c.heightAt(x,d)+.012,-d,Math.atan2(y(0,-.7)-y(0,.7),1.4),turn,Math.atan2(y(.3,0)-y(-.3,0),.6))
  }
  const ski=color=>{
    const q=new Things();q.add(loft([[-.86,.004,.002,-.150],[-.84,.018,.005,-.128],[-.79,.030,.006,-.085],[-.72,.035,.007,-.042],[-.63,.0355,.008,-.016],[-.50,.034,.008,-.009],[0,.031,.009,-.009],[.50,.034,.008,-.009],[.66,.032,.007,-.012],[.68,.020,.005,-.014]],10).rotateX(Math.PI/2),color)
      .block('#e9f1ed',0,.018,.34,.050,.002,.12,0).block('#1b2028',0,.034,-.04,.062,.034,.10,.008).block('#3b4552',0,.040,.22,.066,.048,.11,.012).block('#1b2028',0,.022,.09,.044,.010,.30,.003)
    return q.geo()
  }
  const flat=(color,x,d,turn)=>lay(ski(color),x,d,turn)
  // On end, tails in the snow.
  const crossed=(x,d,turn)=>{for(const s of [-1,1]){const g=ski(patrol).rotateX(Math.PI/2).rotateZ(s*.42).translate(0,.55,s*.03);stand(g,x,d,turn)}}
  crossed(...above);flat(racer,lost[0],lost[1],lost[2]);{const g=ski(racer).rotateX(Math.PI/2-.30).translate(0,.50,0);stand(g,lost[3],lost[4],2.2)}
  for(const s of [-1,1])flat(trainer,coach[0]+s*.07*Math.cos(coach[2]),coach[1]+s*.07*Math.sin(coach[2]),coach[2])
  const s=new Things()
  // Hull, rim, mattress, a blanket rolled back and one folded, three straps, the handles, the tail rope.
  s.add(loft([[-1.16,.03,.02,-.27],[-1.08,.17,.09,-.24],[-.92,.27,.14,-.20],[-.5,.32,.165,-.185],[.4,.32,.165,-.185],[.85,.30,.155,-.19],[.98,.27,.12,-.21],[1.0,.05,.03,-.22]],22).rotateX(Math.PI/2),'#e8481c')
  s.block('#1d2b38',0,.300,-.02,.58,.05,1.80,.022).block('#2c5f86',0,.345,.06,.48,.06,1.55,.028).block('#dfe5e8',0,.385,.62,.36,.055,.24,.025)
  s.sheet('#c33a2c',14,16,(u,v)=>{const x=(u-.5)*.62,z=-.72+v*.92;return [x,.392-.10*Math.max(0,Math.abs(x)-.24)/.07+.008*Math.sin(z*17+x*9)+(v>.93?.03:0),z]})
  s.bar('#efe6cf',.055,[-.22,.44,.28],[.22,.44,.28],.055,12)
  for(const z of [-.55,-.12,.50])s.block('#14181d',0,.404+(z>.4?.02:0),z,.60,.012,.045,.004).block('#b9c7d2',.12,.414+(z>.4?.02:0),z,.05,.012,.055,.004)
  for(const k of [-1,1])s.bar('#b9c7d2',.017,[k*.24,.26,-.95],[k*.20,.88,-1.98],.017,10).bar('#1b2028',.022,[k*.205,.80,-1.85],[k*.198,.90,-2.02],.022,10)
  s.bar('#b9c7d2',.013,[-.225,.50,-1.34],[.225,.50,-1.34],.013,8).line('#d8a32e',.009,[0,.27,.98],[.12,.10,1.35],[-.10,.03,1.70],[.05,.03,2.05])
  lay(s.geo(),sled[0],sled[1],yaw)
  return b.geo()
}
