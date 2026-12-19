"""Vento people: realistic rigged crowd on the UE5 Manny skeleton + movement clips (Blender 5.3).

Run (pin to 16 cores):  blender -b --factory-startup --python Tools/make_vento_crowd.py -- <mode> [options]
  motion  [clips=A,B] [views=34,side]   proxy (mannequin) contact sheets of the clips, fast motion review
  build   [people=A,B]                  build people -> Crowd/Source/People.blend, SK_Ppl_*.fbx (+_LOD1), people.json
  anims                                 export Crowd/Anims/A_Ppl_*.fbx (skeleton only, 30 fps)
  sheets  [people=..] [clips=..]        Cycles contact sheets of the built people (Crowd/previews)
  verify                                re-import every FBX: bone names, weight sums, tris, loop error, reach error

Conventions (same as Tools/make_vento_skier.py): metres, character faces -Y, left is +X, armature object is
named 'root'. Every person uses the unmodified Manny rest pose (88 bones) so one clip set drives all of them;
size differences are a uniform component scale stored in people.json. Gear rides on the Manny IK bones:
skis -> ik_foot_l/r, poles -> ik_hand_l/r, snowboard -> ik_hand_gun (animated by every clip).
This file is long on purpose: the task restricts the tool to this single script.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from math import sin, cos, pi, sqrt, radians, degrees, atan2, asin, exp
from mathutils import Vector as V, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree

ROOT = 'C:/AlpineWorld/Unreal'
OUT = ROOT + '/SourceArt/Vento/Crowd'
SRC_FBX = ROOT + '/SourceArt/Vento/Skier/Source/SKM_Manny_Simple.fbx'
HDRI = ROOT + '/SourceArt/Vento/Scanned/HDRI/snowy_hillside_4k.hdr'
BLEND = OUT + '/Source/People.blend'
FPS = 30
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = ARGS[0] if ARGS else 'motion'
OPT = dict(a.split('=', 1) for a in ARGS[1:] if '=' in a)

SKI_H = 0.072      # ski base below the mannequin sole (boot sole + binding + ski)
BOOT_H = 0.030     # boot sole below the mannequin sole
BOARD_H = 0.062
POLE_L = 1.20
GRIP_TOP = 0.06    # grip centre below the top of the handle
SKI_TAIL, SKI_TIP = 0.795, 0.905   # from boot centre
I4 = Matrix.Identity(4)
T = Matrix.Translation


def log(*a):
    print('PPL', *a, flush=True)


def Rx(d): return Matrix.Rotation(radians(d), 3, 'X')   # + pitches forward (toes/nose down)
def Ry(d): return Matrix.Rotation(radians(d), 3, 'Y')   # + leans to the left (+X)
def Rz(d): return Matrix.Rotation(radians(d), 3, 'Z')   # + turns to the left
def R3(p, r, y): return Rz(y) @ Ry(r) @ Rx(p)


def frame(a, b):
    """Orthonormal basis: column 0 = a, column 1 = b made perpendicular to a."""
    a = V(a).normalized()
    b = V(b) - a * a.dot(V(b))
    if b.length < 1e-6:
        b = a.orthogonal()
    b.normalize()
    return Matrix((a, b, a.cross(b))).transposed()


def about(axis, point, deg):
    return T(point) @ Matrix.Rotation(radians(deg), 4, axis) @ T(-V(point))


def spline(keys, t, period=0.0):
    """Catmull-Rom through [(time, value)], value float or tuple. Periodic when period > 0."""
    ts = [k[0] for k in keys]
    vs = [np.asarray(k[1], float) for k in keys]
    if period:
        t = t % period
        ts = [ts[-2] - period, ts[-1] - period] + ts + [ts[0] + period, ts[1] + period]
        vs = [vs[-2], vs[-1]] + vs + [vs[0], vs[1]]
    else:
        t = min(max(t, ts[0]), ts[-1])
        ts = [ts[0] - 1] + ts + [ts[-1] + 1, ts[-1] + 2]
        vs = [vs[0]] + vs + [vs[-1], vs[-1]]
    i = max(j for j in range(1, len(ts) - 2) if ts[j] <= t)
    h = ts[i + 1] - ts[i]
    u = (t - ts[i]) / h
    m0 = (vs[i + 1] - vs[i - 1]) / (ts[i + 1] - ts[i - 1])
    m1 = (vs[i + 2] - vs[i]) / (ts[i + 2] - ts[i])
    return ((2 * u ** 3 - 3 * u * u + 1) * vs[i] + (u ** 3 - 2 * u * u + u) * h * m0
            + (-2 * u ** 3 + 3 * u * u) * vs[i + 1] + (u ** 3 - u * u) * h * m1)


def sstep(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# =============================================================================================== rig
class Rig:
    """Mannequin armature + rest data. Armature space == world space, metres."""

    def __init__(self, keep_body=True, arm=None):
        self.arm, self.body = arm, None
        if arm is None:
            bpy.ops.import_scene.fbx(filepath=SRC_FBX, automatic_bone_orientation=False)
            self.arm = next(o for o in bpy.context.selected_objects if o.type == 'ARMATURE')
            self.body = next(o for o in bpy.context.selected_objects if o.type == 'MESH')
            for o in [o for o in bpy.context.selected_objects if o.type == 'EMPTY']:
                bpy.data.objects.remove(o)
            for o in (self.arm, self.body):
                mw = o.matrix_world.copy()
                o.parent = None
                o.matrix_world = mw
            select(self.arm, self.body)
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            self.body.parent = self.arm
            self.arm.name = 'root'
            self.arm.data.name = 'root'
        bones = self.arm.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.head = {b.name: b.head_local.copy() for b in bones}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.order = []

        def walk(b):
            self.order.append(b.name)
            for c in b.children:
                walk(c)
        for b in bones:
            if b.parent is None:
                walk(b)
        self.hand = {}
        for s, suf in ((1, '_l'), (-1, '_r')):
            h = lambda n: self.head[n + suf]
            k = (h('pinky_01') - h('index_01')).normalized()
            f = (h('middle_01') - h('hand')).normalized()
            n = f.cross(k).normalized()
            curl = (h('middle_03') - h('middle_02')).normalized() - (h('middle_02') - h('middle_01')).normalized()
            if n.dot(curl) < 0:
                n = -n
            self.hand[s] = dict(k=k, f=f, n=n, g=h('hand').lerp(h('middle_01'), 0.80) + n * 0.032)
        if not keep_body and self.body:
            bpy.data.objects.remove(self.body)
            self.body = None

    def h(self, n):
        return self.head[n].copy()

    def S0(self, s):   # ski reference: base centre under the boot
        return V((s * 0.150, -0.065, -SKI_H))

    def G0(self, s):   # pole grip centre at rest
        return self.h('ik_hand_l' if s > 0 else 'ik_hand_r')


def select(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


# =============================================================================================== pose engine
class Pose:
    """Per-bone delta matrices D (rest space -> posed space)."""

    def __init__(self, rig):
        self.r = rig
        self.D = {}
        self.err = 0.0      # worst leg reach miss (feet must stay on the skis)
        self.err_arm = 0.0

    def joint(self, b):
        p = self.r.parent[b]
        return (self.D[p] @ self.r.h(b)) if p else self.r.h(b)

    def set(self, b, pos, R):
        self.D[b] = T(pos) @ R.to_4x4() @ T(-self.r.h(b))

    def fk(self, b, R):
        p = self.r.parent[b]
        h = self.r.h(b)
        self.D[b] = (self.D[p] if p else I4) @ T(h) @ R.to_4x4() @ T(-h)

    def rot(self, b):
        return self.D[b].to_3x3()

    def limb(self, a, b, c, target, pole):
        r = self.r
        start = self.joint(a)
        ur, lr = r.h(b) - r.h(a), r.h(c) - r.h(b)
        l1, l2 = ur.length, lr.length
        v = V(target) - start
        d = min(max(v.length, abs(l1 - l2) + 1e-3), l1 + l2 - 1e-4)
        self.miss = abs(v.length - d)
        unit = v.normalized()
        along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        pd = V(pole) - unit * unit.dot(V(pole))
        pd = pd.normalized() if pd.length > 1e-6 else unit.orthogonal().normalized()
        mid = start + unit * along + pd * sqrt(max(0.0, l1 * l1 - along * along))
        end = start + unit * d
        n = (mid - start).cross(end - mid)
        if n.length < 1e-7:
            n = unit.cross(pd)
        nr = ur.cross(lr)
        self.set(a, start, frame(mid - start, n) @ frame(ur, nr).transposed())
        self.set(b, mid, frame(end - mid, n) @ frame(lr, nr).transposed())
        return end

    def twist(self, parent, child, axis):
        q = (self.rot(parent).transposed() @ self.rot(child)).to_quaternion()
        return (degrees(2 * atan2(V((q.x, q.y, q.z)).dot(axis), q.w)) + 180) % 360 - 180


def solve(rig, q):
    """Pose spec dict -> Pose. See the clip functions for the vocabulary."""
    P = Pose(rig)
    h = rig.h
    P.set('pelvis', V(q['pel']), R3(*q['pel_r']))
    sp = q['sp']
    for i, w in enumerate((.14, .18, .22, .24, .22)):
        P.fk('spine_0%d' % (i + 1), R3(sp[0] * w, sp[1] * w, sp[2] * w))
    Rc = P.rot('spine_05')
    Rh = R3(*q['head'])
    if q.get('head_local'):
        Rh = Rc @ Rh
    qq = (Rc.transposed() @ Rh).to_quaternion()
    for b, f in (('neck_01', .25), ('neck_02', .30), ('head', .45)):
        P.fk(b, Quaternion().slerp(qq, f).to_matrix())
    # ---- legs
    for s, suf, S in ((1, '_l', 'L'), (-1, '_r', 'R')):
        ski = q.get('ski' + S)
        if isinstance(ski, Matrix):
            Df = ski
        elif ski is not None:
            x, y, z, pt, rl, yw = ski
            if q.get('edge_lift', True):
                z += 0.045 * abs(sin(radians(rl)))
            Df = T((x, y, z)) @ R3(pt, rl, yw).to_4x4() @ T(-rig.S0(s))
        else:   # boot on the ground: (x, y, lift, pitch, yaw) of the mid-sole, pivoting on heel or toe
            x, y, lift, pt, yw = q['foot' + S]
            ank = h('foot' + suf)
            piv = V((s * 0.150, ank.y + (-0.215 if pt > 0 else 0.085), -BOOT_H))
            Df = T((x, y + piv.y + 0.065, lift)) @ R3(pt, 0, yw).to_4x4() @ T(-V((piv.x, piv.y, piv.z)))
        want = Df @ h('foot' + suf)
        got = P.limb('thigh' + suf, 'calf' + suf, 'foot' + suf, want, q.get('knee' + S, (0, -1, 0)))
        P.err = max(P.err, P.miss)
        Df = T(got - want) @ Df          # an unreachable ski follows the boot instead of detaching
        P.set('foot' + suf, P.joint('foot' + suf), Df.to_3x3())
        P.D['ik_foot' + suf] = Df
        a = (h('calf' + suf) - h('thigh' + suf)).normalized()
        tw = P.twist('pelvis', 'thigh' + suf, a)
        P.D['thigh_twist_01' + suf] = P.D['thigh' + suf] @ about(a, h('thigh' + suf), -.75 * tw)
        P.D['thigh_twist_02' + suf] = P.D['thigh' + suf] @ about(a, h('thigh' + suf), -.40 * tw)
        a = (h('foot' + suf) - h('calf' + suf)).normalized()
        tw = P.twist('calf' + suf, 'foot' + suf, a)
        P.D['calf_twist_01' + suf] = P.D['calf' + suf] @ about(a, h('calf' + suf), .60 * tw)
        P.D['calf_twist_02' + suf] = P.D['calf' + suf] @ about(a, h('calf' + suf), .30 * tw)
    # ---- arms
    fw, lf = Rc @ V((0, -1, 0)), Rc @ V((1, 0, 0))
    F = Rz(degrees(atan2(fw.x, -fw.y))) @ Ry(degrees(asin(max(-1, min(1, -lf.z)))) * q.get('arm_roll', .6))
    chest = P.D['spine_05'] @ V((0, 0, 1.45))
    both = q.get('poles', 'LR')
    PL = POLE_L - GRIP_TOP
    for s, suf, S in ((1, '_l', 'L'), (-1, '_r', 'R')):
        hd = rig.hand[s]
        P.fk('clavicle' + suf, Matrix.Identity(3))

        def res(spec, point=True):
            if spec[0] == 'c':
                return (chest if point else V()) + F @ V(spec[1])
            if spec[0] == 's':
                return (P.joint('upperarm' + suf) if point else V()) + F @ V(spec[1])
            if spec[0] == 'b':
                return P.D[spec[1]] @ V(spec[2])
            if spec[0] == 'w':
                return V(spec[1])
            return V(spec)
        grip = res(q['grip' + S])
        hold = q.get('hold' + S, 0.0)
        ds = q['dir' + S]
        if ds[0] == 'tip':     # planted pole: the tip stays, the grip keeps its distance to it
            tip = V(ds[1])
            dirv = (tip - grip).normalized()
            grip = tip - dirv * (PL - hold)
        else:
            dirv = res(ds, False).normalized()
            tz = grip.z + dirv.z * (PL - hold)
            if tz < 0.02 and q.get('tip_clamp', True) and S in both:
                dz = max(-1.0, (0.02 - grip.z) / (PL - hold))
                hz = V((dirv.x, dirv.y, 0))
                dirv = hz.normalized() * sqrt(1 - dz * dz) + V((0, 0, dz)) if hz.length > 1e-6 else V((0, 0, -1))
        palm = res(q.get('palm' + S, ('c', (-s, 0.1, -0.35))), False)
        Fp = frame(dirv, palm)
        Rhand = Fp @ frame(hd['k'], hd['n']).transposed()
        wrist = grip - Rhand @ (hd['g'] - h('hand' + suf))
        sh = P.joint('upperarm' + suf)
        vt = Rc.transposed() @ (wrist - sh)
        up = min(.5, max(0, vt.z + .12)) * 34
        fd = min(.6, max(-.2, -vt.y)) * 22
        P.fk('clavicle' + suf, Rz(-s * fd) @ Ry(-s * up))
        P.limb('upperarm' + suf, 'lowerarm' + suf, 'hand' + suf, wrist, res(q.get('elbow' + S, ('c', (s * .6, .6, -.5))), False))
        P.err_arm = max(P.err_arm, P.miss)
        P.set('hand' + suf, P.joint('hand' + suf), Rhand)
        grip = P.D['hand' + suf] @ hd['g']                 # the pole stays in the hand even when the target is out of reach
        Rp = (Fp @ frame((0, 0, -1), (-s, 0, 0)).transposed()).to_4x4()
        P.D['pole' + S] = (grip, Rp, hold, Fp.col[1].copy())
        a = (h('lowerarm' + suf) - h('upperarm' + suf)).normalized()
        tw = P.twist('clavicle' + suf, 'upperarm' + suf, a)
        P.D['upperarm_twist_01' + suf] = P.D['upperarm' + suf] @ about(a, h('upperarm' + suf), -.80 * tw)
        P.D['upperarm_twist_02' + suf] = P.D['upperarm' + suf] @ about(a, h('upperarm' + suf), -.40 * tw)
        a = (h('hand' + suf) - h('lowerarm' + suf)).normalized()
        tw = P.twist('lowerarm' + suf, 'hand' + suf, a)
        P.D['lowerarm_twist_01' + suf] = P.D['lowerarm' + suf] @ about(a, h('lowerarm' + suf), .70 * tw)
        P.D['lowerarm_twist_02' + suf] = P.D['lowerarm' + suf] @ about(a, h('lowerarm' + suf), .35 * tw)
        c = q.get('curl' + S, 1.0)
        for fn in ('index', 'middle', 'ring', 'pinky'):
            P.fk(fn + '_metacarpal' + suf, Matrix.Identity(3))
            ax = (h(fn + '_02' + suf) - h(fn + '_01' + suf)).normalized().cross(hd['n']).normalized()
            for j, ang in ((1, 68), (2, 82), (3, 45)):
                P.fk('%s_0%d%s' % (fn, j, suf), Matrix.Rotation(radians(ang * c), 3, ax))
        ax = (h('thumb_02' + suf) - h('thumb_01' + suf)).normalized().cross((hd['g'] - h('thumb_02' + suf)).normalized()).normalized()
        for j, ang in ((1, 18), (2, 28), (3, 38)):
            P.fk('thumb_0%d%s' % (j, suf), Matrix.Rotation(radians(ang * c), 3, ax))
    # ---- gear bones
    for s, suf, S in ((1, '_l', 'L'), (-1, '_r', 'R')):
        src = S if S in both else both
        grip, Rp, hold, pn = P.D['pole' + src]
        P.D['ik_hand' + suf] = T(grip + pn * (0.0 if S in both else 0.022)) @ Rp @ T(-(rig.G0(s) - V((0, 0, hold))))
    for S in 'LR':
        del P.D['pole' + S]
    P.D['ik_hand_gun'] = P.D['foot_l'] @ T((-0.11, 0, 0))
    if 'post' in q:
        q['post'](P, q)
    for b in rig.order:
        if b not in P.D:
            p = rig.parent[b]
            P.D[b] = P.D[p] if p else I4
    return P


def apply_pose(rig, P, frame_no=None):
    for b in rig.order:
        pb = rig.arm.pose.bones[b]
        d = P.D[b]
        p = rig.parent[b]
        if p:
            d = P.D[p].inverted() @ d
        pb.matrix_basis = rig.rest[b].inverted() @ d @ rig.rest[b]
        if frame_no is not None:
            pb.keyframe_insert('location', frame=frame_no)
            pb.keyframe_insert('rotation_quaternion', frame=frame_no)
    bpy.context.view_layer.update()


def mirror_q(q):
    """Left/right mirror of a pose spec (x, roll and yaw change sign, sides swap)."""
    def mv(v):
        if isinstance(v, (tuple, list)) and v and isinstance(v[0], str):
            if v[0] == 'b':
                b = v[1][:-2] + ('_r' if v[1].endswith('_l') else '_l') if v[1][-2:] in ('_l', '_r') else v[1]
                return ('b', b, mv(v[2]))
            return (v[0], mv(v[1]))
        return (-v[0],) + tuple(v[1:])
    out = {}
    for k, v in q.items():
        k2 = k[:-1] + ('R' if k[-1] == 'L' else 'L') if k[-1] in 'LR' and k not in ('poles',) else k
        if k in ('pel', ):
            out[k2] = mv(v)
        elif k in ('pel_r', 'sp', 'head'):
            out[k2] = (v[0], -v[1], -v[2])
        elif k[:3] == 'ski':
            out[k2] = (-v[0], v[1], v[2], v[3], -v[4], -v[5])
        elif k.startswith(('knee', 'grip', 'dir', 'palm', 'elbow')):
            out[k2] = mv(v)
        else:
            out[k2] = v
    return out


# =============================================================================================== clips
CARVE = dict(lean=31, tall=0.77, sink=0.07, edge=50)
ARM = dict(elbowL=('c', (.75, .55, -.35)), elbowR=('c', (-.75, .55, -.35)))


def clip_carve_left(t):
    """One complete left turn, neutral transition at both ends so CarveLeft/CarveRight chain and self-loop."""
    E = sin(pi * t) ** 2                                   # skis (lead)
    Eb = sin(pi * (t - 0.055 * sin(pi * t) ** 2)) ** 2     # body follows the skis
    Ea = sin(pi * (t - 0.10 * sin(pi * t) ** 2)) ** 2      # arms drag behind the body
    late = sin(pi * t ** 1.35) ** 2                        # pressure builds late in the turn
    chat = E * (0.006 * sin(6 * pi * t) + 0.004 * sin(10 * pi * t + 1.0))
    a = radians(CARVE['lean'] * Eb)
    L = CARVE['tall'] - CARVE['sink'] * late + chat
    w = 0.30 + 0.08 * E
    lead = 0.12 * E
    edge = CARVE['edge'] * E
    plant = sin(pi * min(1.0, t / 0.24)) ** 2              # inside (left) pole touches as the turn starts
    dl = V((0.30, 0.72, -0.62)).lerp(V((0.16, -0.66, -0.74)), plant)
    return dict(
        pel=(sin(a) * L * 1.15, 0.03 - 0.05 * E * cos(pi * t), 0.154 + cos(a) * L),
        pel_r=(14 + 8 * Eb, 13 * Eb, -15 * Eb),
        sp=(24 + 10 * late, -22 * Eb, -10 * Ea),
        head=(8, 5 * Eb, 16 * E * cos(pi * t)),
        skiL=(w / 2, -0.065 - lead / 2, 0, 0, edge, 0), skiR=(-w / 2, -0.065 + lead / 2, 0, 0, edge * .95, 0),
        kneeL=(0.05 + 0.45 * E, -1, 0), kneeR=(-0.05 + 0.50 * E, -1, 0),
        gripL=('c', (0.36 + 0.05 * Ea + 0.03 * plant, -0.30 + 0.03 * Ea - 0.12 * plant, -0.31 + 0.05 * Ea - 0.06 * plant)),
        gripR=('c', (-0.36 - 0.02 * Ea, -0.30 - 0.09 * Ea, -0.31 - 0.08 * Ea)),
        dirL=('c', tuple(dl)), dirR=('c', (-0.30, 0.72, -0.62)), arm_roll=.5, **ARM)


def clip_carve_right(t):
    return mirror_q(clip_carve_left(t))


def clip_tuck(t):
    bob, sway = sin(2 * pi * t), sin(2 * pi * t + 1.2)
    chat = 0.004 * sin(6 * pi * t + .5) + 0.003 * sin(10 * pi * t)
    return dict(
        pel=(0.012 * sway, 0.15, 0.67 + 0.012 * bob + chat), pel_r=(52 + 1.5 * bob, 1.2 * sway, 0),
        sp=(33 - 2.0 * bob, -1.0 * sway, 0), head=(26 + 1.5 * sin(2 * pi * t - .6), 0, 2 * sway),
        skiL=(0.13, -0.065, 0, 0, 1.5 * sway, 0), skiR=(-0.13, -0.065, 0, 0, 1.5 * sway, 0),
        kneeL=(0.06, -1, 0), kneeR=(-0.06, -1, 0),
        gripL=('c', (0.10, -0.33, -0.03 + 0.006 * bob)), gripR=('c', (-0.10, -0.33, -0.03 + 0.006 * bob)),
        dirL=('w', (0.30, 0.95, 0.0)), dirR=('w', (-0.30, 0.95, 0.0)),
        elbowL=('c', (.30, .25, -1)), elbowR=('c', (-.30, .25, -1)), arm_roll=1.0)


def clip_plough(t):
    s1 = sin(2 * pi * t)                      # weight to the left ski (turning right) when positive
    s2 = sin(4 * pi * t + .7)                 # balance wobble
    lag = sin(2 * pi * (t - .07))
    return dict(
        pel=(0.055 * s1, 0.05, 0.84 + 0.008 * s2 - 0.012 * abs(s1)), pel_r=(10, 2.5 * s1, -5 * s1),
        sp=(17 + 2 * s2, -2 * lag, -5 * lag), head=(5, 0, -9 * sin(2 * pi * (t + .06))),
        skiL=(0.37, -0.065, 0, 0, -14 - 4 * s1, -21), skiR=(-0.37, -0.065, 0, 0, 14 - 4 * s1, 21),
        kneeL=(-0.38, -1, 0), kneeR=(0.38, -1, 0),
        gripL=('c', (0.40, -0.32, -0.40 - 0.03 * lag + .01 * s2)), gripR=('c', (-0.40, -0.32, -0.40 + 0.03 * lag - .01 * s2)),
        dirL=('c', (0.25, 0.75, -0.6)), dirR=('c', (-0.25, 0.75, -0.6)),
        elbowL=('c', (.85, .45, -.25)), elbowR=('c', (-.85, .45, -.25)))


def idle_base(t, gh):
    sw = (sin(2 * pi * t) + 0.2 * sin(6 * pi * t)) / 1.0      # dwell on each leg
    swl = sin(2 * pi * (t - .04)) + 0.2 * sin(6 * pi * (t - .04))
    br = sin(4 * pi * t)                                       # two breaths per loop
    return dict(
        pel=(0.045 * sw, -0.012, gh + 0.938 - 0.006 * abs(sw)), pel_r=(2, -3.5 * sw, 2 * sw),
        sp=(4 - 1.2 * br, 4.5 * swl, -2.5 * swl), head=(2 + 2 * sin(2 * pi * t + 2), 0, 16 * sin(2 * pi * t + .8) + 4 * sin(4 * pi * t)),
        kneeL=(0.12, -1, 0), kneeR=(-0.12, -1, 0),
        elbowL=('w', (.6, .7, -.4)), elbowR=('w', (-.6, .7, -.4)))


def clip_idle(t):
    q = idle_base(t, SKI_H)
    px = q['pel'][0]
    br = sin(4 * pi * t)
    f = 0.06 * (sin(pi * sstep((t - .55) / .12)) + sin(pi * sstep((t - .08) / .12)))   # right pole lifts, re-plants
    mv = sstep((t - .55) / .12) - sstep((t - .08) / .12) + 1
    tipR = V((-0.58 - 0.05 * mv, -0.62 + 0.10 * mv, f))
    q.update(skiL=(0.14, -0.065, 0, 0, 0, 0), skiR=(-0.14, -0.065, 0, 0, 0, 0),
             gripL=('w', (0.34 + .6 * px, -0.20, SKI_H + 0.98 + .008 * br)), dirL=('tip', (0.58, -0.62, 0)),
             gripR=('w', (-0.34 + .6 * px, -0.20, SKI_H + 0.98 + .008 * br + .5 * f)), dirR=('tip', tuple(tipR)))
    return q


def upright_gear(P, q):
    """Skis (or board) stood on their tails beside the right foot, held by the right hand."""
    rig = P.r
    hd = rig.hand[-1]
    grip = P.D['hand_r'] @ hd['g']
    tail = V((-0.40, -0.30, 0))
    u = (grip - tail).normalized()
    for k, s in ((1, 1), (-1, -1)):
        Rk = (frame(u, V((0, k, 0))) @ frame((0, -1, 0), (0, 0, -1)).transposed()).to_4x4()
        P.D['ik_foot_l' if s > 0 else 'ik_foot_r'] = T(tail - V((0, k * 0.003, 0))) @ Rk @ T(-(rig.S0(s) + V((0, SKI_TAIL, 0))))
    Rb = (frame(u, V((0, 1, 0))) @ frame((1, 0, 0), (0, 0, -1)).transposed()).to_4x4()
    P.D['ik_hand_gun'] = T(tail) @ Rb @ T(-V((-0.76, -0.065, -BOARD_H)))


def clip_idle_boots(t):
    q = idle_base(t, BOOT_H)
    px = q['pel'][0]
    br = sin(4 * pi * t)
    q.update(footL=(0.13, 0, 0, 0, 0), footR=(-0.13, 0, 0, 0, 0), poles='L',
             gripL=('w', (0.34 + .6 * px, -0.20, BOOT_H + 0.98 + .008 * br)), dirL=('tip', (0.56, -0.60, 0)),
             gripR=('w', (-0.37 + .5 * px, -0.28, BOOT_H + 1.10 + .006 * br)), dirR=('w', (0.03, -0.02, -1)),
             palmR=('w', (1, 0.3, 0)), curlR=.5, post=upright_gear)
    return q


def carry_gear(P, q):
    """Skis as a base-to-base pair on the right shoulder, tips forward and down; board upright in the right hand."""
    rig = P.r
    d = V((0.03, -0.93, -0.36)).normalized()
    xs = V((1, 0, 0))
    c = P.D['spine_05'] @ V((-0.170, 0.005, 1.535)) + V((0, 0, 0.045)) - d * 0.13
    for k, s in ((1, 1), (-1, -1)):
        Rk = (frame(d, xs * k) @ frame((0, -1, 0), (0, 0, -1)).transposed()).to_4x4()
        P.D['ik_foot_l' if s > 0 else 'ik_foot_r'] = T(c - xs * k * 0.003) @ Rk @ T(-rig.S0(s))
    grip = P.D['hand_r'] @ rig.hand[-1]['g']
    u = V((0.05, 0.22, 0.97)).normalized()
    Rb = (frame(u, V((0, 1, 0))) @ frame((1, 0, 0), (0, 0, -1)).transposed()).to_4x4()
    P.D['ik_hand_gun'] = T(grip + V((0.02, -0.03, 0.12))) @ Rb @ T(-V((0, -0.065, -BOARD_H)))


def clip_walk(t):
    """Boot walk on the spot (treadmill): stiff soles roll heel -> toe, skis on the right shoulder, poles in the left hand."""
    S, st = 0.56, 0.60
    vy = S / st * (1 - st)

    def foot(p, s):
        p %= 1.0
        if p < st:
            y, lift = -S / 2 + S * p / st, 0.0
        else:
            u = (p - st) / (1 - st)
            y = ((2 * u ** 3 - 3 * u * u + 1) * S / 2 + (u ** 3 - 2 * u * u + u) * vy
                 + (-2 * u ** 3 + 3 * u * u) * -S / 2 + (u ** 3 - u * u) * vy)
            lift = 0.075 * sin(pi * u ** 0.8) ** 2
        pitch = float(spline([(0, -14), (.10, 0), (.40, 0), (.60, 26), (.78, 5), (.92, -12)], p, 1.0))
        return (s * 0.105, y, lift, pitch, 0)
    w = 2 * pi * (t - .05)
    arm = -cos(2 * pi * (t - .04))            # left hand forward as the right heel strikes
    return dict(
        pel=(0.030 * sin(w), -0.01 + 0.012 * sin(4 * pi * (t - .1)), BOOT_H + 0.905 - 0.020 * cos(4 * pi * (t - .05))),
        pel_r=(5, -4 * sin(w), -6 * cos(2 * pi * t)),
        sp=(4, 2 + 3.5 * sin(w), 5 * cos(2 * pi * (t - .03))), head=(1.5 * sin(4 * pi * t), 0, 2 * cos(2 * pi * t)),
        footL=foot(t, 1), footR=foot(t + .5, -1), kneeL=(0.10, -1, 0), kneeR=(-0.10, -1, 0),
        gripL=('s', (0.07 + .01 * arm, -0.03 - 0.17 * arm, -0.56 + 0.035 * arm)), dirL=('w', (0.03, 0.96, -0.26 - .05 * arm)),
        holdL=0.50, palmL=('w', (-1, 0, 0)), elbowL=('w', (.4, 1, -.1)), poles='L', tip_clamp=False,
        gripR=('b', 'spine_05', (-0.185, -0.33, 1.455)), dirR=('w', (0.03, -0.93, -0.36)), palmR=('w', (0.1, 0, -1)),
        elbowR=('w', (-.35, .1, -1)), curlR=.55, post=carry_gear)


def pel_D(q):
    return T(V(q['pel'])) @ R3(*q['pel_r']).to_4x4() @ T(-RIG.h('pelvis'))


def clip_chair(t):
    """Seated on a chairlift: seat surface 0.50 m above the root, legs dangling with the skis on."""
    br = sin(6 * pi * t)
    look = spline([(0, 0), (.22, 30), (.40, 26), (.58, -4), (.78, -22), (.90, -8)], t, 1.0)
    q = dict(pel=(0.004 * sin(2 * pi * t), 0.02, 0.50 + 0.118), pel_r=(-14, 0.8 * sin(2 * pi * t + 1), .25 * look),
             sp=(11 - 1.0 * br, 0, .30 * look), head=(4 + 3 * sin(2 * pi * t + 1), 0, float(look)), edge_lift=False,
             kneeL=(0.05, -1, 1), kneeR=(-0.05, -1, 1))
    Dp = pel_D(q)
    for s, suf, S, ph in ((1, '_l', 'L', 0.0), (-1, '_r', 'R', 2.3)):
        th = radians(17 + 9 * sin(4 * pi * t + ph) + 2 * sin(2 * pi * t + ph))      # shin swing
        hip = Dp @ RIG.h('thigh' + suf)
        knee = hip + V((s * 0.035, -0.433 * cos(radians(5)), -0.433 * sin(radians(5))))
        ank = knee + V((0, -sin(th), -cos(th))) * 0.4225
        yaw = s * 4 + 2.5 * sin(2 * pi * t + ph)
        q['ski' + S] = T(ank) @ R3(-(degrees(th) - 9) * .8, 0, yaw).to_4x4() @ T(-RIG.h('foot' + suf))
    q.update(gripL=('b', 'thigh_l', (0.115, -0.165, 0.70)), dirL=('w', (0.75, -0.6, 0.1)), palmL=('w', (0, 0.1, -1)),
             curlL=.25, elbowL=('w', (.8, .6, -.2)),
             gripR=('b', 'thigh_r', (-0.115, -0.19, 0.70)), dirR=('w', (0.15, -0.55, -0.82)), palmR=('w', (1, 0, 0)),
             elbowR=('w', (-.8, .6, -.2)), poles='R', tip_clamp=False)
    return q


def clip_board(t):
    """Snowboard, regular stance (left foot leads), linked toe-side / heel-side turns. Travel is -Y."""
    e = sin(2 * pi * t)                 # + heel side (lean to +X), - toe side
    eb = sin(2 * pi * (t - .05))
    ea = sin(2 * pi * (t - .11))
    flex = 0.5 - 0.5 * cos(4 * pi * (t - .04))   # low through each turn, tall at the edge change
    edge = 26 * e
    lift = 0.125 * abs(sin(radians(edge)))
    Db = T((0, 0, lift)) @ (Ry(edge) @ Rz(-90)).to_4x4() @ T(-V((0, -0.065, -BOARD_H)))
    q = dict(pel=(0.26 * eb + 0.04, 0.02, BOARD_H + 0.86 - 0.10 * flex - 0.03 * max(eb, 0)),
             pel_r=(14 + 10 * max(eb, 0), 3 * eb, -58),
             sp=(16 + 12 * max(eb, 0) - 4 * min(eb, 0), 0, 24 + 6 * ea), head=(6, 0, -8 - 6 * e),
             skiL=Db @ T((0.11, 0, 0)), skiR=Db @ T((-0.11, 0, 0)), edge_lift=False,
             kneeL=(-1, -0.35, 0), kneeR=(-1, 0.35, 0),
             gripL=('w', (0.05 - 0.22 * ea + .26 * eb, -0.52, 0.95 - .1 * flex)), dirL=('w', (1, 0, -0.3)),
             palmL=('w', (0, 0, -1)), elbowL=('w', (.5, .3, -.6)), curlL=.3,
             gripR=('w', (-0.10 - 0.22 * ea + .26 * eb, 0.46, 1.00 - .1 * flex)), dirR=('w', (1, 0, -0.3)),
             palmR=('w', (0, 0, -1)), elbowR=('w', (.4, .5, -.6)), curlR=.3, tip_clamp=False)
    q['post'] = lambda P, q, Db=Db: P.D.__setitem__('ik_hand_gun', Db)
    return q


def clip_fall(t):
    """Catch an edge, fall onto the left hip, slide, sit up, gather over the planted skis, push up, ski on (5 s)."""
    n0 = clip_carve_left(0.0)
    base = dict(pel=n0['pel'], pel_r=n0['pel_r'], sp=n0['sp'], head=n0['head'], skiL=n0['skiL'], skiR=n0['skiR'],
                kneeL=(.05, -1, 0), kneeR=(-.05, -1, 0), gripL=(0.36, -0.60, 0.94), gripR=(-0.36, -0.60, 0.94),
                dirL=(0.30, 0.72, -0.62), dirR=(-0.30, 0.72, -0.62), elbowL=(.75, .55, -.35), elbowR=(-.75, .55, -.35),
                palmL=(-1, .1, -.35), palmR=(1, .1, -.35))
    K = lambda **kw: dict(base, **kw)
    sit = dict(skiL=(0.15, -0.32, 0, 0, -30, -55), skiR=(0.01, -0.12, 0, 0, -30, -55), kneeL=(-.2, -.5, 1), kneeR=(-.2, -.5, 1))
    down = dict(palmL=(0, 0, -1), dirL=(0.6, 0.8, 0), elbowL=(.5, .8, .3))
    keys = [
        (0.00, base),
        (0.05, K(pel=(0.14, 0.10, 0.87), pel_r=(4, 12, -6), sp=(10, 4, 6), head=(0, 4, 4),          # edge catches
                 skiL=(0.12, -0.12, 0, 0, -14, -12), skiR=(-0.17, -0.06, 0.03, -5, -10, -14),
                 gripL=(0.68, -0.30, 0.98), gripR=(-0.50, -0.30, 1.30), dirL=(0.5, 0.4, -0.76), dirR=(-0.6, 0.5, -0.6))),
        (0.11, K(pel=(0.42, 0.22, 0.40), pel_r=(-8, 38, -20), sp=(22, 4, -6), head=(8, 6, -4),       # going down
                 skiL=(0.05, -0.41, 0, 0, -30, -40), skiR=(-0.15, -0.25, 0, 0, -32, -40), kneeL=(-.1, -1, .5), kneeR=(-.1, -1, .5),
                 gripL=(0.85, 0.10, 0.20), gripR=(0.30, -0.15, 1.20), dirR=(-0.5, 0.6, -0.6), **down)),
        (0.16, K(pel=(0.50, 0.27, 0.20), pel_r=(-18, 52, -30), sp=(30, -8, -4), head=(15, 0, -10),   # hip hits, slides
                 skiL=(0.10, -0.40, 0, 0, -40, -50), skiR=(-0.06, -0.20, 0, 0, -40, -50), kneeL=(-.1, -.7, 1), kneeR=(-.1, -.7, 1),
                 gripL=(1.10, -0.15, 0.06), gripR=(0.45, -0.25, 0.75), dirR=(-0.5, 0.6, -0.6), **down)),
        (0.30, K(pel=(0.46, 0.28, 0.19), pel_r=(-22, 30, -35), sp=(34, -10, 0), head=(10, 0, -15),   # sits up
                 gripL=(0.88, 0.42, 0.06), gripR=(0.12, -0.12, 0.56), dirR=(-0.4, -0.5, -0.75), **down, **sit)),
        (0.42, K(pel=(0.46, 0.27, 0.19), pel_r=(-18, 28, -36), sp=(36, -8, 2), head=(6, 0, 8),       # catches breath
                 gripL=(0.87, 0.40, 0.06), gripR=(0.12, -0.14, 0.55), dirR=(-0.4, -0.5, -0.75), **down, **sit)),
        (0.56, K(pel=(0.34, 0.12, 0.26), pel_r=(10, 22, -40), sp=(48, -4, 0), head=(18, 0, -10),     # gathers over the skis
                 gripL=(0.70, 0.22, 0.06), gripR=(-0.02, -0.34, 0.42), dirR=(-0.3, -0.5, -0.8), **down, **sit)),
        (0.68, K(pel=(0.17, -0.07, 0.52), pel_r=(30, 8, -45), sp=(42, 0, 0), head=(14, 0, -20),      # pushes up
                 gripL=(0.56, 0.02, 0.24), gripR=(-0.12, -0.50, 0.50), dirL=(0.5, 0.6, -0.6), dirR=(-0.3, 0.2, -0.9), **sit)),
        (0.80, K(pel=(0.05, -0.03, 0.84), pel_r=(18, 2, -25), sp=(28, 0, -5), head=(8, 0, -8),       # up, skis steer downhill
                 skiL=(0.14, -0.19, 0, 0, -6, -28), skiR=(-0.10, -0.05, 0, 0, -6, -28),
                 gripL=(0.44, -0.46, 0.84), gripR=(-0.36, -0.52, 0.86))),
        (0.92, K(pel=(0, 0.02, 0.945), pel_r=(11, 0, -4), sp=(19, 0, 0), head=(5, 0, 0),             # tall, settles
                 skiL=(0.15, -0.075, 0, 0, 0, -6), skiR=(-0.15, -0.055, 0, 0, 0, -6),
                 gripL=(0.37, -0.54, 0.97), gripR=(-0.37, -0.54, 0.97))),
        (1.00, base)]
    q = {k: tuple(spline([(kt, kv[k]) for kt, kv in keys], t)) for k in base}
    for S in 'LR':
        for k in ('grip', 'dir', 'elbow', 'palm'):
            q[k + S] = ('w', q[k + S])
    return q


SHEET_T = {'FallGetUp': (0, .05, .11, .16, .30, .56, .68, .82)}
#        name            function          frames  loop
CLIPS = {
    'CarveLeft': (clip_carve_left, 42, True), 'CarveRight': (clip_carve_right, 42, True),
    'Tuck': (clip_tuck, 45, True), 'Snowplough': (clip_plough, 72, True), 'Idle': (clip_idle, 120, True),
    'WalkCarrySkis': (clip_walk, 34, True), 'ChairliftSeated': (clip_chair, 180, True),
    'FallGetUp': (clip_fall, 150, False), 'SnowboardRide': (clip_board, 72, True), 'IdleBoots': (clip_idle_boots, 120, True)}
RIG = None


# =============================================================================================== rendering
def setup_render(w=960, h=270, samples=20):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 16
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.fps = FPS
    sc.view_settings.exposure = 0.35
    world = bpy.data.worlds.new('W')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(HDRI)
    nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy = 3.0
    sun.data.angle = radians(2)
    sun.rotation_euler = (radians(52), 0, radians(-38))
    sc.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
    g = bpy.context.object
    g.name = 'Snow'
    m = bpy.data.materials.new('M_Snow')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.86, 0.89, 0.93, 1)
    b.inputs['Roughness'].default_value = 0.6
    g.data.materials.append(m)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def aim(cam, az, el, centre, scale):
    d = V((sin(radians(az)) * cos(radians(el)), -cos(radians(az)) * cos(radians(el)), sin(radians(el))))
    cam.location = V(centre) + d * 30
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = scale
    return V((cos(radians(az)), sin(radians(az)), 0))      # screen-right on the ground


def stack_png(paths, out):
    rows = []
    for p in paths:
        im = bpy.data.images.load(p)
        a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)
        rows.append(a)
        bpy.data.images.remove(im)
    a = np.concatenate(rows[::-1], axis=0)
    im = bpy.data.images.new('sheet', a.shape[1], a.shape[0])
    im.pixels.foreach_set(a.ravel())
    im.filepath_raw = out
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)
    for p in paths:
        os.remove(p)


def sheet(rig, meshes, clip, out, cam, az=28, el=9, n=8, spacing=1.9, scale=1.0, centre_z=0.9, lift=0.0):
    """n phases of a clip, two strips of n/2, stacked into one 960x540 sheet."""
    fn, frames, loop = CLIPS[clip]
    per = n // 2
    snaps, paths = [], []
    right = aim(cam, az, el, (0, 0, centre_z * scale + lift), spacing * per * 0.5 * 2 * scale / 1.0)
    cam.data.ortho_scale = spacing * per * scale
    for row in range(2):
        for i in range(per):
            k = row * per + i
            t = SHEET_T[clip][k] if clip in SHEET_T else k / n
            P = solve(rig, fn(t))
            apply_pose(rig, P)
            dg = bpy.context.evaluated_depsgraph_get()
            for m in meshes:
                me = bpy.data.meshes.new_from_object(m.evaluated_get(dg))
                o = bpy.data.objects.new('snap', me)
                o.matrix_world = T(right * (i - (per - 1) / 2) * spacing * scale + V((0, 0, lift))) @ Matrix.Scale(scale, 4)
                bpy.context.scene.collection.objects.link(o)
                snaps.append(o)
        for m in meshes:
            m.hide_render = True
        p = '%s_row%d.png' % (out, row)
        bpy.context.scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
        for o in snaps:
            me = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(me)
        snaps = []
        for m in meshes:
            m.hide_render = False
    stack_png(paths, out + '.png')
    log('sheet', os.path.basename(out))


def box(name, lo, hi, bone, arm, col):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = V([lo[i] + (v.co[i] + .5) * (hi[i] - lo[i]) for i in range(3)])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.vertex_groups.new(name=bone).add(list(range(8)), 1.0, 'REPLACE')
    o.modifiers.new('A', 'ARMATURE').object = arm
    m = bpy.data.materials.new(name)
    m.diffuse_color = col
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = col
    me.materials.append(m)
    return o


def mode_motion():
    global RIG
    bpy.ops.wm.read_factory_settings(use_empty=True)
    RIG = rig = Rig()
    cam = setup_render()
    m = bpy.data.materials.new('Clay')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.75, 0.35, 0.2, 1)
    rig.body.data.materials.clear()
    rig.body.data.materials.append(m)
    skis, poles = [], []
    for s in (1, -1):
        S0, G0 = rig.S0(s), rig.G0(s)
        skis.append(box('ski', (S0.x - .045, S0.y - SKI_TIP, S0.z), (S0.x + .045, S0.y + SKI_TAIL, S0.z + .04),
                        'ik_foot_l' if s > 0 else 'ik_foot_r', rig.arm, (0.5, 0.8, 0.1, 1)))
        poles.append(box('pole', (G0.x - .008, G0.y - .008, G0.z + GRIP_TOP - POLE_L), (G0.x + .008, G0.y + .008, G0.z + GRIP_TOP),
                         'ik_hand_l' if s > 0 else 'ik_hand_r', rig.arm, (0.05, 0.05, 0.05, 1)))
    board = box('board', (-.76, -.065 - .125, -BOARD_H), (.76, -.065 + .125, -BOARD_H + .02), 'ik_hand_gun', rig.arm, (0.1, 0.3, 0.8, 1))
    os.makedirs(OUT + '/previews', exist_ok=True)
    for clip in OPT.get('clips', ','.join(CLIPS)).split(','):
        gear = [board] if clip == 'SnowboardRide' else skis + poles
        for o in skis + poles + [board]:
            o.hide_render = o not in gear
        for view in OPT.get('views', '34').split(','):
            az = {'34': 28, 'side': 88, 'front': 0, 'back': 150}[view]
            sheet(rig, [rig.body] + gear, clip, '%s/previews/motion_%s_%s' % (OUT, clip, view), cam, az=az)


# =============================================================================================== mesh helpers
def new_obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def co_of(me):
    a = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_co(me, co):
    me.vertices.foreach_set('co', np.asarray(co, float).ravel())
    me.update()


def normals_of(me):
    me.update()
    a = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('normal', a)
    return a.reshape(-1, 3)


def edges_of(me):
    a = np.zeros(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', a)
    return a.reshape(-1, 2)


def laplace(val, edges, iters, lam=0.5):
    """Neighbour averaging of a per-vertex array (positions, weights or scalars)."""
    n = len(val)
    deg = np.maximum(np.bincount(edges.ravel(), minlength=n), 1).astype(float)
    deg = deg.reshape((-1,) + (1,) * (val.ndim - 1))
    for _ in range(iters):
        acc = np.zeros_like(val)
        np.add.at(acc, edges[:, 0], val[edges[:, 1]])
        np.add.at(acc, edges[:, 1], val[edges[:, 0]])
        val = val + (acc / deg - val) * lam
    return val


def taubin(co, edges, iters):
    for _ in range(iters):
        co = laplace(co, edges, 1, 0.5)
        co = laplace(co, edges, 1, -0.53)
    return co


def apply_mod(obj, mod):
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def decimate(obj, tris):
    cur = tri_count(obj)
    if cur > tris:
        m = obj.modifiers.new('dec', 'DECIMATE')
        m.ratio = tris / cur
        apply_mod(obj, m)


def vnoise(p):
    """Vectorised smooth value noise, (n,3) -> (n,) in [-1, 1]."""
    i = np.floor(p).astype(np.int64)
    f = p - i
    u = f * f * (3 - 2 * f)

    def hsh(ix, iy, iz):
        n = (ix * 374761393 + iy * 668265263 + iz * 1442695041) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1.0
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = ((u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2]))
                out = out + w * hsh(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz)
    return out


FAMILIES = ('torso', 'neck', 'head', 'arm', 'hand', 'leg', 'foot')


def family_of(b):
    if b.startswith(('pelvis', 'spine', 'clavicle')): return 'torso'
    if b.startswith('neck'): return 'neck'
    if b == 'head': return 'head'
    if b.startswith(('upperarm', 'lowerarm')): return 'arm'
    if b.startswith(('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')): return 'hand'
    if b.startswith(('thigh', 'calf')): return 'leg'
    if b.startswith(('foot', 'ball')): return 'foot'
    return None


class Base:
    """The mannequin body as arrays: the anatomy and skin weights every garment is derived from."""

    def __init__(self, rig):
        ob = rig.body
        me = ob.data
        self.rig = rig
        self.co = co_of(me)
        self.names = list(rig.order)                       # every skeleton bone, also the ones the mannequin leaves unskinned
        self.col = {n: i for i, n in enumerate(self.names)}
        gcol = [self.col[g.name] for g in ob.vertex_groups]
        W = np.zeros((len(me.vertices), len(self.names)), np.float32)
        for v in me.vertices:
            for g in v.groups:
                W[v.index, gcol[g.group]] = g.weight
        self.W = W / np.maximum(W.sum(1, keepdims=True), 1e-6)
        self.fam = {f: self.W[:, [i for i, n in enumerate(self.names) if family_of(n) == f]].sum(1) for f in FAMILIES}
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        self.tris = np.array([[v.index for v in f.verts] for f in bm.faces])
        bm.free()
        self.edges = edges_of(me)
        h = rig.h
        self.segs = {}
        for suf in ('_l', '_r'):
            for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf'), ('calf', 'foot')):
                cols = [i for i, n in enumerate(self.names) if n.startswith(a) and n.endswith(suf)]
                self.segs[a + suf] = (np.array(h(a + suf)), np.array(h(b + suf)), self.W[:, cols].sum(1))

    def shaped(self, sp):
        """Body-type warp of the rest shape (limb and torso girth); the skeleton is not touched."""
        co = self.co.copy()
        for name, (A, B, m) in self.segs.items():
            g = sp['arm_g'] if 'arm' in name else sp['leg_g']
            d = B - A
            t = np.clip(((co - A) @ d) / (d @ d), 0, 1)[:, None]
            co += m[:, None] * (g - 1) * (co - (A + t * d))
        c = np.array([0.0, -0.02])
        tz = sstep_np((co[:, 2] - 0.80) / 0.12) * self.fam['torso']
        co[:, :2] += tz[:, None] * (sp['torso_g'] - 1) * (co[:, :2] - c)
        sh, hp = sp.get('shoulder', 1.0), sp.get('hip', 1.0)       # female / child build; the joints stay where Manny has them
        up = sstep_np((co[:, 2] - 1.30) / 0.10) * sstep_np((np.abs(co[:, 0]) - 0.07) / 0.10) * np.clip(self.fam['torso'] + self.fam['arm'], 0, 1)
        co[:, 0] *= 1 + (sh - 1) * up
        hz = np.exp(-((co[:, 2] - 0.93) / 0.11) ** 2) * np.clip(self.fam['torso'] + self.fam['leg'], 0, 1)
        co[:, :2] = c + (co[:, :2] - c) * (1 + (hp - 1) * hz)[:, None]
        return co

    def normals(self, co):
        tmp = new_obj('tmpn', co, self.tris)
        n = normals_of(tmp.data)
        me = tmp.data
        bpy.data.objects.remove(tmp)
        bpy.data.meshes.remove(me)
        return n

    def transfer(self, co, pts):
        """Skin weights of the nearest body surface point for every pts row."""
        bvh = BVHTree.FromPolygons(co.tolist(), self.tris.tolist())
        from mathutils.interpolate import poly_3d_calc
        out = np.zeros((len(pts), len(self.names)), np.float32)
        for i, p in enumerate(pts):
            loc, _, idx, _ = bvh.find_nearest(V(p))
            tri = self.tris[idx]
            w = poly_3d_calc([V(co[j]) for j in tri], loc)
            out[i] = w[0] * self.W[tri[0]] + w[1] * self.W[tri[1]] + w[2] * self.W[tri[2]]
        return out


def sstep_np(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def set_weights(obj, names, W, keep=4):
    """Top-`keep` influences, normalised to 1, written as vertex groups."""
    W = W.copy()
    if W.shape[1] > keep:
        thr = np.sort(W, axis=1)[:, -keep][:, None]
        W[W < thr] = 0
    W[W < 0.01] = 0
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    for g in list(obj.vertex_groups):
        obj.vertex_groups.remove(g)
    for j, n in enumerate(names):
        idx = np.nonzero(W[:, j])[0]
        if len(idx):
            vg = obj.vertex_groups.new(name=n)
            for i in idx:
                vg.add([int(i)], float(W[i, j]), 'REPLACE')
    return W


def ring(c, rx, ry, n=24, front=None, expo=2.0):
    """Horizontal superellipse ring around c; `front` = separate radius for the -Y half."""
    pts = []
    for i in range(n):
        a = 2 * pi * i / n
        cx, sy = cos(a), sin(a)
        r = ry if (sy >= 0 or front is None) else front
        e = 2.0 / expo
        pts.append((c[0] + rx * abs(cx) ** e * (1 if cx >= 0 else -1), c[1] + r * abs(sy) ** e * (1 if sy >= 0 else -1), c[2]))
    return pts


def tube_mesh(rings):
    """Closed loft (fan caps) as (verts, faces)."""
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    faces = []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    faces.append(tuple(range(n))[::-1])
    faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return verts, faces


def voxel_union(name, pieces, voxel):
    """Union of closed pieces through a voxel remesh."""
    verts, faces = [], []
    for v, f in pieces:
        o = len(verts)
        verts += [tuple(x) for x in v]
        faces += [tuple(i + o for i in fc) for fc in f]
    ob = new_obj(name, verts, faces)
    m = ob.modifiers.new('rm', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = voxel
    m.adaptivity = 0
    apply_mod(ob, m)
    return ob


def cut(ob, planes, keep_largest=True):
    """planes: (point, outward normal, radius or None). Geometry on the outward side is removed."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for pt, no, rad in planes:
        pt, no = V(pt), V(no).normalized()
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        if rad:
            vs = {v for v in bm.verts if (v.co - pt).length < rad}
            geom = list(vs) + [e for e in bm.edges if e.verts[0] in vs and e.verts[1] in vs] + \
                [f for f in bm.faces if all(v in vs for v in f.verts)]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pt, plane_no=no, clear_outer=True, dist=1e-5)
    if keep_largest:
        seen, best = set(), []
        for v in bm.verts:
            if v in seen:
                continue
            isl, st = [], [v]
            seen.add(v)
            while st:
                a = st.pop()
                isl.append(a)
                for e in a.link_edges:
                    o = e.other_vert(a)
                    if o not in seen:
                        seen.add(o)
                        st.append(o)
            if len(isl) > len(best):
                best = isl
        keep = set(best)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def rims(ob, planes, depth=0.012):
    """Turn every open edge under: a lip that goes inward and back into the garment (gives hems thickness)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    be = [e for e in bm.edges if e.is_boundary]
    ret = bmesh.ops.extrude_edge_only(bm, edges=be)
    new = [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]
    seen = set()
    newset = set(new)
    for v in new:
        if v in seen:
            continue
        loop, st = [], [v]
        seen.add(v)
        while st:
            a = st.pop()
            loop.append(a)
            for e in a.link_edges:
                o = e.other_vert(a)
                if o in newset and o not in seen:
                    seen.add(o)
                    st.append(o)
        c = sum((x.co for x in loop), V()) / len(loop)
        pl = min(planes, key=lambda p: abs((c - V(p[0])).dot(V(p[1]).normalized())))
        inward = -V(pl[1]).normalized()
        for x in loop:
            x.co += (c - x.co).normalized() * depth + inward * depth * 0.8
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def nearest_seg(co, segs):
    """For every point the nearest segment: index, axial coordinate, radial vector, segment length."""
    best = np.full(len(co), 1e9)
    idx = np.zeros(len(co), int)
    s = np.zeros(len(co))
    rad = np.zeros_like(co)
    ln = np.zeros(len(co))
    for k, (A, B) in enumerate(segs):
        d = B - A
        L = np.linalg.norm(d)
        t = np.clip(((co - A) @ d) / (L * L), 0, 1)
        r = co - (A + t[:, None] * d)
        dist = np.linalg.norm(r, axis=1)
        m = dist < best
        best[m], idx[m], s[m], rad[m], ln[m] = dist[m], k, (t * L)[m], r[m], L
    return idx, s, rad, ln


def folds(co, segs, joints, amp, seed, torso=None, puffer=0.0):
    """Nylon fold field (metres along the normal). segs: limb axes; joints[k]: axial positions where cloth bunches;
    torso: (hem z, amp) adds bunching above the hem. puffer: baffle spacing (0 = shell)."""
    idx, s, rad, ln = nearest_seg(co, segs)
    out = np.zeros(len(co))
    limb = np.ones(len(co), bool)
    if torso:
        limb = np.linalg.norm(rad, axis=1) < torso[2]
    for k, (A, B) in enumerate(segs):
        m = (idx == k) & limb
        if not m.any():
            continue
        ax = (B - A) / np.linalg.norm(B - A)
        e1 = np.cross(ax, [0.31, 0.2, 0.93])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        a, b, sk = rad[m] @ e1, rad[m] @ e2, s[m]
        q = np.stack([a * 6 + seed + k * 3.1, b * 6 + seed * 1.7, sk * 9.0 + 0.45 * np.arctan2(b, a)], 1)
        r = (1 - np.abs(vnoise(q))) ** 3 - 0.30
        q2 = np.stack([a * 13 + seed, b * 13, sk * 24 + k], 1)
        r += 0.22 * vnoise(q2)
        mask = 0.30 + sum(np.exp(-((sk - j * ln[m]) / w) ** 2) * g for j, w, g in joints[k])
        out[m] = amp * r * mask
        if puffer:
            out[m] = out[m] * 0.4 - 0.011 * np.exp(-(((sk + 0.5 * puffer) % puffer - 0.5 * puffer) / 0.007) ** 2)
    if torso:
        hem, tamp, _ = torso
        m = ~limb
        x, y, z = co[m, 0], co[m, 1], co[m, 2]
        q = np.stack([x * 5 + seed, y * 5, z * 10 + 2.2 * np.abs(x) + seed], 1)
        r = (1 - np.abs(vnoise(q))) ** 3 - 0.30 + 0.22 * vnoise(np.stack([x * 14, y * 14, z * 20 + seed], 1))
        mask = 0.30 + 0.9 * np.exp(-((z - hem - 0.10) / 0.12) ** 2) + 0.5 * np.exp(-((z - 1.33) / 0.07) ** 2) * (np.abs(x) > 0.12)
        out[m] = tamp * r * mask
        if puffer:
            out[m] = out[m] * 0.4 - 0.012 * np.exp(-(((z + 0.5 * puffer) % puffer - 0.5 * puffer) / 0.007) ** 2)
    return out


def finish_garment(ob, base, bco, disp_fn, tris, planes, zero_fams, rim=True, splits=(), fallback='spine_05'):
    """Smooth, fold, decimate, hem lips, skin weights."""
    me = ob.data
    co = taubin(co_of(me), edges_of(me), 6)
    set_co(me, co)
    d = laplace(disp_fn(co), edges_of(me), 1)
    set_co(me, co + normals_of(me) * d[:, None])
    cav = me.attributes.new('cav', 'FLOAT', 'POINT')
    cav.data.foreach_set('value', np.clip(0.62 + d / 0.016, 0, 1))
    decimate(ob, tris)
    if splits:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for pt, no in splits:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=V(pt), plane_no=V(no), dist=1e-5)
        bm.to_mesh(ob.data)
        bm.free()
    if rim:
        rims(ob, planes)
    co = co_of(ob.data)
    W = laplace(base.transfer(bco, co), edges_of(ob.data), 3)
    for i, n in enumerate(base.names):
        if family_of(n) in zero_fams:
            W[:, i] = 0
    W[W.sum(1) < 0.05, base.col[fallback]] = 1.0
    return laplace(W, edges_of(ob.data), 1)


def make_jacket(base, bco, bn, sp, name):
    rig = base.rig
    h = rig.h
    th = sp['jacket_thick']
    hem = sp['hem']
    jco = bco + bn * th
    hm = np.clip(base.fam['head'] * 2, 0, 1)[:, None]          # the mannequin head must stay inside the collar
    jco = jco * (1 - .62 * hm) + np.array([0, 0.012, 1.60]) * (.62 * hm)
    pieces = [(jco, base.tris)]
    tor = base.fam['torso'] > 0.6
    rings = []
    for z in np.arange(hem - 0.03, 1.37, 0.045):
        m = tor & (np.abs(bco[:, 2] - min(max(z, 0.93), 1.36)) < 0.025)
        x1, y0, y1 = np.abs(bco[m, 0]).max(), bco[m, 1].min(), bco[m, 1].max()
        t = (z - hem) / (1.36 - hem)
        fit = sp['fit_hem'] + (sp['fit_chest'] - sp['fit_hem']) * t - sp['waist'] * sin(pi * min(1, max(0, t))) ** 2
        k = 0.94 if z > 1.30 else 1.0
        rings.append(ring((0, (y0 + y1) / 2, z), (x1 * fit + th) * k, ((y1 - y0) / 2 * fit + th) * k, 28, expo=2.5))
    pieces.append(tube_mesh(rings))
    ct = 1.565 + sp['collar']
    pieces.append(tube_mesh([ring((0, 0.022 - 0.012 * i, z), 0.074 - 0.003 * i, 0.082 - 0.003 * i, 20)
                             for i, z in enumerate(np.linspace(1.47, ct + 0.02, 4))]))
    if sp.get('hood'):
        hv = [ring((0, 0.085 + 0.02 * sin(pi * i / 5), 1.445 + 0.028 * i), 0.135 * sin(pi * (i + .6) / 6.2) ** .6,
                   0.070 * sin(pi * (i + .6) / 6.2) ** .6, 16) for i in range(6)]
        pieces.append(tube_mesh(hv))
    ob = voxel_union(name, pieces, 0.0085)
    planes = []
    for s, suf in ((1, '_l'), (-1, '_r')):
        e, w = h('lowerarm' + suf), h('hand' + suf)
        ax = (w - e).normalized()
        planes.append((w - ax * 0.025, ax, 0.22))
    planes.append(((0, 0, ct), (0, -0.10, 1), None))
    planes.append(((0, 0, hem), (0, -0.10 * sp.get('tail', 1), -1), None))
    cut(ob, planes)
    segs, joints = [], []
    for suf in ('_l', '_r'):
        segs += [(np.array(h('upperarm' + suf)), np.array(h('lowerarm' + suf))), (np.array(h('lowerarm' + suf)), np.array(h('hand' + suf)))]
        joints += [[(1.0, 0.07, 1.3), (0.15, 0.06, 0.5)], [(0.0, 0.07, 1.3), (0.85, 0.05, 0.9)]]
    fn = lambda co: folds(co, segs, joints, sp['fold'], sp['seed'], torso=(hem, sp['fold'], 0.105), puffer=sp.get('puffer', 0))
    W = finish_garment(ob, base, bco, fn, sp.get('jacket_tris', 5600), planes, ('head', 'hand', 'leg', 'foot'),
                       splits=BLOCKS[sp['block']][0])
    W[:, base.col['neck_02']] = 0
    W[W.sum(1) < 0.05, base.col['spine_05']] = 1.0
    co = co_of(ob.data)
    f = (np.clip((0.97 - co[:, 2]) / 0.16, 0, 0.4) * (np.abs(co[:, 0]) < 0.27) * np.where(co[:, 1] > 0.02, 0.4, 1.0))[:, None]   # a long hem follows the thighs, not the pelvis
    wl = np.clip(0.5 + co[:, 0] / 0.08, 0, 1)
    tgt = np.zeros_like(W)
    tgt[:, base.col['thigh_l']], tgt[:, base.col['thigh_r']] = wl, 1 - wl
    W = W * (1 - f) + tgt * f
    return ob, W


def make_pants(base, bco, bn, sp, name):
    rig = base.rig
    h = rig.h
    th = sp['pants_thick']
    bag = sp['bag']
    pieces = [(bco + bn * th, base.tris)]
    segs, joints = [], []
    for s, suf in ((1, '_l'), (-1, '_r')):
        hp, kn, an = h('thigh' + suf), h('calf' + suf), h('foot' + suf)
        rs = []
        for t, r in ((0.10, 0.098), (0.45, 0.090), (0.85, 0.078), (1.0, 0.074)):
            c = hp.lerp(kn, t)
            rs.append(ring((c.x + s * 0.004, c.y, c.z), r * bag, r * bag * 1.05, 20))
        for t, r in ((0.25, 0.072), (0.6, 0.071), (0.9, 0.074), (1.02, 0.078)):
            c = kn.lerp(an, t)
            rs.append(ring((c.x, c.y + 0.004, c.z), r * bag, r * bag * 1.08, 20))
        pieces.append(tube_mesh(rs))
        segs += [(np.array(hp), np.array(kn)), (np.array(kn), np.array(an))]
        joints += [[(1.0, 0.08, 1.2), (0.0, 0.07, 0.6)], [(0.0, 0.07, 1.0), (0.80, 0.07, 1.4)]]
    ob = voxel_union(name, pieces, 0.0085)
    planes = [((0, 0, min(1.035, sp['hem'] + 0.05)), (0, 0, 1), None), ((0, 0, 0.105), (0, 0, -1), None)]   # no seat under a long jacket to poke through
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x) > 0.34], context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    cut(ob, planes)
    fn = lambda co: folds(co, segs, joints, sp['fold'] * 0.9, sp['seed'] + 7)
    W = finish_garment(ob, base, bco, fn, sp.get('pants_tris', 3000), planes[1:], ('head', 'hand', 'arm', 'foot', 'neck'), fallback='pelvis')
    co = co_of(ob.data)
    low = sstep_np((0.30 - co[:, 2]) / 0.10)           # the cuff rides on the rigid boot shaft
    for s, suf in ((1, '_l'), (-1, '_r')):
        m = (co[:, 0] * s > 0)
        tgt = np.zeros(W.shape[1], np.float32)
        tgt[base.col['calf' + suf]] = 1
        W[m] = W[m] * (1 - low[m, None]) + tgt * low[m, None]
    return ob, W


def make_gloves(base, bco, bn, sp, name):
    rig = base.rig
    h = rig.h
    keep = np.zeros(len(bco), bool)
    off = np.zeros(len(bco))
    for suf in ('_l', '_r'):
        e, w = np.array(h('lowerarm' + suf)), np.array(h('hand' + suf))
        L = np.linalg.norm(w - e)
        t = ((bco - e) @ (w - e)) / L
        side = (bco[:, 0] > 0) == (suf == '_l')
        m = side & (t > L - 0.075) & ((base.fam['hand'] + base.fam['arm']) > 0.5)
        keep |= m
        cuff = np.clip((L - t) / 0.075, 0, 1)
        off[m] = (sp['glove'] + (0.012 + 0.014 * cuff) * (t < L + 0.01))[m]
    co = bco + bn * off[:, None]
    idx = np.nonzero(keep)[0]
    remap = -np.ones(len(bco), int)
    remap[idx] = np.arange(len(idx))
    tris = base.tris[keep[base.tris].all(1)]
    ob = new_obj(name, co[idx], remap[tris])
    set_co(ob.data, taubin(co_of(ob.data), edges_of(ob.data), 3))
    set_weights(ob, base.names, base.W[idx])
    decimate(ob, sp.get('glove_tris', 1700))
    return ob


# =============================================================================================== procedural parts
class Parts:
    """Accumulates hand-built geometry: verts, faces, material key per face, weight dict and colour per vertex."""

    def __init__(self):
        self.v, self.f, self.m, self.w, self.c, self.uv = [], [], [], [], [], {}

    def add(self, verts, faces, mat, w, col=(0, 0, 1), outward=None):
        verts = [V(p) for p in verts]
        c = sum(verts, V()) / len(verts)
        sign = 0.0
        for fc in faces:
            a, b, d = verts[fc[0]], verts[fc[1]], verts[fc[2]]
            n = (b - a).cross(d - a)
            sign += n.dot(outward) if outward is not None else n.dot((a + b + d) / 3 - c)
        if sign < 0:
            faces = [tuple(reversed(fc)) for fc in faces]
        o = len(self.v)
        self.v += verts
        self.f += [tuple(i + o for i in fc) for fc in faces]
        self.m += [mat] * len(faces)
        self.w += [w(p) if callable(w) else w for p in verts]
        self.c += [col] * len(verts)
        return o

    def loft(self, rings, mat, w, caps=True, closed=True, col=(0, 0, 1), outward=None):
        n = len(rings[0])
        verts = [p for r in rings for p in r]
        faces = []
        for k in range(len(rings) - 1):
            for i in range(n if closed else n - 1):
                j = (i + 1) % n
                faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
        if caps:
            faces.append(tuple(range(n))[::-1])
            faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
        return self.add(verts, faces, mat, w, col, outward)

    def box(self, lo, hi, mat, w, M=None):
        pts = [V((x, y, z)) for z in (lo[2], hi[2]) for y in (lo[1], hi[1]) for x in (lo[0], hi[0])]
        if M is not None:
            pts = [M @ p for p in pts]
        return self.add(pts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, w)

    def scale_from(self, i0, pivot, k):
        for i in range(i0, len(self.v)):
            self.v[i] = V(pivot) + (self.v[i] - V(pivot)) * k

    def obj(self, name, matkeys):
        ob = new_obj(name, self.v, self.f)
        ob.data.polygons.foreach_set('material_index', [matkeys.index(m) for m in self.m])
        groups = {}
        for i, w in enumerate(self.w):
            for b, x in w.items():
                groups.setdefault(b, []).append((i, x))
        for b, lst in groups.items():
            vg = ob.vertex_groups.new(name=b)
            for i, x in lst:
                vg.add([i], x, 'REPLACE')
        a = ob.data.color_attributes.new('pc', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.array([c + (1,) for c in self.c], float).ravel())
        return ob


class Surf:
    """A finished garment as a projection target (zips, seams, pockets, straps keep its skin weights)."""

    def __init__(self, ob, W, names):
        me = ob.data
        self.co = co_of(me)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        self.bvh = BVHTree.FromBMesh(bm)
        bm.free()
        from mathutils.kdtree import KDTree
        self.kd = KDTree(len(self.co))
        for i, c in enumerate(self.co):
            self.kd.insert(c, i)
        self.kd.balance()
        self.W, self.names = W, names

    def wdict(self, p):
        i = self.kd.find(p)[1]
        r = self.W[i]
        top = np.argsort(r)[-4:]
        d = {self.names[j]: float(r[j]) for j in top if r[j] > 0.01}
        t = sum(d.values())
        return {k: v / t for k, v in d.items()}

    def ray(self, origin, direction):
        loc, n, _, _ = self.bvh.ray_cast(V(origin), V(direction).normalized())
        return (loc, n) if loc is not None else None

    def near(self, p):
        loc, n, _, _ = self.bvh.find_nearest(V(p))
        return loc, n


def ribbon_on(P, surf, pts, width, lift, mat, col=(0, 0, 1)):
    """Flat strip lying on a garment along pts (each pt is snapped to the surface)."""
    snapped = [surf.near(p) for p in pts]
    verts = []
    for i, (loc, n) in enumerate(snapped):
        a = snapped[max(i - 1, 0)][0]
        b = snapped[min(i + 1, len(snapped) - 1)][0]
        side = n.cross(b - a)
        if side.length < 1e-9:
            side = n.orthogonal()
        side = side.normalized() * width * 0.5
        verts += [loc + n * lift - side, loc + n * lift + side]
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(snapped) - 1)]
    nsum = sum((n for _, n in snapped), V())
    P.add(verts, faces, mat, surf.wdict, col, outward=nsum)


def stitches_on(P, surf, pts, offset, mat, col):
    """Dashed top-stitching beside a path."""
    L = [0.0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + (V(b) - V(a)).length)
    d = 0.004
    while d < L[-1] - 0.006:
        k = max(i for i in range(len(L)) if L[i] <= d)
        k = min(k, len(pts) - 2)
        t = (d - L[k]) / max(L[k + 1] - L[k], 1e-9)
        p = V(pts[k]).lerp(V(pts[k + 1]), t)
        tan = (V(pts[k + 1]) - V(pts[k])).normalized()
        loc, n = surf.near(p)
        side = n.cross(tan).normalized()
        c = loc + side * offset + n * 0.0022
        P.add([c - tan * .003 - side * .0009, c + tan * .003 - side * .0009, c + tan * .003 + side * .0009, c - tan * .003 + side * .0009],
              [(0, 1, 2, 3)], mat, surf.wdict(c), col, outward=n)
        d += 0.010


def patch_on(P, surf, centre, e1, e2, w, hgt, lift, mat, col=(0, 0, 1), n=4):
    loc0, n0 = surf.near(centre)
    verts = []
    for j in range(n):
        for i in range(n):
            p = loc0 + V(e1) * w * (i / (n - 1) - .5) + V(e2) * hgt * (j / (n - 1) - .5)
            loc, nn = surf.near(p + n0 * 0.02)
            verts.append(loc + nn * lift)
    faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
    P.add(verts, faces, mat, surf.wdict, col, outward=n0)


def sect(x0, y, zs, hw, hgt, n=12, expo=3.0):
    """Boot cross-section in XZ at depth y (flat-ish sole, rounded top)."""
    pts = []
    for i in range(n):
        a = 2 * pi * i / n
        cx, sz = cos(a), sin(a)
        e = 2.0 / expo
        pts.append((x0 + hw * abs(cx) ** e * (1 if cx >= 0 else -1), y, zs + hgt * .5 + hgt * .5 * abs(sz) ** e * (1 if sz >= 0 else -1)))
    return pts


def build_boot(P, rig, s, sp):
    suf = '_l' if s > 0 else '_r'
    A = rig.h('foot' + suf)
    K = rig.h('calf' + suf)
    x0, zs = s * 0.150, -BOOT_H
    soft = sp['gear'] == 'board'
    k = 1.07 if soft else 1.0
    wf, wc = {'foot' + suf: 1.0}, {'calf' + suf: 1.0}
    prof = [(A.y + .090, .026, .070), (A.y + .078, .038, .100), (A.y + .03, .045 * k, .128), (A.y - .03, .047 * k, .122),
            (A.y - .085, .049 * k, .094), (A.y - .14, .050 * k, .076 if not soft else .082), (A.y - .185, .046 * k, .064 if not soft else .074),
            (A.y - .205, .036 * k, .050), (A.y - .214, .020, .034)]
    P.loft([sect(x0, y, zs + .008, hw, hg) for y, hw, hg in prof], 'Boot', wf)
    P.loft([sect(x0, y, zs, hw, .014, 8, 4.0) for y, hw in ((A.y + .098, .030), (A.y + .07, .042), (A.y - .14, .053 * k), (A.y - .20, .044), (A.y - .222, .030))], 'Trim', wf)
    ax = (K - A).normalized()
    rings = []
    for t, rx, ry in ((-0.035, .046, .056), (0.03, .050, .060), (0.10, .052, .062), (0.17, .054, .063), (0.215, .053, .061)):
        c = A + ax * t + V((s * 0.006, 0.006, 0))
        rings.append([(c.x + rx * cos(2 * pi * i / 12), c.y + ry * sin(2 * pi * i / 12), c.z + (0.012 * sin(2 * pi * i / 12) if t > .2 else 0)) for i in range(12)])
    P.loft(rings, 'Boot', wc)
    for y, z in ((A.y - .075, .100), (A.y - .135, .082)):                 # shell buckles / laces
        P.box((x0 - .047 * k, y - .007, zs + z - .004), (x0 + .047 * k, y + .007, zs + z + .006), 'Trim', wf)
    for t in ((.07, .15) if not soft else (.05, .11, .17)):               # cuff buckles
        c = A + ax * t
        P.box((c.x - .048, c.y - .068, c.z - .008), (c.x + .048, c.y - .050, c.z + .008), 'Trim', wc)
        P.box((c.x + s * .034 - .012, c.y - .060, c.z - .006), (c.x + s * .034 + .012, c.y - .030, c.z + .006), 'Gear', wc)   # clasp
    c = A + ax * 0.200 + V((s * 0.006, 0.006, 0))
    P.loft([[(c.x + .057 * cos(2 * pi * i / 12), c.y + .066 * sin(2 * pi * i / 12), c.z + dz) for i in range(12)] for dz in (-.017, .017)],
           'Trim', wc, caps=False)                                        # power strap
    for y, z in ((A.y - .075, .100), (A.y - .135, .082)):
        x1 = x0 + s * .047 * k
        P.box((min(x1 - s * .004, x1 + s * .010), y - .013, zs + z - .010), (max(x1 - s * .004, x1 + s * .010), y + .013, zs + z + .008), 'Gear', wf)


def build_ski(P, rig, s, sp):
    bone = {'ik_foot_l' if s > 0 else 'ik_foot_r': 1.0}
    S0 = rig.S0(s)
    y_tip, y_tail = S0.y - SKI_TIP, S0.y + SKI_TAIL
    rings, top = [], []
    for i in range(19):
        u = i / 18
        y = y_tip + (y_tail - y_tip) * u
        w = 0.039 + 0.022 * (abs(u - 0.56) / 0.56) ** 2
        w *= min(1.0, 0.35 + 0.65 * sqrt(min(1, u / 0.07)), 0.55 + 0.45 * sqrt(min(1, (1 - u) / 0.04)))
        z = S0.z + 0.075 * max(0, (0.11 - u) / 0.11) ** 2 + 0.018 * max(0, (u - 0.95) / 0.05) ** 2
        th = 0.006 + 0.007 * sin(pi * min(1, max(0, u))) ** 0.5
        rings.append([(S0.x - w, y, z + th), (S0.x + w, y, z + th), (S0.x + w, y, z), (S0.x - w, y, z)])
        top += [(S0.x - w * .93, y, z + th + .0008), (S0.x + w * .93, y, z + th + .0008)]
    P.loft(rings, 'Trim', bone)
    P.add(top, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(18)], 'Gear', bone, outward=V((0, 0, 1)))
    zt = S0.z + 0.013
    A = rig.h('foot_l' if s > 0 else 'foot_r')
    P.box((S0.x - .030, A.y - .212, zt), (S0.x + .030, A.y + .095, -BOOT_H), 'Trim', bone)
    P.loft([sect(S0.x, y, zt, hw, hg, 8, 3) for y, hw, hg in ((A.y - .295, .022, .028), (A.y - .26, .034, .050), (A.y - .215, .036, .056))], 'Trim', bone)
    P.loft([sect(S0.x, y, zt, hw, hg, 8, 3) for y, hw, hg in ((A.y + .098, .036, .066), (A.y + .15, .036, .060), (A.y + .20, .026, .040))], 'Trim', bone)


def build_pole(P, rig, s, sp):
    bone = {'ik_hand_l' if s > 0 else 'ik_hand_r': 1.0}
    G = rig.G0(s)
    top = G.z + GRIP_TOP
    tip = top - POLE_L

    def rg(z, r, n=8):
        return [(G.x + r * cos(2 * pi * i / n), G.y + r * sin(2 * pi * i / n), z) for i in range(n)]
    P.loft([rg(top, .011), rg(top - .006, .017), rg(top - .035, .0145), rg(top - .115, .014), rg(top - .135, .009)], 'Trim', bone)
    P.loft([rg(top - .13, .0085, 6), rg(tip + .07, .0055, 6)], 'Gear', bone)
    P.loft([rg(tip + .072, .006), rg(tip + .066, .042), rg(tip + .058, .042), rg(tip + .052, .006), rg(tip, .003)], 'Trim', bone)


def build_board(P, rig, sp):
    bone = {'ik_hand_gun': 1.0}
    cy, zb, half = -0.065, -BOARD_H, 0.76
    rings, top = [], []
    for i in range(23):
        x = -half + 2 * half * i / 22
        e = half - abs(x)
        hw = 0.146 * (1 - 0.13 * cos(pi * x / (2 * half)) ** 2) * (sqrt(max(0.0, 1 - (1 - min(1, e / 0.15)) ** 2)) * .93 + .07)
        z = zb + 0.055 * max(0, (0.17 - e) / 0.17) ** 2
        rings.append([(x, cy - hw, z + .011), (x, cy + hw, z + .011), (x, cy + hw, z), (x, cy - hw, z)])
        top += [(x, cy - hw * .95, z + .0118), (x, cy + hw * .95, z + .0118)]
    P.loft(rings, 'Trim', bone)
    P.add(top, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(22)], 'Gear', bone, outward=V((0, 0, 1)))
    A = rig.h('foot_l')
    for sx in (1, -1):
        x0 = sx * 0.26
        zt = zb + .011
        P.box((x0 - .060, A.y - .20, zt), (x0 + .060, A.y + .085, -BOOT_H), 'Trim', bone)
        P.box((x0 - .052, A.y + .088, -BOOT_H), (x0 + .052, A.y + .104, .19), 'Trim', bone,
              M=T((x0, A.y + .1, -BOOT_H)) @ Rx(-14).to_4x4() @ T((-x0, -A.y - .1, BOOT_H)))
        for y, hg, wd in ((A.y - .15, .055, .020), (A.y - .03, .110, .026)):
            arch = []
            for j in range(7):
                a = pi * j / 6
                c = V((x0 - .066 * cos(a), y, -BOOT_H + .012 + hg * sin(a) ** .7))
                arch.append([(c.x, c.y - wd, c.z), (c.x, c.y + wd, c.z), (c.x * 1 + .006 * cos(a) * -1, c.y + wd, c.z + .006 * sin(a)),
                             (c.x - .006 * cos(a), c.y - wd, c.z + .006 * sin(a))])
            P.loft(arch, 'Trim', bone)


# ---- head ------------------------------------------------------------------------------------------------------
HEAD_O = V((0, -0.004, 1.690))
SKULL = [(.117, .012, .012, .012), (.108, .042, .048, .052), (.090, .063, .074, .080), (.065, .074, .090, .094),
         (.040, .0775, .098, .100), (.020, .0765, .101, .099), (0, .073, .096, .095), (-.020, .071, .097, .089),
         (-.040, .068, .098, .080), (-.052, .065, .098, .073), (-.060, .062, .099, .068), (-.066, .060, .098, .064),
         (-.074, .057, .097, .060), (-.085, .052, .093, .056), (-.098, .045, .094, .051), (-.110, .036, .085, .047),
         (-.120, .030, .060, .046), (-.135, .050, .040, .050), (-.170, .056, .044, .058), (-.210, .060, .046, .062)]


def skull(az, dz, face=None, off=0.0):
    """Head surface point at azimuth az (0 = face, + = character's left) and height dz above the eye line."""
    dzc = min(max(dz, SKULL[-1][0]), SKULL[0][0])
    a, f, b = (float(x) for x in spline([(-r[0], r[1:]) for r in SKULL], -dzc))
    if face and dz < -0.045:
        a *= 1 + (face['jaw'] - 1) * sstep((-0.045 - dz) / 0.03) * (1 - sstep((-0.118 - dz) / 0.02))
    sx, cz = sin(az), cos(az)
    d, n = (f, 2.3) if cz > 0 else (b, 2.0)
    r = 1.0 / ((abs(sx) / a) ** n + (abs(cz) / d) ** n) ** (1 / n)
    x, y = r * sx, -r * cz
    if dz < -0.12:      # the neck leans back under the jaw
        y += 0.016 * sstep((-0.12 - dz) / 0.03)
    if face and cz > 0.15:
        g = lambda u, s_: exp(-(u / s_) ** 2)
        wgt = sstep((cz - 0.15) / 0.5)
        t = min(1.0, max(0.0, (0.014 - dz) / 0.061))
        nz = face['nose']
        p = (0.004 + 0.027 * t ** 1.35) * nz * g(x, 0.0075 + 0.0055 * t) * (1 - sstep((-0.047 - dz) / 0.007)) * (dz < 0.02)
        p += 0.009 * nz * (g(x - .0155, .007) + g(x + .0155, .007)) * g(dz + .0445, .007)
        p += 0.004 * face['brow'] * g(dz - .017, .008) * (g(x - .032, .022) + g(x + .032, .022))
        p -= 0.010 * (g(x - .032, .017) + g(x + .032, .017)) * g(dz + .002, .011)
        p += 0.004 * face['cheek'] * (g(x - .046, .022) + g(x + .046, .022)) * g(dz + .030, .022)
        lp = face['lips']
        p += 0.0045 * lp * g(dz + .0605, .0045) * g(x, .022) + 0.0055 * lp * g(dz + .0725, .0050) * g(x, .019)
        p -= 0.0032 * g(dz + .0662, .0017) * g(x, .025)
        p -= 0.002 * g(dz + .0855, .006) * g(x, .02)
        p += 0.006 * face['chin'] * g(dz + .099, .012) * g(x, .020)
        y -= p * wgt
    pt = V((x, y, dz))
    if off:
        c = V((0, 0, 0.03))
        d3 = pt - c
        pt = c + d3 * (1 + off / max(d3.length, 1e-6))
    return HEAD_O + pt


def head_w(p):
    z = p.z
    if z > 1.60: return {'head': 1.0}
    if z > 1.55:
        t = (z - 1.55) / .05
        return {'head': t, 'neck_02': 1 - t}
    if z > 1.50:
        t = (z - 1.50) / .05
        return {'neck_02': t, 'neck_01': 1 - t}
    return {'neck_01': 1.0}


AZ_FACE = [0, 4, 8, 12, 17, 23, 30, 40, 52, 66, 82, 100, 125, 152]
DZ_FACE = [.035, .022, .010, 0, -.012, -.024, -.034, -.042, -.047, -.052, -.056, -.060, -.0635, -.066, -.0685, -.072, -.077,
           -.083, -.090, -.098, -.106, -.113, -.120, -.135, -.165, -.205]


def build_head(P, sp):
    f = sp['face']
    azs = [-a for a in AZ_FACE[:0:-1]] + AZ_FACE + [180]
    rings = [[skull(radians(a), dz, f) for a in azs] for dz in DZ_FACE]
    o = P.loft(rings, 'Skin', head_w, caps=False)
    n = len(azs)
    for j, dz in enumerate(DZ_FACE):
        for i, a in enumerate(azs):
            P.uv[o + j * n + i] = (0.5 + a / 360.0, (dz + 0.21) / 0.25)
    # seam: duplicate nothing, the back column simply stretches (hidden under headwear / collar)


def rim_of(kind, az):
    a = abs(degrees(az))
    if kind == 'helmet':
        return .046 - .096 * sstep((a - 48) / 30) + .012 * sstep((a - 125) / 40)
    return .030 - .060 * sstep((a - 40) / 40) - .020 * sstep((a - 120) / 40)


def build_headwear(P, sp):
    kind = sp['headwear']
    off = 0.027 if kind == 'helmet' else 0.011
    n, rows = 26, 8
    hw = {'head': 1.0}
    rings = []
    for j in range(rows + 1):
        t = j / rows
        ring_ = []
        for i in range(n):
            az = -pi + 2 * pi * i / n
            r0 = rim_of(kind, az)
            dz = r0 + (0.1165 - r0) * (1 - (1 - t) ** 1.6)
            o2 = off + (0.007 if (kind == 'beanie' and j <= 1) else 0)
            p = skull(az, dz, None, o2)
            if kind == 'beanie':
                p += V((0, 0.012, 0.016)) * t ** 2
            ring_.append(p)
        rings.append(ring_)
    lip = [skull(-pi + 2 * pi * i / n, rim_of(kind, -pi + 2 * pi * i / n) + .004, None, off - .013) for i in range(n)]
    P.loft([lip] + rings, 'Headwear', hw, caps=False, outward=None)
    top = sum(rings[-1], V()) / n
    P.add(rings[-1] + [top + V((0, 0, .004))], [(i, (i + 1) % n, n) for i in range(n)], 'Headwear', hw, outward=V((0, 0, 1)))
    if kind == 'helmet':
        for az0 in (-34, -12, 12, 34):                       # vents
            for dz0 in (.086, .100):
                q = [skull(radians(az0 + da), dz0 + dd, None, off + .0012) for da, dd in ((-6, -.004), (6, -.004), (6, .004), (-6, .004))]
                P.add(q, [(0, 1, 2, 3)], 'Trim', hw, outward=V((0, -1, 1)))
        for sx in (1, -1):                                    # ear pads and chin strap
            pad = [[skull(radians(sx * a), dz, None, .013) for a in (58, 78, 98, 116)] for dz in (-.040, -.062, -.084)]
            P.loft(pad, 'Trim', hw, caps=False, closed=False, outward=V((sx, 0, 0)))
        strap = [skull(radians(a), -.084 - .040 * sin(radians(90 - abs(a))) ** .8, sp['face'], .004) for a in range(-88, 89, 16)]
        verts = []
        for q in strap:
            verts += [q + V((0, .007, 0)), q - V((0, .007, 0))]
        P.add(verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(strap) - 1)], 'Trim', hw, outward=V((0, -.3, -1)))
    if sp.get('pom'):
        c = top + V((0, 0.006, 0.03))
        rr = [[c + V((0.037 * sin(pi * j / 5) * cos(2 * pi * i / 8) * (1 + .12 * sin(i * 2.4 + j)), 0.037 * sin(pi * j / 5) * sin(2 * pi * i / 8),
                      -0.037 * cos(pi * j / 5))) for i in range(8)] for j in range(1, 5)]
        P.loft(rr, 'Hair' if sp.get('pom') == 'fur' else 'Headwear', hw)
    return off


