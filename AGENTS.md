# AGENTS.md — read this first

Single source of rules for anyone (human or AI agent) working on LEAK. `CLAUDE.md` points here.
State of the project and open work: [`docs/AI-HANDOFF.md`](docs/AI-HANDOFF.md). Long history and every round's notes: [`README.md`](README.md).

## What LEAK is

LEAK is a browser 3D fighting game: thirty-eight fighters (`ROOK`, `CABLE`, `BLASTFORGE`, `CIPHER`, `BLOOD KING`, `VOLTSTRIKE`, `HALF SWORD`, `COLDFORGE`, `EPOCHUS`, `LAVA EYES`, `SKULL BASH`, `CASSIAN`, `SILHOUETTE`, `THE WIDOW`, `VEX`, `GUNNER`, `ECHO`, `MARCUS`, `REFLECT`, `GRAVITY KID`, `VOIDBANE`, `SPINOVER`, `OG BLASTFORGE`, `AU BLASTFORGE`, `SUPERIOR`, `FORGE-88`, `DEMON-666`, `ROBO-FORGE`, `PLANET PRIME`, `WEAK BLASTFORGE`, `ATOMIC FUSION`, `OBLIVION`, `ANTE`, `FARID`, `THE ARCHITECT`, `PRISM`, and `SHIP KING` and `WOCKEE` for the owner only), a 3D rooftop brawl (Battlegrounds), VS AI, local 2P, free-roam plaza lobby and online 1v1. Everything is client-side TypeScript with three.js 0.170 (WebGL2), built by Vite 7, plus one Cloudflare Worker (`server/worker.ts`) with a D1 database that acts as the authoritative online referee. Hosting is Freebuff Sites. No UI framework, no test runner, no linter.

## Layout

| Path | What lives there |
| --- | --- |
| `src/main.ts` | Fixed-step loop, camera, mode switching, adaptive resolution, debug API `window.__LEAK__` |
| `src/sim.ts` | Deterministic 60 Hz fight simulation shared by browser and Worker. Hits, timings, HP, Awakening, rounds |
| `src/game/moves.ts` | `CharId = 0..4`, `MOVES[char][move]`, names, stats, tags, descriptions |
| `src/game/characters.ts` | `FighterStage`: loads the GLBs, clones rigs, applies P1/P2 palettes, `dress*` gear, animation state machine, per-fighter additive pose layers, shard helpers (`cipherBladeL/R`, `cipherOrbit`, `cipherOrbit2`) |
| `src/game/gear.ts` | Code-built identity gear for Rook, Cable, Blastforge and the old CIPHER fallback (`dressCipher`) |
| `src/bg/` | Battlegrounds: `map.ts` layout, `sim.ts` rules, `skills.ts` moves, `roof.ts`, `freight.ts`, `station.ts`, `arena.ts` and `yard.ts` scenes, `battle.ts` loop, `hud.ts` |
| `src/engine/rain.ts`, `src/music.ts` | Weather and soundtrack |
| `src/game/arena.ts`, `plaza.ts`, `fx.ts`, `fighterVisual.ts`, `ai.ts` | Arenas, plaza and props, effects, energy FX, AI controller |
| `src/engine/renderer3d.ts` | `ThreeRenderer`: three.js night rain-city scene, PBR buckets, reflector ground, bloom, ACES |
| `src/input.ts`, `audio.ts`, `ui.ts`, `style.css`, `online.ts`, `lobby.ts`, `orbit.ts` | Input, Web Audio synth, DOM UI, online client, roam lobby, camera orbit |
| `server/worker.ts` | Worker referee on D1: `/api/health`, `/api/rooms/{create,join,input,sync}`, `/api/lobby/{join,state,sync,leave}`. Creates its own tables on first use |
| `public/assets/chars/*.glb`, `public/assets/anim/clips.glb` | The fighter models (full and `-lite`) and the clips the game loads. Licences: `public/assets/licenses/`, `CREDITS.md` |
| `scripts/build.mjs` | `npm run build`: Vite client to `dist/client`, esbuild Worker to `dist/worker/index.js` |
| `scripts/simtest.ts` | Headless simulation checks (run with esbuild + node) |
| `scripts/apitest.mjs`, `bfonline.mjs`, `lobbytest.mjs`, `cipheronline.mjs`, `bot.mjs` | Online referee tests and a room bot. Every test script takes the base URL as the first argument |
| `scripts/blender-setup.sh`, `scripts/blender/*.py` | Headless Blender pipeline (setup, CIPHER build, joint rebase, Cycles renders) |
| `scripts/check-commits.sh`, `scripts/git-hooks/commit-msg` | Commit rules check (`npm run check:commits`) and the local commit guard (`npm run hooks:install`) |
| `scripts/assets/build_assets.mjs`, `build_fighters.mjs` | Old asset builders for `clips.glb` and the three Quaternius fighter GLBs. Need `sharp` and downloaded source packs (not committed) |
| `shots/` | Screenshots and renders. `shots/blender-cipher-sheet.png` + `shots/blender-cipher/` are the CIPHER Cycles renders; `shots/cipher-*.png` are the in-game CIPHER shots |
| `docs/` | `docs/AI-HANDOFF.md` (state, open work). Add short docs here |
| `sites.manifest.json` | Freebuff Sites deploy manifest (entry `dist/worker/index.js`, assets `dist/client`) |
| `wrangler.local.toml` | Local-only Wrangler config for running the referee on your machine. Never used for deploys |

