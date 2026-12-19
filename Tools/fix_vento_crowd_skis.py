"""Crowd skiers stood on the mountain mesh, under the groomed strip, so their skis were buried: lift them onto the strip.
Also swap the crouched 'Tuck' pose on crowd skiers (read as a blob) for a carve.   Marker VENTO_CROWD_SKIS_OK."""
exec(open('C:/AlpineWorld/Unreal/Tools/place_vento_snowkit.py', encoding='utf-8').read().split('def piste_edges')[0])
LIFT = 6.0     # cm above the strip surface for the actor origin (ski base sits a little under the origin)

def main():
    need(levels.load_level(MAP), 'load level')
    by = {a.get_actor_label(): a for a in actors.get_all_level_actors()}
    strip = Ground(by['Suncrest_Strip'])
    moved = swapped = 0
    for l, a in sorted(by.items()):
        if not l.startswith('Vento_Person'): continue
        p = a.get_actor_location(); z = strip(p.x, p.y)
        if z is None: continue                      # plaza people stay on the terrain
        u.log('CROWDCHK %s was %.1f cm from strip' % (l, p.z - z))
        a.set_actor_location(u.Vector(p.x, p.y, z + LIFT), False, False); moved += 1
        c = a.skeletal_mesh_component; ad = c.get_editor_property('animation_data'); anim = ad.get_editor_property('anim_to_play')
        if anim and 'Tuck' in anim.get_name():
            carve = u.load_asset(anim.get_path_name().split('.')[0].replace('Tuck', 'CarveLeft'))
            need(carve, 'no carve clip beside ' + anim.get_path_name())
            ad.set_editor_property('anim_to_play', carve); ad.set_editor_property('saved_position', .25)
            c.set_editor_property('animation_data', ad); swapped += 1
    need(moved > 0, 'no crowd skiers on the strip')
    need(levels.save_current_level(), 'save')
    u.log('VENTO_CROWD_SKIS_OK moved=%d swapped=%d' % (moved, swapped))

main()
