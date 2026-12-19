"""Resort selection + config merge. `pick_key()` reads env VENTO_RESORT, else the argument after `--` in sys.argv."""
import json
import os
import sys

TODO = 'TODO_INSPECT'
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else None


def pick_key(argv=None, environ=None):
    argv = sys.argv if argv is None else argv
    environ = os.environ if environ is None else environ
    key = environ.get('VENTO_RESORT')
    if not key and '--' in argv and argv.index('--') + 1 < len(argv):
        key = argv[argv.index('--') + 1]
    if not key:
        raise SystemExit('give a resort key: env VENTO_RESORT=<key> or "-- <key>"')
    return key.strip().lower()


def load(key, path=None):
    path = path or os.path.join(HERE, 'resorts.json')
    with open(path, encoding='utf8') as f:
        data = json.load(f)
    if key not in data['resorts']:
        raise SystemExit('unknown resort %r, known: %s' % (key, ', '.join(data['resorts'])))
    cfg = dict(data['resorts'][key])
    cfg['key'] = key
    cfg['defaults'] = data['defaults']
    return cfg


def need_value(cfg, *path):
    """Walk cfg by path; fail with a clear message if the value is missing or TODO_INSPECT."""
    cur, trail = cfg, []
    for p in path:
        trail.append(str(p))
        if cur == TODO or not isinstance(cur, (dict, list)) or (isinstance(cur, dict) and p not in cur):
            raise RuntimeError('%s needs inspection in Unreal: cfg %s is %s' % (cfg['key'], '.'.join(trail), cur if cur == TODO else 'missing'))
        cur = cur[p]
    if cur == TODO:
        raise RuntimeError('%s needs inspection in Unreal: cfg %s is TODO_INSPECT' % (cfg['key'], '.'.join(trail)))
    return cur


def todo_paths(node, prefix=''):
    if node == TODO:
        yield prefix
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from todo_paths(v, prefix + '.' + k if prefix else k)
