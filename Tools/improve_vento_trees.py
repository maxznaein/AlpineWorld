"""Suncrest tree visuals, UE 5.9 editor Python. Run after forest and extra placement."""
from math import cos, exp, hypot, pi, sin, tau
import random


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
SOURCE = '/Game/AlpineWorld/Trees/V2/'
DEST = '/Game/AlpineWorld/Trees/SuncrestWinter/'
EXTRA = 'Vento_Trees_Extra'
# V2 stem and crown dimensions in cm, first whorl, taper, sag, snow load, tiers, arms.
TREES = {
    'Spire': (1860, 285, .15, .84, .29, .59, 26, 6),
    'Drift': (1340, 318, .14, .71, .39, .92, 24, 6),
    'Ridge': (1580, 345, .19, .66, .26, .48, 22, 7),
    'Frost': (1170, 232, .15, 1.03, .35, .84, 25, 6),
    'Amber': (1670, 348, .24, .71, .18, .31, 23, 5),
    'Ochre': (1280, 287, .27, .56, .24, .25, 20, 5),
}
LARCH = ('Amber', 'Ochre')
LABELS = {'Resort_Forest_V2_' + n: n for n in TREES}
LABELS['Resort_Forest_V3_Shrub'] = 'Drift'
CORE_RADIUS = .41
BOUGH_WIDTH = .33
CAP_DEPTH = 31
WELL_RIM = 64
SKIRT_RADIUS = 119
HEIGHT_RANGE = .032
VALUE_RANGE = .12
BARK_RELIEF = 1.65
FIR_RGB = (.047, .112, .079)
LARCH_RGB = (.235, .164, .099)
SNOW_RGB = (.76, .83, .90)
CARD_GAIN = .64


def need(ok, msg):
    if not ok:
        raise RuntimeError('VENTO_TREES2 ' + msg)


def unit(x, y, z):
    length = hypot(x, y, z)
    return x/length, y/length, z/length


class Surface:
    """Each patch shares vertices for smooth lighting, with separate UV seams."""
    def __init__(self):
        self.points, self.normals, self.uv, self.colors, self.faces = [], [], [], [], []

    def grid(self, rows, columns, sample):
        stride = columns + 1
        for j in range(rows+1):
            for k in range(columns+1):
                p, n, uv, rgb = sample(j/rows, k/columns)
                i = len(self.points)
                self.points.append(p)
                self.normals.append(n)
                self.uv.append(uv)
                self.colors.append((*rgb, 1.))
                if j < rows and k < columns:
                    # UE uses edge2 cross edge1. Row tangent cross column points out.
                    self.faces.extend(((i, i+1, i+stride), (i+1, i+stride+1, i+stride)))

    def append(self, mesh, slot):
        b = u.GeometryScriptSimpleMeshBuffers()
        b.vertices = [u.Vector(*p) for p in self.points]
        b.normals = [u.Vector(*v) for v in self.normals]
        b.vertex_colors = [u.LinearColor(*c) for c in self.colors]
        b.uv0 = [u.Vector2D(*uv) for uv in self.uv]
        b.triangles = [u.IntVector(*tri) for tri in self.faces]
        expected = mesh.get_triangle_count() + len(self.faces)
        u.GeometryScript_MeshEdits.append_buffers_to_mesh(mesh, b, slot)
        need(self.faces and mesh.get_triangle_count() == expected, f'append slot {slot}')


def stem(t, h):
    return 10*t*sin(8*t), 13*t*sin(11*t), h*t


