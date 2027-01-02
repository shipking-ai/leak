# LEAK — AI handoff

Snapshot: 2026-12-31. Read [`AGENTS.md`](../AGENTS.md) first for rules, layout and commands. This page says what is done, what is live, what is only in git, and what is queued, so a new agent does not need the old chat.

## Overhaul, 2026-12-31 (read this first)

Merged from pull request 1. **Where a section below disagrees with this one, this one is right.**

- **On `main`, live only after the next Freebuff deploy.** That deploy must include the Worker as well as the client: the duel rules changed and both sides run `src/sim.ts`.
- **After the deploy**, `https://leak.freebuff.site/` should serve `assets/index-CHB2u0M9.js` if built from this commit, or whatever hash your own `npm run build` prints.
- **Endless** (`src/bg/net.ts`, `src/bg/wire.ts`, `server/endless.ts`): the brawl with real people, no end, rooms of eight, bots filling in, the map changing for everybody on a shared clock every five minutes (`turnAt`). Each page runs its own fighter and decides what hits it; the server relays reports, refuses ones that speak for somebody else, caps damage and reach (`pay`), and alone decides who has admin powers. It polls over HTTP and keeps one row per player in the D1 table `endless`, created on first use. Without a server it runs with bots. **The Worker must be deployed with the client.** `scripts/endlesstest.ts` plays several pages against the real server code.
- **The plaza uses the brawl's moves.** Using a move while walking starts a `street` Battle on the spot (`startStreet` in `src/main.ts`, map id `plaza`, not in the shuffle); people stay calm until they are hit, and it hands back to walking a few seconds after the trouble is over. Hitting a real person there still opens the older one-on-one duel.
- **New main mode:** Battlegrounds, a 3D rooftop brawl against bots (`src/bg/`). Offline only.
- **A new fighter must work in Half Sword's hands:** give them a `FORGED` set in `src/bg/skills.ts` and a blade in `LOOK` in `src/game/halfBlade.ts`. Typecheck and `npm test` fail without them.
- **Pickers show portraits, not names:** `public/assets/faces.webp` is one sheet, six across in `CharId` order (`face()` and `LINEUP` in `src/ui.ts`). A new fighter needs a portrait in it, a colour in `scripts/assets/pack_faces.py`, then repack; the sheet's rows (`--fh`, `--fy`) follow the roster size. A new fighter also needs a blade in `LOOK` (`src/game/halfBlade.ts`) and a `FORGED` set in `src/bg/skills.ts`, so HALF SWORD can steal from it: the types and `scripts/bgtest.ts` fail without them.
- **`ArenaMap.blocks` is x0, x1, y0, y1, z0, z1.** The camera once read it as two corners, which jammed it behind the player on half of the roof.
- **Payback:** a perfect block (`v.pay = PAYBACK_T` in `src/bg/sim.ts`) turns the next punch into `PAYBACK` (`src/bg/skills.ts`); One on one has its own copy in `src/sim.ts` (`pay`, +9 damage on the next clean hit). The negative picture is `uNeg` in `src/engine/renderer3d.ts`, driven by `fx.neg`, and is much weaker with reduced motion on.
- **Auto-fight:** `parry()` raises the guard in the last five ticks before a blow (`incoming()` works out when), and `worthFinishing()` decides when a finisher makes sense: nobody else close, and the match-winning knockout, a dangerous target, or a long time since the last one.
- **Motion:** `PoseRig.keys` and `thrown` run hips and trunk a few frames ahead of the arms (`LEAD` in `src/game/anim.ts`). The arms stay on the clock, so contact frames in `choreo.ts` still match `skills.ts`.

**Endless, house rules:** `src/bg/rules.ts` holds every rule as a short list of choices (`BOOK`), the presets (`SETS`) and `cleanRules()`, which the worker runs on whatever a page sends. A private room is a row in the D1 table `endless_rooms` (code, rules), made on join with `make` and found again with `code`; public rooms never carry rules. Each machine applies the rules to what its own fighters take, so blows travel at their normal strength and the referee's purse in `wire.ts` is unchanged. To add a rule: one line in `BOOK`, a default in `PLAIN`, and the place in `sim.ts` that reads `w.rules`.

