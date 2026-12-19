"""The phone: story calls, a music player and who nearby can hear it. NEW for the Unreal playable, not ported.

AlpineWorld 2.10 has no phone: its stories only show a "text" line in a scene (career.js, saga.js `labels`).
Docs/FEATURE-PLAN.md section 3 asks for one, so this is a fresh design in the game's own manner: plain dicts,
a step(dt) clock, nothing drawn. The callers are the people of the two stories, with their names and jobs
copied exactly from career.js `cast` (One winter at Vento) and saga.js `people` (Fall Line); the test reads
both from node and checks every name, every story moment a call hangs on, and the timed-run rule.

Units: metres, seconds, decibels (dB SPL). Positions are [x, y, z] in metres, any axes (only distances are used).

1. Calls.  story_moment(phone, story, moment, when) is called by the story when an item of its script starts
   ('before') or finishes ('after'); a call in CALLS hung on that moment is queued to ring `delay` seconds later,
   once per save (phone['done']).  A ringing call rings for RING_S = 20 s, then it is missed and the caller
   leaves a voicemail.  answer() picks up: the lines play one after another, each for
   max(LINE_MIN_S = 2 s, characters / CHARS_PER_S = 15) seconds, then the call ends.  decline() sends the caller
   to voicemail at once.  While a timed race or a lesson drill is on (set_activity('race' | 'drill'),
   activity_for() tells which a script item is: trails.js timed() modes race / slalom / downhill, or a saga
   lesson) nothing rings: a due call waits in the queue, and an 'after' call that is ringing or being talked
   is cut off and goes back to the front of the queue (it rings first after the run, from its first line).
   A 'before' call is for the brief: once a run starts it is too late, so one still waiting or ringing goes
   to voicemail (missed) and one being talked is cut off; none of them rings after the run.  A call back you
   are making is cut off too, and the missed call stays missed, to be rung back later; so does a call back
   you hang up before they pick up.  When the run ends the held calls ring AFTER_ACTIVITY_S = 4 s later.
   Two calls never ring at once: after one ends (answered, declined, rung out, or sent to voicemail by
   do-not-disturb) the next waits BETWEEN_CALLS_S = 3 s.  Do-not-disturb (set_dnd) never rings: a call that
   comes due goes straight to voicemail, silently, and counts as missed.  callback(phone, who) rings back the
   latest missed, declined or do-not-disturb caller: it rings for CALLBACK_RING_S = 6 s, then they pick up
   with their `back` lines; it is refused during a race or drill.  Times do not depend on the step: a call
   starts ringing when it falls due (the 'ring' event says when, in 'at'), rings out RING_S after that, and
   the gap is counted from when a call really ended inside a step.  step(dt) takes a finite dt >= 0 only.
   While the phone rings the music is ducked DUCK_DB = 15 dB; while a call is talked or dialled it is held
   (also if play is pressed during the call) and plays on from the moment the call ends, inside a step too,
   so its position does not depend on the step either.
2. Music.  An original catalogue (TRACKS: made-up titles and made-up bands, no real songs or artists), a
   playlist, play / pause, skip, back (restarts the track if more than BACK_RESTART_S = 3 s in, otherwise
   goes to the previous one; skip, back, set_playlist and step all report a change of track, or a restart,
   as a 'track' event, and the end of the music as 'stopped'), shuffle (Fisher-Yates with the rng; switching it on keeps the playing track
   first; when a shuffled playlist wraps it is shuffled again and never starts with the track that just
   ended), repeat (on: wrap to the start; off: stop at the end), volume 0..1 in VOLUME_STEP = 1/16 steps
   (a press moves to the next mark up or down, so from between two marks it never jumps more than one step)
   with gain 20*log10(volume) dB (half volume is -6 dB, zero is silent), and output 'earbuds' or 'speaker'.
   The ringer has its own volume (set_ring_volume, 0..1, same gain) and one of RINGTONES (set_ringtone).
3. Who can hear it.  audience(phone, sound, me, people, env) for sound 'music' or 'ring':
     level at 1 m  music SPEAKER_DB_1M = 72 dB (a phone speaker flat out), ringtone RING_DB_1M = 78 dB,
                   plus the volume gain; earbuds: nobody but you hears anything (the list is empty).
     fall-off      inverse square: level(d) = level(1 m) - 20*log10(d), so -6.02 dB per doubling of distance;
                   closer than NEAR_M = 0.25 m counts as 0.25 m.
     noise         at each listener, summed as powers (10*log10 of the sum of 10^(dB/10)):
                   QUIET_DB = 30 (still winter air); wind 35 + 30*log10(wind m/s) (56 dB at 5 m/s,
                   65 at 10, 74 at 20; none at 0); every source in env['sources'] with its own level at 1 m
                   falling off the same way: lift_drive() LIFT_DRIVE_DB = 85 at 1 m (65 dB at 10 m),
                   crowd(n) VOICE_DB = 60 per talking person at 1 m + 10*log10(n) (nobody: silent).
     cabins        a person, the phone or a source can be inside a gondola cabin (its id).  Each cabin wall
                   between sound and ear takes CABIN_WALL_DB = 25 dB off, inside a cabin the hum of the haul
                   rope is CABIN_HUM_DB = 50 dB, and the closed cabin keeps the phone's sound within
                   CABIN_REVERB_DB = 6 dB of its 1 m level everywhere inside.  Everyone in the same cabin as
                   a playing speaker hears it, however quiet.
     hearing       signal-to-noise snr = level - noise.  Heard when level >= HEARING_FLOOR_DB = 20 and
                   snr >= HEAR_SNR_DB = -6 (you can tell something is playing under the wind); the song
                   (or ringtone) is made out when also snr >= MAKE_OUT_SNR_DB = 6.  loudness: 'faint' below
                   that, 'clear', 'loud' from LOUD_SNR_DB = 18.
   my_ears() is the same for the phone's owner: earbuds play EARBUD_DB = 82 dB at full volume into a seal
   that keeps EARBUD_SEAL_DB = 12 dB of the outside out; on the speaker the phone is HOLD_M = 0.4 m away.

shortcut: no audio is played here (Unreal's MetaSounds does that from the levels); no ringing cadence (the
ringtone is treated as one steady tone), no reflections off the snow or buildings, no head shadow, and the
wind is one speed for everyone.  Texts, camera, map and the other phone apps are not part of this module.

Data shapes:
  phone       new_phone(): a plain dict, JSON-safe (see new_phone for every field).  load_phone(json.loads(saved))
              checks a save: missing fields get their new_phone() value, unknown call / track ids and broken
              values are dropped or put back in range; a valid save comes back unchanged.
  me, people  {'id': str, 'pos': [x, y, z], 'cabin': cabin id or None}  ('cabin' may be left out).
  env         {'wind': m/s, 'sources': [{'pos': [x, y, z], 'db': dB at 1 m, 'cabin': id or None}, ...]}.
  story item  a career.js / saga.js script entry: only 'mode' and 'lesson' are read (activity_for).
  rng         a zero-argument callable returning [0, 1), default random.random.
"""
import math
import random

# -- the numbers -------------------------------------------------------------------------------------------------
RING_S = 20.0               # a call rings this long before it is missed
CALLBACK_RING_S = 6.0       # you ring them back: they pick up after this long
BETWEEN_CALLS_S = 3.0       # gap after one call before the next queued one rings
AFTER_ACTIVITY_S = 4.0      # held calls ring this long after a race or drill ends
LINE_MIN_S = 2.0            # a spoken line lasts at least this long...
CHARS_PER_S = 15.0          # ...or its length at this many characters a second
DUCK_DB = 15.0              # music turned down while the phone rings
BACK_RESTART_S = 3.0        # 'back' later than this into a track restarts it
VOLUME_STEP = 1 / 16        # one press of a volume button

