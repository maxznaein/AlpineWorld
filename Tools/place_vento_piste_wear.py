"""Rebuild visual-only wear on Suncrest. Run with Docs/agent-notes/run_ue.cmd."""
import bisect
import math
import random
import sys
from typing import NamedTuple

TOOLS = 'C:/AlpineWorld/Unreal/Tools'
with open(TOOLS + '/place_vento_snowkit.py', encoding='utf-8') as source:
    exec(source.read().split('def piste_edges')[0])  # Ground, MAP, need, u and editor subsystems
sys.path.insert(0, TOOLS)
try:
    from vento_trail_material import _asset
finally:
    sys.path.pop(0)

MEL = u.MaterialEditingLibrary
MATS = '/Game/AlpineWorld/Materials/Vento/'
PREFIX = 'Vento_Wear_'
SEED = 5017
X_MIN, BUSY, X_MAX = 20000, 85000, 106000
EDGE = .15
DEPTH = 150.0
MAX_YAW = 35.0
SCRAPE_WIDTH, SCRAPE_LENGTH = (150, 400), (300, 800)  # full dimensions in cm
PILE_FRACTION = .42
ZONES = ((X_MIN, BUSY, 104, 54), (BUSY, X_MAX, 72, 42))  # X bounds, scrapes, scratches
ORDER = {'Scrape': -3, 'Pile': -2, 'Scratch': -1}
# Linear RGB and roughness. SnowV4's groomed tile averages about (.83, .89, .97), .74.
SURFACE = {
    'Scrape': ((.795, .855, .935), .64),
    'Pile': ((.96, .98, 1.0), .88),
    'Scratch': ((.54, .64, .79), .57),
}
# (Seed, Strength). Signed seeds also reverse the scratch bend.
VARIANTS = {'Scrape': ((3.1, .62), (8.7, .87)), 'Scratch': ((-.92, .24), (.75, .32))}
PILE_STRENGTH = .74


