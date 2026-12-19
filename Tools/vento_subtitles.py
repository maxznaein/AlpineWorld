"""Subtitles for the story's lines: a NEW feature for the Unreal playable, not ported (AlpineWorld 2.10 has no subtitles), built on Tools/vento_story.py (every line of saga.js, career.js and lesson.js).

New, not ported: nothing here copies a function of the web game, so nothing can be compared line for line with
the JavaScript. What the test does compare with node is the input (every line the three JS files can say, and the
names and starting colours of the people who say them) and that the cues give back every line exactly.
The only things taken from the web game are its words and names (through vento_story) and its look:
- names as the web game prints them: the first word of the person's name (ui.js `scene`, scenes.js `nameOf`),
  "Note in the kit bag" / "Phone" for paper and phone in Fall Line (saga.js `labels`) and "Note under the wiper" /
  "Staff phone" in One winter at Vento (ui.js `scene`'s default `paper`). A speaker with no entry is, as nameOf does,
  their id as JavaScript's String(id) writes it (5 -> '5', True -> 'true') with its first character in capitals, cut
  at the first space ('someone new' -> 'Someone', True -> 'True'). An empty speaker ('' or None: lesson.js's plain coach lines, said by whoever
  coaches) has no name.
- a phone message in Fall Line written 'Sender: message' (1 to 20 UTF-16 units before the first colon, a message
  after it, none of it on a second line) is shown as the cut scene shows it: the sender as the card's title and the
  message without the prefix (scenes.js `stage`, `beat.from`; cutscene.js `cardTitle`). Fall Line's phone lines without a sender, and
  One winter at Vento's, which the web game shows only in ui.js `scene` (cut scenes play Fall Line only, scenes.js
  `choose`), keep the label and the whole text.
- the colour each person's name already has on the web game's cut-scene caption (scenes.js `wardrobe` ... `tint`;
  `dress()`'s hash and its four tints for a speaker nobody dressed), lifted lighter where needed (below).
- the paper and phone cards' colours (style.css .cut-card.paper: #fbf6e4 paper, #2a2416 ink, #7a6c4c label;
  .cut-card.phone: #0c1620 phone, #2b4a66 message bubble, #f2f7fb text, #9db5c9 label).
The web game's cut scenes do show each whole line on screen (cutscene.js, for 1.8 + 0.055 s a character, 2.6 to 9 s,
scenes.js `dur`), but as a box the browser wraps; cutting lines into timed cues of fixed size, the queue, skip and
advance, the options and the contrast rule are new here.

Units: seconds; sizes are shares of the screen height (0.045 = 4.5 % of it, 48.6 px at 1080p). Colours are 8-bit
sRGB, '#rrggbb'. No drawing here: this hands the caption widget what to draw and when.

The design, and every number in it:
- A line is [speaker, text] as the story keeps it (a text that is None makes no cues; any other non-string is
  made a string). Speaker 'note' is paper (a note, a letter) and 'text' a message on a phone: those are read, not heard, and get their own style (kind 'note' -> style 'paper', 'text' -> 'phone').
  Everybody else's line is kind and style 'say'.
- Wrapping: a cue is at most MAX_LINES = 2 lines of at most MAX_CHARS = 42 characters (characters are Python str
  characters; every story character is one of them). A line breaks only at a space, tab or newline, never inside a
  word (a no-break space stays inside its word); a single word longer than 42 would stand alone on its line, but
  no story word comes near (the longest is 18). Text that fits on one line is one line. A line too long for one cue
  is spread over more cues, always the fewest possible (ceil(fewest lines / 2)); among the layouts with that many
  cues, the one that costs least by these penalties is taken (lowest total, first found on a tie):
    CUE_COST 1000 per cue (so the fewest cues always win),
    a cue ending mid-sentence: 0 after . ! ? or ... (with any closing quote), 10 after , ; : or a dash, 30 elsewhere,
    a break between the two lines of a cue: 0 / 4 / 10 by the same three,
    a line or cue ending on a bare word of one or two letters ("I", "a", "to") or one of WEAK_WORDS ("the", "and",
      "with", "your", ...: an article, conjunction, preposition or possessive that belongs to what follows): WEAK_END 6,
    two lines of one cue of unequal length: BALANCE 0.5 per character of difference,
    a cue shorter than SHORT = 20 characters, when the line needs more than one cue: 2 per character short.
  Inside a cue the lines are shown with single spaces; `text` keeps the exact characters of the original from the
  cue's first word to its last (the first cue's from the very start of the line, so any whitespace before the first
  word is kept there), and `tail` the exact whitespace after it, so ''.join(text + tail) over a line's cues is the
  original line, character for character (joined()); a phone line whose sender is cut off (above) keeps the cut
  prefix in the first cue's `head`, so ''.join(head + text + tail) is the line. Text with nothing but whitespace gives
  no cues.
- Time on screen: the cue's characters (its lines joined by one space) read at CPS = 15 characters a second, held
  at least MIN_SECONDS = 1.5 s and at most MAX_SECONDS = 7 s (a full cue, 42 + 1 + 42 = 85 characters, takes 5.67 s, so 7 s is
  only a guard).
  After every cue the box stays empty for GAP = 0.25 s, so the eye sees a new cue even from the same speaker.
- Books: every line is cut for a book ('saga', 'vento' or 'lesson'), because paper and phone are labelled by it.
  There is no default: name it in player(book=...) or in each say() / cues() call; an unknown or missing book raises
  ValueError, so a Vento note can never quietly get Fall Line's label.
- The queue (player state, a plain dict): lines are queued as they are said and shown one cue at a time, in order;
  a cue starts at the later of the end of the gap after the cue before and the moment it was queued, so cues never
  overlap and the times are the same however the clock is stepped (schedule() gives them ahead of time). tick(dt)
  takes a finite dt of 0 or more seconds; any other step (negative, NaN, infinite, not a number) moves the clock by
  nothing, so one bad frame from the engine cannot throw the clock out and take the captions away. skip()
  drops the rest of the line on screen (pressed in the gap between two cues of one line, the rest of that line),
  advance() ends the cue on screen now (or shows a waiting cue at once),
  clear() empties it. The last HISTORY = 50 cues shown are kept for a "what was said" panel.
- Names: on a cue whose speaker differs from the cue before it, or that starts after the box stood idle; so the
  rest of a long line, and a second line from the same person, carry none (after clear() the next cue is named).
  Paper and phone always show their label, or the sender (it says what the thing is or who sent it).
  With names off, a spoken cue's text is drawn in the speaker's colour instead of white, so who is speaking still
  shows, and the box under it is drawn at least NAMES_OFF_BACKGROUND = 0.8 opaque, the least at which every tint (the
  web game's and dress()'s four) reads unlifted at MIN_CONTRAST (the thinnest, Lena's #b7a6ff, needs 0.779): on a
  thinner box the contrast rule would lift every tint to almost white (at 0.6 they come out #e2f8ff to #fff4d6) and
  the speakers could not be told apart. Colour cannot be the only sign of a change of speaker, though (WCAG 2.1
  1.4.1; colour-blind players), and some of the game's own tints are close: in CIE 1976 L*a*b* (delta_e()), Lena
  #b7a6ff and Mum #d7b3ff are 11.1 apart and talk in the same six items; Dana and Gamper (12.1), Dad and Ilaria
  (13.5) and Corinne and Hannes (15.5) also share an item (CLOSE_TINTS: every pair under 16 that shares one); and
  dress()'s four tints are Morag's, Gamper's, Ilaria's and Kenji's. So with names off a spoken cue that would carry
  the name (a new speaker, or after the box stood idle) also carries TURN_MARK = '\u2013 ' (an en dash and a space,
  the subtitler's mark for a new speaker), drawn before its first line in the text's colour, hanging in the margin
  outside the 42 characters. Which person speaks is told for certain only by names, which is why they are on by
  default. Unnamed lines (an empty speaker) stay white on the player's own opacity (with the mark when names are off).
- Colours and contrast (WCAG 2.1 relative luminance and contrast ratio, sRGB threshold 0.03928): spoken text is
  white on a dark box BOX = #0d1117 drawn at the player's background opacity (BACKGROUND = 0.75 by default,
  MIN_BACKGROUND = 0.6 to 1). The box is reckoned at its worst: blended over pure white (the snow, the brightest
  thing that can be behind it) in display (sRGB) values, as a UI layer is blended. Every colour drawn on it must reach
  MIN_CONTRAST = 4.5 : 1 against that: white does at 0.6 (4.95 : 1; at 0.55 it would not), which is why 0.6 is the floor; a speaker's tint
  that does not is mixed towards white in steps of LIFT = 0.02 until it does, so names get paler as the box gets
  thinner and stay the person's own colour when it is solid. Paper and phone cards are opaque (they are a thing on
  screen, not a box over the picture), in the web game's colours: paper #fbf6e4 with ink #2a2416 and label
  #7a6c4c (italic); phone #0c1620 with the label #9db5c9 on it and the text #f2f7fb in a #2b4a66 bubble. Every ink
  passes 4.5 : 1 on what it sits on (self-check).
- Options (player 'options'): 'size' 'small' / 'medium' / 'large' = text 0.037 / 0.045 / 0.056 of the screen height
  (the 1080p captions of 40 / 49 / 60 px), name at NAME_SCALE = 0.8 of that, lines LINE_HEIGHT = 1.25 apart;
  'background' the box's opacity, clamped to 0.6..1; 'names' True / False (also 1 / 0 or the strings 'true' /
  'false', any case, as a settings file may give them). Unknown values (anything else, of any type) fall back to the
  defaults; options that are not a dict at all count as none (options_of() gives the defaults, set_options() changes
  nothing).

shortcut: no drawing, fonts or widgets (the caption box itself is the Unreal side's); text is measured in characters,
  not in pixels of a font.
shortcut: the lesson coach's line in the web game also goes to the HUD (lesson.js LessonRun.speak, 'work' event,
  1.6 + 0.055 s a character, 2.4 to 5.2 s); coach_cues() makes subtitles for the same words on this module's timing.

Data shapes:
- a story line: [speaker, text] or [speaker, text, rule] (the rule is the engine's business; it is ignored here).
- book: 'saga' (Fall Line: saga.js people and labels), 'vento' (One winter at Vento: career.js cast and ui.js paper
  names) or 'lesson' (lesson.js plain lines). A Career.view() names its own as view['book'].
- a cue (cues()): {'speaker', 'kind', 'style', 'name', 'colour', 'lines', 'head', 'text', 'tail', 'seconds', 'part', 'of'}
  (`part` counts from 0 within the line's `of` cues; `colour` is for the options it was made with; `head` is '' but
  on the first cue of a phone line whose sender was cut off). A cue in a player's queue or on screen also has
  'line' (the number of the line in the player, from 0), 'at' (the clock when it was queued) and, once on screen,
  'named' (whether it starts a turn: the name, or with names off the mark, is shown).
- visible(): {'style', 'kind', 'speaker', 'lines', 'line', 'part', 'of', 'start', 'until', 'size', 'nameSize',
  'lineHeight', 'italic', 'box', 'opacity', 'name', 'nameColour', 'textColour', 'bubble', 'mark'}; 'until' is when the
  cue is due to end (advance() or skip() can end it sooner).
- a history entry: {'line', 'part', 'speaker', 'lines', 'start', 'end'}, 'end' being when the cue really left.
- player state: {'options', 'book', 'clock', 'queue', 'cue', 'start', 'until', 'ready', 'idle', 'last', 'lines', 'history'}.
"""
import math
import re
from types import SimpleNamespace

