"""Summarize a robot-e6-soak.py run directory. No game startup, no imputed time or GPU bytes."""
from collections import Counter,defaultdict
import json, math, sys, pathlib
R=pathlib.Path(sys.argv[1]);rows=[json.loads(x) for x in (R/'timeline.jsonl').read_text().splitlines()];status=json.loads((R/('run.json' if (R/'run.json').exists() else 'status.json')).read_text())
rows=[r for r in rows if r['phase']=='soak'];samples=[r for r in rows if r['event']=='sample'];events=Counter(x['event'] for x in rows);dists={};B=None;resource=defaultdict(list);gl=defaultdict(list);js=[];same=defaultdict(list);bad=defaultdict(set);times=[];last=None
for sample in samples:
 x=sample['data'];st=x['state'];B=x['frameBinUpperMs'];t=sample['elapsed'];times.append(t)
 for group,dist in x['intervals'].items():
  out=dists.setdefault(group,{'n':0,'sum':0,'max':0,'h':[0]*(len(B)+1)})
  for k in ('n','sum'):out[k]+=dist[k]
  out['max']=max(out['max'],dist['max']);out['h']=[a+b for a,b in zip(out['h'],dist['h'])]
 for k in ('geometries','textures','programs','triangles','draws'):
  if isinstance(st.get(k),(int,float)):resource[k].append(st[k])
 for k,(a,b) in x['glCreatesDeletes'].items():gl[k].append(a-b)
 h=x.get('cdpHeap',{}).get('usedSize')
 if h is not None:js.append(h)
 # Only separated visits to same moving course/tier/state. When unlike sections/loading/pause are compared,
 # different visible props, pipelines, uncollected JS and scene caches can make an apparent trend meaningless.
 if st['screen']=='ride' and not st['busy'] and st.get('r') and st['r'].get('finite') and not st['freeze']:
  r=st['r'];key=(st.get('courseId'),st.get('mountain'),st.get('route'),st.get('mode'),st.get('weather'),st.get('rung'),int(r['d']//100))
  if all(x is not None for x in [r.get('d'),h]):
   visit={'second':t,'textures':st.get('textures'),'geometries':st.get('geometries'),'programs':st.get('programs'),'heapMiB':round(h/1048576,2),'liveGLtextureHandles':gl['Texture'][-1] if gl['Texture'] else None}
   if not same[key] or t-same[key][-1]['second']>120:same[key].append(visit)
 if st.get('fatal') or st.get('lost'):bad['game-fatal-or-lost'].add(round(t,1))
 for k in ('lost','restores','hidden','holes','nonfinite'):
  if x.get(k):bad[k].add(x[k])
def dist(x):
 h=x['h'];N=x['n'];p=lambda n:next((B[i] if i<len(B) else None for i in range(len(h)) if sum(h[:i+1])>=math.ceil(n*N)),None)
 return {'samples':N,'meanMs':round(x['sum']/max(N,1),2),'p50UpperBinMs':p(.50),'p95UpperBinMs':p(.95),'p99UpperBinMs':p(.99),'maxMs':round(x['max'],2),'over250ms':sum(h[7:]),'over1s':sum(h[9:])}
def describe(v):return {'start':v[0],'min':min(v),'max':max(v),'end':v[-1]} if v else None
warn=Counter((x['event'],str(x.get('text') or x.get('reason') or x.get('path') or '')) for x in rows if x['event'] in ('http-error','console-error','console-warning','page-error','page-crash','request-failure','blocked-external','harness-exit'))
n=sorted([(len(v),str(k),v) for k,v in same.items() if len(v)>1],reverse=True)
print(json.dumps({'run':status,'events':dict(events),'instrumentSampleCount':len(samples),'timeCoveredByPeriodicSamples':{'first':times[0] if times else None,'last':times[-1] if times else None,'largestGapSeconds':max([0]+[b-a for a,b in zip(times,times[1:])])},'RAFAndRenderedFrameIntervals':{k:dist(x) for k,x in sorted(dists.items())},'rendererCounts':{k:describe(v) for k,v in resource.items()},'createdMinusExplicitlyDeletedObjects':{k:describe(v) for k,v in gl.items()},'CDPUsedJSHeapMiB':describe([round(z/1048576,2) for z in js]),'cumulativeFlags':{k:sorted(v) for k,v in bad.items()},'errorsWarnings':[[k,t,c] for (k,t),c in warn.most_common(60)],'closestLikeForLikeAnchorGroups':{k:v for _,k,v in n[:12]},'anchorCaveat':'Visits separated by >120s, same course/route/mode/weather/rung and 100m passage. Caches, contents in view and JS GC can still differ; no forced-GC or VRAM byte claim.'},indent=2,default=str))
