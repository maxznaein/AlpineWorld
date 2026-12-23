"""Two real browser seats against the game-hosted friend room; no public broker.

The invite and reply are passed through the two visible text fields. Only the
test's loopback UDP responder is given to ICE. Room time may advance between
checkpoints; physics, room decisions, RTC and on-screen actions are real.
"""
import contextlib
import socket
import struct
import threading
import time


@contextlib.contextmanager
def local_ice():
    """STUN Binding on loopback only. Stop/join the worker even on failure."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(("127.0.0.1", 0))
        sock.settimeout(.25)
        stop = threading.Event()

        def serve():
            while not stop.is_set():
                try:
                    data, addr = sock.recvfrom(2048)
                except socket.timeout:
                    continue
                if (addr[0] != "127.0.0.1" or len(data) < 20 or data[:2] != b"\0\1"
                        or data[4:8] != bytes.fromhex("2112a442")):
                    continue
                cookie = int.from_bytes(data[4:8], "big")
                ip = int.from_bytes(socket.inet_aton(addr[0]), "big")
                attr = struct.pack("!HHBBHI", 32, 8, 0, 1, addr[1] ^ (cookie >> 16), ip ^ cookie)
                sock.sendto(struct.pack("!HH", 257, len(attr)) + data[4:20] + attr, addr)

        worker = threading.Thread(target=serve, daemon=True)
        worker.start()
        try:
            yield sock.getsockname()[1]
        finally:
            stop.set()
            worker.join(1)


def _click(page, key):
    # The solo harness advances RAF by hand. Do not await animation stability.
    node = page.locator('[data-do="' + key + '"]:visible').first
    node.wait_for(state="visible", timeout=12000)
    node.evaluate("b=>{if(b.disabled)throw Error('Disabled: '+b.dataset.do);b.click()}")


def _until(page, expr, timeout=20000):
    page.wait_for_function("()=>(" + expr + ")", timeout=timeout, polling=75)


def _attach(page, port, anchor):
    # No contact with a public meeting point. Install before any friend action.
    page.evaluate("""([port,anchor])=>{
        if (window.robotFriend) throw Error('Duplicate friend fixture');
        const native=Date.now.bind(Date), PC=window.RTCPeerConnection, WS=window.WebSocket;
        const q=window.robotFriend={native,pcs:[],forbidden:[]};
        // Both clients share exactly the same *continuous* QA clock. A sudden
        // time jump could expire a still-connected guest between two pulses.
        Date.now=()=>Math.round(anchor+(native()-anchor)*5);
        window.RTCPeerConnection=class extends PC {
          constructor(cfg){super({...cfg,iceServers:[{urls:'stun:127.0.0.1:'+port}]});q.pcs.push(this)}
        };
        window.WebSocket=class extends WS {constructor(url,...rest){
          let u=new URL(url,location.href);
          if(!['127.0.0.1','localhost','[::1]'].includes(u.hostname)){
            q.forbidden.push(u.hostname);throw Error('Robot blocked non-local signal')
          }
          super(url,...rest)
        }};
    }""", [port,anchor])


def _reset(page, base):
    page.goto(base, wait_until="domcontentloaded", timeout=120000)
    _until(page, "window.testGame?.ready&&testGame.world?.c", 120000)


def _pair(host, guest):
    for page, name in ((host, "Pine"), (guest, "Larch")):
        _click(page, "slide:1")
        _click(page, "friend-open")
        page.locator("#friend-alias").fill(name)
    _click(host, "friend-manual-host")
    _until(host, "document.querySelector('#friend-out')?.value.startsWith('AW-I1.')")
    _click(guest, "friend-manual-join")
    guest.locator("#friend-in").fill(host.locator("#friend-out").input_value())
    _click(guest, "friend-reply")
    _until(guest, "document.querySelector('#friend-out')?.value.startsWith('AW-R1.')")
    host.locator("#friend-in").fill(guest.locator("#friend-out").input_value())
    _click(host, "friend-accept")
    for page in (host, guest):
        _until(page, "testGame.session?.room?.players.length===2")
        _until(page, "robotFriend.pcs.some(p=>p.connectionState==='connected')")
        assert page.evaluate("testGame.session.room.players.map(p=>p.alias).sort().join(',')") == "Larch,Pine"


def _leave(page):
    if page.evaluate("testGame.screen==='ride'"):
        _click(page, "pause")
    _click(page, "quit")
    _until(page, "!testGame.session && testGame.screen==='menu' && testGame.ready", 45000)


def run_friends(bot):
    """A representative native lobby in quick mode, all rounds/exits in full."""
    def run():
        host = bot.page
        # Fresh disposable contexts only. Do not touch a real player's save.
        _reset(host, bot.url)
        guest = bot.new_page()
        seats = (host, guest)
        events = []
        if bot.current is not None: bot.current['checkpoints'] = events
        def phase(label):
            events.append(label); bot.save(); print('  friend: '+label, flush=True)
        try:
            with local_ice() as port:
                anchor = host.evaluate("Date.now()")
                for p in seats:
                    _attach(p, port, anchor)
                    # Set the course through normal selection on this disposable profile.
                    p.evaluate("""()=>{let g=testGame;Object.assign(g.player,{n:0,r:0,mode:'free',board:false});g.action('back')}""")
                    _until(p, "testGame.ready && testGame.screen==='menu' && testGame.course.mountain===0 && testGame.course.route===0 && testGame.course.mode==='free'", 60000)
                phase("Open room with invite text and join a second browser")
                _pair(host, guest)
                orig = [p.evaluate("[testGame.session.room.code,testGame.session.room.self]") for p in seats]
                assert orig[0][0] == orig[1][0] and orig[0][1] != orig[1][1], "Two distinct seats in one room"
                if bot.mode == "quick":
                    phase("Host leaves with guest connected")
                    _leave(host)
                    _until(guest, "!testGame.session && testGame.screen==='menu'", 20000)
                    return {"coverage":"manual join + host-first leave; use full for three runs, lift and guest leave"}
                for round_no in (1, 2, 3):
                    phase(f"Round {round_no}: both ready, launch, pilot from spawn to finish")
                    _click(guest, "ready")
                    _until(host, "testGame.session.room.players.length===2 && testGame.session.room.players.every(x=>x.ready)")
                    _click(host, "launch")
                    for p in seats:
                        _until(p, "testGame.ready && testGame.screen==='ride' && testGame.r", 60000)
                    # Drive the genuine pilot from spawn. Pace 120 Hz physics
                    # against the same 5x continuous room clock in both tabs so
                    # each telemetry update arrives while its seat is still active.
                    for p in seats:
                        _until(p,"testGame.session.remaining()<=0")
                        bot.frames(1,.05,page=p)
                        assert p.evaluate("testGame.r.d<10"), "Not at start"
                    if round_no==1: bot.overlays(host)
                    done = [False,False]; times = [0,0]; sampled=[False,False]; deadline = time.monotonic()+150
                    while not all(done):
                        if time.monotonic()>deadline: raise TimeoutError("Pilot or room stalled")
                        for i,p in enumerate(seats):
                            if done[i]:continue
                            val = p.evaluate("""()=>{const g=testGame,available=Math.min(6,-g.session.remaining()-g.r.time-.05);
                              return available<.42?null:window.robot.rideSlice(available)}""")
                            if val:
                                for issue in val['issues']:bot.note('physics', f'friend round {round_no}: '+issue,p)
                                times[i]=val['time'];done[i]=val['ended']
                                if not sampled[i] and not done[i] and val['d']>val['length']/2:
                                    bot.frames(1,.04,page=p)
                                    bot.audit(f"round {round_no} / seat {i+1} / midslope",page=p)
                                    sampled[i]=True
                                if done[i]: assert val['d']>=val['length'], "Pilot stopped before finish"
                        if not all(done):host.wait_for_timeout(110)
                    phase(f"Round {round_no}: two complete pilot runs, {times[0]:.1f}s / {times[1]:.1f}s")
                    for i,p in enumerate(seats):
                        _until(p, "testGame.session.room.players.length===2 && testGame.session.room.players.every(x=>x.result&&x.active)", 24000)
                        got=p.evaluate("[testGame.session.room.code,testGame.session.room.self,testGame.session.room.round]")
                        assert got == orig[i]+[round_no], f"Round {round_no} lost room or seat"
                        if round_no==1 and i==0: bot.shot("friend-round-one",p)
                        assert p.locator("#racers").inner_text().count(" · ") >= 4, "Missing standings"
                    if round_no < 3:
                        _click(host,"rematch")
                        for p in seats:
                            _until(p, f"testGame.session.room.round==={round_no+1}&&!testGame.session.room.starts")
                phase("Board the lower chair together, ride, unload on skiable terrain")
                # Board from standings with both results, instead of warping the skiers.
                for p in seats:
                    bot.frames(1, .08, page=p)
                _click(host,"together-board:chair")
                _until(guest,"testGame.session.room.friendLift?.seats.length===1")
                _click(guest,"together-board:chair")
                for p in seats:
                    _until(p,"testGame.screen==='lift'&&testGame.session.room.friendLift?.seats.length===2")
                    bot.frames(2, .08, page=p)
                    bot.audit("two-seat chair",page=p)
                bot.shot("friend-chair-host",host)
                lift = host.evaluate("testGame.session.room.friendLift")
                assert guest.evaluate("testGame.session.room.friendLift") == lift
                _until(host,"Date.now()+testGame.session.clock>=testGame.session.room.friendLift.until",16000)
                for _ in range(10):
                    for p in seats:
                        bot.frames(1,.08,page=p)
                    if all(p.evaluate("testGame.screen==='ride'") for p in seats):
                        break
                    host.wait_for_timeout(250)
                for p in seats:
                    _until(p,"testGame.screen==='ride' && !testGame.r.ended")
                    gap = p.evaluate("Math.abs(testGame.r.y-testGame.course.heightAt(testGame.r.x,testGame.r.d))")
                    assert gap < .7, f"Chair unloaded {gap:.2f}m above/below terrain"
                phase("Guest leaves; host stays in same room")
                _leave(guest)
                _until(host,"testGame.session.room.players.length===1 && testGame.session.room.code==="+repr(orig[0][0]))
                _leave(host)
                # New independent room proves host-first shutdown with a guest STILL seated.
                phase("Fresh pair: host leaves, guest returns to menu")
                _pair(host,guest)
                _leave(host)
                _until(guest,"!testGame.session && testGame.screen==='menu'",24000)
                assert all(p.evaluate("robotFriend.forbidden.length===0") for p in seats), "Non-local signaling attempted"
                return {"coverage":"two seats; three full pilot descents each; shared chair; both leave orders",
                        "simulation":"both clients on a common 5x continuous clock; not a wall-clock or internet connection test"}
        except Exception as exc:
            phase_name = events[-1] if events else "set up two seats"
            # Capture BEFORE resetting the pages. Avoid logging transient invite tokens.
            for label,p in zip(("host","guest"),seats):
                try:
                    state = p.evaluate("""()=>{const g=testGame,r=g.session?.room;return {
                    screen:g.screen,modal:document.querySelector('#pop h2')?.textContent,round:r?.round,
                    players:r?.players.map(p=>({alias:p.alias,ready:p.ready,result:!!p.result})),
                    phase:document.querySelector('.friend-status')?.textContent}}""")
                    bot.note("friend-scenario", f"{phase_name} / {label}: {state}")
                    # Never place exchangeable invite/reply text in an evidence picture.
                    if not p.locator("#friend-out,#friend-in").count(): bot.shot("friend-"+label+"-failure",p)
                except Exception: pass
            raise RuntimeError(phase_name+": "+str(exc)) from exc
        finally:
            guest.context.close()
            _reset(host,bot.url)
    return bot.case("friends/manual-invite-two-seats-"+bot.mode, run)
