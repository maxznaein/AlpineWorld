// How the open mountain (open-mountain.js) is drawn. The strips of the narrow
// pistes follow one center line; here the ground, the forest and the props
// stand in square tiles, and only what is near is drawn finely. Materials,
// trees, rocks and huts are the ones every mountain has.
import * as T from 'three'
import {group,put,disposeTree,Parts} from './mesh.js'
import {clamp,smooth} from './trails.js'
import {SnowField,rocks,rockScan} from './alpine.js'
import {cliffBreaks} from './fracture-outcrop.js'
import {treeCards} from './tree-cards.js'
import {Forest,species,bare,SNAG,dressCrown,placeWells} from './forest.js'
import {FallenTrunks,BareTrees} from './forest-floor.js'
import {Scenery,bake,bench,chalet,fencing,huts,netVeil} from './scenery.js'
import {boulder} from './open-rocks.js'
import {netForm,netMaterial} from './piste-furniture.js'
import {habit,leaderHeight} from './tree-forms.js'
import {evening,villageEvening} from './evening.js'
import {lamps,drawVillageHome,villagePathGeometry} from './homestead.js'
import {OpenSigns} from './open-signs.js'
import {marks} from './open-marks.js'
import {harbourTier} from './merrow-harbour.js'
import {firnHome,churchTier} from './firnhallow-village.js'
const {abs,min,max,sin,floor,ceil,hypot,PI}=Math

