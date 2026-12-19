"""Run last, after import_vento_scanned.py. Reuses its scanned rock assets."""
from pathlib import Path
import unreal as u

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


def ingest(key,role,path):
    dest = root+'/Textures/Vento/SnowV6'
    task=setprops(u.AssetImportTask(),filename=str(path),destination_path=dest,
                  destination_name=path.stem,automated=True,replace_existing=True,save=False)
    tools.import_asset_tasks([task])
    items=task.get_objects()

    tex=require(next((x for x in items if isinstance(x,u.Texture2D)),None),str(path))
    mode={'BaseColor':'TC_DEFAULT','Normal':'TC_NORMALMAP'}.get(role,'TC_MASKS')
    setprops(tex,compression_settings=getattr(u.TextureCompressionSettings,mode),
             srgb=role=='BaseColor',flip_green_channel=False)
    save(tex)
    textures[key,role]=tex

def asset(directory,name,cls,factory):
    path=directory+'/'+name
    obj=u.load_asset(path) if lib.does_asset_exist(path) else tools.create_asset(name,directory,cls,factory())
    require(isinstance(obj,cls),'Wrong or missing asset '+path)
    return obj

def material(directory,name):
    global mat, serial
    mat=asset(directory,name,u.Material,u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    serial=0
    return mat

def wire(source,node,pin):
    a,out=source if isinstance(source,tuple) else (source,'')
    names=mel.get_material_expression_input_names(node)
    if names and (not pin or (pin=='UVs' and pin not in names)):
        pin=names[0]
    require(mel.connect_material_expressions(a,out,node,pin), f'{a.get_name()}.{out} -> {node.get_name()}.{pin}')

def node(kind,inputs=None,**attrs):
    global serial
    serial+=1
    obj=mel.create_material_expression(mat,getattr(u,'MaterialExpression'+kind),-3600+260*((serial-1)%13),240*((serial-1)//13))
    setprops(obj,**attrs)
    for pin,source in (inputs or {}).items(): wire(source,obj,pin)
    return obj

def output(name,value):
    require(mel.connect_material_property(value,'',getattr(u.MaterialProperty,'MP_'+name)),name)


def finish():
    # NullRHI has no renderer. The editor compiles saved graphs on load.
    save(mat)

def mul(a,b):return node('Multiply',dict(A=a,B=b))
def add(a,b):return node('Add',dict(A=a,B=b))
def mix(a,b,f):return node('LinearInterpolate',dict(A=a,B=b,Alpha=f))
def num(v):return node('Constant',r=float(v))
def vec(*v):return node('Constant3Vector',constant=u.LinearColor(*v,1))
def mask(a,axes):
    return node('ComponentMask',{'':a},r='x' in axes,g='y' in axes,b='z' in axes,a=False)

def sample(key,role,uv):
    mode={'Normal':'NORMAL','BaseColor':'COLOR'}.get(role,'MASKS')
    opts=dict(texture=textures[key,role],sampler_type=getattr(u.MaterialSamplerType,'SAMPLERTYPE_'+mode),
              sampler_source=u.SamplerSourceMode.SSM_WRAP_WORLD_GROUP_SETTINGS)
    return node('TextureSample',{'UVs':uv},**opts)


def blue_fill(amount):
    # Small additive scatter approximation, most visible out of direct light.
    output('EMISSIVE_COLOR',mul(amount,vec(.003,.009,.022)))


def surface(key):
    m=material(mats,'M_Vento'+key+'V2')
    setprops(m,tangent_space_normal=True)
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


def terrain():
    m=material(root+'/Materials','M_VentoTerrain')
    setprops(m,tangent_space_normal=False)
    vc=node('VertexColor')
    pos=node('WorldPosition')
    # Geometric normal from pixel derivatives, independent of the Normal input.
    dx=node('DDX',{'':pos})
    dy=node('DDY',{'':pos})
    n=node('Normalize',{'':node('CrossProduct',dict(A=dx,B=dy))})
    weights=mul(n,n)
    weights=mul(weights,weights)
    total=node('DotProduct',dict(A=weights,B=vec(1,1,1)))
    weights=node('Divide',dict(A=weights,B=total))
    layers={}
    for key in ('Powder','Rock','Piste'):
        scaled=mul(pos,num(.01/periods[key]))
        sums={}
        for axis,axes in zip('xyz',('yz','xz','xy')):
            uv=mask(scaled,axes)
            # Vertical projection V increases down the cliff.
            if axis!='z':uv=mul(uv,node('Constant2Vector',r=1.,g=-1.))
            w=mask(weights,axis)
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
            elif key=='Powder': slope=mul(slope,num(1.0))   # V4 powder is isotropic; 6 m scale keeps the streak band empty
            for prop,value in [('BASE_COLOR',color),('NORMAL',slope),('ROUGHNESS',rough),('AMBIENT_OCCLUSION',ao)]:
                part=mul(value,w)
                sums[prop]=add(sums[prop],part) if prop in sums else part
        layers[key]=sums
    # Slope-driven rock: steep faces show rock, snow clings in cracks (dark AO) like the Bormio photos.
    steep=node('Saturate',{'':mul(add(num(.88),mul(mask(n,'z') if False else node('Abs',{'':mask(n,'z')}),num(-1))),num(1/.28))})
    cover=add(num(.55),mul((layers['Rock']['AMBIENT_OCCLUSION'],''),num(.75)))
    rockf=node('Saturate',{'':add(mul(steep,cover),(vc,'R'))})
    # V6: break the 8 m rock repeat with 25 m tonal drift and ~5 m snow patches (Bormio photos: mottled, not flat tan).
    def drift(role,period):
        # two world-plane projections (XZ, YZ) averaged: cheap macro variation without a Noise node
        s=mul(pos,num(.01/period))
        return mul(add((sample('Rock',role,mask(s,'xz')),'R'),(sample('Rock',role,mask(s,'yz')),'R')),num(.5))
    macro=drift('AO',90)
    patch=drift('Roughness',14)
    rockf=mul(rockf,add(num(1),mul(node('Saturate',{'':mul(add(patch,num(-.72)),num(4))}),num(-.55))))
    for prop in layers['Powder']:
        snow=mix(layers['Powder'][prop],layers['Piste'][prop],(vc,'B'))
        if prop=='BASE_COLOR':
            snow=mix(snow,mul(snow,vec(.53,.65,.62)),(vc,'G'))
        rockval=layers['Rock'][prop]
        if prop=='BASE_COLOR': rockval=mul(rockval,mix(num(.62),num(1.2),macro))
        result=mix(snow,rockval,rockf)
        if prop=='NORMAL':result=node('Normalize',{'':add(n,result)})
        output(prop,result)
    blue_fill(mix(num(1),num(0),rockf))
    finish()


def main():
    names=dict(Piste='GroomedPiste',Powder='PowderIsotropic')
    suffix=dict(BaseColor='BaseColor',Normal='NormalGL',Roughness='Roughness')
    files={(key,role):src/f'{names[key]}_{suffix[role]}.png' for key in names for role in suffix}
    for role in dict(suffix,AO='AO'): files['Rock',role]=src.parent/'RockV4'/f'DolomiteCliff_{dict(suffix,AO="AO")[role]}.png'
    for path in files.values():
        require(path.is_file() and path.stat().st_size>128,str(path))
    levels=u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors=u.get_editor_subsystem(u.EditorActorSubsystem)
    require(levels.load_level(level),level)
    strips=[a for a in actors.get_all_level_actors() if a.get_actor_label()=='Suncrest_Strip']
    require(len(strips)==1,'Expected one Suncrest_Strip')
    component=strips[0].static_mesh_component
    require(component.get_editor_property('static_mesh'),'Missing strip mesh')
    u.SystemLibrary.execute_console_command(None,'Interchange.FeatureFlags.Import.Texture false')
    for (key,role),path in files.items():
        ingest(key,role,path)
    piste=surface('Piste')
    surface('Powder')
    terrain()
    component.set_material(0,piste)
    require(component.get_material(0)==piste,'Strip override failed')
    require(levels.save_current_level(),'Level save failed')
    u.log('VENTO_SNOW_V6_OK')


main()
