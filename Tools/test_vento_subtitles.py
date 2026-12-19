"""Checks Tools/vento_subtitles.py (new: subtitles for the story lines) against the original JavaScript (AlpineWorld 2.10 src/career.js, saga.js, lesson.js, scenes.js) run in node.
Run: python Tools/test_vento_subtitles.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

The subtitles are new, so there is no JavaScript to compare them with. What is compared with node is everything
they are made from: every line the three story files can say (both scripts' briefs, results and replies, the
assembly's endings over a grid of counts, every lesson coach's line on skis and on a board, and lesson.js's plain
lines, read out of the file itself), in order, with speaker and text exactly; a deep search of the JS scripts that
any [speaker, text] pair anywhere is among them; and the names and caption tints the web game gives each speaker
(scenes.js nameOf, wardrobe, dress, saga.js labels, career.js cast, and the cards' colours in style.css). Then every one of those lines is cut into cues
and checked: the cues' joined text is the line exactly, in order, within 2 lines of 42 characters, no word broken,
the fewest cues, and the timing rules. The queue, skip/advance, the options and the contrast rule are checked on
the whole of both stories played through. Fall Line's phone lines are checked against scenes.js stage()'s own
beats (the sender cut off as the cut scene shows it) and its regex on odd texts; then bad frame steps, a missing or
wrong book, odd option values, the names-off turn mark and the close tints, and that the docstring's data shapes
and numbers are what the code makes.
"""
import sys, os, re, json, math, random; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_story as story
import vento_subtitles as v

HEAD = """
const C=await src('career'), G=await src('saga'), L=await src('lesson'), S=await src('scenes')
const fs=await import('node:fs')
// lesson.js keeps its plain lines to itself: read them out of the file.
const m=/const plain=(\\{[\\s\\S]*?\\})\\s*\\n/.exec(fs.readFileSync(new URL('lesson.js',__src),'utf8'))
const plain=Function('return '+m[1])()
"""
FINALES = [[{'votes': vo, 'against': 38 - vo, 'bank': b, 'kept': vo >= 20}, cash]
           for vo in (0, 19, 20, 24, 38) for b in (-2, 0, 1) for cash in (-5000, 0, 90000)]

_cache = {}
def js_lines():
    if 'lines' not in _cache:
        _cache['lines'] = run_js(HEAD + """
const lines=[]
const itemLines=(book,it)=>{
  const add=(where,ls)=>(ls||[]).forEach((l,k)=>lines.push({book,item:it.id,where:where+'.'+k,speaker:l[0],text:l[1]}))
  if(Array.isArray(it.brief))add('brief',it.brief)
  for(const [tier,ls] of Object.entries(it.after||{}))add('after.'+tier,ls)
  ;(it.options||[]).forEach((o,i)=>add('options.'+i+'.reply',o.reply))
  if(it.lesson)for(const [field,board] of [['say',false],['board',true]])for(const [key,v] of Object.entries(it[field]||{}))
    for(let n=0;n<(Array.isArray(v)?v.length:1);n++)
      lines.push({book,item:it.id,where:field+'.'+key+'.'+n,speaker:it.coach,text:L.LessonRun.prototype.line.call({item:it,board},key,n)})
}
C.script.forEach(it=>itemLines('vento',it))
input.finales.forEach(([r,cash],f)=>C.finale(r,cash).forEach((l,k)=>lines.push({book:'vento',item:'vote',where:'finale.'+f+'.'+k,speaker:l[0],text:l[1]})))
G.script.forEach(it=>itemLines('saga',it))
for(const key of Object.keys(plain))lines.push({book:'lesson',item:'',where:'plain.'+key+'.0',speaker:'',text:plain[key]})
// Anything in either script shaped like a line, wherever it sits, to prove the walk above misses nothing.
const who=new Set([...Object.keys(G.people),...Object.keys(C.cast),'note','text']),pairs=[]
const walk=x=>{
  if(Array.isArray(x)){
    if((x.length===2||x.length===3)&&typeof x[0]==='string'&&typeof x[1]==='string'&&who.has(x[0]))pairs.push([x[0],x[1]])
    else x.forEach(walk)
  }else if(x&&typeof x==='object')Object.values(x).forEach(walk)
}
walk(C.script);walk(G.script)
// Every coach key a lesson can ask for, on both sports, through LessonRun.line (the plain line where the story has none).
const keys=Object.keys(plain),coach=[]
for(const it of G.script)if(it.lesson)for(const board of [false,true])for(const key of [...keys,'nokey'])for(const n of [0,1,2,5])
  coach.push([it.id,board,key,n,L.LessonRun.prototype.line.call({item:it,board},key,n)])
const speakers=[...who,'you','someone','\\u00e9lodie','\\ud83d\\ude00x','','someone new','a b c','\\u00dfx','\\ud801\\udc28x','\\nab c',' lead',5,true,1.5]
out({lines,pairs,coach,plainCheck:keys.map(k=>L.LessonRun.prototype.line.call({item:{},board:false},k,0)===plain[k]),
  names:speakers.map(S.nameOf),tints:speakers.map(id=>S.dress(id).tint),wardrobe:Object.fromEntries(Object.entries(S.wardrobe).map(([k,w])=>[k,w.tint])),
  labels:G.labels,cast:Object.fromEntries(Object.entries(C.cast).map(([k,v])=>[k,v[0].split(' ')[0]])),
  people:Object.fromEntries(Object.entries(G.people).map(([k,v])=>[k,v[0].split(' ')[0]])),speakers})""", {'finales': FINALES})
    return _cache['lines']


