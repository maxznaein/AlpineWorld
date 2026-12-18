# AlpineWorld (Unreal 5.9): feature plan

Status: **DRAFT, PARTIAL.** Saved early on 2026-12-18 before a BIOS-update reboot. Sections marked *UNFINISHED* need more detail. The order of work is in section 10.

Platforms: PC, VR (Quest / PC VR), phones and iPads. Consoles are not planned yet. Every feature lists: player experience, scope, Unreal approach, dependencies and risks.

---

## 1. Every run and every resort looks different, and more maps

**Player experience.** You can tell where you are from a screenshot. Each resort has its own geology, trees, buildings, light and weather. Within a run, the three named sections (already in 2.10's `identity.js`) look different from each other, for example: forest road, then rock couloir, then open bowl, then village.

**Scope.**
- **Resort identity kits**, one per resort, each with its own rock material, tree species mix, building style, lift livery, signage and light/fog preset. For example:
  - Vento: Dolomite limestone, larch and spruce, Tyrolean chalets.
  - Asahi: volcanic rock, birch, onsen and torii.
  - Cóndor: Andean red rock, no trees above 3000 m.
  - Boreal: granite, birch and pine, low sun and aurora.
  - Tasman: glacier blue ice and tussock.
  - Cairn: Scottish heather, fences and snow fences.
  - Arolla, Kestrel, Lumière: *UNFINISHED*. Write their kits from `SourceArt/*/Reference`.
- **Section biomes**: each run section picks a biome volume from the kit (forest, treeline, rock, glacier, village, lake). These are built from the section signatures already in 2.10 (couloir walls, lake and dam, traverse drop, bowl rims, roads, debris fan).
- **Landmarks**: at least one hero landmark per run that you see from the top and pass on the way, such as a chapel, dam wall, ruined hut, ice fall, radio mast or a wrecked plane.
- **More maps**:
  - Phase A: port all 63 runs (9 × 7) as World Partition cells per resort.
  - Phase B: add 2 more runs per resort (81 total), designed for the new biomes: a gully run and a long cruiser.
  - Phase C: add 3 new resorts only once A and B look distinct. Candidates: a North American big-mountain resort, a Pyrenees village resort and a Himalayan heli zone for late story.

**Unreal approach.**
- Terrain comes from the existing `UE5-Kit` height export (regenerate it for 2.10, see HANDOFF). Use World Partition, landscape layers per biome and PCG graphs per biome (trees, rocks, fences, props) driven by run splines exported from `trails.js`.
- Nanite for rocks and buildings. Lumen on PC; baked or low-cost GI fallbacks on mobile and Quest.
- One Data Asset per resort, `DA_ResortKit`, so art can swap kits without code.

**Dependencies.** A `trails.js` to spline exporter, art reference per resort, and PCG graphs.

**Risks.** Mobile and Quest budgets. PCG density must scale by platform, with a separate mobile foliage LOD set. Scope creep on hand-dressing 81 runs: lean on PCG plus a few hand-placed landmarks per run.

---

## 2. Story mode: better, more cinematic, harder as you go

### 2.1 Critique of today's story (from the playtest and saga.js)

- The writing is good: Dad and Mum have real voices. The structure (7 parts, 26 jobs, Form and Ranking points) is sound.
- Presentation is the weak point.
  - Close-ups have faceless block characters with no lip-sync or expression (PLAYTEST problem 5).
  - Each scene is repeated as a transcript modal.
  - Fail lines do not match what happened.
  - Lesson 1 is too hard to pass by accident or on purpose.
- Missions are mostly "ride this run with a target". The cinematic beats the owner wants are text only today, and need to be playable set pieces.

### 2.2 Proposed structure: *Fall Line*, rebuilt as 7 acts with set pieces

| Act | Age | Set-piece missions | Reference |
|---|---|---|---|
| 1 Home | 6-8 | **Dad's first lesson** (the box, the button lift, the first turn, the first chairlift with Dad's arm across you) | `target_first_lesson_podium.webp` |
| 2 Club | 10-14 | First club race; **night grooming** with old Pichler to pay fees | `target_night_grooming.webp` |
| 3 Patrol | 15-17 | Junior patrol: **mountain rescue** in a whiteout, sled down to the helicopter | `target_mountain_rescue.webp` |
| 4 Circuit | 18-20 | Europa Cup travel to the other resorts, a rival introduced, a gondola-queue scene | `target_gondola_queue.webp` |
| 5 Lumière | 21 | The face where Dad's career ended; a crash and knee injury (playable fall, hospital, rehab montage) | |
| 6 Way back | 21-22 | Rehab jobs, co-op crew help, Form rebuilds | `target_coop_resort.webp` |
| 7 Games | 22 | **Olympic downhill**: inspection, the start hut, the race, finish area, **podium** and Dad in the crowd | `target_olympics_finish.webp` |