import vento_story as story

# ---- the numbers (all explained in the docstring) ----
MAX_CHARS, MAX_LINES = 42, 2
CPS, MIN_SECONDS, MAX_SECONDS, GAP = 15.0, 1.5, 7.0, 0.25
HISTORY = 50
MIN_CONTRAST, LIFT = 4.5, 0.02
BOX, SNOW, WHITE = (13, 17, 23), (255, 255, 255), (255, 255, 255)
BACKGROUND, MIN_BACKGROUND = 0.75, 0.6
NAMES_OFF_BACKGROUND = 0.8
TURN_MARK = '\u2013 '
# Speakers who share an item and whose tints are under 16 apart in CIE 1976 L*a*b* (the docstring's Names paragraph).
CLOSE_TINTS = (('lena', 'mum'), ('dana', 'gamper'), ('dad', 'ilaria'), ('corinne', 'hannes'))
SIZES = {'small': 0.037, 'medium': 0.045, 'large': 0.056}
NAME_SCALE, LINE_HEIGHT = 0.8, 1.25
DEFAULTS = {'size': 'medium', 'background': BACKGROUND, 'names': True}
# Wrapping penalties.
CUE_COST = 1000
CUE_BREAK = (0, 10, 30)          # after a sentence, after a clause mark, anywhere else
LINE_BREAK = (0, 4, 10)
WEAK_END, BALANCE, SHORT, SHORT_COST = 6, 0.5, 20, 2
# Words a line or cue should not end on (with one- and two-letter words): they belong to what comes next.
WEAK_WORDS = frozenset('the and but for nor yet with from into onto than that your their our his her its any some every '
                       'about after before under over'.split())