def check_cues_of(text, made):
    """Every rule for one line's cues (a phone line's cut-off sender, if any, is the first cue's `head`)."""
    assert v.joined(made) == text, (text, made)
    head = made[0]['head'] if made else ''
    assert text.startswith(head) and all(c['head'] == '' for c in made[1:])
    text = text[len(head):]
    # Each cue's `text` runs from its first word to its last (the first cue's from the line's start), `tail` is whitespace.
    for q, c in enumerate(made):
        assert c['text'] and c['text'][-1] not in ' \t\n\r' and c['tail'].strip(' \t\n\r') == '', c
        if q: assert c['text'][0] not in ' \t\n\r', c
        else: assert text.startswith(c['text']) and c['text'].lstrip(' \t\n\r') == text.lstrip(' \t\n\r')[:len(c['text'].lstrip(' \t\n\r'))], c
    words = v._WORD.findall(text)
    assert len(made) == math.ceil(v.fewest_lines(words) / v.MAX_LINES), text           # the fewest cues
    assert [c['part'] for c in made] == list(range(len(made))) and all(c['of'] == len(made) for c in made)
    got = []
    for c in made:
        v._check_cue(c)
        for l in c['lines']: got += l.split(' ')
    assert got == words, text                                                            # whole words, in order


# ---------------------------------------------------------------------------------------------------------------
def check_story_lines():
    js = js_lines()
    py = v.story_lines([tuple(f) for f in FINALES])
    same(js['lines'], py)                                         # every line, in order, speaker and text exactly
    assert json.dumps(js['lines'], ensure_ascii=False) == json.dumps(py, ensure_ascii=False)
    assert all(js['plainCheck'])
    have = {(l['speaker'], l['text']) for l in py}
    missing = [p for p in js['pairs'] if tuple(p) not in have]
    assert not missing, missing[:5]
    for it_id, board, key, n, text in js['coach']:
        it = next(i for i in story.script if i['id'] == it_id)
        assert v.coach_line(it, key, n, board) == text, (it_id, board, key, n)
    total = 0
    for l in py:
        made = v.cues(l['speaker'], l['text'], l['book'])
        check_cues_of(l['text'], made)
        total += len(made)
    print('     %d lines (%d in the scripts, %d coach calls checked), %d cues' % (len(py), len(js['pairs']), len(js['coach']), total))


