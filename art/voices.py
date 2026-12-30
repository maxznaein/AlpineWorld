"""Records the spoken lines that have no recording yet, with Kokoro (Apache 2.0).

  node tools/voice-lines.mjs > lines.json
  python -m pip install kokoro-onnx soundfile        (and ffmpeg)
  python art/voices.py lines.json MODEL_DIR [part/parts]

MODEL_DIR holds kokoro-v1.0.onnx and voices-v1.0.bin from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
"""
import json, re, subprocess, sys
from pathlib import Path
import numpy as np
import kokoro_onnx, onnxruntime

OUT = Path(__file__).parent.parent / 'public/assets/voices'
# voice, its own pitch in Hz, the pitch wanted, letters a second. The people of the story keep the pitch and pace of their first recordings.
PITCH = dict(af_alloy=152, af_aoede=186, af_bella=206, af_heart=209, af_kore=160, af_nova=166, af_river=188, af_sarah=194, af_sky=164,
    am_adam=119, am_echo=112, am_eric=166, am_fenrir=146, am_liam=130, am_michael=125, am_onyx=92, am_puck=119, bf_alice=238, bf_emma=183,
    bf_isabella=212, bf_lily=197, bm_daniel=134, bm_fable=136, bm_george=150, bm_lewis=91, ff_siwis=200)
CAST = {
    'dad': ('am_echo', 99, 13.1), 'mum': ('af_nova', 157, 16.2), 'lena': ('af_aoede', 187, 15.1), 'marta': ('af_sky', 180, 17), 'margit': ('af_alloy', 158, 15.9),
    'ilaria': ('af_river', 188, 14), 'hannes': ('am_adam', 108, 13.4), 'davide': ('am_fenrir', 144, 15.9), 'patrol': ('am_fenrir', 144, 15.9), 'dana': ('af_sarah', 180, 14),
    'gamper': ('am_eric', 158, 14.8), 'gerard': ('am_puck', 96, 13.2), 'morag': ('bf_emma', 192, 14.1), 'kenji': ('am_puck', 125, 13), 'corinne': ('ff_siwis', 200, 15), 'school': ('af_bella', 206, 16),
    'Ansel, hut cook': ('bm_george', 140, 15), 'Oda': ('bf_lily', 200, 16), 'Liv, Oda’s sister': ('bf_isabella', 205, 15), 'Patroller Ivo': ('am_michael', 122, 16),
    'Ivo': ('am_michael', 122, 16), 'Berta': ('bf_emma', 172, 16), 'Milo': ('am_eric', 172, 17), 'Greta': ('bf_alice', 245, 16), 'Marta': ('af_kore', 165, 16),
    'Runa, vet': ('af_heart', 205, 15), 'Teodor': ('bm_fable', 130, 15), 'Nils': ('am_liam', 132, 16), 'Lotte, baker': ('bf_emma', 190, 16), 'Rasmus': ('am_puck', 122, 16),
    'Lotte’s brother': ('bm_daniel', 132, 16), 'Guide Sunniva': ('af_sarah', 190, 16), 'Emil': ('am_liam', 140, 17), 'Old Henrik': ('bm_lewis', 88, 13),
    'Karl': ('bm_george', 145, 17), 'Alma, beekeeper': ('bf_isabella', 195, 14), 'Vidar': ('am_onyx', 92, 14), 'Tove': ('af_bella', 210, 17),
    'Tilde, film cutter': ('af_heart', 200, 15), 'Una, postmistress': ('bf_emma', 178, 16), 'The lampkeeper': ('bm_lewis', 92, 13), 'Fenna': ('bf_lily', 205, 16),
    'Coastguard Jonna': ('af_kore', 160, 16), 'Pieter': ('bm_daniel', 138, 17), 'Joost': ('am_eric', 160, 17), 'Bram, auctioneer': ('bm_fable', 136, 18),
    'Maud': ('bf_isabella', 200, 15), 'Captain Wessel': ('am_onyx', 88, 13), 'Ida and Bo': ('af_river', 192, 16), 'Nel, at the summit lamp': ('bf_lily', 210, 15.5),
}
OTHERS = [('bf_emma', 180, 16), ('am_michael', 125, 16), ('af_kore', 165, 16), ('bm_george', 145, 16), ('bf_lily', 198, 16), ('bm_daniel', 134, 16)]


def aloud(text):
    """The words as they are said: units written out, one kind of apostrophe."""
    text = text.replace('’', "'").replace('“', '').replace('”', '').replace(' km/h', ' kilometres an hour')
    return re.sub(r'\b([Pp])iste', r'\1eest', re.sub(r'\bVerrou\b', 'Verroo', text))


def record(k, who, text, path, turn):
    voice, want, pace = CAST.get(who) or OTHERS[turn % len(OTHERS)]
    if who not in CAST and not who.startswith('the one who waits'):
        raise SystemExit('Nobody is cast as ' + who)
    bend, lang, said = want / PITCH[voice], 'en-gb' if voice[0] == 'b' else 'en-us', aloud(text)
    # A voice speaks some 16.8 letters a second by itself; playing it faster or slower to bend the pitch changes that too.
    x, rate = k.create(said, voice=voice, speed=float(np.clip(pace / 16.8 / bend, .75, 1.2)), lang=lang)
    loud = np.sqrt((x ** 2).mean())
    x = np.clip(x * .105 / max(loud, 1e-4), -.97, .97).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(round(rate * bend)), '-ac', '1', '-i', '-', '-ar', '24000', '-b:a', '32k', str(path)],
                   input=x.tobytes(), check=True)


if __name__ == '__main__':
    lines, models = json.load(open(sys.argv[1])), Path(sys.argv[2])
    part, parts = map(int, (sys.argv[3] if len(sys.argv) > 3 else '0/1').split('/'))
    o = onnxruntime.SessionOptions()
    o.intra_op_num_threads = 2
    k = kokoro_onnx.Kokoro.from_session(onnxruntime.InferenceSession(str(models / 'kokoro-v1.0.onnx'), o), str(models / 'voices-v1.0.bin'))
    for i, (name, (who, text)) in enumerate(lines):
        path = OUT / (name + '.mp3')
        if i % parts == part and not path.exists():
            record(k, who, text, path, i)
            print(name, who, text[:50], flush=True)
