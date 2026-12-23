"""Local robot chapters, career, lifts and awkward transitions; private QA profile only."""
import math


def _at(b, cond):
    b.page.wait_for_function("()=>window.testGame?.ready && (" + cond + ")", polling=80, timeout=45000)


def _read(b, expr):
    return b.page.evaluate("()=>" + expr)


def _click(b, action):
    p=b.page
    el=p.locator('[data-do="'+action+'"]:visible').last
    if not el.count() or el.is_disabled():
        raise AssertionError("Control not available: "+action+"; screen="+_read(b,"testGame.screen"))
    el.evaluate("el=>el.click()")
    _at(b, "true")


def _back(b):
    t=b.page
    t.evaluate("()=>{const g=testGame;g.film.stop();g.film.held=true;g.phone.close();g.action('quit')}")
    _at(b,"true")
    if _read(b,"testGame.screen!=='menu'"): b.action("quit")
    _at(b,"testGame.screen==='menu'")


def _snapshot(b):
    return _read(b,"Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))")


def _restore(b,s):
    # This fresh, local robot browser is isolated from every player's saves.
    b.page.evaluate("s=>{localStorage.clear();for(const [k,v] of Object.entries(s))localStorage.setItem(k,v)}",s)
    b.page.reload(wait_until="domcontentloaded")
    _at(b,"window.robot && testGame.world?.rider")


def _book(b,name):
    b.action("book:"+name)
    _at(b,"testGame.career.book.id==="+repr(name))


def _view(b):
    return _read(b,"testGame.career.view()")


def _board(b,n=360):
    """Step the real boarding timing, pressing the platform button (not force/skip)."""
    for unused in range(n):
        done=b.page.evaluate("""()=>{const m=testGame.world.boarding?.m;
          if(!m || m.phase==='done' || testGame.world.boarding.over)return true;
          if((m.phase==='hold'&&m.canMove())||(m.phase==='ready'&&m.cue().open))
            document.querySelector('.board-btn')?.click();return false}""")
        if done:return
        b.frames(1)
    raise AssertionError("The platform never released the carrier")


def _frame_until(b, condition, seconds=600, during=None):
    """Keep real lift clocks and camera paths. Render a sample instead of every transit frame."""
    p=b.page
    for _ in range(math.ceil(seconds/2.4)):
        if _read(b,condition): return
        if during: during()
        p.evaluate("""()=>{const w=testGame.world,ren=w.renderer,draw=ren.render;
          try{for(let i=0;i<15;i++){ren.render=i===14?draw:()=>{};
            window.zClock=Math.max(window.zClock||0,performance.now())+160;
            testGame.redraw();testGame.frame(window.zClock)}}finally{ren.render=draw}}""")
    if not _read(b,condition):raise AssertionError("Timed out: "+condition)


def _pick(b,n,r,mode="free"):
    b.page.evaluate("a=>robot.pick(...a)",[n,r,mode,False])
    _at(b,"testGame.screen==='ride'")


def _story_finish(b,kind,count=60000):
    # Returns the actual skier clock: calibrate an abort halfway through *this*
    # ride (a lesson/shortened crash run may stop well before half a piste).
    return b.page.evaluate("""([kind,n])=>{const g=testGame,r=g.r;
      const result=kind==='chapter'?robot.chapterSlice(n):robot.jobSlice(n);
      return {ended:result.ended,time:r.time,d:r.d,stage:g.career.view().stage}}""",[kind,count])


def _twice(b,kind,launch,progress):
    before=_snapshot(b); was=progress()
    launch()
    b.overlays()
    first=_story_finish(b,kind)
    if not first["ended"] or not 0<first["time"]<501:
        raise AssertionError(f"Pilot failed to finish: {first}")
    after=_snapshot(b); advancement=progress()
    if advancement==was:raise AssertionError(f"Finish not accepted: {was} → {advancement}")
    # Rewind the private browser to the exact legitimate pre-run checkpoint.
    _restore(b,before)
    try:
        launch()
        mid=_story_finish(b,kind,max(1,int(first["time"]*60)))
        if mid["ended"] or not 0<mid["time"]<first["time"]:
            raise AssertionError(f"Halfway replay diverged: full={first}, midpoint={mid}")
        b.frames(1)
        b.audit("mid-run")
        b.action("pause");_at(b,"testGame.dialogs.includes('pause')")
        _click(b,"quit")
        if progress()!=was:raise AssertionError("An abandoned job/chapter changed its progress")
    finally:
        _restore(b,after)
    return first