def check_names_and_tints():
    js = js_lines()
    css = run_js("const fs=await import('node:fs');out(fs.readFileSync(new URL('style.css',__src),'utf8'))")
    rule = lambda sel: css[css.index(sel + '{'):].split('}')[0]
    assert 'background:' + v.CARDS['paper']['box'] in rule('.cut-card.paper') and 'color:' + v.CARDS['paper']['ink'] in rule('.cut-card.paper')
    assert 'color:' + v.CARDS['paper']['label'] in rule('.cut-card.paper small')
    assert 'background:' + v.CARDS['phone']['box'] in rule('.cut-card.phone') and 'color:' + v.CARDS['phone']['label'] in rule('.cut-card.phone small')
    assert 'background:' + v.CARDS['phone']['bubble'] in rule('.cut-card.phone p') and 'color:' + v.CARDS['phone']['ink'] in rule('.cut-card.phone p')
    for sp, name, tint in zip(js['speakers'], js['names'], js['tints']):
        assert v.base_tint(sp) == tint, (sp, tint)
        if sp in ('note', 'text'): assert v.display_name(sp, 'saga') == js['labels'][sp]
        elif sp: assert v.display_name(sp, 'saga') == name, (sp, name)
        else: assert v.display_name(sp) is None
    same(js['wardrobe'], v.TINTS)
    same(js['labels'], v.PAPER_NAMES['saga'])
    for k, name in js['cast'].items(): assert v.display_name(k, 'vento') == name
    for k, name in js['people'].items(): assert v.display_name(k, 'saga') == name
    assert v.PAPER_NAMES['vento'] == {'note': 'Note under the wiper', 'text': 'Staff phone'}    # ui.js scene()'s paper


def check_wrapping():
    # Lengths around every limit, single words, whitespace kept exactly, no-break spaces kept inside a word.
    for n in list(range(1, 100)) + [126, 127, 128, 168, 169, 170, 300]:
        for wl in (1, 3, 7, 12):
            text = ' '.join(('w' * wl)[:max(1, min(wl, n - i))] for i in range(0, n, wl + 1))
            check_cues_of(text, v.cues('dad', text, 'saga'))
    assert v.wrap('x' * 42)[0]['lines'] == ['x' * 42] and v.wrap('x' * 43)[0]['lines'] == ['x' * 43]   # a word is never cut
    for text in (' lead', 'trail ', '  a  b  ', 'a\tb\nc', 'one\u00a0two three', 'x' * 60 + ' y', 'y ' + 'x' * 90 + ' z',
                 'x' * 50 + ' ' + ' '.join(['abcde'] * 7) + ' ' + 'y' * 44 + ' end'):
        check_cues_of(text, v.cues('mum', text, 'saga'))
    assert v.cues('dad', '', 'saga') == [] and v.cues('dad', ' \n ', 'saga') == [] and v.cues('dad', None, 'saga') == []
    # Random texts of story words.
    words = sorted({w for l in v.story_lines() for w in l['text'].split()})
    rng = random.Random(7)
    for _ in range(1500):
        text = ' '.join(rng.choice(words) for _ in range(rng.randint(1, 60)))
        check_cues_of(text, v.cues('lena', text, 'saga'))
    # Sense: a cue that can end on a full stop does.
    t = 'He was green at the second split. Four tenths up. Then the clock kept running and nobody came round the corner.'
    assert [c['lines'] for c in v.cues('lena', t, 'saga')] == [['He was green at the second split.'],
                                                       ['Four tenths up. Then the clock kept', 'running and nobody came round the corner.']]


def check_timing():
    for n, want in ((1, 1.5), (22, 1.5), (23, 23 / 15), (45, 3.0), (84, 84 / 15), (85, 85 / 15), (105, 7.0), (106, 7.0), (400, 7.0)):
        assert v.seconds_for(['x' * n]) == want, (n, v.seconds_for(['x' * n]))
    assert v.seconds_for(['ab', 'cd']) == 1.5 and v.seconds_for(['a' * 40, 'b' * 40]) == 81 / 15      # the space between the lines counts
    made = v.cues('dad', ' '.join(['word'] * 60), 'saga')
    sc = v.schedule(made, 10.0)
    assert sc[0]['start'] == 10.0
    for c, s in zip(made, sc): assert abs(s['end'] - s['start'] - c['seconds']) < 1e-12
    for a, b in zip(sc, sc[1:]): assert abs(b['start'] - a['end'] - v.GAP) < 1e-12


def _play(lines_by_book, dt, opts=None):
    p = v.player(opts)
    want = []
    for book, lines in lines_by_book:
        v.say_lines(p, lines, book)
        want += [c for sp, text in lines for c in v.cues(sp, text, book)]
    while p['queue'] or p['cue']: v.tick(p, dt)
    return p, want


