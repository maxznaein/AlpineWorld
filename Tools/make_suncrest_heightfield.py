"""Builds Suncrest_Heightfield from the UE5-Kit heightmap and exports SM_SuncrestHeightfield.fbx.
Run in an isolated Blender process from a fresh working directory:
  blender -b --factory-startup --python make_suncrest_heightfield.py -- <UE5-Kit> <KitFolder> <OutFolder>
Reads <UE5-Kit>/Suncrest-height16.png (16-bit grey, decoded here with zlib so no bit depth is lost) and
Piste-mask8.png, and <KitFolder>/strip.json (the strip already in Unreal as SM_Suncrest; read only, never moved).
Placement and decoding follow UE5-Kit/IMPORT.md and verify.py:
  height_cm = (sample - 32768) * 100 / 128 - 10000
  vertex (col i, row j) is at UE X = -5400 + 112.5 * i, Y = -14175 + 112.5 * j   (row 0 is negative Y)
Blender convention is the one in make_vento_terrain.py: metres, Y negated (x*0.01, -y*0.01, z*0.01).
Vertex colour mask: R = rock (slope), G = 0, B = groomed piste (Piste-mask8.png).
Also writes suncrest_heightfield_blender_preview.png (a Blender render, NOT an Unreal screenshot)."""
import bpy, json, struct, sys, zlib
from pathlib import Path
import numpy as np
from mathutils import Vector

UE5KIT, KIT, OUT = Path(sys.argv[-3]), Path(sys.argv[-2]), Path(sys.argv[-1])
GRID_COLS, GRID_ROWS = 1009, 253          # X (downhill) and Y (lateral) vertex counts
STEP_CM = 112.5
ORIGIN_X_CM, ORIGIN_Y_CM = -5400.0, -14175.0
Z_SCALE, ZERO_PLANE_CM = 100.0, -10000.0
STRIP_ROWS, STRIP_COLS = 1021, 33
CHECK_COLS = (('centre', 16), ('edgeYneg', 0), ('edgeYpos', 32))
ROCK_DEG = (32.0, 45.0)
PREVIEW_STRIP_LIFT_M = 0.03               # preview only, stops z-fighting; the FBX is not affected
FBX_NAME, PREVIEW_NAME = 'SM_SuncrestHeightfield.fbx', 'suncrest_heightfield_blender_preview.png'