def _career_group(b,name):
    _back(b);_book(b,name)
    book=_read(b,"({key:testGame.career.book.key,start:testGame.career.book.start,items:testGame.career.book.script.map((it,i)=>({id:it.id,type:it.type,lesson:it.lesson,i}))})")
    key=book["key"]; original=_snapshot(b)
    # In a full round carry the real state forward between jobs, report a failed
    # branch separately, and exercise jobs bypassed by the chosen story line.
    for item in book["items"]:
        if b.mode=="quick" and item["i"]>0:break
        def case(it=item):
            _book(b,name)
            v=_view(b)
            if v["step"]!=it["i"]:
                if it["type"]!="job":return {"coverage":"not on current story branch","at":v["item"]["id"]}
                # Isolate optional jobs or those downstream of a failed story job.
                # Never mark a job finished to make a test green.
                import json
                current=_snapshot(b); seeded=current.copy();seeded[key]=json.dumps({
                  **book["start"],"step":it["i"],"at":it["id"],"floor":0,"stage":"brief",
                  "tier":"","pick":-1,"picks":{},"tiers":{}})
                _restore(b,seeded);_book(b,name)
            else: current=None
            try:
                v=_view(b)
                assert v["item"]["id"]==it["id"],"Story fixture loaded a different job"
                if it["type"]=="job":
                    def launch():
                        _book(b,name);_click(b,"job");_at(b,"['ride','lift'].includes(testGame.screen)")
                    if it.get("lesson")=="lift":
                        # Board and ride normally. Also leave from halfway up a separate
                        # attempt; departure must not award the pass or change this job.
                        before=_snapshot(b);launch();_board(b)
                        _frame_until(b,"testGame.screen!=='lift'||testGame.world.liftDone")
                        _at(b,"testGame.career.view().stage==='debrief'")
                        after=_snapshot(b);_restore(b,before)
                        try:
                            launch();_board(b);_frame_until(b,"testGame.world.liftLast>=testGame.world.lift.chairs.drag.length*.5",seconds=300)
                            _back(b);_book(b,name)
                            assert _view(b)["stage"]=="brief","Leaving the lift marked the lesson done"
                        finally:_restore(b,after);_book(b,name)
                    else:
                        def state():
                            return b.page.evaluate("name=>{let v=testGame.books[name].view();return [v.step,v.stage,v.tier]}",name)
                        _twice(b,"job",launch,state);_book(b,name)
                    assert _view(b)["stage"]=="debrief","Story pilot did not earn a debrief"
                    _click(b,"carry")
                elif it["type"]=="choice":_click(b,"decide:0");_click(b,"carry")
                elif it["type"] not in ("end","vote"):_click(b,"carry")
                if it["type"] not in ("end","vote"):
                    assert _view(b)["step"]>it["i"],"Carry on left the story stuck"
                else:b.audit("ending")
                return {"fixture":"isolated job checkpoint" if current is not None else "sequential story", "item":it["id"]}
            finally:
                if current is not None:_restore(b,current)
        b.case(f"story/{name}/{item['i']+1:03d}-{item['id']}",case)
    if b.mode=="full":
        _book(b,name)
        b.case("story/"+name+"/continuous-ending",lambda: _at(b,"['end','vote'].includes(testGame.career.view().item.type)"))
    _restore(b,original)


def _atlas(b):
    _back(b);total=_read(b,"testGame.tour.view().total");original=_snapshot(b)
    # Key contains the frozen legacy six-mountain ID list, not the current list.
    _read(b,"testGame.tour.save()");key=next(k for k in _snapshot(b) if k.startswith("alpineworld.tour.v1."))
    for index in range(total):
        saved=None
        if _read(b,"testGame.tour.view().index")!=index:
            import json
            saved=_snapshot(b);seed=saved.copy();seed[key]=json.dumps({"index":index,"runs":[]});_restore(b,seed)
        v=_read(b,"testGame.tour.view()");title=v["current"]["title"]
        for run in range(v["current"]["routes"]):
            route=v["current"].get("route")
            if route is None:route=run
            def case(r=route):
                def launch():
                    b.action("story");_click(b,"chapter:"+str(r));_at(b,"testGame.screen==='ride'")
                _twice(b,"chapter",launch,lambda:_read(b,"[testGame.tour.view().index,testGame.tour.view().runs]"))
            b.case(f"atlas/{index+1:02d}-{title}/route-{route}",case)
        if saved is not None:_restore(b,saved)
    b.case("atlas/continuous-ending",lambda:_at(b,"testGame.tour.view().current===null"))
    _restore(b,original)