# Paper and phone cards: (card, ink, label).
CARDS = {'paper': {'box': '#fbf6e4', 'bubble': None, 'ink': '#2a2416', 'label': '#7a6c4c'},
         'phone': {'box': '#0c1620', 'bubble': '#2b4a66', 'ink': '#f2f7fb', 'label': '#9db5c9'}}

# Who the web game's cut-scene caption colours each person's name with (scenes.js wardrobe ... tint).
TINTS = {'dad': '#8fe0b0', 'mum': '#d7b3ff', 'lena': '#b7a6ff', 'hannes': '#b9c4d0', 'ilaria': '#8fe4cd', 'margit': '#f2b36b',
         'davide': '#ff9d8a', 'gamper': '#ffc46b', 'gerard': '#7cc7ff', 'marta': '#e6f56a', 'pip': '#9ee6ff', 'morag': '#9fd0ff',
         'kenji': '#f6a6c8', 'dana': '#ffd76b', 'corinne': '#e8edf2'}
UNDRESSED = ('#9fd0ff', '#ffc46b', '#8fe4cd', '#f6a6c8')      # scenes.js dress(): tint of a speaker nobody dressed
PAPER_NAMES = {'saga': dict(story.labels), 'vento': {'note': 'Note under the wiper', 'text': 'Staff phone'}}
PAPER_NAMES['lesson'] = PAPER_NAMES['saga']
BOOKS = tuple(PAPER_NAMES)
SENDER_BOOKS = ('saga', 'lesson')       # Fall Line's phone lines show their sender, as its cut scenes do
KINDS = {'note': 'note', 'text': 'text'}
STYLES = {'say': 'say', 'note': 'paper', 'text': 'phone'}


# ---- who speaks ----
def kind_of(speaker):
    """'note' (paper), 'text' (a phone message) or 'say' (spoken)."""
    return KINDS.get(speaker, 'say')


def _js_str(x):
    """String(x) as JavaScript writes it, for the plain values a speaker id can be."""
    if isinstance(x, str): return x
    if x is None: return 'null'
    if isinstance(x, bool): return 'true' if x else 'false'
    if isinstance(x, float) and x.is_integer(): return str(int(x))
    return str(x)


def _book(book):
    if book not in BOOKS: raise ValueError('book must be one of %s, not %r' % (', '.join(BOOKS), book))
    return book


def display_name(speaker, book='saga'):
    """The name on the caption: a person's first name as the web game prints it, the label for paper or phone,
    None for an unnamed speaker ('' or None)."""
    if speaker is None or speaker == '': return None
    if speaker in KINDS: return PAPER_NAMES.get(book, PAPER_NAMES['saga'])[speaker]
    who = (story.cast if book == 'vento' else story.people).get(speaker)
    if who is None: who = story.people.get(speaker) or story.cast.get(speaker)
    if who is not None: return who[0].split(' ')[0]
    if speaker == 'you': return 'You'
    # scenes.js nameOf: String(id).replace(/^./, c => c.toUpperCase()).split(' ')[0]; /^./ is one UTF-16 unit and no
    # line break, so a first character outside the BMP or a line break is left as it is.
    s = _js_str(speaker)
    if ord(s[0]) < 0x10000 and s[0] not in '\n\r\u2028\u2029': s = s[0].upper() + s[1:]
    return s.split(' ')[0]


