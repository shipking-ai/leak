# Contributing to LEAK

LEAK is a browser 3D fighting game built with TypeScript, three.js, Vite and one Cloudflare Worker with a D1 database (see [`README.md`](README.md) for the full dev log). The rules and line-by-line commands live in [`AGENTS.md`](AGENTS.md) — read it before you change anything. This page is only the short version for people.

## Setup and checks

```bash
npm ci               # install from the lockfile
npm run hooks:install # git config core.hooksPath scripts/git-hooks — install the commit guard once per clone
npm run dev          # http://localhost:3000 (client only; /api/* needs Wrangler)
npx tsc --noEmit     # typecheck (there is no linter)
npm run build        # dist/client + dist/worker/index.js
npx esbuild scripts/simtest.ts --bundle --platform=node --format=esm --outfile=/tmp/simtest.mjs && node /tmp/simtest.mjs
```

Simulation test: 42 `PASS` lines and `CIPHER OK`. Online referee tests run against a local referee:

```bash
npx wrangler dev --config wrangler.local.toml --port 8787 --ip 127.0.0.1 --persist-to /tmp/leak-d1
node scripts/apitest.mjs    http://127.0.0.1:8787
node scripts/lobbytest.mjs  http://127.0.0.1:8787
node scripts/cipheronline.mjs http://127.0.0.1:8787
node scripts/bfonline.mjs   http://127.0.0.1:8787
```

Blender model pipeline (Linux only): `scripts/blender-setup.sh` once, then `scripts/blender/cipher_build.py` and `scripts/blender/cipher_render.py`. Details in `AGENTS.md`.

## Rules in one line each

- Do not push, deploy or merge without the owner's explicit yes.
- Commits are authored and committed as `Ship King <227889443+shipking-ai@users.noreply.github.com>`. This applies to every AI agent, model and tool (Claude, Codex, Copilot, Freebuff and any other): no commit may be authored or committed by an AI name.
- No `Co-Authored-By` or `Generated with` line of any agent on routine work; Claude, Codex, Copilot and every other agent must never add one. The only permitted trailer is `Co-Authored-By: Freebuff <noreply@freebuff.com>`, only on genuinely hard or substantial work.
- Install the commit guard once per clone: `git config core.hooksPath scripts/git-hooks` (`npm run hooks:install`). `npm run check:commits` checks the commits in a range.
- Do not change gameplay, controls, hitboxes, balance, the simulation or UI behaviour unless the task asks for it.
- Free assets only (CC0 or original), with the licence text in `public/assets/licenses/` and a row in `CREDITS.md`.
- Every model load needs a fallback; the loader must always finish and the menu must always open.
- Put screenshots in `shots/` and write only what you actually checked.

## Where to look

- Game code: `src/`, simulation in `src/sim.ts`, fighters in `src/game/`.
- Referee: `server/worker.ts`.
- Assets: `public/assets/`, Blender scripts in `scripts/blender/`, tests in `scripts/`.
- Current state and open tasks: [`docs/AI-HANDOFF.md`](docs/AI-HANDOFF.md).
