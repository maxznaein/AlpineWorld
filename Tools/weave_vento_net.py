"""UE 5.9 editor Python. Turns the piste safety net from a solid orange wall (r105) into a see-through woven mesh:
M_Net becomes masked and two-sided, with strands every 12 cm drawn from world position. Marker VENTO_NET_OK."""
import unreal as u

PATH = '/Game/AlpineWorld/Materials/Vento/M_Net'
CELL_CM, STRAND = 12.0, .30          # mesh size; share of each cell that is strand
ORANGE = (0.90, 0.35, 0.05)

mel = u.MaterialEditingLibrary
mat = u.load_asset(PATH)
if not isinstance(mat, u.Material): raise RuntimeError('missing ' + PATH)
mat.modify(); mel.delete_all_material_expressions(mat)


def node(cls, x, y, **props):
    n = mel.create_material_expression(mat, cls, x, y)
    for k, v in props.items(): n.set_editor_property(k, v)
    return n


def link(a, b, pin='', out=''):
    if not mel.connect_material_expressions(a, out, b, pin): raise RuntimeError('link %s -> %s.%s' % (a.get_name(), b.get_name(), pin))


pos = node(u.MaterialExpressionWorldPosition, -1400, 0)
scale = node(u.MaterialExpressionConstant, -1400, 200, r=1.0 / CELL_CM)
mul = node(u.MaterialExpressionMultiply, -1200, 0); link(pos, mul, 'A'); link(scale, mul, 'B')
frac = node(u.MaterialExpressionFrac, -1000, 0); link(mul, frac)
half = node(u.MaterialExpressionConstant, -1000, 200, r=.5)
sub = node(u.MaterialExpressionSubtract, -800, 0); link(frac, sub, 'A'); link(half, sub, 'B')
dist = node(u.MaterialExpressionAbs, -600, 0); link(sub, dist)                    # 0 mid-cell, .5 on a cell edge
along = node(u.MaterialExpressionComponentMask, -400, -100, r=True, g=False, b=False, a=False); link(dist, along)
up = node(u.MaterialExpressionComponentMask, -400, 100, r=False, g=False, b=True, a=False); link(dist, up)
edge = node(u.MaterialExpressionMax, -200, 0); link(along, edge, 'A'); link(up, edge, 'B')   # near .5 on either set of strands
color = node(u.MaterialExpressionConstant3Vector, -200, -300, constant=u.LinearColor(*ORANGE, 1))
rough = node(u.MaterialExpressionConstant, -200, 300, r=.75)
for src, prop in ((color, u.MaterialProperty.MP_BASE_COLOR), (rough, u.MaterialProperty.MP_ROUGHNESS), (edge, u.MaterialProperty.MP_OPACITY_MASK)):
    if not mel.connect_material_property(src, '', prop): raise RuntimeError('output ' + str(prop))
mat.set_editor_property('blend_mode', u.BlendMode.BLEND_MASKED)
mat.set_editor_property('two_sided', True)
mat.set_editor_property('opacity_mask_clip_value', .5 - STRAND / 2)                # shown where the distance-to-edge value is above this
if not u.EditorAssetLibrary.save_loaded_asset(mat): raise RuntimeError('save ' + PATH)
u.log('VENTO_NET_OK cell=%.0fcm strand=%.0f%%' % (CELL_CM, STRAND * 100))
