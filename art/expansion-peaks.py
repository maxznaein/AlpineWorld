"""Render the three fictional panoramas through the existing polar height-field renderer.

Like peaks.py, outputs transparent 2048 x 768 WebP at quality 92. Unlike the
original atlas, the input elevations here are synthetic and represent no real
place. Run with Python, NumPy, Pillow and g++ with OpenMP from any directory.
"""
import argparse
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
# Altitude, exaggeration, snowline, solar azimuth/elevation, renderer atmosphere.
SCENES = {
    "vambril": (1980, 1.23, 1660, 58, 25, 1),
    "thimbrake": (1020, 1.18, 1150, -36, 15, 3),
    "purliven": (1470, 1.30, 1350, -42, 13, 4),
}
# Place each new skyline just below the shallowest top edge of its stock
# downhill views, without raising the camera on steep pistes. Units are rows
# in the final 768px image; original mountains do not use this art script.
FRAMING_ROWS = {"vambril": 24, "thimbrake": 20, "purliven": 20}


def landmark(key, x, y):
    """Absolute elevations, with the distinctive skylines near downhill azimuth 0.

    Build these into the DEM so the rock, snow, shadows, haze and sky cutout all
    come from the same renderer as the surrounding range; no overlay or decal.
    """
    def mound(cx, cy, rx, ry, metres, profile=1.8):
        return metres*np.exp(-.87*((np.abs((x-cx)/rx))**profile+
                                   (np.abs((y-cy)/ry))**profile))

    def block(cx, cy, rx, ry, shoulder, cap, bevel, lean=0, dip=0):
        # A slanted stone face with a chipped crown. These are sloped DEM
        # surfaces, not vertical cuts that would alias at one cell per 26 m.
        u, v = x-cx-lean*(y-cy), y-cy
        nick = .036*np.sin(18*u+7*v+1.1*np.sin(3*u-8*v))
        q = ((np.abs(u/rx))**2.9 + (np.abs(v/ry))**2.2)**(1/2.6) + nick
        lip = 1-np.clip((q-1+bevel)/bevel, 0, 1)
        texture = 8*np.sin(19*u+9*v+1.4*np.sin(4*u-11*v)) + 5*np.sin(38*u-16*v)
        return shoulder+(cap-shoulder + dip*u + texture)*lip

    if key == "vambril":
        # The Split Crown: a pair of shale towers divided by a real cleft, with
        # one wide broken shoulder and one darker, more upright blade.
        foot = 980+mound(-.06, 6.24, 1.07, 1.62, 1580, 1.55)
        left = block(-.38, 6.11, .31, .68, 2450, 3090, .78, -.17, 185)
        right = block(.40, 6.30, .23, .63, 2460, 3035, .72, .17, -265)
        spur = block(-.72, 6.40, .22, .52, 2420, 2730, .86, -.24, 55)
        # Keep the absolute foot of each local buttress tied to the talus
        # rather than bringing a flat strip across the surrounding valley.
        w = np.exp(-.55*((x/1.65)**2 + ((y-6.25)/2.1)**2))
        return np.maximum(foot, 980+(np.maximum(np.maximum(left, right), spur)-980)*w)
    if key == "thimbrake":
        # The Crooked Needle: one narrow, off-vertical tor, set against a low
        # dark wooded shoulder and topped with a split lip of pale stone.
        foot = 680+mound(.07, 3.84, .91, 1.21, 684, 1.50)
        base = block(.04, 3.70, .37, .48, 1250, 1570, .75, -.54, 80)
        spine = block(.21, 3.86, .24, .36, 1290, 1698, .65, -.58, 340)
        brow = block(.33, 3.96, .12, .22, 1280, 1785, .75, -.48, -205)
        w = np.exp(-.65*(((x-.12)/.94)**2 + ((y-3.84)/1.23)**2))
        return np.maximum(foot, 680+(np.maximum(np.maximum(base, spine), brow)-680)*w)

    # The Apricot Table: a broad snow-capped mesa with one high, curved lip
    # and a distinct second ledge above its white scree fan.
    foot = 860+mound(-.10, 5.22, 1.39, 1.79, 1105, 1.75)
    shelf = block(-.13, 5.16, 1.09, .74, 1815, 2145, .52, .09, -76)
    table = block(-.27, 5.32, .85, .47, 1830, 2290, .32, .05, -44)
    w = np.exp(-.42*(((x+.14)/1.84)**2 + ((y-5.22)/1.55)**2))
    return np.maximum(foot, 860+(np.maximum(shelf, table)-860)*w)


