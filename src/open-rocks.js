// The plain boulders: every rock on Medium and Eco, and those further off on High and Ultra, where
// rock-forms.js breaks the near ones up. Four stones from art/open-rocks.py, turned, stretched and snowed on in turn.
import * as T from 'three'
import {clamp,smooth} from './trails.js'
import {ROCKS} from './open-rocks-mesh.js'
const snow='#edf3ff'
const read=(k,Kind)=>new Kind(Uint8Array.from(atob(ROCKS[k]),q=>q.charCodeAt(0)).buffer)
let stock=null
function part(k){
  stock??={position:Float32Array.from(read('position',Int16Array),v=>v*ROCKS.step),normal:Float32Array.from(read('normal',Int8Array),v=>v/127),shade:read('shade',Uint8Array)}
  const [from,n]=ROCKS.parts[k],g=new T.BufferGeometry()
  for(const k of ['position','normal'])g.setAttribute(k,new T.BufferAttribute(stock[k].slice(3*from,3*(from+n)),3))
  return {g,shade:stock.shade.subarray(from,from+n)}
}
// `i` picks one of the four; the small ones have fewer faces.
const stone=(i,small)=>part(2*(i%4)+small)
// A group of broken glacier ice, one of three: blue where little light gets in, snow on what is level.
export function icefall(i,wide,tall,deep){
  const {g,shade}=part(ROCKS.ice+i%(ROCKS.parts.length-ROCKS.ice)),white=new T.Color(snow),dark=new T.Color('#2f7fae'),pale=new T.Color('#e0ebf0'),old=new T.Color('#b3bdbd'),c=new T.Color(),col=new Float32Array(3*shade.length)
  g.scale(wide,tall,deep)
  for(let v=0;v<shade.length;v++){
    // Each year's layer a little greyer or whiter than the next, as it lies in the glacier.
    const dim=shade[v]/255,year=.5+.5*Math.sin(9*g.attributes.position.getY(v)/tall*2.4+i)*Math.sin(5.3*g.attributes.position.getY(v)/tall*2.4)
    c.copy(dark).lerp(pale,smooth(.1,.62,dim)).lerp(old,.6*year*dim).lerp(white,smooth(.3,.65,g.attributes.normal.getY(v))*clamp(dim*1.5)).toArray(col,3*v)
  }
  g.setAttribute('color',new T.BufferAttribute(col,3))
  return g
}
// Its place, size and marks are what collisions and the broken rocks go by. `ground` is the snow; beside a piste the `wind` leaves
// a drift behind the bigger ones.
export function boulder(b,x,y,z,r,{shape,axis,tone,tall=1},beds,ground,wind){
  const h=(.53+.48*shape)*tall,w=.79+.38*tone,l=1.03+.51*(1-shape),white=new T.Color(snow),c=new T.Color()
  const lay=(i,at,size,scale,turn,tilt)=>{
    const {g,shade}=stone(i,+(size<1.6)),stoneColor=new T.Color(beds[0]).lerp(new T.Color(beds[1]),.25+.5*tone).lerp(new T.Color('#6b727b'),.3)
    g.scale(size*scale[0],size*scale[1],size*scale[2]).rotateX(tilt).rotateY(turn)
    const home=ground(at[0],at[2])-at[1],p=g.attributes.position,n=g.attributes.normal,col=new Float32Array(3*p.count)
    for(let v=0;v<p.count;v++){
      const up=n.getY(v),snowAt=ground(at[0]+p.getX(v),at[2]+p.getZ(v))-at[1],dim=shade[v]/255
      // On a steep slope the downhill side would hang in the air: the lower the stone, the more it leans with the ground, and its foot goes into the snow.
      p.setY(v,p.getY(v)+Math.min(0,snowAt-home)*(1-smooth(-.35*size,.6*size,p.getY(v))))
      const deep=p.getY(v)<-.12*size&&p.getY(v)>snowAt-.15,above=p.getY(v)-snowAt
      if(deep)p.setY(v,snowAt-.15)
      // Snow lies where the stone looks up, and is blown against its foot.
      const cover=Math.max(smooth(.5,.82,up)*clamp(dim*1.5),.85*(1-smooth(.02,.3,above))*(deep?0:1))
      // Beds of the mountain's own stone, darker and paler by turns and dipping a little, with stains across them.
      const bed=Math.sin(5.1*(p.getY(v)+.22*p.getX(v))+7*tone),stain=Math.sin(2.3*p.getX(v)+3.7*p.getZ(v)+9*shape)
      c.copy(stoneColor).multiplyScalar((.36+.6*dim)*(1+.2*bed+.13*stain)).lerp(white,cover).toArray(col,3*v)
    }
    g.setAttribute('color',new T.BufferAttribute(col,3))
    g.userData.stone={x:at[0],y:at[1],z:at[2],r:size,scale,tilt,axis:turn}
    b.add(g,null,...at)
  }
  const kind=Math.floor(shape*97)
  lay(kind,[x,y,z],r,[w,h,l],axis,.19*(shape-.5))
  if(tone>.54)lay(kind+1,[x-.52*r,y+.07*r,z+.87*r],.5*r,[1,.86,1.32],axis+.75,0)
  // Snow does not lie on a wall: no drift where the ground falls away behind the stone or beside it.
  const steep=(dx,dz)=>Math.abs(ground(x+dx*r*2,z+dz*r*2)-ground(x,z))>1.5*r
  if(wind&&r>1.1&&!steep(wind.dx,wind.dz)&&!steep(wind.dz,-wind.dx)&&!steep(-wind.dz,wind.dx)){
    // The drift in its lee: high against the stone, running out to nothing downwind, lying on the slope all round.
    const tail=new T.SphereGeometry(1,9,4,0,2*Math.PI,0,Math.PI/2),p=tail.attributes.position,X=x+wind.dx*r*.85,Z=z+wind.dz*r*.85
    for(let v=0;v<p.count;v++){
      const a=p.getZ(v),thin=.5-.5*a,across=p.getX(v)*r*.8*w*(.25+.75*Math.sqrt(thin)),along=a*r*1.35
      const gx=across*wind.dz+along*wind.dx,gz=along*wind.dz-across*wind.dx
      p.setXYZ(v,gx,ground(X+gx,Z+gz)-.08+p.getY(v)*r*.5*h*thin**1.4,gz)
    }
    // Lit almost as the slope it lies on, or it stands out as a white cap.
    const n=tail.attributes.normal,up=[ground(X-.6,Z)-ground(X+.6,Z),1.2,ground(X,Z-.6)-ground(X,Z+.6)]
    for(let v=0;v<n.count;v++){const a=n.getZ(v),q=n.getX(v),m=[up[0]+.45*(q*wind.dz+a*wind.dx),up[1],up[2]+.45*(a*wind.dz-q*wind.dx)],l=Math.hypot(...m);n.setXYZ(v,m[0]/l,m[1]/l,m[2]/l)}
    tail.userData.stone={lid:true}
    b.add(tail,'#dfe7f0',X,0,Z)
  }
}
