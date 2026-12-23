"""Compare matched outputs from robot-render-matrix.py. Never estimates missing cases."""
import argparse,csv,json,statistics,pathlib
q=argparse.ArgumentParser()
q.add_argument('before');q.add_argument('after');q.add_argument('destination');a=q.parse_args()
before,after=[json.load(open(x)) for x in (a.before,a.after)]
out=pathlib.Path(a.destination);out.mkdir(parents=True,exist_ok=True)
def key(x):return x['i'],x['rung']
bm={key(x):x for x in before['cases']};am={key(x):x for x in after['cases']}
common=sorted(bm.keys() & am.keys())
with (out/'matrix-comparison.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['mountain','rung','quality','fraction','samples','before_p50_ms','after_p50_ms','before_p95_ms','after_p95_ms','before_max_ms','after_max_ms','before_median_calls','after_median_calls','before_median_triangles','after_median_triangles','before_first_draw_ms','after_first_draw_ms'])
 for k in common:
  b,c=bm[k],am[k];assert b['fraction']==c['fraction'] and b['rungActual']==c['rungActual']==k[1]
  w.writerow([c['mountain'],k[1],c['quality'],c['fraction'],len(c['rows']),*[x[n] for n in ('p50','p95','max') for x in (b,c)],*[statistics.median(z[n] for z in x['rows']) for n in ('draws','triangles') for x in (b,c)],b['switchRenderMs'],c['switchRenderMs']])
def med(x):return round(statistics.median(x),2) if x else None
summary={'paired':len(common),'expected':102,'gpu':'ANGLE/SwiftShader', 'frameDefinition':'real World.frame CPU submit + synchronous 1px GPU readback, not delivered FPS', 'beforeMedianOfCaseMediansMs':med([bm[k]['p50'] for k in common]),'afterMedianOfCaseMediansMs':med([am[k]['p50'] for k in common]),'caseCountWithLowerAfterMedian':sum(am[k]['p50']<bm[k]['p50'] for k in common),'beforeMedianMountainSwitchMs':med([x['switchMs'] for x in before['peaks']]),'afterMedianMountainSwitchMs':med([x['switchMs'] for x in after['peaks']]),'beforeWorstLoadLongTaskMs':max([t['durationMs'] for x in before['peaks'] for t in x.get('loadLongTasks',[])],default=None),'afterWorstLoadLongTaskMs':max([t['durationMs'] for x in after['peaks'] for t in x.get('loadLongTasks',[])],default=None),'errors':{'before':before['errors'],'after':after['errors']}}
(out/'matrix-summary.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2))


# List each selected site and observed startup/switch stalls separately.
bp={x['i']:x for x in before['peaks']};ap={x['i']:x for x in after['peaks']}
def longest(x):return max([t['durationMs'] for t in x.get('loadLongTasks',[])],default=0)
mountains=sorted(bp.keys() & ap.keys())
with (out/'load-comparison.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['mountain','route','fraction','before_switch_ms','after_switch_ms','before_longest_observed_browser_task_ms','after_longest_observed_browser_task_ms','baseline_estimated_visible_triangles'])
 for i in mountains:
  b,c=bp[i],ap[i];w.writerow([b['name'],b['route'],b['fraction'],b['switchMs'],c['switchMs'],longest(b),longest(c),next(z['visibleTriangleEstimate'] for z in b['screening'] if z['fraction']==b['fraction'])])
def median_stats(data,qual):
 rows=[data[k] for k in common if k[1]==qual];return med([r['p50'] for r in rows]),med([r['p95'] for r in rows])
def fmt(v):return f'{v:,.1f}' if v is not None else 'n/a'
def longest_label(data):
 entries=[(longest(data[i]),data[i]['name']) for i in mountains];return ('n/a' if not entries else f'{max(entries)[1]} ({fmt(max(entries)[0])} ms)')
def boot(x):return med([k['domToReadyElapsedMs'] for k in x['bootMs'] if k['viewport']==[384,216]])
lines=['# D2: paired rendering measurements','',
f"Measured **{len(common)} of 102** matched mountain/quality combinations, covering {len(mountains)} of 17 locations. A cell is a sampled position, not an entire-piste run. All figures below are milliseconds on a headless **software renderer**, not FPS on a gaming PC or phone.",'',
'## What changed in the measurements','',
f"- Median time to a ready initial game, across fresh contexts: **{fmt(boot(before))} → {fmt(boot(after))} ms**. This includes original page boot and initial world setup; cache state is not a controlled cold install.",
f"- Median real menu-to-course transition across sampled mountains: **{fmt(summary['beforeMedianMountainSwitchMs'])} → {fmt(summary['afterMedianMountainSwitchMs'])} ms**. Longest observed browser task during a transition: before {longest_label(bp)}, after {longest_label(ap)}. A transition that allows the page to paint more often need not finish sooner.",
f"- Over matched cells the median of the within-cell warm medians was **{fmt(summary['beforeMedianOfCaseMediansMs'])} → {fmt(summary['afterMedianOfCaseMediansMs'])} ms**. {summary['caseCountWithLowerAfterMedian']} cells had lower after medians. Small samples and variable system load mean this does not demonstrate a change in consumer frame rate.",'',
'| Quality | Median warm p50, before → after | Median warm p95, before → after |','|---|---:|---:|']
for n,name in enumerate(['Ultra','High','Medium','Light','Battery','Minimum']):
 bm50,bm95=median_stats(bm,n);am50,am95=median_stats(am,n)
 lines.append(f'| {name} | {fmt(bm50)} → {fmt(am50)} | {fmt(bm95)} → {fmt(am95)} |')
lines+=['','## Scope and reproduction','',
'1. Use the unmodified D1 source for “before” and the D2 source for “after”. Run from the local checkout with Node, an existing local Python Playwright installation and a WebGL-capable Chromium executable. No game or test assets are fetched. This lab used Chromium 137.0.7151.0, ANGLE/SwiftShader, Playwright 1.62.0, Linux x86_64.',
'2. Use the version of tools/robot-render-matrix.py supplied with D2 on both checkouts. Example: python tools/robot-render-matrix.py --root /path/to/D1 --browser /path/to/chromium --out before --samples 3; repeat with --root /path/to/D2 --out after --picks before/matrix.json. Run serially; --only 0,16 selects Vento and open Tarnholt, and --resume skips complete cells. Comparison: python tools/robot-render-compare.py before/matrix.json after/matrix.json comparison. For the separately sized screenshots, use --screens-only with a new output directory on each checkout.',
'3. Each mountain starts in a fresh browser context. The original menu boots; the robot selects the longest listed piste (or the real open-mountain entry for Tarnholt). Its camera is staged in follow mode at 4%, 27%, 48%, 70% and 93% of course length. On baseline Ultra it ranks the five stations by an estimated count of frustum-visible indexed triangles including instances. Both versions use the same winning station, for every quality. This is the heaviest of the five screened views by this proxy, not a global worst over every trail and camera path. The camera stays staged during warm samples; these are not timed full downhill rides.',
'4. The matrix is sized at 384×216 CSS pixels to bound software-render cost. Actual render-buffer sizes appropriate to each rung are in the raw JSON. Light and Minimum are the two adaptive-only rungs; the manual Low preset maps to Battery; the test uses the actual renderer rung setter and verifies the active rung. The first-draw measurement includes quality change, camera staging and GPU drain; then three warm World.frame(1/60, ...) renders are individually timed. Reading one pixel via WebGL forces GPU completion; elapsed time is not vsynced present time. Only the continuous game-frame callback is held so it does not double-render; real page input, load pacing and other animation-frame callbacks run. Three samples mean nearest-rank p95 is the largest sample, not a statistically stable tail estimate.',
'5. Each per-cell JSON record contains submit time, total measured time, draw count, triangles, shader program count and buffer size. The CSV lists per-mountain/per-rung medians, tails, first draws and geometry cost. The second CSV identifies the station/trail and detected browser tasks for each mountain. CSS screenshot sizes are 1024×640 Ultra desktop (Vento) and 390×844 Medium touch viewport (Tarnholt), showing the original game UI. Dynamic effects and HUD timing are not bitwise-locked. A touch viewport is not a physical phone.',
'6. The test uses the stock robot bundle of the real entry module with the original HTML shell/CSS, via loopback only; it does not replace missing project assets or represent a successful production distribution build. Browser long tasks are main-thread entries of at least 50 ms, not all stalls. Mobile-size captures were taken separately; use their own JSON for their observations. This SwiftShader driver did not expose KHR_parallel_shader_compile; the extension-gated path cannot be qualified on this driver.','',
f"Recorded qualifying shader-console errors and uncaught page exceptions: {len(before['errors'])} before, {len(after['errors'])} after. This is not driver certification or evidence that every frame on the mountain is hitch-free.",'']
def middle(r,stat): return statistics.median(v[stat] for v in r['rows'])
num_geometry_matches=sum(all(middle(bm[k],stat)==middle(am[k],stat) for stat in ('triangles','draws')) for k in common)
def newly_observed(data):return sum(len({z['programs'] for z in data[k]['rows']})>1 for k in common)
lines+=['## Draw and program checks','',
f'{num_geometry_matches}/{len(common)} matched cells had equal median draw counts and triangle counts. This is not a pixel-by-pixel claim. The count of active renderer programs changed within the three post-staging warm samples in {newly_observed(bm)} before cells and {newly_observed(am)} after cells. A constant count is not proof that no linking, animation variant, or driver stall can occur on a longer run.','']
(out/'README.md').write_text('\n'.join(lines))