def heightfield(key):
    # One 26 m cell, centred on the observer, extending more than 22.3 km.
    size, cell = 1761, 26
    axis = (np.arange(size, dtype=np.float32) - (size - 1) / 2) * cell / 1000
    x, y = axis[None, :], -axis[:, None]
    seed = {"vambril": 401, "thimbrake": 719, "purliven": 587}[key]
    rng = np.random.default_rng(seed)
    base = {"vambril": 945, "thimbrake": 620, "purliven": 815}[key]
    ground = np.full((size, size), base, dtype=np.float32)
    relief = np.zeros_like(ground)
    if key == "vambril":
        # Two sharp, crossing shale ranges with an isolated broad shoulder.
        ridges = [(-12, 6, 0.46, 7.2, 2.0, 2440, .82),
                  (-3, 10, -0.58, 5.8, 2.1, 2540, .83),
                  (6, 11, .30, 6.1, 2.0, 2690, .84),
                  (13, 8, -.56, 4.2, 2.3, 2150, .87),
                  (6, 6, 1.2, 3.4, 1.65, 2020, .91),
                  (-9, 15, -.40, 6.0, 1.8, 2590, .87)]
        grit = 178
    elif key == "thimbrake":
        # Wooded shoulders in three staggered bands and a pale saddle behind.
        ridges = [(-10, 6, .40, 6.3, 2.8, 1200, 1.45),
                  (-3, 9, -.37, 4.9, 3.3, 1210, 1.48),
                  (5, 8, .31, 5.5, 2.7, 1340, 1.52),
                  (12, 7, -.48, 5.0, 2.8, 1240, 1.52),
                  (1, 15, .10, 10.0, 3.0, 1530, 1.38),
                  (-9, 13, -.65, 5.3, 2.3, 1560, 1.36)]
        grit = 112
    else:
        # A scalloped arc of linked snow domes behind a broad white basin.
        ridges = [(-12, 8, .54, 5.8, 2.7, 1540, 1.25),
                  (-7, 11, -.53, 5.4, 2.8, 1830, 1.34),
                  (0, 13, .29, 5.0, 2.9, 1690, 1.48),
                  (5, 10, -.21, 4.2, 2.7, 1680, 1.38),
                  (12, 10, -.59, 5.5, 2.4, 1820, 1.24),
                  (16, 5, 1.01, 4.4, 2.6, 1460, 1.40)]
        grit = 134
    # Rotated, eroded ridges: a varying crest and warped cross sections.
    for xx, yy, az, along, across, top, profile in ridges:
        c, s = np.cos(az), np.sin(az)
        u, v = (x - xx) * c + (y - yy) * s, (y - yy) * c - (x - xx) * s
        a, b = rng.uniform(0, 6, 2)
        crest = u / along
        cross = (v - .47*np.sin(.63*u + a) - .18*np.sin(1.23*u + b)) / across
        texture = 1 + .10*np.cos(1.36*u + a) + .055*np.cos(2.73*u + b)
        ridge = top*np.exp(-.58*np.abs(crest)**2.35 - .87*np.abs(cross)**profile)*texture
        relief = np.maximum(relief, ridge)
    # Multiscale ridged erosion adds small crags and channels without real DEM.
    for scale, weight in [(1.35, .54), (2.85, .28), (5.7, .12), (12.0, .046), (22, .021)]:
        a, b, c = rng.uniform(0, 6, 3)
        g = .48*np.sin(scale*(.83*x + .56*y) + a) + .52*np.sin(scale*(.27*x - .96*y) + b)
        ground += grit*weight*(.9 - 1.85*np.abs(g + .29*np.sin(scale*(.70*x - .58*y) + c)))
    cy = {"vambril": 6.25, "thimbrake": 3.85, "purliven": 5.22}[key]
    # Run the existing erosion through the added scree too, and fade into
    # the undisturbed DEM around the feature rather than flattening its base.
    fade = np.clip(2.1*(1-(x/3.1)**2-((y-cy)/3.5)**2), 0, 1)
    scree = .19*(ground-base) + 9*np.sin(7*x+2*y)*np.sin(4.6*y-2*x)
    elevation = ground + relief
    elevation += np.maximum(landmark(key, x, y)+scree-elevation, 0)*fade
    return np.ascontiguousarray(elevation, dtype="<f4"), cell


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mountains", nargs="*", metavar="MOUNTAIN")
    args = parser.parse_args()
    unknown = set(args.mountains) - SCENES.keys()
    if unknown:
        parser.error("unknown mountain: " + ", ".join(sorted(unknown)))
    size = 4096
    with tempfile.TemporaryDirectory(prefix="alpine-panorama-") as work:
        work = Path(work)
        renderer = work / "sky"
        subprocess.run(["g++", "-O3", "-ffast-math", "-fopenmp", "-std=c++17",
                        str(ROOT / "art/sky.cpp"), "-o", str(renderer)], check=True)
        for key in args.mountains or SCENES:
            dem, cell = heightfield(key)
            raw, rgba = work / "terrain.raw", work / "range.rgba"
            dem.tofile(raw)
            h, w = dem.shape
            alt, amplify, snowline, sun, elev, mode = SCENES[key]
            cmd = [renderer, raw, h, w, (w-1)/2, (h-1)/2, 1/cell, 1/cell,
                   alt, 0, amplify, snowline, sun, elev, mode, size, rgba]
            subprocess.run(list(map(str, cmd)), check=True)
            image = Image.frombytes("RGBA", (size, size*3//8), rgba.read_bytes())
            framed = Image.new("RGBA", image.size)
            framed.paste(image, (0, 2*FRAMING_ROWS[key]))
            framed.resize((size//2, size*3//16), Image.Resampling.LANCZOS).save(
                ROOT / "public/assets" / (key + ".webp"), quality=92, method=5)
            print(key, flush=True)


if __name__ == "__main__":
    main()
