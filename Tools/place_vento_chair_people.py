"""UE 5.9 editor Python. Replaces the blocky tube riders on the chairlift (fix_vento_lift_wires_riders.py) with the
crowd's real people in their seated clip, at the same seats. Re-run after that script. Marker VENTO_CHAIR_PEOPLE_OK."""
import json, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Characters/Crowd'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Crowd')
PEOPLE = json.load(open(os.path.join(SRC, 'people.json')))
RIDERS = 'Vento_Wire_R52_Rider'           # one instanced actor per outfit; instance origin = top of the chair's grip
LABEL = 'Vento_ChairPerson_'
SEAT = u.Vector(-8, 0, -265)              # the seated clip's origin is 55 cm under its hips (r89: at the tube rider's hip height, -210, they sat above the bench)
FACE_YAW = -90.0                          # crowd models face +Y; the chair faces +X
CABINS = 'Vento_Wire_R52_Cabin'
STAND = [u.Vector(-45, -40, -400), u.Vector(40, 35, -400), u.Vector(-30, 60, -400)]   # standing spots on the cabin floor (floor top is 408 under the grip)
WHO = ['A_ManCarver', 'B_WomanSkier', 'C_ManTourer', 'E_TeenSkier', 'G_Instructor', 'J_TeenChairRider', 'K_OlderMan',
       'L_WomanInstructor', 'D_WomanBoarder', 'M_StockyBoarder', 'F_Child', 'N_Boy']


def need(ok, msg):
    if not ok: raise RuntimeError(msg)


def main():
    actors = u.get_editor_subsystem(u.EditorActorSubsystem); levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    need(levels.load_level(MAP), 'load ' + MAP)
    seats = []; cabins = []
    for a in list(actors.get_all_level_actors()):
        label = a.get_actor_label()
        if label.startswith(LABEL): need(actors.destroy_actor(a), 'remove ' + label); continue
        if label.startswith(CABINS):
            for c in a.get_components_by_class(u.InstancedStaticMeshComponent): cabins += [c.get_instance_transform(i, True) for i in range(c.get_instance_count())]
        if not label.startswith(RIDERS): continue
        for c in a.get_components_by_class(u.InstancedStaticMeshComponent):
            seats += [c.get_instance_transform(i, True) for i in range(c.get_instance_count())]
            c.set_visibility(False, False)
    need(seats, 'no chair riders found: run fix_vento_lift_wires_riders.py first')
    meshes = {n: u.load_asset('%s/SK_Ppl_%s' % (DIR, n)) for n in WHO}
    clip = u.load_asset(DIR + '/Anims/A_Ppl_ChairliftSeated'); idle = u.load_asset(DIR + '/Anims/A_Ppl_IdleBoots')
    need(clip and idle and cabins and all(meshes.values()), 'missing crowd assets or cabins')
    rng = random.Random(52)
    spots = [(t, SEAT, 0.0, clip) for t in seats]
    # shortcut: nobody is placed in the gondola cabins, their glass material is opaque (r94) so people inside cannot be seen; add this back once the glass is see-through
    # spots += [(t, at, rng.choice((0.0, 90.0, 180.0, -90.0)), idle) for t in cabins for at in rng.sample(STAND, rng.choice((1, 2, 2, 3)))]
    for i, (t, at, turn, anim) in enumerate(spots):
        name = rng.choice(WHO)
        rot = u.Rotator(roll=0, pitch=0, yaw=FACE_YAW + turn).combine(t.rotation.rotator())
        a = actors.spawn_actor_from_class(u.SkeletalMeshActor, t.transform_location(at), rot)
        a.set_actor_label('%s%03d_%s' % (LABEL, i, name)); a.set_folder_path('ChairPeople')
        if i % 40 == 0 or i == len(seats): p = a.get_actor_location(); u.log('CHAIRPERSON %d %s %.0f %.0f %.0f yaw=%.0f' % (i, name, p.x, p.y, p.z, t.rotation.rotator().yaw))
        s = PEOPLE[name]['component_scale']; a.set_actor_scale3d(u.Vector(s, s, s))
        c = a.skeletal_mesh_component
        c.set_skeletal_mesh_asset(meshes[name]); c.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        c.set_editor_property('animation_mode', u.AnimationMode.ANIMATION_SINGLE_NODE)
        ad = c.get_editor_property('animation_data')
        ad.set_editor_property('anim_to_play', anim); ad.set_editor_property('saved_looping', True)
        ad.set_editor_property('saved_playing', True); ad.set_editor_property('saved_position', rng.uniform(0, 5))
        ad.set_editor_property('saved_play_rate', rng.uniform(.8, 1.1))
        c.set_editor_property('animation_data', ad)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_CHAIR_PEOPLE_OK seats=%d cabins=%d people=%d' % (len(seats), len(cabins), len(spots)))


main()
