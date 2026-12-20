# LEAK — Rooftop Protocol

A 3D fighting game with free roaming on a bright city plaza. Round 6 moved the scene and both fighters to three.js (WebGL2): real rigged character models with skeletal animation clips, PBR lighting, sun shadows and bloom. All assets are served locally from `public/assets/` (Quaternius, CC0 1.0 — see Assets and licenses below). Every sound is synthesised in Web Audio.

- Live site (production): https://leak.freebuff.site (the old `leak-zpmxpz.freebuff.site` address redirects here)
- Sites site ID: `ab3b0882-73a1-43dd-90ef-d1898899578a`
- Preview: https://leak-zpmxpz-preview.freebuff.site

## Play

Open the live URL on a laptop or a phone. Click/tap **PLAY // VS AI**, **ROAM // FREE WALK**, **LOCAL // 2P** or **ONLINE // 1V1**.

### Roam mode
- `W` `A` `S` `D` or arrow keys walk, `Shift` sprints.
- Drag with mouse or finger to orbit the free-look third-person camera; mouse wheel or pinch to zoom.
- Walk into the glowing ring in the plaza, press `F` / `Enter`, or tap **FIGHT NOW** to start a match against the AI.
- `Esc` or **MENU** returns to the title screen.

In a fight, drag (mouse or touch) to orbit the camera around your own fighter and use the wheel or pinch to zoom. The camera follows behind your fighter with a soft spring.

### Keyboard (P1 — ROOK)
- `A` / `D` move
- `S` block / parry (press just before a hit lands)
- `J` or `Space` light attack (press 3 times for the light chain)
- `K` heavy (ROOK: tendril launcher, CABLE: ground slam)
- `L` or `Left Shift` dash (brief invulnerability)
- `Q` Awakening (needs a full meter)
- `E` combo breaker (costs 50 meter, escapes hitstun / block pressure)
- `Esc` leave match, `Shift+M` mute

### Keyboard (P2 — CABLE, local 2P)
- Arrow keys move, `ArrowDown` block / parry
- `1` light, `2` heavy, `3` dash, `4` Awakening, `5` breaker (top-row or numpad)

### Touch (phone)
Left joystick moves. Right buttons: **LIGHT**, **HEAVY**, **DASH**, **BLOCK**, **AWAKEN**, **BREAK**.