def read_grey_png(path):
    """Minimal PNG reader for non-interlaced 8/16-bit greyscale. Returns an integer numpy array (rows, cols)."""
    data = path.read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', '%s is not a PNG' % path
    pos, idat, head = 8, [], None
    while pos < len(data):
        size, kind = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + size]
        if kind == b'IHDR':
            head = struct.unpack('>IIBBBBB', body)
        elif kind == b'IDAT':
            idat.append(body)
        pos += 12 + size
    width, height, depth, colour, _, _, interlace = head
    assert colour == 0 and interlace == 0 and depth in (8, 16), 'unsupported PNG %r' % (head,)
    bpp = depth // 8
    stride = width * bpp
    raw = zlib.decompress(b''.join(idat))
    assert len(raw) == height * (stride + 1)
    out, prev = bytearray(height * stride), bytearray(stride)
    for r in range(height):
        kind = raw[r * (stride + 1)]
        line = bytearray(raw[r * (stride + 1) + 1:(r + 1) * (stride + 1)])
        if kind == 1:
            for k in range(bpp, stride):
                line[k] = (line[k] + line[k - bpp]) & 255
        elif kind == 2:
            for k in range(stride):
                line[k] = (line[k] + prev[k]) & 255
        elif kind == 3:
            for k in range(stride):
                left = line[k - bpp] if k >= bpp else 0
                line[k] = (line[k] + ((left + prev[k]) >> 1)) & 255
        elif kind == 4:
            for k in range(stride):
                a = line[k - bpp] if k >= bpp else 0
                b = prev[k]
                c = prev[k - bpp] if k >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[k] = (line[k] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        else:
            assert kind == 0, 'bad PNG filter %d' % kind
        out[r * stride:(r + 1) * stride] = line
        prev = line
    return np.frombuffer(bytes(out), dtype='>u2' if depth == 16 else np.uint8).reshape(height, width).astype(np.int64)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def bilinear(grid, x_cm, y_cm):
    """Sample a (GRID_ROWS, GRID_COLS) grid at UE world cm, same scheme as verify.py's sample()."""
    fx, fy = (x_cm - ORIGIN_X_CM) / STEP_CM, (y_cm - ORIGIN_Y_CM) / STEP_CM
    assert fx.min() >= 0 and fx.max() <= GRID_COLS - 1 and fy.min() >= 0 and fy.max() <= GRID_ROWS - 1, 'outside the grid'
    i, j = np.minimum(fx.astype(int), GRID_COLS - 2), np.minimum(fy.astype(int), GRID_ROWS - 2)
    tx, ty = fx - i, fy - j
    return ((1 - ty) * ((1 - tx) * grid[j, i] + tx * grid[j, i + 1])
            + ty * ((1 - tx) * grid[j + 1, i] + tx * grid[j + 1, i + 1]))


# ---- 1. decode -------------------------------------------------------------------------------------------------
samples = read_grey_png(UE5KIT / 'Suncrest-height16.png')
piste = read_grey_png(UE5KIT / 'Piste-mask8.png')
assert samples.shape == (GRID_ROWS, GRID_COLS) and piste.shape == samples.shape
assert samples.min() > 0 and samples.max() < 65535
raw16, raw8 = UE5KIT / 'Suncrest.r16', UE5KIT / 'Piste.r8'
png_equals_raw = 'not_checked'
if raw16.exists() and raw8.exists():      # cross-check only; the PNGs are the source used
    png_equals_raw = str(bool(np.array_equal(samples, np.fromfile(raw16, dtype='<u2').reshape(samples.shape))
                              and np.array_equal(piste, np.fromfile(raw8, dtype=np.uint8).reshape(piste.shape))))
height_cm = (samples - 32768) * Z_SCALE / 128.0 + ZERO_PLANE_CM
print('HEIGHTFIELD_DECODE source=Suncrest-height16.png(zlib) samples=[%d, %d] height_cm=[%.2f, %.2f] png_equals_raw=%s' % (
    samples.min(), samples.max(), height_cm.min(), height_cm.max(), png_equals_raw))

# ---- 2. mesh ---------------------------------------------------------------------------------------------------
for o in list(bpy.data.objects):          # factory startup adds a cube, a light and a camera
    bpy.data.objects.remove(o)

ue_x = ORIGIN_X_CM + STEP_CM * np.arange(GRID_COLS)
ue_y = ORIGIN_Y_CM + STEP_CM * np.arange(GRID_ROWS)
# Vertex order as in make_vento_terrain.py: one line per X, running from Blender +Y to -Y (UE Y rising).
verts = np.empty((GRID_COLS, GRID_ROWS, 3))
verts[:, :, 0] = (ue_x * .01)[:, None]
verts[:, :, 1] = (-ue_y * .01)[None, :]
verts[:, :, 2] = height_cm.T * .01
verts = verts.reshape(-1, 3)
first = (np.arange(GRID_COLS - 1)[:, None] * GRID_ROWS + np.arange(GRID_ROWS - 1)[None, :]).reshape(-1)
faces = np.stack([first, first + 1, first + GRID_ROWS + 1, first + GRID_ROWS], axis=1)   # same winding: normals up

mesh = bpy.data.meshes.new('Suncrest_Heightfield')
mesh.from_pydata(verts.tolist(), [], faces.tolist())
mesh.update()
mesh.polygons.foreach_get('normal', (normals := np.empty(len(mesh.polygons) * 3)))
normal_z = normals.reshape(-1, 3)[:, 2]
assert normal_z.min() > 0, 'a face points down'
assert len(mesh.vertices) == GRID_COLS * GRID_ROWS and len(mesh.polygons) == (GRID_COLS - 1) * (GRID_ROWS - 1)
obj = bpy.data.objects.new('Suncrest_Heightfield', mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.context.scene.unit_settings.system = 'METRIC'
mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))