**Cinematics.**
- Sequencer cut scenes with MetaHuman characters: real faces, performance capture or Audio2Face lip-sync, and voice acting.
- Each "skip" goes straight to play. The transcript moves to a Codex/Messages app on the phone (section 3).

### 2.3 Difficulty curve (owner request: "the more you go through the story mode, the harder it gets")

Difficulty is set per act by a data table, `DT_StoryDifficulty`.

| Act | Target time vs par | Gate width | Course line | Weather / visibility | Rival pace | Checkpoints / retries | Assist defaults |
|---|---|---|---|---|---|---|---|
| 1 | no timer | wide boxes (6 m) | greens | clear, day | none | unlimited | steering assist on, gentle falls |
| 2 | +25% | open GS gates | blues | light snow | club kids +15% | 3 per job | assist on, can turn off |
| 3 | +15% | n/a (rescue: sled jolt limit 0.8 g) | reds, off-piste | whiteout, dusk | n/a | 2 | assist suggested off |
| 4 | +8% | GS/SG gates | reds/blacks | variable, flat light | rival +5% | 1 mid-run | off |
| 5 | +5% | DH gates | black face | ice, wind gusts 15 m/s | rival +2% | 1 | off |
| 6 | +6% (low Form) | mixed | reds | spring slush | n/a | 1 | off |
| 7 | par | Olympic DH | black | race-day; fog bank mid-course | world field ±0.5% | none | off |

**Rules.**
- Par comes from today's medal pilot (`goals.js` `par()`) so the targets are consistent.
- Form still changes grip and tuck, as today.
- "Move on" after failing stays available after 3 fails, but the job is marked *assisted* and gives fewer Ranking points.

**Accessibility, so it stays fair.**
- A difficulty setting (Story / Normal / Racer) scales the table.
- Steering assist, slow-motion gates (90% speed), a high-contrast gate mode and colour-blind run colours.
- A one-handed control scheme, and VR comfort vignette and snap turn.
- Assists never block story progress; they only affect leaderboards.

### 2.4 After the story: "Run your own hotel" (owner request)

*UNFINISHED: full design to be expanded. Outline:*