# scenes.js stage(): if(kind==='text'){const m=/^([^:]{1,20}):\s*(.*)$/.exec(text);if(m){beat.from=m[1];beat.text=m[2]}}
_JS_SPACE = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_JS_BREAKS = '\n\r\u2028\u2029'


def _units(s): return len(s.encode('utf-16-le')) // 2


def sender(text):
    """(sender, where the message starts) for a phone line 'Sender: message' as scenes.js reads it, or None."""
    k = text.find(':')
    if k < 0 or not 1 <= _units(text[:k]) <= 20: return None
    j = k + 1
    while j < len(text) and text[j] in _JS_SPACE: j += 1
    if any(ch in _JS_BREAKS for ch in text[j:]): return None
    return text[:k], j


def _hash(s):
    # scenes.js hash: [...String(s)].reduce((h,ch)=>Math.imul(h^ch.charCodeAt(0),16777619)>>>0,2166136261)
    h = 2166136261
    for ch in s:
        unit = ord(ch) if ord(ch) < 0x10000 else 0xD800 + ((ord(ch) - 0x10000) >> 10)
        h = ((h ^ unit) * 16777619) & 0xFFFFFFFF
    return h


def base_tint(speaker):
    """The speaker's colour before any lifting: their caption tint in the web game."""
    return TINTS.get(speaker) or UNDRESSED[(_hash(_js_str(speaker)) >> 22) % 4]


# ---- colour and contrast (WCAG 2.1) ----
def rgb(hex_):
    return tuple(int(hex_[i:i + 2], 16) for i in (1, 3, 5))


def hexed(c):
    return '#%02x%02x%02x' % tuple(int(round(v)) for v in c)


def luminance(c):
    def lin(v):
        v = v / 255.0
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    """WCAG contrast ratio of two sRGB colours (tuples or '#rrggbb'), 1 to 21."""
    la, lb = luminance(rgb(a) if isinstance(a, str) else a), luminance(rgb(b) if isinstance(b, str) else b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def lab(c):
    """CIE 1976 L*a*b* (D65) of an sRGB colour (tuple or '#rrggbb')."""
    def lin(v):
        v = v / 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in (rgb(c) if isinstance(c, str) else c))
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    def f(t): return t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116
    return 116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))


def delta_e(a, b):
    """CIE 1976 colour difference of two sRGB colours (about 2.3 is just noticeable side by side)."""
    return math.dist(lab(a), lab(b))


def opacity_for(speaker, options=None):
    """The box's opacity under this speaker's cue: the player's, or at least NAMES_OFF_BACKGROUND when names are off
    and the text is drawn in the speaker's colour."""
    o = options_of(options)
    if o['names'] or speaker is None or speaker == '' or kind_of(speaker) != 'say': return o['background']
    return max(o['background'], NAMES_OFF_BACKGROUND)


def box_behind(opacity):
    """The caption box at its brightest: BOX at this opacity over white snow, blended in sRGB values."""
    a = clamp_opacity(opacity)
    return tuple(a * k + (1 - a) * s for k, s in zip(BOX, SNOW))


def clamp_opacity(o):
    try: o = float(o)
    except (TypeError, ValueError): return BACKGROUND
    return BACKGROUND if o != o else min(1.0, max(MIN_BACKGROUND, o))


_lifted = {}
def speaker_colour(speaker, options=None):
    """The speaker's tint, mixed towards white in steps of LIFT until it reads at MIN_CONTRAST on the box
    (at opacity_for(speaker, options))."""
    bg = box_behind(opacity_for(speaker, options))
    key = (speaker, bg)
    if key not in _lifted:
        c = rgb(base_tint(speaker))
        k = 0
        while k * LIFT < 1:
            t = min(1.0, k * LIFT)
            mixed = tuple(round(v + (255 - v) * t) for v in c)
            if contrast(mixed, bg) >= MIN_CONTRAST: break
            k += 1
        else:
            mixed = WHITE
        _lifted[key] = hexed(mixed)
    return _lifted[key]


def options_of(o=None):
    """Options with defaults filled in and values held to what is allowed."""
    if not isinstance(o, dict): o = {}
    size = o.get('size', DEFAULTS['size'])
    return {'size': size if isinstance(size, str) and size in SIZES else DEFAULTS['size'],
            'background': clamp_opacity(o.get('background', DEFAULTS['background'])),
            'names': _flag(o.get('names', DEFAULTS['names']), DEFAULTS['names'])}


_FLAGS = {True: True, False: False, 'true': True, 'false': False}   # 1 and 0 (and 1.0, 0.0) are True and False here
def _flag(x, default):
    """True / False from a bool, 1 / 0 or 'true' / 'false' (any case); anything else is `default`."""
    if isinstance(x, str): x = x.strip().lower()
    elif not isinstance(x, (bool, int, float)): return default
    return _FLAGS.get(x, default)


# ---- wrapping ----
_WORD = re.compile(r'[^ \t\n\r]+')
_SENTENCE = re.compile(r'(?:[.!?]|\u2026)[\u2019\u201d"\')]*$')
_CLAUSE = re.compile(r'[,;:][\u2019\u201d"\')]*$')
_DASHES = ('\u2014', '\u2013', '-')


def _strength(word):
    """0 when a word ends a sentence, 1 a clause, 2 neither."""
    if _SENTENCE.search(word): return 0
    if _CLAUSE.search(word) or word in _DASHES or word.endswith(_DASHES[:2]): return 1
    return 2


def _weak(word): return word.isalpha() and (len(word) <= 2 or word.lower() in WEAK_WORDS)


