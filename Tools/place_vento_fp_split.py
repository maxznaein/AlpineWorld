"""First-person fix: the arms rig is tilted up 46 degrees to sit in frame, which stood the skis upright in mid-air.
Hide legs/skis on that rig and add a second, untilted copy showing only boots, bindings and skis flat on the snow ahead.
Run AFTER place_vento_fp_rider.py.   Marker VENTO_FP_SPLIT_OK."""
exec(open('C:/AlpineWorld/Unreal/Tools/place_vento_fp_rider.py', encoding='utf-8').read().split('def main')[0])
LOWER = {'Pants', 'Boot', 'Binding', 'SkiTop', 'SkiBase', 'Buckle'}   # hidden on the arms rig
SKIS = LOWER - {'Pants', 'Buckle'}   # Buckle also covers strap rings at head height, which floated in frame in r46;                                            # shown on the snow copy (no legs: they would stand ahead of you)
AHEAD = 138.0          # cm the skis sit ahead of the eye so boots land on the bottom edge of the frame
FOOT_UP = 32.0         # cm from snow to the foot bone (r45 at 14 buried the ski tops)
SKI_LABEL = LABEL + '_Skis'

def hidden_material():
    path = DIR + '/M_FPHidden'
    m = u.load_asset(path) if eal.does_asset_exist(path) else tools.create_asset('M_FPHidden', DIR, u.Material, u.MaterialFactoryNew())
    mel.delete_all_material_expressions(m)
    m.set_editor_property('blend_mode', u.BlendMode.BLEND_MASKED)
    m.set_editor_property('used_with_skeletal_mesh', True)
    zero = mel.create_material_expression(m, u.MaterialExpressionConstant, -200, 0)   # constant 0 -> every pixel masked out
    mel.connect_material_property(zero, '', u.MaterialProperty.MP_OPACITY_MASK)
    save(m)
    return m

def main():
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = actors.get_all_level_actors()
    arms = [a for a in scene if a.get_actor_label() == LABEL]
    need(len(arms) == 1, 'run place_vento_fp_rider.py first')
    for old in scene:
        if old.get_actor_label() == SKI_LABEL: actors.destroy_actor(old)
    comp = arms[0].skeletal_mesh_component
    mesh = comp.get_skeletal_mesh_asset()
    slots = [str(sm.material_slot_name).removeprefix('M_Skier_') for sm in mesh.materials]
    need(LOWER <= set(slots), 'slots ' + repr(slots))
    hide = hidden_material()
    for i, slot in enumerate(slots):
        if slot in LOWER | {'GoggleFrame'}: comp.set_material(i, hide)   # goggle rims floated mid-frame in r45
    # heading of the source rig, as place_vento_fp_rider.rig_transform measures it
    pose = u.AnimPoseExtensions.get_reference_pose(mesh.skeleton)
    joint = lambda n: u.AnimPoseExtensions.get_bone_pose(pose, n, u.AnimPoseSpaces.WORLD).translation
    hands, feet = (joint('hand_l') + joint('hand_r')) * .5, (joint('foot_l') + joint('foot_r')) * .5
    heading = math.degrees(math.atan2(hands.y - feet.y, hands.x - feet.x))
    ground = Ground([a for a in scene if a.get_actor_label() == 'Vento_Mountain'][0])
    c, s = math.cos(math.radians(YAW)), math.sin(math.radians(YAW))
    px, py = X + AHEAD * c, Y + AHEAD * s
    slope = math.degrees(math.atan2(ground(px + 100 * c, py + 100 * s) - ground(px - 100 * c, py - 100 * s), 200))
    loc = u.Vector(px, py, ground(px, py) + FOOT_UP - feet.z)
    rot = u.Rotator(roll=0, pitch=0, yaw=-heading).combine(u.Rotator(roll=0, pitch=slope, yaw=YAW))
    skis = actors.spawn_actor_from_class(u.SkeletalMeshActor, loc, rot)
    skis.set_actor_label(SKI_LABEL)
    sc = skis.skeletal_mesh_component
    sc.set_skeletal_mesh_asset(mesh)
    sc.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    sc.set_cull_distance(600.0)
    for i, slot in enumerate(slots):
        if slot not in SKIS: sc.set_material(i, hide)
    sc.set_editor_property('animation_mode', u.AnimationMode.ANIMATION_SINGLE_NODE)
    sc.set_editor_property('animation_data', comp.get_editor_property('animation_data'))   # same held pose as the arms
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_FP_SPLIT_OK slope=%.1f loc=%s feet=%s heading=%.1f' % (slope, loc, feet, heading))

main()