def centerline(parts, name, lod):
    wood, needles, snow = parts
    h, radius, low, taper, _, _, tiers, _ = TREES[name]

    def trunk(s, v):
        t = .995*s**1.5
        x, y, z = stem(t, h)
        a = -tau*v
        r = (1 + .012*h*(1-t)**.83) * (1+.65*exp(-40*t))
        r *= 1 + .085*sin(5*a+4*t) + .04*sin(3*a-8*t)
        twist = a-.16*cos(5*a+4*t)
        return ((x+r*cos(a), y+r*sin(a), z), unit(cos(twist), sin(twist), .12*exp(-40*t)),
                (v*2, -z/153), (.65+.3*sin(a*5+4*t), 0, 0))

    def heart(f, v):
        # An unbroken, fluted mass behind the sprays closes sight lines to the pole.
        a = -tau*v
        t = low-.023 + f*(1.035-low)
        x, y, z = stem(t, h)
        wave = sin(5*a+f*19) + .58*cos(3*a-f*31)
        r = (5+radius*(1-f)**taper) * (.23 if name in LARCH else CORE_RADIUS)
        r *= 1 + .16*wave
        return ((x+r*cos(a), y+r*sin(a), z+12*wave*(1-f)), unit(cos(a), sin(a), .15),
                (4*v, -f*tiers*.5), (.07+.04*wave, 1, .45))

    def skirt(s, v):
        # A shaded inner lip against the buried stem, crest and feathered outer bank.
        a = tau*v
        r, z, slope, value = [(10, 18, -1, .24), (34, 42, -1.2, .44),
                              (55, WELL_RIM, -.23, .88), (79, WELL_RIM-10, .8, 1),
                              (SKIRT_RADIUS, 0, 1.8, .79)][round(s*4)]
        r *= 1 + .10*sin(3*a) + .06*cos(5*a)
        z *= 1 + .09*sin(3*a+.8)
        return ((r*cos(a), r*sin(a), z), unit(slope*cos(a), slope*sin(a), 1),
                (v*3, s), (value, 0, 0))

    wood.grid(9 if lod else 18, 6 if lod else 12, trunk)
    needles.grid((tiers+1)//2 if lod else tiers, 6 if lod else 10, heart)
    snow.grid(4, 7 if lod else 16, skirt)


def bough(parts, origin, angle, length, sag, width, load, rng, lod, steps):
    _, needles, snow = parts
    x, y, z = origin
    dx, dy = cos(angle), sin(angle)
    bend = rng.uniform(-.15, .15)
    roll = rng.uniform(-.26, .26)
    hue = rng.random()
    phase = tau*rng.random()
    amount = load*rng.uniform(.66, 1.09)
    end = min(.98, .76+.25*amount+rng.uniform(-.11, .08))

    def axis(q, left, up):
        side = left + length*bend*sin(pi*q)
        drop = length*(sag*q*(.58+.60*q)-.11*q**5)
        height = z-drop+up+roll*left
        if height < 115:
            height = 27 + 88*exp((height-115)/88)
        return (x+length*q*dx-side*dy, y+length*q*dy+side*dx, height)

    def half(q):
        return width*(.40+.75*sin(pi*q**.78))*(1-.65*q*q)

    def normal(q, side, tilt=0):
        slope = sag*(.58+1.2*q)-.55*q**4+tilt
        side -= roll
        return unit(slope*dx-side*dy, slope*dy+side*dx, 1)

    def mantle(q, v):
        side = 2*v-1
        w = half(q)*(1+.13*side*sin(phase+8*q))
        p = axis(q, side*w, -w*.63*side*side)
        # R controls interior darkness, G fills the rachis, B varies between arms.
        fill = (1-abs(side))*(1-q**6)
        return p, normal(q, side*1.2), (v, 1-q), (.2+.72*q, fill, hue)

    def pillow(t, v):
        # Evaluate on the same swept bough. Sink the perimeter into the needles.
        q = .18+(end-.18)*t
        side = 2*v-1
        dome = sin(pi*t)**.65
        lobe = 1+.20*sin(phase+10*t+side)+.11*cos(phase-16*t)
        w = half(q)
        ratio = (.42+.65*amount)*(.32+.68*dome)*lobe
        offset = side*ratio
        depth = min(CAP_DEPTH, .72*w)*(.18+.89*amount)*lobe
        lift = depth*(1.35*dome*(1-side*side)-.16)
        p = axis(q, w*offset, lift-.63*w*offset*offset)
        n = normal(q, 1.65*side, -.52*cos(pi*t))
        return p, n, (v, t), (.56+.42*dome*(1-.72*side*side), 0, 0)

    needles.grid(steps if lod else 4, 2 if lod else 4, mantle)
    snow.grid(2 if lod else 4, 2 if lod else 4, pillow)

    # Short pendant shoots cross the outline at different angles and depths.
    if lod:
        return
    for k in range(6):
        sign = 1 if k % 2 else -1
        start = .16 + .114*k + rng.uniform(-.05, .05)
        w = half(start)
        reach = rng.uniform(.16, .32)
        spread = rng.uniform(.86, 1.35)
        fall = rng.uniform(.59, 1.11)

        def shoot(t, v):
            side = (2*v-1)
            q = start+reach*t
            offset = sign*(.33+spread*t)+side*(.47-.26*t)
            p = axis(q, w*offset, -w*(.07+fall*t+.27*abs(side)))
            return p, normal(q, side, .6), (v, 1-t), (.54+.40*t, 0, hue)

        needles.grid(1, 2, shoot)


def geometry(name, lod):
    parts = Surface(), Surface(), Surface()
    centerline(parts, name, lod)
    h, radius, low, taper, drop, load, tiers, arms = TREES[name]
    rng = random.Random(5300 + list(TREES).index(name))
    larch = name in LARCH
    # Spend the same middle-distance budget across fewer arms on the larches.
    def mid_steps(i):
        return {'Amber': 4, 'Ochre': 5}.get(name, 2+int(i % 2 == 0))

    for j in range(tiers):
        phase = j*2.40 + rng.uniform(-.33, .33)
        for k in range(arms):
            f = (j+rng.uniform(-.34, .36))/tiers
            base = stem(low+(1-low)*f, h)
            angle = phase+tau*k/arms+rng.uniform(-.19, .19)
            length = 18 + radius*(1-f)**taper*rng.uniform(.74, 1.14)
            sag = drop*rng.uniform(.75, 1.30)-.39*f**5
            width = (12 + BOUGH_WIDTH*length)*(.68 if larch else 1)
            bough(parts, base, angle, length, sag, width, load,
                  random.Random(rng.getrandbits(32)), lod, mid_steps(j*arms+k))
    for k in range(5):
        bough(parts, stem(.988+k*.004, h), k*2.4, 31-3*k, -.43, 12, load,
              random.Random(153+k), 1, mid_steps(k))
    return parts


# Keep the V3 wind phase in sync across wood, foliage, snow and cards. Only
# the upper stem stretches. The root and the bank stay fixed at all times.
WPO = f"""
float h = saturate(TreePos.z / 1500.0);
float phase = TreeSeed * 6.2831853;
float t = TreeTime * WindSpeed;
float wave = .72*sin(t*1.35+phase) + .28*sin(t*2.31+phase*1.7);
float flutter = sin(t*9.3+phase+dot(TreePos,float3(.027,.019,.011)));
float3 sway = clamp(WindStrength,0.,40.) * h*h *
    (float3(.90,.27,0)*wave + float3(.01,.035,.025)*flutter);
float scaleZ = {HEIGHT_RANGE} * (2.*TreeSeed-1.) * max(0., TreePos.z-180.);
return sway * smoothstep(80.,220.,TreePos.z) + float3(0.,0.,scaleZ);
"""
VARIATION = f"""
float value = 1. + {VALUE_RANGE}*(TreeSeed*2.-1.);
float warmth = frac(TreeSeed*7.17)-.5;
float3 tint = float3(1.+.25*warmth,1.,1.-.24*warmth)*value;
"""


def card_shader(name):
    # The baked V2 image contains branch lighting even on Gold. Use that detail
    # to break the snow into islands along the upper edges of drooping tiers.
    _, _, low, _, sag, load, tiers, _ = TREES[name]
    larch = name in LARCH
    return VARIATION + f"""
float3 base = float3{LARCH_RGB if larch else FIR_RGB};
float y = dot(Baked.rgb,float3(.213,.715,.072));
float detail = saturate(sqrt(max(0.,y))*{1.85 if larch else 3.2});
float2 p = (CardUV.xy-.5)*float2(.57143,1.14);
float radius = abs(p.x);
float height = .5-p.y;
float crown = smoothstep({low-.06},{low+.02},height);
float phase = (height+radius*{sag}+.007*sin(67.*p.x+21.*p.y))*{tau*tiers/(1-low)};
float ledge = .5+.5*cos(phase)*(1.-smoothstep(1.,4.,fwidth(phase)));
float snow = crown*{load}*smoothstep(.41,1.10,.85*detail+.52*ledge);
float3 bark = float3(.095,.063,.041);
float3 lit = lerp(bark,base,crown)*(.40+.85*detail)*tint;
float3 frost = float3{SNOW_RGB}*(.48+.42*detail);
return lerp(lit,frost,snow)*{CARD_GAIN}*InvExposure.rgb;
"""


def log(key, old, new):
    u.log(f'VENTO_TREES2 {key} old={old} new={new}')


def package(asset):
    return asset.get_path_name().split('.')[0]


def load(path, cls):
    obj = u.load_asset(path)
    need(isinstance(obj, cls) and package(obj) == path, 'expected ' + path)
    return obj


def material(kind):
    mel = u.MaterialEditingLibrary
    name = 'M_SCWinter_' + kind
    path = DEST + name
    card = kind in TREES
    leaves = kind in ('Fir', 'Gold')
    masked = card or leaves
    if u.EditorAssetLibrary.does_asset_exist(path):
        mat = load(path, u.Material)
    else:
        mat = u.AssetToolsHelpers.get_asset_tools().create_asset(
            name, DEST.rstrip('/'), u.Material, u.MaterialFactoryNew())
        need(mat and package(mat) == path, 'create ' + path)
    mat.modify()
    shading = u.MaterialShadingModel
    settings = dict(two_sided=masked, used_with_instanced_static_meshes=True,
                    blend_mode=u.BlendMode.BLEND_MASKED if masked else u.BlendMode.BLEND_OPAQUE,
                    opacity_mask_clip_value=.29 if leaves else .34,
                    shading_model=shading.MSM_UNLIT if card else
                    shading.MSM_TWO_SIDED_FOLIAGE if leaves else shading.MSM_DEFAULT_LIT)
    old = {k: mat.get_editor_property(k) for k in settings}
    log(name, old, settings)
    for k, v in settings.items():
        mat.set_editor_property(k, v)
        actual = mat.get_editor_property(k)
        need(actual == v or (isinstance(v, float) and abs(actual-v) < 1.e-5), name+' '+k)
    mel.delete_all_material_expressions(mat)

    def node(cls, x, y, **props):
        obj = mel.create_material_expression(mat, getattr(u, 'MaterialExpression'+cls), x, y)
        need(obj, name+' '+cls)
        for k, v in props.items():
            obj.set_editor_property(k, v)
        return obj

    def texture(stem, sampler, y):
        tex = load(SOURCE+'Textures/'+stem, u.Texture2D)
        return node('TextureSample', -1100, y, texture=tex,
                    sampler_type=getattr(u.MaterialSamplerType, 'SAMPLERTYPE_'+sampler))

    def wire(prop, source, pin=''):
        target = getattr(u.MaterialProperty, 'MP_'+prop)
        need(mel.connect_material_property(source, pin, target) and
             mel.get_material_property_input_node(mat, target) == source, name+' '+prop)

    def shader(prop, y, code, **sources):
        inputs = []
        for key in sources:
            pin = u.CustomInput()
            pin.set_editor_property('input_name', key)
            inputs.append(pin)
        typ = u.CustomMaterialOutputType
        obj = node('Custom', -550, y, description=name+' '+prop, inputs=inputs, code=code,
                   output_type=typ.CMOT_FLOAT1 if prop == 'OPACITY_MASK' else typ.CMOT_FLOAT3)
        for key, src in sources.items():
            need(mel.connect_material_expressions(src, '', obj, key), name+' input '+key)
        need(obj.get_editor_property('code') == code, name+' code '+prop)
        wire(prop, obj)

    seed = node('PerInstanceRandom', -1100, -410)
    shader('WORLD_POSITION_OFFSET', 1100, WPO, TreePos=node('PreSkinnedPosition', -1100, 1100),
           TreeTime=node('Time', -1100, 1290), TreeSeed=seed,
           WindSpeed=node('ScalarParameter', -1100, 1480, parameter_name='WindSpeed', default_value=1.),
           WindStrength=node('ScalarParameter', -1100, 1670, parameter_name='WindStrength', default_value=8.))
    if card:
        shader('EMISSIVE_COLOR', 0, card_shader(kind), TreeSeed=seed,
               Baked=texture(kind+'_BaseColor', 'COLOR', -130),
               CardUV=node('TextureCoordinate', -1100, 200),
               InvExposure=node('EyeAdaptationInverse', -1100, 400))
        wire('OPACITY_MASK', texture(kind+'_Opacity', 'MASKS', 680), 'R')
        return mat

    vc = node('VertexColor', -1100, -210)
    wire('ROUGHNESS', node('Constant', -280, 240, r=.91 if kind == 'Bark' else .79))
    if leaves:
        rgb = FIR_RGB if kind == 'Fir' else LARCH_RGB
        mask = texture(kind+'_Opacity', 'MASKS', 10)
        shader('OPACITY_MASK', 400, 'return max(Spray.r,Mass.g);', Spray=mask, Mass=vc)
        shader('BASE_COLOR', -260, VARIATION + f"""
float depth = (.29+.84*Mass.r)*(.82+.3*Mass.b)*(.84+.23*Spray.r);
return float3{rgb}*depth*tint;
""", TreeSeed=seed, Mass=vc, Spray=mask)
        shader('SUBSURFACE_COLOR', 680,
               f'return float3{rgb} * float3(.85,1.,.66) * (.12+.81*Mass.r);', Mass=vc)
    elif kind == 'Bark':
        shader('BASE_COLOR', -260, VARIATION + """
return pow(max(Wood.rgb,.001),.78)*float3(.84,.86,.91)*(.57+.52*Mass.r)*tint;
""", TreeSeed=seed, Wood=texture('Bark_BaseColor', 'COLOR', 20), Mass=vc)
    else:
        shader('BASE_COLOR', -260, f"""
float3 shade = lerp(float3(.65,.78,.94),1.,Mass.r);
return float3{SNOW_RGB} * shade * Mass.r * (.94+.06*TreeSeed);
""", Mass=vc, TreeSeed=seed)
    if leaves or kind == 'Bark':
        relief = .59 if leaves else BARK_RELIEF
        shader('NORMAL', 90, f'return normalize(float3(Relief.xy*{relief},max(.12,Relief.z)));',
               Relief=texture(kind+'_Normal', 'NORMAL', 550))
    return mat


def counts(mesh):
    need(mesh.get_num_lods() == 3, 'expected three LODs on '+package(mesh))
    result = [mesh.get_num_triangles(i) for i in range(3)]
    need(result[0] > result[1] > result[2] == 4, 'unexpected tree topology '+str(result))
    return result


def slots(name):
    return ['Bark', 'Gold' if name in LARCH else 'Fir', 'Snow', name]


def tree_mesh(name, mats, editor):
    assets = u.EditorAssetLibrary
    src, dest = [root+'SM_'+name for root in (SOURCE, DEST)]
    source = load(src, u.StaticMesh)
    baseline = counts(source)
    sizes = list(editor.get_lod_screen_sizes(source))
    need(len(sizes) == 3, 'LOD sizes '+name)
    if assets.does_asset_exist(dest):
        mesh = load(dest, u.StaticMesh)
    else:
        # Keep the actual crossed impostor, pivot and authored screen thresholds.
        mesh = assets.duplicate_asset(src, dest)
    need(mesh and mesh != source and package(mesh) == dest, 'duplicate '+dest)
    before = counts(mesh)
    previous = [package(mesh.get_material(i)) if mesh.get_material(i) else None
                for i in range(len(mesh.static_materials))]
    keys = slots(name)
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True,
        replace_materials=True, new_materials=[mats[k] for k in keys],
        new_material_slot_names=keys, emit_transaction=False)
    expected = baseline.copy()
    for lod in (0, 1):
        dynamic = u.DynamicMesh()
        for slot, part in enumerate(geometry(name, lod)):
            part.append(dynamic, slot)
        expected[lod] = dynamic.get_triangle_count()
        need(abs(expected[lod]/baseline[lod]-1) <= .06, f'{name} LOD{lod} budget')
        _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
            dynamic, mesh, options, u.GeometryScriptMeshWriteLOD(lod_index=lod))
        need(outcome == u.GeometryScriptOutcomePins.SUCCESS, f'{name} write LOD{lod}')
    # Geometry Script rebuilds the section map, including untouched imported LODs.
    for lod, mapping in enumerate(((0, 1, 2), (0, 1, 2), (3,))):
        need(mesh.get_num_sections(lod) == len(mapping), f'{name} sections LOD{lod}')
        for section, slot in enumerate(mapping):
            old = editor.get_lod_material_slot(mesh, lod, section)
            if old != slot:
                log(f'{name} LOD{lod} section {section}', old, slot)
                editor.set_lod_material_slot(mesh, slot, lod, section)
            need(editor.get_lod_material_slot(mesh, lod, section) == slot, 'section '+name)
    actual = counts(mesh)
    log(name+' materials', previous, [package(mats[k]) for k in keys])
    log(name+' triangles (V2 '+str(baseline)+')', before, actual)
    need(actual == expected and list(editor.get_lod_screen_sizes(mesh)) == sizes,
         'built triangles or screen thresholds changed '+name)
    need(len(mesh.static_materials) == len(keys) and
         all(mesh.get_material(i) == mats[key] for i, key in enumerate(keys)), 'slots '+name)
    return mesh