def build_eyewear(P, sp, hw_off):
    kind = sp['eyewear']
    gog = kind == 'goggles'
    A, B, H, amax, dzc = (.084, .121, .035, 58, .002) if gog else (.079, .110, .021, 50, -.003)
    hw = {'head': 1.0}

    def surf(az, dz, back=0.0, grow=1.0):
        a = radians(az) * grow
        return HEAD_O + V((A * sin(a), -B * cos(a) + 0.007 * ((dz - dzc) / H) ** 2 + back, dzc + (dz - dzc) * grow))
    if not gog:
        ang = [2 * pi * i / 14 for i in range(14)]
        pw = lambda c: abs(c) ** .7 * (1 if c >= 0 else -1)
        for sx in (1, -1):
            rim = lambda k, back: [surf(sx * 20 + 14.5 * k * pw(cos(a)), dzc + .0175 * k * pw(sin(a)), back) for a in ang]
            inner, outer = rim(1.0, 0.0), rim(1.17, .003)
            P.add([surf(sx * 20, dzc, -.002)] + inner, [(0, 1 + i, 1 + (i + 1) % 14) for i in range(14)], 'Lens', hw, outward=V((0, -1, 0)))
            P.loft([inner, outer], 'Trim', hw, caps=False, outward=None)
            arm = [skull(radians(sx * a), .002, None, .005) for a in (36, 50, 64, 80, 96)]
            verts = []
            for q in arm:
                verts += [q - V((0, 0, .004)), q + V((0, 0, .004))]
            P.add(verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(4)], 'Trim', hw, outward=V((sx, 0, 0)))
        P.add([surf(-6.5, dzc + .011), surf(6.5, dzc + .011), surf(6.5, dzc + .004), surf(-6.5, dzc + .004)], [(0, 1, 2, 3)], 'Trim', hw,
              outward=V((0, -1, 0)))
        return
    cols = list(range(-amax, amax + 1, amax // 5 if gog else 10))

    def lim(az):
        hgt = H * (1 - (abs(az) / (amax * 1.28)) ** 3)
        lo = -hgt + (0.015 if gog else 0.012) * exp(-(az / 13.0) ** 2)
        return dzc + lo, dzc + hgt
    grid = [[surf(az, lim(az)[0] + (lim(az)[1] - lim(az)[0]) * v) for az in cols] for v in (0, .33, .67, 1)]
    P.loft(grid, 'Lens', hw, caps=False, closed=False, outward=V((0, -1, 0)))
    edge = [surf(az, lim(az)[0]) for az in cols] + [surf(az, lim(az)[1]) for az in cols[::-1]]
    outer = [surf(az, lim(az)[0] - .006, .013 if gog else .005, 1.07) for az in cols] + \
            [surf(az, lim(az)[1] + .006, .013 if gog else .005, 1.07) for az in cols[::-1]]
    if gog:
        P.loft([edge, outer], 'Trim', hw, caps=False, outward=None)
        strap = [skull(radians(a), .006, None, hw_off + .004) for a in list(range(amax + 4, 181, 14)) + list(range(-180 + 14, -amax - 3, 14))]
        verts = []
        for q in strap:
            verts += [q - V((0, 0, .019)), q + V((0, 0, .019))]
        P.add(verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(strap) - 1)], 'Trim', hw, outward=None)


