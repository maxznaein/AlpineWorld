# Small helpers to work in Blender without a window.
import bpy,numpy as np,sys,time
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name,v,f,uv=None):
    me=bpy.data.meshes.new(name);v=np.asarray(v,np.float32);f=np.asarray(f)
    me.vertices.add(len(v));me.vertices.foreach_set('co',v.ravel());n=f.shape[1]
    if n==4:
        tri=f[:,2]==f[:,3];sizes=np.where(tri,3,4);loops=np.concatenate([q[:3] if t else q for q,t in zip(f,tri)]) if tri.any() else f.ravel()
    else:sizes=np.full(len(f),n);loops=f.ravel()
    me.loops.add(len(loops));me.loops.foreach_set('vertex_index',loops.astype(np.int32));me.polygons.add(len(f))
    start=np.concatenate([[0],np.cumsum(sizes)[:-1]]).astype(np.int32);me.polygons.foreach_set('loop_start',start)
    me.update(calc_edges=True);me.validate()
    if uv is not None:
        l=me.uv_layers.new(name='UVMap');l.data.foreach_set('uv',np.asarray(uv,np.float32).ravel())
    o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);return o
def verts(me):
    a=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',a);return a.reshape(-1,3)
def faces(me):
    """polygons as rows of four, a triangle with its last corner twice"""
    n=len(me.polygons);s=np.empty(n,np.int32);t=np.empty(n,np.int32);me.polygons.foreach_get('loop_start',s);me.polygons.foreach_get('loop_total',t);l=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',l)
    assert t.max()<=4;return np.stack([l[s],l[s+1],l[s+2],l[s+np.minimum(3,t-1)]],1)
def active(o):
    for x in bpy.context.selected_objects:x.select_set(False)
    o.select_set(True);bpy.context.view_layer.objects.active=o
def shown(o):
    """the mesh as it is with all its modifiers"""
    d=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=d.to_mesh();v=verts(me).copy();d.to_mesh_clear();return v
def args():return sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
def clay(color,rough=.75):
    m=bpy.data.materials.new('clay');m.use_nodes=True;b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=rough;return m
def studio(shots,out,w=900,h=1100,samples=48,sun=(.55,.75,-.45),turn=None):
    """photos: name -> (eye, look, lens millimetres). y is up."""
    from mathutils import Vector,Matrix
    s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=samples;s.cycles.use_denoising=True;s.render.resolution_x=w;s.render.resolution_y=h;s.view_settings.view_transform='Standard'
    try:
        p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices()
        for d in p.devices:d.use=d.type=='OPTIX'
        s.cycles.device='GPU'
    except Exception as e:print('no gpu',e)
    wd=bpy.data.worlds.new('sky');s.world=wd;wd.use_nodes=True;bg=next(n for n in wd.node_tree.nodes if n.type=='BACKGROUND');bg.inputs[0].default_value=(.55,.68,.9,1);bg.inputs[1].default_value=.75
    l=bpy.data.lights.new('sun','SUN');l.energy=3.4;l.angle=.01;lo=bpy.data.objects.new('sun',l);s.collection.objects.link(lo);lo.rotation_mode='QUATERNION';lo.rotation_quaternion=Vector(sun).to_track_quat('Z','Y')
    cam=bpy.data.cameras.new('cam');co=bpy.data.objects.new('cam',cam);s.collection.objects.link(co);s.camera=co;co.rotation_mode='QUATERNION';s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=92
    for name,(eye,look,mm) in shots.items():
        z=(Vector(eye)-Vector(look)).normalized();x=Vector((0,1,0)).cross(z).normalized();y=z.cross(x);co.location=eye;co.rotation_quaternion=Matrix((x,y,z)).transposed().to_quaternion();cam.lens=mm;s.render.filepath=f'{out}/{name}.jpg';bpy.ops.render.render(write_still=True)
def whole(o,size,smooth=0):
    """a closed mesh again, from voxels"""
    active(o);m=o.modifiers.new('r','REMESH');m.mode='VOXEL';m.voxel_size=size;m.adaptivity=0
    if smooth:s=o.modifiers.new('s','SMOOTH');s.iterations=smooth;s.factor=.5
    for x in list(o.modifiers):bpy.ops.object.modifier_apply(modifier=x.name)
def quads(o,n,seed=1):
    active(o);r=bpy.ops.object.quadriflow_remesh(mode='FACES',target_faces=n,use_mesh_symmetry=False,seed=seed);assert r=={'FINISHED'},r
def soft(o):
    o.data.polygons.foreach_set('use_smooth',np.ones(len(o.data.polygons),bool))
