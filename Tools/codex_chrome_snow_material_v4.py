# M_VentoSnowV4.py
# Run with UnrealEditor-Cmd.exe Project.uproject -run=pythonscript
# -script="M_VentoSnowV4.py" -unattended -nop4

import unreal


ASSET_PATH = "/Game/AlpineWorld/Materials/Vento"
ASSET_NAME = "M_VentoSnowV4"
MATERIAL_PATH = ASSET_PATH + "/" + ASSET_NAME

MEL = unreal.MaterialEditingLibrary
EAL = unreal.EditorAssetLibrary

PREFIX = "[VentoSnowV4] "
FAILURES = []


def log(message):
    try:
        unreal.log(PREFIX + str(message))
    except Exception:
        print(PREFIX + str(message))


def attempt(label, function, *args, required=False, **kwargs):
    try:
        return function(*args, **kwargs)
    except Exception as exc:
        message = "{} failed: {}".format(label, exc)
        log(message)
        FAILURES.append(message)
        if required:
            raise RuntimeError(message) from exc
        return None


def set_prop(obj, name, value, required=False):
    return attempt(
        "Set {}".format(name),
        lambda: obj.set_editor_property(name, value),
        required=required,
    )


def enum_value(enum_name, value_name, required=True):
    return attempt(
        "{}.{}".format(enum_name, value_name),
        lambda: getattr(getattr(unreal, enum_name), value_name),
        required=required,
    )


def linear_color(r, g, b, a=1.0):
    return attempt(
        "Create LinearColor",
        lambda: unreal.LinearColor(r, g, b, a),
        required=True,
    )


def load_texture(paths):
    for path in paths:
        texture = attempt(
            "Load texture {}".format(path),
            lambda p=path: unreal.load_asset(p),
        )
        if texture is not None:
            return texture
    raise RuntimeError("No compatible engine fallback texture found")


def create_material():
    exists = attempt(
        "Check material directory",
        lambda: EAL.does_directory_exist(ASSET_PATH),
        required=True,
    )

    if not exists:
        created = attempt(
            "Create material directory",
            lambda: EAL.make_directory(ASSET_PATH),
            required=True,
        )
        if not created:
            raise RuntimeError("Could not create " + ASSET_PATH)

    exists = attempt(
        "Check existing material",
        lambda: EAL.does_asset_exist(MATERIAL_PATH),
        required=True,
    )

    if exists:
        material = attempt(
            "Load existing material",
            lambda: EAL.load_asset(MATERIAL_PATH),
            required=True,
        )

        if not isinstance(material, unreal.Material):
            raise RuntimeError(
                "Existing asset is not a Material: " + MATERIAL_PATH
            )

        attempt(
            "Clear existing material expressions",
            lambda: MEL.delete_all_material_expressions(material),
            required=True,
        )

        log("Rebuilding existing material")
        return material

    asset_tools = attempt(
        "Get AssetTools",
        lambda: unreal.AssetToolsHelpers.get_asset_tools(),
        required=True,
    )

    factory = attempt(
        "Create MaterialFactoryNew",
        lambda: unreal.MaterialFactoryNew(),
        required=True,
    )

    material = attempt(
        "Create snow material",
        lambda: asset_tools.create_asset(
            ASSET_NAME,
            ASSET_PATH,
            unreal.Material,
            factory,
        ),
        required=True,
    )

    if material is None:
        raise RuntimeError("Material creation returned None")

    return material


MAT = create_material()


def expression(class_name, x, y, description=""):
    cls = attempt(
        "Resolve {}".format(class_name),
        lambda: getattr(unreal, class_name),
        required=True,
    )

    node = attempt(
        "Create {}".format(class_name),
        lambda: MEL.create_material_expression(MAT, cls, x, y),
        required=True,
    )

    if node is None:
        raise RuntimeError("Cannot create " + class_name)

    if description:
        set_prop(node, "desc", description)

    return node


def connect(source, target, input_name, output_name=""):
    result = attempt(
        "Connect {} -> {}".format(output_name or "default", input_name),
        lambda: MEL.connect_material_expressions(
            source,
            output_name,
            target,
            input_name,
        ),
        required=True,
    )

    if result is False:
        raise RuntimeError(
            "Expression connection rejected: {}".format(input_name)
        )


def output(source, property_name, output_name=""):
    material_property = enum_value("MaterialProperty", property_name)

    result = attempt(
        "Connect material property {}".format(property_name),
        lambda: MEL.connect_material_property(
            source,
            output_name,
            material_property,
        ),
        required=True,
    )

    if result is False:
        raise RuntimeError(
            "Material property connection rejected: " + property_name
        )