def build_hair(P, sp):
    kind = sp.get('hair_style')

    def hw(p):
        t = sstep((1.60 - p.z) / 0.14)
        t2 = sstep((1.46 - p.z) / 0.10)
        return {'head': 1 - t, 'spine_05': t * (1 - t2), 'spine_04': t * t2} if t < 1 or t2 < 1 else {'spine_04': 1.0}

    def strand(path, n=7, flat=0.8, braid=0.0):
        rings = []
        for k, (c, r) in enumerate(path):
            rr = r * (1 + braid * (1 if k % 2 else -1))
            rings.append([(c[0] + rr * cos(2 * pi * i / n) * (1 + .08 * sin(3 * i)), c[1] + rr * flat * sin(2 * pi * i / n), c[2]) for i in range(n)])
        P.loft(rings, 'Hair', hw)
    if kind == 'ponytail':
        strand([((0, .092, 1.650), .016), ((0, .118, 1.622), .026), ((0, .128, 1.570), .028), ((0, .118, 1.500), .024),
                ((0, .112, 1.430), .018), ((0, .108, 1.370), .007)])
    elif kind == 'braids':
        for sx in (1, -1):
            strand([((sx * .072, .040, 1.625), .014), ((sx * .088, .012, 1.585), .018), ((sx * .102, -.040, 1.535), .018),
                    ((sx * .104, -.095, 1.480), .017), ((sx * .100, -.128, 1.420), .017), ((sx * .096, -.138, 1.365), .015),
                    ((sx * .094, -.140, 1.320), .006)], braid=.16)
    elif kind == 'long':
        for k, a in enumerate(range(96, 265, 14)):                 # overlapping locks fanned round the back of the head
            ar = radians(a)
            end = 1.36 + .035 * sin(k * 1.9)
            path = []
            for z, rx, ry, r in ((1.672, .070, .040, .016), (1.625, .090, .058, .024), (1.570, .098, .060, .027), (1.510, .104, .066, .027),
                                 (1.450, .108, .076, .024), (end + .04, .104, .082, .018), (end, .100, .082, .005)):
                path.append(((rx * sin(ar) + .007 * sin(k * 2.3 + z * 31), .050 - ry * cos(ar) + .007 * sin(k * 2.3 + z * 31 + 1), z), r))
            strand(path, n=6, flat=.75)
        for sx in (1, -1):
            strand([((sx * .078, .010, 1.660), .018), ((sx * .092, -.010, 1.600), .024), ((sx * .108, -.050, 1.540), .026),
                    ((sx * .112, -.100, 1.475), .024), ((sx * .108, -.128, 1.410), .016), ((sx * .104, -.134, 1.370), .005)], flat=.6)


