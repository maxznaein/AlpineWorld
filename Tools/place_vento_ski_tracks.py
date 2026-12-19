"""Thin carved ski trails as decals behind every skier on the Suncrest piste, plus older crossing trails. Looks only.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_TRACKS_OK.
(Raised SnowKit strips were tried first and buried the skis, see codex_tracks_brief.md.)"""
import math, random
# reuse Ground / need / MAP / actors / levels from the snow-kit script (everything above its piste_edges)
exec(open('C:/AlpineWorld/Unreal/Tools/place_vento_snowkit.py', encoding='utf-8').read().split('def piste_edges')[0])
MAT = '/Game/AlpineWorld/Materials/Vento/M_SkiTrailDecal'
SEG = 100.0            # cm per decal along the trail
HALF_W = 50.0          # cm, decal half width: the two ski lines sit 34 cm apart inside it
AMP, WAVE = 420.0, 3600.0   # cm, carve swing either side and length of one full S
N_OLD = 25

def trail_materials():
    """Astra's grooved trail decals (vento_trail_material.py): fresh and old ski pairs, plus one wide snowboard line."""
    import sys; sys.path.insert(0, 'C:/AlpineWorld/Unreal/Tools')
    import vento_trail_material as tm
    ski, board = tm.build_trail_material(MAT, 'ski'), tm.build_trail_material(MAT + '_Board', 'board')
    tm.build_trail_material(MAT + '_Scrape', 'scrape')            # used by play_vento.py for a sideways stop
    return ski, board, tm.make_instance(ski, MAT + '_Old', .45)

def main():
    need(levels.load_level(MAP), 'load level')
    ski_mat, board_mat, old_mat = trail_materials()
    by = {a.get_actor_label(): a for a in actors.get_all_level_actors()}
    strip = Ground(by['Suncrest_Strip'])
    for l, a in by.items():
        if l.startswith('Vento_Track_'): actors.destroy_actor(a)
    rnd = random.Random(27)
    def trail(x0, y0, length, label, mat):
        """Decals along an S-curve that ends at (x0, y0) and runs uphill (-X). Returns how many were placed."""
        sign, n = rnd.choice((-1, 1)), 0
        curve = lambda amp: [(x0 - s, y0 + amp * (math.cos(2 * math.pi * s / WAVE) - 1)) for s in [i * SEG for i in range(int(length / SEG) + 1)]]
        on_piste = lambda pts: next((i for i, (x, y) in enumerate(pts) if strip(x, y) is None), len(pts))
        # near the piste edge the full curve runs off the snow at once: turn it the other way or flatten it, and keep the longest
        pts = max((curve(amp) for amp in (sign * AMP, -sign * AMP, sign * AMP / 3, -sign * AMP / 3, 0)), key=on_piste)
        for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
            mx, my = (xa + xb) / 2, (ya + yb) / 2
            z = strip(mx, my)
            if z is None: break                       # ran off the groomed piste
            # pitch -90 projects straight down; the decal's local Z then lies along the yaw direction
            a = actors.spawn_actor_from_class(u.DecalActor, u.Vector(mx, my, z),
                                              u.Rotator(roll=0, pitch=-90, yaw=math.degrees(math.atan2(ya - yb, xa - xb))))
            a.set_actor_label('%s_%d' % (label, n)); a.set_folder_path('SkiTrails')
            d = a.get_component_by_class(u.DecalComponent)
            d.set_decal_material(mat)
            d.set_editor_property('decal_size', u.Vector(150, HALF_W, math.hypot(xa - xb, ya - yb) / 2 + 1))
            n += 1
        return n
    total = 0
    for l, a in sorted(by.items()):
        if not l.startswith(('Vento_Hero', 'Vento_Person_')): continue
        for c in a.get_components_by_class(u.MeshComponent): c.set_receives_decals(False)   # no trail lines on boots
        p = a.get_actor_location()
        if strip(p.x, p.y) is None: continue           # plaza people leave no ski trail
        n = trail(p.x, p.y, 6000 if l.startswith('Vento_Hero') else 2400, 'Vento_Track_' + l, board_mat if 'Boarder' in l else ski_mat)
        u.log('TRACK %s pieces=%d' % (l, n)); total += n
    xs = [v[0] for v in strip.v]; ys = [v[1] for v in strip.v]
    old = 0
    for _ in range(N_OLD * 8):                     # random points often miss the piste, so retry
        if old >= N_OLD: break
        old += bool(trail(rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys)), 3000, 'Vento_Track_Old_%d' % old, board_mat if old % 2 else old_mat))
    need(total >= 40 and old >= 10, 'too few trails total=%d old=%d' % (total, old))
    need(levels.save_current_level(), 'save')
    u.log('VENTO_TRACKS_OK skier_decals=%d old_trails=%d' % (total, old))

main()