SPEAKER_DB_1M = 72.0        # music on the phone speaker at full volume, 1 m away
RING_DB_1M = 78.0           # ringtone at full ringer volume, 1 m away
EARBUD_DB = 82.0            # music in your ears at full volume
EARBUD_SEAL_DB = 12.0       # how much outside noise the earbuds keep out
HOLD_M = 0.4                # phone in your hand or chest pocket: distance to your ears
NEAR_M = 0.25               # closer than this the inverse-square law is not used

QUIET_DB = 30.0             # still winter air, nothing running
WIND_DB_1MS = 35.0          # wind noise at the ears: 35 dB at 1 m/s...
WIND_DB_PER_DECADE = 30.0   # ...+30 dB for every tenfold of wind speed
LIFT_DRIVE_DB = 85.0        # a lift's drive station (motor, gearbox, bullwheel) at 1 m
VOICE_DB = 60.0             # one person talking, 1 m away
CABIN_HUM_DB = 50.0         # inside a moving gondola cabin
CABIN_WALL_DB = 25.0        # through one cabin wall
CABIN_REVERB_DB = 6.0       # inside a closed cabin the sound never falls more than this below its 1 m level

HEARING_FLOOR_DB = 20.0     # quieter than this nobody hears it, whatever the noise
HEAR_SNR_DB = -6.0          # you can tell something is playing
MAKE_OUT_SNR_DB = 6.0       # you can tell which song it is
LOUD_SNR_DB = 18.0          # it is loud over everything else

STORIES = ('career', 'saga')
ACTIVITIES = (None, 'race', 'drill')
TIMED = ('race', 'slalom', 'downhill')     # trails.js timed(mode)

# -- who rings ---------------------------------------------------------------------------------------------------
# [name, role] exactly as career.js `cast` and saga.js `people` have them. Only the people who ring are here.
# No call comes from somebody who speaks in that item's brief (they are there in person, before or after it),
# nobody rings before the story has brought them in (spoken in, or been named in, an earlier item), and an
# 'after' call never assumes how the run went: story_moment() is not told.
CALLERS = {
    'career': {
        'margit': ['Margit Kofler', 'Operations manager'],
        'hannes': ['Hannes Pichler', 'Night groomer, member no. 7'],
        'davide': ['Davide Zanon', 'Head of patrol'],
        'ilaria': ['Ilaria Bonatti', 'Ticket office and accounts'],
    },
    'saga': {
        'dad': ['Dad', 'Ivo Rainer. Rental shop, Vento'],
        'mum': ['Mum', 'Giulia Demetz. Radiographer'],
        'marta': ['Marta Deluca', 'Physiotherapist'],
        'gamper': ['Andrea Gamper', 'Teammate'],
    },
}


def _call(id, story, moment, when, delay, who, lines, voicemail, back):
    return dict(id=id, story=story, moment=moment, when=when, delay=delay, who=who, lines=lines, voicemail=voicemail, back=back)


# A line is [speaker, text]; the speaker is the caller's key or 'you'. `moment` is the id of a script item of
# that story; 'before' rings while its brief is up (and is too late once the run starts), 'after' once it is
# done. Saga calls start at 13, when the rider would have a phone.
CALLS = (
    _call('margit-sweep', 'career', 'sweep', 'after', 25.0, 'margit',
          [['margit', 'It’s Margit. Davide’s still on the radio, so I’m ringing instead.'],
           ['margit', 'The cats go out at six. If anybody’s still on La Rocca after that, Hannes won’t stop for them. He says he will. He won’t.'],
           ['you', 'I’m down.'],
           ['margit', 'Good. Then that’s the day. Go home.']],
          'Margit. The cats go out at six. Be off La Rocca before then.',
          [['margit', 'Margit.'], ['you', 'You rang.'], ['margit', 'I did. You’re off the hill. That was all. Go home.']]),
    _call('hannes-poles', 'career', 'poles', 'before', 10.0, 'hannes',
          [['hannes', 'Hannes. I’m going to bed.'],
           ['hannes', 'The poles on the sledge. The blue ones go on the turns. The red ones bend.'],
           ['hannes', 'That’s all.']],
          'Blue poles on the turns. Red ones bend. H.',
          [['hannes', 'Hannes.'], ['you', 'About the poles.'], ['hannes', 'Blue. I said. I was asleep.']]),
    _call('hannes-sweep', 'career', 'sweep', 'before', 10.0, 'hannes',
          [['hannes', 'Hannes. I’m in the snowcat shed.'],
           ['hannes', 'On the sweep, look behind the big larches at the bottom. People sit there out of the wind and fall asleep.'],
           ['hannes', 'That’s all. I don’t like phones.']],
          'Behind the big larches. People sit there. H.',
          [['hannes', 'Hannes.'], ['you', 'You left a message.'], ['hannes', 'I know. I was there.']]),
    _call('ilaria-december', 'career', 'december', 'after', 40.0, 'ilaria',
          [['ilaria', 'It’s Ilaria at the ticket office. The Christmas week numbers are in.'],
           ['ilaria', 'I won’t read them to you on the phone. Come by. Bring biscuits, Margit ate mine.']],
          'Ilaria. Numbers are in. Biscuits, please.',
          [['ilaria', 'Ticket office.'], ['you', 'It’s me. About the numbers.'], ['ilaria', 'Biscuits first.']]),
    _call('davide-forerun', 'career', 'forerun', 'after', 30.0, 'davide',
          [['davide', 'Davide, patrol. I had the forerun on the radio. Nobody had to come and get you.'],
           ['davide', 'That’s the best thing I can say about anyone.']],
          'Davide. Nobody had to come and get you this morning. In my job that’s a good day.',
          [['davide', 'Patrol, Davide.'], ['you', 'It’s me. You called.'],
           ['davide', 'I did. Nothing’s wrong. I like to ring people when nothing’s wrong. It makes a change.']]),
    _call('dad-spray', 'saga', 'spray', 'after', 30.0, 'dad',
          [['dad', 'It’s Dad. From the shop.'],
           ['dad', 'First Tuesday. I didn’t come up. I thought you’d ski better without me at the bottom.'],
           ['dad', 'Did you?'],
           ['you', 'A bit.'],
           ['dad', 'Good. Come by after. I’ll do your edges.']],
          'It’s Dad. Nothing. Just ringing. Come by the shop, I’ll do your edges.',
          [['dad', 'Rainer Rental.'], ['you', 'Dad, it’s me.'], ['dad', 'I know it’s you. It says on the phone. Your mum set it up.']]),
    _call('mum-face', 'saga', 'face', 'after', 45.0, 'mum',
          [['mum', 'It’s Mum. We watched. Your father stood up for the whole run.'],
           ['mum', 'He hasn’t sat down since. I say your knees looked fine. That’s my department.']],
          'Mum. We watched. Ring when you’re at the hotel, not from the bus.',
          [['mum', 'Hello, love.'], ['you', 'You called.'],
           ['mum', 'I did. Your father made me. He’s right here pretending he isn’t.']]),
    _call('dad-inspect', 'saga', 'inspect', 'before', 10.0, 'dad',
          [['dad', 'It’s Dad. Your mum said ring, so I’m ringing.'],
           ['dad', 'Did you find the note?'],
           ['you', 'Green wax. Minus eight.'],
           ['dad', 'Good. Go on, then.']],
          'Dad. Your mum said ring. Did you find the note? That’s all.',
          [['dad', 'Rainer.'], ['you', 'You rang.'], ['dad', 'Your mum said ring. I rang. Did you find the note?']]),
    _call('marta-coppa', 'saga', 'coppa', 'after', 60.0, 'marta',
          [['marta', 'Marta. I wasn’t there. I don’t do downhills, I do what comes after them.'],
           ['marta', 'Ice, twenty minutes, now, whatever the clock says. Leg up, higher than your heart.']],
          'Marta. Ice, twenty minutes. Leg up. Whatever the clock says.',
          [['marta', 'Marta.'], ['you', 'About the ice.'], ['marta', 'Twenty minutes. Then tell me how it feels. Not how the race went. How it feels.']]),
    _call('marta-tasman', 'saga', 'tasman', 'before', 10.0, 'marta',
          [['marta', 'Marta. Lena says you’re on a wind hold.'],
           ['marta', 'Don’t stand still in the cold with that knee. Walk about, boots loose, ten squats every quarter of an hour.']],
          'Marta. Wind hold means walk about. Boots loose. Squats.',
          [['marta', 'Marta.'], ['you', 'About the squats.'], ['marta', 'Ten. Every quarter of an hour. I’ll know.']]),
    _call('gamper-again', 'saga', 'again', 'after', 30.0, 'gamper',
          [['gamper', 'Gamper. I was at the finish.'],
           ['gamper', 'Whatever the board says, you came round the corner. We’re getting pizza. Don’t argue.']],
          'Gamper. I was at the finish. Ring me, we’re getting pizza.',
          [['gamper', 'Pronto.'], ['you', 'Pizza?'], ['gamper', 'Already ordered. Two. One’s yours. I’m not promising anything.']]),
    _call('mum-games', 'saga', 'games', 'before', 10.0, 'mum',
          [['mum', 'It’s Mum. We’re at the fence. Your father has his stopwatch.'],
           ['mum', 'I’m not saying anything else. I’ll only cry.']],
          'Mum. We’re at the fence. That’s all.',
          [['mum', 'Hello, love.'], ['you', 'You rang.'], ['mum', 'I did. I said I wouldn’t. Your father says it’s minus four.']]),
)
CALL_BY_ID = {c['id']: c for c in CALLS}

