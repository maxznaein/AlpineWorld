"""Vento skier: dresses Unreal's UE5 mannequin (SKM_Manny_Simple, exported by Tools/export_mannequin.py) as the
orange-jacket skier of SourceArt/Vento/Reference/target_suncrest_piste.webp and authors its animations on the
UE5 mannequin skeleton (bone names, hierarchy and rest pose kept, so the result imports onto SK_Mannequin).

Run headless, pinned to P-cores:
  cmd /c start "" /affinity FFFF /wait /b "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b
      --factory-startup --python Tools/make_vento_skier.py -- build
  ... -- build final mesh-only  (keep animation FBXs and existing fabric maps)
  ... -- draft rider1 review    (close and third views only)
  ... -- render <tag>      (Cycles preview of the carving pose on a groomed slope, needs a prior build)
Outputs under SourceArt/Vento/Skier: SK_VentoSkier.fbx, SK_VentoSkier_LOD1.fbx, Anims/A_VentoSkier_*.fbx,
Textures/T_Skier_*.png, Source/VentoSkier.blend, previews/*.png.
Units: metres, Z up, character faces -Y (as the mannequin does), left = +X."""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = 'C:/AlpineWorld/Unreal'
OUT = ROOT + '/SourceArt/Vento/Skier'
SRC_FBX = OUT + '/Source/SKM_Manny_Simple.fbx'
BLEND = OUT + '/Source/VentoSkier.blend'
TEX = OUT + '/Textures'
ANIM_DIR = OUT + '/Anims'
PREVIEWS = OUT + '/previews'
HDRI = ROOT + '/SourceArt/Vento/Scanned/HDRI/snowy_hillside_4k.hdr'
PROGRESS = OUT + '/build.log'
FPS = 30

FWD = Vector((0, -1, 0))
LEFT = Vector((1, 0, 0))
UP = Vector((0, 0, 1))

# Bone families used to cut garments out of the mannequin body.
FAMILIES = ('torso', 'neck', 'head', 'arm', 'hand', 'leg', 'foot')

# Ski stack (rest pose, metres): boot sole sits below the mannequin sole, ski under the binding.
BOOT_SOLE_Z = -0.026
SKI_TOP_Z = -0.058
SKI_BASE_Z = -0.076
SKI_LEN = 1.70
POLE_LEN = 1.25


def log(msg):
    print('VENTO_SKIER', msg)
    with open(PROGRESS, 'a', encoding='utf-8') as fh:
        fh.write('skier-blender: ' + msg + '\n')


def family_of(bone):
    if bone.startswith(('pelvis', 'spine', 'clavicle')):
        return 'torso'
    if bone.startswith('neck'):
        return 'neck'
    if bone == 'head':
        return 'head'
    if bone.startswith(('upperarm', 'lowerarm')):
        return 'arm'
    if bone.startswith(('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')):
        return 'hand'
    if bone.startswith(('thigh', 'calf')):
        return 'leg'
    if bone.startswith(('foot', 'ball')):
        return 'foot'
    return None


