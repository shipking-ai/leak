# LEAK — AI handoff

Snapshot: 2026-12-31. Read [`AGENTS.md`](../AGENTS.md) first for rules, layout and commands. This page says what is done, what is live, and what is still open, so a new agent does not need the old chat.

## Where the code and the site stand

| Thing | State |
| --- | --- |
| GitHub `shipking-ai/leak` `main` | `f498531` (pushed 2026-12-31). Local `main` adds this docs commit on top; it is not pushed yet |
| Live site (production) | https://leak.freebuff.site — **live**, deployed 2026-12-31T01:12:46Z from `f498531`. Serves `assets/index-BdS17_eF.js`; `GET /assets/chars/cipher.glb` → 200, 938,296 bytes; `/api/health` ok on D1 |
| Preview site | https://leak-zpmxpz-preview.freebuff.site — **stale**, last deployed 2026-12-30 (UI round `2c31709`, before CIPHER). Do not use it for current checks |
| Freebuff Sites | site ID `ab3b0882-73a1-43dd-90ef-d1898899578a`, production environment is published. Deploy is owner-approved only, and only from Freebuff with the Sites tools after `npm run build` |
| Local-only, not in git | `shots/live-cipher-select.png`, `shots/live-cipher-fight.png` (taken from the live site during the publish round). `.blender/`, `dist/`, `node_modules/` are gitignored |

## What is done (on `main`, in the live build)

- **Four fighters**: ROOK (0), CABLE (1), BLASTFORGE (2), CIPHER (3). `src/game/moves.ts` holds `MOVES[char][move]`, names, stats, tags and descriptions. Each has a sim kit, touch/keyboard controls, AI, online support (room `chars: [p1, p2]`), HUD and FX.
- **CIPHER end to end** (`12ef86d` sim, `d940b10` game/FX/UI, `c48873b` review, `f498531` model):
  - Sim: true light chain 4/5/8 = 17 combo, Rewrite Step teleport heavy, air dive slam, Null Pointer parry, echo shards, SHATTERED CODE Awakening (480 ticks), AI usage. Covered by `scripts/simtest.ts` and `scripts/cipheronline.mjs`.
  - Model: `public/assets/chars/cipher.glb`, built by `scripts/blender/cipher_build.py` from the owner's turnaround sheet: matte black long coat with split tails, lapels and belt, glyph lining inside the tails, cracked glowing side (front, back, tails), smooth mask with crest and no mouth, slit eye + X eye, harness, limbs and boots, four forearm glass blades, two shoulder shard rings. 14,108 triangles, 938,296 bytes, 9 materials named `cp_*`, baked coat atlas (base / emission / normal) + donor normal maps, 65-bone donor skeleton. `scripts/blender/cipher_rebase.py` re-bases the joints onto the donor joint frames so the shared `clips.glb` plays right. `scripts/blender-setup.sh` restores Blender 5.3.1 into the gitignored `.blender/` cache with one command.
  - Game: `characters.ts` loads five GLBs (rook, cable, blastforge, cipher, clips) with `Promise.allSettled` and real byte metering (total 10,825,040 bytes). `applyCipherPalette(model, side)` sets the P1 green / P2 magenta palette by material name. CIPHER gets his own `cipher.glb`; Blastforge body reuse and `dressCipher` remain only as the fallback if `cipher.glb` fails. `clips.glb` failure falls back to the old path. Loader and menu always finish.
  - Look verified with Cycles renders (`shots/blender-cipher-sheet.png`, `shots/blender-cipher/`) and in-game shots (`shots/cipher-select.png`, `cipher-p1-fight.png`, `cipher-p2-fight.png`, `cipher-awaken-echoes.png`, `cipher-fight-live.png`).