def build_gaiter(P, sp):
    top = {'chin': -.092, 'nose': -.050}[sp['gaiter']]
    n = 18
    rows = [-.215, -.175, -.135, -.115] + ([-.092] if top > -.1 else []) + ([-.072, -.050] if top > -.06 else [])
    rings = []
    for k, dz in enumerate(rows):
        rings.append([skull(-pi + 2 * pi * i / n, dz, None, (.014 if dz < -.12 else .010) + .003 * sin(k * 2.1 + i * 1.3)) +
                      V((0, -.004 if dz < -.12 else 0, 0)) for i in range(n)])
    P.loft(rings, 'Trim', head_w, caps=False)


def build_pack(P, surf, sp):
    hit = surf.ray((0, 1, 1.30), (0, -1, 0))
    yb = hit[0].y if hit else 0.14

    def w(p):
        t = sstep((p.z - 1.15) / 0.25)
        return {'spine_03': 1 - t, 'spine_05': t}
    rings = [ring((0, yb + d, z), rx, ry, 14, expo=3.2) for z, rx, ry, d in
             ((1.10, .085, .030, .030), (1.13, .118, .058, .048), (1.25, .128, .066, .055), (1.38, .122, .060, .050), (1.455, .100, .040, .036), (1.475, .06, .02, .026))]
    P.loft(rings, 'Pack', w)
    for sx in (1, -1):
        pts = [V((sx * .105, yb + .03, 1.46)), V((sx * .110, .02, 1.56)), V((sx * .112, -.06, 1.52))] + \
              [V((sx * (.112 + .02 * (1.45 - z)), -.30, z)) for z in np.linspace(1.46, 1.16, 9)] + \
              [V((sx * .20, -.10, 1.10)), V((sx * .20, .05, 1.10)), V((sx * .12, yb + .03, 1.14))]
        ribbon_on(P, surf, pts, .042, .004, 'Pack')
    ribbon_on(P, surf, [V((x, -.3, 1.335)) for x in np.linspace(-.112, .112, 9)], .022, .006, 'Trim')