# ----------------------------------------------------------------------------------------------- scene utils
def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply_modifier(obj, mod):
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def mesh_from_pydata(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    return link(bpy.data.objects.new(name, me))


def get_co(me):
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def set_co(me, co):
    me.vertices.foreach_set('co', co.astype(np.float64).ravel())
    me.update()


def get_normals(me):
    me.update()
    nr = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('normal', nr)
    return nr.reshape(-1, 3)


def edge_array(me):
    e = np.zeros(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', e)
    return e.reshape(-1, 2)


def taubin(co, edges, iters, lam=0.5, mu=-0.53, pin=None):
    """Volume-preserving smoothing (Taubin lambda/mu) - washes out the mannequin's panel lines."""
    n = len(co)
    deg = np.maximum(np.bincount(edges.ravel(), minlength=n), 1).astype(float)[:, None]
    for _ in range(iters):
        for f in (lam, mu):
            acc = np.zeros_like(co)
            np.add.at(acc, edges[:, 0], co[edges[:, 1]])
            np.add.at(acc, edges[:, 1], co[edges[:, 0]])
            new = co + (acc / deg - co) * f
            if pin is not None:
                new[pin] = co[pin]
            co = new
    return co


def family_weights(obj):
    me = obj.data
    names = {g.index: family_of(g.name) for g in obj.vertex_groups}
    fw = np.zeros((len(me.vertices), len(FAMILIES)))
    col = {f: i for i, f in enumerate(FAMILIES)}
    for v in me.vertices:
        for g in v.groups:
            fam = names.get(g.group)
            if fam:
                fw[v.index, col[fam]] += g.weight
    s = fw.sum(1, keepdims=True)
    return fw / np.maximum(s, 1e-6)


def fam(fw, name):
    return fw[:, FAMILIES.index(name)]


def vgroup_weights(obj, bone):
    vg = obj.vertex_groups.get(bone)
    w = np.zeros(len(obj.data.vertices))
    if vg is None:
        return w
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group == vg.index:
                w[v.index] = g.weight
    return w


def decimate_to(obj, tris):
    cur = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur <= tris:
        return
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.ratio = tris / cur
    mod.use_collapse_triangulate = True
    apply_modifier(obj, mod)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def assign_rigid(obj, weights):
    for g in list(obj.vertex_groups):
        obj.vertex_groups.remove(g)
    idx = list(range(len(obj.data.vertices)))
    for bone, w in weights.items():
        obj.vertex_groups.new(name=bone).add(idx, w, 'REPLACE')


def set_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def ensure_color(obj, values=None):
    """Per-vertex cavity/AO colour (white = open). Exported to FBX, used by the Blender and Unreal materials."""
    me = obj.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    n = len(me.vertices)
    vals = np.ones(n) if values is None else np.clip(values, 0, 1)
    rgba = np.repeat(vals[:, None], 4, axis=1)
    rgba[:, 3] = 1.0
    attr.data.foreach_set('color', rgba.ravel())


def world_uv(obj, tile=0.1):
    """Smart-project UVs, then rescale so 1 UV unit = `tile` metres everywhere (uniform fabric scale)."""
    me = obj.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        o.select_set(o == obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    a3 = sum(f.calc_area() for f in bm.faces)
    auv = 0.0
    for f in bm.faces:
        pts = [l[uvl].uv for l in f.loops]
        for i in range(1, len(pts) - 1):
            auv += abs((pts[i] - pts[0]).cross(pts[i + 1] - pts[0])) * 0.5
    k = math.sqrt(a3 / max(auv, 1e-9)) / tile
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv *= k
    bm.to_mesh(me)
    bm.free()


# ------------------------------------------------------------------------------------------------- textures
def periodic_noise(n, lo, hi, seed):
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    k = np.fft.fftfreq(n) * n
    r = np.sqrt(k[:, None] ** 2 + k[None, :] ** 2)
    mask = ((r >= lo) & (r <= hi)).astype(float)
    h = np.real(np.fft.ifft2(f * mask))
    return (h - h.mean()) / (h.std() + 1e-9)


def save_png(name, rgb, non_color):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = '{}/{}.png'.format(TEX, name)
    img.file_format = 'PNG'
    img.save()
    return img


def height_to_normal(h, strength):
    gy, gx = np.gradient(h)
    nx, ny = -gx * strength, -gy * strength
    nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5


def make_textures():
    """Tileable fabric/plastic normal maps (OpenGL green) + the ski topsheet, all 5 cm tiles except the ski."""
    os.makedirs(TEX, exist_ok=True)
    n = 1024
    y, x = np.mgrid[0:n, 0:n].astype(float)
    tex = {}
    # Ripstop nylon: plain weave (period 8 px = 0.4 mm) + ripstop grid every 128 px (6 mm) + soft crinkle.
    weave = np.sin(2 * np.pi * x / 8) * np.sin(2 * np.pi * y / 8)
    grid = np.exp(-((np.mod(x, 128) - 64) / 2.2) ** 2) + np.exp(-((np.mod(y, 128) - 64) / 2.2) ** 2)
    crinkle = periodic_noise(n, 3, 24, 1)
    tex['T_Skier_Nylon_N'] = height_to_normal(0.25 * weave + 0.9 * grid + 6.0 * crinkle, 0.9)
    # Twill (pants): diagonal ribs period 12 px + slub noise.
    twill = np.sin(2 * np.pi * (x + y) / 12) + 0.35 * np.sin(2 * np.pi * (x - y) / 6)
    tex['T_Skier_Twill_N'] = height_to_normal(0.8 * twill + 3.0 * periodic_noise(n, 4, 40, 2), 0.8)
    # Knit (neck gaiter): chevron rows.
    knit = np.abs(np.sin(np.pi * (y / 16 + np.abs(np.mod(x, 16) - 8) / 16)))
    tex['T_Skier_Knit_N'] = height_to_normal(2.0 * knit + 1.0 * periodic_noise(n, 8, 64, 3), 1.2)
    # Pebbled synthetic leather (gloves).
    peb = np.abs(periodic_noise(n, 30, 70, 4))
    tex['T_Skier_Leather_N'] = height_to_normal(-2.5 * peb + 1.5 * periodic_noise(n, 2, 16, 5), 1.0)
    # Matte plastic grain (helmet, boots, backpack panels).
    tex['T_Skier_Grain_N'] = height_to_normal(1.2 * periodic_noise(n, 60, 200, 6), 0.6)
    # Webbing: ribs across the strap (UV v runs along the strap).
    web = np.sin(2 * np.pi * y / 10) + 0.4 * np.sin(2 * np.pi * x / 5)
    tex['T_Skier_Webbing_N'] = height_to_normal(web + 0.8 * periodic_noise(n, 4, 30, 7), 1.0)
    for name, rgb in tex.items():
        save_png(name, rgb, True)
    save_png('T_Skier_SkiTop_D', ski_topsheet(), False)
    log('textures written to ' + TEX)


def srgb(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def ski_topsheet():
    """Topsheet 256 (across) x 2048 (along, v=0 tail .. 1 tip): lime with black mountain logo + pinstripes."""
    w, h = 256, 2048
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u /= w
    v /= h
    img = np.zeros((h, w, 3))
    img[:] = srgb((187, 234, 14))
    img += (periodic_noise(256, 20, 80, 8)[np.mod(np.arange(h), 256)][:, :, None] * 0.004)
    orange = srgb((19, 23, 27))
    grey = srgb((120, 124, 130))
    white = srgb((235, 235, 235))
    stripe = (np.abs(u - 0.13) < 0.012) | (np.abs(u - 0.87) < 0.012)
    img[stripe & (v > 0.25) & (v < 0.78)] = grey
    img[(u < 0.04) | (u > 0.96)] = orange   # bevelled top edge reads as a black sidewall line

    def mountain(v0, size, flip):
        """Two overlapping triangles (the AlpineWorld mark) centred across the ski."""
        for cx, cy, s in ((0.42, v0, size), (0.62, v0 + size * 0.15 * flip, size * 0.75)):
            dv = (v - cy) * flip
            inside = (dv > 0) & (dv < s) & (np.abs(u - cx) < (s - dv) * 2.6)
            img[inside] = orange
            edge = (dv > 0) & (dv < s) & (np.abs(np.abs(u - cx) - (s - dv) * 2.6) < 0.02)
            img[edge] = white * 0.9

    mountain(0.12, 0.07, 1)
    mountain(0.86, 0.05, 1)
    chev = (np.abs(np.mod(v * 40 + np.abs(u - 0.5) * 6, 1) - 0.5) < 0.07) & (v > 0.30) & (v < 0.40)
    img[chev] = orange
    img[(v > 0.52) & (v < 0.53) & (np.abs(u - 0.5) < 0.3)] = white * 0.8
    for t in (.09,.70,.77):
        img[(abs(v-t-.05*u)<.022) & (u>.04) & (u<.96)] = orange
    return np.clip(img, 0, 1)


# ------------------------------------------------------------------------------------------------ materials
def tex_node(nt, name, non_color):
    node = nt.nodes.new('ShaderNodeTexImage')
    path = '{}/{}.png'.format(TEX, name)
    img = bpy.data.images.get(name + '.png') or bpy.data.images.load(path, check_existing=True)
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    node.image = img
    return node


def make_material(name, rgb, rough, normal=None, tile=2.0, nstrength=1.0, sheen=0.0, coat=0.0, metal=0.0,
                  base_tex=None, use_cavity=False, spec=0.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Specular IOR Level'].default_value = spec
    if sheen:
        bsdf.inputs['Sheen Weight'].default_value = sheen
        bsdf.inputs['Sheen Roughness'].default_value = 0.4
    if coat:
        bsdf.inputs['Coat Weight'].default_value = coat
        bsdf.inputs['Coat Roughness'].default_value = 0.25
    col = (*rgb, 1.0)
    base = None
    if base_tex:
        t = tex_node(nt, base_tex, False)
        base = t.outputs['Color']
    if use_cavity:
        attr = nt.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        if base is not None:
            nt.links.new(base, mix.inputs['A'])
        else:
            mix.inputs['A'].default_value = col
        nt.links.new(attr.outputs['Color'], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    elif base is not None:
        nt.links.new(base, bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = col
    if normal:
        uv = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (tile, tile, tile)
        nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])
        t = tex_node(nt, normal, True)
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nstrength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def face_texture():
    # Front projection in millimetres. Feather the beard line and vary
    # strand direction across the jaw, upper lip and under the lower lip.
    z,x=np.mgrid[1538:1750:768j,-106:106:768j]
    u=np.abs(x)
    def spot(cx,cz,w,h):
        return np.exp(-((u-cx)/w)**2-((z-cz)/h)**2)
    rng=np.random.default_rng(51)
    grain=rng.normal(size=x.shape)
    beard=np.clip((1574+.010*u*u-z)/13+.18*grain,0,1)
    beard=np.maximum(beard,spot(0,1578,11,5))
    moustache=np.exp(-((z-1607+.009*u*u)/6)**2-(u/32)**6)
    hair=np.maximum(beard,moustache)
    strands=rng.random(x.shape)
    for i in range(1,6):
        strands=np.maximum(strands,np.roll(strands,1,0)*.96)
        if i%2:
            strands=np.where(x>0,np.roll(strands,1,1),np.roll(strands,-1,1))
    shade=1-.23*spot(0,1616,19,4)-.22*spot(0,1585,18,4)-.17*spot(29,1596,4,6)
    shade*=1-.24*spot(64,1607,16,28)-.18*spot(0,1657,69,11)
    shade*=1-hair*np.clip(.48+1.7*(strands-.75)+.12*grain,.15,.87)
    rgb=np.array([.75,.49,.37])+grain[:,:,None]*.025
    rgb[:,:,0]+=.07*(spot(45,1634,28,17)+spot(0,1626,17,10))
    save_png('T_Skier_Face_D',np.clip(rgb*shade[:,:,None],0,1),False)


def make_materials():
    m = {}
    m['jacket'] = make_material('M_Skier_Jacket', srgb((209, 71, 12)), 0.56, 'T_Skier_Twill_N', 1.3, 0.24,
                                sheen=0.09)
    m['pants'] = make_material('M_Skier_Pants', srgb((34, 42, 62)), 0.75, 'T_Skier_Twill_N', 2.0, 0.7,
                               sheen=0.13)
    m['boot'] = make_material('M_Skier_Boot', srgb((22, 22, 24)), 0.35, 'T_Skier_Grain_N', 2.0, 0.3, coat=0.3)
    m['boot_accent'] = make_material('M_Skier_BootAccent', srgb((226, 96, 20)), 0.35, 'T_Skier_Grain_N', 2.0,
                                     0.3, coat=0.3)
    m['buckle'] = make_material('M_Skier_Buckle', srgb((170, 172, 176)), 0.3, metal=1.0, use_cavity=False)
    m['helmet'] = make_material('M_Skier_Helmet', srgb((16, 16, 18)), 0.5, 'T_Skier_Grain_N', 2.0, 0.4,
                                coat=0.15)
    m['lens'] = make_material('M_Skier_GoggleLens', srgb((255, 120, 20)), 0.027, metal=0.93, use_cavity=False)
    m['frame'] = make_material('M_Skier_GoggleFrame', srgb((20, 20, 22)), 0.6, 'T_Skier_Webbing_N', 4.0, 0.5)
    m['glove'] = make_material('M_Skier_Glove', srgb((22, 21, 21)), 0.41, 'T_Skier_Leather_N', 3.0, 0.7,
                               sheen=0.1)
    m['gaiter'] = make_material('M_Skier_Gaiter', srgb((28, 32, 44)), 0.85, 'T_Skier_Knit_N', 2.0, 0.8,
                                sheen=0.5)
    m['pack'] = make_material('M_Skier_Backpack', srgb((22, 34, 56)), 0.7, 'T_Skier_Nylon_N', 2.0, 0.7,
                              sheen=0.2)
    m['webbing'] = make_material('M_Skier_Webbing', srgb((18, 18, 20)), 0.8, 'T_Skier_Webbing_N', 1.0, 1.0)
    m['logo'] = make_material('M_Skier_Logo', srgb((225, 225, 225)), 0.6, use_cavity=False)
    m['skitop'] = make_material('M_Skier_SkiTop', (1, 1, 1), 0.3, base_tex='T_Skier_SkiTop_D', coat=0.6,
                                use_cavity=False)
    m['skibase'] = make_material('M_Skier_SkiBase', srgb((20, 20, 22)), 0.25, use_cavity=False)
    m['steel'] = make_material('M_Skier_Steel', srgb((180, 182, 186)), 0.25, metal=1.0, use_cavity=False)
    m['binding'] = make_material('M_Skier_Binding', srgb((28, 28, 30)), 0.35, coat=0.3, use_cavity=False)
    m['pole'] = make_material('M_Skier_Pole', srgb((30, 30, 34)), 0.3, metal=0.6, coat=0.4, use_cavity=False)
    m['grip'] = make_material('M_Skier_PoleGrip', srgb((15, 15, 16)), 0.8, 'T_Skier_Grain_N', 3.0, 0.8)
    face_texture()
    m['Skin']=make_material('M_Skier_Skin',(1,1,1),.54,'T_Skier_Grain_N',5,.4,base_tex='T_Skier_Face_D')
    for key,color in [('Lip',(139,76,62)),('Mouth',(49,24,20))]:
        m[key]=make_material('M_Skier_'+key,srgb(color),.56,'T_Skier_Grain_N',3,.32)
    return m


# ------------------------------------------------------------------------------------------- mannequin import
class Rig:
    """Mannequin armature plus rest data (armature space == world space, metres)."""

    def __init__(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=SRC_FBX, automatic_bone_orientation=False)
        self.arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        self.body = next(o for o in bpy.data.objects if o.type == 'MESH')
        empties = [o for o in bpy.data.objects if o.type == 'EMPTY']
        for o in (self.arm, self.body):
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        for e in empties:
            bpy.data.objects.remove(e)
        for o in bpy.context.view_layer.objects:
            o.select_set(o in (self.arm, self.body))
        bpy.context.view_layer.objects.active = self.arm
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        self.body.parent = self.arm
        self.arm.name = 'root'          # exported as the mannequin's root bone
        self.arm.data.name = 'root'
        self.rest = {b.name: b.matrix_local.copy() for b in self.arm.data.bones}
        self.head = {b.name: b.head_local.copy() for b in self.arm.data.bones}
        self.order = []

        def walk(b):
            self.order.append(b)
            for c in b.children:
                walk(c)
        for b in self.arm.data.bones:
            if b.parent is None:
                walk(b)
        self.body_fw = family_weights(self.body)
        self.body_co = get_co(self.body.data)
        hw = fam(self.body_fw, 'head') > 0.5
        hc = self.body_co[hw]
        self.head_min, self.head_max = hc.min(0), hc.max(0)
        self.eye_z = self.head_max[2] - 0.112
        log('rig: {} bones, body {} tris, head z {:.3f}-{:.3f}, eye z {:.3f}'.format(
            len(self.order), tri_count(self.body), self.head_min[2], self.head_max[2], self.eye_z))

    def h(self, name):
        return self.head[name].copy()

if sys.argv[-1]=='inspect':
    r=Rig()
    for b in r.order:
        print(b.name, b.parent.name if b.parent else '-', tuple(round(x,3) for x in r.h(b.name)))


from math import sin, cos, pi, sqrt, exp, radians
V = Vector
I = Matrix.Identity(3)
X, Y, Z = LEFT, -FWD, UP
sides = [(1,'_l'),(-1,'_r')]


def rot(axis, degrees):
    return Matrix.Rotation(radians(degrees), 3, axis)


def blend(a,b,t):
    t = min(1,max(0,t))
    t = t*t*(3-2*t)
    return {a:1-t,b:t}


class Surface:
    """Append swept sections with physical UVs and a weight map per section."""
    def __init__(self):
        self.xyz, self.faces, self.weights, self.uv, self.ids = [], [], [], [], []
        self.fp = False
        self.include = True

    def loft(self, rings, mat, bones, caps=True, top=False):
        if self.fp and not self.include:
            return
        n = len(rings[0])
        base = len(self.xyz)
        length = 0
        for i,row in enumerate(rings):
            w = bones[i] if isinstance(bones,list) else bones
            self.weights.extend([w if isinstance(w,dict) else {w:1}]*n)
            self.xyz.extend(row)
            if not i:
                continue
            prev = rings[i-1]
            end = length + sum((a-b).length for a,b in zip(row,prev))*10/n
            u = 0
            for j in range(n):
                k = (j+1)%n
                a,b = base+(i-1)*n+j,base+(i-1)*n+k
                self.faces.append((a,b,b+n,a+n))
                v = u+(row[k]-row[j]).length*10
                if top and j==0:
                    self.ids.append('skitop')
                    l,h = (i-1)/(len(rings)-1),i/(len(rings)-1)
                    self.uv.extend([(0,l),(1,l),(1,h),(0,h)])
                else:
                    self.ids.append(mat)
                    self.uv.extend([(u,length),(v,length),(v,end),(u,end)])
                u = v
            length=end
        if caps:
            for start in [base,len(self.xyz)-n]:
                self.faces.append(tuple(range(start,start+n)))
                self.ids.append(mat)
                self.uv.extend([(cos(2*pi*j/n),sin(2*pi*j/n)) for j in range(n)])

    def finish(self,name,arm,mats):
        obj=mesh_from_pydata(name,self.xyz,self.faces)
        me=obj.data
        keys=list(dict.fromkeys(self.ids))
        for key in keys:
            me.materials.append(mats[key])
        for p,key in zip(me.polygons,self.ids):
            p.material_index=keys.index(key)
            p.use_smooth=len(p.vertices)==4 and key not in ('skitop','skibase')
        me.uv_layers.new().data.foreach_set('uv',np.array(self.uv,dtype=np.float32).ravel())
        bm=bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        groups={}
        for i,w in enumerate(self.weights):
            for b,val in w.items():
                if val>0:
                    assert b in arm.data.bones
                    if b not in groups:
                        groups[b]=obj.vertex_groups.new(name=b)
                    groups[b].add([i],val,'REPLACE')
        obj.parent=arm
        obj.modifiers.new('Manny','ARMATURE').object=arm
        log(name+' triangles '+str(tri_count(obj)))
        return obj


def power(x,k):
    return math.copysign(abs(x)**k,x)


def oval(c,rx,ry,n=32,q=I,k=1):
    return [V(c)+q@V((rx*power(cos(a),k),ry*power(sin(a),k),0)) for a in (2*pi*j/n for j in range(n))]


def pad(c,d,mat,b,q=I,k=.45,n=16):
    profiles = [(-.99,.72),(-.84,.94),(-.54,1),(.54,1),(.84,.94),(.99,.72)]
    if k==1:
        profiles=[(sin(i*pi/14),cos(i*pi/14)) for i in range(-6,7)]
    g.loft([oval(V(c)+q@Z*(d[2]*t/2),d[0]*f/2,d[1]*f/2,n,q,k) for t,f in profiles],mat,b)


def pipe(path,r,mat,b,n=8,flat=1,ref=None):
    points=list(map(V,path))
    rings=[]
    for i,p in enumerate(points):
        axis=(points[min(i+1,len(points)-1)]-points[max(i-1,0)]).normalized()
        if ref is None:
            ref=X if abs(axis.x)<.9 else Y
        side=axis.cross(ref).normalized()
        ref=side.cross(axis)
        radius=r[i] if isinstance(r,list) else r
        rings.append([p+radius*(cos(a)*ref+sin(a)*flat*side) for a in (2*pi*j/n for j in range(n))])
    g.loft(rings,mat,b)


def stitches(path,b,mat='thread'):
    for a,c in zip(path,path[1:]):
        count=max(1,int((c-a).length/.006))
        for j in range(count):
            pipe([a.lerp(c,j/count),a.lerp(c,(j+.63)/count)],.00085,mat,b,4)


def sleeve_fold(t,a,side):
    # Broad paired ridges and valleys, oblique around the arm and tapered at the tape.
    d=0
    for i,(center,width,height) in enumerate(((.44,.052,.007),(.565,.044,.008),
                                              (.68,.041,.005),(.814,.035,.005),(.89,.024,.004))):
        phase=a+side*(.95*i+.54)+.38
        x=(t-center-.035*sin(phase)-.012*cos(2*phase))/(width*.73)
        d+=height*(.7+.3*cos(phase))*(math.exp(-x*x)-.86*math.exp(-2*(x-.99)**2))
    for i,c in enumerate((.22,.33,.39)):
        h=(t-c-.06*sin(a+i*2+side))/.025
        d+=.003*(exp(-h*h)-exp(-2*(h-.8)**2))
    return (1.55 if g.fp else 1.85)*d+.004*sin(4*a+16*t)*exp(-((t-.31)/.14)**2)+.004*cos(7*a+side)*math.exp(-((t-.865)/.057)**2)


def cloth(profile,mat,bones,amp,seed,n=40,steps=54,fold=None):
    # Crossed compression wrinkles, bias creases and low-frequency drape.
    ts,centers,rx,ry=zip(*profile)
    rings=[]
    weights=[]
    for i in range(steps+1):
        t=i/steps
        j=min(len(ts)-2,int(np.searchsorted(ts,t,side='right'))-1)
        f=(t-ts[j])/(ts[j+1]-ts[j])
        center=centers[j].lerp(centers[j+1],f)
        axis=(centers[j+1]-centers[j]).normalized()
        if 0<j<len(ts)-2:
            axis=(centers[j+1]-centers[j-1]).normalized().lerp((centers[j+2]-centers[j]).normalized(),f).normalized()
        u=axis.cross(Y).normalized()
        v=axis.cross(u)
        row=[]
        for l in range(n):
            a=2*pi*l/n
            if fold:
                d=fold(t,a,seed)
            else:
                p=a+seed
                h=t*47+3*sin(2*p+7*t)+1.6*sin(3*p-14*t)
                wrinkle=sin(h)+.38*sin(2*h+.7)+.55*sin(77*t+4*cos(p*3+6*t))
                drape=sin(5*p+5*t)+.6*cos(9*p-8*t)
                d=amp*(.48*drape+wrinkle*(.3+.55*sin(t*9+p)**2))*min(1,.22+18*min(t,1-t))
            row.append(center+u*cos(a)*(rx[j]*(1-f)+rx[j+1]*f+d)+v*sin(a)*(ry[j]*(1-f)+ry[j+1]*f+d))
        rings.append(row)
        weights.append(bones(t))
    g.loft(rings,mat,weights)
    for l in (0,n//2):
        pipe([row[l] for row in rings],.00155,'seam' if mat=='jacket' else 'pack',weights,5)
    for idx in (1,-2):
        pipe(rings[idx]+rings[idx][:1],.002,'seam' if mat=='jacket' else 'pack',weights[idx],6)
    return rings,weights


def outfit():
    g.include=False
    spine='spine_05'
    def torso(t):
        return blend('pelvis',spine,(t-.07)/.58)
    shape=[(0,.911,.222,.198),(.035,.93,.221,.192),(.24,1.02,.203,.162),
           (.42,1.13,.166,.127),(.69,1.31,.211,.158),(.88,1.435,.238,.14),
           (.96,1.486,.18,.108),(1,1.515,.115,.09)]
    def tension(t,a,seed):
        # Chest webbing compresses the shell along the two load paths.
        x=abs(cos(a))
        pull=exp(-((x-.65)/.13)**2-((t-.74)/.21)**4)
        d=-.012*pull+.004*sin(38*t+8*x)*pull
        for center,tilt in ((.23,.075),(.34,-.062),(.43,.048),(.62,-.035)):
            h=(t-center-tilt*cos(a+.3)-.023*sin(3*a+t*7))/.024
            d+=(.005+.004*sin(a)**2)*(exp(-h*h)-.9*exp(-2*(h-.96)**2))
        return d+.003*sin(7*a+8*t)
    rows,w=cloth([(t,V((0,-.017,z)),a,b) for t,z,a,b in shape],'jacket',torso,0,1,56,64,tension)
    for s,_ in sides:
        j=0 if s<0 else 28
        cord=[rows[2][(j+i)%56]+X*s*.003 for i in range(-2,3)]
        pipe(cord,.002,'webbing',w[2])
        pad(cord[2],(.014,.024,.012),'binding',w[2])
        pipe([cord[2],cord[2]+V((s*.009,.012,-.041)),cord[3]],.002,'frame',w[2])
    zipline=[row[14]-Y*.002 for row in rows]
    pipe(zipline,.006,'frame',w,8)
    for j in (11,17):
        pipe([row[j]-Y*.002 for row in rows[35:50]],.004,'webbing',w[35:50])
        pad(rows[49][j]-Y*.008,(.009,.008,.033),'binding',w[49])
    hood=[]
    for i in range(20):
        t=i/19
        ring=oval((0,.037,1.398+.151*t),.155+.018*sin(pi*t),.174+.012*sin(pi*t),56)
        hood.append([p+Z*(p.y*.20+.009*sin(j*.57+5*t)) + X*.009*sin(14*t+j*.33) for j,p in enumerate(ring)])
    g.loft(hood,'jacket',spine,caps=False)
    pipe(hood[-1]+hood[-1][:1],.005,'seam',spine)
    join=hood[-1][42]-Y*.005
    pipe([zipline[51],zipline[55]-Y*.008,join],.006,'frame',spine)
    pad(join-Z*.014,(.015,.012,.029),'binding',spine)
    for j in (39,45):
        anchor=hood[-1][j]-Y*.005-Z*.01
        pad(anchor,(.017,.014,.012),'binding',spine)
        pipe([anchor,anchor-Y*.028-Z*.035,anchor+X*.012],.002,'webbing',spine)
    # Hydration pack, bound edges and compression straps
    pad((0,.177,1.247),(.32,.184,.466),'pack',spine,k=.62,n=32)
    pad((0,.251,1.249),(.263,.092,.362),'pants',spine,k=.65,n=32)
    for s,_ in sides:
        pipe([(s*.146,.19,1.08),(s*.148,.15,1.40),(s*.136,.072,1.492),
              (s*.145,-.014,1.519),(s*.139,-.15,1.44),(s*.144,-.159,1.34),
              (s*.158,-.109,1.22),(s*.183,-.013,1.137),(s*.147,.166,1.11)],
             [.023,.03,.035,.036,.035,.031,.023,.018,.018],'pack',spine,14,.35)
        rail=[V((s*x,y,z)) for x,y,z in [(.145,-.025,1.529),(.139,-.162,1.443),
              (.144,-.173,1.34),(.158,-.12,1.22),(.183,-.021,1.137)]]
        pipe(rail,.012,'webbing',spine,8,.22,X)
        for sign in (-1,1):
            pipe([p+X*sign*.018 for p in rail[:4]],.0018,'binding',spine,6)
        pipe([(s*.096,.276,1.09),(s*.126,.271,1.16),(s*.124,.269,1.37),(s*.082,.266,1.422),(0,.267,1.429)],.005,'webbing',spine)
        for z in (1.145,1.34):
            pad((s*.149,.219,z),(.033,.13,.024),'webbing',spine)
        pad((s*.142,-.165,1.355),(.046,.024,.042),'binding',spine)
    pipe([(-.15,-.164,1.35),(0,-.19,1.35),(.15,-.164,1.35)],.013,'webbing',spine,10,.32,Z)
    pad((.019,-.19,1.35),(.048,.019,.033),'binding',spine)
    pad((0,-.016,.923),(.363,.269,.193),'pants','pelvis',k=.82,n=32)
    for sign,_ in sides:
        pad((sign*.079,.048,.92),(.196,.195,.198),'pants','pelvis',k=1,n=24)
    helmet()


def helmet():
    b='head'
    # Jaw sections in mm, from chin to temple. Sculpt the front surface
    # continuously so the cheek and bridge share normals with the muzzle.
    profile=[(1544,13,-89,33),(1549,32,-71,56),(1562,53,-44,85),
             (1578,66,-24,103),(1594,72,-18,110),(1618,78,-14,111),
             (1644,87,-10,112),(1670,88,-7,115),(1740,88,-5,109)]
    rows=[]
    heights,*dimensions=zip(*profile)
    for z in list(range(1544,1668,2))+[1690,1740]:
        width,cy,depth=[np.interp(z,heights,values) for values in dimensions]
        row=[]
        for i in range(96):
            a=(i-48)*pi/48
            x=width*sin(a)
            y=cy-depth*cos(a)
            if cos(a)>0:
                u=abs(x)
                def bell(cx,cz,w,h):
                    return exp(-((u-cx)/w)**2-((z-cz)/h)**2)
                y-=12*bell(43,1640,22,22)+6*bell(0,1597,31,17)+5*bell(0,1560,20,11)
                y-=24*bell(0,1646,10,28)+16*bell(0,1625,12,9)+12*bell(13,1622,7,7)
                y+=4*bell(29,1597,6,9)+3*bell(0,1579,19,5)
            row.append(V((x,y,z))*.001)
        rows.append(row)
    start=len(g.faces)
    uv_start=len(g.uv)
    g.loft(rows,'Skin',b)
    g.uv[uv_start:]=[((g.xyz[i].x+.106)/.212,(g.xyz[i].z-1.538)/.212)
                     for face in g.faces[start:] for i in face]
    for sign in (-1,1):
        pad((sign*.010,-.139,1.620),(.009,.004,.004),'Mouth',b,k=1)
        pipe([(sign*x,y,z) for x,y,z in [(.079,-.028,1.64),(.072,-.057,1.586),(.05,-.061,1.551),(0,-.063,1.539)]],
             .009,'webbing',b,10,.45)
    for dz,radius,mat in [(.0025,.0036,'Lip'),(-.0025,.0038,'Lip'),(0,.0014,'Mouth')]:
        line=[]
        radii=[]
        for j in range(-12,13):
            u=j/12
            line.append(V((.029*u,-.134+.019*u*u-(.002 if not dz else 0),1.595-.0018*u*u+dz*(1-u*u)+.0006*sin(8*abs(u)))))
            radii.append(radius*(1-.87*u*u))
        pipe(line,radii,mat,b)
    neck=[]
    weights=[]
    for j in range(16):
        t=j/15
        ring=oval((0,-.006,1.426+.146*t),.087,.093,40)
        neck.append([p+V((p.x,p.y,0))*(.08*sin(21*t+.9*sin(i*.48))+.14*(1-t))
                     for i,p in enumerate(ring)])
        weights.append(blend('spine_05',b,t))
    g.loft(neck,'gaiter',weights)
    c=V((0,-.004,1.691))
    rows=[]
    for j in range(18):
        a=j/18*pi/2
        row=oval(c+Z*.143*sin(a),.125*cos(a),.151*cos(a),56,k=.87)
        rows.append([p-Z*(.019+.39*p.y)*cos(a)**4 for p in row])
    g.loft(rows,'helmet',b)
    for i in (0,2):
        pipe(rows[i]+rows[i][:1],.003,'frame',b)
    for side in (-1,1):
        line=[row[42+side*4] for row in rows[:15]]
        pipe(line,.0018,'binding',b)
        for j in (3,7):
            path=[rows[j][42+side*i] for i in (1,2,3)]
            pipe(path,.005,'frame',b,10,.6,Z)
            pipe([p-Y*.003 for p in path],.0035,'vent',b,10,.65,Z)
    for s,_ in sides:
        pad((.098*s,.005,1.65),(.045,.118,.142),'frame',b,k=.75)
        for j in range(3):
            a=(.29+.38*j)*s
            # Flush recess liner follows the compound curvature of the shell.
            path=[]
            for i in range(7):
                phi=pi/2-abs(a)
                theta=-.68+.074*i
                p=V((s*.125*cos(phi)*power(cos(theta),.87),.151*cos(phi)*power(sin(theta),.87),.143*sin(phi)))
                path.append(c+p-Z*(.019+.39*(c.y+p.y))*cos(phi)**4)
            pipe(path,.009,'vent',b,10,.27,V((s*cos(a),0,-abs(sin(a)))))
    strap=oval(c-Z*.012,.13,.156,56,k=.86)
    strap=strap[-5:]+strap[:34]
    for dz in (-.019,.019):
        pipe([p+Z*dz for p in strap],.002,'binding',b)
    for s,_ in sides:
        pad((s*.125,-.043,1.679),(.013,.045,.037),'binding',b)
        pipe([(s*.046,-.145,1.733),(s*.051,-.124,1.768),(s*.056,-.081,1.800),
              (s*.057,-.018,1.822),(s*.055,.045,1.815)],.002,'frame',b)
    pipe(strap,.023,'frame',b,12,.21,Z)
    # Curved cylindrical shield with a raised nose bridge.
    for scale,mat,off in [(1.09,'frame',0),(1,'lens',.011)]:
        rows=[]
        for j in range(41):
            u=j/20-1
            a=u*1.18*scale
            x=.118*sin(a)
            y=-.053-.099*cos(a)-off
            h=.044*scale*sqrt(1-.82*u**6)
            z=1.69+.006*(1-u*u)
            low=z-h+.023*exp(-(u/.20)**2)
            rows.append([V((x,y+.006*v*v+dy,low+(z+h-low)*(v+1)/2))
                         for v,dy in [(-1,0),(-.6,0),(0,0),(.6,0),(1,0),(1,.013),(-1,.013)]])
        g.loft(rows,mat,b)
        if mat=='lens':
            border=[row[0] for row in rows]+[row[4] for row in reversed(rows)]
            pipe(border+border[:1],.004,'frame',b,10)


def limbs(s,suf):
    g.include=True
    a,e,h=['upperarm'+suf,'lowerarm'+suf,'hand'+suf]
    A,E,H=map(r.h,(a,e,h))
    def sleeve(t):
        return blend(a,e,(t-.375)/.27)
    profile=[(0,A+(A-E)*.22,.04),(.055,A+(A-E)*.13,.08),(.15,A.lerp(E,.11),.095),
             (.27,A.lerp(E,.42),.086),(.36,A.lerp(E,.68),.074),(.49,E,.077),(.62,E.lerp(H,.26),.079),
             (.86,E.lerp(H,.72),.068),(.92,E.lerp(H,.81),.064),(.96,E.lerp(H,.86),.056),(1,E.lerp(H,.9),.054)]
    d=pose('FP',0)
    axis=(H-E).normalized()
    u=axis.cross(Y).normalized()
    v=axis.cross(u)
    def upward(j):
        angle=2*pi*j/40
        return (d[e].to_3x3()@(u*cos(angle)+v*sin(angle))).z
    j=max(range(40),key=upward)
    def tailored(t,angle,side):
        # The sewn tape stiffens the fabric locally.
        under_zip=math.exp(10*(cos(angle-2*pi*j/40)-1)-((t-.65)/.15)**6)
        return sleeve_fold(t,angle,side)*(1-.72*under_zip)
    rows,w=cloth([(t,p,d,d*1.04) for t,p,d in profile],'jacket',sleeve,0,s,fold=tailored)
    for idx in (8,9):
        pipe(rows[idx]+rows[idx][:1],.0016,'seam',w[idx],6)
    outer=20 if s>0 else 0
    for l,k in [(11,20)]:
        line=[row[outer]+X*s*.002 for row in rows[l:k]]
        pipe(line,.005,'frame',w[l:k])
        pad(line[-1],(.012,.014,.027),'binding',w[k-1])
    glove(s,H,h)
    # Sew the pocket tape onto the upper face in the downhill stance.
    # Offset the hardware above the shell.
    normal=(rows[40][j]-sum(rows[40],V((0,0,0)))/40).normalized()
    across=axis.cross(normal).normalized()
    basis=Matrix((across,axis,normal)).transposed()
    path=[row[j]+normal*.001 for row in rows[30:41]]
    pipe(path,.008,'frame',w[30:41],12,.26,across)
    for sign in (-1,1):
        pipe([p+normal*.002+across*sign*.005 for p in path],.0008,'binding',w[30:41],6)
    for i,(p,c) in enumerate(zip(path,path[1:])):
        for f in (.15,.48,.81):
            mid=p.lerp(c,f)+normal*.0021
            pipe([mid-across*.002,mid+across*.002],.001,'thread',w[30+i],5)
    slider=path[-1]+normal*.004
    pad(slider,(.014,.019,.006),'steel',e,basis)
    tab=slider+normal*.005
    pull_basis=basis@rot('Z',s*33)
    pull=pull_basis@Y
    lateral=pull_basis@X
    pipe([tab+lateral*x-pull*y for x,y in [(-.004,0),(0,-.003),(.004,0),(.004,.012),(-.004,.012),(-.004,0)]],.0016,'buckle',e)
    pad(tab-pull*.022,(.01,.024,.004),'binding',e,pull_basis)
    # Cuff binding and hook-and-loop wrap follow the sleeve circumference.
    band=[]
    for i in (49,50,52,53):
        center=sum(rows[i],V((0,0,0)))/40
        band.append([center+(p-center)*(1.04 if i in (49,53) else 1.085) for p in rows[i]])
    g.loft(band,'webbing',e,caps=False)
    for row in (band[0],band[-1]):
        pipe(row+row[:1],.0015,'binding',e,6)
    pad(band[1][j]+normal*.002,(.049,.025,.006),'frame',e,basis)
    stitches([band[1][(j+k)%40]+normal*.005 for k in range(-2,3)],e)
    t,k,f=['thigh'+suf,'calf'+suf,'foot'+suf]
    T,K,F=map(r.h,(t,k,f))
    profile=[(0,T+Z*.045,.071,.091),(.17,T.lerp(K,.21),.101,.127),
             (.3,T.lerp(K,.45),.096,.12),(.48,T.lerp(K,.82),.081,.095),
             (.6,K,.085,.095),(.68,K.lerp(F,.19),.079,.087),
             (.79,K.lerp(F,.43),.09,.097),(.93,K.lerp(F,.75),.084,.09),
             (1,K.lerp(F,.84),.087,.095)]
    def leg(x):
        return blend(t,k,(x-.49)/.22) if x<.7 else blend(k,f,(x-.70)/.24)
    def stretch(x,a,side):
        d=.0028*sin(5*a+6*x)+.002*cos(9*a-7*x)
        for i,c in enumerate((.39,.47,.54,.64,.71,.86,.92)):
            u=(x-c-.036*sin(a+side*2.4*i)-.012*cos(2*a+i))/.022
            d+=(.006+.005*cos(a+i)**2)*(exp(-u*u)-.87*exp(-2*(u-.91)**2))
        return d
    legs,lw=cloth(profile,'pants',leg,0,s,40,80,stretch)
    for i in (76,79):
        pipe(legs[i]+legs[i][:1],.0025,'pack',lw[i],6)
    # Contour the gusset and flap to the quadriceps.
    outer=0 if s>0 else 20
    def pocket(i,offset):
        return [legs[i][(outer+j)%40]+s*X*offset for j in range(-4,5)]
    panels=[]
    for i in range(16,33):
        edge=pocket(i,.014 if 16<i<32 else .005)
        panels.append(edge+list(reversed(pocket(i,-.004))))
    g.loft(panels,'pants',t)
    g.loft([pocket(i,.02)+list(reversed(pocket(i,.008))) for i in range(16,21)],'pack',t)
    pipe(pocket(17,.021),.003,'frame',t)
    pad(pocket(17,.024)[2],(.007,.013,.028),'binding',t)
    for j in (0,8):
        stitches([row[j]+s*X*.001 for row in panels[4:]],t)
    gear(s,F,f)


def grip_basis(b):
    H=r.h(b)
    # Local fist is wrapped around the pole. Map forward and up to the hand's rest axes.
    forward=(r.h('middle_01'+b[-2:])-H).normalized()
    across=r.h('index_01'+b[-2:])-r.h('pinky_01'+b[-2:])
    lateral=across.cross(forward).normalized()
    return Matrix((lateral,-forward,forward.cross(lateral))).transposed()


def glove(s,H,b):
    q=hand_basis[b]
    def pt(x,y,z):
        return H+q@V((s*x,y,z))
    pad(pt(.009,-.048,0),(.082,.122,.115),'glove',b,q,.72,24)
    pad(pt(.038,-.05,0),(.033,.077,.099),'glove',b,q,.58,20)
    for j in range(4):
        z=.048-.032*j
        y=-.119+.004*(j-1)**2
        path=[pt(x,v,z) for x,v in [(.026,-.061),(.032,y+.023),(.023,y),(.005,y-.01),(-.021,y-.006),(-.035,y+.012),(-.035,y+.031)]]
        pipe(path,[.017,.016,.015,.0145,.014,.013,.009],'glove',b,12)
        pad(pt(.043,y+.027,z),(.014,.032,.024),'glove',b,q,.68)
        seam=[pt(.050,y+.027+dy,z+dz) for dy,dz in [(.014,-.009),(-.012,-.009),(-.015,0),(-.012,.009),(.014,.009)]]
        stitches(seam,b)
        pipe([pt(x,y-.023,z+dz) for x,dz in [(-.004,-.009),(.004,-.012),(.013,-.009),(.014,.008),(.005,.012),(-.004,.009)]],.001,'frame',b,5)
        line=[p+q@Z*.013 for p in path[1:-1]]
        pipe(line,.0014,'frame',b,5)
        stitches(line,b)
    pipe([pt(-.012,-.022,.02),pt(-.039,-.052,.045),pt(-.052,-.091,.042),pt(-.044,-.112,.026),pt(-.039,-.117,.012)],
         [.025,.023,.021,.018,.012],'glove',b,14)
    pad(pt(-.039,-.117,.012),(.026,.026,.028),'glove',b,q,1)
    # Reinforced thumb saddle and piping along the visible index edge.
    thumb=[pt(x,y,z) for x,y,z in [(-.014,-.025,.044),(-.029,-.041,.059),
           (-.04,-.055,.067),(-.046,-.074,.066),(-.052,-.091,.062),(-.049,-.105,.051)]]
    pipe(thumb,.0017,'frame',b,6)
    stitches([p+q@Z*.0014 for p in thumb],b)
    for dy in (0,.005):
        pipe([pt(x,y+dy,z) for x,y,z in [(-.066,-.077,.056),(-.057,-.078,.064),
              (-.047,-.079,.066),(-.034,-.081,.061)]],.001,'binding',b,6)
    panel=[pt(x,y,z) for x,y,z in [(-.014,-.035,.054),(-.003,-.047,.058),
           (.012,-.066,.058),(.026,-.081,.061),(.032,-.096,.064),(.028,-.111,.062)]]
    pipe(panel,.002,'frame',b)
    stitches([p+q@Z*.0016 for p in panel],b)
    for y,d,m in [(.001,.052,'glove'),(.003,.058,'webbing')]:
        l=.04 if m=='glove' else .022
        pipe([pt(0,y-l,0),pt(0,y+l,0)],d,m,b,28)
    pad(pt(.05,-.004,0),(.018,.039,.063),'frame',b,q)
    for y in (-.018,.013,-.073):
        stitches([pt(.058,y,z) for z in (-.024,.024)],b)
    for z in (.046,.016,-.014,-.044):
        line=[pt(x,y,z) for x,y in [(.046,-.022),(.053,-.043),(.053,-.063),(.046,-.085)]]
        pipe(line,.002,'frame',b,6)
        stitches([p+q@V((s*.0018,0,0)) for p in line],b)
    for y in (-.014,.019):
        ring=oval(pt(0,y,0),.0586,.0586,36,q@rot('X',90))
        stitches(ring+ring[:1],b)
    def pole(z):
        return pt(-.009,-.088,z)
    pipe([pole(z) for z in (.092,.083,.068,.053,-.052,-.084,-.095)],
         [.018,.024,.024,.017,.017,.022,.012],'grip',b,20)
    pipe([pole(-.09),pole(-.28),pole(-1.10),pole(.092-POLE_LEN)],[.01,.009,.006,.003],'pole',b,12)
    for z in (-.14,-.167,-1.089):
        pipe([pole(z),pole(z-.012)],.0102 if z>-.2 else .007,'steel',b,12)
    ring=oval(pole(-1.08),.041,.041,24,q)
    pipe(ring+ring[:1],.003,'binding',b)
    for p in ring[::4]:
        pipe([p,pole(-1.075)],.0035,'binding',b,6)


def gear(s,F,b):
    def p(y,z,x=0):
        return V((F.x+x,y,z))
    pad(p(-.05,-.011),(.128,.314,.032),'binding',b)
    pad(p(-.055,.043),(.142,.302,.104),'boot',b,k=.64,n=28)
    pipe([p(.01,.033),p(.01,.096),p(-.006,.18),p(-.009,.218)],[.069,.074,.068,.061],'boot',b,28,1.12)
    for y,z in [(-.136,.085),(-.087,.099),(-.067,.132),(-.076,.174)]:
        pipe([p(y+.049,z,-.063),p(y,z,-.035),p(y-.007,z,.032),p(y+.045,z,.064)],.012,'frame',b,8,.47,Z)
        pad(p(y-.011,z,s*.026),(.056,.016,.016),'buckle',b)
        pipe([p(y-.018,z+dz,s*x) for x,dz in [(-.041,0),(-.034,.009),(.014,.009),(.014,-.009),(-.034,-.009),(-.041,0)]],.0028,'steel',b)
        pad(p(y-.021,z,s*.036),(.026,.012,.012),'binding',b)
    for y in [-.224,.118]:
        pad(p(y,-.018),(.098,.089,.077),'binding',b)
        pad(p(y,.017),(.081,.066,.021),'steel',b)
        pad(p(y,.029),(.042,.057,.014),'frame',b)
    pad(p(-.048,-.043),(.078,.447,.03),'binding',b)
    rings=[]
    for i in range(101):
        u=i/100
        width=.036+(.0265 if u>.5 else .018)*abs(2*u-1)**1.55
        width*=sqrt(1-.87*max(0,(u-.964)/.036,(.024-u)/.024)**2)
        if g.fp:
            width*=1.2
        y=.735-u*(g.ski_length if g.fp else SKI_LEN)
        z=SKI_TOP_Z+.079*max(0,(u-.89)/.11)**2+.029*max(0,(.06-u)/.06)**2
        rings.append([p(y,z,-width),p(y,z,width),p(y,z+SKI_BASE_Z-SKI_TOP_Z,width),p(y,z+SKI_BASE_Z-SKI_TOP_Z,-width)])
    g.loft(rings,'skibase',b,top=True)


def pose(action,phase):
    wave=sin(2*pi*phase)
    side={'CarveLeft':1,'CarveRight':-1}.get(action,0)
    tuck=action=='Tuck'
    fp=action=='FP'
    lean=side*(.537+.026*wave)
    drop=(.264 if side else .32 if tuck else .149 if fp else .065)+.015*wave
    pitch=(44 if tuck else 34 if side else 19 if fp else 12)+2*wave
    pelvis=r.h('pelvis')+V((lean,drop*(.36 if side else .83),-drop))
    transforms={}
    def setbone(b,pos,q):
        transforms[b]=Matrix.Translation(pos)@q.to_4x4()@Matrix.Translation(-r.h(b))
    def joint(b):
        return transforms[r.arm.data.bones[b].parent.name]@r.h(b)
    def solve(a,b,c,target,bend):
        start=joint(a)
        l1=(r.h(b)-r.h(a)).length
        l2=(r.h(c)-r.h(b)).length
        unit=(target-start).normalized()
        d=min((target-start).length,l1+l2-.0001)
        along=(l1*l1-l2*l2+d*d)/(2*d)
        mid=start+unit*along+(bend-unit*unit.dot(bend)).normalized()*sqrt(max(0,l1*l1-along*along))
        end=start+unit*d
        for bone,nextbone,p,v in [(a,b,start,mid-start),(b,c,mid,end-mid)]:
            setbone(bone,p,(r.h(nextbone)-r.h(bone)).rotation_difference(v).to_matrix())
        return end
    def inherit():
        for b in r.order:
            if b.name not in transforms and (not b.parent or b.parent.name in transforms):
                transforms[b.name]=transforms[b.parent.name] if b.parent else Matrix.Identity(4)
    setbone('pelvis',pelvis,rot('Y',lean*22))
    for i in range(1,6):
        b='spine_0'+str(i)
        setbone(b,joint(b),rot('Y',lean*7)@rot('X',pitch*min(1,i/3)))
    inherit()
    setbone('head',joint('head'),rot('Y',lean*14)@rot('Z',side*9)@rot('X',6))
    for s,suf in sides:
        f='foot'+suf
        ankle=r.h(f)+V((s*(-.013 if side else 0),-s*side*.065,0))
        end=solve('thigh'+suf,'calf'+suf,f,ankle,V((lean+s*(.55 if fp else .09),-1,0)))
        setbone(f,end,rot('Y',lean*35))
        h='hand'+suf
        a='upperarm'+suf
        reach=V((s*(.089 if fp else -.09 if tuck else .31),-.394 if fp else -.46 if tuck else -.293,-.353 if fp else -.16 if tuck else -.343))
        target=joint(a)+reach+Z*(.022*wave-.07*side*s)
        hand=solve(a,'lowerarm'+suf,h,target,V((s*.55,.85,-1)))
        orientation=rot('Y',-s*(8.5 if fp else 34))@rot('X',62 if tuck else 19 if fp else 46 if side else 23)
        setbone(h,hand,orientation@hand_basis[h].transposed())
    for b in r.order:
        if b.parent and not b.name.startswith(('upperarm_','lowerarm_','hand_','thigh_','calf_','foot_','spine_')) and b.name!='head' or 'twist' in b.name:
            transforms[b.name]=transforms[b.parent.name]
    for s,suf in sides:
        for kind in ('hand','foot'):
            transforms['ik_'+kind+suf]=transforms[kind+suf]
    transforms['ik_hand_gun']=transforms['hand_r']
    transforms['center_of_mass']=transforms['pelvis']
    return transforms


def select(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]


def apply_pose(d,frame=None):
    for b in r.order:
        pb=r.arm.pose.bones[b.name]
        delta=d[b.name]
        if b.parent:
            delta=d[b.parent.name].inverted()@delta
        pb.matrix_basis=r.rest[b.name].inverted()@delta@r.rest[b.name]
        if frame:
            for key in ('location','rotation_quaternion','scale'):
                pb.keyframe_insert(data_path=key,frame=frame)
    bpy.context.view_layer.update()


def export(name,*objs,anim=False):
    select(*objs)
    bpy.ops.export_scene.fbx(filepath=OUT+'/'+name+'.fbx',use_selection=True,add_leaf_bones=False,
        bake_anim=anim,bake_anim_use_all_actions=False,bake_anim_use_nla_strips=False,
        bake_anim_simplify_factor=0,mesh_smooth_type='FACE',axis_forward='-Y',axis_up='Z',path_mode='RELATIVE')


def build(preview):
    global r,g,hand_basis
    r=Rig()
    hand_basis={'hand'+suffix:grip_basis('hand'+suffix) for _,suffix in sides}
    bpy.data.objects.remove(r.body,do_unlink=True)
    if not os.path.exists(TEX+'/T_Skier_SkiTop_D.png') or (not preview and 'mesh-only' not in sys.argv and 'first-only' not in sys.argv):
        make_textures()
    m=make_materials()
    m['thread']=make_material('M_Skier_Thread',srgb((103,102,99)),.7)
    m['vent']=make_material('M_Skier_Vent',srgb((3,3,3)),.9,spec=.02)
    m['seam']=make_material('M_Skier_Seam',srgb((179,58,9)),.65)
    scene=bpy.context.scene
    scene.render.fps=FPS
    g=Surface()
    outfit()
    for s,suf in sides:
        limbs(s,suf)
    body=g.finish('SK_VentoSkier',r.arm,m)
    g=Surface()
    g.fp=True
    eye=pose('FP',0)['head']@V((0,-.101,r.eye_z))
    g.ski_length=.735-eye.y+.9
    log(f'FP eye {eye}, ski length {g.ski_length:.4f}')
    for s,suf in sides:
        limbs(s,suf)
    fp=g.finish('SK_VentoFPArms',r.arm,m)
    # Bake the eye-relative stance into a second bind skeleton.
    fp_arm=r.arm.copy()
    fp_arm.data=r.arm.data.copy()
    link(fp_arm)
    fp_arm.name='FP_Root'
    fp.parent=fp_arm
    fp.modifiers[0].object=fp_arm
    d=pose('FP',0)
    eye=d['head']@V((0,-.101,r.eye_z))
    shift=Matrix.Translation(-eye)
    for i,w in enumerate(g.weights):
        fp.data.vertices[i].co=sum((shift@d[b]@g.xyz[i]*weight for b,weight in w.items()),V((0,0,0)))
    fp.data.update()
    select(fp_arm)
    bpy.ops.object.mode_set(mode='EDIT')
    for b in fp_arm.data.edit_bones:
        b.matrix=shift@d[b.name]@r.rest[b.name]
    bpy.ops.object.mode_set(mode='OBJECT')
    if not preview:
        export(fp.name,fp_arm,fp)
        export(body.name,r.arm,body)
        lod=body.copy()
        lod.data=body.data.copy()
        link(lod)
        lod.name=body.name+'_LOD1'
        lod.modifiers.clear()
        select(lod)
        apply_modifier(lod,lod.modifiers.new('Caps','TRIANGULATE'))
        # Small closed stitch islands can collapse to coincident opposite faces.
        # Validate before export and compensate for the discarded faces.
        target=round(tri_count(body)*.25)
        original=lod.data.copy()
        budget=target
        for attempt in range(4):
            if attempt:
                lod.data=original.copy()
            decimate_to(lod,budget)
            lod.data.validate()
            error=target-tri_count(lod)
            if abs(error)<=2:
                break
            budget+=error
        apply_modifier(lod,lod.modifiers.new('Triangles','TRIANGULATE'))
        lod.modifiers.new('Manny','ARMATURE').object=r.arm
        log(lod.name+' triangles '+str(tri_count(lod)))
        export(lod.name,r.arm,lod)
        lod.hide_render=True
        lod.hide_set(True)
        r.arm.animation_data_create()
        for name,count in [('Idle',60),('Tuck',30),('CarveRight',36),('CarveLeft',36)]:
            action=bpy.data.actions.new('A_VentoSkier_'+name)
            action.use_fake_user=True
            r.arm.animation_data.action=action
            scene.frame_end=count
            for frame in range(1,count+1):
                apply_pose(pose(name,(frame-1)/(count-1)),frame)
            scene.frame_set(1)
            if 'first-only' not in sys.argv and 'mesh-only' not in sys.argv:
                export('Anims/'+action.name,r.arm,anim=True)
    else:
        apply_pose(pose('CarveLeft',0))
    fp.hide_render=True
    fp.hide_set(True)
    fp_arm.hide_set(True)
    select(body)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)


def render(tag):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.device='CPU'
    sc.cycles.samples=32
    sc.cycles.use_denoising=True
    sc.render.resolution_x=960
    sc.render.resolution_y=540
    sc.render.resolution_percentage=100
    sc.world=bpy.data.worlds.new('Snow')
    sc.world.use_nodes=True
    nt=sc.world.node_tree
    env=nt.nodes.new('ShaderNodeTexEnvironment')
    env.image=bpy.data.images.load(HDRI)
    nt.links.new(env.outputs[0],nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value=.56
    sc.view_settings.look='AgX - Medium High Contrast'
    bpy.ops.object.light_add(type='SUN')
    sun=bpy.context.object
    sun.rotation_euler=(1.04,-1.12,-.25)
    sun.data.energy=4.1
    sun.data.color=(1,.82,.63)
    sun.data.angle=.075
    bpy.ops.object.light_add(type='AREA',location=(2,-2,2.5))
    fill=bpy.context.object
    fill.rotation_euler=(V((.4,0,1))-fill.location).to_track_quat('-Z','Y').to_euler()
    fill.data.energy=46
    fill.data.size=2
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor=bpy.context.object
    snow=make_material('Snow',(.74,.82,.99),.82)
    set_material(floor,snow)
    nt=snow.node_tree
    wave=nt.nodes.new('ShaderNodeTexWave')
    wave.inputs['Scale'].default_value=300
    bump=nt.nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value=.002
    nt.links.new(wave.outputs[0],bump.inputs['Height'])
    nt.links.new(bump.outputs[0],nt.nodes['Principled BSDF'].inputs['Normal'])
    bpy.ops.object.camera_add()
    cam=sc.camera=bpy.context.object
    for label,pos,aim,lens in [('close',(.99,-1.56,1.30),(.58,-.32,1.26),49),
                               ('rear',(-1.22,3.55,1.48),(.26,-.07,.62),32),
                               ('third',(1.85,-3.16,1.13),(.23,-.14,.655),34),
                               ('first',(0,0,0),(0,-1,-1.64),17.5)]:
        if 'review' in sys.argv and label not in ('close','third'):
            continue
        fp=label=='first'
        if not fp and 'first-only' in sys.argv:
            continue
        bpy.data.objects['SK_VentoSkier'].hide_render=fp
        bpy.data.objects['SK_VentoFPArms'].hide_render=not fp
        floor.location.z=(min(v.co.z for v in bpy.data.objects['SK_VentoFPArms'].data.vertices if abs(v.co.x)<.22)-.001 if fp else -.089)
        cam.location=pos
        cam.rotation_euler=(V(aim)-V(pos)).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=lens
        cam.data.clip_start=.012
        sc.render.filepath=PREVIEWS+'/'+tag+'_'+label+'.png'
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    if args[0] in ('build','draft'):
        build(args[0]=='draft')
    if args[0]=='render' or len(args)>1:
        render(args[1])


def verify():
    source=Rig()
    hierarchy={b.name:b.parent.name if b.parent else None for b in source.order}
    for name in ['SK_VentoSkier','SK_VentoSkier_LOD1','SK_VentoFPArms']+[
            'Anims/A_VentoSkier_'+s for s in ('Idle','Tuck','CarveLeft','CarveRight')]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps=FPS
        bpy.ops.import_scene.fbx(filepath=OUT+'/'+name+'.fbx',automatic_bone_orientation=False)
        arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
        assert hierarchy=={b.name:b.parent.name if b.parent else None for b in arm.data.bones}
        if name.startswith('SK'):
            obj=next(o for o in bpy.data.objects if o.type=='MESH')
            weights=[sum(g.weight for g in v.groups) for v in obj.data.vertices]
            log(f'{name} {tri_count(obj)} triangles, weights {min(weights):.5f}..{max(weights):.5f}, size {obj.dimensions}')
            assert min(weights)>.999 and max(weights)<1.001
            assert obj.find_armature()==arm
            if name=='SK_VentoFPArms':
                top=[p for p in obj.data.polygons if 'SkiTop' in obj.data.materials[p.material_index].name]
                points=[obj.matrix_world@obj.data.vertices[i].co for p in top for i in p.vertices]
                tip=-min(p.y for p in points)
                log(f'FP tip forward {tip:.5f} m')
                assert abs(tip-.9)<.001
        else:
            action=arm.animation_data.action
            start,end=map(int,action.frame_range)
            points=[]
            for frame in range(start,end+1):
                bpy.context.scene.frame_set(frame)
                points.append(arm.matrix_world@arm.pose.bones['pelvis'].head)
            motion=max((p-points[0]).length for p in points)
            log(f'{name} frames {start}-{end} pelvis travel {motion:.5f} loop error {(points[0]-points[-1]).length:.6f}')
            assert motion>.001 and (points[0]-points[-1]).length<.0001

if sys.argv[-1]=='verify':
    verify()
