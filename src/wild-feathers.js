// +Z is the bill. One indexed skin runs from the base of the tail, over the
// keel and sloping nape, into the wedge of the bill. No overlapping head ball.
import * as T from 'three'
const tau=2*Math.PI
export function featherGeometry(kind){
  const kea=kind==='kea',chough=kind==='chough',condor=kind==='condor',raven=kind==='raven'
  const back=kea?'#737343':'#303940',breast=kea?'#817d53':'#42474b',quill=kea?'#5d5c33':'#40515c',ink=kea?'#353e2e':'#202930'
  const bill=chough?'#e8b82d':condor?'#a79b87':'#45494a',leg=chough?'#a44432':'#514f4a'
  const pos=[],rgb=[],skin=[],ix=[],col=new T.Color(),belly=new T.Color(breast)
  let detail=0
  function vertex(x,y,z,part,neck,zone,c){
    pos.push(x,y,z);col.set(c);rgb.push(col.r,col.g,col.b);skin.push(part,neck,detail,zone);return pos.length/3-1
  }
  function plate(points,centre,part,tint,ridge,neck=0,zone=1){
    const q=points.map(p=>vertex(...p,part,neck,zone,tint)),v=vertex(...centre,part,neck,zone,ridge)
    const area=points.reduce((a,p,j)=>{const next=points[(j+1)%q.length];return a+p[0]*next[2]-next[0]*p[2]},0)
    if(area>0)q.reverse()
    for(let i=0;i<q.length;i++)ix.push(q[i],q[(i+1)%q.length],v)
  }
  // z, centre height, half-width, crown and underside radius, neck turn.
  const rows=[[-.187,.128,.013,.016,.013,0],[-.130,.135,.051,.039,.038,0],[-.055,.144,.075,.060,.067,0],
    [.022,.147,.081,.075,.091,0],[.080,.150,.069,.080,.081,.08],[.113,.168,.054,.079,.063,.34],
    [.136,.197,.052,.066,.048,.72],[.172,.209,.044,.052,.040,1],[.199,.205,.032,.028,.022,1],
    [.222,.209,.020,.014,.010,1],[kea?.243:.257,kea?.183:.198,.002,.002,.002,1]]
  const n=8
  rows.forEach(([z,y,w,h,b,neck],i)=>{
    for(let j=0;j<n;j++){
      const a=tau*j/n,v=Math.sin(a),beak=i>=8,t=beak?bill:i>=6&&condor?'#9a7472':back
      col.set(t);if(!beak&&i<7)col.lerp(belly,Math.max(0,-v)*.88)
      vertex(w*Math.cos(a),y+v*(v>0?h:b),z,0,neck,beak?2:0,col)
    }
    if(i)for(let j=0;j<n;j++){const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;ix.push(a,b,b+n,a,b+n,a+n)}
  })
  for(let k=1;k<n-1;k++){const last=n*(rows.length-1);ix.push(0,k+1,k,last,last+k,last+k+1)}
  for(const s of [-1,1]){
    const wing=(points,centre,tint,ridge)=>plate(points.map(([x,y,z])=>[s*x,y,z]),[s*centre[0],centre[1],centre[2]],s,tint,ridge)
    // Shoulder meets the scapula; the cambered arm bends at the wrist.
    wing([[.035,.174,.077],[.129,.187,.105],[.287,.170,.058],[.374,.161,-.025],[.322,.155,-.088],[.155,.146,-.130],[.039,.144,-.086]],[.160,.196,.021],back,quill)
    plate([[0,.136,-.104],[s*.048,.140,-.108],[s*.067,.126,-.220],[s*(raven?.022:.058),.120,raven?-.294:-.266],[0,.119,-.273]],[s*.029,.146,-.187],0,ink,quill)
    plate([[s*.035,.083,.008],[s*.033,.024,-.018],[s*.024,.010,.018],[s*.036,.009,.026],[s*.042,.027,-.009],[s*.046,.084,.012]],[s*.035,.049,-.007],2,leg,leg,0,4)
  }
  // A lightly forked outer contour preserves the span on distant silhouettes.
  // Close instances use the individual vanes below in its place.
  detail=-1
  for(const s of [-1,1]){
    const p=[[.268,.166,.057],[.505,.163,.021],[.468,.158,-.056],[.410,.162,-.151],[.289,.159,-.109]]
    plate(p.map(([x,y,z])=>[s*x,y,z]),[s*.37,.178,-.022],s,back,quill)
  }
  const coarse=ix.length
  detail=1
  for(const s of [-1,1]){
    const plane=(points,centre,part,tint,ridge,neck=0,zone=1)=>plate(points.map(([x,y,z])=>[s*x,y,z]),[s*centre[0],centre[1],centre[2]],part,tint,ridge,neck,zone)
    // Each primary grows from the wrist. Overlap at the roots then separate
    // along the outer third; asymmetrical vanes and a raised shaft take light.
    for(let i=0;i<6;i++){
      const z=.070-i*.029,x=.503+.030*Math.sin(i*.75)-.019*i,t=.020-i*.044
      plane([[.221,.166,z+.016],[.349,.176,z*.64+t*.36+.019],[x,.164,t],[x-.016,.163,t-.010],[.330,.161,z*.69+t*.31-.020],[.219,.160,z-.010]],
        [.356,.181,z*.56+t*.44],s,i%2?ink:back,quill)
    }
    for(let i=0;i<3;i++){
      const x=.083+i*.043
      plane([[x-.018,.162,-.021],[x+.03,.170,-.008],[x+.074,.152,-.101-i*.008],[x+.033,.148,-.149+i*.012]],
        [x+.028,.174,-.063],s,back,quill)
    }
    if(kea)plane([[.081,.147,.042],[.262,.150,.031],[.294,.145,-.031],[.166,.141,-.062]],[.181,.135,-.001],s,'#a3532e','#a85e32')
    // Tangential lozenges, not pin-head spheres. The small pale facet is on the same upper rim of each dark eye.
    const patch=(x,y,z,h,d,tint,lit,zone)=>plane([[x,y+h,z],[x,y,z+d],[x,y-h,z],[x,y,z-d]],[x+.002,y,z],0,tint,lit,1,zone)
    patch(.045,.225,.171,.008,.010,'#161a19','#0d1112',5)
    patch(.0472,.2277,.174,.0017,.0023,'#c3d3d8','#ecf4f4',6)
    patch(.024,.216,.211,.0024,.0046,'#403829','#272820',2)
    // Two tail rectrices overlap the shared tail fan. The legs tuck in flight.
    for(let i=0;i<2;i++){
      const x=.010+i*.021
      plane([[x,.137,-.130],[x+.021,.140,-.148],[x+.020,.122,-.259+i*.01],[x+.002,.123,-.277+i*.012]],[x+.010,.143,-.197],0,back,quill)
      plane([[.034,.012,-.006],[.034+i*.012,.010,.019],[.024+i*.029,.010,.041],[.027+i*.025,.016,.026]],[.034+i*.007,.016,.013],2,leg,leg,0,4)
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(ix);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setAttribute('skinPart',new T.Float32BufferAttribute(skin,4));g.computeVertexNormals();g.userData.coarse=coarse
  return g
}

export function featherMaterial(snowing=false){
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=s=>{
    s.uniforms.featherSnow={value:Number(snowing)}
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 skinPart; attribute vec4 pose; uniform float featherSnow;
      vec2 turn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
      vec3 joint(vec3 p,bool direction){
        float bone=skinPart.x;
        if(abs(bone)==1.){
          float hand=smoothstep(.19,.35,abs(position.x));
          vec3 wrist=direction?vec3(0.):vec3(bone*.225,.170,.018);p-=wrist;
          p.xy=turn(p.xy,bone*hand*pose.y*.31);p.xz=turn(p.xz,-bone*hand*pose.x*.27);p+=wrist;
          vec3 root=direction?vec3(0.):vec3(bone*.043,.163,.035);p-=root;
          p.xy=turn(p.xy,bone*pose.y);p.xz=turn(p.xz,-bone*pose.x*1.23);p+=root;
        }else if(bone==2.){
          vec3 hip=direction?vec3(0.):vec3(0.,.082,.010);p-=hip;p.yz=turn(p.yz,(1.-pose.x)*.93);p+=hip;
        }else if(skinPart.y>0.){
          vec3 nape=direction?vec3(0.):vec3(0.,.181,.118);p-=nape;p.xz=turn(p.xz,pose.z*skinPart.y);p+=nape;
        }
        // In a mixed flock, fold detail triangles onto a point for the distant instances.
        if(!direction&&((skinPart.z>.5&&pose.w<1.5)||(skinPart.z<-.5&&pose.w>1.5)))p=vec3(0.,.16,0.);
        return p;
      }`)
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=joint(objectNormal,true);')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=joint(transformed,false);')
      .replace('#include <color_vertex>',`#include <color_vertex>
        if(mod(pose.w,2.)>.5 && skinPart.w<2.)vColor=mix(vColor,vec3(.075,.056,.039),.44);
        if(mod(pose.w,2.)>.5 && skinPart.w==4.)vColor=vec3(.19,.137,.045);
        if(featherSnow>.5&&skinPart.w<1.5&&pose.w>1.5){
          float dust=smoothstep(.52,.94,normal.y)*smoothstep(.2,.95,pose.x)*(.5+.5*sin(position.x*148.+position.z*64.));
          vColor=mix(vColor,vec3(.54,.61,.63),.36*dust);
        }`)
  }
  return mat
}