def jacket_details(P, surf, sp):
    hem, ct = sp['hem'], 1.565 + sp['collar']
    acc = (1, 1, 1)
    def front(x, z):
        hit = surf.ray((x, -1, z), (0, 1, 0))
        return hit[0] if hit and hit[0].y < 0.0 else surf.near((x, -.14, z))[0]
    zip_ = [front(0, z) for z in np.linspace(hem + .035, ct - .028, 30)]
    ribbon_on(P, surf, zip_, .013, .0025, 'Trim')
    ribbon_on(P, surf, [p + V((.016, 0, 0)) for p in zip_], .016, .0045, 'Jacket', (1, 0, .8))      # storm flap
    stitches_on(P, surf, [p + V((.027, 0, 0)) for p in zip_], 0.0, 'Jacket', acc)
    for sx in (1, -1):                                                                              # hand pockets
        pk = [front(sx * (.105 + .045 * t), 1.13 - .12 * t + (hem - .90) * .5) for t in np.linspace(0, 1, 7)]
        ribbon_on(P, surf, pk, .011, .003, 'Trim')
        stitches_on(P, surf, pk, 0.010, 'Jacket', acc)
    ck = [front(.085 + .012 * t, 1.385 - .095 * t) for t in np.linspace(0, 1, 6)]                   # chest pocket
    ribbon_on(P, surf, ck, .010, .003, 'Trim')
    for sx in (1, -1):                                                                              # cuff tabs
        suf = '_l' if sx > 0 else '_r'
        w_, e_ = RIG.h('hand' + suf), RIG.h('lowerarm' + suf)
        ax = (w_ - e_).normalized()
        c = w_ - ax * 0.055
        o = ax.cross(V((0, 0, 1))).normalized()
        patch_on(P, surf, c + o * sx * -.06, ax, ax.cross(o), .034, .05, .004, 'Trim', n=3)
    if sp.get('emblem'):
        for sx in (1, -1):
            suf = '_l' if sx > 0 else '_r'
            sh, e_ = RIG.h('upperarm' + suf), RIG.h('lowerarm' + suf)
            ax = (e_ - sh).normalized()
            c = sh.lerp(e_, .42) + V((sx * .09, -.02, 0))
            o = ax.cross(V((sx, 0, 0))).normalized()
            patch_on(P, surf, c, ax, o, .016, .052, .004, 'Emblem', n=3)
            patch_on(P, surf, c, ax, o, .052, .016, .0045, 'Emblem', n=3)
        patch_on(P, surf, front(-.095, 1.36) + V((0, -.02, 0)), (1, 0, 0), (0, 0, 1), .013, .042, .004, 'Emblem', n=3)
        patch_on(P, surf, front(-.095, 1.36) + V((0, -.02, 0)), (1, 0, 0), (0, 0, 1), .042, .013, .0045, 'Emblem', n=3)