def check_queue():
    # Both stories played through at once, at several frame steps: same times as schedule(), never overlapping.
    vento_lines = [[l['speaker'], l['text']] for l in v.story_lines() if l['book'] == 'vento']
    saga_lines = [[l['speaker'], l['text']] for l in v.story_lines() if l['book'] == 'saga']
    for dt in (1 / 60, 1 / 30, 0.25, 1.3):
        p, want = _play([('vento', vento_lines[:150]), ('saga', saga_lines[:150])], dt)
        sc = v.schedule(want)[-v.HISTORY:]
        got = p['history']
        assert len(got) == v.HISTORY
        for g, s in zip(got, sc): assert abs(g['start'] - s['start']) < 1e-9 and abs(g['end'] - s['end']) < 1e-9, (dt, g, s)
        for a, b in zip(got, got[1:]): assert b['start'] >= a['end'] + v.GAP - 1e-9
    # A line queued while the box is idle starts at once; one queued during the gap waits for the gap.
    p = v.player(book='saga')
    v.tick(p, 5.0); v.say(p, 'dad', 'Box.')
    assert v.visible(p)['start'] == 5.0 and v.visible(p)['name'] == 'Dad'
    v.tick(p, 1.5); assert v.visible(p) is None
    v.say(p, 'dad', 'Stopped. In it.'); assert v.visible(p) is None
    v.tick(p, 0.25); assert v.visible(p)['lines'] == ['Stopped. In it.'] and v.visible(p)['name'] is None   # same speaker, straight on
    v.tick(p, 3.0); v.say(p, 'dad', 'That’s the one.'); assert v.visible(p)['name'] == 'Dad'                # after the box stood idle
    # advance: ends the cue now; with the box in its gap, brings the next on at once. skip: drops the rest of the line.
    p = v.player(book='saga')
    long = ' '.join(['snow'] * 70)
    v.say(p, 'lena', long); v.say(p, 'dad', 'Box.')
    n = v.visible(p)['of']
    assert n >= 3 and v.advance(p) and v.visible(p) is None and v.advance(p) and v.visible(p)['part'] == 1
    assert v.skip(p) and not any(q['line'] == 0 for q in p['queue'])
    v.tick(p, v.GAP); assert v.visible(p)['lines'] == ['Box.'] and v.visible(p)['name'] == 'Dad'
    assert v.skip(p) and not v.skip(p) and not v.advance(p)
    assert [(h['line'], h['part']) for h in p['history']] == [(0, 0), (0, 1), (1, 0)]
    v.say(p, 'mum', 'Ivo.'); v.clear(p); assert v.visible(p) is None and p['queue'] == []
    # skip pressed in the gap between two cues of one line drops the rest of that line, and only that line.
    for gap_at in (0.0, 0.1, v.GAP - 0.01):
        p = v.player(book='saga')
        v.say(p, 'lena', long); v.say(p, 'dad', 'Box.')
        v.tick(p, p['until'] + gap_at); assert v.visible(p) is None and p['queue'][0]['line'] == 0
        assert v.skip(p) and [q['line'] for q in p['queue']] == [1] and v.visible(p) is None
        assert v.tick(p, v.GAP)['lines'] == ['Box.'] and [(h['line'], h['part']) for h in p['history']] == [(0, 0)]
    # ...but in the gap after a line's last cue it drops nothing of the next line.
    p = v.player(book='saga'); v.say(p, 'dad', 'Box.'); v.say(p, 'dad', 'Stopped. In it.')
    v.tick(p, p['until'] + 0.1); assert v.visible(p) is None and not v.skip(p) and len(p['queue']) == 1
    assert v.tick(p, v.GAP)['lines'] == ['Stopped. In it.']
    # Every line of both stories through one player with skips and advances at random: still never overlapping.
    rng = random.Random(3)
    p = v.player(book='saga')
    for sp, text in saga_lines[:300]:
        v.say(p, sp, text)
        for _ in range(rng.randint(0, 3)):
            r = rng.random()
            if r < .1: v.skip(p)
            elif r < .2: v.advance(p)
            v.tick(p, rng.random() * 2)
    while p['queue'] or p['cue']: v.tick(p, 0.5)
    for a, b in zip(p['history'], p['history'][1:]): assert b['start'] >= a['end'] + v.GAP - 1e-9 and a['end'] >= a['start']


