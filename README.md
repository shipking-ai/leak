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
- `src/game/` — `moves.ts`, `rig.ts` (skeleton and pose animation), `fighterVisual.ts` (procedural ROOK and CABLE), `arena.ts` (rooftop, skyline, sign), `fx.ts` (hit/ability/weather effects), `ai.ts` (AI controller).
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

Final captures are in `shots/`:
- `r3-menu-1440.png`, `r3-fight-1440.png`
- `r3-menu-390.png`, `r3-fight-390.png`
- Round 2 archive: `r2-*.png`; online checks: `online-room.png`, `online-fight-prod.png`
