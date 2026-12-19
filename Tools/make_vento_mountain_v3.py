"""Blender 5.3 -b --factory-startup -t 8 -P Tools/make_vento_mountain_v3.py
Build only scenery. The installed ski surface supplies the seam and preview, never exported.
"""
import sys
import bpy
import numpy as np
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1] / 'SourceArt' / 'Vento'
OUT = ROOT / 'MountainV3'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
# Vectorized noise and mesh helpers from v2
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


_TABLES = {}


def perlin(x, y, seed):
    """2D gradient noise, about -1..1, vectorised."""
    if seed not in _TABLES:
        rng = np.random.default_rng(1000 + seed)
        ang = rng.uniform(0, 2 * np.pi, 256)
        _TABLES[seed] = (rng.permutation(256), np.cos(ang), np.sin(ang))
    perm, gx, gy = _TABLES[seed]
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi

    def corner(ix, iy, dx, dy):
        h = perm[(perm[ix & 255] + iy) & 255]
        return gx[h] * dx + gy[h] * dy
    u, v = xf * xf * xf * (xf * (xf * 6 - 15) + 10), yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    a = corner(xi, yi, xf, yf) * (1 - u) + corner(xi + 1, yi, xf - 1, yf) * u
    b = corner(xi, yi + 1, xf, yf - 1) * (1 - u) + corner(xi + 1, yi + 1, xf - 1, yf - 1) * u
    return (a * (1 - v) + b * v) * 1.41


def fbm(x, y, octaves, seed, gain=0.5):
    total, amp, norm = 0.0, 1.0, 0.0
    for k in range(octaves):
        total = total + amp * perlin(x * 2 ** k + 17.3 * k, y * 2 ** k - 9.1 * k, seed + k)
        norm += amp
        amp *= gain
    return total / norm


def bilinear_grid(grid, gx, gy, x, y):
    """Bilinear sample of grid[i, j] on ascending line positions gx, gy (clamped outside)."""
    fi = np.interp(x, gx, np.arange(len(gx)))
    fj = np.interp(y, gy, np.arange(len(gy)))
    i, j = np.minimum(fi.astype(int), len(gx) - 2), np.minimum(fj.astype(int), len(gy) - 2)
    tx, ty = fi - i, fj - j
    return ((1 - tx) * (1 - ty) * grid[i, j] + tx * (1 - ty) * grid[i + 1, j]
            + (1 - tx) * ty * grid[i, j + 1] + tx * ty * grid[i + 1, j + 1])

def build_mesh(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    corners = faces.shape[1]
    mesh.vertices.add(len(verts))
    mesh.loops.add(faces.size)
    mesh.polygons.add(len(faces))
    mesh.vertices.foreach_set('co', np.ascontiguousarray(verts, dtype=np.float32).reshape(-1))
    mesh.loops.foreach_set('vertex_index', np.ascontiguousarray(faces, dtype=np.int32).reshape(-1))
    mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, corners, dtype=np.int32))
    mesh.polygons.foreach_set('loop_total', np.full(len(faces), corners, dtype=np.int32))
    mesh.update(calc_edges=True)
    assert not mesh.validate(), '%s was not a valid mesh' % name
    return mesh


def set_colours(mesh, name, per_vertex_rgb):
    loop_vert = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', loop_vert)
    rgba = np.concatenate([np.clip(per_vertex_rgb, 0.0, 1.0), np.ones((len(per_vertex_rgb), 1))], axis=1)
    attr = mesh.color_attributes.get(name) or mesh.color_attributes.new(name=name, type='BYTE_COLOR', domain='CORNER')
    attr.data.foreach_set('color', rgba[loop_vert].reshape(-1))
    return loop_vert


bpy.ops.import_scene.fbx(filepath=str(ROOT / 'SM_VentoMountain.fbx'), colors_type='LINEAR')
ground = bpy.context.selected_objects[0]
m = ground.data
co = np.empty(len(m.vertices)*3, np.float32)
m.vertices.foreach_get('co', co)
grid = co.reshape(1136, 373, 3)[:, ::-1]
xs, ys = grid[:, 0, 0], grid[0, :, 1]
assert np.all(np.diff(xs)>0) and np.all(np.diff(ys)>0)
assert np.allclose(np.array(ground.matrix_world), np.eye(4), atol=.001)
def sample(x, y):
    return bilinear_grid(grid[:,:,2], xs, ys, x, y)