def check_options_and_contrast():
    js = js_lines()
    speakers = set(js['speakers']) | set(v.TINTS)
    for a in (0.0, 0.3, v.MIN_BACKGROUND, 0.65, 0.7, v.BACKGROUND, 0.8, 0.9, 0.95, 1.0, 2.0, 'x', None):
        o = v.options_of({'background': a})
        assert v.MIN_BACKGROUND <= o['background'] <= 1
        bg = v.box_behind(o['background'])
        assert v.contrast(v.WHITE, bg) >= v.MIN_CONTRAST
        for sp in speakers:
            if v.kind_of(sp) == 'say': assert v.contrast(v.speaker_colour(sp, o), bg) >= v.MIN_CONTRAST, (sp, a)
    for sp, tint in v.TINTS.items(): assert v.speaker_colour(sp, {'background': 1}) == tint     # a solid box: the game's own colours
    # Names off: the colour is the only cue to who speaks, so even on the thinnest box each speaker keeps their own
    # tint (the box is drawn at NAMES_OFF_BACKGROUND), the speakers stay apart, and it all still reads at 4.5:1.
    for a in (v.MIN_BACKGROUND, 0.65, 0.7, v.BACKGROUND, 0.9, 1.0):
        drawn = {}
        for sp in sorted(speakers, key=str):
            if v.kind_of(sp) != 'say' or not sp: continue
            p = v.player({'names': False, 'background': a}, 'saga'); v.say(p, sp, 'It will be minus four.')
            d = v.visible(p)
            assert d['opacity'] == max(a, v.NAMES_OFF_BACKGROUND) and d['textColour'] == v.base_tint(sp), (sp, a, d)
            assert v.contrast(d['textColour'], v.box_behind(d['opacity'])) >= v.MIN_CONTRAST
            drawn.setdefault(d['textColour'], set()).add(v.base_tint(sp))
        assert all(len(t) == 1 for t in drawn.values()) and len(drawn) == len(set(v.TINTS.values()) | set(v.UNDRESSED)), (a, drawn)
    p = v.player({'names': False, 'background': 0.6}, 'lesson'); v.say(p, '', 'Up you get. Again.')
    assert v.visible(p)['opacity'] == 0.6 and v.visible(p)['textColour'] == '#ffffff'       # nobody named: white, own box
    # Options are held to what is allowed, whatever type they come as.
    for o, want in (({'names': 'false'}, False), ({'names': 'FALSE '}, False), ({'names': 'true'}, True), ({'names': False}, False),
                    ({'names': 0}, False), ({'names': 1}, True), ({'names': 'no'}, True), ({'names': None}, True),
                    ({'names': []}, True), ({'names': 2}, True), ({'names': {}}, True)):
        assert v.options_of(o)['names'] is want, (o, v.options_of(o))
    for size in (['x'], {'a': 1}, None, 3, 'Large', 'huge'): assert v.options_of({'size': size})['size'] == 'medium', size
    assert v.options_of({'size': 'small'})['size'] == 'small' and v.options_of(['x']) == v.options_of(None) == v.DEFAULTS
    p = v.player({'names': 'false', 'size': ['x']}, 'saga'); v.say(p, 'dad', 'Box.'); assert v.visible(p)['name'] is None
    for card in v.CARDS.values():
        assert v.contrast(card['ink'], card['bubble'] or card['box']) >= v.MIN_CONTRAST and v.contrast(card['label'], card['box']) >= v.MIN_CONTRAST
        assert v.contrast(card['ink'], card['box']) >= v.MIN_CONTRAST
    assert abs(v.contrast('#000000', '#ffffff') - 21) < 1e-9 and v.contrast('#777777', '#777777') == 1
    # What gets drawn, per option.
    for size in ('small', 'medium', 'large', 'giant'):
        for names in (True, False):
            p = v.player({'size': size, 'names': names, 'background': 0.7}, 'vento')
            v.say(p, 'gerard', 'It will be minus four.')
            d = v.visible(p)
            assert d['size'] == v.SIZES.get(size, v.SIZES['medium']) and abs(d['nameSize'] - d['size'] * v.NAME_SCALE) < 1e-12
            assert d['style'] == 'say' and d['box'] == '#0d1117' and not d['italic']
            colour = v.speaker_colour('gerard', {'background': 0.7})
            assert d['opacity'] == (0.7 if names else v.NAMES_OFF_BACKGROUND)
            if names: assert d['name'] == 'Gérard' and d['nameColour'] == colour and d['textColour'] == '#ffffff'
            else: assert d['name'] is None and d['textColour'] == v.TINTS['gerard'] == v.speaker_colour('gerard', {'background': 0.7, 'names': False})
            v.set_options(p, {'background': 1.0})
            assert v.visible(p)['opacity'] == 1.0
    for book, sp, label, style in (('saga', 'note', 'Note in the kit bag', 'paper'), ('saga', 'text', 'Phone', 'phone'),
                                   ('vento', 'note', 'Note under the wiper', 'paper'), ('vento', 'text', 'Staff phone', 'phone')):
        p = v.player({'names': False, 'background': 0.6})
        v.say(p, sp, '88. Green wax, it will be minus eight. Bring the files back. I.', book)
        d = v.visible(p)
        card = v.CARDS[style]
        assert d['style'] == style and d['name'] == label and d['opacity'] == 1.0 and d['italic'] == (style == 'paper')
        assert d['box'] == card['box'] and d['textColour'] == card['ink'] and d['nameColour'] == card['label'] and d['bubble'] == card['bubble']
    # A lesson's coach is named; lesson.js's plain lines, said by nobody in particular, are not.
    box = next(i for i in story.script if i['id'] == 'box')
    made = v.coach_cues(box, 'again', 1)
    assert made[0]['name'] == 'Dad' and v.joined(made) == 'Last box. I didn’t make a fourth. I did, but it’s in the car park.'
    assert v.coach_cues({}, 'fall')[0]['name'] is None and v.joined(v.coach_cues({}, 'fall')) == 'Up you get. Again.'


