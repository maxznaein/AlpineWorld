"""Takes real Unreal renders of L_Suncrest without the editor GUI: run the level with -game, off screen, and this
script via "-ExecCmds=py <this file>". It waits for the level and for shaders to settle, moves the view with BugItGo,
takes a HighResShot per view, then quits. Screenshots land in Saved/Screenshots/<platform>/.
  UnrealEditor-Cmd.exe AlpineWorld.uproject /Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest -game
      -RenderOffscreen -ResX=1920 -ResY=1080 -windowed -nosplash -unattended "-ExecCmds=py C:/AlpineWorld/Unreal/Tools/render_vento_shots.py"
(not -ExecutePythonScript: with it the game quits as soon as the script returns.)
These are first-pass renders: flat materials, no textures yet."""
import time, unreal

MAP_WORLD = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest.L_Suncrest'
RES = '1920x1080'
WARMUP_S = 300.0         # after the world exists: shader compiles, texture builds (4K scans), streaming
SETTLE_S = 20.0          # after each view change
AFTER_SHOT_S = 6.0
GIVE_UP_S = 1500.0
# name, BugItGo x y z (cm), pitch yaw roll (deg)
SHOTS = [('hero_demo_1', (97100, -1070, -21766), (-8, 0, 0), (-15, 142)), ('hero_demo_2', (98300, -420, -22028), (-8, 0, 0), (-15, 142)),
         ('hero_demo_3', (99600, -570, -22243), (-8, 0, 0), (-15, 142)),
         ('groomer_close', (105300, 9300, -23080), (-5, 33, 0)),
         ('huts_close', (107600, -9400, -22700), (-4, 48, 0)), ('people_close', (109200, -9100, -22890), (-2, 54, 0)),
         ('base_closeup', (101500, -7400, -21650), (-3, 12, 0)),
         ('base_station_up_the_run', (118000, 2500, -22600), (7, 185, 0)),
         ('start_gate_downhill', (-1500, 0, 500), (-15, 0, 0)),
         ('aerial_overview', (60000, 110000, 50000), (-28, -92, 0)),
         # target_suncrest_piste.webp: 1.7 m above the piste (strip row 940) looking down to the base station,
         # low sun front-left (pitch -15). Last, because it turns the sun for the rest of the run.
         ('target_piste_to_base', (94000, -768, -20639), (-6, -11, 0), (-15, 142)),
         ('piste_corduroy_close', (94000, -768, -20639), (-32, -11, 0), (-15, 142)),
         ('skier_third', (94500, -865, -20900), (-8, 0, 0), (-15, 142)),
         ('fp_eye_height', (100500, -700, -22376), (-14, -11, 0), (-15, 142), 105),
         ('board_line', (98900, -1500, -21980), (-16, 0, 0), (-15, 142)),
    ('cam_far_chase', (93700, -945, -20209), (-22, 0, 0), (-15, 142)),
    ('gondola_people', (106217, -5471, -22330), (-4, -108.4, 0), (-15, 142)),   # side of a gondola cabin near the base
    ('cannon', (41000, -1900, -8760), (10, -37, 0), (-15, 142)),   # a snow lance at the piste edge
    ('chair_people', (71080, 5300, -15110), (2, 152, 0), (-15, 142)),   # close on a chairlift chair (ChairPerson 40) from in front
         ('cam_side', (94850, -1750, -20950), (-6, 85, 0), (-15, 142))]   # optional 5th item: horizontal FOV

# Optional -VentoShots=name1+name2 on the command line renders only those shots.
_only = [a.split('=', 1)[1] for a in unreal.SystemLibrary.get_command_line().split() if a.startswith('-VentoShots=')]
if _only:
    SHOTS = [s for s in SHOTS if s[0] in _only[0].split('+')]
_warm = [a.split('=', 1)[1] for a in unreal.SystemLibrary.get_command_line().split() if a.startswith('-VentoWarmup=')]
if _warm:
    WARMUP_S = float(_warm[0])

state = {'t0': time.time(), 'mark': None, 'i': 0, 'phase': 'load', 'world': None}


def log(msg):
    unreal.log('VENTO_SHOT ' + msg)


def cmd(c):
    unreal.SystemLibrary.execute_console_command(state['world'], c)


def finish(reason):
    log('DONE %s shots=%d t=%.0fs' % (reason, state['i'], time.time() - state['t0']))
    unreal.unregister_slate_post_tick_callback(handle)
    cmd('quit')


def set_sun(pitch, yaw):
    suns = unreal.GameplayStatics.get_all_actors_of_class(state['world'], unreal.DirectionalLight)
    for sun in suns:
        sun.root_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        sun.set_actor_rotation(unreal.Rotator(0, pitch, yaw), False)
        r = sun.get_actor_rotation()
        log('sun %s rot=(pitch %.1f, yaw %.1f)' % (sun.get_name(), r.pitch, r.yaw))
    if not suns:
        log('sun not found')


def tick(dt):
    now = time.time()
    if now - state['t0'] > GIVE_UP_S:
        return finish('timeout')
    if state['phase'] == 'load':
        w = unreal.find_object(None, MAP_WORLD)
        if w is None or unreal.GameplayStatics.get_player_controller(w, 0) is None:
            return
        state.update(world=w, phase='warmup', mark=now)
        log('world ready t=%.0fs' % (now - state['t0']))
        for c in ('DisableAllScreenMessages', 'r.MotionBlurQuality 0', 'r.DefaultFeature.AutoExposure 0',
                  't.MaxFPS 30'):
            cmd(c)
        return
    if state['phase'] == 'warmup':
        if now - state['mark'] >= WARMUP_S:
            state.update(phase='move')
        return
    if state['phase'] == 'move':
        if state['i'] >= len(SHOTS):
            return finish('ok')
        name, (x, y, z), (p, yaw, r) = SHOTS[state['i']][:3]
        if len(SHOTS[state['i']]) > 3:
            set_sun(*SHOTS[state['i']][3])
        cmd('fov %g' % (SHOTS[state['i']][4] if len(SHOTS[state['i']]) > 4 else 90))
        cmd('BugItGo %g %g %g %g %g %g' % (x, y, z, p, yaw, r))
        log('view %s at=(%g, %g, %g) rot=(%g, %g, %g)' % (name, x, y, z, p, yaw, r))
        state.update(phase='settle', mark=now)
        return
    if state['phase'] == 'settle' and now - state['mark'] >= SETTLE_S:
        name = SHOTS[state['i']][0]
        cmd('HighResShot %s' % RES)       # files are numbered in shot order
        log('shot %s requested' % name)
        state.update(phase='after', mark=now)
        return
    if state['phase'] == 'after' and now - state['mark'] >= AFTER_SHOT_S:
        state['i'] += 1
        state.update(phase='move')


handle = unreal.register_slate_post_tick_callback(tick)
log('registered t=%.0fs' % (time.time() - state['t0']))