- **Skin tones:** `TONES` in `scripts/blender/fighters_build.py` says who has which skin. The owner asked for a varied cast: when adding people, do not default to the light base.
- **Thirty-eight fighters:** ATOMIC FUSION is `CharId` 32, OBLIVION 33 (earned: 80 knockouts and VOLTSTRIKE beaten), ANTE 34, FARID 35, THE ARCHITECT 36 and PRISM 37 (model files `atomic`, `oblivion`, `ante`, `farid`, `architect`, `prism`), one from each of the owner's remaining stories. Their effects and finishers live in `src/bg/story.ts`, which also owns the solid bits that tumble (cards, blocks, crystals). The Blastforge variants are `CharId` 24 to 31 (model files `og`, `au`, `sup`, `f88`, `f666`, `robo`, `prime`, `weak`); they share `forge()` in the Blender builder and the animation shapes in `src/bg/shapes.ts`, and `BURN` in `src/game/vfx.ts` says what colour each one's fire is. The story also has a Child Blastforge (234); she is left out on purpose, because this game has finishers. GRAVITY KID is `CharId` 21, VOIDBANE 22 and SPINOVER 23 (model files `gravity`, `voidbane`, `spinover`). ECHO is `CharId` 18, MARCUS 19 and REFLECT 20 (model files `echo`, `marcus`, `reflect`). VEX is `CharId` 16 and GUNNER 17 (model files `vex`, `gunner`). CASSIAN is `CharId` 13, SILHOUETTE 14 and THE WIDOW 15 (model files `cassian`, `silhouette`, `widow`). Owner-only ids sit in the middle of the list, so always ask `ownerOnly()` and never compare with `>= 11`. SHIP KING is `CharId` 11 and WOCKEE 12 (`ownerOnly()`), owner only: `cleanChar`/`pickChar` in `server/worker.ts` and `cleanReport` in `src/bg/wire.ts` refuse them without an owner token, bots never draft them, and the client check is only for show. BLOOD KING is `CharId` 4, VOLTSTRIKE 5, HALF SWORD 6, COLDFORGE 7, EPOCHUS 8, LAVA EYES 9 and SKULL BASH 10 (`ROSTER` in `src/game/moves.ts` is the list everything else reads). All of them have Blender-built models from `scripts/blender/fighters_build.py`, so the notes about Quaternius bodies and code-built gear are history. HALF SWORD's missing blade is drawn in code (`src/game/halfBlade.ts`) and `whole()` in `src/bg/sim.ts` decides when he has it. `scripts/anim/build_clips.mjs` needs an unpacked rig GLB, never one from `public/assets/chars`; `scripts/cliptest.mjs` (part of `npm test`) catches broken clips.
- **Secret moves:** `SECRET` in `src/bg/awaken.ts`, one per fighter: full meter, hold block, press awaken. Not shown in the game on purpose.
- **Three brawl maps:** `roof`, `freight`, `station`. Rules come from `ArenaMap` in `src/bg/map.ts`; scenery is `roof.ts`, or a `Scenery` subclass from `arena.ts`. To add one: a map entry, a scenery class, a `StageDef` for the light, and a line in `Battle.load`. Night Freight is tested with a looser limit on falls (85% of knockouts, 60% elsewhere) because falling off is the point of it.
- **Awakened move sets:** `src/bg/awaken.ts` holds the data (`AWK`), the key poses (`KEYS`) and where the element shows (`LOOKS`). `skillsOf()` is the only place that decides which four moves are on the buttons. A new fighter needs four.
- **Map looks, shuffle and vote:** `src/bg/moods.ts`. `startBattle` lays a look over the map's `StageDef`; `bag` deals the next one; the vote lives in `hud.ts`. The title screen has no map picker.
- **Finishers:** `FINISH` in `src/bg/skills.ts` (who, timing and where the victim is held), `finN+` and `finN-` in `choreo.ts` (both bodies), `finale()` in `view.ts` (effects). Each is filmed twice: a side camera in third person and through the fighter's own eyes in first. A new fighter needs all three.
- **Modelling tools:** `fighters_build.py` has a section of sculpting helpers written for the newest fighters: `relief` and `mat(relief=...)` (carved height that also drives colour and glow), `scales`, `veins`, `clay` (shapes melted together), `chain`, `twist` (rope), `girdle`/`belt`, `hairdo`, `mat(scorch=...)`. Use them for new models; the older fighters do not.
- **Plaza:** a walkable 3D downtown (`src/game/city.ts`, `cityMap.ts`) with things to do in it: rules in `src/plaza.ts` (no graphics), objects in `src/game/plazaKit.ts`, screen in `src/plazaHud.ts`, tests in `scripts/plazatest.ts`. It adds a headgear and a back piece, so the Worker must be deployed with the client or other players will not see them.
- **First person:** zoom all the way in, or press V, in every mode (`src/game/eye.ts`, `src/orbit.ts`). In fights it turns to the opponent by itself (`foeOf` in `src/bg/sim.ts`, `follow` in `src/bg/battle.ts`) once the player stops looking around by hand for half a second or so (`orbit.quiet`).
- **Phone layout:** the last block of `src/bg/bg.css` sizes the roof screen for touch. Keep the middle clear and check every fighter's move names still fit.
- **Touch:** icons for jump, dash, block and heavy (`src/icons.ts`); specials show their names. Tapping the screen hits, holding keeps swinging, dragging looks around.
- **Admins:** `server/admin.ts` (accounts, sessions, bans), `adminAct` in `server/worker.ts` (plaza and rooms), `src/admin.ts` (panel, opened with the backtick key or "Admin" on the title screen), powers in `src/bg/sim.ts` and `src/game/boost.ts`. The first owner account needs a one-time setup key; the repo holds only its SHA-256 (`SETUP_HASH`), the owner has the key. Powers apply to the brawl, duels against the computer and plaza duels, never to private rooms. `VITE_ADMIN=1` unlocks the panel without a server and is only for private previews: never set it for production. Test with `LEAK_SETUP_KEY=... node scripts/admintest.mjs http://127.0.0.1:8787` against a fresh local database. On the roof, auto-fight ends fights with finishers: `strike` holds its last blow back once per life (`BF.spared`) and `autoFight` walks in and takes the finish. Duels have no finishers. Not built: spectating, and changing the arena for other people.
- **Rain and music:** `src/engine/rain.ts`, `src/music.ts`. Beats are built by `scripts/music/` (needs Surge XT and the CC0 recordings listed in CREDITS.md). Loop lengths in `src/music.ts` must match what the script prints.
- **Earned fighters, looks and the leak:** see those three paragraphs in `README.md`. `src/unlocks.ts` decides who is open (`unlocks.owns`), `src/game/looks.ts` is the only list of colours and gear and is shared with the server, and `BF.leak` in `src/bg/sim.ts` is the taken power. Append to the lists in `looks.ts`; never reorder them, because saved looks are indexes. Unlocking is not enforced online.
- **Tests:** `npm test` runs every offline check and must end with no FAIL. The online scripts all pass against local Wrangler; run `lobbytest` and `cipheronline` one after the other, because they share one plaza.
- **Not checked yet:** frame rate on real computers and phones, and gamepads.