def scalar(name, default, minimum, maximum, group, x, y, priority):
    node = expression(
        "MaterialExpressionScalarParameter",
        x,
        y,
        name,
    )

    set_prop(node, "parameter_name", name, True)
    set_prop(node, "default_value", float(default), True)
    set_prop(node, "slider_min", float(minimum))
    set_prop(node, "slider_max", float(maximum))
    set_prop(node, "group", group)
    set_prop(node, "sort_priority", priority)

    return node


def vector(name, rgba, group, x, y, priority):
    node = expression(
        "MaterialExpressionVectorParameter",
        x,
        y,
        name,
    )

    set_prop(node, "parameter_name", name, True)
    set_prop(node, "default_value", linear_color(*rgba), True)
    set_prop(node, "group", group)
    set_prop(node, "sort_priority", priority)

    return node


def texture_parameter(name, texture, group, x, y, priority):
    node = expression(
        "MaterialExpressionTextureObjectParameter",
        x,
        y,
        name,
    )

    set_prop(node, "parameter_name", name, True)
    set_prop(node, "texture", texture, True)
    set_prop(node, "group", group)
    set_prop(node, "sort_priority", priority)

    sampler = enum_value(
        "MaterialSamplerType",
        "SAMPLERTYPE_COLOR",
        required=False,
    )

    if sampler is not None:
        set_prop(node, "sampler_type", sampler)

    return node


def custom_input(name):
    item = attempt(
        "Create CustomInput {}".format(name),
        lambda: unreal.CustomInput(),
        required=True,
    )

    set_prop(item, "input_name", name, True)
    return item


def custom_node(title, code, output_type, inputs, x, y):
    node = expression("MaterialExpressionCustom", x, y, title)

    set_prop(node, "description", title)
    set_prop(node, "code", code, True)

    set_prop(
        node,
        "output_type",
        enum_value("CustomMaterialOutputType", output_type),
        True,
    )

    set_prop(
        node,
        "inputs",
        [custom_input(name) for name, _, _ in inputs],
        True,
    )

    for name, source, source_output in inputs:
        connect(source, node, name, source_output)

    return node


def component_mask(source, r, g, b, a, x, y):
    node = expression(
        "MaterialExpressionComponentMask",
        x,
        y,
    )

    set_prop(node, "r", r, True)
    set_prop(node, "g", g, True)
    set_prop(node, "b", b, True)
    set_prop(node, "a", a, True)

    connect(source, node, "")

    return node


# ---------------------------------------------------------------------------
# Material configuration
# ---------------------------------------------------------------------------

set_prop(
    MAT,
    "material_domain",
    enum_value("MaterialDomain", "MD_SURFACE"),
    True,
)

set_prop(
    MAT,
    "blend_mode",
    enum_value("BlendMode", "BLEND_OPAQUE"),
    True,
)

set_prop(
    MAT,
    "shading_model",
    enum_value("MaterialShadingModel", "MSM_DEFAULT_LIT"),
)

set_prop(MAT, "two_sided", False)
set_prop(MAT, "tangent_space_normal", False, True)
set_prop(MAT, "use_material_attributes", False)
set_prop(MAT, "used_with_instanced_static_meshes", True)
set_prop(MAT, "used_with_nanite", True)

for usage_name in (
    "MATUSAGE_INSTANCED_STATIC_MESHES",
    "MATUSAGE_NANITE",
):
    usage = enum_value("MaterialUsage", usage_name, required=False)

    if usage is not None:
        attempt(
            "Enable {}".format(usage_name),
            lambda u=usage: MEL.set_material_usage(MAT, u),
        )

# Allow ordinary DBuffer decals to affect the material.
decal_response = enum_value(
    "MaterialDecalResponse",
    "MDR_COLOR_NORMAL_ROUGHNESS",
    required=False,
)

if decal_response is not None:
    set_prop(MAT, "decal_response", decal_response)


# ---------------------------------------------------------------------------
# Fallback textures
# Replace the white snow defaults with tileable sRGB snow albedo textures.
# The procedural detail remains active with the engine defaults.
# ---------------------------------------------------------------------------

white_texture = load_texture([
    "/Engine/EngineResources/WhiteSquareTexture.WhiteSquareTexture",
    "/Engine/EngineResources/WhiteSquareTexture",
    "/Engine/EngineResources/DefaultTexture.DefaultTexture",
])