def surface(name, x, y, z, reverse=False, snow=0, trees=0):
    # Closed angular seam. Choose the shorter diagonal across each warped cell.
    v = np.stack([x,y,z], axis=-1).reshape(-1,3).astype(np.float32)
    assert np.isfinite(v).all()
    i = np.arange(len(v)).reshape(z.shape)[:,:-1]
    j = np.roll(i, -1, axis=0)
    a,b,c,d = [k.ravel() for k in (i,i+1,j+1,j)]
    flip = np.linalg.norm(v[a]-v[c],axis=1)>np.linalg.norm(v[b]-v[d],axis=1)
    faces = np.where(flip[:,None], np.stack([a,b,d,b,c,d],1),
                     np.stack([a,b,c,a,c,d],1)).reshape(-1,3)
    if reverse:
        rim = j[:,-1]+1
        cap = np.stack([rim,np.roll(rim,-1),np.full_like(rim,len(v))],1)
        v = np.vstack([v,v[rim].mean(axis=0)])
        faces = np.vstack([faces[:,::-1],cap])
    mesh = build_mesh(name, v, faces)
    mesh.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    normal = np.empty(v.size,np.float32)
    mesh.vertices.foreach_get('normal', normal)
    nz = normal.reshape(-1,3)[:z.size,2].reshape(z.shape)
    slope = np.degrees(np.arccos(np.clip(nz,-1,1)))
    rock = sstep(34,54,slope + 9*perlin(x/64,y/64,671))*(1-snow)
    masks = np.stack([rock,(1-rock)*trees,np.zeros_like(z)],-1)
    masks = masks.reshape(-1,3)
    if reverse:
        masks = np.vstack([masks,[0,0,0]])
    idx = set_colours(mesh,'Mask',masks)
    uv = mesh.uv_layers.new(name='World10m')
    uv.data.foreach_set('uv',(v[idx,:2]/10).ravel())
    obj = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    print(name,len(faces),'tris, z',z.min(),z.max(),'rock',rock.mean(),flush=True)
    return obj


def ring():
    # v2 centre, rectangular cutout, 30 m buried overlap and 9 km perimeter.
    a = np.arange(2000)[:,None]*np.pi/1000
    u,w = np.cos(a),np.sin(a)
    edge = 1/np.maximum(abs(u)/1150,abs(w)/950)
    r = edge*(9000/edge)**np.linspace(0,1,300)[None,:]
    r = np.hstack([edge-30,r])
    x,y = 550+r*u,r*w
    # Use Cartesian noise throughout so +/- pi has no discontinuity.
    warp = 145*fbm(x/920,y/920,3,70)
    lift = np.zeros_like(x)
    for k,(dist,height,width) in enumerate(((2350,290,940),(3760,790,1320),
                                             (5550,980,1510),(7500,1370,1790))):
        offset = abs(r-dist+warp+89*perlin(x/710,y/710,30+k))
        amp = height*(1+.54*perlin(x/1550,y/1550,50+k))
        lift = np.maximum(lift,amp*np.maximum(0,1-offset/width))
    # Multifractal feedback suppresses fine relief in basins.
    ridges,weight = 0,1
    for k,scale in enumerate((810,405,202,101,50)):
        signal = (1-abs(perlin((x+warp*.32)/scale,y/scale,90+k)))**2*weight
        ridges += scale*.17*(signal-.43)
        weight = np.clip(signal*2.4,.15,1)
    channel = abs(fbm(u*27+warp/220,w*27+r/720,3,123))
    gullies = (1-sstep(.01,.16,channel))
    level = -305+118*(1-u)
    z = level+(lift+sstep(0,440,lift)*(ridges-36*gullies))*(1-.46*sstep(.55,.97,u))
    # A common limestone plinth and talus below the three cliffs.
    toe = np.hypot((x-5640)*1.4,np.maximum(abs(y-335)-795,0))
    bench = 561-.343*toe+114*fbm(x/290,y/235,4,139)+.73*ridges-18*gullies
    shelf = 150 - .44*abs(x-3040+warp*2) + .77*ridges + 75*fbm(x/490,y/430,3,174)
    z = np.maximum(z,np.maximum(bench,shelf - .38*np.maximum(abs(y+320)-950,0)))
    seam = sample(x[:,:2],y[:,:2])
    blend = sstep(0,740,r-edge)
    z = seam[:,1:]+blend*(z-seam[:,1:])
    z[:,:2] = seam-[12,.3]
    return surface('VentoRange',x,y,z,snow=.46*gullies,
                   trees=.63*(1-sstep(110,340,z-level)))