def check_views():
    # The engine's own view of each item, both books, cut into cues line by line.
    n = 0
    for make, book in ((lambda m: story.create_career(m), 'vento'), (lambda m: story.create_saga(m), 'saga')):
        car = make(story.Memory())
        for _ in range(200):
            view = car.view()
            assert view['book'] == book
            for line, made in zip(view.get('lines') or [], v.view_cues(view)):
                check_cues_of(line[1], made); n += 1
            item = view['item']
            if item['type'] == 'choice' and view['stage'] == 'brief': car.choose(0); continue
            if item['type'] == 'job' and view['stage'] != 'debrief':
                h = car.begin(item); car.finish(h, {'finished': True, 'misses': 0, 'falls': 0, 'hits': 0, 'time': 1, 'top': 1, 'medal': 0,
                                                    'landings': 9, 'points': 9999, 'cover': 100, 'trap': 999, 'jolts': 0})
                if car.view()['stage'] != 'debrief': break
                continue
            if not car.advance(): break
        assert view['step'] == view['total'] - 1, (book, view['step'])       # played to the last item
    assert n > 300, n
    print('     %d lines seen through the story engines' % n)


def check_phone_senders():
    # Fall Line's phone lines as its cut scene shows them: scenes.js stage() run on every view of the script that has
    # a phone line, and its regex (read out of the file) on odd texts; One winter at Vento keeps the whole text.
    odd = ['Mum: hi', 'Mum:hi', 'Mum:   hi', 'Mum:\n hi', 'Mum: hi\nthere', 'Mum:', ':no name', 'a' * 20 + ': x', 'a' * 21 + ': x',
           '\U0001f600' * 10 + ': x', '\U0001f600' * 11 + ': x', 'a' * 19 + '\U0001f600: x', 'one: two: three', 'Mum:\u00a0\ufeffhi', 'Mum:\u2028hi', 'Mum: a\u2029b',
           'Mum: a\rb', 'no colon', '', 'x\ny: z', 'Mum:\x1chi', '\u00e9: \u00e9']
    js = run_js("""const G=await src('saga'),S=await src('scenes'),fs=await import('node:fs')
const code=fs.readFileSync(new URL('scenes.js',__src),'utf8'),at=code.indexOf("if(kind==='text'){const m=")
const re=Function('return '+code.slice(at).split('.exec(')[0].split('const m=')[1])()
const beats=[]
for(const it of G.script){
  const views=[]
  if(Array.isArray(it.brief))views.push({book:'saga',item:it,stage:'brief',lines:it.brief})
  for(const [tier,ls] of Object.entries(it.after||{}))views.push({book:'saga',item:it,stage:'debrief',tier,lines:ls})
  ;(it.options||[]).forEach((o,i)=>views.push({book:'saga',item:it,stage:'after',pick:i,lines:o.reply||[]}))
  for(const v of views){
    if(!v.lines.some(l=>l[0]==='text'))continue
    const w=S.whereOf(it),plan=S.stage(v,{loaded:{n:w.n,r:w.r??4}})
    plan.beats.forEach((b,k)=>{if(b.kind==='text')beats.push({line:v.lines[k][1],from:b.from??null,text:b.text,name:b.name})})
  }
}
out({beats,re:String(re),odd:input.map(t=>{const m=re.exec(t);return m?[m[1],m[2]]:null})})""", odd)
    assert js['re'] == '/^([^:]{1,20}):\\s*(.*)$/', js['re']
    assert len(js['beats']) >= 10 and any(b['from'] for b in js['beats'])
    for b in js['beats']:
        made = v.cues('text', b['line'], 'saga')
        check_cues_of(b['line'], made)
        assert made[0]['name'] == (b['from'] or b['name']), b                          # cutscene.js: b.from||b.name
        assert ''.join(c['text'] + c['tail'] for c in made) == b['text'], b            # the message without the prefix
        whole = v.cues('text', b['line'], 'vento')
        assert whole[0]['name'] == 'Staff phone' and whole[0]['head'] == '' and v.joined(whole) == b['line']
    for t, m in zip(odd, js['odd']):
        got = v.sender(t)
        assert (None if got is None else [got[0], t[got[1]:]]) == m, (t, got, m)
        if t.strip():
            made = v.cues('text', t, 'saga')
            check_cues_of(t, made)
            if m and v._WORD.search(m[1]): assert made[0]['name'] == m[0]
    p = v.player({'names': False}, 'saga'); v.say(p, 'text', 'Dad: clear and cold tomorrow.')
    d = v.visible(p); assert d['name'] == 'Dad' and d['lines'] == ['clear and cold tomorrow.'] and d['style'] == 'phone' and d['mark'] is None