powder_tex = texture_parameter(
    "Powder",
    white_texture,
    "01 Snow Textures",
    -3600,
    -1600,
    0,
)

groomed_tex = texture_parameter(
    "Groomed",
    white_texture,
    "01 Snow Textures",
    -3600,
    -1300,
    1,
)

crust_tex = texture_parameter(
    "Crust",
    white_texture,
    "01 Snow Textures",
    -3600,
    -1000,
    2,
)

track_tex = texture_parameter(
    "SkiTrackMask",
    white_texture,
    "08 Ski Tracks",
    -3600,
    -700,
    0,
)


# ---------------------------------------------------------------------------
# Scalar parameter bank
# Distances and tiling sizes use Unreal world units (centimetres).
# ---------------------------------------------------------------------------

PARAMETERS = [
    # Name, default, minimum, maximum, group
    ("MacroTiling",           600.0,   50.0,  3000.0, "02 World Mapping"),
    ("MicroTiling",            50.0,    5.0,   300.0, "02 World Mapping"),
    ("DistanceBlend",        2500.0,  100.0, 20000.0, "02 World Mapping"),
    ("TriplanarSharpness",      4.0,    1.0,    16.0, "02 World Mapping"),
    ("MacroStrength",           0.65,   0.0,     1.0, "02 World Mapping"),
    ("MicroStrength",           0.80,   0.0,     1.0, "02 World Mapping"),
    ("VariationStrength",       0.09,   0.0,     0.4, "02 World Mapping"),

    ("PisteStrength",           1.0,    0.0,     2.0, "03 Layer Blend"),
    ("RockStrength",            1.0,    0.0,     2.0, "03 Layer Blend"),
    ("SlopeStart",              0.50,   0.0,     1.0, "03 Layer Blend"),
    ("SlopeEnd",                0.82,   0.0,     1.0, "03 Layer Blend"),
    ("SlopeStrength",           1.0,    0.0,     1.0, "03 Layer Blend"),
    ("CrustStrength",           1.0,    0.0,     2.0, "03 Layer Blend"),
    ("PowderBrightness",        0.94,   0.0,     1.5, "03 Layer Blend"),
    ("GroomedBrightness",       0.88,   0.0,     1.5, "03 Layer Blend"),
    ("CrustBrightness",         0.78,   0.0,     1.5, "03 Layer Blend"),
    ("GroomedRidgeStrength",    0.075,  0.0,     0.3, "03 Layer Blend"),
    ("GroomedRidgeSpacing",     4.0,    1.0,    15.0, "03 Layer Blend"),
    ("GroomedDirection",        0.0, -180.0,   180.0, "03 Layer Blend"),

    ("NormalStrength",          0.65,   0.0,     3.0, "04 Surface Normal"),
    ("NormalFadeStart",       400.0,    0.0,  5000.0, "04 Surface Normal"),
    ("NormalFadeEnd",        3000.0,  100.0, 20000.0, "04 Surface Normal"),
    ("GrazingFade",             0.32,   0.01,    1.0, "04 Surface Normal"),
    ("HeightStrength",          1.8,    0.0,    10.0, "04 Surface Normal"),
    ("GrainScale",              2.5,    0.25,   15.0, "04 Surface Normal"),
    ("GrainStrength",           0.16,   0.0,     1.0, "04 Surface Normal"),

    ("PowderRoughness",         0.80,   0.55,    0.85, "05 Roughness"),
    ("GroomedRoughness",        0.68,   0.55,    0.85, "05 Roughness"),
    ("CrustRoughness",          0.61,   0.55,    0.85, "05 Roughness"),
    ("RoughnessVariation",      0.055,  0.0,     0.3, "05 Roughness"),
    ("SpecularStrength",        0.36,   0.0,     1.0, "05 Roughness"),

    ("ShadowStrength",          0.48,   0.0,     1.0, "06 Snow Scattering"),
    ("FresnelStrength",         0.32,   0.0,     1.0, "06 Snow Scattering"),
    ("FresnelPower",            3.5,    0.1,    12.0, "06 Snow Scattering"),

    ("SparkleStrength",         0.85,   0.0,     1.0, "07 Sparkle"),
    ("SparkleDensity",          0.01,   0.0,     0.1, "07 Sparkle"),
    ("SparkleScale",            1.2,    0.1,    10.0, "07 Sparkle"),
    ("SparklePower",           96.0,    1.0,   512.0, "07 Sparkle"),
    ("SparkleFadeStart",      200.0,    0.0,  2000.0, "07 Sparkle"),
    ("SparkleFadeEnd",       1600.0,  100.0, 10000.0, "07 Sparkle"),
    ("SparkleRoughnessDrop",    0.22,   0.0,     0.3, "07 Sparkle"),
    ("SparkleSpecularBoost",    0.60,   0.0,     1.0, "07 Sparkle"),

    ("SkiTrackStrength",        0.0,    0.0,     1.0, "08 Ski Tracks"),
    ("SkiTrackWorldSize",    2000.0,   10.0, 50000.0, "08 Ski Tracks"),
    ("SkiTrackDarkening",       0.12,   0.0,     0.5, "08 Ski Tracks"),
    ("SkiTrackDepth",           0.35,   0.0,     2.0, "08 Ski Tracks"),
    ("SkiTrackRoughness",       0.58,   0.55,    0.85, "08 Ski Tracks"),
]

