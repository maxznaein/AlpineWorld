// The last pass over the picture on Ultra and High: shade where surfaces meet, the smear of speed,
// and a film's colours. The scene is drawn off the screen first, in just the colours it has on the
// screen, so no other shader knows of it.
import * as T from 'three'
const {min}=Math
// How much of the way since the last frame an open shutter sees: 1/110 s, whatever the frame rate.
export const shutter=dt=>dt>0?min(1,.0091/dt):0
const quad=(uniforms,fragmentShader)=>{
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader}))
  mesh.frustumCulled=false
  return new T.Scene().add(mesh)
}
export class Film{
  constructor(renderer){
    this.renderer=renderer;this.flat=new T.Camera();this.size=new T.Vector2()
    const full=this.full=new T.WebGLRenderTarget(1,1,{samples:4,stencilBuffer:true,colorSpace:T.SRGBColorSpace,internalFormat:'RGBA8',generateMipmaps:false})
    // As three.js marks a headset's picture: its shaders then write what they write to the screen.
    full.isXRRenderTarget=true
    full.depthTexture=new T.DepthTexture(1,1,T.UnsignedInt248Type,undefined,undefined,undefined,undefined,undefined,undefined,T.DepthStencilFormat)
    this.half=new T.WebGLRenderTarget(1,1,{depthBuffer:false,generateMipmaps:false})
    const depth={value:full.depthTexture},pixel={value:new T.Vector2()},nf={value:new T.Vector2()}
    this.near={depth,pixel,nf,lens:{value:1}}
    this.last={tex:{value:full.texture},shade:{value:this.half.texture},depth,pixel,nf,open:{value:0},back:{value:new T.Matrix4()},still:{value:new T.Vector4()},reach:{value:1},linear:{value:0}}
    // Depth in the buffer runs as one over the distance, and on a plane that is a straight line across the
    // screen: two points either side of a third are together as near as it is, unless the ground is hollow there.
    this.shading=quad(this.near,`varying vec2 v;uniform sampler2D depth;uniform vec2 pixel,nf;uniform float lens;
      float w(vec2 p){return (nf.y-texture2D(depth,p).r*(nf.y-nf.x))/(nf.x*nf.y);}
      void main(){
        // Both points a whole number of dots away, or on a slope one is nearer than the other for nothing.
        vec2 c=(floor(v/pixel)+.5)*pixel;float w0=w(c),z=1./w0,dark=0.;
        if(z<90.){
          vec2 cell=mod(gl_FragCoord.xy,4.);float turn=(cell.x+4.*mod(cell.x*2.+cell.y,4.))/16.;
          for(int i=0;i<6;i++){
            float k=(float(i)+fract(turn*7.+.5))/6.,a=(float(i)+turn)*2.39996;
            vec2 o=vec2(cos(a),sin(a))*max(min(.62*lens*w0*(.12+.88*k),.11),1.6*pixel.y)*vec2(pixel.x/pixel.y,1.);o=floor(o/pixel+.5)*pixel;
            // Past the border there is nothing to read.
            vec2 e=abs(c-.5)+abs(o);if(max(e.x,e.y)>.5)continue;
            float p=(w(c+o)/w0-1.)*z,q=(w(c-o)/w0-1.)*z,near=max(p,q);
            // Something far in front is not a wall beside it.
            dark+=clamp((p+q)*2.2-.03-.003*z,0.,1.)*(1.-smoothstep(.5,1.5,near));
          }
        }
        gl_FragColor=vec4(vec3(1.-dark/6.*(1.-smoothstep(35.,90.,z))),1.);
      }`)
    this.finishing=quad(this.last,`varying vec2 v;uniform sampler2D tex,shade,depth;uniform vec2 pixel,nf;uniform float open,reach,linear;uniform mat4 back;uniform vec4 still;
      float w(float d){return (nf.y-d*(nf.y-nf.x))/(nf.x*nf.y);}
      void main(){
        float d=texture2D(depth,v).r,grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 col=texture2D(tex,v).rgb;
        if(open>0.){
          // Where this spot was a frame ago. The rider keeps their place in the picture and stays sharp.
          vec4 was=back*vec4(vec3(v,d)*2.-1.,1.);
          vec2 way=((was.xy/was.w)*.5+.5-v)*open;
          float z=1./w(d),far=length(way*vec2(pixel.y/pixel.x,1.));
          // A camera that goes with the skier keeps the snow ahead crisp: the streaks belong to the sides.
          way*=.22+.40*smoothstep(.20,.50,abs(v.x-.5));
          way*=min(1.,.03/max(far,1e-5))*smoothstep(reach,reach*1.5,length(vec3((v-still.xy)*vec2(pixel.y/pixel.x,1.)*z*still.w,z-still.z)));
          if(far>pixel.y){
            float sum=1.;
            for(int i=0;i<7;i++){
              vec2 p=clamp(v+way*((float(i)+grain)/7.-.5),0.,1.);
              float k=step(z-1.2-.1*z,1./w(texture2D(depth,p).r));
              col+=k*texture2D(tex,p).rgb;sum+=k;
            }
            col/=sum;
          }
        }
        // The shade is worked out at half the size in a pattern of four by four: four reads between its dots weigh all sixteen the same.
        vec2 mid=floor(v/pixel*.5+.5)*2.*pixel;
        float dim=.25*(texture2D(shade,mid+pixel*2.).r+texture2D(shade,mid+pixel*vec2(-2.,2.)).r+texture2D(shade,mid+pixel*vec2(2.,-2.)).r+texture2D(shade,mid-pixel*2.).r);
        col*=mix(vec3(.40,.47,.60),vec3(1.),dim);
        // Film: a little more bite in the middle tones, cool shadows, warm lights, corners a touch darker.
        float lum=dot(col,vec3(.299,.587,.114));
        col=mix(vec3(lum),col,1.07);
        col=mix(col,col*col*(3.-2.*col),.20);
        col*=mix(vec3(.965,.99,1.035),vec3(1.012,1.,.982),smoothstep(.1,.85,lum));
        col*=1.-.30*pow(length((v-.5)*vec2(1.,.9)),2.6)*1.6;
        gl_FragColor=vec4(col+(grain-.5)/255.,1.);
        if(linear>.5)gl_FragColor=sRGBTransferEOTF(gl_FragColor);
      }`)
    this.was=new T.Matrix4();this.now=new T.Matrix4();this.at=new T.Vector3();this.spot=new T.Vector3();this.had=false;this.way=new T.Quaternion();this.turn=new T.Quaternion();this.zoom=0
  }
  // `dt` is the time since the last picture, 0 for a photograph; `rider` where the skier is, `eyes` if this is
  // what they see. `target`: a picture to draw on, of its own colour space, in place of the screen.
  render(scene,cam,dt=0,rider=null,eyes=false,target=null){
    const r=this.renderer,{near,last,size,now}=this
    r.getDrawingBufferSize(size)
    if(this.full.width!==size.x||this.full.height!==size.y){this.full.setSize(size.x,size.y);this.half.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2))}
    near.pixel.value.set(1/size.x,1/size.y);near.nf.value.set(cam.near,cam.far);near.lens.value=cam.projectionMatrix.elements[5]/2
    try{
      r.setRenderTarget(this.full);r.render(scene,cam)
      cam.updateMatrixWorld();now.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
      // A cut to another view is not speed: too far, too sharp a turn or another lens for one frame.
      const turned=this.way.angleTo(cam.getWorldQuaternion(this.turn)),lens=near.lens.value,cut=turned>.25||Math.abs(lens/(this.zoom||lens)-1)>.08
      this.way.copy(this.turn);this.zoom=lens
      const jump=this.spot.setFromMatrixPosition(cam.matrixWorld).distanceTo(this.at);this.at.copy(this.spot)
      last.open.value=this.had&&dt>0&&jump<4&&!cut?shutter(dt):0
      last.back.value.copy(now).invert().premultiply(this.was);this.was.copy(now);this.had=dt>0
      last.reach.value=eyes?2.2:1.35;last.linear.value=target?1:0
      if(eyes)last.still.value.set(.5,.5,0,1/lens)
      else if(rider){
        const p=this.spot.copy(rider);p.y+=.9;const z=-p.applyMatrix4(cam.matrixWorldInverse).z;p.applyMatrix4(cam.projectionMatrix)
        last.still.value.set(p.x*.5+.5,p.y*.5+.5,z,1/near.lens.value)
      }else last.still.value.set(.5,.5,-1e4,1)
      r.setRenderTarget(this.half);r.render(this.shading,this.flat)
      r.setRenderTarget(target);r.render(this.finishing,this.flat)
    }finally{r.setRenderTarget(null)}
  }
  dispose(){
    this.full.depthTexture.dispose();this.full.dispose();this.half.dispose()
    for(const s of [this.shading,this.finishing]){s.children[0].geometry.dispose();s.children[0].material.dispose()}
  }
}