- **Unlock.** After the Olympic podium, Dad's old rental-shop partner offers you a run-down hotel at Vento. Later you can buy one at any resort you have visited.
- **Buy or choose** from 3 starter properties per resort (a mountain hut, a village pension, a grand hotel ruin), each with a different price, location (ski-in / ski-out vs village) and repair state.
- **Build and upgrade**:
  - Rooms: dorm, standard, family, suite and penthouse.
  - Restaurant: menu tiers and a chef hire.
  - Bar / après, spa and sauna, ski hire (ties into Dad's rental-shop thread), ski school (your old coach as the first instructor), boot room, kids' club and parking or shuttle.
- **Staff**:
  - Roles: receptionist, housekeeping, chef, ski instructors, spa staff, maintenance and night porter.
  - Each has skill, wage, mood and a shift pattern. Hire from a candidate list; train them; staff can quit.
- **Guests**: types include families, beginners, racers, party groups, honeymooners, VIPs and school trips.
  - Each type has needs (price, comfort, food, slope access, quiet, nightlife) and leaves **reviews**, and the reviews drive a star rating (1-5).
  - Guests are NPC skiers you then **see on the mountain**: your ski-school class on the green run and your VIP in the gondola.
- **Seasons and pricing**: low / high / holiday peaks (Christmas, New Year, February half-term, Easter) plus events (World Cup race week, festivals). You set prices per room type per season; demand responds.
- **Finances**: income vs wages, energy, food and repairs. A bank loan with interest, weekly accounts (reuse the monthly-accounts UI from "One winter at Vento") and bankruptcy protection on the Story difficulty.
- **Reputation**: a star rating and a review feed. Awards ("Best family hotel in the Dolomites").
- **Decor**: room themes, lobby furniture and exterior lights. **Seasonal decorations** use the event packs (section 5): Christmas trees in the lobby, Halloween pumpkins on the terrace.
- **Missions**:
  - VIP guest (a film star wants first tracks and a private chef);
  - the Olympic team stay (your old rival's team books the whole hotel);
  - blizzard lockdown (lifts closed for 3 days: keep guests fed and happy, run indoor events, a rescue call);
  - a health inspection;
  - a power cut on New Year's Eve.
- **Co-op ownership**: friends can be co-owners in a private session. Roles are manager, chef and ski-school head. Shared accounts need votes on big purchases, like the co-op resort projects today. All social features follow the child-safety rules in section 4: under-18 co-owners are friends-only, with no free-text chat with strangers.
- **Phone**: a Hotel app to check bookings, reviews, staff and prices, and to approve purchases while you ski.

**Unreal approach.** A management layer in UMG on top of a small walkable hotel interior level per property (modular kit). Simulation runs in a `UHotelSubsystem` as a daily tick with save-game data.

---

## 3. In-game phone

**Player experience.** Press a button (or turn your wrist in VR) to bring up a phone in the rider's hand.

**Apps.**
- **Music**:
  - Play privately ("in your ears": only you hear it, with the mountain sound ducked) or **out loud on a Bluetooth speaker**: drop a speaker prop in free roam and nearby players hear it with 3D falloff.
  - Licensed / royalty-free catalogue only (commissioned tracks, or a licensed library with game-sync rights).
  - No user-uploaded audio is ever played to other players. Speaker music only plays the in-game catalogue, so moderation and copyright stay safe.
  - Streaming-mode toggle for creators.
- **Camera**: photo mode with a free camera, **selfie** cam (front camera with the rider posing), filters (film, B&W, warm, fisheye, night), stickers and frames, hide HUD and depth of field. Photos save to an in-game **Gallery** and can be exported to the device's photo library (with the platform permission prompt). Sharing to others in game is friends-only for under-18s.
- **Map**: the piste map with live lifts, your friends (friends only) and the hotel.
- **Messages**: story texts from Dad, the coach, rivals and hotel staff. With friends: preset quick-chat for under-18s (section 4).
- **Resort status**: open runs, lift queues, weather, avalanche risk and snow report.
- **Hotel** (section 2.4), **Lift pass / stats**, **Settings**.

**Unreal approach.** A UMG widget rendered to a render target on a phone mesh (world-space in VR, screen overlay on flat). Music uses MetaSounds with two buses: private (2D) and speaker (3D attenuation, replicated "track id + start time" only, never raw audio).

**Risks.** Music licensing cost. Platform rules for saving photos.

---

## 4. Free roam, co-op lobbies and CHILD SAFETY

The owner explicitly worries about predators and swearing. The design below treats safety as a core feature, not an add-on. **A human moderation process is required.** Filters alone are not enough.

**Lobbies.**
- **Private**: invite friends, or join by room code (exists today).
- **Public**: matchmade free-roam servers per resort, 16-24 players.
- Public lobbies are **age-separated**: an under-13 / 13-17 pool and an 18+ pool. Under-13s get no public lobbies at all by default.

**Accounts and age assurance.**
- At sign-up: date of birth, plus age assurance before 18+ features unlock. Use the platform age signals (Apple, Google, Meta) or an age-estimation vendor (for example Yoti / k-ID).
- Under-13s need verified parental consent (COPPA).
- Under-18 defaults:
  - friends-only;
  - no public voice chat;
  - no free-text chat with strangers (preset quick-chat only: "Nice run!", "Race you?", "Follow me");
  - no DMs from non-friends;
  - friend requests only from people met in a lobby, and parent-approved for under-13s;
  - no sharing of location or personal info. The phone map shows friends only.

**Chat and voice.**
- Text chat passes through a filter for profanity, sexual content, grooming patterns and personal info (phone numbers, emails, social handles, "add me on…" and off-platform invites). Use a dedicated vendor (for example Community Sift / Two Hat, or Hive / Spectrum Labs-type services) rather than hand-rolled lists.
- Voice chat is **off by default**, with push-to-talk and per-player mute. 18+ only in public lobbies. Use voice moderation (for example Modulate ToxMod or EOS voice with a vendor).

**Player tools.**
- Report, block and mute in **2 clicks** from the player's nameplate, the phone and the pause menu.
- A report automatically attaches evidence: the last 2 minutes of chat, a voice clip if voice is on, positions and the session id.

**Automated signals, escalated to humans.**
- An adult repeatedly joining lobbies with minors or following a minor around the map.
- Gifting items or currency to minors.
- Asking to move off-platform.
- Many reports against one account.
- New accounts that start mass friend requests.

**Enforcement.**
- Warnings, mutes, timed bans and permanent bans, enforced per account and per device, with an appeal route. EOS Sanctions is one option.
- A moderator console with queue SLAs. Urgent child-safety reports are escalated to law enforcement / NCMEC / CEOP where the law requires.

**Parental controls.** A parent dashboard to set chat level, friends, play time and spending, and to see reports.

**Logging and retention.** Chat and reports are kept for a defined period (for example 90 days, longer for actioned cases), with a GDPR-compliant privacy notice and data minimisation.

**Legal frameworks to comply with:**
- UK Online Safety Act and the Ofcom children's codes (risk assessment, age assurance).
- UK Age Appropriate Design Code (high-privacy defaults for children).
- COPPA (US).
- GDPR / UK GDPR, including the consent ages for children (GDPR-K).
- Platform rules: Apple App Store, Google Play Families and Meta Quest.

Get a legal review before launch.

**Unreal approach.**
- Epic Online Services: accounts / Connect, Lobbies, Sessions, Voice, Sanctions, Reports and Player Data Storage.
- Dedicated servers for public lobbies (EOS sessions plus a hosted fleet).
- A moderation vendor through server-side hooks: all text passes server-side before broadcast.

**Risks.** Cost of human moderators (budget from day one of public lobbies). Age assurance friction. **Recommendation: ship private co-op first; public lobbies only after the moderation stack and process are live.**

---

## 5. Seasonal events (Christmas, Halloween and more)

**Player experience.** The game follows the real calendar.

- **Christmas** (1 Dec - 6 Jan): lights on chalets and lift towers, decorated trees in the villages, a Christmas market with stalls, Santa / elf outfits, festive tracks on the phone, a torchlight night descent and a Santa race, and snowfall at night.
- **Halloween** (24 Oct - 2 Nov): pumpkins, spooky night lighting and fog, costumes, and a haunted night run through the forest with ghost skiers.
- Others:
  - New Year: fireworks over the valley at midnight local time.
  - Valentine's: a couples' slalom.
  - Lunar New Year at Asahi: lanterns and a dragon on the gondola.
  - Easter: an egg hunt off-piste.
  - Spring: closing-day pond skim.

**Unreal approach.**
- Data-driven **event packs**: a Primary Data Asset per event (dates, decorations PCG set, outfits, music playlist, missions and lighting overrides).
- Delivered as cooked ChunkDownloader / Game Feature Plugins, so new events ship without a full patch.
- The server sends the active event list. A local clock fallback covers offline play.
- The hotel decor uses the same packs.

**Risks.** Store review rules for downloaded content (fine for data and assets, not code). Cultural sensitivity in event content.

---

## 6-9. UNFINISHED

To write after the reboot:
- VR-specific design (comfort, hand-held phone, ski poles);
- mobile and iPad performance tiers;
- progression and economy;
- a migration path from web saves.

## 10. Rough order of work (draft)

1. Port the core ski physics and one resort (Vento) with the identity kit pipeline (section 1).
2. Story act 1 with MetaHuman cut scenes and the difficulty table (section 2).
3. The phone: camera and music (private) first (section 3).
4. Remaining resort kits and runs (section 1).
5. Private co-op on EOS (section 4).
6. Seasonal event pipeline; Christmas pack first (section 5).
7. Hotel mode (section 2.4).
8. Public lobbies, only after the moderation vendor, the human moderation team, age assurance and legal review are in place (section 4).