P = {}

for index, (name, default, lo, hi, group) in enumerate(PARAMETERS):
    column = index // 16
    row = index % 16

    P[name] = scalar(
        name,
        default,
        lo,
        hi,
        group,
        -4700 - column * 370,
        -1600 + row * 185,
        index,
    )


# ---------------------------------------------------------------------------
# Vector parameters
# ---------------------------------------------------------------------------

snow_tint = vector(
    "SnowTint",
    (0.92, 0.96, 1.0, 1.0),
    "03 Layer Blend",
    -3600,
    -300,
    100,
)

shadow_tint = vector(
    "ShadowTint",
    (0.62, 0.74, 1.0, 1.0),
    "06 Snow Scattering",
    -3600,
    0,
    101,
)

sun_direction = vector(
    "SunDirection",
    (0.35, -0.45, 0.82, 1.0),
    "07 Sparkle",
    -3600,
    300,
    102,
)

track_origin = vector(
    "SkiTrackOrigin",
    (0.0, 0.0, 0.0, 1.0),
    "08 Ski Tracks",
    -3600,
    600,
    103,
)


# ---------------------------------------------------------------------------
# Geometry and view inputs
# Use the unperturbed interpolated vertex normal to avoid normal feedback.
# ---------------------------------------------------------------------------

world_pos = expression(
    "MaterialExpressionWorldPosition",
    -3600,
    950,
    "Absolute world position",
)

camera_vector = expression(
    "MaterialExpressionCameraVectorWS",
    -3600,
    1150,
    "Surface to camera",
)

camera_pos = expression(
    "MaterialExpressionCameraPositionWS",
    -3600,
    1350,
    "Camera world position",
)

vertex_color = expression(
    "MaterialExpressionVertexColor",
    -3600,
    1550,
    "R rock / B groomed piste",
)

vertex_normal = expression(
    "MaterialExpressionVertexNormalWS",
    -3600,
    1800,
    "Unperturbed world normal",
)

normal_interpolator = expression(
    "MaterialExpressionVertexInterpolator",
    -3250,
    1800,
    "Interpolated geometric normal",
)

connect(vertex_normal, normal_interpolator, "")

camera_distance = expression(
    "MaterialExpressionDistance",
    -3200,
    1250,
    "Camera distance in centimetres",
)

connect(world_pos, camera_distance, "A")
connect(camera_pos, camera_distance, "B")


def param_inputs(*names):
    return [(name, P[name], "") for name in names]


# ---------------------------------------------------------------------------
# World-space snow sampling
# RGB = blended snow albedo
# A   = height signal used for derivative-based bump mapping
# ---------------------------------------------------------------------------

