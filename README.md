# LEAK — Rooftop Protocol

A rain-slick 3D fighting game on a hand-written WebGL2 engine. Everything you see is procedural geometry, shaders and particles. Every sound is synthesised in Web Audio. No image, model, texture or audio files exist in the project.

- Live site (production): https://leak.freebuff.site (the old `leak-zpmxpz.freebuff.site` address redirects here)
- Sites site ID: `ab3b0882-73a1-43dd-90ef-d1898899578a`
- Preview: https://leak-zpmxpz-preview.freebuff.site

## Play

Open the live URL on a laptop or a phone. Click/tap **ARCADE // VS AI**, **LOCAL // 2P** or **ONLINE // 1V1**.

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

- `src/engine/renderer.ts` — raw WebGL2 renderer: instanced cubes/spheres/capsules/cones, procedural sky and wet-ground shader, planar mirrored reflection FBO, quarter-res bloom, ACES composite, GPU rain, ribbons, point-sprite particles, dynamic point lights.
- `src/engine/math.ts` — vector/matrix helpers.
- `src/sim.ts` — deterministic 60 Hz fight simulation shared by browser and Worker: state machine, light chain, dash, parry/block, combo breaker, Awakening, hitstop, heavy launch, ragdoll constraints, KO finisher, rounds and match end.
- `src/game/` — `moves.ts`, `rig.ts` (skeleton and pose animation), `fighterVisual.ts` (procedural ROOK and CABLE), `arena.ts` (arena dispatch + storm rooftop), `plaza.ts` (daytime plaza, breakable props, debris), `fx.ts` (hit/ability/weather effects), `ai.ts` (AI controller).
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

Final captures are in `shots/`:
- `r5-menu-1440.png`, `r5-fight-1440.png`, `r5-hit-1440.png`, `r5-awaken-1440.png`
- `r5-menu-390.png`, `r5-fight-390.png`, `r5-hit-390.png`, `r5-awaken-390.png`
- Round 4 archive: `r4-menu-1440.png`, `r4-faceoff-1440.png`, `r4-hit-1440.png`, `r4-awaken-1440.png`
- `r4-menu-390.png`, `r4-faceoff-390.png`, `r4-hit-390.png`, `r4-awaken-390.png`
- Round 3 archive: `r3-menu-*.png`, `r3-fight-*.png`; Round 2 archive: `r2-*.png`; online checks: `online-room.png`, `online-fight-prod.png`