def pants_details(P, surf, sp):
    for sx in (1, -1):
        suf = '_l' if sx > 0 else '_r'
        hp, kn = RIG.h('thigh' + suf), RIG.h('calf' + suf)
        c = hp.lerp(kn, .62) + V((sx * .13, -.05, 0))
        patch_on(P, surf, c, (0, 1, 0), (0, 0, 1), .13, .15, .0045, 'Pants', (0, 0, .85), n=4)       # cargo pocket
        patch_on(P, surf, c + V((0, 0, .07)), (0, 1, 0), (0, 0, 1), .14, .045, .0075, 'Pants', (0, 0, 1), n=4)   # flap
        seam = [hp.lerp(kn, t) + V((sx * .14, .0, 0)) for t in np.linspace(.1, 1.0, 10)] + \
               [kn.lerp(RIG.h('foot' + suf), t) + V((sx * .14, .01, 0)) for t in np.linspace(.1, .85, 8)]
        stitches_on(P, surf, seam, 0.0, 'Trim', (0, 0, 1))
        kp = [kn + V((.11 * cos(a) * 1.0, -.11 * sin(a), .035)) for a in np.linspace(.25, pi - .25, 8)]       # knee seam
        ribbon_on(P, surf, kp, .006, .002, 'Pants', (0, 0, .6))
    fly = [surf.near((0.004, -.16, z))[0] for z in np.linspace(.90, 1.02, 5)]
    ribbon_on(P, surf, fly, .012, .003, 'Pants', (0, 0, .7))


# =============================================================================================== textures, materials
TEX = OUT + '/Textures'
MATKEYS = ['Skin', 'Jacket', 'Pants', 'Trim', 'Headwear', 'Lens', 'Boot', 'Glove', 'Gear', 'Hair', 'Pack', 'Emblem']
# colour blocking: (bisect planes for a crisp edge, test on the rest-pose face centre -> accent colour)
BLOCKS = {
    None: ((), lambda c: False),
    'yoke': ((((0, 0, 1.385), (0, 0, 1)),), lambda c: c.z > 1.385),
    'band': ((((0, 0, 1.255), (0, 0, 1)), ((0, 0, 1.325), (0, 0, 1))), lambda c: 1.255 < c.z < 1.325 and abs(c.x) < 0.215),
    'sleeves': ((((0.205, 0, 0), (1, 0, 0)), ((-0.205, 0, 0), (1, 0, 0))), lambda c: abs(c.x) > 0.205),
    'lower': ((((0, 0, 1.11), (0, 0, 1)),), lambda c: c.z < 1.11 and abs(c.x) < 0.24)}


def save_png(name, rgb, srgb):
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False)
    if not srgb:
        im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = '%s/%s.png' % (TEX, name)
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


def to_normal(hgt, strength):
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * strength
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5


def make_textures():
    os.makedirs(TEX, exist_ok=True)
    n = 1024
    v, u = np.mgrid[0:n, 0:n] / n
    rng = np.random.default_rng(3)
    crk = sum(rng.uniform(.4, 1) * np.sin(2 * pi * (rng.integers(-3, 4) * u + rng.integers(3, 12) * v) + rng.uniform(0, 6)) for _ in range(16)) / 16
    crk = (1 - np.abs(crk) / np.abs(crk).max()) ** 2.5                      # creased crinkle, tile = 0.25 m
    weave = np.sin(2 * pi * 256 * u) * np.sin(2 * pi * 256 * v)
    rip = np.maximum(np.exp(-(((u * 40) % 1 - .5) / .06) ** 2), np.exp(-(((v * 40) % 1 - .5) / .06) ** 2))
    save_png('T_Ppl_Nylon_N', to_normal(weave * .12 + rip * .10 + crk * 3.6, 1.0), False)
    n = 512
    v, u = np.mgrid[0:n, 0:n] / n
    rng = np.random.default_rng(7)
    grain = sum(rng.uniform(.3, 1) * np.sin(2 * pi * (rng.integers(20, 90) * u + rng.integers(20, 90) * v) + rng.uniform(0, 6)) for _ in range(24)) / 24
    rib = np.abs(np.sin(pi * 28 * u)) ** .55
    vee = np.abs(((v * 44 + np.abs((u * 28) % 1 - .5) * 1.2) % 1) - .5) * 2
    save_png('T_Ppl_Knit_N', to_normal(rib * .9 + vee * .45 * rib + grain * .25, 3.0), False)
    # ---- face albedo: u = azimuth (0.5 = nose), v = height (see build_head)
    az = (u - .5) * 2 * pi
    dz = v * .25 - .21
    x = .088 * np.sin(az)
    frontm = np.clip(np.cos(az), 0, 1) ** .5
    g = lambda a, s_: np.exp(-(a / s_) ** 2)
    fine = sum(rng.uniform(.3, 1) * np.sin(2 * pi * (rng.integers(60, 200) * u + rng.integers(60, 200) * v) + rng.uniform(0, 6)) for _ in range(30)) / 30
    for tag, stub, lipc, lipk in (('M', .50, (.60, .33, .31), .75), ('F', 0.0, (.70, .40, .38), .6), ('B', 1.0, (.55, .32, .30), .6), ('G', 1.0, (.55, .34, .32), .5)):
        rgb = np.ones((n, n, 3)) * np.array([.80, .605, .51]) * (1 + .05 * grain[..., None] + .03 * fine[..., None])
        red = (.55 * (g(x - .046, .026) + g(x + .046, .026)) * g(dz + .028, .026) + .6 * g(x, .016) * g(dz + .038, .016)
               + .25 * g(x, .03) * g(dz + .10, .02)) * frontm
        rgb += (np.array([.80, .40, .36]) - rgb) * np.clip(red, 0, 1)[..., None] * .55
        rgb *= (1 - .22 * (g(x - .032, .020) + g(x + .032, .020)) * g(dz, .012) * frontm)[..., None]
        lips = np.clip((g(dz + .0605, .0050) + g(dz + .0728, .0058)) * g(x, .024) * 1.3, 0, 1) * frontm
        if stub:
            hair = sstep_np((-.040 - dz) / .018) * (1 - sstep_np((np.abs(az) - 1.7) / .35)) * (1 - sstep_np((-.128 - dz) / .03))
            if tag in 'BG':
                hair = np.maximum(hair, sstep_np((-.012 - dz) / .02) * sstep_np((np.abs(x) - .045) / .015) * (np.abs(az) < 1.9))
            hair *= (1 - lips * .9) * (.75 + .5 * np.abs(fine) / np.abs(fine).max())
            rgb += (np.array([.33, .33, .34] if tag == 'G' else [.17, .13, .11]) - rgb) * np.clip(hair * stub * (.62 if tag == 'M' else .95), 0, .96)[..., None]
        rgb += (np.array(lipc) - rgb) * (lips * lipk)[..., None]
        rgb *= (1 - .45 * g(dz + .0664, .0016) * g(x, .025) * frontm)[..., None]
        rgb *= (1 - .3 * (g(x - .0085, .0036) + g(x + .0085, .0036)) * g(dz + .0500, .0024) * frontm)[..., None]
        brow = (g(x - .033, .019) + g(x + .033, .019)) * g(dz - .0185, .0042) * frontm
        rgb += (np.array([.55, .55, .55] if tag == 'G' else [.13, .09, .07]) - rgb) * np.clip(brow, 0, .85)[..., None]
        save_png('T_Ppl_Face_' + tag, rgb, True)


FOLD_LAYERS = (((7, 7, 30), 0, .45), ((4, 4, 12), 30, 1.0), ((10, 10, 40), -15, .12))


