import * as T from 'three'

// Hair of the real heads (real-head.js): several hundred locks, groomed by art/heads/hair.py. Each is a narrow bent strip with a picture of single hairs.
// Rows of height, half width, half depth: the inside of a hat; under its lowest row hair may spread again.
const covers={helmet:[[-.066,.080,.090],[-.02,.103,.118],[.05,.104,.122],[.08,.097,.114],[.105,.080,.096],[.122,.050,.062],[.131,.01,.01]],
  knit:[[.022,.086,.101],[.064,.087,.102],[.100,.080,.094],[.120,.071,.084],[.138,.057,.067],[.152,.038,.045],[.161,.01,.01]]}
function tuck(p,cover){
  const r=covers[cover],top=r.length-1;p.y=Math.min(p.y,r[top][0]);let i=0;while(i<top-1&&p.y>r[i+1][0])i++
  const [a,b]=[r[i],r[i+1]],t=Math.max(0,(p.y-a[0])/(b[0]-a[0])),low=1+Math.max(0,r[0][0]-p.y)*(cover==='knit'?12:6),k=Math.hypot(p.x/((a[1]+(b[1]-a[1])*t)*low),(p.z-.010)/((a[2]+(b[2]-a[2])*t)*low))
  if(cover==='helmet'&&p.y<.05&&p.z<-.01)p.z=-.01   // nothing beside the cheeks, inside the padding
  if(k>1){p.x/=k;p.z=.010+(p.z-.010)/k}
}
const TILES=16   // eight kinds of lock, and beside them how light their hairs are
// names: a hairdo and the brows or moustache of a face; skin: where the points of that face are, for the locks that ride on them.
// cover: hair stays inside the hat or helmet, and comes out under its rim.
export function hairGeometry(h,names,skin,fit,cover){
  const sets=names.map(k=>h.hairs.find(a=>a[0]===k)).filter(Boolean),sum=f=>sets.reduce((s,[,K,n])=>s+f(K,n),0),{hairAt,hairUp,hairIs,hairOn}=h,verts=sum((K,n)=>n*K*2),pos=new Float32Array(verts*3),nor=new Int8Array(verts*4),dir=new Int8Array(verts*4),uv=new Float32Array(verts*2),lock=new Uint8Array(verts*4),on=new Uint16Array(verts),ix=new Uint16Array(sum((K,n)=>n*(K-1)*6))
  const t=new T.Vector3,u=new T.Vector3,s=new T.Vector3,p=new T.Vector3,o=new T.Vector3;let v=0,j=0
  for(const [,K,n,at0,is0] of sets)for(let c=0,P=[...Array(K)].map(()=>new T.Vector3),round=K>7?.6:.3;c<n;c++){
    const [w,tile,deep,seed]=hairIs.subarray((is0+c)*4,(is0+c)*4+4),root=hairOn[is0+c],rides=root<65535;if(rides)o.fromArray(skin,3*root)
    for(let k=0;k<K;k++){const a=(at0+c*K+k)*3;P[k].set(-hairAt[a],hairAt[a+1],-hairAt[a+2]).multiplyScalar(h.unit);if(rides)P[k].add(o);else{if(fit)fit(P[k]);if(cover)tuck(P[k],cover)}}
    for(let k=0;k<K;k++){
      const a=(at0+c*K+k)*3
      t.subVectors(P[Math.min(K-1,k+1)],P[Math.max(0,k-1)]).normalize();u.set(-hairUp[a],hairUp[a+1],-hairUp[a+2]);s.crossVectors(t,u).normalize();u.crossVectors(s,t)
      for(let i=-1;i<2;i+=2,v++){
        p.copy(P[k]).addScaledVector(s,i*w*1e-4).toArray(pos,3*v)
        for(let e=0;e<3;e++){nor[4*v+e]=127*(u.getComponent(e)+round*i*s.getComponent(e))/1.2;dir[4*v+e]=127*t.getComponent(e)}
        uv[2*v]=(tile+(i<0?.03:.97))/TILES;uv[2*v+1]=1-k/(K-1);lock.set([deep,seed,0,rides?255:0],4*v);on[v]=rides?root:0
        if(k&&i>0){ix.set([v,v-1,v-2,v-1,v-3,v-2],j);j+=6}
      }
    }
  }
  const g=new T.BufferGeometry().setIndex(new T.BufferAttribute(ix,1)).setAttribute('position',new T.BufferAttribute(pos,3)).setAttribute('uv',new T.BufferAttribute(uv,2))
  return g.setAttribute('normal',new T.BufferAttribute(nor,4,true)).setAttribute('along',new T.BufferAttribute(dir,4,true)).setAttribute('lock',new T.BufferAttribute(lock,4,true)).setAttribute('on',new T.BufferAttribute(on,1))
}
const after='#include <lights_physical_pars_fragment>'
export function hairMaterial(u,common,move){
  // The canvas itself has an alpha: hair may thin out its samples, but must leave that at one, or the page shines through.
  const m=new T.MeshStandardMaterial({side:T.DoubleSide,alphaToCoverage:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
  m.onBeforeCompile=q=>{
    Object.assign(q.uniforms,u)
    // Brows and moustaches ride on the points of the skin they grow from, and are a little darker than the hair.
    q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\n'+move+'attribute vec4 along,lock;attribute float on;varying vec4 vLock;varying vec3 vAlong;varying vec2 vTile;')
      .replace('#include <beginnormal_vertex>','vec4 bend=neckTurn(position.y);vec3 objectNormal=turned(normal.xyz,bend),ride=vec3(0.),n0=vec3(0.);if(lock.w>.5)act(int(on+.5),ride,n0);vLock=lock;vTile=uv;vAlong=normalMatrix*turned(along.xyz,bend);')
      .replace('#include <begin_vertex>','vec3 transformed=turned(position+ride,bend);')
    q.fragmentShader=q.fragmentShader.replace(after,after+`
varying vec4 vLock;varying vec3 vAlong;varying vec2 vTile;uniform sampler2D uStrands;uniform vec3 uHair,uBrow;
`+common+`
vec3 lay;float hair,tone;
// Light on hair: spread round the hull of the hairdo, and two bands across the hairs, a pale one and one in the hair's own colour, a little apart.
void hairDirect(const in IncidentLight l,const in vec3 gp,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial m,inout ReflectedLight r){
  vec3 L=l.direction,H=normalize(L+V);float d=dot(N,L),lit=saturate((d+.25)/1.25),side=smoothstep(-.25,.35,d),off=(tone-.5)*.25;
  float a=dot(normalize(lay+N*(-.10+off)),H),b=dot(normalize(lay+N*(.14+off)),H),tl=dot(lay,L);
  float one=pow(max(0.,1.-a*a),60.),two=pow(max(0.,1.-b*b),11.);
  r.directDiffuse+=lit*(.55+.45*sqrt(max(0.,1.-tl*tl)))*l.color*BRDF_Lambert(m.diffuseColor)*occ;
  r.directSpecular+=side*occ*l.color*(.040*one*mix(.3,1.4,tone)+.13*two*sqrt(uHair)*mix(uHair,vec3(dot(uHair,vec3(.33))),.35)*mix(.5,1.4,tone));
  r.directDiffuse+=.25*l.color*uHair*sqrt(uHair)*pow(max(0.,dot(-V,L)),5.)*occ*RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct hairDirect
`).replace('#include <map_fragment>',`
  hair=texture2D(uStrands,vTile).g;tone=texture2D(uStrands,vTile+vec2(.5,0.)).g;
  float band=step(.99,vLock.x),deep=min(1.,vLock.x*1.275),v=1.-vTile.y,seed=vLock.y;
  // A lock seen small keeps the thickness it has close up; which samples a thin one covers changes from lock to lock, so locks over each other add up.
  hair=saturate((hair-.5)/max(fwidth(hair),.35)+.5+(fract(seed*61.7+dot(floor(gl_FragCoord.xy),vec2(.7549,.5698)))-.5)*.5*step(.03,hair)*step(hair,.97));
  hair=mix(hair,1.,band);if(hair<.1)discard;vec3 own=mix(uHair,uBrow,vLock.w);
  diffuseColor.rgb=mix(vec3(dot(own,vec3(.3,.5,.2))),own,.77)*mix(.30,1.20,tone*tone*(3.-2.*tone))*(.84+.30*fract(seed*7.31))*mix(.88,1.04,smoothstep(0.,.6,v));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.014,.02),band);diffuseColor.a=hair;
  occ=mix(.74,1.,deep)*mix(.90,1.,smoothstep(0.,.3,v));`)
      .replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal),nonPerturbedNormal=normal;lay=normalize(vAlong);normal=normalize(normal-lay*dot(normal,lay)*.6);')
      .replace('#include <normal_fragment_maps>','')
      .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=occ*vec3(1.13,1.,.88);vec3 sky=skyIn(normal,geometryViewDir);reflectedLight.indirectSpecular=mix(sky,vec3(sky.g),.5)*.036*occ*tone;   // light that has been through other hair is warmer')
  }
  m.customProgramCacheKey=()=>'real-hair'
  return m
}