def check_robustness():
    # A bad frame step (NaN, infinite, negative, not a number) moves the clock by nothing: the captions carry on.
    for bad in (math.nan, math.inf, -math.inf, -5.0, -1e-9, None, 'x', [1]):
        p = v.player(book='saga')
        v.tick(p, 10.0); v.say(p, 'dad', 'Box.')
        v.tick(p, bad); assert p['clock'] == 10.0 and v.visible(p)['lines'] == ['Box.'], bad
        v.advance(p)
        for i in range(5):
            v.say(p, 'dad', 'line %d' % i); v.tick(p, 0.1)
            if i == 0: assert v.visible(p) is None                                     # the gap after an advance
        v.tick(p, bad); v.tick(p, 0.2); assert v.visible(p)['lines'] == ['line 0'], bad
        while p['queue'] or p['cue']: v.tick(p, 0.5)
        assert all(h['end'] >= h['start'] and math.isfinite(h['end']) for h in p['history']), (bad, p['history'])
        assert [h['lines'] for h in p['history']][-5:] == [['line %d' % i] for i in range(5)]
    # A book has to be named; a wrong one is refused (a Vento note never quietly gets Fall Line's label).
    for call in (lambda: v.say(v.player(), 'note', 'Saw it from the cat. Not bad. H.'), lambda: v.cues('note', 'x', None),
                 lambda: v.cues('dad', 'x', 'Vento'), lambda: v.player(book='fall line'), lambda: v.view_cues({'lines': [['dad', 'x']]})):
        try: call()
        except ValueError: continue
        raise AssertionError('accepted without a known book')
    try: v.cues('dad', 'x'); raise AssertionError('cues() without a book')
    except TypeError: pass
    p = v.player(book='vento'); v.say(p, 'note', 'Saw it from the cat. Not bad. H.'); assert v.visible(p)['name'] == 'Note under the wiper'
    p = v.player(book='saga'); v.say(p, 'note', 'Saw it from the cat.', 'vento'); assert v.visible(p)['name'] == 'Note under the wiper'
    # Odd option values and texts do not crash: set_options() ignores what is not a dict, a None text makes no cues.
    p = v.player({'size': 'large', 'names': False}, 'saga')
    for o in (['x'], 'abc', 5, None, (1, 2)):
        v.set_options(p, o); assert p['options'] == {'size': 'large', 'background': v.BACKGROUND, 'names': False}, o
    assert v.say(p, 'dad', None) == 0 and not p['queue'] and v.say(p, 'dad', 42) == 1 and v.visible(p)['lines'] == ['42']