def fewest_lines(words):
    """Greedy fill: the fewest lines of MAX_CHARS these words go on (a too-long word has a line to itself)."""
    n, used = 0, -1
    for w in words:
        if used >= 0 and used + 1 + len(w) <= MAX_CHARS: used += 1 + len(w)
        else: n += 1; used = len(w)
    return n


def wrap(text):
    """Cut a line's text into cues: [{'lines', 'text', 'tail'}], fewest cues, best breaks (see the docstring)."""
    spans = [(m.start(), m.end()) for m in _WORD.finditer(text)]
    if not spans: return []
    words = [text[a:b] for a, b in spans]
    n = len(words)
    pre = [0]
    for w in words: pre.append(pre[-1] + len(w))
    def width(i, j): return pre[j] - pre[i] + (j - i - 1)          # words i..j-1 on one line
    def fits(i, j): return j - i == 1 or width(i, j) <= MAX_CHARS
    many = fewest_lines(words) > MAX_LINES

    def layout(i, j):
        """(cost, [line ends]) of words i..j-1 as one cue, or None."""
        if fits(i, j): return 0.0, [j]
        best = None
        for k in range(i + 1, j):
            if not fits(i, k): break
            if not fits(k, j): continue
            c = LINE_BREAK[_strength(words[k - 1])] + (WEAK_END if _weak(words[k - 1]) else 0) + BALANCE * abs(width(i, k) - width(k, j))
            if best is None or c < best[0]: best = (c, [k, j])
        return best

    cost = [math.inf] * (n + 1); back = [None] * (n + 1)
    cost[0] = 0.0
    for i in range(n):
        if cost[i] == math.inf: continue
        for j in range(i + 1, n + 1):
            if width(i, j) > MAX_LINES * MAX_CHARS + 1 and fewest_lines(words[i:j]) > MAX_LINES: break   # no longer fits one cue
            lay = layout(i, j)
            if lay is None: continue
            c = cost[i] + CUE_COST + lay[0]
            if j < n: c += CUE_BREAK[_strength(words[j - 1])] + (WEAK_END if _weak(words[j - 1]) else 0)
            if many and width(i, j) < SHORT: c += SHORT_COST * (SHORT - width(i, j))
            if c < cost[j]: cost[j], back[j] = c, (i, lay[1])
    cuts, j = [], n
    while j > 0:
        i, ends = back[j]; cuts.append((i, ends)); j = i
    cuts.reverse()
    out = []
    for q, (i, ends) in enumerate(cuts):
        lines, a = [], i
        for e in ends: lines.append(' '.join(words[a:e])); a = e
        j = ends[-1]
        start = 0 if q == 0 else spans[i][0]
        end = spans[j - 1][1]
        tail = text[end:spans[j][0]] if j < n else text[end:]
        out.append({'lines': lines, 'text': text[start:end], 'tail': tail})
    return out


def joined(cues):
    """The original text back from a line's cues."""
    return ''.join(c.get('head', '') + c['text'] + c['tail'] for c in cues)


def seconds_for(lines):
    """Time on screen for a cue's lines: CPS characters a second, MIN_SECONDS to MAX_SECONDS."""
    return min(MAX_SECONDS, max(MIN_SECONDS, len(' '.join(lines)) / CPS))


# ---- cues ----
def cues(speaker, text, book, options=None):
    """The cues for one story line, in `book` ('saga', 'vento' or 'lesson'; there is no default)."""
    _book(book)
    if text is None: text = ''
    elif not isinstance(text, str): text = _js_str(text)
    kind = kind_of(speaker)
    name = display_name(speaker, book)
    colour = speaker_colour(speaker, options) if kind == 'say' else CARDS[STYLES[kind]]['ink']
    head = ''
    if kind == 'text' and book in SENDER_BOOKS:
        m = sender(text)
        if m and _WORD.search(text, m[1]): name, head, text = m[0], text[:m[1]], text[m[1]:]
    parts = wrap(text)
    return [{'speaker': speaker, 'kind': kind, 'style': STYLES[kind], 'name': name, 'colour': colour, 'lines': p['lines'],
             'head': head if k == 0 else '', 'text': p['text'], 'tail': p['tail'], 'seconds': seconds_for(p['lines']),
             'part': k, 'of': len(parts)}
            for k, p in enumerate(parts)]


def line_cues(line, book, options=None):
    """Cues for a story line [speaker, text] (a third element, the rule, is ignored)."""
    return cues(line[0], line[1], book, options)


def view_cues(view, options=None):
    """Cues for every line a Career.view() shows (Fall Line or One winter at Vento: view['book']), line by line."""
    return [line_cues(l, view.get('book'), options) for l in (view.get('lines') or [])]


def coach_line(item, key, n=0, board=False):
    """What the lesson's coach says for this key (vento_story.LessonRun.line, which reads only the item and sport)."""
    return story.LessonRun.line(SimpleNamespace(item=item, board=bool(board)), key, n)


def coach_cues(item, key, n=0, board=False, options=None):
    """Cues for a lesson coach's line: spoken by the item's coach (no name when the item has no coach)."""
    return cues(item.get('coach') or '', coach_line(item, key, n, board), 'saga', options)


def schedule(cue_list, start=0.0):
    """When each cue of a run of cues (queued together at `start`) is on screen: [{'start', 'end'}]."""
    out, t = [], start
    for c in cue_list:
        out.append({'start': t, 'end': t + c['seconds']})
        t += c['seconds'] + GAP
    return out


