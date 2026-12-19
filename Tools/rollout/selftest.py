"""Outside-the-editor checks: python -I Tools/rollout/selftest.py  (no `unreal` needed)."""
import copy
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import config  # noqa: E402
import geometry as g  # noqa: E402
import snow_patch  # noqa: E402

TOOLS = os.path.dirname(HERE)
v = config.load('vento')
F = v['layout']['forest']

# 1. lanes == the literal Suncrest place_vento_forest_v3 maths
def s0(x):
    t = min(1, max(0, x)); return t * t * (3 - 2 * t)
def routes0(x):
    spread = (0.34 + 0.66 * s0(x / 265)) * (1 - 0.88 * s0((x - 660) / 360))
    for i, offset in enumerate((-258, -191, -126, 82, 159, 236)):
        bend = 20 * math.sin(x / 73 + i * .72) + 8 * math.sin(x / 39 - i * .45)
        yield spread * (offset + bend), (16, 14, 16, 17, 15, 18)[i]
LINES = {x: tuple(routes0(x)) for x in range(0, 1021, 4)}
def clear0(x, y):
    for k in range(max(0, math.ceil((x - 24) / 4) * 4), min(1021, int(x + 24) + 1), 4):
        for cy, r in LINES[k]:
            if (x - k) ** 2 + (y - cy) ** 2 < (r + 5) ** 2:
                return False
    return True
lanes = g.Lanes(F, v['layout']['x_end_m'])
n = 0
for x in range(-10, 1030, 7):
    for y in range(-300, 301, 9):
        if x < 0 or x > 1020:
            continue
        assert lanes.clear(x, y) == clear0(x, y), (x, y)
        n += 1
print('lanes match Suncrest on %d points' % n)

# 2. ground sampler: tilted plane z = 2x + 3y
verts = [(0, 0, 0), (2000, 0, 4000), (0, 2000, 6000), (2000, 2000, 10000)]
gr = g.TriGround(verts, [(0, 1, 2), (1, 3, 2)])
assert abs(gr(500, 700) - (2 * 500 + 3 * 700)) < 1e-6 and gr(5000, 5000) is None
print('ground ok')

# 3. centre line, keep-out, expand, kelvin
assert g.centre_line([(100, 10), (900, 30), (1500, 5)]) == {0: 20.0, 1: 5.0}
free = g.make_free(g.strip_blocked_cells([(0, 0)]), [(5000, 5000, 100, 100)])
assert not free(0, 0) and not free(600, 600) and free(5000 + 600, 0) and not free(5050, 5050)
assert g.expand({'x': [0, 10, 5]}, 'x') == [0, 5] and g.expand({'x': 7}, 'x') == [7]
assert g.kelvin_to_rgb(3200)[2] < g.kelvin_to_rgb(5800)[2] < g.kelvin_to_rgb(9000)[2] and g.kelvin_to_rgb(5800)[0] == 255
print('helpers ok')

# 4. config: keys, TODO gating, pick_key
for k in config.load.__globals__['json'].load(open(os.path.join(HERE, 'resorts.json'), encoding='utf8'))['resorts']:
    c = config.load(k)
    for f in ('name', 'prefix', 'art', 'light', 'tree_count', 'level', 'layout'):
        assert f in c, (k, f)
    assert c['art']['rock_light'].startswith('#')
assert config.todo_paths and list(config.todo_paths(config.load('condor')['layout'])) == ['']
try:
    config.need_value(config.load('asahi'), 'layout', 'forest')
    raise SystemExit('expected TODO failure')
except RuntimeError as e:
    assert 'TODO_INSPECT' in str(e)
assert config.pick_key(['x', '--', 'Kestrel'], {}) == 'kestrel' and config.pick_key([], {'VENTO_RESORT': 'Asahi'}) == 'asahi'
print('config ok')

# 5. snow patch applies to the real Suncrest script exactly once per literal, and compiles, for vento and a filled-in resort
src = snow_patch.patched_snow_source(v, TOOLS)
compile(src, 'vento', 'exec')
a = copy.deepcopy(config.load('arolla'))
a.update(level='/Game/AlpineWorld/Mountains/Arolla/X/L_X', strip_label='X_Strip', layout=dict(strip_width_m=20.0, strip_length_m=900, piste_along_x=False))
asrc = snow_patch.patched_snow_source(a, TOOLS)
compile(asrc, 'arolla', 'exec')
assert "M_ArollaTerrain" in asrc and "Textures/Arolla/SnowV3" in asrc and "vec(0.639,0.584,0.510)" in asrc and "and False" in asrc
assert snow_patch.rock_mi_name(v) == 'MI_Rock' and snow_patch.rock_mi_name(a) == 'MI_Rock_Arolla'
print('snow patch ok')