def run_story(b):
    _career_group(b,"saga")
    if b.mode=="full":_career_group(b,"vento");_atlas(b)


def _start_roam(b,n=0,r=1):
    _back(b)
    b.page.evaluate("localStorage.setItem('alpineworld.roam.v1','1')") # unlocked game in the robot's disposable profile
    _pick(b,n,r);b.action("quit");b.action("roam")
    _at(b,"testGame.screen==='ride' && testGame.roamStations")


def _down(b):
    # Real run from spawn; don't substitute a finish-line teleport for Free Roam.
    for _ in range(60):
        s=_read(b,"robot.rideSlice(12)")
        if s["issues"]:b.note("roam physics",str(s["issues"]),b.page)
        if s["atBase"]:
            assert _read(b,"testGame.screen==='ride'&&!testGame.r.ended"),"Free Roam ended at the race finish"
            return
    raise AssertionError("Free Roam pilot did not reach the base in 720 simulated seconds")


def _roam_gondola(b):
    _start_roam(b)
    if b.mode=="full":_down(b)
    # The existing test fixture only places the skier at the lower entrance.
    # Every step, rack, threshold, ride and upper walk is exercised from here.
    assert _read(b,"testGame.stageGondola('lower')"),"Could not reach the gondola approach"
    b.frames(1);_click(b,"roam-gondola")
    poses=set()
    def sample():
        q=_read(b,"testGame.roamTrip && [testGame.roamTrip.phase,testGame.roamTrip.pose]")
        if q:poses.add(tuple(q))
    _frame_until(b,"testGame.roamTrip?.aboard",125,sample)
    b.overlays();b.audit("cabin")
    if not (b.out/"robot-cabin.jpg").exists():b.shot("robot-cabin")
    if b.mode=="quick":
        # Quick checks the complete walk, but time-compresses the middle of transit.
        assert _read(b,"testGame.stageGondola('arrival')")
    _frame_until(b,"testGame.screen==='ride'&&testGame.roamTrip?.phase==='exit'",600)
    _frame_until(b,"!testGame.roamTrip",110,sample)
    assert ("approach","walk") in poses and ("exit","walk") in poses, f"Missing station walk: {poses}"
    _click(b,"roam-trails")
    assert b.page.locator(".summit-trails:visible").count(),"No summit trail board"
    if not (b.out/"robot-summit.jpg").exists():b.shot("robot-summit")
    next_run=b.page.locator('[data-do^="roam-summit-run:"]:not([aria-current="true"]):visible').first
    assert next_run.count(),"No onward piste"
    chosen=next_run.get_attribute("data-do");next_run.evaluate("el=>el.click()")
    expected=int(chosen.rsplit(",",1)[1]);_at(b,f"testGame.screen==='ride'&&testGame.course.route==={expected}")
    # A subsequent descent uses the controls, not a results card.
    assert _read(b,"robot.rideSlice(3).d")>0
    b.frames(3);b.audit("ski away");_back(b)
    return {"approach":"staged at entrance","observedWalks":sorted("/".join(q) for q in poses),"switchedTo":expected}


def _roam_chair_drag(b,kind):
    n,r={"chair":(0,1),"button":(0,4),"tbar":(1,0)}[kind];_start_roam(b,n,r)
    _down(b);b.overlays();_click(b,"roam-station");_click(b,"roam-lift:"+kind);_at(b,"testGame.screen==='lift'")
    _board(b);b.overlays();b.audit(kind+" aboard")
    _frame_until(b,"testGame.screen==='finish' && !!document.querySelector('.roam-board')",900)
    _click(b,"roam-run:1");_at(b,"testGame.screen==='ride'&&testGame.course.route===1")
    assert _read(b,"robot.rideSlice(2).d")>0
    _back(b)
    return {"kind":kind,"ride":"boarded without skip, rode to summit, skied away"}


def run_lifts(b):
    b.case("lifts/free-roam-gondola/walk-ride-walk-change-run",lambda:_roam_gondola(b))
    if b.mode=="full":
        for k in ("chair","button","tbar"):
            b.case("lifts/free-roam/"+k,lambda kind=k:_roam_chair_drag(b,kind))


