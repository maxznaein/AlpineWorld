"""UE 5.9 procedural snow graphs for the Vento track and play-pool builders."""
import unreal

MEL = unreal.MaterialEditingLibrary
EAL = unreal.EditorAssetLibrary
MP = unreal.MaterialProperty


def _asset(path, asset_class, factory):
    if EAL.does_asset_exist(path):
        asset = EAL.load_asset(path)
        if not asset or not isinstance(asset, asset_class):
            raise RuntimeError(f"Cannot load expected asset type at {path}")
        return asset
    folder, name = path.rsplit("/", 1)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    asset = tools.create_asset(name, folder, asset_class, factory())
    if not asset:
        raise RuntimeError(f"Cannot create asset at {path}")
    return asset


class _Graph:
    """Small checked subset of MaterialEditingLibrary shared by the two builders."""

    def __init__(self, mat):
        self.mat = mat
        MEL.delete_all_material_expressions(mat)
        mat.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)

    def node(self, kind, x, y, **props):
        cls = getattr(unreal, "MaterialExpression" + kind)
        expr = MEL.create_material_expression(self.mat, cls, x, y)
        if not expr:
            raise RuntimeError(f"Cannot create {kind} for {self.mat.get_name()}")
        for key, value in props.items():
            expr.set_editor_property(key, value)
        return expr

    def wire(self, src, dst, pin=""):
        if not MEL.connect_material_expressions(src, "", dst, pin):
            raise RuntimeError(f"Cannot connect {src.get_name()} to {dst.get_name()}.{pin}")
        return dst

    def custom(self, title, x, y, code, **sources):
        pins = []
        for name in sources:
            pin = unreal.CustomInput()
            pin.set_editor_property("input_name", name)
            pins.append(pin)
        expr = self.node("Custom", x, y, description=title, code=code,
                         output_type=unreal.CustomMaterialOutputType.CMOT_FLOAT4, inputs=pins)
        for name, src in sources.items():
            self.wire(src, expr, name)
        return expr

    def mask(self, src, x, y, rgb):
        return self.wire(src, self.node("ComponentMask", x, y, r=rgb, g=rgb, b=rgb, a=not rgb))

    def output(self, src, prop):
        if not MEL.connect_material_property(src, "", prop):
            raise RuntimeError(f"Cannot connect {prop} on {self.mat.get_name()}")


# Four integer lattice corners at once. Smooth interpolation, with no noise
# textures, sampler state or editor-only material functions.
_NOISE = """
struct VentoNoise
{
    float value(float2 p, int layer)
    {
        int2 cell = int2(floor(p));
        uint4 h = uint(cell.x) + uint4(0, 1, 0, 1);
        h += (uint(cell.y) + uint4(0, 0, 1, 1)) * 1597334677u + uint(layer) * 3812015801u;
        h = (h ^ (h >> 16u)) * 2246822519u;
        h = (h ^ (h >> 13u)) * 3266489917u;
        float4 corners = float4(h >> 8u) / 16777216.0;
        float2 f = frac(p);
        f = f*f*(3.0-2.0*f);
        float2 rows = lerp(corners.xz, corners.yw, f.x);
        return lerp(rows.x, rows.y, f.y);
    }

    float volume(float3 p)
    {
        int layer = int(floor(p.z));
        float z = frac(p.z);
        return lerp(value(p.xy, layer), value(p.xy, layer+1), z*z*(3.0-2.0*z));
    }
};
VentoNoise snow;
"""