In online rooms both players use the P1 control set (WASD/JKL + touch). Host is ROOK, challenger is CABLE.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000 (Vite)
npm run typecheck  # tsc --noEmit
npm run build      # dist/client (Vite) + dist/worker/index.js (esbuild)
```

The Vite dev server does not run the Cloudflare Worker, so `/api/*` is only available on a deployed environment. To exercise the referee locally you need Wrangler with a D1 binding; the live preview/production environments already have it.

Useful scripts:
- `npx esbuild scripts/simtest.ts --bundle --platform=node --format=esm --outfile=/tmp/simtest.mjs && node /tmp/simtest.mjs` — headless simulation smoke test (AI matches, chains, parry, breaker, Awakening, finisher, match flow).
- `node scripts/apitest.mjs https://leak-zpmxpz.freebuff.site` — referee API smoke test (create/join, authorised input, server-decided hit, bad-token and full-room rejection).
- `node scripts/bot.mjs https://leak-zpmxpz.freebuff.site <CODE> <seconds>` — joins a room as CABLE and plays through the public API.

Debug URL parameters: `?dpr=0.5` fixes render scale, `?norender=1` skips rendering, `?touch=1` forces touch controls, `?stage=sky|inst|fx` renders partial scenes.

## Architecture

- `src/engine/renderer3d.ts` — `ThreeRenderer`: three.js scene with PBR materials, procedural sun/sky (`Sky`), PMREM environment, sun shadow map, instanced prop buckets, ground/facade textures, particles, ribbons and an `EffectComposer` chain (render → UnrealBloom → ACES output). Implements the shared `RenderAPI` (`src/engine/renderApi.ts`).
- `src/engine/renderer.ts` — old raw WebGL2 renderer, kept for reference only; not imported by the running game.
- `src/game/characters.ts` — `FighterStage`: loads the rigged base model, clones it for both fighters, dresses Rook and Cable with bone-attached accessories, and runs the animation state machine (cross-faded `AnimationMixer` clips plus per-move, per-fighter additive action layers for anticipation, release, follow-through, hit recoil, dash, breaker and Awakening).
- `src/orbit.ts` — `OrbitLook`: pointer/touch drag orbit, wheel/pinch zoom for roam and fight cameras.
- `src/engine/math.ts` — vector/matrix helpers.
- `src/sim.ts` — deterministic 60 Hz fight simulation shared by browser and Worker: state machine, light chain, dash, parry/block, combo breaker, Awakening, hitstop, heavy launch, ragdoll constraints, KO finisher, rounds and match end.
- `src/game/` — `moves.ts`, `characters.ts` (rigs + animation state machine + action layers), `fighterVisual.ts` (energy FX around the sim joints), `arena.ts` (arena dispatch + arena ring), `plaza.ts` (daytime plaza, roam district, breakable props, debris), `fx.ts` (per-move wind-up tells, release trails, impact effects, abilities and weather), `ai.ts` (AI controller). Old procedural fighter files (`rig.ts`, `rookMesh.ts`, `cableMesh.ts`, `skinRig.ts`, `meshkit.ts`) are unused and kept for reference.
- `src/input.ts` — keyboard and touch joystick/buttons, edge presses.
- `src/audio.ts` — Web Audio synth engine with named sound events, layered/mastered bus (reverb IR, saturation, limiter), `registerSample()` for future recordings.
- `src/ui.ts`, `src/style.css` — DOM/CSS menu, online panel, HUD, touch controls.
- `src/main.ts` — fixed-step loop, camera, FX/audio routing, mode switching, adaptive resolution, debug API (`window.__LEAK__`).
- `src/online.ts` — online client: room create/join, snapshot polling, input upload, client prediction (own inputs replayed on each snapshot), server events.
- `server/worker.ts` — Cloudflare Worker referee on D1. Lazy authoritative stepping against wall-clock time, optimistic version checks, guest tokens, server-decided hits, monotonic event sequence, stale-room cleanup.
- `scripts/build.mjs` — Vite client build + esbuild Worker bundle.
- `sites.manifest.json` — Freebuff Sites deploy manifest.

## Online notes

Online 1v1 uses a server-authoritative referee in the Worker (D1 storage) because Freebuff Sites does not expose custom Durable Objects in this project. Both clients poll snapshots (~85 ms) and upload input changes; the referee steps the shared deterministic simulation, decides every hit, and returns events. Clients predict their own fighter locally by replaying buffered inputs from each new snapshot up to the predicted tick. The opponent is simulated from the referee snapshot and its last known held movement.

Known gaps: polling (no WebSocket push), no online rematch button, no reconnect/resume after closing the tab, no ranked/matchmaking, and room state is capped by D1 write quota if many long online sessions run in one day.

## Controls / screenshots

Round 3 visual pass: smooth material shading (roughness-based specular, hemisphere ambient, clear rim and wet fresnel, per-part ambient occlusion) replaces the cel look; comes with a filmy ACES grade, controlled bloom on neon and VFX only, FXAA plus sharpening, mirrors that reflect the real sky, puddles with rain ripples, contact shadows under the fighters, more rooftop props (railing, vents, cable trays, skylight, cabinet, antenna, rivets), a deeper skyline and a storm sky with a lightning bolt. ROOK's scarf now has four pointed tails and CABLE's head, face and shoulder shapes read better. The HUD and menu use thin geometric type, rounded glass panels and crisp gradient bars. Adaptive resolution never drops below native 1.0x scale.

Round 4 character rebuild: both fighters are now single skinned procedural meshes built in code (no stacked primitives). `src/game/meshkit.ts` holds the mesh builders (superellipse lofts swept along limb and torso paths, beveled plates, strip sweeps, vertex-grid surfaces, smooth area-weighted normals). `src/game/skinRig.ts` maps the 17-joint rig to per-vertex bone weights; `src/game/rookMesh.ts` and `src/game/cableMesh.ts` sculpt the bodies, faces, clothing and props. The renderer gains a GPU linear-blend skinning shader (`uBones[36]`) shared with the round-3 material core (roughness, rim, AO, wet sheen). ROOK has one draped pointed hood with a rolled edge, a sculpted masked face, beveled chest and shoulder plates, ribbed forearm wraps, slim trousers and pointed boots, plus four skinned cloth scarf tails that follow the chest and wave in the wind. CABLE has a sculpted face with ears and brows, layered swept hair strands, an open cropped work jacket with real front-edge thickness, hoodie core, drop hood, pockets, seams and reflective back strips, cargo trousers with knee pads and pockets, chunky boots with sole and steel toe cap, finger gloves, and a helical cable coil with plug on the back. The ground shader adds running-bond slabs, seams, cracks, damp puddle rims and crisper planar reflections that include the fighters; foreground grates, drains and debris sit in the fight lane. Gameplay, controls, hitboxes, simulation, netcode and the online referee API are unchanged.

Round 5 battlegrounds pass: the default arena is now a bright daytime city plaza (`src/game/plaza.ts`) with a storefront block, LEAK neon sign, flanking towers, enclosing side buildings, far skyline, festoon lights, trees, lamps, parked cars, barriers and crate stacks. Crates, barriers, cars, trees, lamps and pillars are breakable: heavy hits, slams, Awakening, KOs and fast ragdolls smash them into physics debris chunks. The renderer gains a daylight mode (`uDay`): clear blue sky with sun glow, cumulus clouds and a faint cosmic aurora; sunlit concrete ground with painted arena ring, hazard stripes and damp patches; daylight facade shading; fog and composite tuned for day. The old storm rooftop stays as a second arena (menu `ARENA` button or `?arena=roof`). The fight camera is now third-person behind the player's own fighter, slightly above shoulder height, looking through own fighter toward the opponent (works for AI, local 2P and online, where the camera follows the local side). VFX are much larger: stacked shockwave rings and domes, slash beams, light pillars, ground cracks, dust clouds, flying debris, radial storm bolts and 2600 particles. The HUD has a bottom numbered skill hotbar (1 LIGHT J, 2 HEAVY K, 3 DASH L, 4 GUARD S, 5 AWAKEN Q, 6 BREAKER E) with icons and conic cooldown sweeps. Heavy hits and finishers already launched ragdolls in the simulation; they now also smash props and kick up dust. Gameplay logic, hitboxes, simulation, netcode, referee API and synth audio are unchanged.

Round 6 free-roam rebuild: fighters are no longer code-built. ROOK and CABLE use the Quaternius Universal Base Characters rigged humanoid mesh, recolored and dressed with simple accessories (ROOK: dark hood, drooping peak, violet visor, scarf collar, chest harness with violet core strips, glowing belt, shoulder guards; CABLE: yellow hard hat, bulky hi-vis orange thermal tint, reflective vest shell and bands over the torso, dark shoulder guards, shoulder cable coil with a blue core, tool belt). Animation comes from real skeletal clips: `idle`, `walk`, `jog`, `run`, `dash`, `block`, `light1`, `light2`, `light3`, `heavy`, `hit`, `knockback`, `ko`, `getup`, `awaken`, `awaken_idle`. `FighterStage` cross-fades between clips and starts each attack clip at the frame that lines up with the simulation's startup/hit tick, so the swing lands on the hit. Launched and KO'd fighters follow the ragdoll pelvis/chest vector with the knockback/KO clip. The new three.js renderer adds PBR materials, a sun with shadows, environment light, a sky dome with sun, procedural ground and facade textures, new plaza dressing for roaming (crosswalk, lane paint, benches, planters with trees and flowers, lamp posts, bollards, fountain sculpture, shop awnings, glass doors and signs) and a gentle bloom/ACES tone map. Battle VFX for heavy hits, slams, Awakening, launch and breaker were reduced in size, count and opacity so the fighters stay visible at the peak. Roam mode starts in the plaza: free-look third-person camera (drag/wheel/pinch), walk/run/sprint with the joystick or WASD, clear bounds, a glowing ring trigger at the arena, `F`/`Enter`, or **FIGHT NOW** to start the AI match; in fights the camera softly follows behind your fighter and can be orbited freely. The old plaza arena ring, breakable props, HUD and touch buttons are kept. Simulation, hitboxes, netcode, referee API and controls are unchanged.

Round 7 animation fix: round 6 shipped frozen clips because `scripts/assets/build_assets.mjs` reused one sampler cache across all clips, so every clip in `clips.glb` contained the data of the first clip of its pack (all UAL1 clips played `Idle_Loop`, all UAL2 clips played `Sword_Dash`). That cache is now per clip, the build checks every channel targets a real bone, and `clips.glb` holds 17 distinct clips: `idle` (relaxed), `idle_ready` (boxing-style guard used for fight/menu idle), `walk`, `jog`, `run`, `dash` (`Shield_Dash` lunge), `block` (`Idle_Shield_Loop` guard), `light1` (`Punch_Jab`), `light2` (`Punch_Cross`), `light3` (`Melee_Hook` lunge), `heavy` (`OverhandThrow` slam), `hit` (`Hit_Chest`), `knockback` (`Hit_Knockback`), `ko` (`Death01`), `getup` (`LayToIdle`), `awaken` (`Idle_Shield_Break` burst) and `awaken_idle`. `FighterRig` now cross-fades every clip change, sets the mixer time scale explicitly, restarts hit reactions on combo hits, lets `getup` finish after the sim stands up, turns fighters smoothly toward their facing, and layers a small procedural breathing/sway on the spine, head and arms for idle and block. Locomotion is stride matched: `timeScale = speed / (native clip ground speed * root scale)`, measured from foot travel (walk 0.95, jog 2.49, run 3.21 m/s at 1x), so feet stay planted; roam top speed is 4.8 m/s (6.0 with Shift). Attack clips start at an offset so the clip's fist peak lands on the sim hit tick, with the playback speed capped at 2.3x so jabs and the overhead slam stay readable. Heavy-hit, slam, Awakening, KO and launch VFX plus bloom and screen flash were cut again so fighters stay visible at impact. A single-fight capture strip is in `shots/r7-fight-1-idle.png` ... `r7-fight-5-getup.png`.

Round 8 attack detail pass (built for local 2P and shared by 1P and online): every move now has its own timing and its own additive action layer on top of the real skeletal clip. Startup / active / recovery ticks: ROOK `light1` 10/3/9, `light2` 12/3/10, `light3` 15/4/17, `heavy` 32/6/28; CABLE `light1` 12/4/12, `light2` 14/4/13, `light3` 18/5/20, `heavy` 40/6/32, each with its own forward step. ROOK's layer adds a lead-hand jab, rear cross, spinning lunge hook and two-hand tendril thrust; CABLE gets a heavy left hook, rising uppercut, two-arm shoulder charge and two-handed overhead slam. Each attack blends from guard into a held anticipation pose, snaps to the strike pose on the active tick, follows through, then returns to guard; the clip is still the base motion, with hit timing lined up to the same active tick. Breaker and Awakening have separate charge/burst/hold poses driven by real time so they play through hit-stop with the push. A new `strike` sim event fires on the active frame: FX adds a closing wind-up ring and gathering motes at attack start, a per-move release trail/beam/arc/ring plus an active-frame motion streak, and per-move contact detail (jab: tight snap burst, sparks and one crescent; cross: diagonal crescents, small ring and beam; lunge finisher: triple crescents, beam, floor ring, dust and chips; ROOK heavy: long beam, stacked shock dome, ink and floor crack; CABLE heavy: wide floor rings, short pillar, stone and crack). Breaker gets rings, dual beams, chips and the attacker's colour. Hit-stop is now 4/5/9/13 ticks by move; camera punch, shake and flash scale with the move. The target flashes briefly, plays `Hit_Chest` for jabs/crosses and the full `Hit_Knockback` clip for the lunge finisher and parries, with stronger recoil poses for CABLE; heavies still launch the ragdoll. The light-chain input buffer is now 18 ticks and a double-consume bug is fixed so rapid light presses always finish the 3-hit chain. The Awakening light pillar now rises behind the fighter and its particle count is lower so the pose stays visible. Captures: `shots/r8-local2p-*.png`.

## Assets and licenses

All models, textures and animation clips are stored in the repository under `public/assets/` and served from this site (no hotlinks). Source: Quaternius packs, released under **CC0 1.0 Universal (public domain)**. License texts are copied in `public/assets/licenses/`.

- `public/assets/chars/fighter_base.glb` — from **Universal Base Characters** (`Superhero_Male_FullBody`), Quaternius. Recolored (Rook texture tinted dark/violet in the build script) and compressed materials; used for both fighters.
- `public/assets/chars/cable.webp` — recolored orange hi-vis variant of the same Quaternius texture for Cable, applied at runtime with `flipY = false`.
- `public/assets/anim/clips.glb` — 17 clips trimmed from **Universal Animation Library** (`Idle_Loop` → idle, `Pistol_Idle_Loop` → idle_ready, `Walk_Loop` → walk, `Jog_Fwd_Loop` → jog, `Sprint_Loop` → run, `Punch_Jab` → light1, `Punch_Cross` → light2, `Hit_Chest` → hit, `Death01` → ko, `Spell_Simple_Idle_Loop` → awaken_idle) and **Universal Animation Library 2** (`Shield_Dash` → dash, `Idle_Shield_Loop` → block, `Melee_Hook` → light3, `OverhandThrow` → heavy, `Hit_Knockback` → knockback, `LayToIdle` → getup, `Idle_Shield_Break` → awaken). Clips target the same skeleton bone names as the base character.
- Source pages: https://quaternius.com/packs/universalbasecharacters.html , https://quaternius.com/packs/universalanimationlibrary.html , https://quaternius.com/packs/universalanimationlibrary2.html (archives fetched from the community GitHub mirror `WaviestSun/atelier-packs`).
- `scripts/assets/build_assets.mjs` rebuilds the three files from the downloaded packs (set `QUAT` to the folder with `basex`, `ual1x`, `ual2x`; needs `sharp`). The original archives are not committed because of size.
- License files: `public/assets/licenses/Quaternius-Universal-Base-Characters-CC0.txt`, `public/assets/licenses/Quaternius-Universal-Animation-Library-CC0.txt`, `public/assets/licenses/Quaternius-Universal-Animation-Library-2-CC0.txt`.

Final captures are in `shots/`:
- Round 8 local 2P attack detail (960×600, live production): `r8-local2p-rook-jab-hit.png`, `r8-local2p-cable-jab-hit.png`, `r8-local2p-rook-light3-hit.png`, `r8-local2p-cable-heavy-wind.png`, `r8-local2p-cable-heavy-hit.png`, `r8-local2p-rook-heavy-hit.png`, `r8-local2p-rook-breaker.png`, `r8-local2p-cable-breaker.png`, `r8-local2p-rook-awaken.png`, `r8-local2p-cable-awaken.png`
- Round 7 fight strip (one heavy hit, 960×600): `r7-fight-1-idle.png`, `r7-fight-2-windup.png`, `r7-fight-3-contact.png`, `r7-fight-4-knockback.png`, `r7-fight-5-getup.png`
- Round 7 menu and mobile: `r7-menu-1440.png`, `r7-fight-390.png`
- `r6-menu-1440.png`, `r6-roam-1440.png`, `r6-fight-1440.png`, `r6-hit-1440.png`
- `r6-menu-390.png`, `r6-roam-390.png`, `r6-fight-390.png`, `r6-hit-390.png`
- Round 5 archive: `r5-menu-*.png`, `r5-fight-*.png`, `r5-hit-*.png`, `r5-awaken-*.png`
- Round 4 archive: `r4-menu-1440.png`, `r4-faceoff-1440.png`, `r4-hit-1440.png`, `r4-awaken-1440.png`
- `r4-menu-390.png`, `r4-faceoff-390.png`, `r4-hit-390.png`, `r4-awaken-390.png`
- Round 3 archive: `r3-menu-*.png`, `r3-fight-*.png`; Round 2 archive: `r2-*.png`; online checks: `online-room.png`, `online-fight-prod.png`