## Where the code and the site stand

| Thing | State |
| --- | --- |
| GitHub `shipking-ai/leak` `main` | `b251213` (docs + local Wrangler config), pushed 2026-12-31, with this handoff update on top |
| Live site (production) | https://leak.freebuff.site — **live**, deployed 2026-12-31T01:12:46Z from `f498531`. Serves `assets/index-DnQ8PerR.js`; `GET /assets/chars/cipher.glb` → 200, 938,296 bytes; `/api/health` ok on D1. Nothing was deployed after that |
| Preview site | https://leak-zpmxpz-preview.freebuff.site — **stale**, last deployed 2026-12-30 (UI round `2c31709`, before CIPHER). Do not use it for current checks |
| Freebuff Sites | site ID `ab3b0882-73a1-43dd-90ef-d1898899578a`, production environment is published. Deploy is owner-approved only, and only from Freebuff with the Sites tools after `npm run build` |
| Local-only, not in git | `shots/live-cipher-select.png`, `shots/live-cipher-fight.png` (taken from the live site during the publish round). `.blender/`, `dist/`, `node_modules/` are gitignored |

### Live versus local-only, by piece

- **CIPHER in Blender: LIVE.** The model, the palette by material name, the own `cipher.glb`, the settled loader with fallback, the CIPHER sim kit and all CIPHER shots are in the production build from `f498531`.
- **The docs: in git only, nothing to deploy.** `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `docs/AI-HANDOFF.md` and `wrangler.local.toml` are pushed to GitHub `main` (`b251213` + this update). They are not part of the game build and do not change the site.
- **The queue below: not started, local only as a plan in this file.** None of the four open items is live. Each one becomes live only after it is built, checked, committed and deployed with the owner's yes.

## What is done (in the live build)

- **Four fighters**: ROOK (0), CABLE (1), BLASTFORGE (2), CIPHER (3). `src/game/moves.ts` holds `MOVES[char][move]`, names, stats, tags and descriptions. Each has a sim kit, touch/keyboard controls, AI, online support (room `chars: [p1, p2]`), HUD and FX.
- **CIPHER end to end** (`12ef86d` sim, `d940b10` game/FX/UI, `c48873b` review, `f498531` model):
  - Sim: true light chain 4/5/8 = 17 combo, Rewrite Step teleport heavy, air dive slam, Null Pointer parry, echo shards, SHATTERED CODE Awakening (480 ticks), AI usage. Covered by `scripts/simtest.ts` and `scripts/cipheronline.mjs`.
  - Model: `public/assets/chars/cipher.glb`, built by `scripts/blender/cipher_build.py` from the owner's turnaround sheet: matte black long coat with split tails, lapels and belt, glyph lining inside the tails, cracked glowing side (front, back, tails), smooth mask with crest and no mouth, slit eye + X eye, harness, limbs and boots, four forearm glass blades, two shoulder shard rings. 14,108 triangles, 938,296 bytes, 9 materials named `cp_*`, baked coat atlas (base / emission / normal) + donor normal maps, 65-bone donor skeleton. `scripts/blender/cipher_rebase.py` re-bases the joints onto the donor joint frames so the shared `clips.glb` plays right. `scripts/blender-setup.sh` restores Blender 5.3.1 into the gitignored `.blender/` cache with one command.
  - Game: `characters.ts` loads five GLBs (rook, cable, blastforge, cipher, clips) with `Promise.allSettled` and real byte metering (total 10,825,040 bytes). `applyCipherPalette(model, side)` sets the P1 green / P2 magenta palette by material name. CIPHER gets his own `cipher.glb`; Blastforge body reuse and `dressCipher` remain only as the fallback if `cipher.glb` fails. `clips.glb` failure falls back to the old path. Loader and menu always finish.
  - Look verified with Cycles renders (`shots/blender-cipher-sheet.png`, `shots/blender-cipher/`) and in-game shots (`shots/cipher-select.png`, `cipher-p1-fight.png`, `cipher-p2-fight.png`, `cipher-awaken-echoes.png`, `cipher-fight-live.png`).
- **UI restyle and loading screen** (`2c31709`), icon pack (`43ed4f0`), roam lobby (`c3ca452`), night rain-city renderer, four arenas/plaza, public lobby duels, emotes, 17 shared animation clips.
- **Checks at `f498531`**: `npx tsc --noEmit` exit 0; `npm run build` exit 0 (`index-BdS17_eF.js`, 970.61 kB / 271.88 kB gzip); simtest 42 PASS, ends `CIPHER OK`; local Wrangler + D1: `apitest` exit 0, `bfonline` exit 0, `lobbytest` 16 PASS `LOBBYTEST OK`, `cipheronline` 10 PASS `CIPHERONLINE OK`; fallback tested with blocked network requests (cipher blocked → old body path with menu open; clips blocked → old path, error recorded, menu open).

## The queue (owner's decisions, not started, nothing live yet)

These are the owner's directions from earlier decisions. They are the agreed scope for the next rounds. None of them is built today.

### 1 and 2. Mobile pass and admin accounts

Built; see the top of this page. Still needed: a check on a real phone (frame rate, sharpness, stick feel).

### 3. Fighter turnaround sheets

- Only **CIPHER** and **BLASTFORGE** have turnaround sheets. They exist only as chat attachments and are **not in the repo yet**; add them to the repo when it is convenient (they are reference art, not loaded by the game).
- **CIPHER is the one already built** in Blender (`public/assets/chars/cipher.glb`, `scripts/blender/cipher_build.py`). `shots/blender-cipher-sheet.png` is the render sheet of the built model, not the owner's sheet.
- **ROOK and CABLE have no sheet yet.** Do not start Blender models for them until the owner provides sheets.
- **BLASTFORGE** has a sheet but still uses the Quaternius outfit body plus code-built gear (`dressBlastforge` in `src/game/gear.ts`). Rebuilding him with the `scripts/blender/` pipeline (own GLB, baked textures, donor skeleton, joint rebase, palette by material name, old body as fallback) is the next Blender job. One fighter per round, with Cycles renders and in-game shots, and CIPHER remains the quality bar.

### 4. "Run and name changes": drop "Rain City Battlegrounds", real README

- Drop **"Rain City Battlegrounds"** from the title, the manifest (`public/site.webmanifest`), README and the menu meta (page title / meta description / social tags) so the game is just **LEAK**. Where it stands today: `index.html` has `<title>LEAK · Rain City Battlegrounds</title>` (and the built `dist/client/index.html` copies it); `public/site.webmanifest` already names the app just `LEAK`; README's heading is `# LEAK — Rooftop Protocol` and the phrase is not in it. Remove every remaining occurrence and add none. Do not rename the fighters, the modes or any control.
- Turn the README from the ~50 KB (51,826 bytes) round-by-round dev log into a **proper front page** (what LEAK is, how to play, controls, run locally, project layout, links to docs and assets), and move the round-by-round dev log to a **docs file** (for example `docs/DEVLOG.md`), linked from the README. Do not delete history: every round entry moves, none is lost.
- Docs and text only, no gameplay or UI behaviour change.