// Ground tiles: 48 cells a side whatever their size, from 48 m tiles at the
// rider's feet to 768 m ones across the valley.
const cells=48,base=768,finest=48,top=-768
const gridIndex=(()=>{
  const n=cells+1,index=[],rim=[]
  for(let j=0;j<cells;j++)for(let i=0;i<cells;i++){const k=j*n+i;index.push(k,k+1,k+n,k+1,k+n+1,k+n)}
  for(let i=0;i<cells;i++)rim.push([i,i+1]);for(let j=0;j<cells;j++)rim.push([j*n+cells,(j+1)*n+cells])
  for(let i=cells;i>0;i--)rim.push([cells*n+i,cells*n+i-1]);for(let j=cells;j>0;j--)rim.push([j*n,(j-1)*n])
  // The skirt hangs from the rim and hides the crack beside a coarser tile.
  rim.forEach(([a,b],k)=>{const s=n*n+2*k;index.push(a,s,b,b,s,s+1)})
  return {index:new T.BufferAttribute(new Uint16Array(index),1),rim}
})()
// Works a row at a time (`yield`), so that a slow phone never waits for a whole tile.
function* groundTile(c,x0,d0,size){
  const n=cells+1,step=size/cells,m=n+2,total=n*n+2*gridIndex.rim.length
  const y=new Float32Array(m*m),pos=new Float32Array(total*3),normal=new Float32Array(total*3),uv=new Float32Array(total*2),cond=new Float32Array(total*4),canopy=new Float32Array(total*2),s={}
  // Compute the nearest piste once per interior sample. Height ripple, snow
  // condition and the piste edge all use the same result; normal neighbours
  // still pass through the original Float32 height before differentiation.
  for(let j=0;j<m;j++,yield)for(let i=0;i<m;i++){
    const x=x0+(i-1)*step,d=d0+(j-1)*step,h=j*m+i
    if(!i||!j||i===m-1||j===m-1){y[h]=c.heightAt(x,d);continue}
    const near=c.nearest(x,d),{half,edge,next,yard}=near,k=(j-1)*n+i-1
    y[h]=c.heightAt(x,d,near)
    pos[3*k]=x;pos[3*k+1]=y[h];pos[3*k+2]=-d
    const wall=max(0,abs(x)-c.map.wide+40,-d-40,d-c.length-260)
    uv[2*k]=(half?max(0,min(24,edge)+half):24)+wall;uv[2*k+1]=half
    canopy[2*k]=c.canopy(x,d)||-(c.lake?.(x,d)||0);canopy[2*k+1]=yard?1:1-smooth(.5,7,next)
    c.surface(x,d,s,near)
    cond[4*k]=s.ice;cond[4*k+1]=s.soft;cond[4*k+2]=s.crust;cond[4*k+3]=s.wet||0
  }
  for(let j=0;j<n;j++,yield)for(let i=0;i<n;i++){
    const k=j*n+i,h=(j+1)*m+i+1
    const a=(y[h-1]-y[h+1])/(2*step),b=(y[h+m]-y[h-m])/(2*step),l=hypot(a,1,b)
    normal[3*k]=a/l;normal[3*k+1]=1/l;normal[3*k+2]=b/l
  }
  gridIndex.rim.forEach((pair,r)=>pair.forEach((k,e)=>{
    const o=n*n+2*r+e
    for(const [a,z] of [[pos,3],[normal,3],[uv,2],[cond,4],[canopy,2]])for(let i=0;i<z;i++)a[z*o+i]=a[z*k+i]
    pos[3*o+1]-=.3+step*.9
  }))
  const g=new T.BufferGeometry()
  g.setIndex(gridIndex.index)
  for(const [name,a,z] of [['position',pos,3],['normal',normal,3],['uv',uv,2],['cond',cond,4],['canopy',canopy,2]])g.setAttribute(name,new T.BufferAttribute(a,z))
  return g
}
// The lines between the plates of lake ice: 1 on a crack, and fading where they would be finer than a pixel.
const lakeCracks=`vec2 lakeHash(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5);}
float lakeCrack(vec2 at,vec2 fw,float s,float wide){
  vec2 p=at*s+s*97.;
  vec2 cell=floor(p),f=p-cell;float best=9.,next=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+lakeHash(cell+g)-f;float l=dot(r,r);if(l<best){next=best;best=l;}else next=min(next,l);}
  float line=.5*(sqrt(next)-sqrt(best));
  float w=max(length(fw)*s,.0001);return (1.-smoothstep(.3*wide*s,wide*s+w,line))*clamp(.035/w,0.,1.);
}
`
// A picture laid on stone from the three sides it can face, each read only where it counts: rgb as seen, and the way its surface leans.
const cliffLook=`vec3 cliffLook(sampler2D map,vec3 p,vec3 dx,vec3 dy,vec3 side,float size,out vec3 lean){
  vec3 all=vec3(0.),t;lean=vec3(0.);p*=size;dx*=size;dy*=size;
  if(side.x>0.){t=textureGrad(map,p.zy,dx.zy,dy.zy).rgb;all+=side.x*t;lean.zy+=side.x*(t.gb-.5);}
  if(side.y>0.){t=textureGrad(map,p.xz,dx.xz,dy.xz).rgb;all+=side.y*t;lean.xz+=side.y*(t.gb-.5);}
  if(side.z>0.){t=textureGrad(map,p.xy,dx.xy,dy.xy).rgb;all+=side.z*t;lean.xy+=side.z*(t.gb-.5);}
  return all;
}
`
export class OpenGround extends SnowField{
  constructor(scene,course,assets,defer=false){
    super(scene,course,assets)
    // No rock walls close the view in: the mountain itself does that.
    this.safeRidge=()=>1
    // Beyond the reach of the shadow map the forest still shades its own snow.
    const snow=this.material.onBeforeCompile
    this.material.onBeforeCompile=s=>{
      snow(s)
      const near=this.material.defines.NEAR_PEAKS
      s.uniforms.rockScan=rockScan
      s.vertexShader='attribute vec2 canopy; varying vec2 vCanopy;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCanopy=canopy;')
      // The rock of the narrow pistes is drawn for a bank 40 m off. A whole valley side takes its beds, stains and snow from hundreds of metres.
      s.fragmentShader='varying vec2 vCanopy;\n'+(near?'':'uniform sampler2D rockScan;\n')+cliffLook+lakeCracks+s.fragmentShader.replace('float border=abs(vTrail.x)-vTrail.y;',`float border=abs(vTrail.x)-vTrail.y;
        float afar=smoothstep(50.,190.,length(vViewPosition))*smoothstep(9.,24.,border);`)
      // Rock close by: the photographed cliff of the narrow pistes, seen from the side the face turns to. Whatever is looked up
      // by place on the map (the drawn beds, the noise at their edges) is drawn out into streaks down a wall, so none of it is used.
      .replace(/bool exposedRock=[^;]*;/,`const bool exposedRock=false;
      // Measured from the eye: a kilometre down the hill the steps of vCoord itself are too coarse close by.
      vec3 cliffDx=-dFdx(vViewPosition)*mat3(viewMatrix),cliffDy=-dFdy(vViewPosition)*mat3(viewMatrix);
      if(slope>.1&&border>2.3&&afar<1.){
        // By the lie of the triangle itself: the smoothed one, on a ledge under a wall, drew the picture out along it.
        vec3 side=abs(normalize(cross(cliffDx,cliffDy))),lean,edge=vec3(0.);side=max(side-.8*max(side.x,max(side.y,side.z)),0.);side/=side.x+side.y+side.z;
        float pixel=max(length(cliffDx),length(cliffDy)),reach=1.-smoothstep(.03,.12,pixel);
        // Two slanting looks at the noise are never both drawn out on one face, and need no seam between the sides.
        vec2 rise=vCoord.y*vec2(.8,.5);
        vec3 hold=.5*(texture2D(snowNoise,(vCoord.xz+rise)*.027).rgb+texture2D(snowNoise,(vCoord.zx-rise.yx)*.033+.4).rgb);
        float wide=mix(1.,2.*cliffLook(rockScan,vCoord+17.,cliffDx,cliffDy,side,.043,lean).r,.15+.85*smoothstep(.012,.06,pixel)),fine=1.;
        if(reach>0.)fine=mix(1.,2.*cliffLook(rockScan,vCoord,cliffDx,cliffDy,side,.23,edge).r,reach);
        lean=lean+1.6*reach*edge;
        // Snow holds in patches, and where the stone leans up. None shows on a slope that physics.js takes for snow.
        float fray=.01+min(.03,.3*pixel);
        rockMask=smoothstep(.26-fray,.26+fray,min(slope,.35)+.6*(hold.r-.5)+.3*(hold.b-.5)+.08*(wide-1.)+.09*(fine-1.)-.15*lean.y)*smoothstep(.2,.29,slope)*smoothstep(2.3,8.,border)*(1.-towLane);
        rock=mix(bedDark*.55,bedLight*1.12,smoothstep(.15,1.75,mix(wide,fine,.9*reach)+1.5*(hold.g-.5)))*mix(1.,wide,.25)*mix(1.,fine,.7);
        if(pixel<.014)rock*=mix(.4+1.2*cliffLook(snowNoise,vCoord,cliffDx,cliffDy,side,.8,edge).r,1.,smoothstep(.006,.014,pixel));
        rock=mix(vec3(dot(rock,vec3(.3,.59,.11))),rock,.4)*vec3(.84,.9,1.);
        // What snow a wall holds lies on its ledges and faces the sky.
        ${near?'scanBump=mix(vec3(0.,1.1*smoothstep(.15,.4,slope),0.)+.5*lean,lean,rockMask)*smoothstep(.1,.2,slope)*(1.-afar);':''}
      }`)
      .replace(cliffBreaks,'').replace('float bankReach=','float bankReach=(1.-smoothstep(.2,.34,slope))*')
      .replace('wrinkle+=crags*.42*(surface.rg-.5);','wrinkle*=1.-max(rockMask,smoothstep(.25,.5,slope))*(1.-afar);crags=mix(rockMask,crags,afar);')
      .replace('float fresnel=1.-clamp(dot(normalize(vViewPosition),normalize(vNormal)),0.,1.);',`float fresnel=1.-clamp(dot(normalize(vViewPosition),normalize(vNormal)),0.,1.);
      // A frozen lake (canopy below nought): dark clear ice with old cracks through it, and what snow the wind has left lying.
      if(vCanopy.x<-.02){
        vec3 wide=texture2D(snowNoise,at*vec2(.013,.0075)+.27).rgb,mid=texture2D(snowNoise,at*.047+.63).rgb;
        float bare=smoothstep(.3,.62,-vCanopy.x+.5*(mid.r-.5))*smoothstep(.40,.56,wide.r+.5*(wide.g-.5)+.35*(mid.g-.5)+.06);
        vec2 crackAt=at+1.6*sin(at.yx*.12+vec2(0.,2.))+.3*sin(at.yx*.61)+.06*sin(at.yx*2.7),fine=fwidth(crackAt);
        if(bare>.02){
          float lines=max(lakeCrack(crackAt,fine,.055,.07),.8*lakeCrack(crackAt,fine,.021,.16));
          if(length(vViewPosition)<45.)lines=max(lines,.45*lakeCrack(crackAt,fine,.19,.03));
          vec3 deep=mix(vec3(.055,.15,.20),vec3(.20,.37,.44),clamp(.5+1.7*(mid.b-.5)+1.2*(wide.b-.5),0.,1.));
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(deep,vec3(.74,.85,.90),lines),bare*.93);
        }
      }
      if(afar>0.){
        vec3 toward=inverseTransformDirection(normalize(vNormal),viewMatrix);
        vec2 face=vec2(toward.x*toward.z+.12*(texture2D(snowNoise,at*.011+.43).r-.5)>=0.?vCoord.x-vCoord.z:vCoord.x+vCoord.z+61.,1.7*vCoord.y);
        vec3 broad=texture2D(snowNoise,face*.0031).rgb,mid=texture2D(snowNoise,face*.0113+.37).rgb,flat3=texture2D(snowNoise,at*.0067+.61).rgb;
        // Clefts and gullies run down the face, and the beds do not meet across them.
        vec2 lean=vec2(face.x+.22*face.y+34.*(broad.b-.5)+9.*(mid.r-.5),face.y);
        vec3 cleft=mix(texture2D(snowNoise,lean*vec2(.0047,.0011)+.15).rgb,texture2D(snowNoise,lean*vec2(.0131,.0034)+.55).rgb,.42),chip=texture2D(snowNoise,face*vec2(.034,.021)+.81).rgb;
        float bedding=(vCoord.y+.12*vCoord.x+46.*(broad.r-.5)+9.*(mid.g-.5)+34.*(cleft.b-.5))*.31;
        float whole=smoothstep(.34,.62,chip.b+.5*(mid.r-.5));
        float beds=.5+.5*sin(bedding)*exp(-fwidth(bedding))*whole;
        float gully=smoothstep(.50,.66,cleft.g+.16*(chip.r-.5)+.30*(broad.r-.5));
        float shows=smoothstep(.15,.36,1.-toward.y+.42*(mid.b-.5)+.34*(broad.g-.5)-.10*beds)*(1.-.75*gully);
        vec3 cliff=mix(bedDark,bedLight,clamp(.12+.38*beds+1.2*(mid.r-.5)+.7*(broad.b-.5)+.8*(chip.g-.5),0.,1.))*(.62+.62*flat3.g);
        cliff*=1.-.45*smoothstep(.50,.66,cleft.r+.2*(chip.r-.5));
        // Gullies hold snow, and a dusting greys what is left of the stone: it lies along the beds, thin on the faces between them.
        float ledge=.5+.5*sin(bedding*2.3+7.*mid.b)*exp(-fwidth(bedding*2.3))*whole;
        cliff=mix(cliff*mix(.86,1.,ledge),vec3(.80,.86,.94),.10+.36*ledge*smoothstep(.36,.74,flat3.r+.4*(chip.b-.5)));
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(mix(vec3(.90,.93,.97),snow,.35),cliff,shows*.93),afar);
      }`)
      // How steep the ground is on the whole, not each flat triangle of it: at the brink of a cliff those showed as white squares.
      .replace('float slope=1.-abs(normalize(cross(dFdx(vCoord),dFdy(vCoord))).y);','float slope=1.-abs(inverseTransformDirection(normalize(vNormal),viewMatrix).y);')
      // Wind ribs lie in patches above the trees, stones and dry grass on steep ground, not all over a sheltered meadow.
      .replace('*bankPowderStyle.z;',`*bankPowderStyle.z*.7*smoothstep(.3,.95,breakInRibs)*(1.-smoothstep(${course.bare[0]-150}.,${course.bare[1]-170}.,at.y));`)
      .replace('steep+.55*scoured+.32*rockNearby','(steep+.32*rockNearby)*(.7+.6*scoured)')
      .replace('float bank=smoothstep(.02,.08,slope)','float bank=smoothstep(.14,.3,slope)')
      .replace('float old=0.;','grooming*=1.-vCanopy.y;\n      float old=0.;')
      // Snow is one white nearly everywhere: what shows on it is light on its bumps (the normal, below), not stains in the snow itself.
      .replace('+frost+relief*(1.+.5*soft)','+(frost+relief*(1.+.5*soft))*mix(.22,1.,max(ice,wet))')
      .replace('snow.rg*=1.-.074*smoothstep(.52,.93,1.-hollows.b);','snow.rg*=1.-.02*smoothstep(.52,.93,1.-hollows.b);')
      // Where pistes run into each other the metres from the middle of one stand still over whole patches, which then lay in one
      // wide track. Earlier skiers' lines run down the hill here instead.
      .replace('float carveAA=fwidth(vTrail.x)','float carveAA=fwidth(at.x)')
      .replace('float lane=(vTrail.x-wave-slant)','float lane=(at.x-wave-slant)')
      .replace('(vTrail.x+sin(at.y*.107+vTrail.x*.068)*3.91','(at.x+sin(at.y*.107+at.x*.068)*3.91')
      .replace('(vTrail.x-3.21*cos(at.y*.087)','(at.x-3.21*cos(at.y*.087)')
      // The ridge at a piste's edge is lit for an edge that runs straight down the hill; here it bends and runs across too.
      .replace('wrinkle.x+=sign(vTrail.x)*windrow*.32*((border+.55)<0.?1.:-1.);',`{
        vec2 ex=dFdx(at),ey=dFdy(at),to=vec2(dFdx(border),dFdy(border));
        to=vec2(ey.y*to.x-ex.y*to.y,ex.x*to.y-ey.x*to.x);
        wrinkle-=normalize(to*sign(ex.x*ey.y-ex.y*ey.x)+vec2(1e-9))*windrow*.32*clamp(4.*(border+.55),-1.,1.);
      }`)
      // Snow square on to the sun was more light than a screen can show, and lay there as a blank white sheet: ease off below white.
      .replace('#include <opaque_fragment>','outgoingLight*=mix(vec3(1.),vec3(.34,.42,.52),max(0.,vCanopy.x)*smoothstep(30.,230.,length(vViewPosition)));\nfloat glare=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));if(glare>.8)outgoingLight*=(1.-.2*exp((.8-glare)/.2))/glare;\n#include <opaque_fragment>')
    }
    this.tiles=new Map()
    const columns=ceil((2*course.map.wide+1344)/base),rowsDown=ceil((course.length+2300)/base)
    this.roots=Array.from({length:columns*rowsDown},(_,i)=>[(i%columns-columns/2)*base,top+floor(i/columns)*base])
    if(!defer)this.update()
  }
  // Existing initial quadtree traversal, but take paint breaks between rows
  // behind the card, then reveal the same complete tile selection at once.
  *prepareStart(){
    const {x,d}=this.course.at,queue=[...this.roots].reverse().map(([a,b])=>[a,b,base])
    this.x=x;this.d=d
    while(queue.length){
      const [a,b,size]=queue.pop(),half=size/2
      const gap=hypot(max(a-x,0,x-a-size),max(b-d,0,d-b-size))
      if(size>finest&&gap<this.reach(half)){
        queue.push([a+half,b+half,half],[a,b+half,half],[a+half,b,half],[a,b,half])
        continue
      }
      const rows=groundTile(this.course,a,b,size)
      let geo,n=0
      while(!(geo=rows.next().value))if((++n&15)===0)yield
      const g=put(this.root,geo,this.material);g.castShadow=g.visible=false
      this.tiles.set(size+'/'+a+'/'+b,{x0:a,d0:b,size,rows,g,used:0})
      yield
    }
    this.update()
  }
  // A tile is split while the rider is nearer to it than its own size and a bit.
  reach(size){return size*(this.detail>1?1.25:this.detail?1.05:.7)}
  // Everything here goes by where the rider is (`course.at`): on a lift the frame's own d is some way ahead of them.
  update(){
    const {x,d}=this.course.at
    super.update(d)
    const gap=(x0,d0,size)=>hypot(max(x0-x,0,x-x0-size),max(d0-d,0,d-d0-size))
    // At the start and after a jump back to the top all of it, on the way down 5 ms a frame.
    const end=hypot(x-this.x,d-this.d)<60?performance.now()+5:Infinity
    this.x=x;this.d=d;this.turn=(this.turn||0)+1
    const tile=(x0,d0,size)=>{
      const key=size+'/'+x0+'/'+d0
      let t=this.tiles.get(key)
      if(!t)this.tiles.set(key,t={x0,d0,size,rows:groundTile(this.course,x0,d0,size)})
      t.used=this.turn
      while(!t.g&&performance.now()<end){
        const g=t.rows.next().value
        if(g){t.g=put(this.root,g,this.material);t.g.castShadow=t.g.visible=false}
      }
      return t.g?[t]:null
    }
    // The tiles that cover a square: finer ones near the rider once all are built, else its own, else what stands there already.
    const cover=(x0,d0,size)=>{
      if(size>finest&&gap(x0,d0,size)<this.reach(size/2)){
        const h=size/2,four=[[x0,d0],[x0+h,d0],[x0,d0+h],[x0+h,d0+h]].map(([a,b])=>cover(a,b,h))
        if(four.every(Boolean))return four.flat()
      }
      const own=tile(x0,d0,size)
      if(own)return own
      const old=[...this.tiles.values()].filter(t=>t.g?.visible&&t.x0>=x0&&t.x0<x0+size&&t.d0>=d0&&t.d0<d0+size&&t.size<size)
      return old.length?old:null
    }
    const seen=new Set(this.roots.flatMap(([a,b])=>cover(a,b,base)))
    for(const [key,t] of this.tiles){
      if(t.g)t.g.visible=seen.has(t)
      if(seen.has(t)||t.size===base||this.turn-t.used<240)continue
      if(t.g){t.g.geometry.index=null;t.g.geometry.dispose();t.g.removeFromParent()}
      this.tiles.delete(key)
    }
  }
}

