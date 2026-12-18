"""Run after import_vento_props and import_vento_terrain, which restore flat materials."""
from pathlib import Path
import unreal as u

root = '/Game/AlpineWorld'
mats = root + '/Materials/Vento'
props = root + '/Props/Vento'
src = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())) / 'SourceArt/Vento'
scan = src / 'Scanned'
lib = u.EditorAssetLibrary
mel = u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
textures = {}
instances = {}
files = {}
scans = dict(Snow='snow_02', Rock='marble_cliff_03', StoneWall='rustic_stone_wall_02',
             Glulam='oak_veneer_01', Bark='pine_bark')
# UV0 is in metres on props, normalized on billboard LODs.
periods = dict(Snow=2, Groomed=1, Rock=12, StoneWall=3, Bark=1, Glulam=1,
               Copper=4, RubberMat=1, ConiferCard=1, LarchCard=1)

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

def prepare():
    for key,name in scans.items():
        for role,suffix in dict(BaseColor='diff',Normal='nor_dx',Roughness='rough',AO='ao',Height='disp').items():
            files[key,role] = scan/'Textures'/name/f'{name}_{suffix}_4k.jpg'
    for key in ('Groomed','Glulam','Copper','RubberMat','ConiferCard','LarchCard'):
        label = 'Corduroy' if key=='Groomed' else key
        channels = ['BaseColor','Normal','Opacity' if key.endswith('Card') else 'ORM']
        if key=='RubberMat': channels.append('Opacity')
        for role in channels:
            files[key,role] = src/'Textures'/f'T_{label}_{role}.png'
    files['HDRI','Cube'] = scan/'HDRI/alps_field_4k.hdr'
    for path in files.values():
        require(path.is_file() and path.stat().st_size>128, 'Missing or empty '+str(path))

def ingest(key,role,path):
    cube = role=='Cube'
    dest = root+'/Textures/'+('HDRI' if cube else 'Scanned/'+scans.get(key,key))
    task=setprops(u.AssetImportTask(),filename=str(path),destination_path=dest,
                  destination_name=path.stem,automated=True,replace_existing=True,save=False)
    tools.import_asset_tasks([task])
    items=task.get_objects()
    cls=u.TextureCube if cube else u.Texture2D
    tex=require(next((x for x in items if isinstance(x,cls)),None),'Expected '+cls.__name__+' for '+str(path))
    if not cube:
        mode={'BaseColor':'TC_DEFAULT','Normal':'TC_NORMALMAP'}.get(role,'TC_MASKS')
        setprops(tex,compression_settings=getattr(u.TextureCompressionSettings,mode),srgb=role=='BaseColor',
                 flip_green_channel=False)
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
    try:
        mel.recompile_material(mat)
    except RuntimeError as err:
        if not any(word in str(err).lower() for word in ('renderer','commandlet','nullrhi','headless')):
            raise
        u.log_warning('VENTO deferred headless compilation '+str(err)[:180])
    save(mat)

def mul(a,b):return node('Multiply',dict(A=a,B=b))
def add(a,b):return node('Add',dict(A=a,B=b))
def mix(a,b,f):return node('LinearInterpolate',dict(A=a,B=b,Alpha=f))
def num(v):return node('Constant',r=float(v))
def vec(*v):return node('Constant3Vector',constant=u.LinearColor(*v,1))
def param(name,v):return node('ScalarParameter',parameter_name=name,default_value=float(v))
def mask(a,axes):
    return node('ComponentMask',{'':a},r='x' in axes,g='y' in axes,b='z' in axes,a=False)

def sample(key,role,uv,parameter=None):
    mode={'Normal':'NORMAL','BaseColor':'COLOR'}.get(role,'MASKS')
    opts=dict(texture=textures[key,role],sampler_type=getattr(u.MaterialSamplerType,'SAMPLERTYPE_'+mode),
              sampler_source=u.SamplerSourceMode.SSM_WRAP_WORLD_GROUP_SETTINGS)
    if parameter:opts['parameter_name']=parameter
    return node('TextureSampleParameter2D' if parameter else 'TextureSample',{'UVs':uv},**opts)

def master():
    m=material(mats,'M_VentoPBR')
    setprops(m,blend_mode=u.BlendMode.BLEND_MASKED,two_sided=True,opacity_mask_clip_value=.28)
    uv=mul(node('TextureCoordinate'),param('Tiling',1))
    tint=node('VectorParameter',parameter_name='Tint',default_value=u.LinearColor(1,1,1,1))
    output('BASE_COLOR',mul(sample('Snow','BaseColor',uv,'BaseColor'),tint))
    output('NORMAL',sample('Snow','Normal',uv,'Normal'))
    rough=sample('Snow','Roughness',uv,'Roughness')
    packed=param('PackedORM',0)
    value=mix((rough,'R'),(rough,'G'),packed)
    output('ROUGHNESS',mul(value,param('RoughnessMultiplier',1)))
    output('METALLIC',mul(param('Metallic',0),mix(num(1),(rough,'B'),packed)))
    ao=sample('Snow','AO',uv,'AO')
    output('AMBIENT_OCCLUSION',mix((ao,'R'),num(1),param('Card',0)))
    op=sample('RubberMat','Opacity',uv,'Opacity')
    output('OPACITY_MASK',mix(num(1),(op,'R'),param('Masked',0)))
    finish()
    return m