# -- the music ---------------------------------------------------------------------------------------------------
# Made up for the game: no real song or band. [id, title, band, seconds].
TRACKS = (
    ['t01', 'Tower Six Is Leaking', 'The Piste Hands', 184],
    ['t02', 'Half Eleven', 'Ottavia Rue', 201],
    ['t03', 'Diesel at Four', 'Snowcat Radio Club', 236],
    ['t04', 'Groomed Till Nine', 'Fernhalde Brass', 172],
    ['t05', 'The Button Lift Waltz', 'Fernhalde Brass', 158],
    ['t06', 'Four Tenths', 'Lodovica Fenn', 219],
    ['t07', 'Snow Gun Lullaby', 'Ottavia Rue', 193],
    ['t08', 'Bar Sport, Thursday', 'The Piste Hands', 207],
    ['t09', 'Föhn Over the Pass', 'Snowcat Radio Club', 245],
    ['t10', 'Last Chair, Lights On', 'Lodovica Fenn', 226],
)
TRACK_BY_ID = {t[0]: t for t in TRACKS}
RINGTONES = ('Gondola Chime', 'Cowbell Morning', 'Ticket Office Bell')


def clamp(x, a=0.0, b=1.0): return min(b, max(a, x))


def new_phone():
    """A fresh phone. Every field is plain data, so a phone saves as JSON."""
    return dict(
        t=0.0,                      # seconds since the phone was made (step() moves it)
        activity=None,              # None, 'race' or 'drill'
        dnd=False,                  # do not disturb
        output='speaker',           # 'speaker' or 'earbuds' (music and ringtone both)
        ring_volume=1.0, ringtone=RINGTONES[0],
        call=None,                  # the call in progress: id, story, who, phase, left, line, lines, back (and undo)
        queue=[],                   # calls waiting to ring: {'id', 'due'}
        free_at=0.0,                # nothing rings before this time
        done=[],                    # calls already queued once
        log=[],                     # {'id', 'story', 'who', 'at', 'outcome', 'returned'}
        voicemail=[],               # {'id', 'story', 'who', 'at', 'text', 'heard'}
        music=dict(playlist=[t[0] for t in TRACKS], order=list(range(len(TRACKS))), pos=0, at=0.0,
                   playing=False, held=False, shuffle=False, repeat=True, volume=.5),
    )


def _num(x, default, lo=-math.inf, hi=math.inf):
    """x as a finite number clamped to [lo, hi], or default if it is not one."""
    return min(hi, max(lo, float(x))) if isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) else default


def _known(x, table):
    return isinstance(x, str) and x in table


def load_phone(data):
    """A phone from saved data (json.loads of a saved phone), checked: anything missing gets new_phone()'s value,
    and anything this version does not know (a call or track id from another version, a broken field) is
    dropped or put back in range, so a save never makes step() fail. A valid save comes back unchanged."""
    ph = new_phone()
    d = data if isinstance(data, dict) else {}
    ph['t'] = _num(d.get('t'), 0.0)
    ph['activity'] = d.get('activity') if d.get('activity') in ACTIVITIES else None
    ph['dnd'] = bool(d.get('dnd', False))
    ph['output'] = d.get('output') if d.get('output') in ('speaker', 'earbuds') else 'speaker'
    ph['ring_volume'] = _num(d.get('ring_volume'), 1.0, 0.0, 1.0)
    ph['ringtone'] = d.get('ringtone') if d.get('ringtone') in RINGTONES else RINGTONES[0]
    ph['free_at'] = _num(d.get('free_at'), 0.0)
    ph['done'] = [i for i in d['done'] if _known(i, CALL_BY_ID)] if isinstance(d.get('done'), list) else []
    ph['queue'] = [dict(id=q['id'], due=_num(q.get('due'), ph['t'])) for q in d.get('queue', []) if isinstance(q, dict) and _known(q.get('id'), CALL_BY_ID)] \
        if isinstance(d.get('queue'), list) else []
    keep = {}                                       # old log index -> new, for a call back's undo list
    for k, e in enumerate(d.get('log', []) if isinstance(d.get('log'), list) else []):
        if isinstance(e, dict) and _known(e.get('id'), CALL_BY_ID):
            c = CALL_BY_ID[e['id']]
            keep[k] = len(ph['log'])
            ph['log'].append(dict(id=c['id'], story=c['story'], who=c['who'], at=_num(e.get('at'), ph['t']),
                                  outcome=e.get('outcome'), returned=bool(e.get('returned', False))))
    for v in d.get('voicemail', []) if isinstance(d.get('voicemail'), list) else []:
        if isinstance(v, dict) and _known(v.get('id'), CALL_BY_ID):
            c = CALL_BY_ID[v['id']]
            ph['voicemail'].append(dict(id=c['id'], story=c['story'], who=c['who'], at=_num(v.get('at'), ph['t']),
                                        text=v['text'] if isinstance(v.get('text'), str) else c['voicemail'], heard=bool(v.get('heard', False))))
    c = d.get('call')
    if isinstance(c, dict) and _known(c.get('id'), CALL_BY_ID) and c.get('phase') in ('ringing', 'dialling', 'talking'):
        src = CALL_BY_ID[c['id']]
        back = bool(c.get('back', False))
        lines = _lines(src['back'] if back else src['lines'])
        call = dict(id=src['id'], story=src['story'], who=src['who'], phase=c['phase'],
                    left=_num(c.get('left'), 0.0), line=int(_num(c.get('line'), 0, 0, len(lines) - 1)), lines=lines, back=back)
        if back: call['undo'] = [keep[k] for k in (c.get('undo') if isinstance(c.get('undo'), list) else []) if isinstance(k, int) and k in keep]
        ph['call'] = call
    m, sm = ph['music'], d.get('music') if isinstance(d.get('music'), dict) else {}
    if isinstance(sm.get('playlist'), list):
        m['playlist'] = [i for i in sm['playlist'] if _known(i, TRACK_BY_ID)]
    n = len(m['playlist'])
    order = sm.get('order')
    m['order'] = list(order) if isinstance(order, list) and all(isinstance(i, int) for i in order) and sorted(order) == list(range(n)) and len(sm['playlist']) == n else list(range(n))
    m['pos'] = int(_num(sm.get('pos'), 0, 0, max(n - 1, 0)))
    m['at'] = _num(sm.get('at'), 0.0, 0.0, now_playing(ph)[3] if n else 0.0)
    m['playing'] = bool(sm.get('playing', False)) and n > 0
    for k in ('shuffle', 'repeat'): m[k] = bool(sm.get(k, m[k]))
    m['volume'] = _num(sm.get('volume'), m['volume'], 0.0, 1.0)
    _hold(ph)
    return ph


