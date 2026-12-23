"""E6 real-time itinerary. Use Tour(page, emit).step() on one live Playwright page.
The host serves the real entry plus robot-build's read observer. Never call frame(),
rideSlice(), warp a skier, alter clocks or award a finish. Step every ~0.5-2s.
"""
import math
import time

# These are observational: controls are sent separately to the actual game.
SNAP = """()=>{const g=testGame,r=g.r,c=g.course,w=g.world,ground=r&&c.heightAt(r.x,r.d);
 const gate=r&&c.gates?.[r.index],look=13;
 const aim=r?(r.crash?1:c.lane?Math.atan2(c.lane(r.d+look)-r.x,look)*2.4-r.yaw*1.5:gate?Math.atan2(gate.x-r.x,Math.max(3,gate.d-r.d))*1.6-r.yaw*.38:0):0;
 return {screen:g.screen,id:c?.map?.id||c?.m?.id,n:c?.mountain,route:c?.route,mode:c?.mode,name:c?.name,open:!!c?.open,
 day:c?.dayKey,quality:w.quality,length:c?.length,ended:!!r?.ended,rider:r&&{d:r.d,x:r.x,y:r.y,time:r.time,diff:r.y-ground,speed:r.speed,falls:r.falls,hits:r.hits},
 launch:g.launch,dialogs:[...g.dialogs],aim,board:r?.board,tape:g.replay?.tape?.duration,draws:w.renderer.info.render.calls}}"""
LIFT = """()=>{const w=testGame.world,b=w.boarding,m=b?.m;let pressed=false;
 if(m&&((m.phase==='hold'&&m.canMove())||(m.phase==='ready'&&m.cue().open))){const e=document.querySelector('.board-btn');if(e?.getClientRects().length){e.click();pressed=true}}
 return {kind:b?.kind,phase:m?.phase,grade:m?.grade||null,travel:m?.travel,seatDistance:w.liftLast??null,over:b?.over,pressed,wall:performance.now()}}"""

