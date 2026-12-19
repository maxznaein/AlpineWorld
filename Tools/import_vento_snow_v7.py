"""Run after import_vento_scanned.py, then reapply apply_vento_sparkle_v1.py."""
import math
from pathlib import Path
import unreal as u

# Terrain controls. Angles are measured from horizontal.
SNOW_DEG = 35.0         # Above the measured piste normals
BARE_ROCK_DEG = 55.0    # Slope alone is enough here
PAINTED_WALL_DEG = 44.0 # Lower decile of the reshaped mountain walls
ROCK_RED = (.32, .90)   # Partial range paint through to the v4 wall minimum
EDGE_NOISE = 0.22       # Fraction of the ramp at its midpoint
EDGE_SCALES_M = (38, 115)
BED_SCALE_M = (17., 4.)     # Horizontal and vertical metres per mip-7 texel
BED_WARP_M = 6.
BED_FADE_M = (150., 650.)
LEDGE_SNOW = 0.32
LEDGE_END_DEG = 63.0
ROCK_GAIN = 0.34        # Linear multiplier after lifting the source's dark tail
ROCK_LIFT = (.51, .43, .37)
STREAK_DEPTH = 0.38     # Maximum fractional darkening
STRATA_MEAN = .94           # Midpoint of the old 0.88-1.00 sunlit tint
STRATA_DEPTH = .06          # Peak-to-peak, close only
FLUTE_SCALE_M = (23., 130.)
FLUTE_WARP_M = 8.5
FLUTE_FILL = (.32, 1.32)
ROCK_BOUNCE = (285., 180., 75.)  # Warm reflected light at the current daylight exposure
SUN_DOT = (0., .30)              # Fade the approximation out on sun-facing rock

# Camera range in metres, then wind crust, clumps and crystal strengths.
DETAIL = ((3, .28, .62, .38), (8, .31, .42, .12), (20, .28, .16, 0),
          (45, .16, 0, 0), (90, .06, 0, 0), (160, 0, 0, 0))
CRUST_TILE_M = 4.0      # Wind tongues up to 95 cm, 156 cm on the rotated pass
WIND_ROTATION = 67.0
WIND_FREQUENCY = .61
FRESH = (.79, .825, .86)
PACKED = (.70, .735, .79)
MACRO_GAIN = .028
SCATTER = (12., 32., 65.)  # Additive sky approximation at 40 klux / bias -12.35
PACKED_ROUGHNESS = .59
PACKED_RELIEF = .38
PRINT_STRENGTH = .68
TRACK_SIZE_CM = {'BootTrack': (128., 256.), 'SkiTrackPair_B': (256., 1024.)}

root = '/Game/AlpineWorld'
mats = root + '/Materials/Vento'

src = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())) / 'SourceArt/Vento/SnowV4'
lib = u.EditorAssetLibrary
mel = u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
textures = {}
periods = dict(Powder=6.0, Piste=5.12, Rock=8)
level = root+'/Mountains/Vento/Suncrest/L_Suncrest'

def require(value, message):
    if not value:
        raise RuntimeError(message)
    return value

def setprops(obj, **kw):
    for k,v in kw.items():
        obj.set_editor_property(k,v)
    return obj

def save(obj):
    require(lib.save_loaded_asset(obj, False), 'Save failed '+obj.get_path_name())


def record(key, old, new):
    u.log(f'VENTO_SNOW_V7 {key} old={old} new={new}')


def ingest(key,role,path):
    dest = root+'/Textures/Vento/SnowV6'
    task=setprops(u.AssetImportTask(),filename=str(path),destination_path=dest,
                  destination_name=path.stem,automated=True,replace_existing=True,save=False)
    tools.import_asset_tasks([task])
    items=task.get_objects()

    tex=require(next((x for x in items if isinstance(x,u.Texture2D)),None),str(path))
    mode={'BaseColor':'TC_DEFAULT','Normal':'TC_NORMALMAP'}.get(role,'TC_MASKS')
    settings=dict(compression_settings=getattr(u.TextureCompressionSettings,mode),
                  srgb=role=='BaseColor',flip_green_channel=False)
    if key in TRACK_SIZE_CM and role=='BaseColor':
        settings['compression_no_alpha']=False
    if key=='Rock' and role=='AO':
        # Keep the fixed macro mip stable when the camera leaves the cliff.
        settings['never_stream']=True
    for name,value in settings.items():
        old=tex.get_editor_property(name)
        setprops(tex,**{name:value})
        actual=tex.get_editor_property(name)
        record(tex.get_name()+'.'+name,old,actual)
        require(actual==value,tex.get_name()+'.'+name)
    save(tex)
    textures[key,role]=tex