SNOW_CODE = r"""
struct FVentoSnowFunctions
{
    float Hash31(float3 p)
    {
        p = frac(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return frac((p.x + p.y) * p.z);
    }

    float Noise3(float3 p)
    {
        float3 i = floor(p);
        float3 f = frac(p);
        f = f * f * (3.0 - 2.0 * f);

        float a = Hash31(i + float3(0,0,0));
        float b = Hash31(i + float3(1,0,0));
        float c = Hash31(i + float3(0,1,0));
        float d = Hash31(i + float3(1,1,0));
        float e = Hash31(i + float3(0,0,1));
        float f1 = Hash31(i + float3(1,0,1));
        float g = Hash31(i + float3(0,1,1));
        float h = Hash31(i + float3(1,1,1));

        return lerp(
            lerp(lerp(a,b,f.x), lerp(c,d,f.x), f.y),
            lerp(lerp(e,f1,f.x), lerp(g,h,f.x), f.y),
            f.z
        );
    }

    float3 Tri(
        Texture2D T,
        SamplerState S,
        float3 p,
        float3 w,
        float3 n
    )
    {
        float2 uvX = p.zy;
        float2 uvY = p.xz;
        float2 uvZ = p.xy;

        uvX.x *= n.x < 0.0 ? -1.0 : 1.0;
        uvY.x *= n.y < 0.0 ? -1.0 : 1.0;
        uvZ.x *= n.z < 0.0 ? -1.0 : 1.0;

        float3 sx = Texture2DSample(T, S, uvX).rgb;
        float3 sy = Texture2DSample(T, S, uvY).rgb;
        float3 sz = Texture2DSample(T, S, uvZ).rgb;

        return sx * w.x + sy * w.y + sz * w.z;
    }
};

FVentoSnowFunctions F;

float3 N = normalize(GeoNormal);
float3 W = pow(max(abs(N), 0.0001), max(Sharpness, 1.0));
W /= max(W.x + W.y + W.z, 0.0001);

float3 P = WorldPos;

float3 macroP = P / max(MacroTiling, 1.0);
float3 microP = P / max(MicroTiling, 1.0);

// Rotate the micro projection to break alignment with the macro scale.
microP.xy = float2(
    0.798636 * microP.x - 0.601815 * microP.y,
    0.601815 * microP.x + 0.798636 * microP.y
);

float3 powderMacro = F.Tri(
    PowderTex, PowderTexSampler, macroP, W, N
);

float3 groomedMacro = F.Tri(
    GroomedTex, GroomedTexSampler,
    macroP + float3(0.31, 0.73, 0.17), W, N
);

float3 crustMacro = F.Tri(
    CrustTex, CrustTexSampler,
    macroP + float3(0.57, 0.21, 0.83), W, N
);

float3 powderMicro = F.Tri(
    PowderTex, PowderTexSampler,
    microP + float3(0.13, 0.47, 0.29), W, N
);

float3 groomedMicro = F.Tri(
    GroomedTex, GroomedTexSampler,
    microP + float3(0.71, 0.19, 0.53), W, N
);

float3 crustMicro = F.Tri(
    CrustTex, CrustTexSampler,
    microP + float3(0.37, 0.89, 0.11), W, N
);

float distanceFade = smoothstep(
    max(DistanceBlend, 1.0) * 0.20,
    max(DistanceBlend, 1.0),
    CamDistance
);

float microWeight = saturate(MicroStrength) * (1.0 - distanceFade);

float3 powder = lerp(
    lerp(float3(1,1,1), powderMacro, saturate(MacroStrength)),
    powderMicro,
    microWeight
);

float3 groomed = lerp(
    lerp(float3(1,1,1), groomedMacro, saturate(MacroStrength)),
    groomedMicro,
    microWeight
);

float3 crust = lerp(
    lerp(float3(1,1,1), crustMacro, saturate(MacroStrength)),
    crustMicro,
    microWeight
);

powder *= PowderBrightness;
groomed *= GroomedBrightness;
crust *= CrustBrightness;

float slopeLow = min(SlopeStart, SlopeEnd);
float slopeHigh = max(SlopeStart, SlopeEnd) + 0.0001;

float steep = 1.0 - smoothstep(
    slopeLow,
    slopeHigh,
    saturate(N.z)
);

float rock = saturate(VertexRGB.r * RockStrength);
float piste = saturate(VertexRGB.b * PisteStrength);

float crustMask = saturate(
    max(rock, steep * SlopeStrength) * CrustStrength
);

float3 snow = lerp(powder, groomed, piste);
snow = lerp(snow, crust, crustMask);

float variationA = F.Noise3(P / 760.0);
float variationB = F.Noise3(P / 237.0 + 8.73);

float variation = (
    variationA * 0.68 + variationB * 0.32 - 0.5
) * 2.0;

snow *= 1.0 + variation * VariationStrength;

float angle = radians(GroomedDirection);
float2 ridgeAxis = float2(cos(angle), sin(angle));

float ridgeCoord = dot(P.xy, ridgeAxis)
    / max(GroomedRidgeSpacing, 0.1);

float ridgeAA = 1.0 - smoothstep(
    0.15,
    0.50,
    fwidth(ridgeCoord)
);

float ridge = cos(ridgeCoord * 6.28318530718);
ridge *= ridgeAA * (1.0 - distanceFade);
ridge *= piste * (1.0 - crustMask);

snow *= 1.0 + ridge * GroomedRidgeStrength;

float3 grainP = P / max(GrainScale, 0.01);

float grainFootprint = max(
    length(ddx(grainP)),
    length(ddy(grainP))
);

float grainAA = 1.0 - smoothstep(0.25, 0.90, grainFootprint);

float grain = (F.Noise3(grainP) - 0.5) * 2.0;
grain *= grainAA * (1.0 - distanceFade);

snow *= 1.0 + grain * GrainStrength * 0.12;

float height = dot(snow, float3(0.2126, 0.7152, 0.0722));
height += grain * GrainStrength;
height += ridge * GroomedRidgeStrength;

return float4(saturate(snow), height);
"""

