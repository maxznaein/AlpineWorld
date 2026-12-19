"""Plain Python (no Unreal): synthesises the two loops the playable needs, wind past the ears and the hiss of edges on
groomed snow, so no sound files have to be downloaded. python -I make_vento_sounds.py -> SourceArt/Vento/Audio/*.wav"""
import math, os, random, struct, wave

RATE, SECONDS, FADE = 22050, 4, 4410
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'SourceArt', 'Vento', 'Audio')


def loop(samples):
    """Cross-fade the tail into the head so the loop has no click, then normalise."""
    n = len(samples) - FADE
    out = [samples[i] if i >= FADE else samples[i] * i / FADE + samples[n + i] * (1 - i / FADE) for i in range(n)]
    peak = max(abs(v) for v in out) or 1.0
    return [v / peak * .9 for v in out]


def wind(rng):
    low = slow = 0.0; out = []
    for i in range(RATE * SECONDS + FADE):
        w = rng.uniform(-1, 1)
        low += (w - low) * .06; slow += (w - slow) * .004            # a rumble with a soft whistle over it
        gust = 1 + .35 * math.sin(i / RATE * 2 * math.pi / SECONDS) + .2 * math.sin(i / RATE * 2 * math.pi * 3 / SECONDS)
        out.append((low + 4 * slow) * gust)
    return loop(out)


def carve(rng):
    last = grain = 0.0; out = []
    for i in range(RATE * SECONDS + FADE):
        w = rng.uniform(-1, 1); high = w - last; last = w                # hiss: the low end taken out
        if i % 37 == 0: grain = rng.uniform(.45, 1)                      # crystals breaking: quick uneven loudness
        out.append(high * grain)
    return loop(out)


def save(name, samples):
    os.makedirs(OUT, exist_ok=True)
    with wave.open(os.path.join(OUT, name), 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE)
        f.writeframes(b''.join(struct.pack('<h', int(v * 32767)) for v in samples))
    assert len(samples) == RATE * SECONDS and abs(samples[0] - samples[-1]) < .5, name


if __name__ == '__main__':
    rng = random.Random(9)
    save('S_Vento_Wind.wav', wind(rng)); save('S_Vento_Carve.wav', carve(rng))
    print('vento sounds ok ->', os.path.normpath(OUT))