## Install, build, run, check

Verified on Linux x86_64, Node v24.22.1, npm 11.19.1 (timings from a 2-core cloud machine; all exit 0).

```bash
npm ci                 # ~9 s (network) — install from the lockfile only
npm run hooks:install  # git config core.hooksPath scripts/git-hooks — install the commit guard once per clone
npx tsc --noEmit       # ~4 s  — typecheck (npm run typecheck). This is the only "lint": there is no eslint/prettier
npm run build          # ~2 s  — dist/client + dist/worker/index.js (prints the client bundle hash, e.g. assets/index-BdS17_eF.js)
npm run dev            # Vite on http://localhost:3000. Static client only: /api/* does NOT exist here
```

All offline checks: `npm test` (duel rules, Battlegrounds, downtown). The duel simulation on its own:

```bash
npx esbuild scripts/simtest.ts --bundle --platform=node --format=esm --outfile=/tmp/simtest.mjs && node /tmp/simtest.mjs   # ~1 s
```

Online referee tests: run them against a LOCAL referee. `wrangler.local.toml` (repo root) points Wrangler at the built worker with a local D1 binding `DB`. The worker creates its tables on first request, so a fresh persist folder works.

```bash
npm run build
npx wrangler dev --config wrangler.local.toml --port 8787 --ip 127.0.0.1 --persist-to /tmp/leak-d1   # background it; prints "Ready on http://127.0.0.1:8787" in ~5–10 s
curl -s http://127.0.0.1:8787/api/health        # {"ok":true,"game":"LEAK","referee":"D1",...}
node scripts/apitest.mjs    http://127.0.0.1:8787    # ~3 s
node scripts/lobbytest.mjs  http://127.0.0.1:8787    # ~11 s, ends LOBBYTEST OK; run it on a fresh --persist-to folder, or before admintest
node scripts/cipheronline.mjs http://127.0.0.1:8787  # ~20 s, ends CIPHERONLINE OK
node scripts/bfonline.mjs   http://127.0.0.1:8787    # ~27 s, prints its summary JSON
```