snow_inputs = [
    ("PowderTex", powder_tex, ""),
    ("GroomedTex", groomed_tex, ""),
    ("CrustTex", crust_tex, ""),
    ("WorldPos", world_pos, ""),
    ("GeoNormal", normal_interpolator, ""),
    ("VertexRGB", vertex_color, ""),
    ("CamDistance", camera_distance, ""),
    ("Sharpness", P["TriplanarSharpness"], ""),
] + param_inputs(
    "MacroTiling",
    "MicroTiling",
    "DistanceBlend",
    "MacroStrength",
    "MicroStrength",
    "VariationStrength",
    "PisteStrength",
    "RockStrength",
    "SlopeStart",
    "SlopeEnd",
    "SlopeStrength",
    "CrustStrength",
    "PowderBrightness",
    "GroomedBrightness",
    "CrustBrightness",
    "GroomedRidgeStrength",
    "GroomedRidgeSpacing",
    "GroomedDirection",
    "GrainScale",
    "GrainStrength",
)

snow = custom_node(
    "Vento | Two-scale triplanar snow",
    SNOW_CODE,
    "CMOT_FLOAT4",
    snow_inputs,
    -2200,
    -1450,
)

snow_rgb = component_mask(
    snow, True, True, True, False, -1550, -1400
)

snow_height = component_mask(
    snow, False, False, False, True, -1550, -1200
)


# ---------------------------------------------------------------------------
# Optional world-space ski-track mask
# White mask pixels represent compressed snow.
# SkiTrackOrigin is the centre of the projected square.
# ---------------------------------------------------------------------------

TRACK_CODE = r"""
float2 uv = (
    WorldPos.xy - TrackOrigin.xy
) / max(SkiTrackWorldSize, 1.0) + 0.5;

float2 inside = step(float2(0,0), uv)
              * step(uv, float2(1,1));

float mask = Texture2DSample(
    TrackTex,
    TrackTexSampler,
    saturate(uv)
).r;

return saturate(
    mask * inside.x * inside.y * SkiTrackStrength
);
"""

track = custom_node(
    "Vento | Ski-track decal mask",
    TRACK_CODE,
    "CMOT_FLOAT1",
    [
        ("TrackTex", track_tex, ""),
        ("WorldPos", world_pos, ""),
        ("TrackOrigin", track_origin, ""),
    ] + param_inputs(
        "SkiTrackWorldSize",
        "SkiTrackStrength",
    ),
    -2150,
    -200,
)


# ---------------------------------------------------------------------------
# World-space bump normal
# Height derivatives are converted into a surface gradient.
# The effect fades at distance and at grazing angles.
# ---------------------------------------------------------------------------

NORMAL_CODE = r"""
float3 N = normalize(GeoNormal);
float3 V = normalize(ViewDir);

float height = SnowHeight * HeightStrength
             - TrackMask * SkiTrackDepth;

float3 dpdx = ddx(WorldPos);
float3 dpdy = ddy(WorldPos);

float dhdx = ddx(height);
float dhdy = ddy(height);

float3 R1 = cross(dpdy, N);
float3 R2 = cross(N, dpdx);

float det = dot(dpdx, R1);

float3 gradient = (
    R1 * dhdx + R2 * dhdy
) * sign(det) / max(abs(det), 0.00001);

float gradientLength = length(gradient);
gradient /= max(1.0, gradientLength / 0.65);

float distanceFade = 1.0 - smoothstep(
    NormalFadeStart,
    max(NormalFadeEnd, NormalFadeStart + 1.0),
    CamDistance
);

float grazing = smoothstep(
    0.02,
    max(GrazingFade, 0.03),
    saturate(dot(N, V))
);

float strength = max(NormalStrength, 0.0)
               * distanceFade
               * grazing;

return normalize(N - gradient * strength);
"""