def _in_air(b):
    _pick(b,0,0);_read(b,"robot.rideSlice(3)")
    # Use the actual input pulse and physics (one rendered frame; not a fabricated height).
    for _ in range(5):
        b.page.keyboard.press("Space");b.frames(1,0.05)
        if _read(b,"!testGame.r.contact"):return
    raise AssertionError("Jump input did not produce an airborne skier")


def _interrupt(b,state):
    if state=="air":_in_air(b)
    else:
        _pick(b,0,0);_read(b,"robot.rideSlice(3)");_read(b,"robot.fall()")
        assert _read(b,"!!testGame.r.crash||testGame.r.down>0")
    b.action("pause");_at(b,"testGame.dialogs.at(-1)==='pause'")
    snapshot=_read(b,"[testGame.r.time,testGame.r.d,testGame.r.y]")
    b.frames(3)
    assert _read(b,"[testGame.r.time,testGame.r.d,testGame.r.y]")==snapshot,"Rider moved behind pause"
    b.audit("paused "+state)
    _click(b,"quit");_at(b,"testGame.screen==='menu'&&!testGame.r")
    return {"paused":state,"quit":"menu"}


def _resize_visibility(b):
    p=b.page;_pick(b,0,0);_read(b,"robot.rideSlice(2)")
    old=p.viewport_size or {"width":880,"height":600}
    cdp=p.context.new_cdp_session(p)
    try:
        for w,h in ((390,844),(844,390)):
            p.set_viewport_size({"width":w,"height":h});b.frames(1);b.overlays();b.audit(f"{w}x{h}")
        # Chromium's lifecycle transition fires the real page visibility event.
        # Record whether the transition was observed rather than fabricating document.hidden.
        p.evaluate("""()=>{window.__robotVisibility=[];
          document.addEventListener('visibilitychange',()=>__robotVisibility.push(document.visibilityState))}""")
        cdp.send("Page.setWebLifecycleState",{"state":"frozen"})
        cdp.send("Page.setWebLifecycleState",{"state":"active"})
        states=p.evaluate("window.__robotVisibility")
        if "hidden" not in states:
            # Headless frozen/active alone is not the same as a visible tab being
            # backgrounded. Explicit lifecycle stimulus is recorded separately.
            p.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
              try{document.dispatchEvent(new Event('visibilitychange'))}finally{delete document.hidden};
              document.dispatchEvent(new Event('visibilitychange'))}""")
            background="synthetic visibility event; headless Chromium did not hide the tab"
        else:background="native hidden → active"
        _at(b,"testGame.dialogs.includes('pause')")
        b.action("resume");b.frames(1);b.audit("visible after resume")
        return {"viewports":["390x844","844x390"],"background":background}
    finally:
        p.set_viewport_size(old);cdp.detach();_back(b)


def _scene(b):
    _back(b)
    p=b.page;p.evaluate("testGame.film.held=false");_book(b,"saga");b.action("scene")
    _at(b,"testGame.film.on")
    try:
        b.frames(2);b.audit("opening shot");p.keyboard.press("Escape")
        _at(b,"!testGame.film.on&&!document.querySelector('.cut-skip')")
        assert p.locator('[data-do="job"]:visible').count(),"Scene left the first job unreachable"
    finally:p.evaluate("testGame.film.held=true");_back(b)
    return {"interruption":"Escape at start of scene"}


def _leave_lift(b):
    _pick(b,0,1)
    run=_read(b,"robot.rideSlice(480)")
    assert run["ended"],"Could not reach the lift button on the results screen"
    _click(b,"lift");_at(b,"testGame.screen==='lift'")
    _board(b);b.overlays()
    # On this screen Escape is the normal Back action, not an in-ride pause.
    b.page.keyboard.press("Escape");_at(b,"testGame.screen==='menu'")
    return {"exit":"Escape from moving chair"}


def run_awkward(b):
    b.case("interrupt/fall-pause-quit",lambda:_interrupt(b,"fall"))
    if b.mode=="full":
        b.case("interrupt/airborne-pause-quit",lambda:_interrupt(b,"air"))
        b.case("interrupt/on-lift-back",lambda:_leave_lift(b))
        b.case("interrupt/scene-start-escape",lambda:_scene(b))
        b.case("interrupt/rotate-then-background",lambda:_resize_visibility(b))
