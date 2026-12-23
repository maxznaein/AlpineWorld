// One instanced draw for all visible skins. Each instance is a swept elliptical
// profile; its rings can turn continuously through a neck, knee or antler.
import * as T from 'three'
const R=12,S=8,CAP=80
const sin=Math.sin,cos=Math.cos
function tube(){
  const p=[],idx=[]
  for(let r=0;r<R;r++)for(let j=0;j<S;j++){
    const a=2*Math.PI*j/S;p.push(cos(a),sin(a),r)
    if(r){const k=(r-1)*S+j,l=(r-1)*S+(j+1)%S;idx.push(k,l,k+S,l,l+S,k+S)}
  }
  for(let j=1;j<S-1;j++)idx.push(0,j+1,j,(R-1)*S,(R-1)*S+j,(R-1)*S+j+1)
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx)
  return g
}
const coatColor=new Map()
const pigment=k=>{if(!coatColor.has(k))coatColor.set(k,new T.Color(k));return coatColor.get(k)}
// Bounded Hermite interpolation: curved hide through each station without overshooting a joint.
const curve=(a,b,c,d,t)=>Math.min(Math.max(b,c),Math.max(Math.min(b,c),b+t*(.5*(c-a)+t*((a-2.5*b+2*c-.5*d)+t*(.5*(d-a)+1.5*(b-c))))))
const vertex=`
uniform sampler2D furRings;
attribute vec3 furUnder;
attribute vec4 furType;
varying vec3 vUnder;varying vec4 vType;varying vec3 vHide;varying vec3 vHair;
vec3 skinPoint(int i, vec2 circle){
  vec4 a=texelFetch(furRings,ivec2(i*3,gl_InstanceID),0),b=texelFetch(furRings,ivec2(i*3+1,gl_InstanceID),0),c=texelFetch(furRings,ivec2(i*3+2,gl_InstanceID),0);
  return a.xyz+a.w*b.xyz*circle.x+b.w*c.xyz*circle.y;
}
`
const fragment=`
varying vec3 vUnder;varying vec4 vType;varying vec3 vHide;varying vec3 vHair;
float fleece(vec2 p){
  vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec4 k=dot(cell,vec2(17.127,93.71))+vec4(0.,17.127,93.71,110.837);
  vec4 n=fract(sin(k)*437.587);return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
}
`
function material(texture){
  const m=new T.MeshStandardMaterial({roughness:.94,metalness:0})
  m.onBeforeCompile=s=>{
    s.uniforms.furRings={value:texture}
    s.vertexShader=vertex+s.vertexShader.replace('#include <beginnormal_vertex>',`
      int row=int(position.z);vec2 circ=position.xy;
      vec3 skin=skinPoint(row,circ);
      vec3 around=skinPoint(row,vec2(-circ.y,circ.x))-skinPoint(row,vec2(0.));
      vec3 along=skinPoint(min(row+1,11),circ)-skinPoint(max(row-1,0),circ);
      vec3 objectNormal=normalize(cross(around,along));
      if((furType.x>3.5&&furType.x<4.5)||furType.x>5.5){
        float shoulder=(1.-smoothstep(.07,.41,float(row)/11.))*smoothstep(.12,.80,objectNormal.x*furType.w);
        objectNormal=normalize(mix(objectNormal,normalize(vec3(furType.w,-.39,.025)),shoulder*.82));
      }
      vUnder=furUnder;vType=furType;
      vHide=vec3(float(row)/11.,circ.x,circ.y);
      vHair=vec3(skin.z,skin.x,objectNormal.y);
    `).replace('#include <begin_vertex>','vec3 transformed=skin;')
    s.fragmentShader=fragment+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float part=vType.x,snow=vType.y,nearDetail=vType.z,mark=vType.w,t=vHide.x;
      float belly=clamp(.27-.65*vHair.z,0.,1.);
      bool leg=(part>3.5&&part<4.5)||part>5.5;
      if(leg)belly=mix(.60,belly,smoothstep(.12,.48,t));
      vec3 skinCol=mix(diffuseColor.rgb,vUnder,belly);
      if(part<.5){ // Natural saddle, throat, face and the wet nose leather.
        float saddle=(1.-smoothstep(.36,.71,t))*smoothstep(.05,.85,vHair.z);
        skinCol*=1.-(.20+.14*step(.5,mark))*saddle;
        if(mark>1.5&&mark<2.5)skinCol=mix(skinCol,vec3(.53,.124,.028),smoothstep(.085,.16,t)*(1.-smoothstep(.43,.51,t))*smoothstep(-.1,.34,vHair.z));
        if(mark>2.5&&mark<3.5)skinCol*=1.-.57*smoothstep(.62,.72,t)*(1.-smoothstep(.86,.96,t))*(1.-smoothstep(.025,.25,abs(vHide.z-.10)));
        skinCol=mix(skinCol,vec3(.035,.025,.021),smoothstep(.933,.977,t));
        float nostril=length(vec2((t-.966)*53.,(abs(vHide.y)-.73)*8.));
        skinCol=mix(skinCol,vec3(.006,.004,.003),1.-smoothstep(.37,1.,nostril));
      }
      if(part>1.5&&part<2.5){ // The pin of sky caught in a moist oval eye.
        float glint=exp(-105.*dot(vec2(t-.58,vHide.z-.48),vec2(t-.58,vHide.z-.48)));
        skinCol=mix(vec3(.018,.011,.008)*(1.+.35*vHide.z),vec3(.91,.94,1.),glint);
      }else if(part>2.5&&part<3.5){
        skinCol*=.82+.18*smoothstep(-.4,.65,sin(t*118.))*(1.-t);
      }else if(part>3.5&&part<4.5){
        skinCol=mix(skinCol,diffuseColor.rgb*.58,smoothstep(.47,.74,t)*.82);
        skinCol=mix(skinCol,vec3(.048,.033,.023),smoothstep(.73,.89,t));
        float split=(1.-smoothstep(.0,.17,abs(vHide.y)))*smoothstep(.77,.91,t);
        skinCol*=1.-.76*split;
      }else if(part>5.5){
        float toes=pow(.5+.5*cos(vHide.y*11.),8.)*smoothstep(.78,.93,t);
        skinCol*=1.-.30*toes;
      }
      if(nearDetail>.5&&(part<1.5||part>3.5)){
        float ruff=smoothstep(.34,.61,t)*(1.-smoothstep(.7,.85,t))+belly*.5;
        vec2 dir=vec2(t*(104.-58.*ruff),vHide.y*59.+vHide.z*29.+t*(18.+7.*ruff));
        float hair=fleece(dir)*.64+fleece(dir*2.1+13.)*.36;
        skinCol*=1.+(hair-.5)*.30*(leg?1.-smoothstep(.72,.92,t):1.);
        if(snow>.0&&part<.5){
          float dust=smoothstep(.12,.82,vHair.z)*(1.-smoothstep(.72,.94,t))*smoothstep(.14,.82,hair+snow*.4);
          skinCol=mix(skinCol,vec3(.78,.82,.85),snow*dust*.85);
        }
      }
      diffuseColor.rgb=skinCol;
    `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n if(vType.x>1.5&&vType.x<2.5)roughnessFactor=.12;else if(vType.x<.5&&vHide.x>.95)roughnessFactor=.36;')
  }
  return m
}
export class CoatBatch{
  constructor(parent){
    const g=tube(),data=new Float32Array(12*R*CAP),tex=this.texture=new T.DataTexture(data,R*3,CAP,T.RGBAFormat,T.FloatType)
    tex.needsUpdate=true
    const m=this.mesh=new T.InstancedMesh(g,material(tex),CAP)
    m.name='Off-piste fur';m.count=0;m.visible=false;m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    for(const [key,n] of [['furUnder',3],['furType',4]])g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(CAP*n),n).setUsage(T.DynamicDrawUsage))
    this.body=new T.Matrix4();this.tmp=new T.Matrix4();this.points=new Float32Array(R*5);parent.add(m)
  }
  begin(){this.mesh.count=0}
  at(x,y,z,yaw,scale,snow,near){this.body.makeRotationY(yaw).multiplyScalar(scale);this.body.elements[15]=1;this.body.setPosition(x,y,z);this.snow=snow;this.near=near}
  strip(rows,base,under,kind=1,mark=0){
    const m=this.mesh,i=m.count++,data=this.texture.image.data,p=this.points,N=rows.length-1
    const origin=rows[0];this.tmp.makeTranslation(origin[0],origin[1],origin[2]).premultiply(this.body)
    m.setMatrixAt(i,this.tmp);m.setColorAt(i,pigment(base));const col=pigment(under)
    m.geometry.attributes.furUnder.setXYZ(i,col.r,col.g,col.b)
    m.geometry.attributes.furType.setXYZW(i,kind,this.snow,this.near?1:0,mark)
    for(let j=0;j<R;j++){
      const f=j*N/(R-1),b=Math.min(N-1,Math.floor(f)),a=Math.max(0,b-1),d=Math.min(N,b+2)
      for(let k=0;k<5;k++)p[j*5+k]=curve(rows[a][k],rows[b][k],rows[b+1][k],rows[d][k],f-b)
    }
    for(let j=0;j<R;j++){
      const a=Math.max(0,j-1)*5,b=Math.min(R-1,j+1)*5,u=j*5,v=(i*R+j)*12
      const dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],len=Math.hypot(dx,dy,dz)||1
      const tx=dx/len,ty=dy/len,tz=dz/len
      // Side axis stays lateral as the belly profile curls up the chest and down the muzzle.
      let sx=1-tx*tx,sy=-tx*ty,sz=-tx*tz
      if(Math.abs(tx)>.97){sx=-tx*ty;sy=1-ty*ty;sz=-ty*tz}
      const q=1/(Math.hypot(sx,sy,sz)||1);sx*=q;sy*=q;sz*=q
      data[v]=p[u]-origin[0];data[v+1]=p[u+1]-origin[1];data[v+2]=p[u+2]-origin[2];data[v+3]=p[u+3]
      data[v+4]=sx;data[v+5]=sy;data[v+6]=sz;data[v+7]=p[u+4]
      data[v+8]=ty*sz-tz*sy;data[v+9]=tz*sx-tx*sz;data[v+10]=tx*sy-ty*sx
    }
  }
  end(){
    const m=this.mesh,n=m.count;m.visible=n>0;if(!n)return
    this.texture.needsUpdate=true
    for(const a of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.furUnder,m.geometry.attributes.furType]){
      a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize);a.needsUpdate=true
    }
  }
  dispose(){const m=this.mesh;m.removeFromParent();m.dispose();m.geometry.dispose();m.material.dispose();this.texture.dispose()}
}