# Profile channels: apparent height in cm, fraction of bright rim, wall shade,
# coverage. World XY survives changes in segment length and decal yaw.
_TRACK_NOISE = _NOISE + """
float2 p = PosCm.xy;
float pixelCm = max(length(ddx(p)), length(ddy(p)));
float fresh = 1.0 - saturate(TrackAge);
float v = TrailUV.y;
// powder.js Tracks: 384 rows * .82 repeats/m, 12 rows per clump.
// Stagger and rotate the cells so no grid line follows the fall line.
float2 grid = float2(dot(p,float2(.96,.28)), dot(p,float2(-.28,.96))) / 3.81;
grid.x = floor(grid.x) + smoothstep(.28,.72,frac(grid.x));
grid.y += .5*abs(2.0*frac(.5*grid.x)-1.0);
grid.y = floor(grid.y) + smoothstep(.28,.72,frac(grid.y));
float lump = snow.value(grid, 7);
lump = lerp(lump,.5,smoothstep(1.4,5.0,pixelCm));
float grit = .5 + (snow.value(p / 1.15, 3)-.5)*(1.0-smoothstep(.5,1.9,pixelCm));
float scatter = smoothstep(.54,.62,.7*lump+.3*grit);
float drift = snow.value(p/17.0, 1);
"""

_GROOVE = """
// Map the physical base edges to +/- .42 (UV .29 and .71 in Tracks.rows).
float cm = (v - centre)*100.0;
float x = p.x + .37*p.y;
float wave = .042*cos(x*.10303) + .014*sin(x*.46383) + .012*sin(x*.97613);
float offset = sign(cm)*(.42*min(abs(cm)/waist,1.0) + .58*max(abs(cm)-waist,0.0)/margin);
offset += wave + (grit-.5)*.14 + (lump-.5)*.09;
float side = abs(offset);
float trough = 1.0-smoothstep(.18,.66,side);
float wallShape = exp(-45.0*(side-.55)*(side-.55));
float wall = wallShape*(offset < 0.0 ? 1.0 : .55);
float ridge = exp(-70.0*(side-.76)*(side-.76))*(.55+.60*lump);
float spill = smoothstep(.78,.86,side)*(1.0-smoothstep(.84,1.0,side))*scatter;
float broken = smoothstep(.11,.42,.68*drift+.32*lump);
float lip = (ridge+.7*spill)*(.16+.84*broken);
float depth = -2.1*trough + 1.65*lip;
float a = .95*trough + .55*wall + .85*lip;   // lead: r64 lines were too faint to see behind the boarder
a *= .90+.10*cos(x*.15429);
a *= lerp(.62,1.0,broken);
return float4(depth*fresh, saturate(1.3*lip), wall-.4*(grit-.5), saturate(a)*fresh);
"""

_SCRAPE = """
// The game stretches V to 170 cm. One polished bed regardless of equipment.
// The loaded rail is always the high-V side on these projections.
float edge = v + .044*(drift-.5) + .016*(lump-.5) + .009*(grit-.5);
float bed = smoothstep(.046,.095,edge)*(1.0-smoothstep(.78,.84,edge));
float bankX = (edge-.852)/(.042+.038*drift);
float bank = smoothstep(.778,.813,edge)*exp(-bankX*bankX)*(.52+.77*lump);
float chips = smoothstep(.88,.92,edge)*(1.0-smoothstep(.945,.985,edge))*scatter;
float pile = (bank+.62*chips)*(1.0-smoothstep(.955,.995,v));
float wall = smoothstep(.745,.805,edge)*(1.0-smoothstep(.805,.845,edge));
float depth = -2.6*bed + 6.4*pile;
return float4(depth*fresh, saturate(pile*1.22), wall, saturate(bed+pile+.50*wall)*fresh);
"""

# Linear approximations to the canvas colours in powder.js:37-39. A broad
# shaved bed replaces the groomer completely, so keep it closer to piste white.
_GROOVE_COLOUR = """
float3 floorRGB = float3(.56,.65,.86) - Cut.b*float3(.108,.104,.039);   // lead: r65 showed the zip's canvas blue reads as paint under UE lighting
return float4(lerp(floorRGB,float3(.966,.966,1.0),Cut.g), lerp(.40,.84,Cut.g));
"""
_SCRAPE_COLOUR = """
float3 floorRGB = float3(.715,.795,.925) - Cut.b*float3(.25,.21,.11);
return float4(lerp(floorRGB,float3(.98,.99,1.0),Cut.g), lerp(.31,.88,Cut.g));
"""

