"""Vento snow V4 (numpy + Pillow only). Writes SourceArt/Vento/SnowV4.

python Tools/make_vento_snow_v4.py                  # build everything, verify, render previews
python Tools/make_vento_snow_v4.py powder preview   # only the named stages
Stages: powder crust piste tracks boots spray drift verify preview
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageOps

root = Path(__file__).resolve().parents[1]/"SourceArt/Vento"
out = root/"SnowV4"
prev = out/"Previews"
prev.mkdir(parents=True, exist_ok=True)
N = 2048
tau = 2*np.pi
# Metres covered by one tile / decal. The material must use exactly these (see result note).
SIZE = dict(PowderIsotropic=6.0, PowderMicro=0.5, CrustWind=4.0, GroomedPiste=5.12, SnowDrift=24.0)
TRACK_M = (2.56, 10.24)      # SkiTrackPair_* decal, width x length
BOOT_M = (1.28, 2.56)        # BootTrack decal, width x length (tiles along its length)
DRIFT_FULL = 0.8             # metres spanned by 0..65535 in SnowDrift_Height (mid grey = 0)
TILE_FULL = 0.25             # same for the 2048 tile *_Height maps
DECAL_FULL = 0.12            # same for decal *_Height maps
WIND = np.deg2rad(20)        # CrustWind: wind blows along +U rotated 20 deg towards image-down


def sat(a):
    return np.clip(a, 0, 1)


def freq(h, w):
    """Frequency grids in cycles per pixel for rfft2 of an (h, w) image."""
    return np.fft.rfftfreq(w)[None, :].astype('f'), np.fft.fftfreq(h)[:, None].astype('f')


def spec(seed, lo, hi, beta=1., shape=(N, N), stretch=None):
    """Tileable unit-std noise: white noise band-passed to lo..hi cycles per tile width, amplitude k^-beta.
    Isotropic unless stretch=(angle, ratio), which makes features `ratio` times longer along `angle`."""
    kx, ky = freq(*shape)
    kx, ky = kx*shape[1], ky*shape[1]
    if stretch:
        c, s = np.cos(stretch[0]), np.sin(stretch[0])
        kx, ky = (kx*c+ky*s)*stretch[1], -kx*s+ky*c
    k = np.hypot(kx, ky)
    amp = np.maximum(k, .5)**-beta*np.exp(-(k/hi)**4)*(1-np.exp(-(k/lo)**4))
    amp[0, 0] = 0
    f = np.fft.rfft2(np.random.default_rng(seed).standard_normal(shape, dtype='f'))
    f /= np.maximum(abs(f), 1e-9)                       # random phase only: the power spectrum is exactly `amp`
    a = np.fft.irfft2(f*amp, shape).astype('f')
    return a/a.std()


def blur(a, sigma):
    """Wrap-around Gaussian blur, sigma in pixels."""
    kx, ky = freq(*a.shape)
    return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*(np.pi*sigma)**2*(kx*kx+ky*ky)), a.shape).astype('f')


def billow(*a, **k):
    """Pillow-shaped noise: rounded tops, creased valleys. Unit std, zero mean."""
    b = -abs(spec(*a, **k))
    return (b-b.mean())/b.std()


def normal(h, px):
    """OpenGL tangent normal (+Y = image up) from height in metres, px = metres per pixel."""
    u = (np.roll(h, 1, 1)-np.roll(h, -1, 1))/(2*px)
    v = (np.roll(h, -1, 0)-np.roll(h, 1, 0))/(2*px)
    inv = 1/np.sqrt(u*u+v*v+1)
    return np.stack([u*inv, v*inv, inv], 2)


def bilin(a, x, y):
    """Bilinear wrap-around lookup of a[H,W,C] at float pixel coordinates."""
    h, w = a.shape[:2]
    x0, y0 = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x-x0)[..., None].astype('f'), (y-y0)[..., None].astype('f')
    xa, xb, ya, yb = x0 % w, (x0+1) % w, y0 % h, (y0+1) % h
    return (a[ya, xa]*(1-fx)+a[ya, xb]*fx)*(1-fy)+(a[yb, xa]*(1-fx)+a[yb, xb]*fx)*fy


def splat(canvas, cx, cy, half, fn, combine=np.maximum):
    """Stamp fn(dx, dy) (pixel offsets from the centre) into canvas with wrap-around."""
    xs = np.arange(int(cx-half), int(cx+half)+2)
    ys = np.arange(int(cy-half), int(cy+half)+2)
    ix = np.ix_(ys % canvas.shape[0], xs % canvas.shape[1])
    canvas[ix] = combine(canvas[ix], fn((xs-cx)[None, :].astype('f'), (ys-cy)[:, None].astype('f')))


def clods(rng, shape, count, rmin, rmax, hmin, hmax, weight=None):
    """Scattered rounded snow crumbs. Radii in pixels, heights in metres. weight = placement probability map."""
    c = np.zeros(shape, 'f')
    placed = 0
    while placed < count:
        x, y = rng.random()*shape[1], rng.random()*shape[0]
        if weight is not None and rng.random() > weight[int(y), int(x)]:
            continue
        placed += 1
        s = rng.random()
        r, hgt = rmin*(rmax/rmin)**s, hmin*(hmax/hmin)**s
        ax, k = rng.uniform(.6, 1), rng.uniform(0, np.pi)
        cs, sn = np.cos(k), np.sin(k)
        splat(c, x, y, r+1, lambda dx, dy: hgt*sat(1-((dx*cs+dy*sn)**2+((dy*cs-dx*sn)/ax)**2)/(r*r))**.7)
    return c


def sparkle(seed, density, shape=(N, N), sigma=.55):
    """Sparse crystal facets with random strengths (a glint candidate mask, not a lit result)."""
    rng = np.random.default_rng(seed)
    s = np.where(rng.random(shape, dtype='f') < density, .35+.65*rng.random(shape, dtype='f'), 0).astype('f')
    return sat(blur(s, sigma)*tau*sigma*sigma)


def cavity(h, px, *scales):
    """0 on crests .. 1 in hollows, summed over blur scales given as (metres, depth in metres)."""
    return sat(.5+sum((blur(h, s/px)-h)/d for s, d in scales)/len(scales))


def albedo(cav, grain, extra=0):
    """Near-white crests, cool blue-white hollows (the ambient-lit look), tiny crystal mottling."""
    hi, lo = np.array([247, 250, 253], 'f'), np.array([208, 225, 247], 'f')
    return hi+(lo-hi)*sat(cav)[..., None]+(grain*1.6+extra)[..., None]


def save(name, a):
    if a.dtype != np.uint16:
        a = np.clip(a+.5, 0, 255).astype('uint8')
    Image.fromarray(a).save(out/(name+".png"), compress_level=3)


def height16(h, full):
    assert abs(h).max() < full/2, f"height {abs(h).max():.3f} m exceeds +-{full/2} m"
    return (h/full*65535+32767.5).astype('uint16')


def tile(name, h, color, rough, spark):
    px = SIZE[name]/h.shape[0]
    h = h-h.mean()
    save(name+"_BaseColor", color)
    save(name+"_NormalGL", 127.5*(1+normal(h, px)))
    save(name+"_Roughness", rough)
    save(name+"_Sparkle", 255*spark)
    save(name+"_Height", height16(h, TILE_FULL))
    g = np.gradient(h, px)
    print(f"{name}: relief {np.ptp(h)*100:.1f} cm, rms slope {np.sqrt((g[0]**2+g[1]**2).mean()):.2f}")


def powder():
    # Macro tile. Energy sits in gentle drifts (>1.3 m) and in clumps/grain (<0.3 m). The 0.3-1.3 m band is
    # left nearly empty on purpose: on a flat shaded plane that band is what foreshortens into smeared streaks.
    px = SIZE['PowderIsotropic']/N
    rng = np.random.default_rng(31)
    drift = .030*spec(1, 1, 4, 2.2)
    chunky = sat(.45+.7*spec(3, 2, 7, 1.3))            # wind-smoothed areas vs clumpy areas
    soft = spec(2, 12, 45, 1.5)                         # 13-50 cm soft lumps
    lump = blur(billow(4, 40, 200, 1.), 1.2)            # 3-15 cm cauliflower clumps, creases softened
    grain = spec(5, 160, 900, .2)
    crumbs = blur(clods(rng, (N, N), 5000, 3, 13, .002, .011, chunky**2), 1.2)   # real chunks, 2-8 cm
    h = (drift+(.0045*soft+.0016*lump)*(.3+.7*chunky)+.0007*spec(6, 70, 260, .8)+.00030*grain+crumbs)
    cav = cavity(h, px, (.03, .006), (.6, .05))
    tile('PowderIsotropic', h, albedo(cav*.85, grain, 900*crumbs), 208-18*chunky+9*grain, sparkle(7, .011))
    # Micro tile: 1-5 cm lumps and millimetre crystals, blended on top of any macro snow up close.
    px = SIZE['PowderMicro']/N
    grain = spec(8, 100, 430, .3)
    h = .0005*blur(billow(9, 6, 42, 1.2), 2)+.0004*spec(10, 8, 40, 1.2)+.00006*grain+.00018*spec(12, 30, 110, .7)
    tile('PowderMicro', h, albedo(cavity(h, px, (.004, .001))*.7, grain), 205+10*grain, sparkle(11, .004, sigma=1.3))


def crust():
    px = SIZE['CrustWind']/N
    rng = np.random.default_rng(41)
    field = sat(.55+.8*spec(12, 1.5, 5, 1.5))          # sastrugi fields between polished flats
    sast = np.zeros((N, N), 'f')
    for _ in range(2600):
        x, y = rng.random(2)*N
        if rng.random() > field[int(y), int(x)]**1.2:
            continue
        lm = .16*(.95/.16)**rng.random()                # 16-95 cm long: short and varied
        L, W, H = lm/px, lm*rng.uniform(.09, .22)/px, min(lm*rng.uniform(.03, .055), .035)
        a = WIND+rng.normal(0, .28)
        c, s = np.cos(a), np.sin(a)

        def tongue(dx, dy):
            u = (dx*c+dy*s)/L+.5                        # 0 = sharp upwind nose, 1 = downwind tail
            t = (dy*c-dx*s)/W
            width = sat(u/.4)**.8*(1-.5*sat(u))+1e-3     # pointed prow, slowly narrowing tail
            return H*sat(u/.04)*sat(1-u)**1.2*sat(1-(t/width)**2)**.3   # flat top, steep undercut sides
        splat(sast, x, y, .55*L+W, tongue)
    grain = spec(13, 160, 900, .2)
    polish = sat(.55+.5*spec(14, 2, 12, 1.2)-25*sast)
    k = .012/px                                         # ragged edges: ~1 cm domain warp, then wind-cut flutes
    sast = warp(sast, k*spec(19, 25, 90, 1), k*spec(9, 25, 90, 1))
    sast *= 1-.3*sat(spec(8, 60, 300, .8, stretch=(WIND, 6))-.3)
    h = (.012*spec(15, 1, 4, 2)+blur(sast, 1.)+.0004*spec(16, 50, 400, .6, stretch=(WIND, 4))
         + .0007*billow(17, 30, 160, 1)*(1-polish)+.00022*grain)
    cav = cavity(h, px, (.025, .006), (.25, .03))
    tile('CrustWind', h, albedo(cav*.8, grain), 178-62*polish+8*grain, sparkle(18, .016)*(.55+.45*polish))


def piste():
    px = SIZE['GroomedPiste']/N
    rng = np.random.default_rng(53)
    X = ((np.arange(N, dtype='f')+.5)/N)[None, :]
    seam = (X-.31+.5) % 1-.5                            # U distance to the groomer pass overlap
    strip = np.exp(-(seam/.035)**4)                     # ~36 cm band combed twice
    along = np.pi/2                                     # ridges run along V (image rows)
    wander = .10*spec(20, 1, 3, 1.5, stretch=(along, 6))+.03*spec(21, 3, 14, 1)
    p = tau*(64*X+wander+.5*strip)                      # 64 ridges per 5.12 m = 8 cm pitch
    rib = np.cos(p)-.18*np.cos(2*p)
    depth = sat(.80+.17*spec(22, 2, 9, 1.3)+.08*spec(23, 10, 60, .8, stretch=(along, 4))
                - .5*sat(spec(24, 1.5, 5, 1.5)-1.1))*(1-.3*strip)   # varying ridge depth, scraped patches
    chips = sat(spec(25, 40, 300, .6, stretch=(along, 2.5))-1.3)*sat(rib)   # crumbled ridge tops
    berm = .004*np.exp(-((seam-.036)/.006)**2)*(.6+.4*spec(26, 4, 30, 1, stretch=(along, 3)))
    cres = np.zeros((N, N), 'f')
    for y0 in (np.arange(11)+rng.uniform(-.35, .35, 11))/11*N:   # overlap crescents, uneven spacing
        R, Hc = rng.uniform(.16, .34)/px, rng.uniform(.0015, .0035)

        def arc(dx, dy):
            return Hc*np.exp(-((np.hypot(dx, dy+R)-R)/(.006/px))**2)*sat(1.4-abs(dx)/(.55*R))
        splat(cres, .31*N+rng.normal(0, .03/px), y0, .75*R, arc)
    debris = blur(clods(rng, (N, N), 260, 3, 11, .002, .008, .1+.9*strip*np.ones((N, 1), 'f'))
                  + clods(rng, (N, N), 2200, 1.2, 3.2, .0006, .002), .8)
    grain = spec(27, 160, 900, .2)
    h = .007*spec(28, 1, 5, 2)+.0036*rib*depth-.0022*chips+berm+cres+debris+.00024*grain
    dip = sat(.3-.26*rib*depth)
    tile('GroomedPiste', h, albedo(dip, grain, 700*debris), 196-26*sat(rib)*depth+9*grain, sparkle(29, .010))


def decal(name, hd, alpha, color, rough, px):
    n = normal(hd, px)
    a = 255*alpha[..., None]
    save(name+"_BaseColor", np.dstack((color, a)))
    save(name+"_NormalGL", np.dstack((127.5*(1+n), a)))
    save(name+"_Roughness", rough)
    save(name+"_Height", height16(hd, DECAL_FULL))


def tracks():
    W, H = 1024, 4096
    px = TRACK_M[0]/W
    t = ((np.arange(H, dtype='f')+.5)/H)[:, None]
    xm = (((np.arange(W, dtype='f')+.5)/W-.5)*TRACK_M[0])[None, :]
    curves = dict(A=lambda t: .50*np.sin(tau*(t-.2)),                 # S turn
                  B=lambda t: .66*np.cos(np.pi*(t-.5))-.36,           # long arc bulging right
                  C=lambda t: .42-.80*np.sin(np.pi*t**1.35),          # tighter arc bulging left
                  D=lambda t: .10*np.sin(tau*1.4*t)+.30*(t-.5))       # near-straight glide
    end = sat((np.minimum(t, 1-t)-.004)/.05)
    end = end*end*(3-2*end)*sat((TRACK_M[0]/2-abs(xm)-.01)/.06)
    for i, (key, f) in enumerate(curves.items()):
        rng = np.random.default_rng(60+i)
        c = f(t)
        dc = np.gradient(c[:, 0], TRACK_M[1]/H)[:, None]
        side = -np.tanh(np.gradient(dc[:, 0], TRACK_M[1]/H)[:, None]/.07)   # +1 = outside of the turn is +x
        edge = abs(side)                                                    # edge-angle proxy
        scale = np.sqrt(1+dc*dc)
        crumb = spec(70+i, 40, 220, .5, (H, W))
        chatter = .004*spec(80+i, 2, 9, 1, (H, 1))
        hd = np.zeros((H, W), 'f')
        groove = np.zeros((H, W), 'f')
        cover = np.zeros((H, W), 'f')
        white = np.zeros((H, W), 'f')
        for j in (-1, 1):
            d = (xm-c-j*(.19+.025*edge))/scale+chatter
            w = .110-.03*edge                           # edged ski cuts a narrower, deeper slot
            o = side*d                                  # > 0 towards the outside of the turn
            g = sat((w/2-abs(d))/.006)
            floor = (.009+.015*edge)*(1+.6*edge*np.clip(o/(w/2), -1, 1))
            bank = (.006+.012*edge)*np.exp(-((o-w/2-.018)/.016)**2)+.004*np.exp(-((o+w/2+.012)/.010)**2)
            thrown = edge*np.exp(-np.maximum(o-w/2, 0)/.13)*(o > w/2)       # snow ejected outwards
            zone = 1.5*thrown+.9*np.exp(-((abs(d)-w/2-.02)/.02)**2)
            bits = sat(crumb-1.45+zone)*sat(zone*6-.3)
            hd += -floor*g+bank*(.75+.25*crumb)+.007*bits+.0003*g*(np.sin(d*300)+.6*np.sin(d*700+1.3))
            groove = np.maximum(groove, g)
            cover = np.maximum(cover, np.maximum(sat((w/2+.034-abs(d))/.014), sat(bits*1.6)))
            white = np.maximum(white, sat(bank/.008+bits))
        alpha = cover*end
        hd = blur(hd*end, .7)
        col = np.array([244, 247, 251], 'f')+groove[..., None]*.55*(np.array([205, 221, 242], 'f')-np.array([244, 247, 251], 'f'))
        col += (white*(1-groove))[..., None]*np.array([9, 7, 4], 'f')
        decal('SkiTrackPair_'+key, hd, alpha, col, 205-105*groove, px)


def boots():
    W, H = 1024, 2048
    px = BOOT_M[0]/W
    rng = np.random.default_rng(88)
    ym = ((np.arange(H, dtype='f')+.5)*px)[:, None]
    xm = (((np.arange(W, dtype='f')+.5)/W-.5)*BOOT_M[0])[None, :]
    hd = np.zeros((H, W), 'f')
    alpha = np.zeros((H, W), 'f')
    sole = np.zeros((H, W), 'f')
    ring = np.zeros((H, W), 'f')
    for i in range(4):                                  # L R L R, stride 0.64 m, walking towards image top
        foot = 1-2*(i % 2)
        a = foot*np.deg2rad(9)+rng.normal(0, .04)
        dy = (ym-(i+.5)*.64+rng.normal(0, .015)+BOOT_M[1]/2) % BOOT_M[1]-BOOT_M[1]/2
        dx = xm-foot*.105+rng.normal(0, .01)
        u = -(dy*np.cos(a)+dx*np.sin(a))                # along the boot, + = toe
        v = dx*np.cos(a)-dy*np.sin(a)
        q = (abs(v)/(.053*(1-.13*np.exp(-((u+.02)/.06)**2))))**4+(abs(u)/.158)**4
        inside = sat((1-q)*2.6)
        flat = sat((.62-q)*6)
        tread = np.tanh(3*np.sin(tau*u/.021))*sat(abs(u+.025)/.03-1)    # lug bars, smooth arch between
        depth = .036+.006*u/.158                         # toe presses a little deeper
        hd += -depth*inside+.0022*tread*flat+.007*np.exp(-((q-1.25)/.28)**2)
        hd += .010*np.exp(-((u-.20)/.035)**2-(v/.045)**2)                # snow shoved ahead of the toe
        sole = np.maximum(sole, flat)
        ring = np.maximum(ring, np.exp(-((q-1.6)/.9)**2))
        alpha = np.maximum(alpha, sat((2.4-q)/.7))
    bits = blur(clods(rng, (H, W), 520, 2, 9, .0015, .007, sat(ring*(1-sole))*.9+.02*(ring > .05)), .8)
    grain = spec(89, 160, 900, .2, (H, W))
    hd = blur(hd, .8)+bits+.0002*grain*alpha
    alpha = np.maximum(alpha, sat(bits/.002))
    lo, hi = np.array([203, 220, 243], 'f'), np.array([246, 249, 252], 'f')
    cav = sat(-hd/.03)
    decal('BootTrack', hd, alpha, hi+(lo-hi)*cav[..., None]+(900*bits)[..., None], 205-55*sole, px)


def spray():
    F = 512
    rng = np.random.default_rng(90)
    jets, P = 46, 90000
    jet_a, jet_s = rng.normal(0, .5, jets), rng.lognormal(0, .3, jets)
    j = rng.integers(0, jets, P)
    ang = jet_a[j]+rng.normal(0, .15, P)
    spd = jet_s[j]*rng.lognormal(0, .28, P)
    birth = rng.random(P)*.3
    big = rng.random(P)**4
    x0, y0 = .5+rng.normal(0, .03, P), .86+rng.normal(0, .012, P)
    edge = sat(np.minimum.outer(np.minimum(np.arange(F), F-1-np.arange(F)), np.minimum(np.arange(F), F-1-np.arange(F)))/36.)
    edge = edge*edge*(3-2*edge)
    sheet = np.zeros((4*F, 4*F, 4), 'f')
    for i in range(16):
        T = (i+1)/16
        age = np.clip(T-birth, 0, None)
        s = (1-np.exp(-3.4*age))/3.4*spd*1.55
        x = x0+np.sin(ang)*s
        y = y0-np.cos(ang)*s+.42*age*age
        wgt = (T > birth)*(1-.6*age)
        bins = [np.linspace(0, 1, F+1)]*2
        fine = np.histogram2d(y, x, bins, weights=wgt*(1-big))[0].astype('f')
        chunk = np.histogram2d(y, x, bins, weights=wgt*big)[0].astype('f')
        mist = blur(fine, 2.5+11*T)*sat(.7+.45*spec(100+i//2, 3, 14, 1.2, (F, F)))
        dens = .07*mist+.55*blur(fine, .75)+2.6*blur(chunk, 1.1)
        a = (1-np.exp(-dens))*edge*sat(1.25*(1-T)**.6)*sat(T*6)
        soft = blur(dens, 5)
        lit = sat(.6+3.5*(soft-np.roll(soft, (5, 5), (0, 1)))/(soft.max()+1e-6))   # key light from upper left
        rgb = np.array([190, 212, 243], 'f')+lit[..., None]*(np.array([255, 255, 255], 'f')-np.array([190, 212, 243], 'f'))
        r, c = divmod(i, 4)
        sheet[r*F:(r+1)*F, c*F:(c+1)*F] = np.dstack((rgb, 255*a))
    save('SnowSpray_Flipbook4x4', sheet)


def warp(a, dx, dy):
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype('f')
    return bilin(a[..., None], xx+dx, yy+dy)[..., 0]


def drift():
    n = 4096
    px = SIZE['SnowDrift']/n
    f = spec(70, 1.5, 7, 2.2, (n, n))                   # 3.4-16 m drifts
    lee = .9*f/px                                       # shift downwind with height: gentle windward, steeper lee
    f = warp(f, -lee*np.cos(WIND), -lee*np.sin(WIND))
    h = .10*f+.012*spec(71, 6, 20, 2, (n, n))+.003*spec(72, 20, 90, 1.3, (n, n))+.0012*spec(73, 90, 420, 1., (n, n))
    h -= h.mean()
    save('SnowDrift_Height', height16(h, DRIFT_FULL))
    print(f"SnowDrift: relief {np.ptp(h)*100:.1f} cm of {DRIFT_FULL*100:.0f} cm range")


# ---------------------------------------------------------------- verification

def load(path):
    return np.asarray(Image.open(path), dtype='f')


def streak(path, sigma):
    """Elongation of the slope autocorrelation: longest / shortest half-correlation length over all
    directions (1 = isotropic) and the direction of the longest. Slopes are blurred by sigma px first."""
    nrm = load(path)[..., :3]/127.5-1
    P = 0
    for ch in (0, 1):
        g = nrm[..., ch]/np.maximum(nrm[..., 2], .05)
        P = P+abs(np.fft.rfft2(blur(g, sigma) if sigma else g))**2
    acf = np.fft.irfft2(P, nrm.shape[:2])
    acf /= acf[0, 0]
    r = np.arange(0, nrm.shape[0]//3, .5)
    lengths = []
    for ang in np.deg2rad(np.arange(0, 180, 5)):
        prof = bilin(acf[..., None].astype('f'), r*np.cos(ang), r*np.sin(ang))[:, 0]
        below = np.nonzero(prof < .5)[0]
        lengths.append(r[below[0]] if len(below) else r[-1])
    return max(lengths)/min(lengths), int(np.argmax(lengths))*5, max(lengths)


def verify():
    names = sorted(p for p in out.glob("*.png"))
    assert len(names) == 4*5+4*4+4+1+1, len(names)
    for path in names:
        im = Image.open(path)
        a = np.asarray(im, dtype='f')
        stem = path.stem
        is_decal = stem.startswith(('SkiTrackPair', 'BootTrack'))
        want = (1024, 4096) if stem.startswith('SkiTrackPair') else (1024, 2048) if stem.startswith('BootTrack') \
            else (4096, 4096) if stem.startswith('SnowDrift') else (2048, 2048)
        assert im.size == want, (stem, im.size)
        if 'Height' in stem:
            assert im.mode == 'I;16' and a.min() > 0 and a.max() < 65535, stem
        if 'Normal' in stem:
            err = abs(np.linalg.norm(a[..., :3]/127.5-1, axis=2)-1).max()
            assert err < .012, (stem, err)
            print(f"{stem}: normal length error {err:.4f}")
        if stem.startswith('SnowSpray'):
            for r in range(4):
                for c in range(4):
                    fr = a[r*512:(r+1)*512, c*512:(c+1)*512, 3]
                    assert not (fr[[0, -1]].any() or fr[:, [0, -1]].any()) and (fr.max() > 40 or r == 3), (r, c, fr.max())   # last row fades out
        elif is_decal:
            if a.ndim == 3:
                al = a[..., 3]
                assert im.mode == 'RGBA' and al.max() == 255 and not al[:, [0, -1]].any(), stem
                if stem.startswith('SkiTrackPair'):
                    assert not al[[0, -1]].any(), stem
                else:   # boot track repeats along its length
                    assert abs(a[0]-a[-1]).mean() < 3*abs(np.diff(a, axis=0)).mean()+1, stem
        else:
            # seam metric: mean difference across the wrap edge / mean difference between ordinary neighbours
            ratios = [float(abs(b[0]-b[-1]).mean()/abs(np.diff(b, axis=0)).mean()) for b in (a, a.swapaxes(0, 1))]
            assert max(ratios) < 1.5, (stem, ratios)
            print(f"{stem}: seam ratio rows {ratios[0]:.2f} cols {ratios[1]:.2f}")
    nx = load(out/"GroomedPiste_NormalGL.png")[..., 0]
    assert np.argmax(abs(np.fft.rfft(nx.mean(axis=0)))[1:])+1 == 64, "corduroy is not 64 ridges per tile"
    print("GroomedPiste: dominant ridge frequency 64 per tile (8 cm at 5.12 m)")
    v3 = root/"SnowV3/PowderOffPiste_NormalGL.png"
    worst = {}
    for label, path in (("SnowV3 PowderOffPiste", v3), ("SnowV4 PowderIsotropic", out/"PowderIsotropic_NormalGL.png"),
                        ("SnowV4 PowderMicro", out/"PowderMicro_NormalGL.png")):
        res = [(s,)+streak(path, s) for s in (0, 4, 16, 48)]
        worst[label] = max(r[1] for r in res)
        print(label+" slope-autocorrelation elongation: "+", ".join(
            f"blur {s}px {e:.2f} (axis {d} deg, {L:.0f}px)" for s, e, d, L in res))
    assert worst["SnowV4 PowderIsotropic"] < min(1.4, worst["SnowV3 PowderOffPiste"]), worst
    print("Verified")


# ---------------------------------------------------------------- previews (numpy shading)

def lin(c):
    return (c/255)**2.2


def mips(a):
    pyr = [a if a.ndim == 3 else a[..., None]]
    while min(pyr[-1].shape[:2]) > 1:
        b = pyr[-1]
        pyr.append((b[0::2, 0::2]+b[1::2, 0::2]+b[0::2, 1::2]+b[1::2, 1::2])/4)
    return pyr


def tex(pyr, u, v, lod):
    """Trilinear lookup; u right, v up (image top), both in tile units."""
    lod = np.clip(lod, 0, len(pyr)-1.001)
    l0 = np.floor(lod).astype(int)
    f = (lod-l0).astype('f')
    res = np.zeros((len(u), pyr[0].shape[2]), 'f')
    for lv in range(len(pyr)):
        for wgt, sel in ((1-f, l0 == lv), (f, l0+1 == lv)):
            if sel.any():
                h, w = pyr[lv].shape[:2]
                res[sel] += wgt[sel, None]*bilin(pyr[lv], u[sel]*w-.5, -v[sel]*h-.5)
    return res


class Layer:
    def __init__(self, folder, name, metres, strength=1.):
        self.m, self.k = metres, strength
        g = lambda s: load(folder/f"{name}_{s}.png")
        self.color, self.normal = mips(lin(g("BaseColor")[..., :3])), mips(g("NormalGL")[..., :3]/127.5-1)
        self.rough, self.spark = mips(g("Roughness")/255), mips(g("Sparkle")/255)
        self.px = metres/self.color[0].shape[1]


class Decal:
    def __init__(self, name, size, x0, y0):
        self.size, self.x0, self.y0 = size, x0, y0
        c, n = load(out/f"{name}_BaseColor.png"), load(out/f"{name}_NormalGL.png")
        self.color, self.normal = mips(np.dstack((lin(c[..., :3]), c[..., 3:]/255))), mips(n[..., :3]/127.5-1)
        self.rough = mips(load(out/f"{name}_Roughness.png")/255)
        self.px = size[0]/c.shape[1]


SUN = np.array([-.55, .62, .31])/np.linalg.norm([-.55, .62, .31])
SUNC, SKYC = np.array([2.3, 2.08, 1.75]), np.array([.26, .40, .72])


def shade(col, n, rough, spark, V):
    """Sun + blue sky fill + GGX highlight + crystal glints. All arrays are (samples, 3) or (samples,)."""
    nl = n@SUN
    Hv = SUN+V
    Hv /= np.linalg.norm(Hv, axis=1)[:, None]
    nh = sat((n*Hv).sum(1))
    a2 = np.maximum(rough, .12)**4
    D = a2/(np.pi*(nh*nh*(a2-1)+1)**2)
    F = .04+.96*(1-sat((V*Hv).sum(1)))**5
    specular = D*F*sat(nl)/(4*np.maximum((n*V).sum(1), .12))
    glint = spark*nh**18*9
    return (col*(SUNC*sat((nl+.08)/1.08)[:, None]+SKYC*(.55+.45*n[:, 2:3]))
            + SUNC*np.minimum(specular+glint, 4)[:, None])


def graze(name, layers, decals=(), cam_h=1.65, pitch=13., fov=76., size=(960, 540), taps=8):
    """Eye-height view along a flat snow plane, sampled like a GPU (trilinear mips, `taps`x anisotropic)."""
    W, H = size
    th = np.tan(np.deg2rad(fov)/2)
    xc = ((np.arange(W)+.5)/W*2-1)*th
    yc = (1-(np.arange(H*taps)+.5)/(H*taps)*2)*th*H/W
    p = np.deg2rad(pitch)
    dz = (yc*np.cos(p)-np.sin(p))[:, None]+0*xc[None, :]
    dy = (np.cos(p)+yc*np.sin(p))[:, None]+0*xc[None, :]
    dx = xc[None, :]+0*dz
    img = np.zeros((H*taps, W, 3), 'f')
    up = sat(dz/np.sqrt(dx*dx+dy*dy+dz*dz))
    img[:] = (np.array([.50, .70, .96])*(1-up[..., None])**4+np.array([.05, .20, .58])*(1-(1-up[..., None])**4))
    g = dz < -1e-4
    t = cam_h/-dz[g]
    X, Y = dx[g]*t, dy[g]*t
    V = -np.stack([dx[g], dy[g], dz[g]], 1)
    dist = np.linalg.norm(V, axis=1)*t
    V /= np.linalg.norm(V, axis=1)[:, None]
    row_step = np.full(dz.shape, 1e9, 'f')
    Yfull = np.where(g, dy*cam_h/np.minimum(dz, -1e-4)*-1, np.nan)
    row_step[:-1] = abs(Yfull[1:]-Yfull[:-1])
    foot = np.maximum(np.nan_to_num(row_step[g], nan=1e9), dist*2*th/W)    # texel footprint in metres
    slope = np.zeros((len(X), 2), 'f')
    col = rough = spark = None
    for L in layers:
        lod = np.log2(np.maximum(foot/L.px, 1e-6))
        u, v = X/L.m, Y/L.m
        c, n = tex(L.color, u, v, lod), tex(L.normal, u, v, lod)
        slope += L.k*n[:, :2]/np.maximum(n[:, 2:3], .05)
        if col is None:
            col, rough, spark = c, tex(L.rough, u, v, lod)[:, 0], tex(L.spark, u, v, lod)[:, 0]
        else:
            col = col*c/L.color[-1][0, 0]
            spark = np.maximum(spark, tex(L.spark, u, v, lod)[:, 0])
    for d in decals:
        lod = np.log2(np.maximum(foot/d.px, 1e-6))
        u, v = (X-d.x0)/d.size[0]+.5, (Y-d.y0)/d.size[1]
        ins = ((u > 0) & (u < 1) & (v > 0) & (v < 1))[:, None]
        c, n = tex(d.color, u, v, lod), tex(d.normal, u, v, lod)
        a = c[:, 3:]*ins
        col = col*(1-a)+c[:, :3]*a
        slope = slope*(1-a)+n[:, :2]/np.maximum(n[:, 2:3], .05)*a
        rough = rough*(1-a[:, 0])+tex(d.rough, u, v, lod)[:, 0]*a[:, 0]
        spark = spark*(1-a[:, 0])
    n = np.column_stack((slope, np.ones(len(X), 'f')))
    n /= np.linalg.norm(n, axis=1)[:, None]
    lit = shade(col, n, rough, spark, V)
    fog = (1-np.exp(-dist/900))[:, None]
    img[g] = lit*(1-fog)+np.array([.62, .78, .96])*fog
    img = img.reshape(H, taps, W, 3).mean(1)
    im = Image.fromarray((255*sat(1-np.exp(-1.15*img))**(1/2.2)).astype('uint8'))
    im.save(prev/(name+".png"))
    return im


def top(name, L, metres, origin=(0, 0), res=768, layers=()):
    """Straight-down lit swatch of `metres` square, to judge micro detail and tiling."""
    xs = (np.arange(res)+.5)/res*metres
    X, Y = np.meshgrid(xs+origin[0], -xs+origin[1])
    X, Y = X.ravel(), Y.ravel()
    slope, col, spark, rough = np.zeros((res*res, 2), 'f'), None, 0, None
    for Lr in (L,)+tuple(layers):
        lod = np.full(len(X), np.log2(max(metres/res/Lr.px, 1e-6)))
        n = tex(Lr.normal, X/Lr.m, Y/Lr.m, lod)
        slope += Lr.k*n[:, :2]/n[:, 2:3]
        c = tex(Lr.color, X/Lr.m, Y/Lr.m, lod)
        col = c if col is None else col*c/Lr.color[-1][0, 0]
        spark = np.maximum(spark, tex(Lr.spark, X/Lr.m, Y/Lr.m, lod)[:, 0])
        rough = tex(Lr.rough, X/Lr.m, Y/Lr.m, lod)[:, 0] if rough is None else rough
    n = np.column_stack((slope, np.ones(len(X), 'f')))
    n /= np.linalg.norm(n, axis=1)[:, None]
    low = np.array([-.80, .45, .40])/np.linalg.norm([-.80, .45, .40])
    global SUN
    keep, SUN = SUN, low
    lit = shade(col, n, rough, spark, np.tile(np.array([0, 0, 1.]), (len(X), 1))).reshape(res, res, 3)
    SUN = keep
    im = Image.fromarray((255*sat(1-np.exp(-1.15*lit))**(1/2.2)).astype('uint8'))
    im.save(prev/(name+".png"))
    return im


def board(name, items, cols, w, h):
    sheet = Image.new("RGB", (cols*w, ((len(items)+cols-1)//cols)*(h+22)), "#172235")
    for i, (title, im) in enumerate(items):
        if isinstance(im, Path):
            im = Image.open(im)
        im = ImageOps.contain(ImageOps.exif_transpose(im).convert("RGB"), (w, h))
        x, y = i % cols*w, i//cols*(h+22)
        sheet.paste(im, (x+(w-im.width)//2, y))
        ImageDraw.Draw(sheet).text((x+8, y+h+4), title)
    sheet.save(prev/(name+".jpg"), quality=93)


def decal_top(name, base, d, metres_w):
    """Decal composited on a snow layer, lit from the side, straight down."""
    c = load(out/f"{d}_BaseColor.png")
    hgt, wid = c.shape[:2]
    px = metres_w/wid
    xs, ys = (np.arange(wid)+.5)*px, (np.arange(hgt)+.5)*px
    X, Y = np.meshgrid(xs, -ys)
    lod = np.full(X.size, np.log2(px/base.px))
    bn = tex(base.normal, X.ravel()/base.m, Y.ravel()/base.m, lod)
    bc = tex(base.color, X.ravel()/base.m, Y.ravel()/base.m, lod)
    a = (c[..., 3:]/255).reshape(-1, 1)
    dn = (load(out/f"{d}_NormalGL.png")[..., :3]/127.5-1).reshape(-1, 3)
    slope = bn[:, :2]/bn[:, 2:3]*(1-a)+dn[:, :2]/dn[:, 2:3]*a
    n = np.column_stack((slope, np.ones(X.size, 'f')))
    n /= np.linalg.norm(n, axis=1)[:, None]
    col = bc*(1-a)+lin(c[..., :3]).reshape(-1, 3)*a
    rough = .8*(1-a[:, 0])+(load(out/f"{d}_Roughness.png")/255).ravel()*a[:, 0]
    low = np.array([-.80, .45, .40])/np.linalg.norm([-.80, .45, .40])
    global SUN
    keep, SUN = SUN, low
    lit = shade(col, n, rough, 0, np.tile(np.array([0, 0, 1.]), (X.size, 1))).reshape(hgt, wid, 3)
    SUN = keep
    im = Image.fromarray((255*sat(1-np.exp(-1.15*lit))**(1/2.2)).astype('uint8'))
    im.save(prev/(name+".png"))
    return im


def preview():
    v3 = root/"SnowV3"
    ref = root/"Reference"
    micro = Layer(out, "PowderMicro", SIZE['PowderMicro'], .8)
    pw = Layer(out, "PowderIsotropic", SIZE['PowderIsotropic'])
    old = Layer(v3, "PowderOffPiste", 2.6, .55)            # exactly as import_vento_snow_v3.py uses it
    a = graze("Graze_V3_Powder_asUE", [old])
    hd = load(out/"SnowDrift_Height.png")
    dl = Layer.__new__(Layer)                           # SnowDrift as a shading-normal layer (no occlusion here)
    dl.m, dl.k, dl.px = SIZE['SnowDrift'], 1., SIZE['SnowDrift']/2048
    dl.normal = mips(normal((hd.reshape(2048, 2, 2048, 2).mean((1, 3))/65535-.5)*DRIFT_FULL, dl.px))
    dl.color, dl.rough, dl.spark = mips(np.ones((2, 2, 3), 'f')), mips(np.zeros((2, 2), 'f')), mips(np.zeros((2, 2), 'f'))
    b = graze("Graze_V4_Powder", [pw, micro, dl])
    del old
    cr = Layer(out, "CrustWind", SIZE['CrustWind'])
    c = graze("Graze_V4_Crust", [cr, micro, dl])
    t_cr = top("Top_V4_Crust_3m", cr, 3.0)
    del cr
    oldp = Layer(v3, "GroomedPiste", 5.12, 1.2)
    d = graze("Graze_V3_Piste", [oldp], pitch=24.)
    del oldp
    ps = Layer(out, "GroomedPiste", SIZE['GroomedPiste'])
    e = graze("Graze_V4_Piste_Tracks", [ps, micro], [Decal("SkiTrackPair_A", TRACK_M, .15, 1.2)], pitch=24.)
    t_pw = top("Top_V4_Powder_3m", pw, 3.0, layers=(micro,))
    t_pw1 = top("Top_V4_Powder_60cm", pw, .6, layers=(micro,))
    t_tile = top("Top_V4_Powder_18m_tiling", pw, 18.0)
    t_ps = top("Top_V4_Piste_2m", ps, 2.0, origin=(.9, 0), layers=(micro,))
    t_ps5 = top("Top_V4_Piste_5m", ps, 5.12, res=1024)
    tr = [decal_top("Top_Track_"+k, ps, "SkiTrackPair_"+k, TRACK_M[0]) for k in "ABCD"]
    bt = decal_top("Top_BootTrack", pw, "BootTrack", BOOT_M[0])
    fl = load(out/"SnowSpray_Flipbook4x4.png")
    bg = np.array([38, 70, 120], 'f')
    fl = Image.fromarray((fl[..., :3]*fl[..., 3:]/255+bg*(1-fl[..., 3:]/255)).astype('uint8'))
    fl.save(prev/"Spray_Flipbook_on_blue.png")
    n = normal((hd.reshape(1024, 4, 1024, 4).mean((1, 3))/65535-.5)*DRIFT_FULL, SIZE['SnowDrift']/1024)
    dr = Image.fromarray((255*sat(.25+.9*(n@np.array([-.75, .45, .48])))).astype('uint8'))
    dr.save(prev/"SnowDrift_hillshade.png")
    board("Board_Graze", [("UE now (r14)", root/"Renders/r14_piste_to_base.png"), ("V3 powder, UE setup (2.6 m, x0.55)", a),
                          ("V4 PowderIsotropic 6 m + PowderMicro 0.5 m", b), ("V4 CrustWind 4 m", c),
                          ("target first person", ref/"target_first_person.webp"), ("V4 GroomedPiste + SkiTrackPair_A", e),
                          ("real snow photo", root/"RealSnow/real_snow_photo.jpg"), ("V3 GroomedPiste", d)]
          + [(f.stem, f) for f in sorted(prev.glob("Cycles_*.png"))], 2, 640, 360)   # from Previews/render_cycles.py
    board("Board_Top", [("Powder 3 m", t_pw), ("Powder 60 cm", t_pw1), ("Powder 18 m (3x3 tiles)", t_tile),
                        ("Crust 3 m", t_cr), ("Piste 2 m at seam", t_ps), ("Piste full 5.12 m tile", t_ps5), ("BootTrack on powder", bt),
                        ("Spray flipbook", fl), ("SnowDrift 24 m hillshade", dr)]
          + [("SkiTrackPair_"+k, im) for k, im in zip("ABCD", tr)], 4, 400, 400)


STAGES = dict(powder=powder, crust=crust, piste=piste, tracks=tracks, boots=boots, spray=spray, drift=drift,
              verify=verify, preview=preview)
if __name__ == "__main__":
    unknown = set(sys.argv[1:])-set(STAGES)
    assert not unknown, f"unknown stage {unknown}; choose from {list(STAGES)}"
    for key, fn in STAGES.items():
        if key in sys.argv[1:] or len(sys.argv) == 1:
            fn()