normal = custom_node(
    "Vento | Distance-filtered world normal",
    NORMAL_CODE,
    "CMOT_FLOAT3",
    [
        ("GeoNormal", normal_interpolator, ""),
        ("ViewDir", camera_vector, ""),
        ("WorldPos", world_pos, ""),
        ("CamDistance", camera_distance, ""),
        ("SnowHeight", snow_height, ""),
        ("TrackMask", track, ""),
    ] + param_inputs(
        "NormalStrength",
        "NormalFadeStart",
        "NormalFadeEnd",
        "GrazingFade",
        "HeightStrength",
        "SkiTrackDepth",
    ),
    -850,
    -300,
)


# ---------------------------------------------------------------------------
# Blue-tinted snow scattering approximation
# SunDirection points from the surface toward the directional light.
# This approximates shaded orientation without sampling dynamic shadow maps.
# ---------------------------------------------------------------------------

COLOR_CODE = r"""
float3 N = normalize(SurfaceNormal);
float3 V = normalize(ViewDir);

float3 L = SunDir.rgb;
L /= max(length(L), 0.0001);

float NdotV = saturate(dot(N, V));
float NdotL = saturate(dot(N, L));

float fresnel = pow(
    1.0 - NdotV,
    max(FresnelPower, 0.01)
);

float shade = 1.0 - smoothstep(0.0, 0.75, NdotL);

float scatter = saturate(
    shade * ShadowStrength
    + fresnel * FresnelStrength
);

float3 ambientTint = lerp(
    float3(1,1,1),
    saturate(ShadowColor.rgb),
    scatter
);

float3 albedo = SnowColor * SnowColorTint.rgb;
albedo *= ambientTint;

albedo *= 1.0 - saturate(
    TrackMask * SkiTrackDarkening
);

return saturate(albedo);
"""

base_color = custom_node(
    "Vento | Blue snow scattering",
    COLOR_CODE,
    "CMOT_FLOAT3",
    [
        ("SnowColor", snow_rgb, ""),
        ("SnowColorTint", snow_tint, ""),
        ("ShadowColor", shadow_tint, ""),
        ("SurfaceNormal", normal, ""),
        ("ViewDir", camera_vector, ""),
        ("SunDir", sun_direction, ""),
        ("TrackMask", track, ""),
    ] + param_inputs(
        "ShadowStrength",
        "FresnelStrength",
        "FresnelPower",
        "SkiTrackDarkening",
    ),
    0,
    -1250,
)


# ---------------------------------------------------------------------------
# Procedural sparse glitter
# Approximately 1% of spatial cells are eligible at the default density.
# Glints affect only roughness and specular. No emissive contribution.
# ---------------------------------------------------------------------------

SPARKLE_CODE = r"""
struct FVentoSparkleFunctions
{
    float Hash31(float3 p)
    {
        p = frac(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return frac((p.x + p.y) * p.z);
    }
};

FVentoSparkleFunctions F;

float3 N = normalize(SurfaceNormal);
float3 V = normalize(ViewDir);

float3 L = SunDir.rgb;
L /= max(length(L), 0.0001);

float3 q = WorldPos / max(SparkleScale, 0.01);
float3 cell = floor(q);

float randomValue = F.Hash31(cell);

float eligible = step(
    1.0 - saturate(SparkleDensity),
    randomValue
);

float3 randomVector = float3(
    F.Hash31(cell + float3(17.1, 31.7, 11.3)),
    F.Hash31(cell + float3(51.3, 19.2, 73.1)),
    F.Hash31(cell + float3(93.4, 47.6, 29.8))
) * 2.0 - 1.0;

float3 tangentJitter = randomVector
    - N * dot(randomVector, N);

float3 crystalNormal = normalize(
    N + tangentJitter * 0.48
);

float3 reflectedSun = reflect(-L, crystalNormal);

float reflectionAlignment = saturate(
    dot(V, reflectedSun)
);

float viewSun = saturate(dot(V, L) * 0.5 + 0.5);

float angularGlint = pow(
    reflectionAlignment,
    max(SparklePower, 1.0)
);

angularGlint *= lerp(0.65, 1.0, viewSun);
angularGlint *= saturate(dot(N, L) * 4.0);

float distanceFade = 1.0 - smoothstep(
    SparkleFadeStart,
    max(SparkleFadeEnd, SparkleFadeStart + 1.0),
    CamDistance
);

float footprint = max(length(ddx(q)), length(ddy(q)));

float spatialAA = 1.0 - smoothstep(
    0.30,
    0.95,
    footprint
);

float grazingFade = smoothstep(
    0.08,
    0.35,
    saturate(dot(N, V))
);

float glint = eligible
            * angularGlint
            * distanceFade
            * spatialAA
            * grazingFade
            * SparkleStrength;

glint *= 1.0 - TrackMask * 0.65;

return saturate(glint);
"""