loop_vert = np.empty(len(mesh.loops), dtype=np.int32)
mesh.loops.foreach_get('vertex_index', loop_vert)

# ---- 4. UV: 1 unit = 10 m of Blender world XY ------------------------------------------------------------------
uv = mesh.uv_layers.new(name='World10m')
uv.data.foreach_set('uv', (verts[loop_vert, :2] / 10).reshape(-1))

# ---- 3. mask ---------------------------------------------------------------------------------------------------
dz_dy, dz_dx = np.gradient(height_cm, STEP_CM)
slope_deg = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy)))
rock = smoothstep(ROCK_DEG[0], ROCK_DEG[1], slope_deg).T.reshape(-1)
groomed = (piste / 255.0).T.reshape(-1)
mask = np.stack([rock, np.zeros_like(rock), groomed, np.ones_like(rock)], axis=1)
col = mesh.color_attributes.new(name='Mask', type='BYTE_COLOR', domain='CORNER')
col.data.foreach_set('color', mask[loop_vert].reshape(-1))

# ---- 5. agreement with the strip that is already in Unreal -----------------------------------------------------
strip = np.array(json.loads((KIT / 'strip.json').read_text()), dtype=float)   # UE cm
assert strip.shape == (STRIP_ROWS, STRIP_COLS, 3)
parts, worst = [], (0.0, 0.0, '')
for name, c in CHECK_COLS:
    diff = bilinear(height_cm, strip[:, c, 0], strip[:, c, 1]) - strip[:, c, 2]   # heightfield minus strip
    ad = np.abs(diff)
    k = int(ad.argmax())
    parts.append('%s[max=%.2f mean=%.2f p95=%.2f signed_mean=%+.2f max_at_x=%.0f]' % (
        name, ad.max(), ad.mean(), np.percentile(ad, 95), diff.mean(), strip[k, c, 0]))
    if ad.max() > worst[0]:
        worst = (float(ad.max()), float(strip[k, c, 0]), name)
every = bilinear(height_cm, strip[:, :, 0], strip[:, :, 1]) - strip[:, :, 2]
inner = np.abs(every[:, 1:-1])
centre_mask = bilinear(piste.astype(float), strip[:, 16, 0], strip[:, 16, 1])
edge_mask = np.minimum(bilinear(piste.astype(float), strip[:, 0, 0], strip[:, 0, 1]),
                       bilinear(piste.astype(float), strip[:, 32, 0], strip[:, 32, 1]))
print('HEIGHTFIELD_CHECK units=cm diff=heightfield-strip rows=%d %s overall_max=%.2f at_x=%.0f (%s) '
      'inner31cols[max=%.2f mean=%.2f p95=%.2f] centre_in_piste_mask=%d/%d (min_mask=%.1f) '
      'both_edges_in_piste_mask=%d/%d (min_mask=%.1f)' % (
          STRIP_ROWS, ' '.join(parts), worst[0], worst[1], worst[2],
          inner.max(), inner.mean(), np.percentile(inner, 95),
          int((centre_mask == 255).sum()), STRIP_ROWS, centre_mask.min(),
          int((edge_mask == 255).sum()), STRIP_ROWS, edge_mask.min()))
print('HEIGHTFIELD_CHECK_BY_COLUMN mean_abs_cm ' + ' '.join('%.1f' % v for v in np.abs(every).mean(axis=0)))
print('HEIGHTFIELD_CHECK_BY_COLUMN signed_mean_cm ' + ' '.join('%+.1f' % v for v in every.mean(axis=0)))
print('HEIGHTFIELD_CHECK_ALONG_X centre_signed_cm every 100 m ' + ' '.join('%+.1f' % v for v in every[::100, 16]))