def fold_bump(nt, b, layers, dist, arms):
    """Wrinkle height from stretched ridged noise in rest-pose space (rings round the limbs), fed to a Bump node.
    It is only an authoring source: bake_normal() turns it into the per-person normal map."""
    N, L = nt.nodes.new, nt.links.new

    def math(op, a, bv):
        m = N('ShaderNodeMath')
        m.operation = op
        for i, x in enumerate((a, bv)):
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                L(x, m.inputs[i])
        return m.outputs[0]
    vec = N('ShaderNodeTexCoord').outputs['Object']
    if arms:
        sep = N('ShaderNodeSeparateXYZ')
        L(vec, sep.inputs[0])
        ax = (RIG.h('hand_l') - RIG.h('upperarm_l')).normalized()
        absx = math('ABSOLUTE', sep.outputs[0], 0)
        pa = N('ShaderNodeCombineXYZ')
        L(absx, pa.inputs[0]), L(sep.outputs[1], pa.inputs[1]), L(sep.outputs[2], pa.inputs[2])
        outs = []
        for d in (ax, V((ax.z, 0, -ax.x))):
            dot = N('ShaderNodeVectorMath')
            dot.operation = 'DOT_PRODUCT'
            dot.inputs[1].default_value = d
            L(pa.outputs[0], dot.inputs[0])
            outs.append(dot.outputs['Value'])
        arm = N('ShaderNodeCombineXYZ')
        L(outs[1], arm.inputs[0]), L(sep.outputs[1], arm.inputs[1]), L(outs[0], arm.inputs[2])
        mask = N('ShaderNodeMapRange')
        mask.inputs['From Min'].default_value, mask.inputs['From Max'].default_value = .215, .265
        L(absx, mask.inputs['Value'])
    def height(vec):
      h = None
      for scale, rot, amp in layers:
          vr = N('ShaderNodeVectorRotate')
          vr.rotation_type = 'Y_AXIS'
          vr.inputs['Angle'].default_value = radians(rot)
          L(vec, vr.inputs['Vector'])
          mp = N('ShaderNodeMapping')
          mp.inputs['Scale'].default_value = scale
          L(vr.outputs[0], mp.inputs['Vector'])
          nz = N('ShaderNodeTexNoise')
          nz.inputs['Scale'].default_value = 1
          nz.inputs['Detail'].default_value = 2
          nz.inputs['Distortion'].default_value = .7
          L(mp.outputs[0], nz.inputs['Vector'])
          ridge = math('MULTIPLY', math('POWER', math('MULTIPLY', math('PINGPONG', nz.outputs[0], .5), 2), 3), amp)
          h = ridge if h is None else math('ADD', h, ridge)
      return h
    h = height(vec)
    if arms:                                           # blend heights, not coordinates: blended coordinates squeeze the noise into pebbles
        ha = height(arm.outputs[0])
        h = math('ADD', math('MULTIPLY', h, math('SUBTRACT', 1, mask.outputs[0])), math('MULTIPLY', ha, mask.outputs[0]))
    bp = N('ShaderNodeBump')
    bp.inputs['Distance'].default_value = dist
    L(h, bp.inputs['Height'])
    L(bp.outputs['Normal'], b.inputs['Normal'])


def bake_normal(ob, key, px=2048):
    """Per-person tangent-space normal map (folds, knit, hair streaks) on a second, non-overlapping UV layer 'Bake'."""
    me = ob.data
    me.uv_layers.new(name='Bake')
    me.uv_layers.active = me.uv_layers['Bake']
    select(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(86), island_margin=0.003)   # few large islands: tiny ones speckle the bake
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('T_Ppl_%s_N' % key, px, px, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    nodes = []
    for m in me.materials:
        t = m.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = img
        m.node_tree.nodes.active = t
        nodes.append((m.node_tree, t))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 2
    sc.render.bake.margin = 8
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    img.filepath_raw = '%s/T_Ppl_%s_N.png' % (TEX, key)
    img.file_format = 'PNG'
    img.save()
    for nt, t in nodes:                                   # the preview now shows exactly what the engine gets
        uvn = nt.nodes.new('ShaderNodeUVMap')
        uvn.uv_map = 'Bake'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.uv_map = 'Bake'
        nt.links.new(uvn.outputs['UV'], t.inputs['Vector'])
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], nt.nodes['Principled BSDF'].inputs['Normal'])
    me.uv_layers.active = me.uv_layers['UVMap']


def get_weights(ob):
    names = [g.name for g in ob.vertex_groups]
    W = np.zeros((len(ob.data.vertices), len(names)), np.float32)
    for v in ob.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    return names, W


