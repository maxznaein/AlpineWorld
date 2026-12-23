import * as T from 'three'
import {vec,put,group,disposeTree,Parts} from './mesh.js'
import {clamp,smooth,random,makeCourse,mountains,isNewMountain} from './trails.js'
import {levelOf,soloLine} from './identity.js'

const {sin,cos,abs,pow,max,min,hypot,exp,PI}=Math
// A rotatable piste guide. Lengths and meanders come from the ride's
// actual course functions. Separating the lines is deliberate, as on a
// printed piste map. It is not intended for real-world navigation.
// A run's line on the map: its own lane, fanning out from the summit, plus
// its real centre line. The map is seen from the valley, so the rider's right
// is the viewer's left. Bends are drawn larger than life, by the same factor
// for every run of a mountain where it can (so a straight run looks straight
// beside a winding one), and never so large that a line strays more than
// 0.36 of the way to its neighbour's lane. The lanes run from the gentlest on the
// left to the steepest: greens, blues, reds, blacks and the itinerary.
export const fan=t=>1.8+.5*smooth(0,.3,t)
const gap=.66,order=[4,7,0,8,5,9,1,6,10,2,11,3]
export const laneOf=r=>(order.indexOf(r)-(order.length-1)/2)*gap
export function mapLine(course,longest,n=148,boost=4){
  const units=(7.5+2.77*course.distance/longest)/course.length,pts=[]
  // The extended atlas covers more downhill metres in the same diagram.
  // Keep real bends legible; the original individual lane bound still wins.
  let k=boost*units*(isNewMountain(course.mountain)?1.6:1)
  for(let i=1;i<=n;i++){const t=i/n,c=abs(course.center(t*course.length));if(c>1e-6)k=min(k,.36*gap*fan(t)/c)}
  for(let i=0;i<=n;i++){
    const t=i/n
    pts.push({x:laneOf(course.route)*fan(t)-course.center(t*course.length)*k,z:-4.84+t*(7.5+2.77*course.distance/longest)})
  }
  return pts
}
export class Relief{
  constructor(renderer){
    this.renderer=renderer
    this.cam=new T.OrthographicCamera(-6,6,6,-6,.1,66)
    this.scene=new T.Scene()
    this.scene.background=new T.Color(0x193650)
    this.scene.fog=new T.Fog(0x6d8da8,24,46)
    const sun=new T.DirectionalLight('#fff5de',3.2)
    sun.position.set(-3.8,3,1)
    this.scene.add(sun,new T.HemisphereLight(0xb5daff,0x567492,1.54))
    this.spin=0
    this.scale=1
    this.labels=[]
  }
  // What the map's list measures in free ski: the first seven pistes have a line of their own there.
  get solo(){return this.free??=this.courses.map(c=>makeCourse(c.mountain,c.route,c.tuning,'free',null,soloLine))}
  // Shared by the painted guide: use the same seeded relief, without building GPU meshes.
  static heightSampler(rand){
    const phase=rand()*6
    const spurs=[]
    for(let i=0;i<36;i++){
      const x=(rand()-.5)*25,z=rand()*13-8
      spurs.push({x,z,h:rand()*2.7+1.1,a:rand()*2.28+.9})
    }
    const h=(x,z)=>{
      const a=abs(x)
      let val=2.12-.38*z
      let ridge=0
      for(const p of spurs){
        const dist=(x-p.x)**2+(z-p.z)**2*.75
        if(dist<12)ridge=max(ridge,p.h*exp(-dist/p.a))
      }
      const margin=smooth(-2,2,max(a-4.3-.245*z,-z-4.7))
      const rough=abs(sin(x*2.7+z*.75)*.38+sin(z*4+x*.5)*.23+sin(x*8.2+z*2.9)*.13+cos(z*12+x*14)*.06)
      val+=.20*cos(x*2+z*.54+phase)+.19*sin(z*1.62+phase)+.06*cos(x*5.08-z*.32)
      val+=margin*(ridge+sqrt(rough)*1.09+sin(phase+x*.6-z*.3)*.44)
      val+=1.6*exp(-x*x*.39-(z+5.8)**2*.7)
      return max(.1,val)
    }
    const sqrt=Math.sqrt
    return h
  }
  build(n,settings){
    if(this.terrain)this.dispose()
    this.n=n
    const g=this.terrain=group(this.scene)
    this.courses=mountains[n].all.map((_,r)=>makeCourse(n,r,settings[n+'-'+r]))
    const longest=max(...this.courses.map(c=>c.distance))
    const rand=random(this.courses[0].seed+49)
    const h=Relief.heightSampler(rand)
    const geo=new T.PlaneGeometry(82,57,300,220).rotateX(-PI/2)
    const pos=geo.attributes.position, colors=new Float32Array(pos.count*3)
    const off=new T.Color('#6a7f96'),ice=new T.Color('#e3f3ff')
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i),y=h(x,z)
      pos.setY(i,y)
      const slope=hypot(h(x+.11,z)-y,h(x,z+.11)-y)*9
      const rock=smooth(1.25,3.31,slope)*.91
      ice.clone().lerp(off,rock).toArray(colors,i*3)
    }
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    geo.computeVertexNormals()
    const mat=new T.MeshLambertMaterial({vertexColors:true})
    mat.onBeforeCompile=s=>{
      s.vertexShader='varying float level;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlevel=position.y;')
      s.fragmentShader='varying float level;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat contour=abs(fract(level*3.5)-.5); diffuseColor.rgb*=1.-.12*(1.-smoothstep(.0,.09,contour));')
    }
    put(g,geo,mat)
    const lineData=[],spots=[]
    this.lines=[]
    for(const course of this.courses){
      const r=course.route
      const track=mapLine(course,longest).map(({x,z})=>vec(x,h(x,z)+.146,z))
      lineData.push(track)
      const curve=new T.CatmullRomCurve3(track)
      const line=put(g,new T.TubeGeometry(curve,238,.071,8),new T.MeshBasicMaterial({color:levelOf(course.mountain,r).color}))
      const dot=put(g,new T.SphereGeometry(.155,16,12),line.material)
      dot.position.copy(track[148])
      this.lines.push(line)
      // Labels alternate high and low from lane to lane; those that still meet are moved apart (ui.js arrangePins).
      spots.push(track[[52,84,116][order.indexOf(r)%3]].clone())
      const base=track[148]
      const building=new Parts()
      for(let j=0;j<3;j++){
        const dx=base.x+.35*(j-1),dz=base.z+.32+.18*rand(),dy=h(dx,dz)
        building.block('#523d3b',dx,dy+.066,dz,.29,.19,.26)
        for(const side of [-1,1])building.block(j%2?'#b5422b':'#606980',dx+side*.088,dy+.192,dz,.21,.061,.33,0,0,0,-side*.46)
      }
      building.mesh(g,mat)
    }
    this.spots=spots
    const trees=[],len=Math.floor(5100*this.courses[0].m.forest)
    for(let i=0;i<len;i++){
      const x=(rand()-.5)*19,z=rand()*12-3,y=h(x,z)
      if(y>3.32||sin(z*1.64+x*.3)+cos(x*2.56-z*1.62)>.9)continue
      if(lineData.some(track=>{const k=clamp(Math.round((z+4.84)/(track.at(-1).z+4.84)*148),0,148);return Math.abs(track[k].x-x)<.34}))continue
      trees.push({x,z,y:y-.037,size:.098+rand()*.24})
    }
    const stand=new T.InstancedMesh(new T.ConeGeometry(.245,1,6),new T.MeshLambertMaterial({color:'#406672'}),trees.length)
    const dummy=new T.Object3D()
    trees.forEach(({x,y,z,size},i)=>{
      dummy.position.set(x,y+size*.5,z)
      dummy.scale.setScalar(size)
      dummy.updateMatrix()
      stand.setMatrixAt(i,dummy.matrix)
    })
    g.add(stand)
    this.riderLine=new T.MeshBasicMaterial({color:'#d2fc36'})
    this.active=-1
  }
  render(el,route){
    if(!this.terrain||!el)return
    const cam=this.cam,w=this.renderer.domElement.clientWidth,h=this.renderer.domElement.clientHeight
    const rect=el.getBoundingClientRect()
    // Wide enough for twelve lanes and their labels (14 when there were seven).
    const s=17/Math.max(.1,Math.min(rect.width,rect.height)) / this.scale
    cam.left=-(rect.left+rect.width*.5)*s
    cam.right=cam.left+w*s
    cam.top=(rect.top+rect.height*.5)*s
    cam.bottom=cam.top-h*s
    cam.position.set(18*sin(this.spin),18,18*cos(this.spin))
    cam.lookAt(0,2.25,0)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    if(this.active!==route){
      this.active=route
      if(this.halo){
        this.halo.geometry.dispose()
        this.halo.removeFromParent()
      }
      this.halo=put(this.terrain,new T.TubeGeometry(this.lines[route].geometry.parameters.path,228,.115,8),this.riderLine)
      this.halo.position.y=-.079
    }
    this.spots.forEach((spot,i)=>{
      const pt=spot.clone().project(cam)
      const node=el.querySelector('[data-pin="'+i+'"]')
      if(node)node.style.transform='translate(-50%,-50%) translate('+((pt.x+1)*w*.5-rect.left)+'px,'+((1-pt.y)*h*.5-rect.top)+'px)'
    })
    this.renderer.render(this.scene,cam)
  }
  dispose(){if(this.terrain)disposeTree(this.terrain);this.terrain=null;this.halo=null}
}
