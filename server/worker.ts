// LEAK — authoritative rooftop referee. A Cloudflare Worker backed by D1.
// The shared deterministic simulation (src/sim.ts) steps on the server against a wall-clock
// budget; both clients only send input masks and render snapshots. Server code decides every hit.
import {
  createMatch, stepMatch, MatchState, SimEvent,
  IN_BLOCK, IN_LEFT, IN_RIGHT, IN_LIGHT, IN_HEAVY, IN_DASH, IN_AWAKEN, IN_BREAK, IN_JUMP, IN_AIR_DASH,
} from '../src/sim';
import type { CharId } from '../src/game/moves';

interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}
interface D1Database { prepare(sql: string): D1Stmt; }
export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: D1Database;
}

const STEP_MS = 1000 / 60;
const HELD_BITS = IN_LEFT | IN_RIGHT | IN_BLOCK;
const PRESS_BITS = IN_LIGHT | IN_HEAVY | IN_DASH | IN_AWAKEN | IN_BREAK | IN_JUMP | IN_AIR_DASH;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 1000 * 60 * 60 * 6;

interface StoredEvent { t: number; n: number; ev: SimEvent; }
interface RoomData {
  sim: MatchState;
  held: [number, number];
  heldUntil: [number, number];
  press: [number, number];
  tokens: [string, string];
  joined: [boolean, boolean];
  events: StoredEvent[];
  seq: number;
  lastWall: number;
  createdAt: number;
  chars?: [CharId, CharId];
}

let schemaReady = false;
async function ensureSchema(env: Env) {
  if (schemaReady) return;
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)',
  ).run();
  schemaReady = true;
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

function randomCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return s;
}
function newToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
const cleanCode = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const cleanMask = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) & 0x1ff : 0);
const cleanChar = (v: unknown, fallback: CharId): CharId => { const n = Number(v); return n === 0 || n === 1 || n === 2 ? n : fallback; };

function clearExpiredHeld(room: RoomData, now: number) {
  for (let i = 0; i < 2; i++) {
    if (room.heldUntil[i] && now > room.heldUntil[i]) { room.held[i] = 0; room.heldUntil[i] = 0; }
  }
}

function advanceRoom(room: RoomData, now: number): number {
  if (!room.joined[1] || room.sim.phase === 'matchOver') { room.lastWall = now; room.held[0] = room.held[1] = 0; room.press[0] = room.press[1] = 0; return 0; }
  clearExpiredHeld(room, now);
  let steps = Math.floor((now - room.lastWall) / STEP_MS);
  if (steps <= 0) return 0;
  if (steps > 24) {
    // After a long stall, catch up at most 0.4s instead of fast-forwarding the whole match.
    room.lastWall = now - 24 * STEP_MS;
    steps = 24;
  }
  room.lastWall += steps * STEP_MS;
  let done = 0;
  for (let s = 0; s < steps; s++) {
    const masks: [number, number] = [room.held[0] | room.press[0], room.held[1] | room.press[1]];
    const evs = stepMatch(room.sim, masks);
    room.press[0] = 0; room.press[1] = 0;
    for (const ev of evs) room.events.push({ t: room.sim.tick, n: ++room.seq, ev });
    done++;
    if ((room.sim.phase as string) === 'matchOver') {
      room.held[0] = room.held[1] = 0; room.press[0] = room.press[1] = 0; room.lastWall = now;
      break;
    }
  }
  if (room.events.length > 140) room.events.splice(0, room.events.length - 140);
  return done;
}

function snapshot(room: RoomData, side: number, since: number) {
  return {
    ok: true,
    state: room.sim,
    joined: room.joined,
    held: room.held,
    events: room.events.filter((e) => e.n > since).map((e) => ({ n: e.n, ev: e.ev })),
    serverTime: Date.now(),
    side,
  };
}

async function loadRow(env: Env, code: string): Promise<{ room: RoomData; version: number } | null> {
  const row = await env.DB.prepare('SELECT data, version FROM rooms WHERE code = ?').bind(code).first<{ data: string; version: number }>();
  if (!row) return null;
  try { return { room: JSON.parse(row.data) as RoomData, version: row.version }; } catch { return null; }
}

async function saveRow(env: Env, code: string, room: RoomData, expectedVersion: number): Promise<boolean> {
  const res = await env.DB.prepare('UPDATE rooms SET data = ?, version = version + 1, updated_at = ? WHERE code = ? AND version = ?')
    .bind(JSON.stringify(room), Date.now(), code, expectedVersion).run();
  return (res.meta?.changes ?? 0) > 0;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const ct = request.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return {};
    const body = await request.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch { return {}; }
}