def make_mats(pfx, sp, matkeys):
    """Blender preview materials. Slot names are generic (M_Ppl_*) at export; colours go to people.json."""
    out = {}
    C = sp['col']
    for key in matkeys:
        m = bpy.data.materials.new('%s__M_Ppl_%s' % (pfx, key))
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']

        def tex(name, srgb, scale):
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load('%s/%s.png' % (TEX, name), check_existing=True)
            if not srgb:
                t.image.colorspace_settings.name = 'Non-Color'
            if scale != 1:
                mp = nt.nodes.new('ShaderNodeMapping')
                mp.inputs['Scale'].default_value = (scale, scale, scale)
                nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['UV'], mp.inputs['Vector'])
                nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
            return t

        def bump(name, scale, strength):
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nm.inputs['Strength'].default_value = strength
            nt.links.new(tex(name, False, scale).outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        rgb = C.get(key, (.02, .02, .022))
        b.inputs['Base Color'].default_value = tuple(rgb) + (1,)
        rough, sheen, coat, metal = {'Skin': (.5, 0, 0, 0), 'Jacket': (.55, .12, 0, 0), 'Pants': (.68, .12, 0, 0), 'Trim': (.5, 0, 0, 0),
                                     'Headwear': (.32, 0, .4, 0), 'Lens': (.07, 0, 1, 1), 'Boot': (.33, 0, .3, 0), 'Glove': (.6, .1, 0, 0),
                                     'Gear': (.3, 0, .6, 0), 'Hair': (.45, .2, 0, 0), 'Pack': (.7, .3, 0, 0), 'Emblem': (.6, 0, 0, 0)}[key]
        if key == 'Headwear' and sp['headwear'] == 'beanie':
            rough, coat, sheen = .92, 0, .6
            bump('T_Ppl_Knit_N', 5, 1.6)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Metallic'].default_value = metal
        if key in ('Jacket', 'Pants', 'Pack'):
            fold_bump(nt, b, FOLD_LAYERS, .0025 if (sp.get('puffer') and key == 'Jacket') else .007, key != 'Pants')
            at = nt.nodes.new('ShaderNodeAttribute')
            at.attribute_name = 'JacketMask'
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(at.outputs['Color'], sep.inputs['Color'])
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.inputs['A'].default_value = tuple(rgb) + (1,)
            mix.inputs['B'].default_value = tuple(C.get('Accent', rgb)) + (1,)
            nt.links.new(sep.outputs['Green'], mix.inputs['Factor'])
            shade = nt.nodes.new('ShaderNodeMix')
            shade.data_type = 'RGBA'
            shade.blend_type = 'MULTIPLY'
            shade.inputs['Factor'].default_value = 1
            ramp = nt.nodes.new('ShaderNodeMapRange')
            ramp.inputs['To Min'].default_value = .50
            nt.links.new(sep.outputs['Blue'], ramp.inputs['Value'])
            nt.links.new(mix.outputs['Result'], shade.inputs['A'])
            nt.links.new(ramp.outputs['Result'], shade.inputs['B'])
            nt.links.new(shade.outputs['Result'], b.inputs['Base Color'])
        if key == 'Hair':
            fold_bump(nt, b, (((90, 90, 4), 0, 1.0),), .0012, False)
        if key == 'Skin':
            t = tex('T_Ppl_Face_' + sp['face_tex'], True, 1)
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1
            mix.inputs['B'].default_value = tuple(C['SkinTint']) + (1,)
            nt.links.new(t.outputs['Color'], mix.inputs['A'])
            nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
            b.inputs['Subsurface Weight'].default_value = .15
            b.inputs['Subsurface Radius'].default_value = (.012, .006, .004)
        out[key] = m
    return out


def world_uv(ob, tile=0.5):
    """Smart-project UVs rescaled so one UV unit is `tile` metres (tileable fabric normals)."""
    me = ob.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    select(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=0.002, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    n = len(me.loops)
    uv = np.zeros(n * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    co = co_of(me)
    a3 = auv = 0.0
    for pl in me.polygons:
        li = list(pl.loop_indices)
        vi = list(pl.vertices)
        for k in range(1, len(li) - 1):
            a3 += np.linalg.norm(np.cross(co[vi[k]] - co[vi[0]], co[vi[k + 1]] - co[vi[0]])) * .5
            e1, e2 = uv[li[k]] - uv[li[0]], uv[li[k + 1]] - uv[li[0]]
            auv += abs(e1[0] * e2[1] - e1[1] * e2[0]) * .5
    uv *= sqrt(a3 / max(auv, 1e-12)) / tile
    me.uv_layers[0].data.foreach_set('uv', uv.ravel())


# =============================================================================================== people
FACE_M = dict(nose=1.0, jaw=1.0, lips=1.0, brow=1.0, cheek=1.0, chin=1.0)
FACE_F = dict(nose=.84, jaw=.91, lips=1.18, brow=.15, cheek=1.2, chin=.78)
FACE_T = dict(nose=.86, jaw=.93, lips=1.05, brow=.4, cheek=1.2, chin=.85)
FACE_C = dict(nose=.68, jaw=.95, lips=1.0, brow=0, cheek=1.7, chin=.68)
DEF = dict(scale=1.0, arm_g=.87, leg_g=.95, torso_g=.97, jacket_thick=.018, pants_thick=.014, bag=1.15, hem=.885, tail=1.0,
           fit_chest=1.04, fit_hem=1.09, waist=0.0, collar=.022, hood=True, fold=.016, seed=1.0, glove=.0035, block=None,
           headwear='helmet', eyewear='goggles', gear='ski', poles=True, face=FACE_M, head_scale=1.0, face_tex='M')
BLK, WHT = (.022, .022, .025), (.82, .82, .80)
PEOPLE = {
    'A_ManCarver': dict(seed=1.3, block='yoke', col=dict(Jacket=(.60, .045, .03), Accent=BLK, Pants=(.03, .03, .035), Headwear=(.03, .03, .03),
                        Lens=(.9, .42, .05), Boot=(.12, .12, .13), Gear=(.45, .75, .05), SkinTint=(1, 1, 1), Hair=(.1, .07, .05))),
    'B_WomanSkier': dict(shoulder=.90, hip=1.10, scale=.93, arm_g=.80, leg_g=.90, torso_g=.89, hem=.845, waist=.06, fit_hem=1.11, seed=2.7, block='band', face=FACE_F,
                         face_tex='F', hair_style='ponytail', hood=False, collar=.03,
                         col=dict(Jacket=(.015, .33, .38), Accent=WHT, Pants=(.50, .51, .54), Headwear=(.85, .85, .83), Lens=(.25, .45, .95),
                                  Boot=(.8, .8, .8), Gear=(.85, .2, .45), SkinTint=(.98, .95, .93), Hair=(.55, .40, .18))),
    'C_ManTourer': dict(seed=4.1, block='sleeves', pack=True, gaiter='chin', torso_g=1.02,
                        col=dict(Jacket=(.03, .07, .20), Accent=(.72, .22, .02), Pants=(.50, .34, .04), Headwear=(.30, .31, .33), Lens=(.75, .78, .82),
                                 Boot=(.75, .25, .03), Gear=(.9, .9, .9), Pack=(.62, .17, .02), SkinTint=(.62, .52, .46), Hair=(.03, .03, .03))),
    'D_WomanBoarder': dict(shoulder=.90, hip=1.10, scale=.92, arm_g=.82, leg_g=.92, torso_g=.90, jacket_thick=.022, pants_thick=.018, bag=1.22, hem=.80, fit_hem=1.05,
                           fold=.018, seed=5.9, block='band', headwear='beanie', pom=True, gear='board', poles=False, face=FACE_F, face_tex='F',
                           hair_style='long',
                           col=dict(Jacket=(.17, .20, .08), Accent=(.55, .47, .33), Pants=(.52, .44, .32), Headwear=(.45, .12, .05), Lens=(.95, .6, .25),
                                    Boot=(.05, .05, .05), Gear=(.75, .55, .1), SkinTint=(.50, .38, .31), Hair=(.03, .02, .015))),
    'E_TeenSkier': dict(shoulder=.95, scale=.88, arm_g=.85, leg_g=.90, torso_g=.92, head_scale=1.05, bag=1.18, pants_thick=.016, seed=7.2, block='yoke',
                        face=FACE_T, face_tex='F',
                        col=dict(Jacket=(.80, .55, .02), Accent=BLK, Pants=(.03, .03, .035), Headwear=(.04, .16, .55), Lens=(.2, .8, .35),
                                 Boot=(.9, .9, .9), Gear=(.05, .35, .8), SkinTint=(1, .97, .94), Hair=(.3, .2, .1))),
    'F_Child': dict(shoulder=.92, scale=.66, arm_g=1.0, leg_g=1.02, torso_g=1.05, head_scale=1.24, jacket_thick=.026, puffer=.066, bag=1.2, pants_thick=.018,
                    seed=8.8, poles=False, gaiter='chin', face=FACE_C, face_tex='F', hair_style='braids', hood=False, fold=.008,
                    col=dict(Jacket=(.72, .10, .28), Accent=WHT, Pants=(.04, .16, .50), Headwear=(.85, .35, .55), Lens=(.6, .3, .9),
                             Boot=(.85, .85, .9), Gear=(.9, .75, .05), SkinTint=(1, .96, .94), Hair=(.6, .45, .2))),
    'G_Instructor': dict(seed=10.4, block='lower', emblem=True, torso_g=1.0,
                         col=dict(Jacket=(.66, .025, .02), Accent=BLK, Pants=(.03, .03, .035), Headwear=(.6, .03, .03), Lens=(.8, .82, .85),
                                  Boot=(.05, .05, .05), Gear=(.7, .05, .05), Emblem=(.9, .9, .9), SkinTint=(.93, .84, .78), Hair=(.2, .14, .1))),
    'H_ManWalker': dict(scale=1.02, torso_g=1.06, arm_g=.97, seed=12.6, headwear='beanie', eyewear='sunglasses', face_tex='B',
                        face=dict(FACE_M, chin=1.5, jaw=1.06), block='sleeves',
                        col=dict(Jacket=(.05, .19, .09), Accent=(.03, .09, .05), Pants=(.09, .09, .10), Headwear=(.10, .10, .11), Lens=(.15, .15, .18),
                                 Boot=(.3, .3, .32), Gear=(.1, .2, .7), SkinTint=(.97, .88, .82), Hair=(.2, .13, .08))),
    'I_WomanWalker': dict(shoulder=.90, hip=1.11, scale=.94, arm_g=.80, leg_g=.90, torso_g=.89, jacket_thick=.026, puffer=.070, hem=.765, waist=.07, fit_hem=1.14,
                          bag=1.0, seed=14.2, headwear='beanie', pom='fur', eyewear='sunglasses', face=FACE_F, face_tex='F', hair_style='long',
                          hood=False, fold=.008, collar=.03,
                          col=dict(Jacket=(.24, .04, .18), Accent=BLK, Pants=(.03, .03, .035), Headwear=(.78, .74, .65), Lens=(.3, .2, .1),
                                   Boot=(.75, .75, .75), Gear=(.9, .9, .9), SkinTint=(1, .95, .92), Hair=(.32, .12, .05))),
    'J_TeenChairRider': dict(shoulder=.92, hip=1.06, scale=.86, arm_g=.84, leg_g=.88, torso_g=.90, head_scale=1.04, seed=16.5, block='yoke', face=FACE_T, face_tex='F',
                             hair_style='braids', waist=.03,
                             col=dict(Jacket=(.20, .45, .78), Accent=WHT, Pants=(.03, .05, .16), Headwear=(.55, .45, .75), Lens=(.95, .55, .7),
                                      Boot=(.85, .85, .85), Gear=(.5, .2, .7), SkinTint=(.78, .64, .55), Hair=(.12, .07, .04))),
    'K_OlderMan': dict(scale=.98, torso_g=1.07, arm_g=.90, leg_g=.97, fit_hem=1.14, seed=18.3, block='band', headwear='beanie', eyewear='sunglasses',
                       face_tex='G', face=dict(FACE_M, nose=1.12, chin=1.3, cheek=.85), hood=False, collar=.03,
                       col=dict(Jacket=(.05, .10, .30), Accent=(.75, .72, .62), Pants=(.20, .20, .21), Headwear=(.04, .06, .14), Lens=(.2, .16, .1),
                                Boot=(.10, .10, .11), Gear=(.75, .1, .05), SkinTint=(1, .90, .86), Hair=(.6, .6, .6))),
    'L_WomanInstructor': dict(shoulder=.90, hip=1.10, scale=.95, arm_g=.80, leg_g=.90, torso_g=.89, waist=.05, fit_hem=1.12, seed=20.9, block='lower',
                              emblem=True, face=FACE_F, face_tex='F', hair_style='ponytail',
                              col=dict(Jacket=(.66, .025, .02), Accent=BLK, Pants=(.03, .03, .035), Headwear=(.6, .03, .03), Lens=(.85, .5, .2),
                                       Boot=(.8, .8, .8), Gear=(.8, .8, .8), Emblem=(.9, .9, .9), SkinTint=(.96, .88, .82), Hair=(.10, .06, .04))),
    'M_StockyBoarder': dict(scale=.97, torso_g=1.15, arm_g=1.0, leg_g=1.06, jacket_thick=.024, pants_thick=.020, bag=1.30, hem=.82, fit_hem=1.12,
                            fold=.019, seed=23.4, block='sleeves', gear='board', poles=False, gaiter='chin',
                            col=dict(Jacket=(.42, .30, .05), Accent=(.05, .05, .055), Pants=(.06, .09, .07), Headwear=(.05, .05, .05),
                                     Lens=(.3, .9, .6), Boot=(.06, .06, .06), Gear=(.1, .1, .12), SkinTint=(.95, .85, .78), Hair=(.1, .07, .05))),
    'N_Boy': dict(shoulder=.92, scale=.74, arm_g=.96, leg_g=1.0, torso_g=1.02, head_scale=1.18, seed=25.7, block='yoke', face=FACE_C, face_tex='F',
                  fold=.012,
                  col=dict(Jacket=(.08, .40, .10), Accent=(.75, .25, .02), Pants=(.03, .03, .035), Headwear=(.75, .25, .02), Lens=(.2, .5, .9),
                           Boot=(.2, .2, .22), Gear=(.1, .5, .8), SkinTint=(1, .93, .88), Hair=(.2, .13, .08)))}


def build_person(rig, base, key, sp):
    sp = dict(DEF, **sp)
    log('build', key)
    bco = base.shaped(sp)
    bn = base.normals(bco)
    P = Parts()
    for s in (1, -1):
        build_boot(P, rig, s, sp)
        if sp['gear'] == 'ski':
            build_ski(P, rig, s, sp)
        if sp['poles']:
            build_pole(P, rig, s, sp)
    if sp['gear'] == 'board':
        build_board(P, rig, sp)
    i0 = len(P.v)
    build_head(P, sp)
    off = build_headwear(P, sp)
    build_eyewear(P, sp, off)
    build_hair(P, sp)
    if sp.get('gaiter'):
        build_gaiter(P, sp)
    P.scale_from(i0, (0, 0, 1.595), sp['head_scale'])
    part_tris = sum(len(f) - 2 for f in P.f)
    left = 19500 - part_tris - 1750 - (1700 if sp.get('pack') else 1250)
    sp['jacket_tris'] = int(min(6600, left * .63))
    sp['pants_tris'] = int(min(3900, left * .37))
    jacket, Wj = make_jacket(base, bco, bn, sp, key + '_jacket')
    Wj = set_weights(jacket, base.names, Wj)
    pants, Wp = make_pants(base, bco, bn, sp, key + '_pants')
    Wp = set_weights(pants, base.names, Wp)
    gloves = make_gloves(base, bco, bn, sp, key + '_gloves')
    gn, gW = get_weights(gloves)
    gs = Surf(gloves, gW, gn)
    for suf in ('_l', '_r'):
        e, w = rig.h('lowerarm' + suf), rig.h('hand' + suf)
        ax = (w - e).normalized()
        e1 = ax.orthogonal().normalized()
        e2 = ax.cross(e1)
        for back, wd in ((0.015, .016), (0.062, .009)):            # wrist strap and cuff draw-cord
            ribbon_on(P, gs, [w - ax * back + (e1 * cos(a) + e2 * sin(a)) * 0.10 for a in np.linspace(0, 2 * pi, 15)], wd, .0025, 'Trim')
    sj, spn = Surf(jacket, Wj, base.names), Surf(pants, Wp, base.names)
    jacket_details(P, sj, sp)
    pants_details(P, spn, sp)
    if sp.get('pack'):
        build_pack(P, sj, sp)
    used = [k for k in MATKEYS if k in set(P.m) | {'Jacket', 'Pants', 'Glove'}]
    mats = make_mats(key, sp, used)
    parts = P.obj(key + '_parts', used)
    for ob, mk, r in ((jacket, 'Jacket', 1.0), (pants, 'Pants', 0.0), (gloves, 'Glove', 0.0)):
        me = ob.data
        n = len(me.vertices)
        cav = np.ones(n)
        if 'cav' in me.attributes:
            me.attributes['cav'].data.foreach_get('value', cav)
            me.attributes.remove(me.attributes['cav'])
        pc = me.color_attributes.new('pc', 'FLOAT_COLOR', 'POINT')
        pc.data.foreach_set('color', np.stack([np.full(n, r), np.zeros(n), cav, np.ones(n)], 1).ravel())
        me.materials.append(mats[mk])
    for k in used:
        parts.data.materials.append(mats[k])
    for ob in (jacket, pants, gloves, parts):
        world_uv(ob)
    uvd = parts.data.uv_layers[0].data
    for lp in parts.data.loops:
        if lp.vertex_index in P.uv:
            uvd[lp.index].uv = P.uv[lp.vertex_index]
    select(jacket, pants, gloves, parts)
    bpy.ops.object.join()
    ob = jacket
    ob.name = ob.data.name = 'SK_Ppl_' + key
    finalize(ob, rig, sp)
    bake_normal(ob, key)
    ob['ppl_scale'] = sp['scale']
    ob['ppl_key'] = key
    return ob, sp


def normalize_weights(ob, keep=4):
    names = [g.name for g in ob.vertex_groups]
    n = len(ob.data.vertices)
    W = np.zeros((n, len(names)), np.float32)
    for v in ob.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    set_weights(ob, names, W, keep)


def finalize(ob, rig, sp):
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    normalize_weights(ob)
    pc = np.zeros(len(me.vertices) * 4)
    me.color_attributes['pc'].data.foreach_get('color', pc)
    pc = pc.reshape(-1, 4)
    test = BLOCKS[sp['block']][1]
    jm = [i for i, m in enumerate(me.materials) if m.name.endswith('Jacket')][0]
    col = np.zeros((len(me.loops), 4))
    for pl in me.polygons:
        acc = pl.material_index == jm and test(pl.center)
        for li, vi in zip(pl.loop_indices, pl.vertices):
            c = pc[vi]
            col[li] = (c[0], max(c[1], 1.0 if (acc and c[0] > .5) else 0.0), c[2], 1)
    me.color_attributes.remove(me.color_attributes['pc'])
    jmk = me.color_attributes.new('JacketMask', 'BYTE_COLOR', 'CORNER')
    jmk.data.foreach_set('color', col.ravel())
    me.shade_smooth()
    me.set_sharp_from_angle(angle=radians(48))
    ob.parent = rig.arm
    for m in list(ob.modifiers):
        ob.modifiers.remove(m)
    ob.modifiers.new('Armature', 'ARMATURE').object = rig.arm


def export_fbx(path, arm, ob=None, anim=False):
    renamed = []
    if ob:
        for m in ob.data.materials:
            renamed.append((m, m.name))
            m.name = m.name.split('__')[-1]
    select(*([arm, ob] if ob else [arm]))
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, add_leaf_bones=False, bake_anim=anim,
                             bake_anim_use_all_actions=False, bake_anim_use_nla_strips=False, bake_anim_simplify_factor=0,
                             bake_anim_use_all_bones=True, bake_anim_force_startend_keying=True, use_armature_deform_only=False,
                             mesh_smooth_type='EDGE', axis_forward='-Y', axis_up='Z', path_mode='RELATIVE')
    for m, n in renamed:
        m.name = n


def lin2hex(c):
    f = lambda x: int(round(255 * (12.92 * x if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055)))
    return '#%02X%02X%02X' % tuple(f(x) for x in c)


def mode_build():
    global RIG
    bpy.ops.wm.read_factory_settings(use_empty=True)
    RIG = rig = Rig()
    base = Base(rig)
    os.makedirs(OUT + '/Source', exist_ok=True)
    make_textures()
    info = {}
    if os.path.exists(OUT + '/people.json'):
        info = json.load(open(OUT + '/people.json'))
    for key in OPT.get('people', ','.join(PEOPLE)).split(','):
        key = next(k for k in PEOPLE if k.startswith(key))
        ob, sp = build_person(rig, base, key, PEOPLE[key])
        lod = ob.copy()
        lod.data = ob.data.copy()
        bpy.context.scene.collection.objects.link(lod)
        lod.name = ob.name + '_LOD1'
        t0 = tri_count(ob)
        for m in list(lod.modifiers):
            lod.modifiers.remove(m)
        decimate(lod, int(t0 * .25))
        normalize_weights(lod)
        lod.modifiers.new('Armature', 'ARMATURE').object = rig.arm
        if 'nofbx' not in ARGS:
            export_fbx('%s/%s.fbx' % (OUT, ob.name), rig.arm, ob)
            export_fbx('%s/%s.fbx' % (OUT, lod.name), rig.arm, lod)
        info[key] = dict(fbx=ob.name + '.fbx', lod1=lod.name + '.fbx', component_scale=sp['scale'], tris_lod0=t0, tris_lod1=tri_count(lod),
                         height_m=round(1.83 * sp['scale'], 2), headwear=sp['headwear'], eyewear=sp['eyewear'], gear=sp['gear'], poles=sp['poles'],
                         face_texture='T_Ppl_Face_%s.png' % sp['face_tex'], normal_map='T_Ppl_%s_N.png' % key, normal_map_uv=1, materials=[m.name.split('__')[-1] for m in ob.data.materials],
                         colours_srgb={k: lin2hex(v) for k, v in sp['col'].items()})
        log('built %s tris %d lod1 %d mats %d' % (key, t0, tri_count(lod), len(ob.data.materials)))
        lod.hide_render = True
    rig.body.hide_render = True
    json.dump(info, open(OUT + '/people.json', 'w'), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    log('saved', BLEND)


def open_people():
    global RIG
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    RIG = Rig(arm=bpy.data.objects['root'])
    for o in list(bpy.data.objects):
        if o.type in ('LIGHT', 'CAMERA') or o.name == 'Snow':
            bpy.data.objects.remove(o)
    people = {o['ppl_key']: o for o in bpy.data.objects if 'ppl_key' in o.keys() and not o.name.endswith('_LOD1')}
    for o in bpy.data.objects:
        o.hide_render = True
    return RIG, people


def mode_sheets():
    rig, people = open_people()
    cam = setup_render()
    os.makedirs(OUT + '/previews', exist_ok=True)
    want = OPT.get('people', 'A').split(',')
    for key, ob in people.items():
        if not any(key.startswith(w) for w in want):
            continue
        ob.hide_render = False
        for clip in OPT.get('clips', 'CarveLeft').split(','):
            for view in OPT.get('views', '34').split(','):
                az = {'34': 28, 'side': 88, 'front': 0, 'back': 150}[view]
                sheet(rig, [ob], clip, '%s/previews/%s_%s_%s' % (OUT, clip, key[0], view), cam, az=az, scale=ob['ppl_scale'],
                      lift=0.55 if clip == 'ChairliftSeated' else 0.0)   # the chair clip hangs the legs below the seat reference
        ob.hide_render = True


SHOT_POSE = {'A': ('CarveLeft', .55), 'B': ('CarveRight', .5), 'C': ('Tuck', .2), 'D': ('SnowboardRide', .2), 'E': ('Snowplough', .3),
             'F': ('Snowplough', .7), 'G': ('Idle', .1), 'H': ('WalkCarrySkis', .15), 'I': ('IdleBoots', .4), 'J': ('ChairliftSeated', .3),
             'K': ('Idle', .6), 'L': ('Snowplough', .1), 'M': ('SnowboardRide', .6), 'N': ('CarveRight', .5)}


def mode_shots():
    """Still renders: the line-up (two rows of five) and one close portrait per person, each in a clip pose."""
    rig, people = open_people()
    cam = setup_render(960, 540, 40)
    os.makedirs(OUT + '/previews', exist_ok=True)
    want = OPT.get('people', ','.join(k[0] for k in people)).split(',')
    kinds = OPT.get('shots', 'lineup,close')
    snaps = []
    keys = sorted(people)
    for i, key in enumerate(keys):
        ob = people[key]
        ob.hide_render = False
        clip, t = SHOT_POSE[key[0]] if 'rest' not in ARGS else ('Idle', .1)
        apply_pose(rig, solve(rig, CLIPS[clip][0](t)))
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ob.hide_render = True
        o = bpy.data.objects.new('snap_' + key, me)
        sc = ob['ppl_scale']
        o.matrix_world = T(((i % 5 - 2) * 1.5, 0, 0)) @ Matrix.Scale(sc, 4)
        bpy.context.scene.collection.objects.link(o)
        snaps.append((key, o, sc))
    if 'lineup' in kinds:
        for name, grp in [('lineup_%d' % (j // 5 + 1), snaps[j:j + 5]) for j in range(0, len(snaps), 5)]:
            for _, o, _ in snaps:
                o.hide_render = o not in [g[1] for g in grp]
            aim(cam, 16, 7, (0, 0, 0.98), 7.6)
            bpy.context.scene.render.filepath = '%s/previews/%s.png' % (OUT, name)
            bpy.ops.render.render(write_still=True)
    for key, o, sc in snaps:
        if key[0] not in want or 'full' not in kinds:
            continue
        for other in snaps:
            other[1].hide_render = other[1] is not o
        for tag, az in (('f', 20), ('b', 160)):
            aim(cam, az, 6, (o.matrix_world.translation.x, 0, 0.92 * sc), 3.6 * sc)
            bpy.context.scene.render.filepath = '%s/previews/full_%s_%s.png' % (OUT, key, tag)
            bpy.ops.render.render(write_still=True)
    if 'close' in kinds:
        for key, o, sc in snaps:
            if key[0] not in want:
                continue
            for other in snaps:
                other[1].hide_render = other[1] is not o
            vs = [o.matrix_world @ v.co for v in o.data.vertices]
            top = max(p.z for p in vs)
            hi = [p for p in vs if p.z > top - 0.28 * sc]
            c = sum(hi, V()) / len(hi)
            aim(cam, 22, 5, (c.x, c.y, top - 0.36 * sc), 1.5 * sc)
            bpy.context.scene.render.filepath = '%s/previews/close_%s.png' % (OUT, key)
            bpy.ops.render.render(write_still=True)


ANIMS = OUT + '/Anims'


def mode_anims():
    """One armature-only FBX per clip: 30 fps, in place, frame N == frame 0 for the loops."""
    rig, _ = open_people()
    os.makedirs(ANIMS, exist_ok=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    arm = rig.arm
    arm.animation_data_create()
    for clip in OPT.get('clips', ','.join(CLIPS)).split(','):
        fn, n, loop = CLIPS[clip]
        act = bpy.data.actions.new('A_Ppl_' + clip)
        arm.animation_data.action = act
        prev = {}
        for f in range(n + 1):
            apply_pose(rig, solve(rig, fn(0.0 if (loop and f == n) else f / n)))
            for b in rig.order:
                pb = arm.pose.bones[b]
                qn = pb.rotation_quaternion.copy()
                if b in prev and prev[b].dot(qn) < 0:          # keep the shortest arc between neighbouring keys
                    qn.negate()
                    pb.rotation_quaternion = qn
                prev[b] = qn
                pb.keyframe_insert('location', frame=f)
                pb.keyframe_insert('rotation_quaternion', frame=f)
        sc.frame_start, sc.frame_end = 0, n
        export_fbx('%s/A_Ppl_%s.fbx' % (ANIMS, clip), arm, anim=True)
        log('anim %s frames 0..%d loop %s' % (clip, n, loop))


def mode_verify():
    """FBX round trip: bone names and hierarchy against the Manny source, skin weights, tri counts, loop closure."""
    import glob

    def fresh():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS

    def load(path):
        fresh()
        bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        mesh = next((o for o in bpy.data.objects if o.type == 'MESH'), None)
        bpy.context.view_layer.update()
        return arm, mesh

    def skel(arm):
        return {b.name: (b.parent.name if b.parent else None, tuple(arm.matrix_world @ b.head_local)) for b in arm.data.bones}
    ref = skel(load(SRC_FBX)[0])
    res, ok = {'bones_in_source': len(ref)}, True
    for path in sorted(glob.glob(OUT + '/SK_Ppl_*.fbx')):
        arm, mesh = load(path)
        sk = skel(arm)
        me = mesh.data
        names = [g.name for g in mesh.vertex_groups]
        sums = np.array([sum(g.weight for g in v.groups) for v in me.vertices])
        infl = max(sum(1 for g in v.groups if g.weight > 0) for v in me.vertices)
        r = dict(bones=len(sk), names_match={k: v[0] for k, v in sk.items()} == {k: v[0] for k, v in ref.items()},
                 rest_offset_max=round(max((V(sk[k][1]) - V(ref[k][1])).length for k in ref if k in sk), 5),
                 groups_not_bones=[n for n in names if n not in sk], tris=sum(len(pl.vertices) - 2 for pl in me.polygons),
                 weight_sum_min=round(float(sums.min()), 5), weight_sum_max=round(float(sums.max()), 5), max_influences=infl,
                 materials=[m.name for m in me.materials], jacket_mask=any(a.name == 'JacketMask' for a in me.color_attributes),
                 uv=len(me.uv_layers))
        good = r['names_match'] and not r['groups_not_bones'] and abs(r['weight_sum_min'] - 1) < 1e-3 and abs(r['weight_sum_max'] - 1) < 1e-3 \
            and r['rest_offset_max'] < 1e-3 and r['jacket_mask'] and r['tris'] <= 20000
        ok &= good
        res[os.path.basename(path)] = r
        log('verify %s %s tris %d bones %d wsum %.4f..%.4f infl %d restoff %.5f' % ('OK ' if good else 'BAD', os.path.basename(path), r['tris'],
            r['bones'], r['weight_sum_min'], r['weight_sum_max'], infl, r['rest_offset_max']))
    for path in sorted(glob.glob(ANIMS + '/A_Ppl_*.fbx')):
        arm, _ = load(path)
        sk = skel(arm)
        act = arm.animation_data.action
        f0, f1 = (int(round(x)) for x in act.frame_range)
        clip = os.path.basename(path)[6:-4]
        mats = []
        for f in (f0, f1):
            bpy.context.scene.frame_set(f)
            mats.append({pb.name: pb.matrix.copy() for pb in arm.pose.bones})
        gap = max(abs(mats[0][b][i][j] - mats[1][b][i][j]) for b in mats[0] for i in range(3) for j in range(4))
        moved = 0.0
        for f in range(f0, f1, 3):
            bpy.context.scene.frame_set(f)
            moved = max(moved, max((arm.pose.bones[b].matrix.translation - mats[0][b].translation).length for b in mats[0]))
        loop = CLIPS[clip][2]
        r = dict(bones=len(sk), names_match={k: v[0] for k, v in sk.items()} == {k: v[0] for k, v in ref.items()}, frames=[f0, f1],
                 expected_last=CLIPS[clip][1], loop=loop, first_last_gap=round(gap, 5), max_bone_travel_m=round(moved, 3))
        good = r['names_match'] and f1 - f0 == CLIPS[clip][1] and (gap < 2e-3 or not loop) and moved > 0.01
        ok &= good
        res[os.path.basename(path)] = r
        log('verify %s %s frames %d..%d gap %.5f travel %.3f' % ('OK ' if good else 'BAD', os.path.basename(path), f0, f1, gap, moved))
    res['all_ok'] = bool(ok)
    json.dump(res, open(OUT + '/verify.json', 'w'), indent=1)
    log('verify all_ok', ok)


def mode_reach():
    """Worst IK miss per clip over every frame (legs: feet must stay on the gear; arms: informative)."""
    global RIG
    bpy.ops.wm.read_factory_settings(use_empty=True)
    RIG = Rig()
    for name, (fn, frames, loop) in CLIPS.items():
        ps = [solve(RIG, fn(f / frames)) for f in range(frames + 1)]
        log('reach %-16s leg %.4f arm %.4f' % (name, max(p.err for p in ps), max(p.err_arm for p in ps)))


if __name__ == '__main__':
    {'motion': mode_motion, 'reach': mode_reach, 'build': mode_build, 'sheets': mode_sheets, 'shots': mode_shots, 'anims': mode_anims, 'verify': mode_verify}.get(MODE, lambda: None)()