// Everything planned for the mountain sorted into square tiles.
function plots(items,size){
  const all=new Map()
  for(const o of items){
    const i=floor(o.x/size),j=floor(o.d/size),key=i+'/'+j
    if(!all.has(key))all.set(key,{x:i*size,d:j*size,size,items:[]})
    all.get(key).items.push(o)
  }
  return [...all.values()]
}
const away=(q,x,d)=>hypot(max(q.x-x,0,x-q.x-q.size),max(q.d-d,0,d-q.d-q.size))

class OpenForest extends Forest{
  constructor(parent,c,assets,camera){
    super(parent,c,assets,{})
    this.camera=camera
    this.pivot=new T.Object3D()
    this.trunks=new FallenTrunks(this.root,assets.log)
    this.dry=new BareTrees(this.root,this.barkMaterial)
  }
  *plant(c){
    const hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}
    for(const plot of plots(c.plan().trees,480)){
      // A shuffled order, so that a part of the tile's trees is an even thinning of it.
      const trees=[]
      for(const t of plot.items.sort((a,b)=>a.k-b.k)){
        const {x,d,h,e}=t,r=n=>hash(x+n*7.3,d-n*3.1),tx=species(c,r(1),r(2),5,e)
        const width=(.9+r(3)*.38)*(tx===5?.95:1)*(1-.16*e)
        const tree={x,y:c.heightAt(x,d,null,t.terrainY)-max(h*.044,.17),d,h:h*(tx===3?1.08:1),width,rot:(r(4)-.5)*PI,sway:h*(r(5)-.5)*.047+c.wind.dx*h*.085*e,
          lean:c.wind.dz*h*.085*e,facing:r(6)<.52?-1:1,near:h>2.6&&!bare(tx),dry:h>2.6&&bare(tx),tx,glow:(.68+r(7)*.55)*(tx===7?.86:1),e,plan:t}
        if(tree.near){tree.loaded=tx===4||tx===6;tree.shape=habit[tx]}
        trees.push(tree)
        if((trees.length&127)===0)yield
      }
      const g=group(this.root),card=yield* treeCards(g,trees,this.cardMaterial,false,bare,true)
      this.cards.push(card)
      this.count+=trees.length
      this.sections.push({g,card,x:plot.x,d:plot.d,size:plot.size,trees,near:[]});yield
    }
  }
  sectionVisible(){return true}
  update(t,_,quality){
    this.wind.windTime.value=t
    const {x,d}=this.course.at,layered=!!this.layered,{foliageRider,foliageReach,foliageView}=this.wind,look=this.camera.getWorldDirection(this.scale).setY(0)
    if(layered)placeWells(this.well,this,this.course,d)
    if(look.lengthSq()>.01){look.normalize();foliageView.value.set(x,look.x,look.z)}
    const {y:lx,z:lz}=foliageView.value
    foliageRider.value=d
    if(hypot(d-this.lastD,x-this.lastX)<1&&quality===this.quality&&lx*this.lookX+lz*this.lookZ>.9994)return
    this.quality=quality;this.lastD=d;this.lastX=x;this.lookX=lx;this.lookZ=lz
    const eco=quality==='eco',ahead=eco?0:quality==='ultra'?50:46,littered=ahead||36,behind=layered?-17:-9
    foliageReach.value=ahead
    this.stem.count=this.trunks.mesh.count=0
    this.dry.clear()
    for(const o of this.boughs)o.count=0
    const sets=(o,name,...v)=>o.geometry.attributes[name].setXYZW?.(o.count,...v)
    for(const q of this.sections){
      const far=away(q,x,d),all=q.card.geometry.index.count
      // Far off, one card a tree; on the lightest settings a third of them past 500 m, too small there to tell.
      q.card.geometry.setDrawRange(0,far<(eco?160:quality==='ultra'?620:380)?all:eco&&far>500?floor(all/36)*6:all/2)
      q.near.length=0
      if(far>littered)continue
      for(const tree of q.trees){
        const u=tree.x-x,v=tree.d-d,gap=hypot(u,v)
        if(gap>littered||u*lx-v*lz<behind)continue
        // Whatever the tree is and however lightly it is drawn: a rider trips over every trunk open-ground.js lays.
        this.trunks.add(tree.plan,this.course,gap,littered)
        if(eco)continue
        if(layered&&tree.dry)this.dry.add(tree,tree.tx===SNAG)
        if(!tree.near)continue
        q.near.push(tree)
        const o=this.boughs[tree.shape]
        if(o.count>=o.instanceMatrix.count||this.stem.count>=this.stem.instanceMatrix.count)continue
        o.geometry.attributes.open.setX(o.count,tree.e)
        if(layered)sets(o,'needleForm',...(tree.form??=dressCrown(tree)))
        // On the lighter settings a crown grows out of its card over the last metres, as in forest.js.
        if(!tree.matrix){
          const p=this.pivot;p.position.set(tree.x,tree.y,-tree.d)
          p.scale.set(tree.h*tree.width,tree.h,tree.h*tree.width);p.rotation.y=tree.d*.39;p.updateMatrix()
          tree.matrix=p.matrix.clone()
        }
        const k=layered?1:smooth(ahead,ahead-11,gap),matrix=k<1?this.grow.copy(tree.matrix).scale(this.scale.set(k,.82+.18*k,k)):tree.matrix
        o.setMatrixAt(o.count++,matrix)
        this.stem.geometry.attributes.open.setX(this.stem.count,tree.e)
        if(layered)this.stem.geometry.attributes.treeLeader.setX(this.stem.count,leaderHeight[tree.shape])
        this.stem.setMatrixAt(this.stem.count++,matrix)
      }
    }
    this.trunks.done();this.dry.done()
    for(const o of [this.stem,...this.boughs]){
      o.visible=o.count>0
      if(!o.visible)continue
      o.instanceMatrix.needsUpdate=true
      for(const k of ['open','needleForm','treeLeader'])if(o.geometry.attributes[k])o.geometry.attributes[k].needsUpdate=true
    }
  }
}