# Surface gradient of the entire height field, including longitudinal chips.
# Reconstruct the receiving slope from scene depth before perturbing it.
_RELIEF = """
float3 dx = ddx(PosCm), dy = ddy(PosCm);
float3 n = cross(dx,dy);
float area = max(length(n),1e-6);
float facing = n.z < 0.0 ? -1.0 : 1.0;
n *= facing/area;
float3 grad = (ddx(Cut.r)*cross(dy,n) + ddy(Cut.r)*cross(n,dx))*(facing/area);
grad *= min(1.0, 1.24*rsqrt(max(dot(grad,grad),1e-6)));
float3 normalWS = normalize(n - grad + float3(0,0,1e-5));
return float4(normalWS, Cut.a*smoothstep(.58,.78,n.z));
"""


def _profile(kind):
    if kind == "scrape":
        return _TRACK_NOISE + _SCRAPE
    if kind == "ski":
        shape = "float centre = v < .5 ? .33 : .67, waist = 4.2, margin = 3.6;"
    else:
        shape = "float centre = .5, waist = 10.5, margin = 5.6;"
    return _TRACK_NOISE + shape + _GROOVE


def build_trail_material(path, kind):
    if kind not in ("ski", "board", "scrape"):
        raise RuntimeError(f"Unsupported trail kind: {kind}")
    try:
        mat = _asset(path, unreal.Material, unreal.MaterialFactoryNew)
        mat.set_editor_property("material_domain", unreal.MaterialDomain.MD_DEFERRED_DECAL)
        mat.set_editor_property("tangent_space_normal", False)
        graph = _Graph(mat)
        world = graph.node("WorldPosition", -1900, 0)
        uv = graph.node("TextureCoordinate", -1900, 240, coordinate_index=0)
        age = graph.node("ScalarParameter", -1900, 480, parameter_name="Age", default_value=0.0)
        cut = graph.custom("Snow profile - " + kind, -1500, 240, _profile(kind),
                           PosCm=world, TrailUV=uv, TrackAge=age)
        surface = graph.custom("Floor and sunlit lip", -900, 440,
                               _SCRAPE_COLOUR if kind == "scrape" else _GROOVE_COLOUR, Cut=cut)
        relief = graph.custom("World relief and coverage", -900, 0, _RELIEF, PosCm=world, Cut=cut)
        graph.output(graph.mask(surface, -360, 440, True), MP.MP_BASE_COLOR)
        graph.output(graph.mask(surface, -360, 640, False), MP.MP_ROUGHNESS)
        graph.output(graph.mask(relief, -360, 0, True), MP.MP_NORMAL)
        graph.output(graph.mask(relief, -360, 200, False), MP.MP_OPACITY)
        if not EAL.save_loaded_asset(mat, False):
            raise RuntimeError(f"Cannot save {path}")
        return mat
    except Exception as exc:
        raise RuntimeError(f"Failed to build {path}: {exc}") from exc


def make_instance(parent, path, age):
    try:
        if not parent or not 0.0 <= float(age) <= 1.0:
            raise RuntimeError("A valid parent and Age in [0, 1] are required")
        inst = _asset(path, unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew)
        MEL.set_material_instance_parent(inst, parent)
        if inst.get_editor_property("parent") != parent:
            raise RuntimeError("Cannot assign material parent")
        if not MEL.set_material_instance_scalar_parameter_value(inst, "Age", float(age)):
            raise RuntimeError("Cannot set Age")
        if not EAL.save_loaded_asset(inst, False):
            raise RuntimeError(f"Cannot save {path}")
        return inst
    except Exception as exc:
        raise RuntimeError(f"Failed to create or update {path}: {exc}") from exc