def check_names_off_mark():
    # Colour is not the only sign of who speaks: the close tints are known (and named in the docstring), and with
    # names off every new speaker's turn carries TURN_MARK, a continuing one none.
    items = {}
    for l in v.story_lines():
        if v.kind_of(l['speaker']) == 'say' and l['speaker']: items.setdefault((l['book'], l['item']), set()).add(l['speaker'])
    close = {(a, b) for a in v.TINTS for b in v.TINTS if a < b and v.delta_e(v.TINTS[a], v.TINTS[b]) < 16
             and any(a in s and b in s for s in items.values())}
    assert close == {tuple(sorted(p)) for p in v.CLOSE_TINTS}, close
    doc = ' '.join(v.__doc__.split())
    for a, b in v.CLOSE_TINTS:
        d = '%.1f' % v.delta_e(v.TINTS[a], v.TINTS[b])
        assert d in doc, (a, b, d)
    assert 'are 11.1 apart and talk in the same six items' in doc and sum('lena' in s and 'mum' in s for s in items.values()) == 6
    assert set(v.UNDRESSED) == {v.TINTS[k] for k in ('morag', 'gamper', 'ilaria', 'kenji')}
    assert abs(v.delta_e('#000000', '#ffffff') - 100) < 1e-3 and v.delta_e('#123456', '#123456') == 0
    # The docstring's range of lifted tints at the thinnest box.
    lifted = sorted({v.speaker_colour(s, {'background': v.MIN_BACKGROUND}) for s in v.TINTS} | set(
        v.speaker_colour('x%d' % i, {'background': v.MIN_BACKGROUND}) for i in range(64)))
    assert 'at 0.6 they come out %s to %s' % (lifted[0], lifted[-1]) in doc, lifted
    for names in (False, True):
        p = v.player({'names': names, 'background': 0.6}, 'saga')
        for sp, text in (('lena', ' '.join(['snow'] * 40)), ('lena', 'Again.'), ('mum', 'Ivo.'), ('', 'Up you get.'), ('note', 'Saw it.'), ('mum', 'Ivo.')):
            v.say(p, sp, text)
        marks = []
        while p['queue'] or p['cue']:
            d = v.tick(p, 1 / 30)
            if d and (not marks or marks[-1][0] != (d['line'], d['part'])): marks.append(((d['line'], d['part']), d['mark']))
        n = len(v.cues('lena', ' '.join(['snow'] * 40), 'saga'))
        want = [v.TURN_MARK] + [None] * (n - 1) + [None, v.TURN_MARK, v.TURN_MARK, None, v.TURN_MARK]   # Again. / Ivo. / Up.. / note / Ivo.
        assert [m for _, m in marks] == (want if not names else [None] * len(want)), (names, marks)


def check_documented_shapes():
    # The docstring's data shapes are the keys the code really makes.
    doc = ' '.join(v.__doc__.split())
    def keys(label):
        part = doc[doc.index(label):]
        return set(re.findall(r"'(\w+)'", part[part.index('{'):part.index('}')]))
    p = v.player(book='saga'); v.say(p, 'lena', ' '.join(['snow'] * 40))
    c = v.cues('lena', 'Box.', 'saga')[0]
    assert keys('- a cue (cues()):') == set(c), set(c) ^ keys('- a cue (cues()):')
    assert set(p['cue']) == set(c) | {'line', 'at', 'named'} and set(p['queue'][0]) == set(c) | {'line', 'at'}
    assert keys('- visible():') == set(v.visible(p)), set(v.visible(p)) ^ keys('- visible():')
    v.advance(p)
    assert keys('- a history entry:') == set(p['history'][0])
    assert keys('- player state:') == set(p), set(p) ^ keys('- player state:')


if __name__ == '__main__': main([check_story_lines, check_names_and_tints, check_wrapping, check_timing, check_queue,
                                 check_options_and_contrast, check_views, check_phone_senders, check_robustness, check_names_off_mark,
                                 check_documented_shapes])