// Rocks, huts and edge poles. The close look of each (broken rock, crafted
// huts, stakes) is worked out by the same code as on every other mountain.
export class OpenScenery{
  constructor(parent,c,assets,camera,defer=false){
    this.root=group(parent);this.scene=parent;this.course=c;this.decorDetail=0;this.sections=[]
    if(!defer)for(const _ of this.prepare(c,assets,camera)){}
  }
  *prepare(c,assets,camera){
    this.forest=new OpenForest(this.root,c,assets,camera)
    yield* this.forest.plant(c)
    this.batchMaterial=new T.MeshLambertMaterial({vertexColors:true})
    const ground=this.ground=(x,z)=>c.heightAt(x,-z),beds=rocks[c.m.id],net={pos:[],uv:[],idx:[],u:0},plan=c.plan(),on={}
    const tag=(kind,list)=>list.map(o=>({...o,kind}))
    // The nets at the lifts, each a section of its own.
    const nets=plan.nets.map(run=>({x:min(...run.map(p=>p[0])),d:min(...run.map(p=>p[1])),size:32,items:[],net:run.map(([x,d])=>({x,y:ground(x,-d),z:-d}))}))
    for(const q of [...plots([...tag('rock',plan.rocks),...tag('hut',plan.huts),...tag('pole',plan.poles),...tag('bench',plan.benches)],160),...nets]){
      const of=kind=>q.items.filter(o=>o.kind===kind),b=new Parts()
      const poles=of('pole').map(p=>({...p,on:on[p.level]??=Object.create(c,{level:{value:p.level}})}))
      q.plan={poles,lamps:[],net:q.net??null,bends:[]}
      fencing(b,net,c,q.plan)
      for(const k of of('rock')){boulder(b,k.x,ground(k.x,-k.d)-.39-.12*k.r,-k.d,k.r,k,beds,ground);yield}
      for(const h of of('hut')){
        h.tag?drawVillageHome(b,h):chalet(b,h.x,h.y,-h.d,ground,h.scale,h.paint||huts[c.m.id])
        if(c.map.id==='firnhallow'&&h.d>=4200&&!h.tag){const home=b.parts.at(-1).userData.home;home.closeVillage=true;home.geometry=()=>firnHome(home,ground)}
        yield
      }
      for(const h of of('bench'))bench(b,h.x,h.y,h.d,PI) // it looks out over the valley
      q.g=group(this.root)
      bake(q,b,this.batchMaterial)
      this.sections.push(q);yield
    }
    this.rocks=plan.rocks
    this.villageHomes=this.sections.flatMap(q=>q.homes.filter(h=>h.kind==='village'))
    if(plan.paths.length)this.villagePaths=put(this.root,villagePathGeometry(c,plan.paths),new T.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))
    if(this.villagePaths)this.villagePaths.castShadow=false
    this.netMesh=netVeil(this.root,net);this.net=this.netMesh.geometry;this.netPlain=this.netMesh.material
    this.signs=new OpenSigns(this.root,c)
    this.marks=marks(this.root,plan.blocks,ground,plan.sea,c)
    this.sea=plan.sea
    this.church=c.map.id==='firnhallow'&&this.marks.find(m=>m.userData.church)
    this.decorDetail=0
  }
  setDecorDetail(tier){
    tier=clamp(tier|0,0,2)
    this.course.decor=tier
    // Where the land ends in the sea, the sky's far valley with its fields and roads would lie in the water.
    const valley=this.sea&&this.root.parent.getObjectByName('Distant valley, roads and hamlets')
    if(valley)valley.visible=false
    if(this.decorDetail===tier)return
    this.decorDetail=tier
    this.signs.setDecorDetail(tier)
    churchTier(this.church,this.course,this.ground,tier)
    if(this.sea)harbourTier(this,tier)
    if(tier){
      this.netMesh.material=this.netDetail??=netMaterial(this.netPlain)
      this.netMesh.geometry=(this.netFine??=netForm(this.sections.map(q=>q.plan),this.course,this.ground)).g
      for(const q of this.sections)if(this.range(q)<60)this.showFractures(q,true)
      return
    }
    if(this.netFine){
      this.netMesh.material=this.netPlain;this.netMesh.geometry=this.net
      this.netFine.g.dispose();this.netDetail.dispose();this.netFine=this.netDetail=null
    }
    for(const q of this.sections)this.dropFractures(q)
    for(const k of ['roughMaterial','shadeMaterial','trimMaterial','homeMaterial','skirtDepth']){this[k]?.dispose();this[k]=null}
  }
  range(q){const {x,d}=this.course.at;return away(q,x,d)}
  rocksNear(q){return this.range(q)<(q.near?55:40)}
  homesNear(q){return q.homes.length>0&&this.range(q)<(q.close?90:70)}
  update(_,flags=true,t=0,quality='high'){
    const {x,d}=this.course.at
    this.lastD=d;this.carved=false
    this.forest.update(t,d,quality)
    this.harbour?.update(x,d)
    const seen=quality==='eco'?420:quality==='ultra'?1500:1000
    this.signs.update(this.course.at,quality==='eco'?seen:4e3)
    for(const m of this.marks){const {center:o,radius}=m.geometry.boundingSphere;m.visible=hypot(o.x-x,o.z+d)-radius<seen||!!m.userData.time;if(m.userData.time)m.userData.time.value=t}
    for(const q of this.sections){
      const far=this.range(q)
      q.g.visible=far<(q.stones.length||q.homes.length?seen:seen*.5)
      if(this.decorDetail&&far<220)this.showFractures(q)
      else if((q.fractured||q.skinned)&&far>300)this.dropFractures(q)
    }
    const village=this.course.plan().paths.length>0&&d>3450
    if(this.villagePaths)this.villagePaths.visible=village
    if(!this.villageAir&&village&&this.decorDetail)this.root.add(this.villageAir=villageEvening(this.course,this.villageHomes))
    if(this.villageAir){this.villageAir.visible=village&&this.decorDetail>0;this.villageAir.material.uniforms.time.value=t;this.villageAir.material.uniforms.bright.value=lamps(this.course)}
    if(!this.evening&&this.decorDetail&&lamps(this.course)>=.9)this.root.add(this.evening=evening(this.course,this.sections.flatMap(q=>q.homes).filter(h=>h.kind!=='village'),[],this.course.lifts))
    if(this.evening){this.evening.visible=this.decorDetail>0;this.evening.userData.reach(d,320);this.evening.material.uniforms.time.value=t}
  }
  dispose(){this.setDecorDetail(0);this.signs?.dispose();this.forest?.dispose();disposeTree(this.root)}
}
for(const k of ['showFractures','rework','furnished','clearRocks','dropFractures'])OpenScenery.prototype[k]=Scenery.prototype[k]
