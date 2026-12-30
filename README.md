# AlpineWorld · 23 December 2026

A downhill skiing and snowboarding game for modern browsers. Everything is in one file and nothing needs installing.

## Play
1. Open the [latest release](https://github.com/maxznaein/AlpineWorld/releases/latest) and download **AlpineWorld.html** (about 38 MB).
2. Open the file in Chrome or Edge on a computer.
3. For the best picture, choose **Ultra** in Settings if your computer has a good graphics card.

**New since 2.10**
- **Open world**, its own page in the menu: three big mountains (Tarnholt, Firnhallow and Merrowfell) with gondolas, chairlifts, field challenges and 30 side missions. Stop beside somebody at an orange flag to help them. They remember you, and once all ten on a mountain are helped its last chapter opens.
- **An avalanche to outrun**: on the Back Side of Firnhallow, ski between the two red flags and race it down the gully. The best time is kept.
- **A zipline**: on Merrowfell, go straight on at the first bend of Landfall and ski under the yellow arch. Tuck to go faster, steer to swing.
- **A paraglider**: on Tarnholt, ski under the blue arch near the top. Steer to turn, tuck to dive, and brake just over the snow for a soft landing on the rings.
- 16 more mountains with 192 pistes, each piste with its own light, stone and trees.
- New people, faces, clothes, trees, rock, weather, villages and wildlife, and a recorded voice for every line of the story, the phone calls, the lessons and the mountain missions (`art/voices.py`, made with Kokoro).
- In first person the view goes right over with you in a flip. **Reduce camera motion** in Settings keeps it level.
- People on the piste notice you: they step back, clap a big jump and call out when you stay down.
- Play with a friend by code, on two computers.

Your progress is kept in the browser. To move it from an older copy, use **Export save** there and **Import save** here (Settings).

The notes below were written for 2.10, so some numbers in them are out of date.

---

## AlpineWorld 2.10 · Winter Atlas

A downhill skiing and snowboarding game for modern browsers with WebGL 2. This copy is self-contained. No sign-in, app install or download is needed during offline play.

## Play
In the release ZIP, extract the archive and open **AlpineWorld.html** in a desktop browser. The html file contains the game, fonts, music-free sound synthesis, textures and all nine mountain views. On iPad, use the hosted link when available. The Files preview on iOS may not run scripts.

If you already have Python 3 on your device, you can also run `python3 AlpineWorld.zip` from the folder containing the ZIP. Open `http://127.0.0.1:8765` on that same device while Python is running. If your ZIP has another name, use that filename in the command. The optional launcher serves only the game on this device.

- Choose **Skis** or **Snowboard**. Each has its own rider colours.
- Open **Piste map** to change mountains, runs or modes. No locks or levels.
- Drag on the snow or hold the left and right controls. Slide between them without lifting your thumb. A keyboard also works. Use A and D to turn, W to tuck, S to brake, Space to jump, C to switch cameras, R to restart and Esc to pause.
- Time trials add two seconds for each missed gate. Free ride removes flags. Moguls adds staggered bumps and smooth escape lines. Snow park scores air and rotations. Hold a turn after takeoff and release to line up with the landing.
- **Slalom** sets tight single-pole gates. **Downhill** has a few wide gates, a faster and wider piste and a 100 m speed trap. **Cross** is a banked, rolling course. **Tree run** scatters firs across the piste; a trunk stops you without a time penalty. In the air, hold W to grab. Left, right or S changes the grab. Let go before landing.
- Every mountain has a fourth, orange **Itinerary** route: steep, narrow and ungroomed. Tasman, Cairn and Cóndor join the original six mountains on the piste map.
- Every mountain also has a green **Home run**, a long gentle road down to the village. That makes 45 runs on nine mountains.
- **Snow report** on the mountain screen sets the hour and the weather. First chair is fresh corduroy. By the afternoon the steeps are scraped to ice. A spring thaw turns the lower piste to slush, and at last lift it freezes hard again. Snowfall covers the ice and slows you down. Each report keeps its own records.
- The snow remembers you. Slow riders sink into soft snow and fast ones float. Your tracks stay on the piste, a second run down the same line rides on packed snow, and the piles your skids push up are still there next time. A small label above the speed dial says what is under your skis.
- After a run, take the lift back up: a **button lift** or **T-bar** on the easy slopes, the **chairlift** on the main pistes, the **gondola** from the highest runs. Your **Lift pass** is scanned at the gate and keeps count of rides, metres climbed and resorts visited. Nothing is locked behind it.
- Snow changes along a run. Scraped ice shines blue and holds an edge less, soft snow is slower, wind crust sits on exposed ground. Gusts push you and the trees, and exposed slopes above the tree line are windier. Without steering help, too much speed on ice or a hard bank ends in a fall.
- Timed and park runs show the bronze, silver and gold targets at the finish. Your best run returns as a faint ghost with a running split. Switch it off in Settings.
- **Rider** lets you rotate the athlete and change six items. The appearance does not affect performance.
- Preferences and records use local storage when the browser allows it. They are separate from the project source.

**New in 2.10.** **Every run has its own shape**: couloirs between rock walls, a frozen lake behind a dam, traverses with a drop on one side, bowls with rims, zigzag roads, an avalanche path with a debris fan. Each run has three named sections, shown as you enter them ("Canalone · Ice Curtain"). **Honest colours, European style**: green, blue, red and black are measured on the run itself (the steepest 60 m), and itineraries are marked apart; Suncrest, Birch Path and Rosée are now green, Snow Garden and Vallon Blanc blue, and every home run is a green. In Moguls, Downhill or a Studio piste the signs show the colour of the line you are on, and the run card says when it is steeper or gentler than usual. **Two new runs on every mountain** (63 in all), a blue and a red remembered by their turns: giant-slalom sweeps, short S-bends through the trees, a traverse with a hard cut back, one long curve round a shoulder, or a cruiser that falls away twice. They are solo runs; co-op and online races use the first five. **A full terrain park**: small, medium and large lines with rails, boxes, a log, a tube, a wall-ride and rollers, a halfpipe, then the big air. Slide and press on rails, ride up the pipe walls and air out of them. **Trick assist** (Settings, Play, off by default): with it off you finish your own spins and flips and keep your balance on rails. **Leaderboards on this device**: a top ten for every run and discipline, skis and board apart, your name on your records, and a Highest Jump board. Records, medals and ghosts from 2.9 are kept and shown as the earlier line; medals you won stay won. **The chairlift** stands where each run's shape puts it, on either side, with its tree break, queue and huts. Also in 2.10, from a second line of work joined into this one: **height fog** that settles in the valley and thins on the ridges, **gondola cabins in each resort's own colours**, livelier people on the slopes, snow sounds, **Export save / Import save** under Settings (your progress, settings, records and leaderboards travel in one file), a **Photo mode** button on the pause screen, and a terrain kit for building Suncrest in Unreal Engine (`UE5-Kit/`).

**New in 2.9.** **You steer.** Steering is manual for everyone now: hold a turn and it keeps coming round, let go and the skis keep their line. You can turn right across the slope to stop, and hold Tuck to pole or skate off when slow (the touch button reads Tuck · Push). Settings has Steering assist (the old lane-holding help), Gentle falls, Quick recovery and Lift boarding help. Your earlier bests, medals and ghosts stay with Steering assist and are shown, marked, until you set your own. **Solid things are solid:** chalets, snow cannons, lift towers, rocks, the finish gantry and the forest edge stop you; poles slap, nets catch, and bumping into people makes you stumble. **Falls:** skis go down on the hip, sit back, face-plant or tumble; a board falls toe side or heel side. You slide to a stop and press to get up; a hard fall throws a ski, so walk to it and click back in, or re-strap a board. Quick recovery puts everything back by itself. **Lifts:** the gondola runs on a straight cable at a real gondola's speed, about a minute in a glass cabin you can look around; the button lift climbs a smooth groomed track, with the pole between your legs. **Telling runs apart:** every run starts under an arch with its number, name and colour, shows its name as you set off, has poles in its colour with number plates, and is drawn from its real shape on the piste map; the camera now shows how steep a run is.

**New in 2.8.** Made for iPhone and iPad: the game recovers when you come back from another app, keeps a sharp picture in Low Power Mode, plays sound with the silent switch on, blocks pinch-zoom, keeps buttons clear of the notch and home bar, asks properly for tilt steering, and has a home-screen icon. Open it from an https link in Safari (a file opened from the Files app does not run). **Tricks:** steer in the air to spin; press tuck or brake as you leave the lip to flip (add steer for a cork or a rodeo); tap jump in the air to go round twice; land with the skis down the hill. Snow park runs end on a big-air kicker, landings are clean, sketchy or a fall, and chained tricks build a combo. **Sound** for every kind of snow, the wind, landings and the lifts. **Scenery and people:** dark firs, bare larch and snags, faceted rocks, banked poles and nets; seated chair riders with bars and footrests, numbered towers, an operator's hut, a moving drag-lift queue, skiers, boarders and a ski school on the green runs. **Co-op:** weather on the lodge board, trouble that two people clear best, projects the crew votes on (glade crew, floodlights for night shifts, a terrain park line, a fast quad) and a board of who did what. The other screens (pause, results, settings, help, lift pass, snow report, atlas, piste map) are restyled to match the home screen.

**New in 2.7.** The home screen is three slides: **Story**, **Co-op** and **Free ski**. Free ski opens once you pass the first story lesson (anyone who played an older version keeps it open). The story now teaches you to ski for real: fifteen lessons, from gliding into a box and stopping, through the button lift, plough turns, linked arcs and edging, to carving a corridor, with a coach who says what to do and what went wrong. Short cut scenes at the start of the story's parts show the people in it on the mountain; switch them off under Settings, Play. Let go of the controls and the skis now hold their line instead of drifting to the side. The rider moves like a skier (knees, hips, angulation, plough, tuck), the tracks and the snow thrown up come from the real ski and board edges, and powder rolls off in clouds and curls. On a touch screen you can try **Two ski columns** in Settings, Controls: a column at each edge with a ball for each ski.

**Story** opens *Fall Line*. You are six at Vento, and your father, who once raced an Olympic downhill, teaches you on the forest road and the button lift. Seven parts and twenty-six jobs follow sixteen years: club races paid for by night grooming and rescue work, the circuit, the face at Lumière where his racing stopped and where yours nearly does, the knee, the way back, and the Olympic downhill on the same face. *Form* is what your legs have; after the injury it is low and you can feel it in the ride until the work brings it back. Winning opens **Free roam**: a whole day on any mountain, run after run and lift after lift, with the clock and the snow moving on each lap. A text button at the foot of the panel switches to the other story.

**Night grooming** puts you in a snowcat after dark: keep the tiller on the marked lane and lay corduroy. **Mountain rescue** has you ski to a casualty, stop beside the crossed skis, then bring the sled down without jolting it.

The other story is *One winter at Vento*. You start as the only applicant for a piste hand's job at a small lift company owned by 38 village households, and a resort group has offered to buy it. Fourteen jobs on the snow, three decisions about money and a monthly set of accounts take you from December to the members' vote on 30 March. How well you do each job and what you spend the money on decide whether the village keeps its lifts. Progress is saved, either sport works and the piste map stays unlocked. The earlier six-chapter **Winter atlas** is still there, behind the link at the bottom of the story screen.

Graphics are automatic: the game watches the frame rate while you ride and lowers resolution, shadows and snow detail when a device struggles, then tries a better picture between runs. Battery, High and Ultra can still be picked in Settings. On a touch screen you steer with a thumb stick on the left and use three keys under the right thumb; a game controller works too.

You get better over time. A new skier starts in a snowplough and practice (linked turns, distance, finished runs) brings plough turns, parallel turns, carving and race carving; a snowboarder starts in a side slip. Each stage changes how the skis really handle, and the results screen shows how far the next one is. Fall Line rides with what a child of that age can do. **Learn technique as you ride** in Settings turns it off.

Getting on a lift is timed, as it is at a real resort. One button (or Space, Enter or E) and a strip that shows the carrier coming to the load line. On the button lift and T-bar you grab the hanger as it reaches you. On the chairlift you wait at the red line until the chair in front has gone, move up to the blue line and sit as your chair arrives. On the gondola you step in while the doors are open. A miss only costs you one carrier: after two the liftie slows the lift, after three you are helped on. Steering assist widens the timing, **Skip to top** still skips everything, and the lift pass counts your clean boardings.

In the hosted workspace game, **Online** on the home screen opens a co-op resort or a race room. Up to six people join one resort with a six-character code. Each takes a different job: mountain rescue, piste crew in the snowcat, ski school, patrol sweep, lift supplies or snow survey. Three different jobs finished on a piste open it. Finished jobs pay credits into one shared tin, and the crew votes to spend it on three projects: a lift workshop, snow guns and a patrol station. You see each other on the piste, with each other's snowcat, sled and class. Between shifts the lodge tells a story, *The lease*: the crew holds a shut resort for one winter, an inspector signs the pistes open one at a time, and the lead answers five questions along the way. The resort is saved for 30 days after the last visit, so the same code carries on another evening. Race rooms for up to six riders use the same screen.

The standalone AlpineWorld.html runs solo and has no Online button. Online play needs the hosted workspace site, where every member is signed in. To try it on one computer, use `npm run rooms` with Node 24 and open `http://127.0.0.1:4311` and `http://127.0.0.1:4312`: each port is a different test seat. See [docs/RESORT-ONLINE.md](docs/RESORT-ONLINE.md) for how to play and the six jobs, [docs/CO-OP-STORY.md](docs/CO-OP-STORY.md) for the story and how to change it, and [HANDOFF.md](HANDOFF.md) for setup, test coverage and private hosting requirements. [CLAUDE.md](CLAUDE.md) assigns parallel work.

## Continue in another AI
Upload the whole ZIP and ask the assistant to read **HANDOFF.md**. It contains the project goals, current status and file guide. If the chat cannot accept a ZIP, extract it and upload the handoff, editable source and assets to a project with file support. Keep a copy of the most recent ZIP locally before switching assistants.

## Develop
From the extracted directory, use Node 24 and npm.

```sh
npm ci
npm test
npm run build
```

The online resort has its own checks:

```sh
npm run test:resorts                  # every piste, both sports, six jobs: 540 scripted shifts
node tools/build.mjs --test --workspace
node tests/resort.mjs                 # real browser seats on the real room service
npm run build:site
node tools/verify-site.mjs            # the hosted-site bundle, checked locally
```

`node tests/all-resorts.mjs` is the same sweep as `npm run test:resorts`. `node tests/resort.mjs` needs Playwright and Chromium, like the Python browser checks in HANDOFF.md.

Open the rebuilt `build/AlpineWorld.html`. If preferred, `npm start` runs an optional local Python launcher. Git checkouts contain source only. The release ZIP's top-level HTML is a playable snapshot. Rebuild from the modules for new changes. Run `python3 tools/package.py path/to/AlpineWorld.zip` to generate a fresh archive after building.

## Credits
All routes, resort names in their game context, snow reports and maps are designed for play. Do not use them to navigate a real mountain. The original skyline rendering uses elevation samples from [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/). The camera locations, slopes, snow cover, lighting, shading and atmosphere are artistically modified.

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.

Third-party notices for Three.js, Lucide and fflate appear under `public`. Manrope and Barlow font licenses are in `public/fonts`. The source art tools are included. The raw DEM cache, node_modules and any personal workspace content are omitted. Ordinary builds use only the finished local assets.