def caller_name(story, who):
    return CALLERS[story][who][0]


def line_seconds(text):
    return max(LINE_MIN_S, len(text) / CHARS_PER_S)


def activity_for(item):
    """What a story script item does to the phone: 'drill' for a lesson, 'race' for a timed run, else None."""
    if item.get('lesson'): return 'drill'
    if item.get('mode') in TIMED: return 'race'
    return None


# -- calls -------------------------------------------------------------------------------------------------------
def story_moment(phone, story, moment, when='after'):
    """The story reached `moment` (a script item id), 'before' or 'after' it. Queues its calls; returns their ids."""
    assert story in STORIES and when in ('before', 'after'), (story, when)
    got = []
    for c in CALLS:
        if c['story'] == story and c['moment'] == moment and c['when'] == when and c['id'] not in phone['done']:
            phone['done'].append(c['id'])
            phone['queue'].append(dict(id=c['id'], due=phone['t'] + c['delay']))
            got.append(c['id'])
    return got


def _lines(lines):
    """A copy of a call's lines for the phone, so nothing done to the call in progress changes CALLS."""
    return [list(l) for l in lines]


def _log(phone, c, outcome, at=None):
    phone['log'].append(dict(id=c['id'], story=c['story'], who=c['who'], at=phone['t'] if at is None else at,
                             outcome=outcome, returned=False))


def _voicemail(phone, c, events, outcome, at=None):
    at = phone['t'] if at is None else at
    _log(phone, c, outcome, at)
    phone['voicemail'].append(dict(id=c['id'], story=c['story'], who=c['who'], at=at, text=c['voicemail'], heard=False))
    events.append(dict(type='voicemail', id=c['id'], who=c['who'], outcome=outcome))


def _gap(phone, at=None):
    """A call ended at `at` (default now): nothing rings for BETWEEN_CALLS_S."""
    phone['free_at'] = max(phone['free_at'], (phone['t'] if at is None else at) + BETWEEN_CALLS_S)


def _hold(phone):
    """The music is held while a call is being talked or dialled, whenever play was pressed."""
    c, m = phone['call'], phone['music']
    m['held'] = bool(m['playing'] and c and c['phase'] in ('talking', 'dialling'))


def _end(phone, events, reason, at=None):
    c = phone['call']; phone['call'] = None
    _gap(phone, at)
    _hold(phone)
    events.append(dict(type='end', id=c['id'], who=c['who'], reason=reason))


def _talk(phone, events):
    c = phone['call']
    c['phase'] = 'talking'; c['line'] = 0; c['left'] += line_seconds(c['lines'][0][1])
    _hold(phone)
    events.append(dict(type='line', id=c['id'], who=c['lines'][0][0], text=c['lines'][0][1]))


def answer(phone):
    """Pick up the ringing call. Returns the events (the first line), or None if nothing is ringing."""
    c = phone['call']
    if not c or c['phase'] != 'ringing': return None
    _log(phone, CALL_BY_ID[c['id']], 'answered')
    c['left'] = 0.0
    events = [dict(type='answer', id=c['id'], who=c['who'])]
    _talk(phone, events)
    return events


def decline(phone):
    """Send the ringing call to voicemail. Returns the events, or None if nothing is ringing."""
    c = phone['call']
    if not c or c['phase'] != 'ringing': return None
    events = []
    phone['call'] = None
    _gap(phone)
    _voicemail(phone, CALL_BY_ID[c['id']], events, 'declined')
    return events


def hang_up(phone):
    """End the call being talked or dialled. Returns the events, or None if there is none. A call back you give up
    on before they pick up has not reached them: the missed call stays missed, to be rung back later."""
    c = phone['call']
    if not c or c['phase'] == 'ringing': return None
    if c['phase'] == 'dialling': _reopen(phone, c)
    events = []
    _end(phone, events, 'hung up')
    return events


def _reopen(phone, c):
    """A call back that did not get through: the missed calls it was ringing back are missed again."""
    for k in c.get('undo', ()): phone['log'][k]['returned'] = False


def missed(phone):
    """Missed, declined and do-not-disturb calls not yet rung back, newest first."""
    return [e for e in reversed(phone['log']) if e['outcome'] in ('missed', 'declined', 'dnd') and not e['returned']]


def callback(phone, who):
    """Ring back `who` (a caller key with a missed call). False if there is none, a call is on, or you're racing."""
    if phone['call'] or phone['activity']: return False
    for e in missed(phone):
        if e['who'] == who:
            c = CALL_BY_ID[e['id']]
            undo = []                                   # the entries this rings back, reopened if a run cuts it off
            for k, x in enumerate(phone['log']):
                if x['who'] == who and x['story'] == c['story'] and not x['returned']:
                    x['returned'] = True; undo.append(k)
            _log(phone, c, 'callback')
            phone['call'] = dict(id=c['id'], story=c['story'], who=who, phase='dialling', left=CALLBACK_RING_S, line=0,
                                 lines=_lines(c['back']), back=True, undo=undo)
            _hold(phone)
            return True
    return False


def play_voicemail(phone, i):
    """The text of voicemail i (marks it heard)."""
    v = phone['voicemail'][i]; v['heard'] = True
    return v['text']


def set_dnd(phone, on):
    """Do not disturb. Turned on while ringing, the call goes to voicemail. Returns the events."""
    phone['dnd'] = bool(on)
    events = []
    c = phone['call']
    if on and c and c['phase'] == 'ringing':
        phone['call'] = None
        _gap(phone)
        _voicemail(phone, CALL_BY_ID[c['id']], events, 'dnd')
    return events


def set_activity(phone, kind):
    """A timed race or a lesson drill starts ('race' / 'drill') or ends (None). Returns the events."""
    assert kind in ACTIVITIES, kind
    events = []
    was = phone['activity']; phone['activity'] = kind
    c = phone['call']
    if kind and c:
        if c.get('back'):                               # your own call back: cut off, and still to ring back
            _reopen(phone, c)
            _end(phone, events, kind)
        elif CALL_BY_ID[c['id']]['when'] == 'before':   # a call for the brief: too late now the run is on
            if c['phase'] == 'ringing':
                phone['call'] = None
                _voicemail(phone, CALL_BY_ID[c['id']], events, 'missed')
            else: _end(phone, events, kind)
        else:                                           # theirs: stop it and ring again, first, after the run
            if c['phase'] == 'ringing': phone['call'] = None
            else: _end(phone, events, kind)
            first = min([q['due'] for q in phone['queue']] + [phone['t']])
            phone['queue'].insert(0, dict(id=c['id'], due=first))
            events.append(dict(type='held', id=c['id'], who=c['who']))
    if kind:                                            # 'before' calls not yet rung are too late as well
        for q in [q for q in phone['queue'] if CALL_BY_ID[q['id']]['when'] == 'before']:
            phone['queue'].remove(q)
            _voicemail(phone, CALL_BY_ID[q['id']], events, 'missed')
    if was and not kind:
        phone['free_at'] = max(phone['free_at'], phone['t'] + AFTER_ACTIVITY_S)
    return events