def instance(parent,key):
    mi=asset(mats,'MI_'+key,u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew)
    mel.set_material_instance_parent(mi,parent)
    mel.clear_all_material_instance_parameters(mi)
    card=key.endswith('Card')
    packed=(key,'ORM') in textures
    params={k:textures[key,k] for k in ('Normal','BaseColor')}
    for role in ('AO','Roughness'):
        params[role]=textures['Snow',role] if card else textures[key,'ORM' if packed else role]
    if (key,'Opacity') in textures:params['Opacity']=textures[key,'Opacity']
    for k,v in params.items():
        require(mel.set_material_instance_texture_parameter_value(mi,k,v),key+' '+k)
    for k,v in dict(Tiling=1/periods[key],Metallic=key=='Copper',PackedORM=packed,
                    Masked='Opacity' in params,Card=card,RoughnessMultiplier=1).items():
        require(mel.set_material_instance_scalar_parameter_value(mi,k,float(v)),key+' '+k)
    require(mel.set_material_instance_vector_parameter_value(mi,'Tint',u.LinearColor(1,1,1,1)),key+' Tint')
    try:
        mel.update_material_instance(mi)
    except RuntimeError as err:
        if 'renderer' not in str(err).lower():raise
        u.log_warning(str(err))
    save(mi)
    instances[key]=mi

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
    for key in ('Snow','Rock','Groomed'):
        scaled=mul(pos,num(.01/periods[key]))
        sums={}
        for axis,axes in zip('xyz',('yz','xz','xy')):
            uv=mask(scaled,axes)
            # Vertical projection V increases down the cliff.
            if axis!='z':uv=mul(uv,node('Constant2Vector',r=1.,g=-1.))
            w=mask(weights,axis)
            color=sample(key,'BaseColor',uv)
            norm=sample(key,'Normal',uv)
            if key=='Groomed':
                packed=sample(key,'ORM',uv)
                rough,ao=(packed,'G'),(packed,'R')
            else:
                rough,ao=(sample(key,'Roughness',uv),'R'),(sample(key,'AO',uv),'R')
            # Add the two projected slope components to the geometric normal.
            tangent={'x':(0,1,0),'y':(1,0,0),'z':(1,0,0)}[axis]
            bitangent=(0,1,0) if axis=='z' else (0,0,-1)
            slope=add(mul((norm,'R'),vec(*tangent)),mul((norm,'G'),vec(*bitangent)))
            for prop,value in [('BASE_COLOR',color),('NORMAL',slope),('ROUGHNESS',rough),('AMBIENT_OCCLUSION',ao)]:
                part=mul(value,w)
                sums[prop]=add(sums[prop],part) if prop in sums else part
        layers[key]=sums
    for prop in layers['Snow']:
        snow=mix(layers['Snow'][prop],layers['Groomed'][prop],(vc,'B'))
        if prop=='BASE_COLOR':
            snow=mix(snow,mul(snow,vec(.53,.65,.62)),(vc,'G'))
        result=mix(snow,layers['Rock'][prop],(vc,'R'))
        if prop=='NORMAL':result=node('Normalize',{'':add(n,result)})
        output(prop,result)
    finish()

def assign():
    mapping={'M_Bark':'Bark','M_Snow':'Snow','M_Copper':'Copper','M_Stone':'StoneWall',
             'M_Timber':'Glulam','M_Glulam':'Glulam','M_RubberMat':'RubberMat',
             'M_Groomed':'Groomed','M_Rock':'Rock','M_StoneWall':'StoneWall',
             'M_ConiferCard':'ConiferCard','M_LarchCard':'LarchCard'}
    count=0
    for path in lib.list_assets(props,recursive=True,include_folder=False):
        mesh=require(u.load_asset(path),path)
        if not isinstance(mesh,u.StaticMesh):continue
        name=mesh.get_name()
        changed=False
        for i,slot in enumerate(mesh.get_editor_property('static_materials')):
            key=str(slot.get_editor_property('material_slot_name')).split('.')[0]
            target=mapping.get(key)
            if key=='M_Rubber' and 'Mat' in name:target='RubberMat'
            if name.endswith('_LOD1') or 'Card' in name:
                if key=='M_Needles':target='ConiferCard'
                if key=='M_LarchNeedles':target='LarchCard'
            if target:
                mesh.set_material(i,instances[target])
                require(mesh.get_material(i)==instances[target],name+' '+key)
                changed=True
        if name.endswith('_LOD1') and name.startswith(('SM_Larch','SM_Conifer')):
            require(changed,'Unrecognized tree billboard slots '+name)
        if changed:
            save(mesh)
            count+=1
    return require(count,'No Vento prop slots matched')

prepare()
u.SystemLibrary.execute_console_command(None,'Interchange.FeatureFlags.Import.Texture false')
for (key,role),path in files.items():
    ingest(key,role,path)
parent=master()
for key in periods:
    instance(parent,key)
terrain()
updated=assign()
u.log(f'VENTO_SCANNED_OK textures={len(textures)} instances={len(instances)} terrain=True props_updated={updated}')