// ---------- handlers ----------
async function createRoom(env: Env, body: Record<string, unknown>): Promise<Response> {
  const now = Date.now();
  const hostChar = cleanChar(body.char, 0);
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = randomCode();
    const room: RoomData = {
      sim: createMatch(hostChar, 1, (now ^ Math.floor(Math.random() * 0x7fffffff)) | 1),
      held: [0, 0], heldUntil: [0, 0], press: [0, 0],
      tokens: [newToken(), ''], joined: [true, false],
      events: [], seq: 0, lastWall: now, createdAt: now, chars: [hostChar, 1],
    };
    try {
      await env.DB.prepare('INSERT INTO rooms (code, data, version, updated_at) VALUES (?, ?, 0, ?)')
        .bind(code, JSON.stringify(room), now).run();
    } catch { continue; }
    // opportunistic cleanup of stale rooms
    if (Math.random() < 0.05) {
      env.DB.prepare('DELETE FROM rooms WHERE updated_at < ?').bind(now - ROOM_TTL_MS).run().catch(() => {});
    }
    return json({ ok: true, code, side: 0, token: room.tokens[0], state: room.sim, joined: room.joined, events: [], serverTime: now });
  }
  return json({ ok: false, error: 'Could not open a room. Try again.' }, 503);
}

async function joinRoom(env: Env, body: Record<string, unknown>): Promise<Response> {
  const code = cleanCode(body.code);
  if (code.length < 4) return json({ ok: false, error: 'Enter a valid room code.' }, 400);
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await loadRow(env, code);
    if (!found) return json({ ok: false, error: 'Room not found. Check the code.' }, 404);
    const { room, version } = found;
    if (room.joined[1]) return json({ ok: false, error: 'Room is already full.' }, 409);
    const now = Date.now();
    const token = newToken();
    room.joined[1] = true; room.tokens[1] = token;
    room.lastWall = now; room.held = [0, 0]; room.press = [0, 0]; room.heldUntil = [0, 0];
    const hostChar = cleanChar(room.chars?.[0], 0);
    const joinChar = cleanChar(body.char, 1);
    room.chars = [hostChar, joinChar];
    room.events = []; room.seq = 0; room.sim = createMatch(hostChar, joinChar, room.sim.rng || 1);
    if (await saveRow(env, code, room, version)) {
      return json({ ok: true, code, side: 1, token, state: room.sim, joined: room.joined, events: [], serverTime: now });
    }
  }
  return json({ ok: false, error: 'Room is busy. Try again.' }, 409);
}

function authorize(room: RoomData, sideRaw: unknown, tokenRaw: unknown): sideRaw is 0 | 1 {
  const side = Number(sideRaw);
  const token = String(tokenRaw ?? '');
  return (side === 0 || side === 1) && room.joined[side] && token.length > 10 && room.tokens[side] === token;
}

async function syncRoom(env: Env, request: Request, url: URL): Promise<Response> {
  const code = cleanCode(url.searchParams.get('code'));
  const since = Math.max(0, Math.floor(Number(url.searchParams.get('since')) || 0));
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await loadRow(env, code);
    if (!found) return json({ ok: false, error: 'Room not found.' }, 404);
    const { room, version } = found;
    if (!authorize(room, url.searchParams.get('side'), url.searchParams.get('token'))) {
      return json({ ok: false, error: 'Not in this room.' }, 403);
    }
    const side = Number(url.searchParams.get('side')) as 0 | 1;
    const steps = advanceRoom(room, Date.now());
    if (steps > 0) {
      if (!(await saveRow(env, code, room, version))) continue;
    } else if (room.joined[1] && room.sim.phase !== 'matchOver' && Date.now() - room.lastWall > 500) {
      room.lastWall = Date.now();
    }
    return json(snapshot(room, side, since));
  }
  return json({ ok: false, error: 'Referee busy.' }, 503);
}

async function inputRoom(env: Env, body: Record<string, unknown>): Promise<Response> {
  const code = cleanCode(body.code);
  const since = Math.max(0, Math.floor(Number(body.since) || 0));
  const mask = cleanMask(body.mask);
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await loadRow(env, code);
    if (!found) return json({ ok: false, error: 'Room not found.' }, 404);
    const { room, version } = found;
    if (!authorize(room, body.side, body.token)) return json({ ok: false, error: 'Not in this room.' }, 403);
    const side = Number(body.side) as 0 | 1;
    const now = Date.now();
    const held = mask & HELD_BITS, press = mask & PRESS_BITS;
    room.held[side] = held;
    room.heldUntil[side] = held ? now + 320 : 0;
    if (press) room.press[side] |= press;
    advanceRoom(room, now);
    if (!(await saveRow(env, code, room, version))) continue;
    return json(snapshot(room, side, since));
  }
  return json({ ok: false, error: 'Referee busy.' }, 503);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        if (request.method !== 'GET' && request.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405);
        if (request.method === 'POST') {
          const origin = request.headers.get('origin');
          if (origin && origin !== url.origin) return json({ ok: false, error: 'Cross-origin request blocked.' }, 403);
        }
        await ensureSchema(env);
        if (url.pathname === '/api/rooms/create' && request.method === 'POST') return createRoom(env, await readJson(request));
        if (url.pathname === '/api/rooms/join' && request.method === 'POST') return joinRoom(env, await readJson(request));
        if (url.pathname === '/api/rooms/sync' && request.method === 'GET') return syncRoom(env, request, url);
        if (url.pathname === '/api/rooms/input' && request.method === 'POST') return inputRoom(env, await readJson(request));
        if (url.pathname === '/api/health') return json({ ok: true, game: 'LEAK', referee: 'D1', time: Date.now() });
        return json({ ok: false, error: 'Not found.' }, 404);
      } catch (err) {
        return json({ ok: false, error: 'Referee error.', detail: String((err as Error)?.message ?? err).slice(0, 160) }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