sparkle = custom_node(
    "Vento | Sparse view-dependent crystal reflection",
    SPARKLE_CODE,
    "CMOT_FLOAT1",
    [
        ("WorldPos", world_pos, ""),
        ("SurfaceNormal", normal, ""),
        ("ViewDir", camera_vector, ""),
        ("SunDir", sun_direction, ""),
        ("CamDistance", camera_distance, ""),
        ("TrackMask", track, ""),
    ] + param_inputs(
        "SparkleStrength",
        "SparkleDensity",
        "SparkleScale",
        "SparklePower",
        "SparkleFadeStart",
        "SparkleFadeEnd",
    ),
    0,
    100,
)


# ---------------------------------------------------------------------------
# Layer-dependent roughness
# ---------------------------------------------------------------------------

ROUGHNESS_CODE = r"""
float3 N = normalize(GeoNormal);

float slopeLow = min(SlopeStart, SlopeEnd);
float slopeHigh = max(SlopeStart, SlopeEnd) + 0.0001;

float steep = 1.0 - smoothstep(
    slopeLow,
    slopeHigh,
    saturate(N.z)
);

float rock = saturate(VertexRGB.r * RockStrength);
float piste = saturate(VertexRGB.b * PisteStrength);

float crustMask = saturate(
    max(rock, steep * SlopeStrength) * CrustStrength
);

float roughness = lerp(
    PowderRoughness,
    GroomedRoughness,
    piste
);

roughness = lerp(
    roughness,
    CrustRoughness,
    crustMask
);

roughness += (
    saturate(SnowHeight) - 0.75
) * RoughnessVariation;

roughness = lerp(
    roughness,
    SkiTrackRoughness,
    TrackMask
);

roughness -= Glint * SparkleRoughnessDrop;

return clamp(roughness, 0.55, 0.85);
"""

roughness = custom_node(
    "Vento | Snow roughness 0.55 to 0.85",
    ROUGHNESS_CODE,
    "CMOT_FLOAT1",
    [
        ("GeoNormal", normal_interpolator, ""),
        ("VertexRGB", vertex_color, ""),
        ("SnowHeight", snow_height, ""),
        ("TrackMask", track, ""),
        ("Glint", sparkle, ""),
    ] + param_inputs(
        "SlopeStart",
        "SlopeEnd",
        "SlopeStrength",
        "RockStrength",
        "PisteStrength",
        "CrustStrength",
        "PowderRoughness",
        "GroomedRoughness",
        "CrustRoughness",
        "RoughnessVariation",
        "SkiTrackRoughness",
        "SparkleRoughnessDrop",
    ),
    750,
    300,
)


# ---------------------------------------------------------------------------
# Dielectric specular response
# ---------------------------------------------------------------------------

SPECULAR_CODE = r"""
return saturate(
    SpecularStrength + Glint * SparkleSpecularBoost
);
"""

specular = custom_node(
    "Vento | Crystal specular",
    SPECULAR_CODE,
    "CMOT_FLOAT1",
    [
        ("Glint", sparkle, ""),
    ] + param_inputs(
        "SpecularStrength",
        "SparkleSpecularBoost",
    ),
    750,
    -150,
)

metallic = expression(
    "MaterialExpressionConstant",
    750,
    -500,
    "Non-metallic snow",
)

set_prop(metallic, "r", 0.0, True)


# ---------------------------------------------------------------------------
# Material output connections
# ---------------------------------------------------------------------------

output(base_color, "MP_BASE_COLOR")
output(normal, "MP_NORMAL")
output(roughness, "MP_ROUGHNESS")
output(specular, "MP_SPECULAR")
output(metallic, "MP_METALLIC")

# Emissive remains disconnected and therefore black.

attempt(
    "Update material editor state",
    lambda: MAT.post_edit_change(),
)

attempt(
    "Recompile snow material",
    lambda: MEL.recompile_material(MAT),
    required=True,
)

saved = attempt(
    "Save snow material",
    lambda: EAL.save_loaded_asset(MAT, False),
    required=True,
)

if not saved:
    raise RuntimeError("Failed to save " + MATERIAL_PATH)

log("Saved " + MATERIAL_PATH)
log("Scalar parameters: {}".format(len(PARAMETERS)))
log("Texture parameters: 4 including optional ski-track mask")
log("Vector parameters: 4")
log("Optional API failures: {}".format(len(FAILURES)))
log("Material recompilation requested. Shader compilation unverified.")