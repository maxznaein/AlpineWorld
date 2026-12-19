"""Roll the Suncrest-pilot look out to one resort.

Run (Unreal 5.9, same way as the Suncrest scripts, absolute path):
  set VENTO_RESORT=<key>   (or pass `-- <key>` after the script)   [optional: VENTO_STEPS=light,snow,...  VENTO_DRYRUN=1]
  Docs/agent-notes/run_ue.cmd C:\\AlpineWorld\\Unreal\\Tools\\rollout\\rollout_resort.py rollout
Steps, in order: light, snow, usage, forest, wind, rocks, pisteprops, lift, people. Every number lives in resorts.json;
a step that needs a TODO_INSPECT value stops with a message naming it. Suncrest's own scripts are not modified or imported;
the shared-asset ones (usage, wind) are run as-is, the snow script is patched in memory."""
import os
import runpy
import sys

if '__file__' in globals():
    HERE = os.path.dirname(os.path.abspath(__file__))
else:  # exec'd by the editor without __file__
    import unreal
    HERE = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), 'Tools', 'rollout')
TOOLS = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config  # noqa: E402

ORDER = ('light', 'snow', 'usage', 'forest', 'wind', 'rocks', 'pisteprops', 'lift', 'people')


def run_step(name, cfg):
    if name == 'light':
        import steps_look
        steps_look.light(cfg)
    elif name == 'snow':
        import steps_look
        steps_look.snow(cfg, TOOLS)
    elif name == 'usage':
        import steps_look
        steps_look.usage(TOOLS)
    elif name == 'forest':
        import steps_forest
        steps_forest.forest(cfg)
    elif name == 'wind':
        runpy.run_path(os.path.join(TOOLS, 'vento_wind_v3.py'), run_name='rollout_wind')
    else:
        mod = 'steps_people' if name == 'people' else 'steps_props'
        getattr(__import__(mod), name)(cfg)


def main():
    cfg = config.load(config.pick_key())
    steps = [s for s in os.environ.get('VENTO_STEPS', ','.join(ORDER)).split(',') if s]
    bad = [s for s in steps if s not in ORDER]
    if bad:
        raise SystemExit('unknown steps %s, known: %s' % (bad, ORDER))
    todo = sorted(config.todo_paths({k: v for k, v in cfg.items() if k != 'defaults'}))
    print('ROLLOUT %s steps=%s todo=%s' % (cfg['key'], steps, todo))
    if os.environ.get('VENTO_DRYRUN'):
        return
    for name in steps:
        print('ROLLOUT step %s' % name)
        run_step(name, cfg)
    print('ROLLOUT_DONE %s' % cfg['key'])


main()