def tower(k,cx,cy,rx,ry,height,tilt):
    # Sweep the fractured cross-section up through irregular beds, then in
    # across the crown. Polar coordinates let cliffs carry true overhangs.
    a = np.arange(420)[:,None]*np.pi/210
    u,w = np.cos(a),np.sin(a)
    t = np.linspace(0,1,151)[None,:]
    h = np.minimum(t/.78,1)
    cap = np.maximum(0,(t-.78)/.22)
    seed = 210+30*k
    p,q = rx*u,ry*w
    joints = fbm(p/92,q/92,4,seed)
    split = 1-sstep(.015,.145,abs(fbm(p/76,q/76,2,seed+5)))
    flute = fbm(p/37+3.7*h,q/37-2.9*h,3,seed+8)
    crown = fbm(p/129,q/129,4,seed+12)
    chips = fbm(p/20+h*35,q/21-h*41,3,seed+21)
    bed = h*height+55*joints+11*flute+tilt*w*35
    ledges = np.zeros_like(bed)
    lip = np.zeros_like(bed)
    for altitude in (154,306,384,553,684,729):
        delta = bed-altitude+19*chips
        ledges += sstep(-7,7,delta)*(9+15*crown+7*flute)
        lip = np.maximum(lip,1-sstep(2,11,abs(delta)))
    radius = (1.015+.32*joints-.09*split+.165*flute+.115*(1-h)+.083*chips
              +.24*(1-sstep(.13,.35,h))-(.175+tilt*.12)*sstep(.76,1,h)-ledges/rx)
    radius *= 1-.99*cap
    block = (u**6+w**6)**(-1/6)
    x = cx+p*radius*block+tilt*h*59
    y = cy+q*radius*block+tilt*h*36
    z = 359+height*h-600*(1-sstep(0,.13,h))
    z = z + (183*crown+90*joints-83*split+tilt*w*139)*h**4*(1-cap)
    z += 68*cap+85*fbm(x/109,y/109,4,seed+17)*sstep(.65,1,h)
    snow = np.maximum(.52*lip,.75*split)*(1-.64*sstep(-.2,.3,flute+chips))
    return surface('Cima%d'%k,x,y,z,True,snow)


if '--preview-fbx' in sys.argv:
    bpy.ops.import_scene.fbx(filepath=str(OUT/'SM_VentoBackdrop_v3.fbx'),colors_type='LINEAR')
    backdrop = bpy.context.selected_objects[0]
    mesh = backdrop.data
    assert 'Mask' in mesh.color_attributes and 'World10m' in mesh.uv_layers
    assert np.allclose(backdrop.dimensions[:2],(18000,18000))
    assert len(mesh.polygons)==1579260
else:
    parts = [ring(),tower(0,5660,1029,270,286,696,-.72),
         tower(1,5570,348,324,349,863,.52),
         tower(2,5740,-399,295,321,635,-.38)]
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh = parts[0].data
    assert len(mesh.polygons)==1579260
    bpy.ops.export_scene.fbx(filepath=str(OUT/'SM_VentoBackdrop_v3.fbx'),use_selection=True,
                             apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',
                             axis_forward='-Y',axis_up='Z',bake_anim=False,
                             mesh_smooth_type='FACE',colors_type='LINEAR')
    print('EXPORTED',flush=True)


# CPU look development only. Distance-dependent airlight, hard sun and blue sky.
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 6
scene.cycles.max_bounces = 1
scene.cycles.use_denoising = True
scene.render.resolution_x,scene.render.resolution_y = 1440,810
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('Sky')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value = (.23,.44,.85,1)
mat = bpy.data.materials.new('Preview')
mat.use_nodes = True
tree = mat.node_tree
tree.nodes.clear()
def node(kind, **inputs):
    n = tree.nodes.new('ShaderNode'+kind)
    for key,value in inputs.items():
        if isinstance(value,bpy.types.NodeSocket):
            tree.links.new(value,n.inputs[key])
        else:
            n.inputs[key].default_value=value
    return n

attr = node('VertexColor')
attr.layer_name = 'Mask'
rgb = node('SeparateColor',Color=attr.outputs[0])
def blend(f,a,b):
    return node('MixRGB',Fac=f,Color1=a,Color2=b).outputs[0]
albedo = blend(rgb.outputs[0],(.86,.91,.99,1),(.24,.194,.163,1))
albedo = blend(rgb.outputs[1],albedo,(.055,.08,.09,1))
diff = node('BsdfDiffuse',Color=albedo)
haze = node('MapRange',Value=node('CameraData').outputs['View Distance'],
            **{'From Max':17200,'To Max':.94})
mix = node('MixShader',Fac=haze.outputs[0])
tree.links.new(diff.outputs[0],mix.inputs[1])
tree.links.new(node('Emission',Color=(.53,.74,1.15,1)).outputs[0],mix.inputs[2])
node('OutputMaterial',Surface=mix.outputs[0])
for model in (m,mesh):
    model.materials.clear()
    model.materials.append(mat)
bpy.ops.object.light_add(type='SUN',location=(0,0,2000))
sun = bpy.context.object
sun.data.energy = 6
sun.data.color = (1,.84,.67)
sun.rotation_euler = Vector((.43,-.83,-.48)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.data.clip_end = 30000
# UE first-person shot converted from centimetres and left-handed yaw.
eye_fp = (1005,7,-216.5)
aim_fp = Vector(eye_fp)+Vector((np.cos(np.radians(11)), np.sin(np.radians(11)),
                               np.tan(np.radians(-4))))
for name,eye,target,lens in [('first_person',eye_fp,aim_fp,18),
                             ('piste',(860,0,float(sample(860,0))+5),(5600,335,325),22),
                             ('towers',(1570,110,165),(5600,335,685),49),
                             ('range',(-270,-530,760),(5300,-1100,-380),17)]:
    if '--preview-fbx' in sys.argv and name!='first_person':
        continue
    cam.location = eye
    cam.rotation_euler = (Vector(target)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
    cam.data.lens = lens
    scene.render.filepath = str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)