- **UI restyle and loading screen** (`2c31709`), icon pack (`43ed4f0`), roam lobby (`c3ca452`), night rain-city renderer, four arenas/plaza, public lobby duels, emotes, 17 shared animation clips.
- **Checks at `f498531`**: `npx tsc --noEmit` exit 0; `npm run build` exit 0 (`index-BdS17_eF.js`, 970.61 kB / 271.88 kB gzip); simtest 42 PASS, ends `CIPHER OK`; local Wrangler + D1: `apitest` exit 0, `bfonline` exit 0, `lobbytest` 16 PASS `LOBBYTEST OK`, `cipheronline` 10 PASS `CIPHERONLINE OK`; fallback tested with blocked network requests (cipher blocked → old body path with menu open; clips blocked → old path, error recorded, menu open).

## What is open (owner-listed, no written spec in the repo yet)

Ask the owner for details before starting any of these. None of them exist in the repo today.

1. **Mobile pass.** Today: six touch buttons (LIGHT, HEAVY, DASH, BLOCK, AWAKEN, BREAK) plus the left movement stick; **jump and air-dash are keyboard-only on touch**. Phone evidence that exists: `shots/ui-*-360x640.png`, `ui-*-740x360.png`, `ui-*-768x1024.png`, `ui-*-390x844-notch.png`, older `resp-*` phone shots. What is missing: the owner's list of concrete phone problems (devices, browsers, what feels wrong), and whether touch needs jump / air-dash buttons or a different layout.
2. **Admin accounts.** Nothing exists: there is no login, no user accounts and no auth on the site. Online play uses per-room guest tokens stored in D1 (`server/worker.ts`), and the plaza lobby is open to anyone. Needs the owner: what an admin should be able to do (moderate lobby or rooms, ban by token, read stats?), where they would sign in, and whether third-party sign-in is allowed. Server-side only endpoints are needed; never trust the client.
3. **Remaining fighters in Blender.** Only CIPHER is Blender-built. ROOK, CABLE and BLASTFORGE still use the Quaternius outfit GLBs (`rook.glb` 2,190,936 B, `cable.glb` 2,116,612 B, `blastforge.glb` 1,970,364 B; ~30–34k triangles each) dressed with code-built gear in `src/game/gear.ts` (`dressRook`, `dressCable`, `dressBlastforge`). CIPHER is the quality bar. Needs: the owner's turnaround sheets (they are not in the repo; only CIPHER has renders), then one new GLB per fighter built with the `scripts/blender/` pipeline (own geometry, baked textures, 65-bone donor skeleton, joint rebase, `cp_*`-style material names + palette function, old body + gear kept as fallback). Do one fighter per round with its own renders and in-game shots.
4. **"Run and name changes".** The owner named this as pending work, but there is no detail in the repo or in earlier notes. Confirm with the owner what should change (for example run behaviour or names/titles in the game, HUD, site or assets) before touching anything.

## Good first tasks (small, low risk)

- Commit the two local live screenshots (`shots/live-cipher-select.png`, `shots/live-cipher-fight.png`) after the owner says yes to a push.
- Add a small stitching script for `shots/blender-cipher-sheet.png` (today the frames are stitched by hand with PIL).
- Ask the owner to re-deploy the preview site (it is a month behind production) or leave it as is.
- Get the owner's answers for the four open items above and write them down in this file.

## Working notes for the next agent

- Confirm the live site before and after any deploy: `curl -s https://leak.freebuff.site/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'` must print the hash from your `npm run build`, and `curl -s -o /dev/null -w '%{http_code}' https://leak.freebuff.site/assets/chars/cipher.glb` must print 200.
- Never run `scripts/*online*.mjs` against production; they write to the live D1 database. Use `wrangler.local.toml` on port 8787.
- The in-game debug API `window.__LEAK__` (see `src/main.ts`) drives the select screen, matches, pause, camera and Awakening for screenshots. On a slow software-rendered browser: interact at the default viewport, pause, set state and camera, then resize to 1280×720 for the shot.
- README.md is the dev log (long). Old rounds describe states that changed later; trust the code, `AGENTS.md` and this file.