def _ring_next(phone, events):
    while phone['call'] is None and phone['activity'] is None and phone['t'] >= phone['free_at']:
        due = [q for q in phone['queue'] if q['due'] <= phone['t']]
        if not due: return
        q = min(due, key=lambda q: q['due'])        # earliest due; the queue order breaks ties
        phone['queue'].remove(q)
        c = CALL_BY_ID[q['id']]
        start = max(q['due'], phone['free_at'])     # when it began to ring, inside this step
        if phone['dnd']:
            _voicemail(phone, c, events, 'dnd', start)
            _gap(phone, start)
            continue
        if start + RING_S <= phone['t']:            # a long step: it rang out inside it
            _voicemail(phone, c, events, 'missed', start + RING_S)
            _gap(phone, start + RING_S)
            continue
        phone['call'] = dict(id=c['id'], story=c['story'], who=c['who'], phase='ringing', left=start + RING_S - phone['t'],
                             line=0, lines=_lines(c['lines']), back=False)
        events.append(dict(type='ring', id=c['id'], who=c['who'], name=caller_name(c['story'], c['who']), at=start))


# -- music -------------------------------------------------------------------------------------------------------
def now_playing(phone):
    """The current track [id, title, band, seconds], or None with an empty playlist."""
    m = phone['music']
    return TRACK_BY_ID[m['playlist'][m['order'][m['pos']]]] if m['playlist'] else None


def _shuffled(idx, rng):
    idx = list(idx)
    for i in range(len(idx) - 1, 0, -1):
        j = int(rng() * (i + 1)); idx[i], idx[j] = idx[j], idx[i]
    return idx


def _track(phone, events):
    """The track to play changed, or starts again from 0: tell whoever plays the sound."""
    events.append(dict(type='track', id=now_playing(phone)[0]))


def set_playlist(phone, ids, rng=random.random):
    """A new playlist, from its first track (shuffled if shuffle is on). Returns the events: 'track', or
    'stopped' when the new playlist is empty."""
    for i in ids: assert i in TRACK_BY_ID, i
    m = phone['music']
    m['playlist'] = list(ids); m['pos'] = 0; m['at'] = 0.0
    m['order'] = _shuffled(range(len(ids)), rng) if m['shuffle'] else list(range(len(ids)))
    events = []
    if ids: _track(phone, events)
    else:
        m['playing'] = False; _hold(phone)
        events.append(dict(type='stopped'))
    return events


def play(phone):
    """Play (held at once if a call is on). True if there is anything to play."""
    m = phone['music']; m['playing'] = bool(m['playlist'])
    _hold(phone)
    return m['playing']


def pause(phone):
    phone['music']['playing'] = False
    _hold(phone)


def set_shuffle(phone, on, rng=random.random):
    m = phone['music']; m['shuffle'] = bool(on)
    if not m['playlist']: return
    cur = m['order'][m['pos']]
    if on: m['order'] = [cur] + _shuffled([i for i in range(len(m['playlist'])) if i != cur], rng)
    else: m['order'] = list(range(len(m['playlist'])))
    m['pos'] = m['order'].index(cur)


def _next(phone, rng, events):
    m = phone['music']; m['at'] = 0.0
    if m['pos'] + 1 < len(m['order']): m['pos'] += 1
    elif m['repeat']:
        last = m['order'][m['pos']]
        if m['shuffle']:
            m['order'] = _shuffled(range(len(m['playlist'])), rng)
            if len(m['order']) > 1 and m['order'][0] == last: m['order'][0], m['order'][1] = m['order'][1], m['order'][0]
        m['pos'] = 0
    else:
        m['pos'] = 0; m['playing'] = False; _hold(phone)
        events.append(dict(type='stopped')); return
    _track(phone, events)


def skip(phone, rng=random.random):
    """Next track. Returns the events."""
    events = []
    if phone['music']['playlist']: _next(phone, rng, events)
    return events


def back(phone):
    """Back to the start of the track, or to the one before. Returns the events (a 'track', also when the same
    track starts again)."""
    m = phone['music']; events = []
    if not m['playlist']: return events
    if m['at'] > BACK_RESTART_S: pass
    elif m['pos'] > 0: m['pos'] -= 1
    elif m['repeat']: m['pos'] = len(m['order']) - 1
    m['at'] = 0.0
    _track(phone, events)
    return events


def set_volume(phone, v):
    phone['music']['volume'] = clamp(v)


def volume_up(phone):
    """One step up, onto the next 1/16 mark above (from between two marks, the upper one)."""
    set_volume(phone, (math.floor(phone['music']['volume'] / VOLUME_STEP + 1e-9) + 1) * VOLUME_STEP)


def volume_down(phone):
    """One step down, onto the next 1/16 mark below (from between two marks, the lower one)."""
    set_volume(phone, (math.ceil(phone['music']['volume'] / VOLUME_STEP - 1e-9) - 1) * VOLUME_STEP)


def set_output(phone, output):
    assert output in ('speaker', 'earbuds'), output
    phone['output'] = output


def set_ring_volume(phone, v):
    """The ringer, 0..1 like the music volume (0 rings silently)."""
    phone['ring_volume'] = clamp(v)


def set_ringtone(phone, name):
    assert name in RINGTONES, name
    phone['ringtone'] = name


# -- the clock ---------------------------------------------------------------------------------------------------
def step(phone, dt, rng=random.random):
    """Moves the phone on dt seconds: the song plays on, calls ring out, lines are spoken, held calls ring.
    Returns a list of events, each a dict with 'type' ring / line / end / voicemail / held / track / stopped.
    dt must be a finite number of seconds, 0 or more (ValueError otherwise; the phone is left as it was)."""
    if not (isinstance(dt, (int, float)) and 0 <= dt < math.inf):
        raise ValueError('step: dt must be finite and >= 0, not %r' % (dt,))
    events = []
    t0 = phone['t']
    phone['t'] += dt
    m = phone['music']
    _hold(phone)
    held_from = t0 if m['held'] else None           # the music is held from t0 until the call ends
    c = phone['call']
    if c:
        c['left'] -= dt
        if c['phase'] == 'ringing' and c['left'] <= 0:  # rang out c['left'] (<= 0) seconds from now
            phone['call'] = None
            _gap(phone, phone['t'] + c['left'])
            _voicemail(phone, CALL_BY_ID[c['id']], events, 'missed', phone['t'] + c['left'])
        elif c['phase'] == 'dialling' and c['left'] <= 0:
            events.append(dict(type='answer', id=c['id'], who=c['who']))
            _talk(phone, events)
        if phone['call'] and c['phase'] == 'talking':
            while c['left'] <= 0:
                c['line'] += 1
                if c['line'] >= len(c['lines']):
                    _end(phone, events, 'done', phone['t'] + c['left'])
                    if held_from is not None and not m['held']: held_from = phone['t'] + c['left']
                    break
                c['left'] += line_seconds(c['lines'][c['line']][1])
                events.append(dict(type='line', id=c['id'], who=c['lines'][c['line']][0], text=c['lines'][c['line']][1]))
    if m['playing'] and not m['held'] and m['playlist']:     # the music plays the part of the step it was not held
        m['at'] += dt if held_from is None else phone['t'] - held_from
        while m['playing'] and m['at'] >= now_playing(phone)[3]:
            over = m['at'] - now_playing(phone)[3]
            _next(phone, rng, events)
            if m['playing']: m['at'] = over
    _ring_next(phone, events)
    return events


# -- who can hear it ---------------------------------------------------------------------------------------------
def db_sum(levels):
    """Sound levels added as powers. Nothing at all is -inf."""
    p = sum(10 ** (l / 10) for l in levels if l > -math.inf)
    return 10 * math.log10(p) if p > 0 else -math.inf


def gain_db(volume):
    return 20 * math.log10(volume) if volume > 0 else -math.inf