# ---- the player: a queue that shows one cue at a time ----
def player(options=None, book=None):
    """A new caption queue. `book` is the book say() cuts lines for when it is not given one."""
    return {'options': options_of(options), 'book': None if book is None else _book(book), 'clock': 0.0, 'queue': [], 'cue': None, 'start': 0.0, 'until': 0.0, 'ready': 0.0,
            'idle': True, 'last': None, 'lines': 0, 'history': []}


def set_options(state, options):
    """Change the options given (a dict); anything that is not a dict changes nothing."""
    state['options'] = options_of({**state['options'], **(options if isinstance(options, dict) else {})})


def say(state, speaker, text, book=None):
    """Queue a line now, cut for `book` (default the player's book). Returns how many cues it made."""
    made = cues(speaker, text, state['book'] if book is None else book, state['options'])
    for c in made:
        c['line'] = state['lines']; c['at'] = state['clock']
        state['queue'].append(c)
    state['lines'] += 1
    _settle(state)
    return len(made)


def say_lines(state, lines, book=None):
    return sum(say(state, l[0], l[1], book) for l in lines)


def _off(state, at):
    c = state['cue']
    state['history'].append({'line': c['line'], 'part': c['part'], 'speaker': c['speaker'], 'lines': c['lines'],
                             'start': state['start'], 'end': at})
    del state['history'][:-HISTORY]
    state['cue'] = None
    state['ready'] = at + GAP


def _settle(state):
    while True:
        if state['cue'] is not None:
            if state['clock'] < state['until']: return
            _off(state, state['until'])
            continue
        if not state['queue']: return
        nxt = state['queue'][0]
        t = max(state['ready'], nxt['at'])
        if state['clock'] < t: return
        state['queue'].pop(0)
        state['idle'] = t > state['ready'] or not state['history']
        named = state['idle'] or nxt['speaker'] != state['last']
        nxt['named'] = named
        state['cue'], state['start'], state['until'], state['last'] = nxt, t, t + nxt['seconds'], nxt['speaker']


def tick(state, dt):
    """Move the clock on by dt seconds (finite, 0 or more; any other step counts as 0); returns what to draw
    (visible())."""
    try: dt = float(dt)
    except (TypeError, ValueError): dt = 0.0
    if not 0.0 <= dt < math.inf: dt = 0.0               # negative, NaN or infinite
    state['clock'] += dt
    _settle(state)
    return visible(state)


def advance(state):
    """End the cue on screen now (the next shows after the gap); with none on screen, show a waiting cue now."""
    if state['cue'] is not None:
        state['until'] = state['clock']
        _settle(state)
        return True
    if state['queue'] and state['ready'] > state['clock']:
        state['ready'] = state['clock']
        _settle(state)
        return True
    return False


def skip(state):
    """Drop the rest of the line on screen: its cue now, and its cues still waiting. Pressed with the box empty in
    the gap between two cues of one line, drop the rest of that line (the line of the cue last shown)."""
    c = state['cue']
    if c is None:
        last = state['history'][-1]['line'] if state['history'] else None
        rest = [q for q in state['queue'] if q['line'] == last]
        if not rest: return False
        state['queue'] = [q for q in state['queue'] if q['line'] != last]
        _settle(state)
        return True
    state['queue'] = [q for q in state['queue'] if q['line'] != c['line']]
    state['until'] = state['clock']
    _settle(state)
    return True


def clear(state):
    """Nothing on screen and nothing waiting."""
    if state['cue'] is not None: _off(state, state['clock'])
    state['queue'] = []
    state['last'] = None                 # whoever speaks next is named


def visible(state):
    """What the caption widget draws now, or None."""
    c = state['cue']
    if c is None: return None
    o = state['options']
    size = SIZES[o['size']]
    out = {'style': c['style'], 'kind': c['kind'], 'speaker': c['speaker'], 'lines': list(c['lines']), 'line': c['line'], 'part': c['part'],
           'of': c['of'], 'start': state['start'], 'until': state['until'], 'size': size, 'nameSize': size * NAME_SCALE,
           'lineHeight': LINE_HEIGHT, 'italic': c['style'] == 'paper', 'mark': None}
    if c['kind'] == 'say':
        colour = speaker_colour(c['speaker'], o)
        show = o['names'] and c['named'] and c['name'] is not None
        out.update(box=hexed(BOX), opacity=opacity_for(c['speaker'], o), name=c['name'] if show else None, nameColour=colour if show else None,
                   textColour=hexed(WHITE) if o['names'] or c['speaker'] in (None, '') else colour, bubble=None,
                   mark=TURN_MARK if not o['names'] and c['named'] else None)
    else:
        card = CARDS[c['style']]
        out.update(box=card['box'], opacity=1.0, name=c['name'], nameColour=card['label'], textColour=card['ink'], bubble=card['bubble'])
    return out


# ---- every line the story can say ----
FINALES = [({'votes': 24, 'against': 14, 'bank': b, 'kept': True}, 0) for b in (-2, 0, 1)] + \
          [({'votes': 15, 'against': 23, 'bank': b, 'kept': False}, 0) for b in (-2, 0, 1)]