def forest(actors):
    found = {}
    seen = set()
    for actor in actors.get_all_level_actors():
        label = actor.get_actor_label()
        if label not in LABELS and label != EXTRA:
            continue
        comps = actor.get_components_by_class(u.HierarchicalInstancedStaticMeshComponent)
        need(label not in seen and comps and (label == EXTRA or len(comps) == 1),
             'duplicate or missing HISM '+label)
        seen.add(label)
        for comp in comps:
            mesh = comp.get_editor_property('static_mesh')
            need(mesh and comp.get_instance_count() > 0 and
                 comp.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION,
                 'expected populated visual HISM '+label)
            name = mesh.get_name()[3:]
            need(name in TREES and LABELS.get(label, name) == name and
                 package(mesh) in (SOURCE+'SM_'+name, DEST+'SM_'+name),
                 'unexpected mesh '+label+' '+package(mesh))
            key = label, comp.get_name()
            need(key not in found, 'duplicate component '+str(key))
            found[key] = actor, comp, name
    need(seen == set(LABELS) | {EXTRA}, 'incomplete Suncrest forest '+str(seen))
    return found


def transforms(comp):
    for i in range(comp.get_instance_count()):
        xf = comp.get_instance_transform(i, True)
        p, r, s = xf.translation, xf.rotation, xf.scale3d
        yield (p.x, p.y, p.z, r.x, r.y, r.z, r.w, s.x, s.y, s.z)


