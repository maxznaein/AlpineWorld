import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {canvasTexture,put,TAU} from './mesh.js'
import {levelOn} from './identity.js'
import {runGuide} from './expansion-details.js'
import {drawnGround} from './homestead.js'
import {quilting} from './quilting.js'
import {propFinish,hash,Form,stake,tube,slab,cloth,mound,guy} from './furniture-form.js'
export {propFinish}
// What tells a rider which run they are on: an arch over the start, poles in
// the run's colour with a numbered plate about every 100 m,
// and a title card on screen as the run begins. Everything in 3D is one mesh and one texture
// per course (an atlas painted on a canvas), disposed with the scenery.

// European marking: the pole itself carries the grade (identity.js levelOn,
// measured on the course being ridden, its mode and Studio tuning included;
// the Snow park is signed as a park), and looking downhill the right-hand
// pole has an orange top. Itineraries are yellow-orange with a black top, so
// the two edges still read apart.
export const paint=['#1f5fd1','#d42a22','#16181c','#e8a417','#1e8f4d']
const grade=c=>levelOn(c)
export const poleColor=c=>grade(c).paint
export const poleTop=c=>grade(c).itinerary?'#16181c':'#ff451c'
const navy='#0d2c4f',wood='#6c4232',iron='#3a4a5a',slate='#495967',snow='#edf3ff',white='#f4f7fb'
// The start arch stands this far down the run, its posts outside the band a
// rider can reach (half + 3.45 m, physics.js), so nothing there needs a collider.
export const archAt=12
const reach=(c,d)=>c.half(d)+3.45
export function arch(c){
  const d=archAt,x=c.center(d),w=reach(c,d)+.65,g=c.heightAt(x,d)
  const posts=[-1,1].map(s=>{const px=x+s*w;return {x:px,d,r:.3,y:c.heightAt(px,d)}})
  // The beam is level: high enough over the piste and over either post's ground.
  const top=Math.max(g+5.7,...posts.map(p=>p.y+3.2))
  const bw=Math.min(8.4,2*w-3.4),bh=bw/4
  return {d,x,w,g,posts,top,banner:{w:bw,h:bh,y:g+3.5+bh/2}}
}
// Anything placed where a rider can reach is a solid for the collision code
// (solids.js). The arch posts stand clear, so this is empty unless a tuned
// course pulls the piste out to them.
export function solidsOf(c){
  const a=arch(c)
  return a.posts.filter(p=>Math.abs(p.x-c.center(p.d))-p.r<=reach(c,p.d)).map(p=>({x:p.x,d:p.d,r:p.r,h:a.top-p.y,kind:'sign'}))
}
// Number plates on the right-hand edge pole (scenery.js fencing: a pole every
// 18 m from d=-24) nearest past each hundred metres, with the distance left.
export function plates(c){
  const out=[]
  for(let n=1;n*100<c.length-15&&out.length<slots+15;n++){
    const d=-24+18*Math.ceil((n*100+24)/18)
    if(d>c.length-15)break
    const x=c.center(d)+c.half(d)-.38
    out.push({d,x,y:c.heightAt(x,d),left:c.length-d})
  }
  return out
}
// Atlas: the banner across the top, two 15-plate rows (three on long runs), and a
// white and a navy swatch at the right for the plain-coloured parts.
const W=1024,H=512,tile=[64,128],slots=30
const swatch={white:[992,320],navy:[992,448]}
// Existing UVs are built against the original height. On a longer course
// recover the same pixel locations in the taller atlas, swatches included.
function fitAtlas(g,h){
  if(h===H)return g
  const uv=g.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setY(i,1-(1-uv.getY(i))*H/h)
  return g
}
// Tiny printed details go behind the lettering, not over it. Local UV
// changes are never needed: every face still samples the same atlas tile.
export function weatherPanel(ctx,x,y,w,h,fabric=false){
  const glaze=ctx.createLinearGradient(x,y,x+w*.28,y+h)
  glaze.addColorStop(0,fabric?'rgba(220,235,251,.17)':'rgba(220,235,251,.20)')
  glaze.addColorStop(.30,'rgba(220,235,251,.025)')
  glaze.addColorStop(.66,'rgba(7,17,28,.02)')
  glaze.addColorStop(1,'rgba(7,17,28,.21)')
  ctx.fillStyle=glaze;ctx.fillRect(x,y,w,h)
  ctx.fillStyle=fabric?'rgba(204,227,242,.038)':'rgba(204,227,242,.055)'
  for(let n=1;n<w;n+=fabric?5:11){
    const start=(n*37%65)*h/92+y
    ctx.fillRect(x+n,start,fabric?2:1,Math.min(y+h-start,fabric?h*.32:h*.095))
  }
  if(fabric){
    ctx.fillStyle='rgba(3,11,25,.078)'
    for(let n=y+2;n<y+h;n+=5)ctx.fillRect(x,n,w,1)
  }
}
// Years of weather on a board: sun-bleached from the top, streaked by meltwater, chipped at the edges, scratched. The words stay legible.
export function wornPrint(ctx,x,y,w,h,seed){
  const r=(i,k=0)=>hash(seed+i,k),bleach=ctx.createLinearGradient(x,y,x,y+h)
  bleach.addColorStop(0,'rgba(226,236,244,.26)');bleach.addColorStop(.5,'rgba(226,236,244,.05)');bleach.addColorStop(1,'rgba(20,24,30,.16)')
  ctx.fillStyle=bleach;ctx.fillRect(x,y,w,h)
  for(let i=0;i<w/16;i++){ctx.fillStyle=i%3?'rgba(16,20,26,.10)':'rgba(228,236,242,.12)';ctx.fillRect(x+r(i,1)*w,y,1+r(i,2)*w*.008,h*(.15+.7*r(i,3)))}
  ctx.lineWidth=Math.max(1,h*.005)
  for(let i=0;i<w/40;i++){
    const u=x+r(i,4)*w,v=y+r(i,5)*h,l=w*(.03+.09*r(i,6))
    ctx.strokeStyle='rgba(222,229,235,.42)';ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(Math.min(x+w,u+l),Math.min(y+h,Math.max(y,v+l*(r(i,7)-.5))));ctx.stroke()
  }
  // Paint gone from the rim, down to the bare sheet.
  for(let i=0;i<(w+h)/40;i++){
    const t=r(i,8),e=Math.floor(r(i,9)*4),s=h*.03*(.15+r(i,10)**3),a=r(i,11)-.5,p=(k,o)=>{const l=t+k*s/(e<2?w:h);return e<2?[x+l*w,e?y+o:y+h-o]:[e<3?x+o:x+w-o,y+l*h]}
    ctx.fillStyle=i%2?'rgba(169,174,175,.8)':'rgba(143,136,119,.8)';ctx.beginPath()
    for(const [k,o] of [[-1.6,0],[-.7,s*.5],[a,s*(.9+a)],[.8,s*.35],[1.5,0]])ctx.lineTo(...p(k,o))
    ctx.fill()
  }
}
export function panelFittings(ctx,x,y,w,h,fabric=false){
  if(fabric){
    // Seams and lacing around the existing printed design.
    const seam=Math.max(2,Math.round(h*.024))
    ctx.fillStyle='rgba(14,31,50,.62)';ctx.fillRect(x,y+h*.058,w,seam)
    ctx.fillRect(x,y+h*.901,w,seam)
    ctx.fillStyle='rgba(233,243,251,.52)'
    for(let i=x+6;i<x+w-6;i+=9){
      ctx.fillRect(i,y+h*.069,4,Math.max(1,seam*.27))
      ctx.fillRect(i,y+h*.912,4,Math.max(1,seam*.27))
    }
  }else{
    const r=Math.max(1.3,Math.round(w*.009))
    const dx=Math.max(7,w*.036),dy=Math.max(7,h*.047)
    for(const u of [x+dx,x+w-dx])for(const v of [y+dy,y+h-dy]){
      ctx.beginPath();ctx.arc(u,v,r*1.4,0,TAU);ctx.fillStyle='rgba(10,20,34,.69)';ctx.fill()
      ctx.beginPath();ctx.arc(u-.35,v-.45,r,0,TAU);ctx.fillStyle='#9cacb9';ctx.fill()
      ctx.fillStyle='#354659';ctx.fillRect(u-r*.73,v-.3,r*1.2,Math.max(1,r*.24))
    }
  }
}
function painting(c,list,detailed=false){
  return (ctx)=>{
    const col=poleColor(c),name=c.name.toUpperCase(),dark=grade(c).itinerary?'#16181c':white
    ctx.fillStyle=white;ctx.fillRect(960,256,64,128)
    ctx.fillStyle=navy;ctx.fillRect(960,384,64,128);ctx.fillRect(0,0,W,256)
    if(detailed)weatherPanel(ctx,0,0,W,256,true)
    // The banner, as the trail board at the start but wider.
    ctx.strokeStyle=white;ctx.lineWidth=10;ctx.strokeRect(10,10,W-20,236)
    ctx.fillStyle=col;ctx.fillRect(10,212,W-20,24)
    ctx.beginPath();ctx.arc(128,112,78,0,TAU);ctx.fill()
    ctx.lineWidth=8;ctx.stroke()
    ctx.fillStyle=dark;ctx.textAlign='center';ctx.font='bold 96px sans-serif'
    ctx.fillText(String(c.route+1),128,145)
    ctx.fillStyle=white;ctx.textAlign='left';ctx.font='bold 88px sans-serif'
    ctx.fillText(name,236,118,760)
    ctx.font='600 40px sans-serif';ctx.fillStyle='#bcd2ea'
    ctx.fillText(`${c.m.name.toUpperCase()} · ${grade(c).label.toUpperCase()}`,238,180,760)
    if(detailed)panelFittings(ctx,10,4,W-20,244,true)
    // Plates: the run's colour, its number, and how far is left.
    list.forEach((p,i)=>{
      const x=(i%15)*tile[0],y=256+Math.floor(i/15)*tile[1]
      ctx.fillStyle=col;ctx.fillRect(x,y,tile[0],tile[1])
      if(detailed)weatherPanel(ctx,x,y,tile[0],tile[1])
      ctx.strokeStyle=white;ctx.lineWidth=4;ctx.strokeRect(x+3,y+3,tile[0]-6,tile[1]-6)
      ctx.fillStyle=dark;ctx.textAlign='center';ctx.font='bold 50px sans-serif'
      ctx.fillText(String(c.route+1),x+32,y+62,44)
      ctx.font='bold 17px sans-serif'
      ctx.fillText((p.left/1000).toFixed(1)+' km',x+32,y+104,56)
      if(detailed){panelFittings(ctx,x,y,tile[0],tile[1]);wornPrint(ctx,x,y,tile[0],tile[1],i+c.seed%97)}
    })
  }
}
// One piece of the mesh: a geometry tinted `color`, its UVs squeezed into the
// atlas rectangle [x0,y0,x1,y1] (canvas pixels) or onto one swatch point.
function piece(list,g,color,rect,x,y,z,ry=0,rz=0,finish=0){
  if(rz)g.rotateZ(rz)
  if(ry)g.rotateY(ry)
  g.translate(x,y,z)
  const uv=g.attributes.uv,[x0,y0,x1,y1]=rect.length===2?[...rect,...rect]:rect
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x0+uv.getX(i)*(x1-x0))/W,1-(y1+uv.getY(i)*(y0-y1))/H)
  const tint=new T.Color(color),a=new Float32Array(uv.count*3)
  for(let i=0;i<a.length;i+=3)tint.toArray(a,i)
  g.setAttribute('color',new T.BufferAttribute(a,3))
  g.setAttribute('propFinish',new T.BufferAttribute(new Float32Array(uv.count).fill(finish),1))
  list.push(g)
}
const box=(w,h,d)=>new T.BoxGeometry(w,h,d)
// Cloth swings the way it faces, by propAt.w; the clock is the wind's (Scenery.update).
export const clothClock={value:0}
const swingGLSL=`transformed+=normal*(propAt.w*(.045*sin(propAt.x*1.7-propTime*2.1+propAt.z)+.02*sin(propAt.x*4.3-propTime*3.7+propAt.y*2.)));`
export function swinging(mat){
  mat.onBeforeCompile=s=>{
    s.uniforms.propTime=clothClock
    s.vertexShader='attribute vec4 propAt; uniform float propTime;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+swingGLSL)
  }
  mat.customProgramCacheKey=()=>'swinging-cloth'
}
// Real surface response on the existing vertex-coloured hulls, without an
// extra texture or draw. Grade ink (value zero) is deliberately untouched.
// `low`: how low the sun stands (sunShade in alpine.js), for the snow that drifts lay on the ground's own.
export function wearMaterial(mat,low=0){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.onBeforeCompile=s=>{
    compile.call(mat,s)
    s.uniforms.propLow={value:low};s.uniforms.propTime=clothClock
    s.vertexShader='attribute float propFinish; attribute vec4 propAt; varying float vPropFinish; varying vec3 vPropsP,vPropsN; varying vec4 vPropAt; uniform float propTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vPropFinish=propFinish;vPropsP=position;vPropsN=normal;vPropAt=propAt;
      if(propFinish>9.5){${swingGLSL}}
    `)
    s.fragmentShader=`
      varying float vPropFinish; varying vec3 vPropsP,vPropsN; varying vec4 vPropAt; vec3 propTurn; uniform float propLow;
      float fleck(vec2 k){
        k=fract(k*vec2(.1031,.11369));k+=dot(k,k.yx+19.19);
        return fract((k.x+k.y)*k.x);
      }
      float propGrain(vec3 p){
        vec2 q=vec2(p.x+.53*p.z,p.y-.31*p.z),a=floor(q),f=fract(q);
        f=f*f*(3.-2.*f);
        return mix(mix(fleck(a),fleck(a+vec2(1.,0.)),f.x),
          mix(fleck(a+vec2(0.,1.)),fleck(a+1.),f.x),f.y);
      }
      float flat2(vec2 p){return propGrain(vec3(p,0.));}
      ${quilting('flat2')}
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      propTurn=vec3(0.);
      if(vPropFinish>.5){
        vec3 p=vPropsP,n=normalize(vPropsN);
        float soft=1.-smoothstep(.035,.17,length(fwidth(p)));
        float mineral=propGrain(p*vec3(7.1,9.3,8.4));
        float fine=propGrain(p*vec3(32.4,44.7,34.9));
        vec3 amount=vec3(1.);
        if(vPropFinish<1.5){
          float down=dot(p.xz,vec2(19.1,26.3));
          float pitch=sin(down+p.y*.67+mineral*2.12+.3*sin(4.1*p.y));
          float fibre=smoothstep(.19,.91,.5+.5*pitch+.54*(fine-.5));
          float knot=propGrain(p*vec3(4.4,1.5,4.8));
          float cut=1.-smoothstep(.009,.115,abs(.48-knot+.26*(fine-.5)));
          amount=vec3(.78+.33*fibre,.75+.31*fibre,.71+.32*fibre)
            *(.82+.29*knot-cut*.22*soft);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.126,.091,.071),.09+max(n.y,0.)*.16);
        }else if(vPropFinish<2.5){
          float brushed=propGrain(p*vec3(11.3,63.2,14.3));
          float speck=smoothstep(.42,.79,mineral*.68+brushed*.32);
          float scuff=smoothstep(.64,.82,brushed)*soft;
          vec3 zinc=vec3(.115,.143,.168)*(.76+.48*speck)+scuff*vec3(.036,.042,.045);
          diffuseColor.rgb=mix(diffuseColor.rgb,zinc,.61);
        }else if(vPropFinish<3.5){
          amount=vec3(.78+.36*mineral)*(.92+.20*fine);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.114,.117),.25);
        }else if(vPropFinish<4.5){
          float scratch=smoothstep(.72,.89,propGrain(p*vec3(67.,12.,51.)))*soft;
          float sheen=mix(.105,.26,smoothstep(.023,.22,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))));
          amount=vec3(.82+.21*mineral);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.30,.31),scratch*sheen);
        }else if(vPropFinish<5.5){
          float weave=.53+.47*sin(dot(p,vec3(112.,181.,96.)))*sin(dot(p,vec3(170.,-93.,74.)));
          amount=vec3(.89+.15*mineral+(.092*weave-.046)*soft);
          float seam=abs(fract((p.y+.056*sin(p.x*2.1-p.z*1.9))*3.9)-.48);
          amount*=1.-.122*(1.-smoothstep(.023,.083,seam))*soft;
        }else if(vPropFinish<6.5){
          // A drift runs out in a ragged edge on the snow it lies on.
          if(vPropAt.x>.35+.6*propGrain(p*vec3(7.,0.,7.))+.1*(fine-.5))discard;
          amount=vec3(.95+.09*mineral+.032*fine*soft)*(vPropAt.z>0.?.95:1.);
        }else if(vPropFinish>9.5){
          // Woven cloth: creases drawn from its lashings, darker where it folds away, faded and a little grubby at the hem.
          vec2 q=vPropAt.xy;float seed=vPropAt.z,weave=.5+.5*sin(q.x*900.)*sin(q.y*900.);
          float a=propGrain(vec3(q*vec2(2.1,.9)+seed*7.,1.)),b=propGrain(vec3(q.x*6.+q.y*2.6,q.y*1.7-q.x*.8,seed));
          amount=vec3(.80+.26*a+.12*b+.05*weave*soft);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33)))+.05,.10+.10*fine);
          float e=.012,dx=propGrain(vec3((q.x+e)*6.+q.y*2.6,q.y*1.7-(q.x+e)*.8,seed))-b;
          propTurn=normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-4,0.,0.))*(-dx*5.);
        }else if(vPropFinish>8.5){
          // Plastic, scratched by skis, with rime feathered along the side the wind comes from.
          vec2 q=vec2(atan(n.z,n.x)*.045,vPropAt.y);float seed=vPropAt.z,grit=propGrain(vec3(q*vec2(160.,58.)+seed*40.,0.));
          float rub=smoothstep(.70,.80,propGrain(vec3(q*vec2(46.,13.)+seed*90.,0.)))*soft;
          amount=vec3(.80+.30*mineral);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34),rub*.35);
          float rime=smoothstep(.42,.80,vPropAt.x+.9*(propGrain(vec3(q.y*5.+seed*9.,q.x*24.,0.))-.5)+.4*(grit-.5));
          rime=max(rime,smoothstep(.55,.9,n.y));
          diffuseColor.rgb=mix(diffuseColor.rgb*amount,vec3(.80,.87,.96)*(.86+.2*grit),rime*.93);amount=vec3(1.);
          propTurn=vec3(grit-.5,.0,fine-.5)*rime*soft;
        }else if(vPropFinish>7.5){
          vec2 turn;vec3 side=normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-4,0.,0.));
          diffuseColor.rgb=quilted(diffuseColor.rgb,vPropAt.xy,vPropAt.w,vPropAt.z,n.y,soft,turn);
          propTurn=side*turn.x+vec3(0.,turn.y,0.);
        }else{
          amount=vec3(.86+.18*mineral+.13*smoothstep(.33,.78,fine)*soft);
        }
        diffuseColor.rgb*=amount;
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(vPropFinish>7.5){vec3 turn=mat3(viewMatrix)*propTurn;normal=normalize(normal+turn-normal*dot(normal,turn));}`).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      // As alpine.js lights the ground of an evening, or a drift shows as a lilac slab on it.
      if(vPropFinish>5.5&&vPropFinish<6.5&&vPropAt.z>0.){reflectedLight.directDiffuse*=mix(vec3(1.),vec3(1.6,1.72,1.48),propLow);reflectedLight.indirectDiffuse*=1.-.45*propLow;}`)
  }
  mat.customProgramCacheKey=()=>key+'|prop-weathering'
  return mat
}
function archParts(list,c){
  const a=arch(c),z=-a.d,{x,w,top,banner:b}=a,col=poleColor(c)
  const f=propFinish
  for(const p of a.posts){
    const s=Math.sign(p.x-x),h=top+.55-(p.y-.6)
    // Timber post on a stone footing, snow on its cap, a knee brace under the beam.
    piece(list,box(.6,h,.6),wood,swatch.white,p.x,p.y-.6+h/2,z,0,0,f.wood)
    piece(list,box(1.1,.7,1.1),slate,swatch.white,p.x,p.y-.05,z,0,0,f.stone)
    piece(list,box(.66,.14,.66),snow,swatch.white,p.x,top+.62,z,0,0,f.cap)
    piece(list,box(.62,.5,.62),col,swatch.white,p.x,top-1.4,z,0,0,f.paint)
    const k=box(.18,2.4,.18)
    piece(list,k,wood,swatch.white,p.x-s*.85,top-.85,z,0,s*.785,f.wood)
  }
  // A steel box truss across: four chords, then posts and diagonals per bay.
  const span=2*w,n=Math.max(8,Math.round(span/1.6)),bay=span/n
  for(const [dy,dz] of [[0,.3],[0,-.3],[.72,.3],[.72,-.3]])piece(list,box(span,.1,.1),iron,swatch.white,x,top+dy,z+dz,0,0,f.steel)
  const diag=Math.hypot(bay,.72),lean=Math.atan2(.72,bay)
  for(let i=0;i<=n;i++){
    const u=x-w+i*bay
    for(const dz of [.3,-.3]){
      piece(list,box(.07,.72,.07),iron,swatch.white,u,top+.36,z+dz,0,0,f.steel)
      if(i<n)piece(list,box(diag,.06,.06),iron,swatch.white,u+bay/2,top+.36,z+dz,0,(i%2?1:-1)*lean,f.steel)
    }
    // Pennants in the run's colour and white under the bottom chord.
    if(i<n&&Math.abs(u+bay/2-x)>b.w/2+.4)piece(list,box(.42,.62,.02),i%2?white:col,swatch.white,u+bay/2,top-.33,z+.3,0,0,f.fabric)
  }
  // The banner hangs from the beam on two rods, the board navy on every face
  // but the one turned up the hill.
  for(const s of [-1,1])piece(list,box(.05,top-b.y,.05),iron,swatch.white,x+s*b.w*.4,(top+b.y)/2,z,0,0,f.steel)
  piece(list,box(b.w+.2,b.h+.2,.12),navy,swatch.navy,x,b.y,z,0,0,f.paint)
  piece(list,new T.PlaneGeometry(b.w,b.h),white,[0,0,W,256],x,b.y,z+.062)
}
function plateParts(list,c,spots){
  spots.forEach((p,i)=>{
    const u=(i%15)*tile[0],v=256+Math.floor(i/15)*tile[1]
    // Larger than life so it reads at speed, turned a little toward the piste.
    piece(list,new T.PlaneGeometry(.3,.6),white,[u,v,u+tile[0],v+tile[1]],p.x-.06,p.y+1.0,-p.d+.07,-.35)
  })
}
// The same arch and plates from a few metres off, on High and Ultra: in the plain one's place, as big, in its one draw.
function closeForm(c,spots){
  const a=arch(c),z=-a.d,{x,w,top,banner:b}=a,col=poleColor(c),F=propFinish,f=new Form(),wind=[-(c.wind?.dx??0),-(c.wind?.dz??0)],ground=drawnGround(c),zinc='#9aa6b0'
  const prints=[] // [first vertex, one past the last, atlas x, y, w, h]: the faces that carry print; `propAt` is metres on them
  const lay=(X,Z)=>Math.min(ground(X,Z),c.heightAt(X,-Z))
  for(const p of a.posts){
    const s=Math.sign(p.x-x),seed=hash(p.x,p.d),foot=p.y-.6
    // A round larch post in a steel shoe on its footing.
    stake(f,p.x,foot,z,[0,0],[[0,top+.5-foot,.29,wood,F.wood]],wind,seed,14)
    slab(f,p.x,p.y-.05,z,1.1,.7,1.1,slate,F.stone)
    stake(f,p.x,p.y+.28,z,[0,0],[[0,.32,.31,zinc,F.steel]],wind,seed,14)
    for(let k=0;k<4;k++){const t=k*TAU/4+.4;tube(f,[p.x+Math.cos(t)*.30,p.y+.46,z+Math.sin(t)*.30],[p.x+Math.cos(t)*.335,p.y+.46,z+Math.sin(t)*.335],.022,'#6d7982',F.steel)}
    stake(f,p.x,top-1.65,z,[0,0],[[0,.5,.302,col,F.paint]],wind,seed,14)
    mound(f,[p.x-.27,top+.55,z],[p.x+.27,top+.55,z],.29,.2,seed,3)
    tube(f,[p.x-s*.1,top-1.6,z],[p.x-s*1.62,top-.06,z],.09,wood,F.wood,8)
    // Held upright by ropes to the side the piste is not on.
    for(const e of [-1,1]){const X=p.x+s*2.1,Z=z+e*2.4;guy(f,[p.x+s*.28,top-.3,z],[X,lay(X,Z),Z],seed+e)}
  }
  const span=2*w,n=Math.max(8,Math.round(span/1.6)),bay=span/n
  for(const [dy,dz] of [[0,.3],[0,-.3],[.72,.3],[.72,-.3]])tube(f,[x-w,top+dy,z+dz],[x+w,top+dy,z+dz],.05,iron,F.steel,8)
  for(let i=0;i<=n;i++){
    const u=x-w+i*bay
    for(const dz of [.3,-.3]){
      tube(f,[u,top,z+dz],[u,top+.72,z+dz],.03,iron,F.steel)
      if(i<n)tube(f,[u,top+(i%2?0:.72),z+dz],[u+bay,top+(i%2?.72:0),z+dz],.026,iron,F.steel)
    }
    for(const dy of [0,.72])tube(f,[u,top+dy,z-.3],[u,top+dy,z+.3],.026,iron,F.steel)
    if(i===n)continue
    mound(f,[u+.05,top+.76,z+.3],[u+bay-.05,top+.76,z+.3],.055,.07,i,3)
    // Pennants, sewn over a cord and free at the tip.
    const p=u+bay/2
    if(Math.abs(p-x)>b.w/2+.4)for(const o of [-.24,.24])cloth(f,4,5,(e,v)=>[p+o+(e-.5)*.4*(v*.96+.04),top-.62+v*.6,z+.31+.03*Math.sin(e*7+i)*(1-v)],[.4,.6],i+o,(i+(o>0))%2?white:col,(e,v)=>1.5*(1-v))
  }
  // The banner is canvas laced into a frame of pipe that hangs from the beam.
  const x0=x-b.w/2,y0=b.y-b.h/2,frame=[[-.1,-.1],[b.w+.1,-.1],[b.w+.1,b.h+.1],[-.1,b.h+.1]].map(([u,v])=>[x0+u,y0+v,z])
  frame.forEach((p,i)=>tube(f,p,frame[(i+1)%4],.03,iron,F.steel,8))
  for(const s of [-1,1])tube(f,[x+s*b.w*.4,b.y+b.h/2+.1,z],[x+s*b.w*.4,top,z],.022,iron,F.steel)
  const from=f.F.length,hang=(u,v)=>[x0+u*b.w,y0+v*b.h,z+.045*Math.sin(u*b.w*1.5+v)*Math.sin(Math.PI*v)+.018*Math.sin(u*b.w*4.3)*(1-v)]
  cloth(f,30,8,hang,[b.w,b.h],.6,white,(u,v)=>.8*Math.sin(Math.PI*v)*Math.sin(Math.PI*u)**.5,F.cloth,navy)
  prints.push([from,f.F.length,0,0,W,256,b.w,b.h,2])
  for(let i=0;i<=16;i++){const u=i/16;for(const v of [0,1]){const p=hang(u,v);tube(f,p,[p[0],y0+v*b.h+(v?.1:-.1),z],.006,'#e8ecef',F.fabric,3)}}
  for(let i=0;i<=4;i++)for(const u of [0,1]){const p=hang(u,i/4);tube(f,p,[x0+u*b.w+(u?.1:-.1),p[1],z],.006,'#e8ecef',F.fabric,3)}
  const parts=[[0,f.I.length,new T.Sphere(new T.Vector3(x,top-2,z),w+4)]]
  spots.forEach((p,i)=>{
    // Sheet aluminium with a folded edge, clamped to its pole.
    const X=p.x-.06,Y=p.y+1,Z=-p.d+.07,yaw=-.35,C=Math.cos(yaw),K=Math.sin(yaw),at=(u,v,o)=>[X+C*u+K*o,Y+v,Z-K*u+C*o]
    slab(f,...at(0,0,-.011),.312,.612,.02,'#c3ccd4',F.steel,yaw)
    for(const v of [-.18,.18])slab(f,...at(.02,v,-.045),.1,.035,.06,zinc,F.steel,yaw)
    const first=f.F.length,q=[[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>f.vertex(at((u-.5)*.3,(v-.5)*.6,.0015),[K,0,C],white,F.paint,[u*.3,v*.6,0,1]))
    f.I.push(q[0],q[1],q[2],q[0],q[2],q[3]);prints.push([first,f.F.length,(i%15)*tile[0],256+Math.floor(i/15)*tile[1],...tile,.3,.6,1])
    mound(f,at(-.13,.303,-.01),at(.13,.303,-.01),.03,.05,i,3)
    parts.push([parts.at(-1)[1],f.I.length,new T.Sphere(new T.Vector3(X,Y,Z),.6)])
  })
  const g=f.geo(),uv=new Float32Array(f.F.length*2)
  for(let i=0;i<uv.length;i+=2){uv[i]=swatch.white[0]/W;uv[i+1]=1-swatch.white[1]/H}
  // Of a cloth every other vertex is its back.
  for(const [i0,i1,px,py,pw,ph,wide,tall,step] of prints)for(let i=i0;i<i1;i+=step){uv[2*i]=(px+f.A[4*i]/wide*pw)/W;uv[2*i+1]=1-(py+ph-f.A[4*i+1]/tall*ph)/H}
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.userData.parts=parts
  return g
}
// The arch and the plates all down the run are one draw; only what is in the picture is drawn of it.
const seen=new T.Frustum(),view=new T.Matrix4()
export const archCut=(g,cam)=>{
  const parts=g.userData.parts;if(!parts)return
  seen.setFromProjectionMatrix(view.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  let from=0,to=0
  for(const [a,b,ball] of parts)if(seen.intersectsSphere(ball)){if(!to)from=a;to=b}
  g.setDrawRange(from,to-from)
}
export class Signage{
  constructor(parent,c){
    const spots=plates(c),list=[]
    archParts(list,c)
    plateParts(list,c,spots)
    this.atlasHeight=spots.length>slots?H+tile[1]:H
    const geo=fitAtlas(mergeGeometries(list,false),this.atlasHeight)
    for(const g of list)g.dispose()
    this.map=canvasTexture(W,this.atlasHeight,painting(c,spots))
    this.plain=new T.MeshLambertMaterial({map:this.map,vertexColors:true})
    this.mesh=put(parent,geo,this.plain)
    this.mesh.onBeforeRender=(r,s,cam,g)=>archCut(g,cam);this.mesh.onBeforeShadow=(r,m,c,sun,g)=>archCut(g,sun)
    this.paintDetailed=painting(c,spots,true)
    this.plates=spots;this.course=c;this.plainForm=geo
    this.arch=arch(c)
  }
  setDecorDetail(level){
    if(level){
      if(!this.detailed){
        const map=canvasTexture(W,this.atlasHeight,this.paintDetailed)
        this.detailed=wearMaterial(new T.MeshLambertMaterial({map,vertexColors:true}))
      }
      this.mesh.material=this.detailed;this.mesh.geometry=this.fine??=fitAtlas(closeForm(this.course,this.plates),this.atlasHeight)
    }else if(this.detailed){
      this.mesh.material=this.plain;this.mesh.geometry=this.plainForm
      this.fine.dispose();this.fine=null
      this.detailed.map.dispose()
      this.detailed.dispose()
      this.detailed=null
    }
  }
  dispose(){this.setDecorDetail(0);this.mesh.geometry.dispose();this.plain.dispose();this.map.dispose();this.mesh.removeFromParent()}
}
// The title card that opens a run: number, name, grade colour and mountain.
// It is drawn for the eye only (CSS plays it in and out, still when calm);
// screen readers hear the same through #notify, which is role=status.
// Where the course is graded apart from the run's own colour, it says why.
// Only the expansion runs and routes 7 to 11 have a guide; the original cards and speech stay as before.
export function cardText(c){
  const guide=runGuide(c),g=grade(c)
  return `Run ${c.route+1}, ${c.name}. ${c.m.name}, ${g.label}.${g.note?' '+g.note+'.':''}${guide?' '+guide:''}`
}
export function runCard(c,prefs={}){
  const guide=runGuide(c),g=grade(c)
  return `<div class="run-card${prefs.calm?' calm':''}" aria-hidden="true" style="--paint:${g.color}${g.itinerary?';--ink:#152035':''}"><b>${c.route+1}</b><p><strong>${c.name}</strong><small>${c.m.name} · ${g.label}</small>${g.note?`<small>${g.note}</small>`:''}${guide?`<small class="run-guide">${guide}</small>`:''}</p></div>`
}
// Called once the HUD is up: the run is announced without showing a toast.
// A moment later, so the live region is in place before its text changes.
export function announce(el,c,wait=400){
  const say=()=>{if(el?.isConnected!==false)el?.insertAdjacentHTML('afterbegin',`<span class="run-said">${cardText(c)} </span>`)}
  if(wait)setTimeout(say,wait);else say()
}