def _item_lines(book, it):
    out = []
    def add(where, lines):
        for k, l in enumerate(lines or []):
            out.append({'book': book, 'item': it['id'], 'where': where + '.' + str(k), 'speaker': l[0], 'text': l[1]})
    if isinstance(it.get('brief'), list): add('brief', it['brief'])
    for tier, lines in (it.get('after') or {}).items(): add('after.' + tier, lines)
    for i, o in enumerate(it.get('options') or []): add('options.' + str(i) + '.reply', o.get('reply'))
    if story._truthy(it.get('lesson')):
        for field, board in (('say', False), ('board', True)):
            for key, v in (it.get(field) or {}).items():
                for n in range(len(v) if isinstance(v, (list, tuple)) else 1):
                    out.append({'book': book, 'item': it['id'], 'where': field + '.' + key + '.' + str(n), 'speaker': it['coach'],
                                'text': coach_line(it, key, n, board)})
    return out


def story_lines(finales=None):
    """Every line the story can say, in script order: One winter at Vento, its endings for `finales`
    ([(result, cash)], vento_story.finale), Fall Line with its lessons' coach lines, then lesson.js's plain lines."""
    out = []
    for it in story.career_script: out += _item_lines('vento', it)
    for f, (result, cash) in enumerate(FINALES if finales is None else finales):
        for k, l in enumerate(story.finale(result, cash)):
            out.append({'book': 'vento', 'item': 'vote', 'where': 'finale.' + str(f) + '.' + str(k), 'speaker': l[0], 'text': l[1]})
    for it in story.script: out += _item_lines('saga', it)
    for key, text in story.plain.items():
        out.append({'book': 'lesson', 'item': '', 'where': 'plain.' + key + '.0', 'speaker': '', 'text': text})
    return out


def _check_cue(c):
    assert 1 <= len(c['lines']) <= MAX_LINES, c
    for l in c['lines']: assert len(l) <= MAX_CHARS or ' ' not in l, l
    if len(' '.join(c['lines'])) <= MAX_CHARS: assert len(c['lines']) == 1, c
    assert MIN_SECONDS <= c['seconds'] <= MAX_SECONDS
    assert c['seconds'] == min(MAX_SECONDS, max(MIN_SECONDS, len(' '.join(c['lines'])) / CPS))
    assert ' '.join(c['lines']) == ' '.join(_WORD.findall(c['text'])), c     # whole words, none broken or lost