def fall_off(db1m, d):
    """Level d metres from a source that is db1m at 1 m: inverse square, -6.02 dB per doubling."""
    return db1m - 20 * math.log10(max(d, NEAR_M))


def wind_db(wind):
    return WIND_DB_1MS + WIND_DB_PER_DECADE * math.log10(wind) if wind > 0 else -math.inf


def walls(a, b):
    """Cabin walls between something in cabin a and an ear in cabin b (None = outside)."""
    return 0 if a == b else (a is not None) + (b is not None)


def lift_drive(pos, cabin=None): return dict(pos=list(pos), db=LIFT_DRIVE_DB, cabin=cabin)
def crowd(pos, n, cabin=None):
    """n people talking at pos. Nobody (n <= 0) is silent: -inf dB."""
    return dict(pos=list(pos), db=VOICE_DB + 10 * math.log10(n) if n > 0 else -math.inf, cabin=cabin)


def noise_at(env, pos, cabin=None):
    """The background noise (dB) at an ear at pos, inside `cabin` or outside (None)."""
    outside = walls(None, cabin) * CABIN_WALL_DB
    levels = [QUIET_DB - outside, wind_db(env.get('wind', 0)) - outside]
    for s in env.get('sources', ()):
        levels.append(fall_off(s['db'], math.dist(s['pos'], pos)) - walls(s.get('cabin'), cabin) * CABIN_WALL_DB)
    if cabin is not None: levels.append(CABIN_HUM_DB)
    return db_sum(levels)


def source_db(phone, sound):
    """What the phone puts out at 1 m on its speaker for 'music' or 'ring' (dB), -inf for nothing."""
    m = phone['music']
    if sound == 'music':
        if not (m['playing'] and not m['held'] and m['playlist']): return -math.inf
        duck = DUCK_DB if phone['call'] and phone['call']['phase'] == 'ringing' else 0.0
        return SPEAKER_DB_1M + gain_db(m['volume']) - duck
    assert sound == 'ring', sound
    return RING_DB_1M + gain_db(phone['ring_volume']) if phone['call'] and phone['call']['phase'] == 'ringing' else -math.inf


def _what(phone, sound):
    return now_playing(phone)[1] if sound == 'music' else phone['ringtone']


def _hearing(id, level, noise, cabin_mate, what):
    snr = level - noise
    hears = level > -math.inf and (cabin_mate or (level >= HEARING_FLOOR_DB and snr >= HEAR_SNR_DB))
    makes_out = hears and level >= HEARING_FLOOR_DB and snr >= MAKE_OUT_SNR_DB
    loud = 'loud' if makes_out and snr >= LOUD_SNR_DB else 'clear' if makes_out else 'faint'
    return dict(id=id, db=level, noise=noise, snr=snr, hears=hears, makes_out=makes_out, loudness=loud,
                what=what if makes_out else None)


def audience(phone, sound, me, people, env):
    """Everyone in `people` (not you) who can hear the phone's 'music' or 'ring', in the order given, each as
    {'id', 'db', 'noise', 'snr', 'hears', 'makes_out', 'loudness', 'what'} ('what' = song title or ringtone
    name when they can make it out). On earbuds, or with nothing playing, nobody."""
    src = source_db(phone, sound)
    if phone['output'] == 'earbuds' or src == -math.inf: return []
    out = []
    mine = me.get('cabin')
    for p in people:
        if p['id'] == me.get('id'): continue
        theirs = p.get('cabin')
        level = fall_off(src, math.dist(me['pos'], p['pos'])) - walls(mine, theirs) * CABIN_WALL_DB
        mate = mine is not None and mine == theirs
        if mate: level = max(level, src - CABIN_REVERB_DB)
        h = _hearing(p['id'], level, noise_at(env, p['pos'], theirs), mate, _what(phone, sound))
        if h['hears']: out.append(h)
    return out


def my_ears(phone, sound, me, env):
    """How the phone's owner hears it: in the earbuds, or from the phone in their hand."""
    src = source_db(phone, sound)
    noise = noise_at(env, me['pos'], me.get('cabin'))
    if phone['output'] == 'earbuds':
        level = src - (SPEAKER_DB_1M if sound == 'music' else RING_DB_1M) + EARBUD_DB     # same volume and ducking, in your ears
        return _hearing(me.get('id', 'you'), level, noise - EARBUD_SEAL_DB, False, _what(phone, sound) if src > -math.inf else None)
    level = fall_off(src, HOLD_M)
    return _hearing(me.get('id', 'you'), level, noise, False, _what(phone, sound) if src > -math.inf else None)