# ---- 6. FBX export and re-import -------------------------------------------------------------------------------
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
fbx = str(OUT / FBX_NAME)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                         apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                         bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
dims = obj.dimensions
lo, hi = verts.min(axis=0), verts.max(axis=0)
print('HEIGHTFIELD_FBX %s dims_m=(%.2f, %.2f, %.2f) x=[%.2f, %.2f] y=[%.2f, %.2f] z=[%.2f, %.2f] quads=%d verts=%d' % (
    fbx, dims.x, dims.y, dims.z, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], len(mesh.polygons), len(mesh.vertices)))

before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=fbx)
back = [o for o in bpy.data.objects if o not in before]
assert len(back) == 1, 'expected one object in the FBX, got %d' % len(back)
bpy.context.view_layer.update()
corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
back_lo, back_hi = corners.min(axis=0), corners.max(axis=0)
back_polys, back_dims = len(back[0].data.polygons), tuple(back[0].dimensions)
back_layers = [a.name for a in back[0].data.color_attributes], [u.name for u in back[0].data.uv_layers]
print('HEIGHTFIELD_REIMPORT dims_m=(%.2f, %.2f, %.2f) x=[%.2f, %.2f] y=[%.2f, %.2f] z=[%.2f, %.2f] polys=%d colours=%s uvs=%s' % (
    *back_dims, back_lo[0], back_hi[0], back_lo[1], back_hi[1], back_lo[2], back_hi[2], back_polys, *back_layers))
assert max(abs(a - b) for a, b in zip(back_dims, dims)) < .01, 're-imported dimensions differ'
assert np.abs(back_lo - lo).max() < .01 and np.abs(back_hi - hi).max() < .01, 're-imported position differs'
assert back_polys == len(mesh.polygons)
back_mesh = back[0].data
bpy.data.objects.remove(back[0])
bpy.data.meshes.remove(back_mesh)

# ---- 7. Blender preview render (clearly not an Unreal screenshot) ----------------------------------------------
SNOW, ROCK, PISTE, STRIP = (0.80, 0.85, 0.93), (0.55, 0.50, 0.44), (0.66, 0.78, 0.95), (1.0, 0.97, 0.90)
shown = np.ones((len(rock), 4))
for k in range(3):
    snow = SNOW[k] + (PISTE[k] - SNOW[k]) * groomed
    shown[:, k] = snow + (ROCK[k] - snow) * rock
col.data.foreach_set('color', shown[loop_vert].reshape(-1))
strip_pts = (strip * (.01, -.01, .01) + (0, 0, PREVIEW_STRIP_LIFT_M)).reshape(-1, 3)
sm = bpy.data.meshes.new('Strip_Preview')
sm.from_pydata(strip_pts.tolist(), [],
               [(i, i + 1, i + 34, i + 33) for i in range(STRIP_ROWS * STRIP_COLS - 33) if i % 33 < 32])
strip_col = sm.color_attributes.new(name='Mask', type='BYTE_COLOR', domain='CORNER')
strip_col.data.foreach_set('color', np.tile((*STRIP, 1.0), len(sm.loops)))
so = bpy.data.objects.new('Strip_Preview', sm)
bpy.context.scene.collection.objects.link(so)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
cam.data.lens, cam.data.clip_end = 24, 5000
cam_ground = float(bilinear(height_cm, np.array([-5000.0]), np.array([0.0]))[0]) * .01
cam.location = (-50, 0, cam_ground + 24)
cam.rotation_euler = (Vector((300, 0, -75)) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()
bpy.context.scene.collection.objects.link(cam)
scene = bpy.context.scene
scene.camera = cam
if scene.world:
    scene.world.color = (0.55, 0.68, 0.85)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'VERTEX'
scene.display.shading.show_shadows = False   # the side walls would shade the whole piste
scene.display.shading.show_cavity = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.filepath = str(OUT / PREVIEW_NAME)
bpy.ops.render.render(write_still=True)
print('HEIGHTFIELD_PREVIEW ' + scene.render.filepath)