if __name__ == '__main__':                  # python vento_subtitles.py : the rules, checked by hand (no node)
    # Wrapping: short stays on one line; 43 characters go on two; words are never cut; long lines take more cues.
    assert wrap('Box.') == [{'lines': ['Box.'], 'text': 'Box.', 'tail': ''}]
    w42 = 'a' * 20 + ' ' + 'b' * 21
    assert wrap(w42)[0]['lines'] == [w42]
    assert wrap(w42 + 'c')[0]['lines'] == ['a' * 20, 'b' * 21 + 'c']
    long_word = 'x' * 50
    assert [c['lines'] for c in wrap('ab ' + long_word + ' cd')] == [['ab'], [long_word, 'cd']]      # a long word stands alone
    assert wrap('  lead word')[0]['text'] == '  lead word' and wrap(' a ' + 'x ' * 60)[1]['text'][0] == 'x'
    t = 'He was green at the second split. Four tenths up. Then the clock kept running and nobody came round the corner.'
    cs = wrap(t)
    assert len(cs) == 2 and joined(cs) == t and cs[0]['lines'][-1].endswith('.'), cs     # the cue ends with a sentence
    assert joined(wrap('  two  spaces\tand a tab\n')) == '  two  spaces\tand a tab\n' and wrap('   ') == []
    assert wrap('no\u00a0break here')[0]['lines'] == ['no\u00a0break here']
    # Timing: 15 characters a second, held 1.5 to 7 seconds; queued cues never overlap and keep a 0.25 s gap.
    assert seconds_for(['Box.']) == 1.5 and seconds_for(['x' * 45]) == 3.0 and seconds_for(['x' * 42, 'y' * 42]) == 85 / 15
    assert seconds_for(['x' * 200]) == 7.0
    sc = schedule([{'seconds': 2.0}, {'seconds': 1.5}])
    assert sc == [{'start': 0.0, 'end': 2.0}, {'start': 2.25, 'end': 3.75}]
    # Every line of both stories and the lessons: rules hold and the cues give the line back exactly.
    every = story_lines()
    total = 0
    for l in every:
        made = cues(l['speaker'], l['text'], l['book'])
        assert joined(made) == l['text'], l
        body = l['text'][len(made[0]['head'] if made else ''):]                                              # after a cut-off sender
        assert len(made) == math.ceil(fewest_lines(_WORD.findall(body)) / MAX_LINES), l          # the fewest cues
        for c in made: _check_cue(c)
        total += len(made)
    # Contrast: every speaker's colour reads at 4.5:1 on the box at every allowed opacity; the cards pass too.
    speakers = {l['speaker'] for l in every if kind_of(l['speaker']) == 'say'} | set(TINTS) | {'you', 'someone new'}
    for a in (MIN_BACKGROUND, 0.7, BACKGROUND, 0.9, 1.0):
        assert contrast(WHITE, box_behind(a)) >= MIN_CONTRAST
        for s in speakers: assert contrast(speaker_colour(s, {'background': a}), box_behind(a)) >= MIN_CONTRAST, (s, a)
    assert speaker_colour('dad', {'background': 1}) == TINTS['dad']          # a solid box keeps the person's own colour
    for tint in set(TINTS.values()) | set(UNDRESSED): assert contrast(tint, box_behind(NAMES_OFF_BACKGROUND)) >= MIN_CONTRAST, tint
    off = {'names': False, 'background': MIN_BACKGROUND}                    # names off: every tint unlifted, all distinct
    assert all(speaker_colour(s, off) == t for s, t in TINTS.items()) and opacity_for('lena', off) == NAMES_OFF_BACKGROUND
    for card in CARDS.values():
        assert contrast(card['ink'], card['bubble'] or card['box']) >= MIN_CONTRAST and contrast(card['label'], card['box']) >= MIN_CONTRAST
    assert options_of({'background': 0.1, 'size': 'huge'}) == {'size': 'medium', 'background': MIN_BACKGROUND, 'names': True}
    assert options_of({'names': 'false', 'size': ['x']}) == {'size': 'medium', 'background': BACKGROUND, 'names': False}
    # The queue: tick in small and big steps, the times are the same; skip and advance.
    scene = [l for l in every if l['item'] == 'box' and l['where'].startswith('brief')]
    want = schedule([c for l in scene for c in cues(l['speaker'], l['text'], 'saga')])
    for dt in (1 / 60, 0.1, 0.7, 3.0):
        p = player(book='saga')
        say_lines(p, [[l['speaker'], l['text']] for l in scene])
        while p['queue'] or p['cue']: tick(p, dt)
        got = [{'start': h['start'], 'end': h['end']} for h in p['history']]
        assert len(got) == len(want) and all(abs(g['start'] - w['start']) < 1e-9 and abs(g['end'] - w['end']) < 1e-9 for g, w in zip(got, want)), dt
        assert all(b['start'] >= a['end'] + GAP - 1e-9 for a, b in zip(got, got[1:]))
    p = player({'names': True}, 'saga')
    say(p, 'lena', t); say(p, 'lena', 'Again.'); say(p, 'dad', 'Box.')
    v = visible(p)
    assert v['name'] == 'Lena' and v['part'] == 0 and v['of'] == 2 and v['textColour'] == '#ffffff'
    tick(p, 1.0); assert advance(p) and visible(p) is None
    tick(p, GAP); assert visible(p)['part'] == 1 and visible(p)['name'] is None                    # same line, no name again
    assert skip(p) and visible(p) is None and tick(p, GAP)['lines'] == ['Again.'] and visible(p)['name'] is None
    assert skip(p) and tick(p, GAP)['name'] == 'Dad'
    clear(p); assert visible(p) is None and not p['queue']
    p = player(book='saga'); say(p, 'lena', t); say(p, 'dad', 'Box.'); tick(p, p['until'] + 0.1)           # in the gap inside lena's line
    assert visible(p) is None and skip(p) and not any(q['line'] == 0 for q in p['queue'])
    assert tick(p, GAP)['speaker'] == 'dad' and [(h['line'], h['part']) for h in p['history']] == [(0, 0)]
    p = player({'names': False}, 'saga'); say(p, 'note', 'Saw it from the cat. Not bad. H.', 'vento'); say(p, 'margit', 'Lunch is still at half eleven.', 'vento')
    v = visible(p); assert v['style'] == 'paper' and v['name'] == 'Note under the wiper' and v['italic'] and v['opacity'] == 1.0
    advance(p); advance(p); v = visible(p)
    assert v['name'] is None and v['textColour'] == speaker_colour('margit', p['options'])            # names off: colour on the text
    assert v['mark'] == TURN_MARK                                                                    # ...and a mark for a new speaker
    # Names off: close tints are listed, and the mark shows a change of speaker without colour.
    assert round(delta_e(TINTS['lena'], TINTS['mum']), 1) == 11.1 and all(delta_e(TINTS[a], TINTS[b]) < 16 for a, b in CLOSE_TINTS)
    lifted = sorted(speaker_colour(s, {'background': MIN_BACKGROUND}) for s in set(TINTS) | {'x%d' % i for i in range(40)})
    assert (lifted[0], lifted[-1]) == ('#e2f8ff', '#fff4d6'), lifted                               # the docstring's range at 0.6
    # Phone lines in Fall Line show the sender, as the cut scene does; One winter at Vento keeps the whole text.
    made = cues('text', 'Mum: We saw. Your father is driving.', 'saga')
    assert made[0]['name'] == 'Mum' and made[0]['lines'] == ['We saw. Your father is driving.'] and joined(made) == 'Mum: We saw. Your father is driving.'
    assert cues('text', 'Mum: We saw.', 'vento')[0]['name'] == 'Staff phone' and cues('text', 'no sender here', 'saga')[0]['name'] == 'Phone'
    # A book must be named; a bad frame step moves nothing; odd values do not crash.
    for bad in (lambda: cues('dad', 'Box.', 'Vento'), lambda: say(player(), 'note', 'Saw it from the cat.')):
        try: bad(); raise AssertionError('no book accepted')
        except ValueError: pass
    p = player(book='saga')
    for dt in (math.nan, math.inf, -math.inf, -5.0, None, 'x'): tick(p, dt)
    assert p['clock'] == 0.0 and say(p, 'dad', 'Box.') == 1 and visible(p)['lines'] == ['Box.'] and say(p, 'dad', None) == 0
    set_options(p, ['x']); set_options(p, 'abc'); set_options(p, 5); assert p['options'] == DEFAULTS
    assert display_name('someone new') == 'Someone' and display_name(5) == '5' and display_name(True) == 'True'
    assert display_name('text', 'saga') == 'Phone' and display_name('dad') == 'Dad' and display_name('hannes', 'vento') == 'Hannes'
    print('vento_subtitles self-check ok: %d story lines in %d cues, all within %d x %d characters and %.1f to %.1f s; '
          'names readable at %.1f:1 or better from background %.2f up' % (len(every), total, MAX_LINES, MAX_CHARS, MIN_SECONDS,
                                                                           MAX_SECONDS, MIN_CONTRAST, MIN_BACKGROUND))