def asset(directory,name,cls,factory):
    path=directory+'/'+name
    obj=u.load_asset(path) if lib.does_asset_exist(path) else tools.create_asset(name,directory,cls,factory())
    require(isinstance(obj,cls),'Wrong or missing asset '+path)
    return obj

def material(directory,name):
    global mat, serial, previous
    mat=asset(directory,name,u.Material,u.MaterialFactoryNew)
    previous={}
    for prop in ('BASE_COLOR','NORMAL','ROUGHNESS','AMBIENT_OCCLUSION','EMISSIVE_COLOR','SPECULAR'):
        old=mel.get_material_property_input_node(mat,getattr(u.MaterialProperty,'MP_'+prop))
        previous[prop]=old.get_name() if old else 'default'
        if name=='M_VentoTerrain' and prop=='EMISSIVE_COLOR':
            previous['rock']=(old.get_editor_property('desc') or 'untagged') if old else 'default'
    mel.delete_all_material_expressions(mat)
    serial=0
    return mat

def normal_space(m,tangent):
    old=m.get_editor_property('tangent_space_normal')
    setprops(m,tangent_space_normal=tangent)
    actual=m.get_editor_property('tangent_space_normal')
    record(m.get_name()+'.tangent_space_normal',old,actual)
    require(actual==tangent,'Normal space '+m.get_name())

def wire(source,node,pin):
    a,out=source if isinstance(source,tuple) else (source,'')
    names=mel.get_material_expression_input_names(node)
    if names and (not pin or (pin=='UVs' and pin not in names)):
        pin=names[0]
    require(mel.connect_material_expressions(a,out,node,pin), f'{a.get_name()}.{out} -> {node.get_name()}.{pin}')