def verify(actors, snapshot, meshes, mats):
    current = forest(actors)
    need(current.keys() == snapshot.keys(), 'component inventory changed')
    for key, (_, comp, name) in current.items():
        old_name, old = snapshot[key]
        need(name == old_name and comp.get_editor_property('static_mesh') == meshes[name] and
             comp.get_instance_count() == len(old), 'mesh or count mismatch '+str(key))
        for i, xf in enumerate(transforms(comp)):
            need(xf == old[i], f'transform changed {key} index {i}')
        for i, slot in enumerate(slots(name)):
            need(comp.get_material(i) == mats[slot], f'{key} override on {slot}')


def main():
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    editor = (u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
              or u.get_default_object(u.StaticMeshEditorSubsystem))
    need(editor and levels.load_level(MAP), 'load Suncrest')
    targets = forest(actors)
    snapshot = {key: (name, list(transforms(comp))) for key, (_, comp, name) in targets.items()}
    for name in TREES:
        counts(load(SOURCE+'SM_'+name, u.StaticMesh))
    u.log(f'VENTO_TREES2 crown={CORE_RADIUS} width={BOUGH_WIDTH} cap={CAP_DEPTH} '
          f'rim={WELL_RIM} skirt={SKIRT_RADIUS} height={HEIGHT_RANGE} value={VALUE_RANGE} '
          f'bark={BARK_RELIEF} fir={FIR_RGB} larch={LARCH_RGB} snow={SNOW_RGB} card={CARD_GAIN}')
    mats = {key: material(key) for key in ('Bark', 'Fir', 'Gold', 'Snow', *TREES)}
    meshes = {name: tree_mesh(name, mats, editor) for name in TREES}
    for key, (actor, comp, name) in targets.items():
        old = comp.get_editor_property('static_mesh')
        mesh = meshes[name]
        log(f'{key} instances={comp.get_instance_count()}', package(old), package(mesh))
        if old != mesh:
            actor.modify()
            comp.modify()
            need(comp.set_static_mesh(mesh), 'mesh swap '+str(key))
    verify(actors, snapshot, meshes, mats)
    for asset in (*mats.values(), *meshes.values()):
        need(u.EditorAssetLibrary.save_loaded_asset(asset, False), 'save '+package(asset))
    need(levels.save_current_level(), 'save Suncrest')
    need(levels.load_level(MAP), 'reload Suncrest')
    verify(actors, snapshot, meshes, mats)
    total = sum(len(items) for _, items in snapshot.values())
    u.log(f'VENTO_TREES2_OK meshes={len(meshes)} components={len(snapshot)} transforms={total}')


if __name__ == '__main__':
    import unreal as u
    main()