def build_material(kind):
    path = MATS + 'M_VentoWear_' + kind
    mat = _asset(path, u.Material, u.MaterialFactoryNew)
    MEL.delete_all_material_expressions(mat)
    mat.set_editor_property('material_domain', u.MaterialDomain.MD_DEFERRED_DECAL)
    mat.set_editor_property('blend_mode', u.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property('tangent_space_normal', False)
    count = 0

    def node(name, **props):
        nonlocal count
        cls = getattr(u, 'MaterialExpression' + name)
        expr = MEL.create_material_expression(mat, cls, -3500 + 300 * (count // 8), 220 * (count % 8))
        need(expr, f'{path} create {name}')
        count += 1
        for key, value in props.items():
            expr.set_editor_property(key, value)
        return expr

    def wire(src, dst, pin=''):
        need(MEL.connect_material_expressions(src, '', dst, pin),
             f'{path} connect {src.get_name()} to {dst.get_name()}.{pin}')
        return dst

    def pair(name, a, b):
        expr = node(name)
        for pin, value in (('A', a), ('B', b)):
            if isinstance(value, (int, float)):
                expr.set_editor_property('const_' + pin.lower(), float(value))
            else:
                wire(value, expr, pin)
        return expr

    def mul(a, b): return pair('Multiply', a, b)
    def add(a, b): return pair('Add', a, b)
    def sub(a, b): return pair('Subtract', a, b)
    def sat(a): return wire(a, node('Saturate'))
    def sq(a): return mul(a, a)
    def vec(r, g, b): return node('Constant3Vector', constant=u.LinearColor(r, g, b, 1.0))

    def channel(src, c):
        return wire(src, node('ComponentMask', r=c == 'r', g=c == 'g', b=c == 'b', a=False))

    world = node('WorldPosition')
    seed = node('ScalarParameter', parameter_name='Seed', default_value=1.0)
    strength = node('ScalarParameter', parameter_name='Strength',
                    default_value=PILE_STRENGTH if kind == 'Pile' else VARIANTS[kind][0][1])

    # Recover the smooth snow plane from scene depth. A vertical projection's
    # constant up normal would light a polished patch like a horizontal shelf.
    dx, dy = wire(world, node('DDX')), wire(world, node('DDY'))
    plane = wire(pair('CrossProduct', dx, dy), node('Normalize'))
    nz = channel(plane, 'b')
    normal = mul(plane, wire(nz, node('Sign')))
    facing = sat(mul(sub(wire(nz, node('Abs')), .70), 8.0))

    # Filter out fine crumbs and fraying as the projected pixel footprint grows.
    pixel_cm = pair('Max', wire(dx, node('Length')), wire(dy, node('Length')))

    def noise(cm, levels):
        position = add(mul(world, 1.0 / cm), seed)
        expr = node('Noise', scale=1.0, levels=levels, turbulence=False,
                    output_min=-1.0, output_max=1.0)
        wire(position, expr)
        return wire(mul(pixel_cm, 1.0 / cm), expr, 'FilterWidth')

    uv = node('TextureCoordinate', coordinate_index=0)
    along = sub(mul(channel(uv, 'r'), 2.0), 1.0)
    across = sub(mul(channel(uv, 'g'), 2.0), 1.0)
    t2 = sq(along)
    ends = sat(mul(sub(1.0, t2), 3.0))
    if kind == 'Scratch':
        # A bowed edge cut with a broken, feathered profile about 2-4 cm wide.
        grain = noise(18, 2)
        arc = mul(mul(seed, .84), sub(t2, .44))
        dist = wire(sub(across, add(arc, mul(grain, .018))), node('Abs'))
        cut = sat(sub(1.18, mul(dist, 19.0)))
        mask = mul(mul(cut, ends), sat(add(.76, mul(grain, .85))))
    else:
        # Fade before the projection box even where noise pushes the outline out.
        envelope = mul(ends, sat(mul(sub(1.0, sq(across)), 4.0)))
        if kind == 'Scrape':
            fray = noise(64, 3)
            drift = add(across, mul(fray, .23))
            radius = add(sq(t2), sq(drift))
            mask = mul(envelope, sat(mul(sub(add(.80, mul(fray, .48)), radius), 1.85)))
        else:
            clumps, chips = noise(22, 2), noise(6, 2)
            crest = add(along, mul(sq(across), .48))
            ridge = sub(.56, add(sq(crest), sq(across)))
            loose = add(mul(clumps, .98), mul(chips, .66))
            mask = mul(envelope, sat(mul(add(ridge, loose), 3.2)))
            bump = add(mul(vec(.36, -.16, 0), clumps), mul(vec(.19, .48, 0), chips))
            normal = wire(add(normal, bump), node('Normalize'))

    rgb, roughness = SURFACE[kind]
    outputs = {'BASE_COLOR': vec(*rgb), 'ROUGHNESS': node('Constant', r=roughness),
               'NORMAL': normal, 'OPACITY': mul(mul(mask, facing), strength)}
    for name, value in outputs.items():
        prop = getattr(u.MaterialProperty, 'MP_' + name)
        need(MEL.connect_material_property(value, '', prop), f'{path} output {name}')
    need(eal.save_loaded_asset(mat, False), 'save ' + path)
    return mat


def materials():
    result = {'Pile': [build_material('Pile')]}
    for kind, settings in VARIANTS.items():
        parent = build_material(kind)
        result[kind] = []
        for index, (seed, strength) in enumerate(settings):
            path = f'{MATS}MI_VentoWear_{kind}_{index}'
            mi = _asset(path, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
            MEL.set_material_instance_parent(mi, parent)
            need(mi.get_editor_property('parent') == parent, 'parent ' + path)
            for name, value in (('Seed', seed), ('Strength', strength)):
                need(MEL.set_material_instance_scalar_parameter_value(mi, name, value), path + ' ' + name)
            need(eal.save_loaded_asset(mi, False), 'save ' + path)
            result[kind].append(mi)
    return result


class Mark(NamedTuple):
    kind: str
    x: float
    y: float
    z: float
    yaw: float
    width: float
    length: float
    variant: int


def plan(strip):
    # Suncrest has transverse rows at 1 m intervals. Collapse duplicate seam
    # vertices and sub-cm import jitter, then inset each bank independently.
    rows = {}
    for x, y, _ in strip.v:
        k = round(x)
        lo, hi = rows.get(k, (y, y))
        rows[k] = min(lo, y), max(hi, y)
    xs = sorted(rows)
    need(len(xs) > 1, 'Missing strip rows')
    banks = []
    for x in xs:
        lo, hi = rows[x]
        margin = EDGE * (hi - lo) + 2.0
        banks.append((lo + margin, hi - margin))

    rng = random.Random(SEED)
    marks = []

    def fit(kind, x, y, yaw, width, length):
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        rx = (abs(c) * length + abs(s) * width) / 2
        ry = (abs(s) * length + abs(c) * width) / 2
        if x - rx < max(xs[0], X_MIN) or x + rx > min(xs[-1], X_MAX):
            return None
        # The entire rotated box must clear both inset banks, including the
        # two rows bracketing its ends. This also protects the inside of bends.
        first = bisect.bisect_right(xs, x - rx) - 1
        last = bisect.bisect_left(xs, x + rx)
        if any(y - ry < lo or y + ry > hi for lo, hi in banks[first:last + 1]):
            return None
        z = strip(x, y)
        if z is None:
            return None
        for a in (-length / 2, length / 2):
            for b in (-width / 2, width / 2):
                corner = strip(x + a*c - b*s, y + a*s + b*c)
                if corner is None or abs(corner - z) > DEPTH - 5:
                    return None
        variant = rng.randrange(len(VARIANTS[kind])) if kind in VARIANTS else 0
        return Mark(kind, x, y, z, yaw, width, length, variant)

    for start, stop, scrapes, scratches in ZONES:
        left, right = max(start, xs[0]), min(stop, xs[-1])
        need(left < right, f'Missing piste in X range {start}..{stop}')
        with_piles = rng.sample(range(scrapes), round(scrapes * PILE_FRACTION))
        for i in range(scrapes + scratches):
            for _ in range(100):
                x = rng.uniform(left, right)
                lo, hi = banks[bisect.bisect_left(xs, x)]
                y = rng.triangular(lo, hi, (lo + hi) / 2)
                yaw = rng.uniform(-MAX_YAW, MAX_YAW)
                if i < scrapes:
                    mark = fit('Scrape', x, y, yaw, rng.uniform(*SCRAPE_WIDTH), rng.uniform(*SCRAPE_LENGTH))
                else:
                    mark = fit('Scratch', x, y, yaw, rng.uniform(74, 126), rng.uniform(380, 780))
                if mark is None:
                    continue
                if i in with_piles:
                    # Place the loose lip in world space so +X is always downhill.
                    t = math.radians(yaw)
                    run = mark.length * rng.uniform(.38, .46)
                    side = mark.width * rng.uniform(-.12, .12)
                    px = x + run * math.cos(t) - side * math.sin(t)
                    py = y + run * math.sin(t) + side * math.cos(t)
                    pile = fit('Pile', px, py, yaw, mark.width * rng.uniform(.44, .81), rng.uniform(45, 96))
                    if pile is None:
                        continue
                    marks.extend((mark, pile))
                else:
                    marks.append(mark)
                break
            else:
                raise RuntimeError(f'Cannot fit wear group {i} in X range {left}..{right}')
    need(250 <= len(marks) <= 400, f'Unexpected decal count {len(marks)}')
    return marks


def main():
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = actors.get_all_level_actors()
    strips = [a for a in scene if a.get_actor_label() == 'Suncrest_Strip']
    need(len(strips) == 1, 'Expected exactly one Suncrest_Strip')
    marks = plan(Ground(strips[0]))
    old = [a for a in scene if a.get_actor_label().startswith(PREFIX)]
    need(all(isinstance(a, u.DecalActor) for a in old), 'Unexpected non-decal with wear prefix')
    for actor in old:
        need(actors.destroy_actor(actor), 'remove old wear decal')
    mats = materials()
    for i, mark in enumerate(marks):
        label = f'{PREFIX}{mark.kind}_{i:03d}'
        loc = u.Vector(mark.x, mark.y, mark.z)
        rot = u.Rotator(roll=0, pitch=-90, yaw=mark.yaw)
        actor = actors.spawn_actor_from_class(u.DecalActor, loc, rot)
        need(actor, 'spawn ' + label)
        actor.set_actor_label(label)
        actor.set_folder_path('PisteWear')
        decal = actor.get_component_by_class(u.DecalComponent)
        need(decal, 'missing component ' + label)
        mat = mats[mark.kind][mark.variant]
        decal.set_decal_material(mat)
        decal.set_editor_property('decal_size', u.Vector(DEPTH, mark.width / 2, mark.length / 2))
        decal.set_editor_property('sort_order', ORDER[mark.kind])
        need(decal.get_decal_material() == mat, 'assign material ' + label)
    placed = [a for a in actors.get_all_level_actors() if a.get_actor_label().startswith(PREFIX)]
    need(len(placed) == len(marks), f'Expected {len(marks)} wear decals, got {len(placed)}')
    need(levels.save_current_level(), 'save ' + MAP)
    u.log(f'VENTO_WEAR_OK decals={len(placed)}')


main()