if __name__ == '__main__':                      # python -I vento_phone.py : every rule, by hand
    def run(ph, seconds, dt=.5, rng=random.random):
        ev = []
        for _ in range(int(round(seconds / dt))): ev += step(ph, dt, rng)
        return ev
    kinds = lambda ev: [e['type'] for e in ev]
    for c in CALLS:                              # every call is well formed
        assert c['who'] in CALLERS[c['story']] and c['lines'] and c['back'] and c['voicemail'], c['id']
        assert {s for s, _ in c['lines'] + c['back']} <= {c['who'], 'you'}, c['id']
    # ringing, answer, lines, end
    ph = new_phone()
    assert story_moment(ph, 'career', 'sweep', 'after') == ['margit-sweep']
    assert story_moment(ph, 'career', 'sweep', 'after') == []            # once only
    assert run(ph, 24.5) == [] and ph['call'] is None
    ev = run(ph, .5); assert kinds(ev) == ['ring'] and ev[0]['name'] == 'Margit Kofler'
    ev = answer(ph); assert kinds(ev) == ['answer', 'line'] and ph['call']['phase'] == 'talking'
    talk = sum(line_seconds(t) for _, t in CALL_BY_ID['margit-sweep']['lines'])
    ev = run(ph, math.ceil(talk / .5) * .5)
    assert kinds(ev) == ['line'] * 3 + ['end'] and ph['call'] is None and ph['log'][-1]['outcome'] == 'answered'
    assert line_seconds('Yes.') == LINE_MIN_S and line_seconds('x' * 45) == 3.0
    # missed -> voicemail -> callback
    ph = new_phone(); story_moment(ph, 'saga', 'face', 'after'); run(ph, 45)
    assert ph['call']['phase'] == 'ringing'
    ev = run(ph, RING_S); assert kinds(ev) == ['voicemail'] and ev[0]['outcome'] == 'missed' and ph['call'] is None
    assert [e['who'] for e in missed(ph)] == ['mum'] and play_voicemail(ph, 0).startswith('Mum.') and ph['voicemail'][0]['heard']
    assert not callback(ph, 'dad') and callback(ph, 'mum') and ph['call']['phase'] == 'dialling' and missed(ph) == []
    ev = run(ph, CALLBACK_RING_S); assert kinds(ev) == ['answer', 'line'] and ev[1]['text'] == 'Hello, love.'
    run(ph, 60); assert ph['call'] is None and ph['log'][-1]['outcome'] == 'callback'
    ph = new_phone(); story_moment(ph, 'saga', 'face', 'after'); run(ph, 65)       # hung up before they pick up
    assert callback(ph, 'mum') and missed(ph) == [] and kinds(hang_up(ph)) == ['end'] and [e['who'] for e in missed(ph)] == ['mum']
    assert callback(ph, 'mum'); run(ph, CALLBACK_RING_S + 1); hang_up(ph); assert missed(ph) == []   # they had picked up
    assert ph['call'] is None and story_moment(ph, 'saga', 'again', 'after') and run(ph, 33) and ph['call']['lines'] is not CALL_BY_ID['gamper-again']['lines']
    # decline
    ph = new_phone(); story_moment(ph, 'saga', 'spray', 'after'); run(ph, 30)
    assert kinds(decline(ph)) == ['voicemail'] and ph['log'][-1]['outcome'] == 'declined' and missed(ph)[0]['who'] == 'dad'
    assert decline(ph) is None and answer(ph) is None and hang_up(ph) is None
    # no ringing during a race or a drill: an 'after' call is held, then rings AFTER_ACTIVITY_S after
    for kind in ('race', 'drill'):
        ph = new_phone(); story_moment(ph, 'saga', 'spray', 'after'); set_activity(ph, kind)
        assert not callback(ph, 'dad')
        assert run(ph, 120) == [] and ph['queue'] and ph['call'] is None
        set_activity(ph, None); assert run(ph, AFTER_ACTIVITY_S - .5) == []
        assert kinds(run(ph, .5)) == ['ring']
    ph = new_phone(); story_moment(ph, 'saga', 'spray', 'after'); run(ph, 32)      # ringing when the gate opens
    assert kinds(set_activity(ph, 'race')) == ['held'] and ph['queue'][0]['id'] == 'dad-spray'
    set_activity(ph, None); run(ph, AFTER_ACTIVITY_S); assert ph['call']['id'] == 'dad-spray' and ph['call']['left'] == RING_S
    answer(ph); assert kinds(set_activity(ph, 'race')) == ['end', 'held'] and ph['call'] is None  # a call is put away...
    set_activity(ph, None); ev = run(ph, AFTER_ACTIVITY_S); assert kinds(ev) == ['ring'] and ev[0]['id'] == 'dad-spray'  # ...and comes back
    # a 'before' call is for the brief: once the run starts it goes to voicemail (or is cut off) and never rings after
    for brief, pick_up in ((5, False), (12, False), (12, True)):
        ph = new_phone(); story_moment(ph, 'saga', 'games', 'before'); run(ph, brief)
        if pick_up: answer(ph)
        assert kinds(set_activity(ph, 'race')) == (['end'] if pick_up else ['voicemail']) and ph['call'] is None and ph['queue'] == []
        run(ph, 90); set_activity(ph, None); assert run(ph, 60) == []
        assert [e['who'] for e in missed(ph)] == ([] if pick_up else ['mum'])
    # held calls keep their place: the one that was ringing rings first after the run
    ph = new_phone(); story_moment(ph, 'saga', 'spray', 'after'); run(ph, 1); story_moment(ph, 'saga', 'again', 'after')
    run(ph, 31); assert ph['call']['id'] == 'dad-spray' and ph['queue'][0]['due'] == 31
    set_activity(ph, 'race'); run(ph, 30); set_activity(ph, None); ev = run(ph, AFTER_ACTIVITY_S)
    assert [(e['type'], e['id']) for e in ev] == [('ring', 'dad-spray')]
    # a run cuts off a call back you are making: the missed call can still be rung back
    ph = new_phone(); story_moment(ph, 'saga', 'face', 'after'); run(ph, 65); assert [e['who'] for e in missed(ph)] == ['mum']
    callback(ph, 'mum'); assert missed(ph) == [] and kinds(set_activity(ph, 'race')) == ['end'] and [e['who'] for e in missed(ph)] == ['mum']
    set_activity(ph, None); assert callback(ph, 'mum') and run(ph, 2) == []
    run(ph, CALLBACK_RING_S); answer(ph); run(ph, 60); assert ph['call'] is None and missed(ph) == []
    assert activity_for({'mode': 'slalom'}) == 'race' and activity_for({'mode': 'free', 'lesson': 'stop'}) == 'drill'
    assert activity_for({'mode': 'glade'}) is None and activity_for({'type': 'scene'}) is None
    # one call at a time, BETWEEN_CALLS_S apart
    for stop in (decline, lambda ph: (set_dnd(ph, True), set_dnd(ph, False))):        # do-not-disturb too
        ph = new_phone(); story_moment(ph, 'saga', 'tasman', 'before'); story_moment(ph, 'saga', 'games', 'before')
        run(ph, 10); assert ph['call']['id'] == 'marta-tasman' and [q['id'] for q in ph['queue']] == ['mum-games']
        stop(ph); assert run(ph, BETWEEN_CALLS_S - .5) == [] and kinds(run(ph, .5)) == ['ring']
    # the step size changes when events are reported, not when things happen
    for dt in (.5, 7.0, 30.0, 100.0):
        ph = new_phone(); story_moment(ph, 'career', 'sweep', 'after'); story_moment(ph, 'career', 'december', 'after')
        ev = run(ph, 140, dt)
        assert [e['at'] for e in ev if e['type'] == 'ring'][:1] in ([25.0], []) and [(v['id'], v['at']) for v in ph['voicemail']] == [
            ('margit-sweep', 45.0), ('ilaria-december', 68.0)], (dt, ph['voicemail'])
    # do not disturb: straight to voicemail, silently, counted as missed
    ph = new_phone(); set_dnd(ph, True); story_moment(ph, 'saga', 'coppa', 'after'); story_moment(ph, 'saga', 'again', 'after')
    ev = run(ph, 60); assert kinds(ev) == ['voicemail', 'voicemail'] and {e['outcome'] for e in ev} == {'dnd'}
    assert [e['who'] for e in missed(ph)] == ['marta', 'gamper'] and ph['call'] is None
    ph = new_phone(); set_dnd(ph, True); story_moment(ph, 'saga', 'tasman', 'before'); story_moment(ph, 'saga', 'games', 'before')
    run(ph, 10.5); set_dnd(ph, False); assert [v['at'] for v in ph['voicemail']] == [10.0] and run(ph, 2) == [] and kinds(run(ph, .5)) == ['ring']
    for bad in (-1, math.nan, math.inf):         # the clock only goes forward
        try: step(ph, bad); assert False, bad
        except ValueError: pass
    ph = new_phone(); story_moment(ph, 'saga', 'inspect', 'before'); run(ph, 10)
    assert kinds(set_dnd(ph, True)) == ['voicemail'] and ph['call'] is None
    # music: play, track change carries the overflow, skip, back, repeat off, volume, playlist
    ph = new_phone(); assert play(ph) and now_playing(ph)[0] == 't01'
    ev = run(ph, 185); assert kinds(ev) == ['track'] and now_playing(ph)[0] == 't02' and abs(ph['music']['at'] - 1) < 1e-9
    pause(ph); run(ph, 10); assert abs(ph['music']['at'] - 1) < 1e-9; play(ph)
    skip(ph); assert now_playing(ph)[0] == 't03' and ph['music']['at'] == 0
    run(ph, 5); assert back(ph) == [{'type': 'track', 'id': 't03'}] and ph['music']['at'] == 0
    assert back(ph) == [{'type': 'track', 'id': 't02'}]
    assert set_playlist(ph, ['t04', 't05']) == [{'type': 'track', 'id': 't04'}]; play(ph); ph['music']['repeat'] = False
    assert kinds(skip(ph)) == ['track'] and kinds(skip(ph)) == ['stopped'] and not ph['music']['playing']
    ph['music']['repeat'] = True; play(ph); skip(ph); assert now_playing(ph)[0] == 't05'; skip(ph); assert now_playing(ph)[0] == 't04'
    back(ph); assert now_playing(ph)[0] == 't05'
    set_playlist(ph, []); assert not play(ph) and now_playing(ph) is None and skip(ph) == [] and audience(ph, 'music', {'pos': [0, 0, 0]}, [], {}) == []
    ph = new_phone(); set_volume(ph, 3); assert ph['music']['volume'] == 1
    for _ in range(20): volume_down(ph)
    assert ph['music']['volume'] == 0; volume_up(ph); assert ph['music']['volume'] == VOLUME_STEP
    for x in range(0, 33):                       # on a mark: exactly one step; between two: to the nearer mark that way
        for f, d in ((volume_up, 1), (volume_down, -1)):
            set_volume(ph, x / 32); f(ph); want = clamp((math.floor(x / 2) + 1) / 16 if d > 0 else (math.ceil(x / 2) - 1) / 16)
            assert ph['music']['volume'] == want and abs(ph['music']['volume'] - x / 32) <= VOLUME_STEP, (x, d)
    assert abs(gain_db(.5) + 6.0206) < 1e-3 and gain_db(0) == -math.inf
    # shuffle: keeps the current track first, reshuffles at the wrap without repeating the last track
    rng = random.Random(4).random
    ph = new_phone(); play(ph); skip(ph); set_shuffle(ph, True, rng)
    m = ph['music']; assert m['order'][0] == 1 and sorted(m['order']) == list(range(10)) and now_playing(ph)[0] == 't02'
    for _ in range(40):
        last = m['order'][-1]; m['pos'] = 9; skip(ph, rng); assert m['order'][0] != last and sorted(m['order']) == list(range(10))
    cur = now_playing(ph); set_shuffle(ph, False); assert now_playing(ph) == cur and m['order'] == list(range(10))
    # music ducks while ringing and is held during a call, then plays on
    ph = new_phone(); play(ph); set_volume(ph, 1); story_moment(ph, 'career', 'sweep', 'after'); run(ph, 25)
    assert source_db(ph, 'music') == SPEAKER_DB_1M - DUCK_DB and source_db(ph, 'ring') == RING_DB_1M
    at = ph['music']['at']; answer(ph); run(ph, 10); assert ph['music']['at'] == at and source_db(ph, 'music') == -math.inf
    run(ph, 60); assert ph['call'] is None and ph['music']['at'] > at
    for dt in (.5, 7.5, 100.0):                  # and plays on from the moment the call ends, at any step size
        ph = new_phone(); play(ph); story_moment(ph, 'career', 'sweep', 'after'); run(ph, 25); answer(ph); run(ph, 300, dt)
        assert now_playing(ph)[0] == 't02' and abs(ph['music']['at'] - (325 - talk - 184)) < 1e-9, (dt, ph['music'])
    ph = new_phone(); story_moment(ph, 'career', 'sweep', 'after'); run(ph, 25); answer(ph); play(ph)  # play pressed during a call
    assert ph['music']['held'] and source_db(ph, 'music') == -math.inf; run(ph, 3); assert ph['music']['at'] == 0
    set_ring_volume(ph, 2); set_ringtone(ph, RINGTONES[2]); assert ph['ring_volume'] == 1 and ph['ringtone'] == 'Ticket Office Bell'
    import json                                  # a save loads back as it was; a broken one loads and runs
    assert load_phone(json.loads(json.dumps(ph))) == ph
    bad = json.loads(json.dumps(ph)); bad['queue'] = [{'id': 'nope', 'due': 1}]; del bad['free_at']; bad['music']['pos'] = 99
    bad['call']['id'] = 'nope'; ph2 = load_phone(bad); run(ph2, 400); assert now_playing(ph2) and ph2['call'] is None
    # who can hear it: inverse square, wind masking, lift and crowd, earbuds, cabins
    ph = new_phone(); play(ph); set_volume(ph, 1); me = {'id': 'you', 'pos': [0, 0, 0]}
    near = [{'id': 'p%d' % d, 'pos': [d, 0, 0]} for d in (1, 2, 4, 8, 16, 32, 64, 128, 256)]
    calm = audience(ph, 'music', me, near, {'wind': 0})
    assert abs(calm[0]['db'] - calm[1]['db'] - 20 * math.log10(2)) < 1e-9 and abs(calm[0]['db'] - 72) < 1e-9
    assert [h['id'] for h in calm] == ['p%d' % d for d in (1, 2, 4, 8, 16, 32, 64, 128)]          # 256 m: 23.8 dB, under the -6 dB mark
    assert calm[0]['loudness'] == 'loud' and calm[0]['what'] == 'Tower Six Is Leaking' and not calm[-1]['makes_out']
    windy = audience(ph, 'music', me, near, {'wind': 10})
    assert abs(noise_at({'wind': 10}, [0, 0, 0]) - db_sum([30, 65])) < 1e-9 and abs(wind_db(5) - 55.97) < .01
    assert [h['id'] for h in windy] == ['p1', 'p2', 'p4'] and [h['makes_out'] for h in windy] == [True, False, False]
    lift = {'sources': [lift_drive([10, 0, 0])]}
    assert [h['id'] for h in audience(ph, 'music', me, near, lift)] == ['p1', 'p2']      # p4 to p128 stand nearer the drive than the phone
    assert noise_at({'sources': [crowd([1, 0, 0], 0)]}, [0, 0, 0]) == noise_at({}, [0, 0, 0])      # nobody talking
    assert abs(crowd([0, 0, 0], 100)['db'] - 80) < 1e-9 and len(audience(ph, 'music', me, near, {'sources': [crowd([30, 0, 0], 100)]})) < len(calm)
    set_output(ph, 'earbuds'); assert audience(ph, 'music', me, near, {}) == []
    mine = my_ears(ph, 'music', me, {'wind': 20}); assert mine['makes_out'] and abs(mine['db'] - EARBUD_DB) < 1e-9
    set_output(ph, 'speaker'); assert abs(my_ears(ph, 'music', me, {})['db'] - fall_off(72, HOLD_M)) < 1e-9
    cab = dict(me, cabin='c7'); set_volume(ph, VOLUME_STEP)                          # quiet, in a cabin
    folk = [{'id': 'a', 'pos': [1.5, 0, 0], 'cabin': 'c7'}, {'id': 'b', 'pos': [2, 0, 0], 'cabin': 'c7'},
            {'id': 'c', 'pos': [2, 0, 0]}, {'id': 'd', 'pos': [3, 0, 0], 'cabin': 'c8'}]
    got = audience(ph, 'music', cab, folk, {'wind': 12})
    assert [h['id'] for h in got] == ['a', 'b'] and not got[0]['makes_out']          # the cabin all hears, faintly; outside nobody
    set_volume(ph, 1); got = audience(ph, 'music', cab, folk, {'wind': 12})
    assert [h['id'] for h in got] == ['a', 'b'] and all(h['makes_out'] for h in got)
    assert abs(noise_at({'wind': 12}, [0, 0, 0], 'c7') - db_sum([CABIN_HUM_DB, 30 - 25, wind_db(12) - 25])) < 1e-9
    out = audience(ph, 'music', me, folk, {}); assert [h['id'] for h in out] == ['c']     # outside: the cabins' wall and hum keep it out
    ph['music']['volume'] = 1; out = audience(ph, 'music', me, folk, {}); assert abs(out[0]['db'] - fall_off(72, 2)) < 1e-9
    assert walls('c7', 'c8') == 2 and walls(None, 'c8') == 1 and walls('c7', 'c7') == 0 and walls(None, None) == 0
    # ringtones are heard the same way
    ph = new_phone(); assert audience(ph, 'ring', me, near, {}) == []
    story_moment(ph, 'saga', 'tasman', 'before'); run(ph, 10)
    rings = audience(ph, 'ring', me, near, {'wind': 5}); assert rings[0]['what'] == 'Gondola Chime' and abs(rings[0]['db'] - 78) < 1e-9
    set_output(ph, 'earbuds'); assert audience(ph, 'ring', me, near, {}) == [] and my_ears(ph, 'ring', me, {})['makes_out']
    set_dnd(ph, True); assert audience(ph, 'ring', me, near, {}) == [] and ph['call'] is None
    print('vento_phone self-check ok: %d calls from %d people, %d tracks; music at 1 m %.0f dB, heard to %s m in calm air, %s m in a 10 m/s wind'
          % (len(CALLS), sum(len(v) for v in CALLERS.values()), len(TRACKS), calm[0]['db'], calm[-1]['id'][1:], windy[-1]['id'][1:]))