## Good first tasks (small, low risk)

- Add the CIPHER and BLASTFORGE turnaround sheets to the repo (for example `docs/sheets/`) once the owner supplies the files.
- Commit the two local live screenshots (`shots/live-cipher-select.png`, `shots/live-cipher-fight.png`) after the owner says yes to a push.
- Add a small stitching script for `shots/blender-cipher-sheet.png` (today the frames are stitched by hand with PIL).
- Pick up the queue in the order the owner wants; item 4 is docs/text only and is the cheapest way in.

## Working notes for the next agent

- Confirm the live site before and after any deploy: `curl -s https://leak.freebuff.site/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'` must print the hash from your `npm run build`, and `curl -s -o /dev/null -w '%{http_code}' https://leak.freebuff.site/assets/chars/cipher.glb` must print 200.
- Never run `scripts/*online*.mjs` against production; they write to the live D1 database. Use `wrangler.local.toml` on port 8787.
- The in-game debug API `window.__LEAK__` (see `src/main.ts`) drives the select screen, matches, pause, camera and Awakening for screenshots. On a slow software-rendered browser: interact at the default viewport, pause, set state and camera, then resize to 1280×720 for the shot.
- README.md is the ~50 KB dev log for now (until queue item 4 moves it). Old rounds describe states that changed later; trust the code, `AGENTS.md` and this file.