def node(kind,links=None,**attrs):
    global serial
    serial+=1
    obj=mel.create_material_expression(mat,getattr(u,'MaterialExpression'+kind),-3600+260*((serial-1)%13),240*((serial-1)//13))
    setprops(require(obj,'Create '+kind),**attrs)
    for pin,source in (links or {}).items(): wire(source,obj,pin)
    return obj

def output(name,value):
    prop=getattr(u.MaterialProperty,'MP_'+name)
    require(mel.connect_material_property(value,'',prop),name)
    require(mel.get_material_property_input_node(mat,prop)==value,'Readback '+name)
    record(mat.get_name()+'.'+name,previous[name],value.get_name())


def finish():
    # NullRHI has no renderer. The editor compiles saved graphs on load.
    save(mat)

def mul(a,b):return node('Multiply',dict(A=a,B=b))
def add(a,b):return node('Add',dict(A=a,B=b))
def mix(a,b,f):return node('LinearInterpolate',dict(A=a,B=b,Alpha=f))
def num(v):return node('Constant',r=float(v))
def vec(*v):return node('Constant3Vector',constant=u.LinearColor(*v,1))
def mask(a,axes):
    return node('ComponentMask',{'':a},r='x' in axes,g='y' in axes,b='z' in axes,a='w' in axes)

def sample(key,role,uv,mip=None):
    mode={'Normal':'NORMAL','BaseColor':'COLOR'}.get(role,'MASKS')
    opts=dict(texture=textures[key,role],sampler_type=getattr(u.MaterialSamplerType,'SAMPLERTYPE_'+mode),
              sampler_source=u.SamplerSourceMode.SSM_WRAP_WORLD_GROUP_SETTINGS)
    if mip is not None:
        opts.update(mip_value_mode=u.TextureMipValueMode.TMVM_MIP_LEVEL,const_mip_value=mip)
    return node('TextureSample',{'UVs':uv},**opts)


def blue_fill(amount):
    # Small additive scatter approximation, most visible out of direct light.
    output('EMISSIVE_COLOR',mul(amount,vec(.003,.009,.022)))


def surface(key):
    m=material(mats,'M_Vento'+key+'V2')
    normal_space(m,True)
    uv=node('TextureCoordinate')
    if key=='Piste':
        # V already decreases downhill. Preserve the mesh tangent basis.
        coords=mul(uv,node('Constant2Vector',r=23.4/5.12,g=1020/5.12))   # groomed tile = 5.12 m, 8 cm pitch
        distance=node('Abs',{'':add(mask(uv,'x'),num(-.5))})
        edge=node('Saturate',{'':mul(add(distance,num(-.425)),num(1/.075))})
    else:
        coords=mul(uv,num(1/8))  # standalone powder assumes metre UVs
    for prop,role in [('BASE_COLOR','BaseColor'),('NORMAL','Normal'),('ROUGHNESS','Roughness')]:
        value=sample(key,role,coords)
        if key=='Piste':
            value=mix(value,sample('Powder',role,coords),edge)
        if prop=='NORMAL':
            value=node('Normalize',{'':mul(value,vec(1.45,1.45,1))})
        elif prop=='ROUGHNESS':
            value=mask(value,'x')
        output(prop,value)
    blue_fill(num(1))
    finish()
    return m


def saturate(value):
    return node('Saturate',{'':value})


def ramp(value,lo,hi):
    return saturate(mul(add(value,num(-lo)),num(1/(hi-lo))))


def smooth(t):
    return mul(mul(t,t),add(num(3),mul(t,num(-2))))


def macro_ao(uv):
    # 2048 >> 7 = 16 texels per tile. Sample the low frequencies even up close.
    return (sample('Rock','AO',uv,mip=7),'R')


def edge_noise(pos,scale_m,u_axis,v_axis):
    # Two oblique world projections keep the field continuous across mesh edges.
    scaled=mul(pos,num(.01/(16*scale_m)))
    uv=node('AppendVector',dict(A=node('DotProduct',dict(A=scaled,B=vec(*u_axis))),
                                B=node('DotProduct',dict(A=scaled,B=vec(*v_axis)))))
    # Mip 7 mean .75, sigma .12. Centre and bound the offset to [-1,1].
    return add(mul(ramp(macro_ao(uv),.55,.95),num(2)),num(-1))


def wall_ao(pos,yz_weight,scale_m):
    across,up=scale_m
    wall=mul(pos,vec(.01/(16*across),.01/(16*across),-.01/(16*up)))
    return mix(macro_ao(mask(wall,'xz')),macro_ao(mask(wall,'yz')),yz_weight)


def rock_cover(pos,normal,vc,yz_weight):
    small=edge_noise(pos,EDGE_SCALES_M[0],(.8,.6,0),(-.36,.48,.8))
    large=edge_noise(pos,EDGE_SCALES_M[1],(-.6,.8,0),(.64,.48,-.6))
    noise=mix(small,large,num(.55))
    nz=node('Abs',{'':mask(normal,'z')})
    snow_z=math.cos(math.radians(SNOW_DEG))
    wall_z=math.cos(math.radians(PAINTED_WALL_DEG))
    slope=ramp(nz,snow_z,math.cos(math.radians(BARE_ROCK_DEG)))
    # Red restores averaged cliff edges but cannot expose a flat shelf.
    paint=smooth(ramp((vc,'R'),*ROCK_RED))
    wall=mul(paint,smooth(ramp(nz,snow_z,wall_z)))
    base=mix(slope,num(1),wall)
    # Only perturb the transition. Bare rock stays bare even at tower range.
    envelope=mul(base,add(num(1),mul(base,num(-1))))
    offset=mul(noise,num(4*EDGE_NOISE))
    cover=smooth(saturate(add(base,mul(envelope,offset))))

    # Short, irregular shelves. Warp the sample height to break up contours
    # that would otherwise run across neighbouring faces.
    warped=add(pos,mul(noise,vec(0,0,100*BED_WARP_M)))
    bed=ramp(wall_ao(warped,yz_weight,BED_SCALE_M),.55,.95)
    distance=mul(node('Distance',dict(A=pos,B=node('CameraPositionWS'))),num(.01))
    near=smooth(ramp(distance,*reversed(BED_FADE_M)))
    ledge=mul(mul(smooth(ramp(bed,.62,.91)),smooth(ramp(small,-.35,.55))),near)
    # Fade out ledge snow as the shoulder becomes a vertical wall.
    support=smooth(ramp(nz,math.cos(math.radians(LEDGE_END_DEG)),wall_z))
    rockf=mul(cover,mix(num(1),num(1-LEDGE_SNOW),mul(ledge,support)))
    # A boundary triangle can interpolate a steeper off-piste normal into blue.
    rockf=mul(rockf,smooth(ramp((vc,'B'),.02,0.)))
    # Fade only the fine tint and deposits. Keep the full cliff silhouette.
    strata=mix(num(STRATA_MEAN-STRATA_DEPTH/2),num(STRATA_MEAN+STRATA_DEPTH/2),
               mix(num(.5),bed,near))
    return rockf,noise,strata


def rock_fill(pos,normal,yz_weight,runoff,noise):
    # The geometric normal is stable across normal-map mips. This estimates
    # backlighting, not cast shadows. Match sparkle's atmosphere sun index.
    sun=node('SkyAtmosphereLightDirection',light_index=0)
    shade=smooth(ramp(dot(normal,sun),*reversed(SUN_DOT)))
    # Broad channels wander across the original, narrower vertical streaks.
    warped=add(pos,mul(noise,vec(100*FLUTE_WARP_M,-100*FLUTE_WARP_M,0)))
    wide=wall_ao(warped,yz_weight,FLUTE_SCALE_M)
    flutes=smooth(ramp(mix(runoff,wide,num(.6)),.60,.87))
    strength=mix(num(FLUTE_FILL[0]),num(FLUTE_FILL[1]),flutes)
    return mul(vec(*ROCK_BOUNCE),mul(shade,strength))


def projection_weights(normal):
    weights=mul(normal,normal)
    weights=mul(weights,weights)
    total=node('DotProduct',dict(A=weights,B=vec(1,1,1)))
    return node('Divide',dict(A=weights,B=total))


def dot(a,b):
    return node('DotProduct',dict(A=a,B=b))


def detail_strengths(pos):
    distance=mul(node('Distance',dict(A=pos,B=node('CameraPositionWS'))),num(.01))
    strengths=vec(*DETAIL[0][1:])
    for low,high in zip(DETAIL,DETAIL[1:]):
        strengths=mix(strengths,vec(*high[1:]),ramp(distance,low[0],high[0]))
    return [mask(strengths,c) for c in 'xyz']


def projected_detail(tex, strength, across, up):
    # NormalGL green points toward the top of the image (decreasing V).
    # BC5 reconstruction can give zero Z on sharp edges. Keep the vector
    # nonzero even when this layer has completely faded out.
    z=node('Max',dict(A=(tex,'B'),B=num(.01)))
    scaled=node('AppendVector',dict(A=mul(mask(tex,'xy'),strength),B=z))
    detail=node('Normalize',{'':scaled})
    return add(mul(mask(detail,'x'),across),mul(mask(detail,'y'),up))


def snow_layers(pos,weights):
    crust,granules,grain=detail_strengths(pos)
    angle=math.radians(WIND_ROTATION)
    c,s=math.cos(angle),math.sin(angle)
    sums={}
    for axis,t,b in [('x',(0,1,0),(0,0,1)), ('y',(1,0,0),(0,0,1)), ('z',(1,0,0),(0,-1,0))]:
        w=mask(weights,axis)
        across,up=vec(*t),vec(*b)
        uv=node('AppendVector',dict(A=dot(pos,across),B=mul(dot(pos,up),num(-1))))
        powder_uv=mul(uv,num(.01/periods['Powder']))
        color=sample('Powder','BaseColor',powder_uv)
        rough=(sample('Powder','Roughness',powder_uv),'R')
        clumps=projected_detail(sample('Powder','Normal',powder_uv),granules,across,up)
        micro=projected_detail(sample('PowderMicro','Normal',mul(uv,num(.01/.5))),grain,across,up)

        # Rotate the projection and its slope basis together.
        wind=sample('CrustWind','Normal',mul(uv,num(.01/CRUST_TILE_M)))
        t2=vec(*(c*x-s*y for x,y in zip(t,b)))
        b2=vec(*(s*x+c*y for x,y in zip(t,b)))
        rotated=node('AppendVector',dict(A=dot(pos,t2),B=mul(dot(pos,b2),num(-1))))
        crosswind=sample('CrustWind','Normal',mul(rotated,num(.01*WIND_FREQUENCY/CRUST_TILE_M)))
        shell=mix(projected_detail(wind,crust,across,up),projected_detail(crosswind,crust,t2,b2),num(.38))
        slope=add(shell,add(clumps,micro))
        for prop,value in [('color',color),('slope',slope),('rough',rough)]:
            part=mul(value,w)
            sums[prop]=add(sums[prop],part) if prop in sums else part
    return sums['color'],sums['slope'],sums['rough']


def traffic_routes(actors):
    bases=[a for a in actors if a.get_actor_label().endswith('BaseStation')]
    huts=[a for a in actors if a.get_actor_label().startswith('Vento_Chalet_')]
    require(len(bases)==1 and huts,'Expected one BaseStation and Vento_Chalet_* actors')
    station=bases[0].get_actor_location()
    def offset(p,x,y):
        require(math.isfinite(p.x) and math.isfinite(p.y),'Invalid snow anchor')
        return (p.x+x,p.y+y)
    def front(x,y):
        return offset(station,x,y)
    # Depot to plaza, map board to turnstiles and two individual ski arrivals.
    # Each tuple holds the texture, start, end and outer packed half-width (cm).
    routes=[
        ('BootTrack',front(-3350,-2980),front(2320,-2050),620),
        ('BootTrack',front(-1370,-3510),front(-110,-1530),410),
        ('SkiTrackPair_B',front(-2280,-3430),front(-1400,-2906),320),
        ('SkiTrackPair_B',front(-710,-2360),front(-1500,-3011),310),
    ]
    # Follow the west-facing chalet fronts and branch toward each door.
    doors=sorted((a.get_actor_location() for a in huts),key=lambda p:p.y)
    walk_x=min(p.x for p in doors)-1050
    routes.append(('BootTrack',(walk_x,doors[0].y-900),(walk_x,doors[-1].y+900),385))
    for p in doors:
        routes.append(('BootTrack',(walk_x,p.y-175),offset(p,-480,0),245))
    u.log(f'VENTO_SNOW_V7 station={station} chalets={doors} routes={routes}')
    return routes


def traffic_code(routes):
    # Bake actor-relative routes into the material. Reject the whole network
    # before sampling any decals on the rest of the mountain.
    lanes=[]
    sizes=[]
    boots=[]
    bounds=[]
    for key,(x,y),(ex,ey),radius in routes:
        width,period=TRACK_SIZE_CM[key]
        length=math.hypot(ex-x,ey-y)
        require(math.isfinite(length) and length>130,'Invalid snow path')
        lanes.append(f'float4({x:.4f},{y:.4f},{(ex-x)/length:.9f},{(ey-y)/length:.9f})')
        sizes.append(f'float4({length:.4f},{radius},{width},{period})')
        boots.append('true' if key=='BootTrack' else 'false')
        bounds.extend([(x,y),(ex,ey)])
    margin=max(r[3] for r in routes)*1.2
    xs,ys=zip(*bounds)
    return f"""
float2 p = PosCm.xy;
float2 dx = ddx(p), dy = ddy(p);
float flat = smoothstep(.84, .97, NormalZ);
[branch] if (flat <= 0 || any(p < float2({min(xs)-margin}, {min(ys)-margin})) ||
                         any(p > float2({max(xs)+margin}, {max(ys)+margin}))) return 0;
const float4 lanes[] = {{ {', '.join(lanes)} }};
const float4 sizes[] = {{ {', '.join(sizes)} }};
const bool walking[] = {{ {', '.join(boots)} }};
float2 relief = 0;
float compaction = 0, cut = 0;
[unroll] for (int i = 0; i < {len(lanes)}; ++i)
{{
    float2 fwd = lanes[i].zw, side = float2(fwd.y,-fwd.x);
    float2 delta = p - lanes[i].xy;
    float along = dot(delta,fwd), across = dot(delta,side);
    float len = sizes[i].x, radius = sizes[i].y;
    float2 tile = sizes[i].zw;
    float past = along - clamp(along,0,len);
    float edge = length(float2(across,past)) + Variation * radius * .14;
    compaction = max(compaction, 1 - smoothstep(.18*radius,radius,edge));

    // Ease the footsteps from side to side. Apply the same local change of
    // direction to the texture gradients and the normal map basis.
    if (walking[i] && abs(across) < tile.x)
    {{
        float sn, cs;
        sincos(.009*along + 1.7*i, sn, cs);
        across -= 11*sn;
        side -= .099*cs*fwd;
    }}
    // Toes toward decreasing V. Boots repeat at their natural stride, skis
    // get a single finite tile. Gradients are only for texture filtering.
    [branch] if (abs(across) < .5*tile.x && along > 0 && along < len)
    {{
        float2 uv = float2(.5,1) + float2(across,-along)/tile;
        float2 du = float2(dot(dx,side),-dot(dx,fwd))/tile;
        float2 dv = float2(dot(dy,side),-dot(dy,fwd))/tile;
        float4 color, raw;
        if (walking[i])
        {{
            color = BootColor.SampleGrad(BootColorSampler,uv,du,dv);
            raw = BootNormal.SampleGrad(BootNormalSampler,uv,du,dv);
        }}
        else
        {{
            uv.y = saturate(uv.y);
            color = SkiColor.SampleGrad(SkiColorSampler,uv,du,dv);
            raw = SkiNormal.SampleGrad(SkiNormalSampler,uv,du,dv);
        }}
        // BC5 drops alpha. Get coverage and trough darkness from BaseColor.
        float coverage = color.a * smoothstep(0,65,min(along,len-along))
                       * (1-smoothstep(.43,.5,abs(across)/tile.x));
        cut = max(cut, coverage * saturate((.92-color.r)/.32));
        float3 n = UnpackNormalMap(raw).xyz;
        float2 slope = normalize(float3(n.xy*{PRINT_STRENGTH},max(.01,n.z))).xy;
        relief += coverage * (side*slope.x + fwd*slope.y);
    }}
}}
return flat * float4(relief,compaction,cut);
"""


def traffic(pos,normal,routes,variation):
    sources=dict(PosCm=pos,NormalZ=mask(normal,'z'),Variation=variation)
    for prefix,key in [('Boot','BootTrack'),('Ski','SkiTrackPair_B')]:
        for suffix,role,mode in [('Color','BaseColor','COLOR'),('Normal','Normal','NORMAL')]:
            sources[prefix+suffix]=node(
                'TextureObject',texture=textures[key,role],
                sampler_type=getattr(u.MaterialSamplerType,'SAMPLERTYPE_'+mode))
    pins=[setprops(u.CustomInput(),input_name=name) for name in sources]
    marks=node('Custom',sources,description='Vento plaza and chalet paths',
               code=traffic_code(routes),output_type=u.CustomMaterialOutputType.CMOT_FLOAT4,inputs=pins)
    require(list(mel.get_material_expression_input_names(marks))==list(sources),'Plaza shader inputs')
    relief=node('AppendVector',dict(A=mask(marks,'xy'),B=num(0)))
    return mask(marks,'z'),mask(marks,'w'),relief


def powder(pos,normal,weights,routes=None):
    color,slope,rough=snow_layers(pos,weights)
    # Mip 6 has mean .781, sigma .027. Spread the clump field across tens of metres.
    def field(coords,size):
        uv=mul(coords,num(.01/size))
        return ramp((sample('Powder','Roughness',uv,mip=6),'R'),.745,.816)
    oblique=node('AppendVector',dict(A=dot(pos,vec(.8,.6,0)),B=dot(pos,vec(-.36,.48,.8))))
    macro=add(add(field(mask(pos,'xy'),117),field(oblique,53)),num(-1))
    tone=add(num(1),mul(macro,num(MACRO_GAIN)))
    tint=vec(*FRESH)
    rough=mix(num(.76),rough,num(.5))
    if routes:
        packed,cut,prints=traffic(pos,normal,routes,macro)
        tint=mul(mix(tint,vec(*PACKED),packed),mix(num(1),num(.91),cut))
        rough=mix(mix(rough,num(PACKED_ROUGHNESS),packed),num(.46),cut)
        slope=add(mul(slope,mix(num(1),num(PACKED_RELIEF),packed)),prints)
    # Keep the powder's small cavities without carrying its saturated blue bias.
    fine=add(mul(ramp(mask(color,'x'),.67,.93),num(.07)),num(-.035))
    albedo=mul(add(tint,fine),tone)
    # Keep only the component in the interpolated surface's tangent plane.
    slope=add(slope,mul(normal,mul(dot(normal,slope),num(-1))))
    return dict(BASE_COLOR=albedo,NORMAL=slope,ROUGHNESS=rough,AMBIENT_OCCLUSION=num(1))


def bank_snow():
    m=material(mats,'M_Snow')
    normal_space(m,False)
    n=node('Normalize',{'':node('VertexNormalWS')})
    snow=powder(node('WorldPosition'),n,projection_weights(n))
    output('BASE_COLOR',snow['BASE_COLOR'])
    output('NORMAL',node('Normalize',{'':add(n,snow['NORMAL'])}))
    output('ROUGHNESS',snow['ROUGHNESS'])
    output('SPECULAR',num(.25))
    output('EMISSIVE_COLOR',vec(*SCATTER))
    finish()


def terrain(routes):
    m=material(root+'/Materials','M_VentoTerrain')
    normal_space(m,False)
    vc=node('VertexColor')
    pos=node('WorldPosition')
    # One interpolated basis for all three layers, including transitions.
    rock_n=node('Normalize',{'':node('VertexNormalWS')})
    rock_weights=projection_weights(rock_n)
    layers={'Powder':powder(pos,rock_n,rock_weights,routes)}
    for key in ('Rock','Piste'):
        scaled=mul(pos,num(.01/periods[key]))
        sums={}
        for axis,axes in zip('xyz',('yz','xz','xy')):
            uv=mask(scaled,axes)
            # Vertical projection V increases down the cliff.
            if axis!='z':uv=mul(uv,node('Constant2Vector',r=1.,g=-1.))
            w=mask(rock_weights,axis)
            # Suncrest runs along world X. Put the ribs along the fall line.
            swap = key=='Piste' and axis=='z'
            if swap:
                uv=node('AppendVector',dict(A=mask(scaled,'y'),B=mask(scaled,'x')))
            color=sample(key,'BaseColor',uv)
            norm=sample(key,'Normal',uv)
            rough=(sample(key,'Roughness',uv),'R')
            ao=(sample(key,'AO',uv),'R') if key=='Rock' else num(1)
            # Add the two projected slope components to the geometric normal.
            tangent={'x':(0,1,0),'y':(1,0,0),'z':(1,0,0)}[axis]
            bitangent=(0,1,0) if axis=='z' else (0,0,-1)
            if swap: tangent,bitangent=bitangent,tangent
            slope=add(mul((norm,'R'),vec(*tangent)),mul((norm,'G'),vec(*bitangent)))
            if key=='Piste': slope=mul(slope,num(1.2))
            for prop,value in [('BASE_COLOR',color),('NORMAL',slope),('ROUGHNESS',rough),('AMBIENT_OCCLUSION',ao)]:
                part=mul(value,w)
                sums[prop]=add(sums[prop],part) if prop in sums else part
        layers[key]=sums
    # Blend the two vertical projections by wall orientation. Guard flat ledges.
    wx,wy=mask(rock_weights,'x'),mask(rock_weights,'y')
    yz_weight=node('Divide',dict(A=wx,B=add(add(wx,wy),num(.0001))))

    rockf,noise,strata=rock_cover(pos,rock_n,vc,yz_weight)
    # Runoff spans roughly 10 x 95 m per filtered texel, independent of range.
    runoff=wall_ao(pos,yz_weight,(10.,95.))
    streaks=mix(num(1-STREAK_DEPTH),num(1),ramp(runoff,.53,.81))
    tone=mul(add(num(1),mul(noise,num(.06))),mul(streaks,strata))
    rock=layers['Rock']
    cream=add(vec(*ROCK_LIFT),mul(rock['BASE_COLOR'],num(.56)))
    rock['BASE_COLOR']=saturate(mul(cream,mul(num(ROCK_GAIN),tone)))
    rock['AMBIENT_OCCLUSION']=mix(num(1),rock['AMBIENT_OCCLUSION'],num(.5))
    for prop in layers['Powder']:
        snow=mix(layers['Powder'][prop],layers['Piste'][prop],(vc,'B'))
        if prop=='BASE_COLOR':
            snow=mix(snow,mul(snow,vec(.53,.65,.62)),(vc,'G'))
        rockval=layers['Rock'][prop]
        result=mix(snow,rockval,rockf)
        if prop=='NORMAL':result=node('Normalize',{'':add(rock_n,result)})
        output(prop,result)
    loose=mul(add(num(1),mul(rockf,num(-1))),add(num(1),mul((vc,'B'),num(-1))))
    output('SPECULAR',mix(num(.5),num(.25),loose))
    fill=mix(vec(*SCATTER),vec(.003,.009,.022),(vc,'B'))
    bounce=rock_fill(pos,rock_n,yz_weight,runoff,noise)
    emissive=mix(fill,bounce,rockf)
    settings=(f'bed_m={BED_SCALE_M} warp_m={BED_WARP_M} fade_m={BED_FADE_M} snow={LEDGE_SNOW} '
              f'strata={STRATA_MEAN}+/-{STRATA_DEPTH/2} flute_m={FLUTE_SCALE_M} '
              f'flute_warp_m={FLUTE_WARP_M} fill={FLUTE_FILL} bounce={ROCK_BOUNCE} sun_dot={SUN_DOT}')
    setprops(emissive,desc=settings)
    actual=emissive.get_editor_property('desc')
    record('M_VentoTerrain.rock',previous['rock'],actual)
    require(actual==settings,'Rock settings readback')
    output('EMISSIVE_COLOR',emissive)
    finish()


def main():
    require(0 <= BED_FADE_M[0] < BED_FADE_M[1] and min(*BED_SCALE_M,*FLUTE_SCALE_M)>0,
            'Invalid rock scales or fade')
    require(0 <= LEDGE_SNOW <= 1 and 0 <= SUN_DOT[0] < SUN_DOT[1] <= 1
            and 0 <= FLUTE_FILL[0] <= FLUTE_FILL[1], 'Invalid rock blend')
    names=dict(Piste='GroomedPiste',Powder='PowderIsotropic')
    suffix=dict(BaseColor='BaseColor',Normal='NormalGL',Roughness='Roughness')
    files={(key,role):src/f'{names[key]}_{suffix[role]}.png' for key in names for role in suffix}
    for key in ('CrustWind','PowderMicro',*TRACK_SIZE_CM):
        files[key,'Normal']=src/f'{key}_NormalGL.png'
    for key in TRACK_SIZE_CM:
        files[key,'BaseColor']=src/f'{key}_BaseColor.png'
    for role in dict(suffix,AO='AO'): files['Rock',role]=src.parent/'RockV4'/f'DolomiteCliff_{dict(suffix,AO="AO")[role]}.png'
    for path in files.values():
        require(path.is_file() and path.stat().st_size>128,str(path))
    levels=u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors=u.get_editor_subsystem(u.EditorActorSubsystem)
    require(levels.load_level(level),level)
    scene=actors.get_all_level_actors()
    routes=traffic_routes(scene)
    strips=[a for a in scene if a.get_actor_label()=='Suncrest_Strip']
    require(len(strips)==1,'Expected one Suncrest_Strip')
    component=strips[0].static_mesh_component
    require(component.get_editor_property('static_mesh'),'Missing strip mesh')
    u.SystemLibrary.execute_console_command(None,'Interchange.FeatureFlags.Import.Texture false')
    for (key,role),path in files.items():
        ingest(key,role,path)
    piste=surface('Piste')
    surface('Powder')
    terrain(routes)
    bank_snow()
    old=component.get_material(0)
    component.set_material(0,piste)
    require(component.get_material(0)==piste,'Strip override failed')
    record('Suncrest_Strip[0]',old,piste)
    require(levels.save_current_level(),'Level save failed')
    u.log('VENTO_SNOW_V7_OK')


main()