class Tour:
    def __init__(self,page,emit):
        self.p=page; self.emit=emit
        self.catalog=page.evaluate("robot.catalog")
        if len(self.catalog)!=16:raise ValueError('Expected 16 numbered mountains: '+repr(self.catalog))
        self.places=[x['id'] for x in self.catalog]+['tarnholt','firnhallow']
        if len(set(self.places))!=18:raise ValueError('Duplicate mountain IDs')
        self.modes=['race','slalom','downhill','cross','glade','bumps','park','free']
        self.cinematics=[];self.requested_tiers=set();self.story_lap=-1
        # robot-build holds narrative films by default. Restore production's normal setting.
        page.evaluate('testGame.film.held=false')
        self.qualities=['eco','medium','eco','high','eco','ultra','eco','medium']
        self.i=self.lap=0;self.stage='home';self.stage0=time.monotonic();self.errors=[];self.held=set()
        self.ridden={};self.completed={};self.lifts=[];self.films=[];self.photos=[];self.conditions=set();self.disciplines=set();self.tiers=set()
        self.allhome=False;self.try_again=False;self.result=None;self.want_photo=False;self.lift_entry=False;self.cinematic_tried=False
        self.log('tour-plan',mountains=self.places,method='same live page; ordinary clocks/RAF; keyboard pilot via real controls')
    def log(self,kind,**extra):
        self.emit(dict(event=kind,kind=kind,lap=self.lap+1,sequence=self.i+1,mountain=self.places[self.i],stage=self.stage,**extra))
    def go(self,stage):
        self.stage=stage;self.stage0=time.monotonic()
        return stage
    def act(self,key):
        return self.push('[data-do="'+key+'"]')
    def push(self,sel,optional=False):
        # Real DOM activations use the same event delegation as keyboard users, without
        # making low-frame-rate animation stability a prerequisite for a soak transition.
        ok=self.p.evaluate("""s=>{const all=[...document.querySelectorAll(s)],possible=all.filter(e=>!e.disabled&&!e.closest('[inert],[aria-hidden="true"],[hidden]'));
        let e=possible.find(e=>e.getClientRects().length)||possible.find(e=>e.closest('details:not([open])'));
        if(!e)return false;let details=e.closest('details:not([open])');if(details){details.querySelector('summary')?.click()}
        if(!e.getClientRects().length)return false;e.scrollIntoView({block:'nearest',inline:'nearest'});e.click();return true}""",sel)
        if not ok and not optional:raise RuntimeError('No active user control '+sel)
        return ok
    def keys(self,want=()):
        want=set(want)
        for k in self.held-want:self.p.keyboard.up(k)
        for k in want-self.held:self.p.keyboard.down(k)
        self.held=want
    def wait(self,expr,timeout=90000):
        self.p.wait_for_function('()=>('+expr+')',polling=250,timeout=timeout)
    def snap(self):return self.p.evaluate(SNAP)
    def next(self):
        self.i+=1
        if self.i==18:self.i=0;self.lap+=1
        self.try_again=False;self.result=None;self.want_photo=False;self.lift_entry=False
        return self.go('home')
    def summary(self):
        return dict(lap=self.lap+1,sequence=self.i+1,stage=self.stage,planned=self.places,
                    ridden=dict(self.ridden),naturalFinishes=dict(self.completed),skies=sorted(self.conditions),
                    qualities=sorted(self.tiers),modes=sorted(self.disciplines),
                    requestedQualityPresets=sorted(self.requested_tiers),lifts=list(self.lifts),storyFilms=list(self.cinematics),films=list(self.films),photos=list(self.photos),errors=list(self.errors))
    def _ride_started(self):
        s=self.snap()
        if s['screen']!='ride' or s['id']!=self.places[self.i] or not s['rider']:raise RuntimeError('Wrong live ride '+repr(s))
        if self.i<16 and (s['n']!=self.i or s['mode']!=self.mode or s['route']!=self.route):raise RuntimeError('Wrong piste '+repr(s))
        if self.i>=16 and not s['open']:raise RuntimeError('Not open mountain '+repr(s))
        self.start=s['rider'];self.last=self.start;self.ride0=time.monotonic();self.lastlog=self.ride0
        self.want_photo=self.i in (0,7,16,17);self.sampled=False;self.report_hole=False
        self.tiers.add(s['quality']);self.conditions.add(s.get('day') or 'default');self.disciplines.add(s['mode'])
        self.log('ride-entered',state=s);self.keys(('ArrowUp',));return self.go('ride')
    def endride(self,s,reason):
        self.keys();r=s['rider'] or self.last;delta=r['d']-self.start['d'];seconds=r['time']-self.start['time']
        ok=delta>=5 and seconds>.25
        self.result=dict(realSeconds=round(time.monotonic()-self.ride0,3),physicsSeconds=round(seconds,3),
                         metres=round(delta,2),courseLength=s['length'],start=self.start,end=r,
                         reason=reason,completed=bool(s['ended'] or (s['open'] and r['d']>=s['length'])),ridden=ok)
        id=self.places[self.i]
        if ok:self.ridden[id]=self.ridden.get(id,0)+1
        if ok and self.result['completed']:self.completed[id]=self.completed.get(id,0)+1
        if not ok:self.errors.append({'mountain':id,'error':'No verified 5m descent','result':self.result})
        self.log('ride-result',result=self.result)
        if s['screen']=='finish' and self.push('[data-do="ski-film"]',True):
            if not self.p.evaluate('testGame.replay.active'):raise RuntimeError('Film button did not open film')
            self.filmstart=self.p.evaluate('testGame.replay.time')
            self.log('film-opened',tape=s['tape'],clock=self.filmstart);return self.go('film')
        return self.go('return')
    def _step(self):
        p=self.p;age=time.monotonic()-self.stage0
        if self.stage=='home':
            self.wait("testGame.ready && testGame.screen==='menu'")
            if self.i==1 and self.story_lap!=self.lap:
                # One real cinematic between peaks, independent of whether the robot has
                # reached a ski-film result. No story advancement or result is applied.
                self.story_lap=self.lap;self.push('#tab-0');self.push('#slide-0 [data-main]')
                return self.go('story-loading')
            self.push('#tab-2');self.push('[data-do="free-open"]',True)
            self.mode=self.modes[self.i%8] if self.i<16 else 'free'
            self.quality=self.qualities[self.i%8] if self.i<16 else 'eco'
            if self.i in (16,17):self.quality='eco' if self.i==17 else 'medium'
            self.route=0 if not self.lap or self.i==0 or self.i>=16 else (self.lap%min(3,len(self.catalog[self.i]['runs'])))
            self.act('options');self.act('quality:'+self.quality)
            if p.locator('[data-do="quality:'+self.quality+'"]').first.get_attribute('aria-pressed')!='true':raise RuntimeError('Quality preset was not selected')
            self.requested_tiers.add(self.quality)
            # Precisely ordinary user settings. The robot doesn't earn curriculum progress.
            for k,val in [('assist',True),('quickup',True),('gentle',True),('learn',False)]:
                l=p.locator('[data-do="set:'+k+'"]')
                if l.count() and (l.first.get_attribute('aria-checked')=='true')!=val:self.act('set:'+k)
            self.act('close');self.wait("testGame.ready && !testGame.dialogs.length")
            # For equal reference samples when returning to mountain 1.
            self.sky=([0,2,5,6,1,3,4,7][(self.i//2)%8] if self.i<16 else [1,5][self.i-16])
            if self.i==0 or self.i>=16 or self.i%2==0:
                self.act('forecast')
                self.act('sky:'+str(self.sky))
                self.wait("testGame.ready && document.querySelector('.forecast') && document.querySelector('[data-do=\"sky:"+str(self.sky)+"\"][aria-pressed=true]')")
                self.log('forecast-selected',skyIndex=self.sky,label=p.locator('[data-do="sky:'+str(self.sky)+'"]').first.inner_text(),day=p.evaluate('testGame.course.dayKey'))
                self.act('close')
            if self.i>=16:
                self.act('open:'+self.places[self.i]);return self.go('loading')
            self.act('map');self.act('pick:'+str(self.i));self.act('mode:'+self.mode)
            self.push('button.course[data-do="route:'+str(self.route)+'"]')
            self.lift_entry=self.i in (1,6,12)
            where='lift' if self.lift_entry else 'top'
            self.push('button[data-map-start="'+where+':'+str(self.route)+'"]')
            self.log('route-selected',route=self.route,mode=self.mode,entry=where,quality=self.quality)
            return self.go('loading')
        if self.stage=='story-loading':
            d=p.evaluate("()=>({on:testGame.film.on,ready:testGame.ready,t:testGame.film.t??0,name:testGame.film.plan?.key,shown:!!document.querySelector('.cut-skip')})")
            if d['on'] and d['shown']:
                self.story_start=dict(d);self.log('story-film-opened',state=d);return self.go('story-film')
            if d['ready'] and self.push('[data-do="scene"]',True):
                return self.go('story-starting')
            if age>100:raise RuntimeError('No story film loaded')
            return self.stage
        if self.stage=='story-starting':
            d=p.evaluate("()=>({on:testGame.film.on,t:testGame.film.t??0,name:testGame.film.plan?.key,shown:!!document.querySelector('.cut-skip')})")
            if d['on'] and d['shown']:
                self.story_start=dict(d);self.log('story-film-opened',state=d);return self.go('story-film')
            if age>75:raise RuntimeError('Watch the scene did not play')
            return self.stage
        if self.stage=='story-film':
            d=p.evaluate("()=>({on:testGame.film.on,t:testGame.film.t??0,beat:testGame.film.i,name:testGame.film.plan?.key})")
            if d['on'] and d['t']-self.story_start['t']>.6:
                rec=dict(key=d['name'],start=self.story_start['t'],end=d['t'],beat=d['beat'])
                self.cinematics.append(rec);self.log('story-film-played',observation=rec);self.push('.cut-skip')
                self.act('quit');return self.go('home')
            if age>35 or not d['on']:raise RuntimeError('No verified motion in story film')
            return self.stage
        if self.stage=='loading':
            screen,ready=p.evaluate('[testGame.screen,testGame.ready]')
            if not ready or screen not in ('lift','ride'):
                if age>120:raise RuntimeError('Load did not finish, '+screen)
                return self.stage
            if screen=='lift':
                self.log('lift-started',state=p.evaluate(LIFT)); self.boarded=None;self.liftlast=None
                return self.go('lift')
            return self._ride_started()
        if self.stage=='lift':
            if p.evaluate("testGame.screen==='ride'"):return self._ride_started()
            b=p.evaluate(LIFT)
            if b['grade'] and self.boarded is None:
                self.boarded=dict(b);self.log('lift-boarded',boarding=b)
            if b['over'] and b['seatDistance'] is not None:
                if self.liftlast is None:self.liftlast=b['seatDistance']
                if self.boarded and b['seatDistance']>self.liftlast+.5:
                    d=dict(id=self.places[self.i],grade=self.boarded['grade'],kind=self.boarded['kind'],
                           metres=round(b['seatDistance']-self.liftlast,2),wallSeconds=round(age,2))
                    self.lifts.append(d);self.log('lift-moved',observation=d)
                    self.act('lift-skip');return self.go('loading')
            if age>110:
                self.log('lift-incomplete',boarding=b);self.errors.append(dict(mountain=self.places[self.i],error='Lift ride not verified before timeout',state=b))
                self.act('lift-skip');return self.go('loading')
            return self.stage
        if self.stage=='ride':
            s=self.snap();r=s['rider'] or self.last;self.last=r;elapsed=time.monotonic()-self.ride0
            if s['screen']=='finish' or s['ended']:return self.endride(s,'finish')
            if s['screen']!='ride':raise RuntimeError('Unexpected ride screen '+repr(s))
            if not all(math.isfinite(r[k]) for k in ('x','y','d','diff','speed')):raise RuntimeError('Non-finite skier '+repr(r))
            if r['diff']<-.22 and not self.report_hole:
                self.report_hole=True;self.log('under-terrain',rider=r)
            if self.want_photo and r['d']>5:
                self.keys();self.act('pause');self.act('snapshot')
                p.locator('dialog.ps-studio[open]').wait_for(timeout=30000)
                # The click is the production PNG + device album path. Keep only size/magic.
                with p.expect_download(timeout=30000) as ev:self.push('dialog.ps-studio a[download]')
                file=ev.value.path()
                if not file:raise RuntimeError('Photo download had no local file')
                with open(file,'rb') as f:
                    magic=f.read(8);f.seek(0,2);n=f.tell()
                if magic!=b'\x89PNG\r\n\x1a\n' or n<1000:raise RuntimeError('Photo PNG is missing or implausible')
                photo=dict(id=s['id'],bytes=n,atD=r['d'],quality=s['quality'])
                self.photos.append(photo);self.log('photo-saved',observation=photo)
                ev.value.delete();self.push('[data-ps=close]');self.act('resume');self.want_photo=False
                return self.stage
            if r['d']>=s['length'] and s['open']:return self.endride(s,'open-village')
            # Try to finish every numbered run; never manufacture a result on a long piste.
            # Open mountains have no finish: sample free travel rather than injecting a pose.
            limit=(52 if s['open'] else (780 if self.i==0 and self.lap==0 and not self.films else 125))
            if self.lap==0 and getattr(self,'firstlap',0)>0:limit=self.firstlap
            if elapsed>=limit and r['d']-self.start['d']>=5:
                return self.endride(s,'timed representative descent; not a finish')
            if elapsed>=limit+90:return self.endride(s,'timed out without sufficient progress')
            want=['ArrowUp'];aim=s['aim']
            if aim<-.39:want.append('ArrowLeft')
            if aim>.39:want.append('ArrowRight')
            self.keys(want)
            if time.monotonic()-self.lastlog>22:
                self.log('ride-progress',rider=r,length=s['length'],quality=s['quality'],wallSeconds=round(elapsed,2));self.lastlog=time.monotonic()
            return self.stage
        if self.stage=='film':
            d=p.evaluate("()=>({active:testGame.replay.active,time:testGame.replay.time,label:document.querySelector('.aw-replay')?.getAttribute('aria-label')})")
            if d['active'] and age<12 and abs(d['time']-self.filmstart)<.65:return self.stage
            if d['active'] and abs(d['time']-self.filmstart)>.001:
                rec=dict(id=self.places[self.i],start=self.filmstart,end=d['time'],label=d['label'])
                self.films.append(rec);self.log('ski-film-played',observation=rec)
            else:self.log('film-motion-unverified',state=d)
            if d['active']:self.push('[data-rp=exit]')
            return self.go('return')
        if self.stage=='return':
            scr=p.evaluate('testGame.screen')
            if scr=='ride':self.act('pause')
            self.act('quit');self.go('returning')
        elif self.stage=='returning':
            if p.evaluate("testGame.ready&&testGame.screen==='menu'"):return self.next()
            if age>120:raise RuntimeError('Could not return to mountain menu')
        return self.stage
    def step(self):
        try:return self._step()
        except Exception as e:
            err={'stage':self.stage,'mountain':self.places[self.i],'error':str(e)[:850]}
            self.errors.append(err);self.log('tour-action-error',detail=err)
            self.keys()
            # No reload, reset, fake award or moving the rider. Use visible close/quit
            # controls whenever possible; the public quit action is the last resort.
            if self.p.is_closed():raise
            for sel in ('[data-ps=close]','[data-rp=exit]','.cut-skip','[data-do="resume"]'):
                self.push(sel,True)
            if self.p.evaluate("testGame.screen==='ride'&&!testGame.dialogs.length"):self.push('[data-do="pause"]',True)
            if not self.push('[data-do="quit"]',True):self.p.evaluate("testGame.action('quit')")
            if self.try_again:self.next()
            else:self.try_again=True;self.go('home')
            return self.stage