- Do NOT run the online scripts against the production site: they create rooms, lobby rows and duel state in the live D1 database. Local Wrangler only.
- `apitest.mjs`, `bfonline.mjs`, `lobbytest.mjs` default to the old preview URL if you omit the argument — always pass the base URL.
- `node scripts/bot.mjs <BASE> <CODE> <seconds>` joins a room as CABLE and plays through the public API (needs an open room code).
- `wrangler.local.toml` uses `compatibility_date = "2026-10-13"` because the installed wrangler 4.148.0 workerd supports no newer date. `sites.manifest.json` uses `2026-12-16` for deploys — leave both as they are.
- Freebuff cloud dev server: Vite must allow the preview hostname, start it with `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=<preview-host>` in the environment. The hostname changes after a sandbox restore.

In-game screenshots and debugging use `window.__LEAK__` in the browser console: `start('ai'|'local', p1?, p2?)`, `menu()`, `state()`, `pause(true|false)`, `cam(pos, target, fov, lock)`, `awaken(who)`, `setHp`, `setMeter`, `ui`, `fx`, `stage`, `loading()`, `perf()`. On a software-rendered browser: pause the sim, pose state, set the camera, then screenshot.

Push, deploy (only with the owner's explicit yes in the current request):

```bash
# Push: GitHub remote https://github.com/shipking-ai/leak.git, branch main.
# In the Freebuff cloud shell GITHUB_TOKEN is already in the environment; keep it out of files, URLs and output:
git -c credential.helper='!f() { echo username=x-access-token; echo password="$GITHUB_TOKEN"; }; f' push origin main
# Deploy: only from Freebuff with the Sites tools (site ID ab3b0882-73a1-43dd-90ef-d1898899578a,
# environment "production", manifestPath "sites.manifest.json") after `npm run build`. Other machines cannot deploy.
```

## Hard rules

- **Never push, deploy, merge, force-push or rewrite history without the owner's explicit yes in the current request.** A yes from an earlier round is not a yes for this round. Local commits on `main` are fine unless the task says otherwise.
- **Commit identity — applies to every agent, model and tool** (Claude, Codex, Copilot, Freebuff, Gemini, Cursor and any other): every commit is authored and committed as `Ship King <227889443+shipking-ai@users.noreply.github.com>` (already set in the repo's local git config). No commit may be authored or committed by an AI name — Claude, Codex, Copilot or any other. Never change the existing history.
- **AI trailers on routine work are banned — for every agent, model and tool.** No `Co-Authored-By` or `Generated with` line of any agent may appear on routine work, and Claude, Codex, Copilot or any other agent must never add one. The only permitted trailer is `Co-Authored-By: Freebuff <noreply@freebuff.com>`, as its own last line, and only on genuinely hard or substantial work. Match the owner's style of short, factual commit messages.
- **Commit guard and commit check.** Install the hook once per clone: `git config core.hooksPath scripts/git-hooks` (or `npm run hooks:install`). `scripts/git-hooks/commit-msg` rejects a commit whose author or committer is not Ship King and strips any other agent's trailer. `scripts/check-commits.sh [RANGE]` (or `npm run check:commits`, default range `origin/main..HEAD`) checks the author, committer and trailers of every commit in the range.
- **Do not touch gameplay, controls, carry/inspect logic, hitboxes, balance, the simulation, or UI behaviour unless the task asks for it.** Visual, model or doc tasks stay visual, model or doc tasks. If a change would alter timing, damage, movement or a control, stop and say so.
- **Free assets only.** CC0 or original work. No hotlinks, no paid or non-commercial-use assets. New assets go under `public/assets/` with the licence text in `public/assets/licenses/` and a row in `CREDITS.md`.
- **Always keep a fallback when an asset fails to load.** `FighterStage.load()` uses `Promise.allSettled`: a missing or broken fighter GLB falls back to that fighter's old body and gear path; a missing `clips.glb` leaves the stage on the old path (no rigs, FX still draw). The loader must always finish and the menu must always open. Never let one asset block the menu.
- Never commit secrets, `.env` files, `.blender/` or `node_modules/`. Generated screenshots go in `shots/`.
- Report only what you checked. State what you could not check.

## Fighter asset pipeline

Current state: **CIPHER** has his own Blender-built model (`public/assets/chars/cipher.glb`). Rook, Cable and Blastforge still use the Quaternius outfit GLBs (`rook.glb`, `cable.glb`, `blastforge.glb`) plus code-built gear in `src/game/gear.ts`.

How a Blender fighter is made (CIPHER is the reference implementation):

1. **The turnaround sheet is the authority.** Look and colours come from the owner's sheet, not from memory. The sheets are held by the owner and are not committed.
2. **Setup (Linux x86_64 only, needs bash, curl, tar, xz, dpkg-deb, network):** `scripts/blender-setup.sh` downloads Blender 5.3.1 + Ubuntu libraries into the gitignored `.blender/` cache and writes the wrapper `.blender/bl.sh`. `scripts/blender-setup.sh --check` verifies an existing cache, `--print-wrapper` prints the wrapper path. `LEAK_BLENDER_CACHE=/path` relocates the cache. First run took ~30 s with network. On Windows use WSL/Linux or the Freebuff cloud; there is no macOS/Windows setup path.
3. **Build:** `"$(scripts/blender-setup.sh --print-wrapper)" -b -P scripts/blender/cipher_build.py` — ~9 s warm (cache present), exit 0, prints `TOTAL_TRIS 14108 GLB_BYTES 938296`, writes `.blender/work/cipher.blend`, the bake atlas `.blender/work/cipher_coat_{base,emit,normal}.png`, `.blender/work/cipher_raw.glb`, and finally `public/assets/chars/cipher.glb`. The build is deterministic: a rebuild of unchanged scripts gives a byte-identical GLB. It builds bmesh geometry (coat, split tails, lapels, mask + crest + eyes, harness, torso, legs, arms, boots, forearm blades, shoulder shard rings), bakes the coat atlas (base / emission crack mask / normal) with Cycles CPU, weights everything by hand to the 65-bone donor skeleton, then exports.
4. **Joint rebase (mandatory):** `scripts/blender/cipher_rebase.py` runs at the end of the build. Blender's glTF export re-derives joint rest frames, and the shared `clips.glb` tracks are authored for the donor skeleton's original glTF joint frames — without the rebase the model animates into wrong poses. The rebase rewrites the joint block from `blastforge.glb`'s nodes, remaps `JOINTS_0` by bone name, copies the donor inverse bind matrices, and re-expresses bone-parented helper empties in the donor frame so they keep their rest world positions. Any new Blender-built fighter needs the same step.
5. **Materials and palettes by name.** CIPHER's GLB has 9 materials: `cp_cloth`, `cp_lining`, `cp_suit`, `cp_leather`, `cp_mask`, `cp_metal`, `cp_glass`, `cp_glass_core`, `cp_eye`. Emissions are baked white and coloured at runtime. `applyCipherPalette(model, side)` in `src/game/characters.ts` matches materials by name and sets colour, emissive and intensity: P1 green `(0.12, 1.0, 0.42)`, P2 magenta `(1.0, 0.14, 0.82)`. P2 is a pure recolour — no second texture set. A new fighter needs its own material prefix and palette function.
6. **Put it in the game** (`src/game/characters.ts`): add the file with its real byte size to the `files` list in `FighterStage.load()` (the sizes are what the loading screen meters), keep the `Promise.allSettled` handling, add the model to `this.models`, branch in `make()` (new model → palette function; failure → old body + gear), give the rig's `cparts` empties if it has floating parts, and set the root scale in the `FighterRig` constructor if the model needs one.
7. **Render QA frames (Cycles CPU):**
   `"$(scripts/blender-setup.sh --print-wrapper)" -b -P scripts/blender/cipher_render.py -- --out DIR --views front,back,3q,close --poses idle,attack,ko --palette p1|p2 --samples N --w W --h H`
   - `--views none` renders only poses. Options exist for `--poses idle,run,attack,heavy,ko,awaken,block,hit`.
   - Speed on 2 cores: 200×300 8 spp ≈ 1 s per frame; 400×600 32 spp ≈ 20–40 s per frame. Keep check renders small; only the final sheet gets more samples.
   - The script reads the exported `cipher.glb` and samples clip frames straight from `clips.glb` data (poses are not imported into Blender; see gotchas). The contact sheet `shots/blender-cipher-sheet.png` is stitched from the rendered frames with PIL (system python + Pillow); `--sheet NAME` only prints the file list to stitch.

### Verify a new model (all of it)

1. tsc and build pass (above).
2. `npm test`: no FAIL — proves gameplay did not change.
3. Local Wrangler + `apitest`, `lobbytest`, `cipheronline`, `bfonline` — proves online rooms still work.
4. Cycles renders (front, back, three-quarter, close-up, plus posed idle/attack/KO, side by side with the sheet). Look at them yourself.
5. In the game: pick the fighter on the select screen, take a fight shot (P1 and P2), an Awakening shot and one live fight frame at 1280×720; confirm the new model shows (rig materials carry the new names), that P2 recolours, and that the fallback still works if the GLB is missing. Do not stop at the first pass.

## Known gotchas (all hit in this repo)

- **Blender exits 0 even when the script crashed.** Always grep the log for `Traceback`; an exit code of 0 proves nothing.
- **Blender's glTF export re-derives joint frames.** See step 4 above. Symptom: the model sits in or near its rest pose / limbs stick out while the clip supposedly plays.
- **Blender's import of `clips.glb` (animation-only GLB) poses an armature wrongly.** That is why `cipher_render.py` evaluates the clip channels itself.
- **Donor Quaternius outfit meshes are garbled when imported into Blender.** The meshes inside `blastforge.glb` come in with broken skinning and duplicate `.001` names, and render garbled even on their own. Do not try to reuse them as a base; use the donor only for the 65-bone skeleton and its normal maps and build new geometry in bmesh with explicit weights.
- **Windows build tools:** the owner's Windows machine has no C/C++ compiler for `node-gyp` (reported in earlier rounds, not re-verified here). Avoid adding native npm dependencies; the current lockfile installs prebuilt binaries fine.
- **`scripts/assets/build_fighters.mjs` and `build_assets.mjs` need `sharp`**, which is not in `package.json`, and source packs that are not committed. They are history, not part of the normal loop.
- **The Vite dev server does not run the Worker.** `/api/*` only answers under `wrangler dev` or on the deployed site.
- **Local Wrangler date limit:** `wrangler.local.toml` must keep `compatibility_date = "2026-10-13"`; a newer date (like the deploy manifest's `2026-12-16`) makes the local workerd refuse to start.
- **Stale preview + live database:** the preview site at `leak-zpmxpz-preview.freebuff.site` is old (last deployed 2026-12-30, before CIPHER). Production is the only current site. Do not point the test scripts at production.
- **The live site only changes after a deploy.** Pushing to GitHub does not deploy. After a deploy, check the live site yourself: fresh load, client bundle hash in `index.html`, `cipher.glb` HTTP 200, `/api/health`.
- **Software-rendered cloud browsers are slow** at large canvas sizes. Do interaction and sim at the default small viewport, pause the sim, then size the viewport to 1280×720 for the screenshot.
- **README.md is the dev log**, and some older entries describe states that later changed (for example the Architecture paragraph still says CIPHER reuses the Blastforge body mesh — the current code and the "Blender model pipeline" section at the end of README are right). Trust the code and this file over old README prose.

## Where things stand

- Six fighters. The 2026-12-31 overhaul is on `main` (see the top of `docs/AI-HANDOFF.md`); the four-fighter build is live until the next deploy at https://leak.freebuff.site (production, owner-approved deploys only).
- CIPHER is complete end to end, including his own Blender-built model and palette.
- Open work (mobile pass, admin accounts, remaining fighters in Blender, the owner's "run and name changes") is listed in [`docs/AI-HANDOFF.md`](docs/AI-HANDOFF.md).
