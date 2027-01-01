// LEAK — authoritative rooftop referee. A Cloudflare Worker backed by D1.
// The shared deterministic simulation (src/sim.ts) steps on the server against a wall-clock
// budget; both clients only send input masks and render snapshots. Server code decides every hit.
import {
  createMatch, stepMatch, hydrateState, MatchState, SimEvent,
  IN_BLOCK, IN_LEFT, IN_RIGHT, IN_LIGHT, IN_HEAVY, IN_DASH, IN_AWAKEN, IN_BREAK, IN_JUMP, IN_AIR_DASH,
} from '../src/sim';
import { type CharId, ownerOnly, ROSTER } from '../src/game/moves';
import { cleanLook } from '../src/game/looks';
import { boostAfter, boostBefore, type Boost } from '../src/game/boost';
import { endlessCount, endlessJoin, endlessLeave, endlessSchema, endlessSync } from './endless';
import { account, adminSchema, ban, banned, visitor, whoIs } from './admin';

interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results?: T[] }>;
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
  /** how each side has dressed their fighter */
  looks?: [string, string];
}

let schemaReady = false;
async function ensureSchema(env: Env) {
  if (schemaReady) return;
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)',
  ).run();
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS lobbies (code TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)',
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
const cleanChar = (v: unknown, fallback: CharId): CharId => { const n = v === null || v === '' ? NaN : Number(v); return ROSTER.includes(n as CharId) && !ownerOnly(n) ? n as CharId : fallback; };
/** SHIP KING and WOCKEE only for a signed-in owner; anybody else asking for them gets the fallback. */
const pickChar = async (env: Env, body: Record<string, unknown>, fallback: CharId): Promise<CharId> => (ownerOnly(Number(body.char)) && (await whoIs(env, body.admin))?.role === 'owner' ? Number(body.char) as CharId : cleanChar(body.char, fallback));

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
    joined: room.joined, looks: room.looks,
    held: room.held,
    events: room.events.filter((e) => e.n > since).map((e) => ({ n: e.n, ev: e.ev })),
    serverTime: Date.now(),
    side,
  };
}

async function loadRow(env: Env, code: string): Promise<{ room: RoomData; version: number } | null> {
  const row = await env.DB.prepare('SELECT data, version FROM rooms WHERE code = ?').bind(code).first<{ data: string; version: number }>();
  if (!row) return null;
  try { const room = JSON.parse(row.data) as RoomData; hydrateState(room.sim); return { room, version: row.version }; } catch { return null; }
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
  const hostChar = await pickChar(env, body, 0);
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = randomCode();
    const room: RoomData = {
      sim: createMatch(hostChar, 1, (now ^ Math.floor(Math.random() * 0x7fffffff)) | 1),
      held: [0, 0], heldUntil: [0, 0], press: [0, 0],
      tokens: [newToken(), ''], joined: [true, false],
      events: [], seq: 0, lastWall: now, createdAt: now, chars: [hostChar, 1], looks: [cleanLook(body.look), cleanLook('')],
    };
    try {
      await env.DB.prepare('INSERT INTO rooms (code, data, version, updated_at) VALUES (?, ?, 0, ?)')
        .bind(code, JSON.stringify(room), now).run();
    } catch { continue; }
    // opportunistic cleanup of stale rooms
    if (Math.random() < 0.05) {
      env.DB.prepare('DELETE FROM rooms WHERE updated_at < ?').bind(now - ROOM_TTL_MS).run().catch(() => {});
    }
    return json({ ok: true, code, side: 0, token: room.tokens[0], state: room.sim, joined: room.joined, looks: room.looks, events: [], serverTime: now });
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
    const hostChar = room.chars?.[0] ?? 0;
    const joinChar = await pickChar(env, body, 1);
    room.chars = [hostChar, joinChar]; room.looks = [cleanLook(room.looks?.[0]), cleanLook(body.look)];
    room.events = []; room.seq = 0; room.sim = createMatch(hostChar, joinChar, room.sim.rng || 1);
    if (await saveRow(env, code, room, version)) {
      return json({ ok: true, code, side: 1, token, state: room.sim, joined: room.joined, looks: room.looks, events: [], serverTime: now });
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

// ---------- public free-roam lobby (shared plaza over the same D1 referee) ----------
// One public row holds every connected player's plaza pose plus at most one live duel.
// The duel is a normal createMatch/stepMatch simulation stepped on the server, so a lobby
// duel uses exactly the same rules as 1v1 rooms and keeps room codes untouched.
const LOBBY_CODE = 'CITY';
const LOBBY_IDLE_TTL = 20000;
const LOBBY_DUEL_TTL = 6500;
const LOBBY_END_LINGER = 4200;
const LOBBY_NAMES = ['NYX', 'VOLT', 'KESTREL', 'BRIM', 'MOTH', 'RUNE', 'SPARKS', 'DUSK', 'ONYX', 'PIXEL', 'TALON', 'WISP', 'ECHO', 'GALE', 'VEX', 'JINX', 'ASH', 'KITE'];
const LOBBY_EMOTES = new Set(['wave', 'taunt', 'sit', 'cheer']);

interface LobbyPlayerRec {
  id: string; token: string; name: string; char: CharId; look?: string;
  x: number; z: number; yaw: number;
  emote: string | null; emoteT: number;
  lastSeen: number; duelSide: 0 | 1 | null;
  /** salted hash of where they connect from, for kicks and bans; never sent to anyone */
  ip?: string; admin?: Boost & { user: string }; warp?: { n: number; x: number; z: number };
}
interface LobbyDuelRec {
  a: string; b: string; sim: MatchState;
  held: [number, number]; heldUntil: [number, number]; press: [number, number];
  events: StoredEvent[]; seq: number; lastWall: number; endedAt: number | null;
}
interface LobbyData { nextId: number; players: LobbyPlayerRec[]; duel: LobbyDuelRec | null; updated: number; notice?: { n: number; text: string }; rain?: 'on' | 'off'; }

const round3 = (v: number) => Math.round(v * 1000) / 1000;
const cleanNum = (v: unknown, lo: number, hi: number, fallback: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback; };

async function loadLobby(env: Env): Promise<{ lobby: LobbyData; version: number }> {
  const row = await env.DB.prepare('SELECT data, version FROM lobbies WHERE code = ?').bind(LOBBY_CODE).first<{ data: string; version: number }>();
  if (row) { try { const lobby = JSON.parse(row.data) as LobbyData; if (lobby.duel) hydrateState(lobby.duel.sim); return { lobby, version: row.version }; } catch { /* recreate below */ } }
  const fresh: LobbyData = { nextId: 1, players: [], duel: null, updated: Date.now() };
  await env.DB.prepare('INSERT OR IGNORE INTO lobbies (code, data, version, updated_at) VALUES (?, ?, 0, ?)').bind(LOBBY_CODE, JSON.stringify(fresh), Date.now()).run();
  const again = await env.DB.prepare('SELECT data, version FROM lobbies WHERE code = ?').bind(LOBBY_CODE).first<{ data: string; version: number }>();
  if (again) { try { return { lobby: JSON.parse(again.data) as LobbyData, version: again.version }; } catch { /* fall through */ } }
  return { lobby: fresh, version: 0 };
}

async function saveLobby(env: Env, lobby: LobbyData, expectedVersion: number): Promise<boolean> {
  const res = await env.DB.prepare('UPDATE lobbies SET data = ?, version = version + 1, updated_at = ? WHERE code = ? AND version = ?')
    .bind(JSON.stringify(lobby), Date.now(), LOBBY_CODE, expectedVersion).run();
  return (res.meta?.changes ?? 0) > 0;
}

function lobbyAuth(lobby: LobbyData, idRaw: unknown, tokenRaw: unknown): LobbyPlayerRec | null {
  const id = String(idRaw ?? '');
  const token = String(tokenRaw ?? '');
  if (!id || token.length < 10) return null;
  const p = lobby.players.find((q) => q.id === id);
  return p && p.token === token ? p : null;
}

function forfeitLobbyDuel(lobby: LobbyData, quitterId: string, now: number): boolean {
  const d = lobby.duel;
  if (!d || d.sim.phase === 'matchOver') return false;
  const quitterSide: 0 | 1 | null = d.a === quitterId ? 0 : d.b === quitterId ? 1 : null;
  if (quitterSide === null) return false;
  const winner: 0 | 1 = quitterSide === 0 ? 1 : 0;
  d.sim.phase = 'matchOver'; d.sim.winner = winner; d.sim.hitstop = 0;
  d.events.push({ t: d.sim.tick, n: ++d.seq, ev: { type: 'round_end', winner, matchWon: true, timeout: false } });
  d.endedAt = now; d.held = [0, 0]; d.press = [0, 0]; d.lastWall = now;
  return true;
}

function pruneLobby(lobby: LobbyData, now: number, keepId: string | null): boolean {
  let dirty = false;
  for (let i = lobby.players.length - 1; i >= 0; i--) {
    const p = lobby.players[i];
    if (p.id === keepId) continue;
    // fighters waiting on a finished duel's result are not timed out; the linger cleanup clears them
    if (lobby.duel && lobby.duel.sim.phase === 'matchOver' && (lobby.duel.a === p.id || lobby.duel.b === p.id)) continue;
    const ttl = p.duelSide !== null ? LOBBY_DUEL_TTL : LOBBY_IDLE_TTL;
    if (now - p.lastSeen > ttl) {
      if (forfeitLobbyDuel(lobby, p.id, now)) dirty = true;
      lobby.players.splice(i, 1); dirty = true;
    }
  }
  // once a finished duel has lingered long enough for both clients to see the result, clear it
  const d = lobby.duel;
  if (d && d.sim.phase === 'matchOver' && d.endedAt !== null && now - d.endedAt > LOBBY_END_LINGER) {
    const a = lobby.players.find((p) => p.id === d.a), b = lobby.players.find((p) => p.id === d.b);
    if (a) { a.duelSide = null; a.emote = null; a.emoteT = 0; a.x = -1.8; a.z = 2.4; a.yaw = 0.7; }
    if (b) { b.duelSide = null; b.emote = null; b.emoteT = 0; b.x = 1.8; b.z = 2.4; b.yaw = -2.4; }
    lobby.duel = null; dirty = true;
  }
  return dirty;
}

function advanceLobbyDuel(lobby: LobbyData, now: number): number {
  const d = lobby.duel;
  if (!d || d.sim.phase === 'matchOver') { if (d) d.lastWall = now; return 0; }
  for (let i = 0; i < 2; i++) if (d.heldUntil[i] && now > d.heldUntil[i]) { d.held[i] = 0; d.heldUntil[i] = 0; }
  let steps = Math.floor((now - d.lastWall) / STEP_MS);
  if (steps <= 0) return 0;
  if (steps > 24) { d.lastWall = now - 24 * STEP_MS; steps = 24; }
  d.lastWall += steps * STEP_MS;
  let done = 0;
  for (let s = 0; s < steps; s++) {
    const masks: [number, number] = [d.held[0] | d.press[0], d.held[1] | d.press[1]];
    const boosts = ([d.a, d.b] as const).map((id) => lobby.players.find((p) => p.id === id)?.admin), was = boosts.map((b, i) => (b ? boostBefore(d.sim, i as 0 | 1, b) : 0));
    const evs = stepMatch(d.sim, masks); boosts.forEach((b, i) => { if (b) boostAfter(d.sim, i as 0 | 1, b, was[i]); });
    d.press[0] = 0; d.press[1] = 0;
    for (const ev of evs) d.events.push({ t: d.sim.tick, n: ++d.seq, ev });
    done++;
    if ((d.sim.phase as string) === 'matchOver') {
      d.held = [0, 0]; d.press = [0, 0]; d.heldUntil = [0, 0]; d.lastWall = now; d.endedAt = now;
      break;
    }
  }
  if (d.events.length > 160) d.events.splice(0, d.events.length - 160);
  return done;
}

function lobbySnapshot(lobby: LobbyData, youId: string, since: number) {
  const d = lobby.duel;
  const mine = !!d && (d.a === youId || d.b === youId);
  return {
    notice: lobby.notice, rain: lobby.rain, warp: lobby.players.find((p) => p.id === youId)?.warp,
    ok: true, you: youId, serverTime: Date.now(),
    players: lobby.players.map((p) => ({
      id: p.id, name: p.name, char: p.char, look: p.look, x: round3(p.x), z: round3(p.z), yaw: round3(p.yaw),
      emote: p.duelSide !== null ? null : p.emote, emoteT: p.duelSide !== null ? 0 : Math.round(p.emoteT * 100) / 100,
      duel: p.duelSide, admin: !!p.admin,
    })),
    duel: d ? {
      a: d.a, b: d.b, sim: d.sim, seq: d.seq, endedAt: d.endedAt,
      events: mine ? d.events.filter((e) => e.n > since).map((e) => ({ n: e.n, ev: e.ev })) : [],
    } : null,
  };
}

async function lobbyJoin(env: Env, body: Record<string, unknown>, ip: string): Promise<Response> {
  const now = Date.now();
  for (let attempt = 0; attempt < 8; attempt++) {
    const who = await pickChar(env, body, 0), { lobby, version } = await loadLobby(env);
    pruneLobby(lobby, now, null);
    // drop long-idle players first so the name pool and cap stay fresh
    if (lobby.players.length >= 24) return json({ ok: false, error: 'Lobby is full. Try again.' }, 503);
    const id = 'p' + (lobby.nextId++);
    const used = new Set(lobby.players.map((p) => p.name));
    let name = LOBBY_NAMES[Math.floor(Math.random() * LOBBY_NAMES.length)];
    for (let i = 0; i < 20 && used.has(name); i++) name = LOBBY_NAMES[Math.floor(Math.random() * LOBBY_NAMES.length)];
    if (used.has(name)) name = name + Math.floor(Math.random() * 90 + 10);
    const p: LobbyPlayerRec = {
      id, token: newToken(), name, char: who, look: cleanLook(body.look),
      x: -1.6 + Math.random() * 3.2, z: 8.4 + Math.random() * 2.2, yaw: Math.PI,
      emote: null, emoteT: 0, lastSeen: now, duelSide: null, ip,
    };
    lobby.players.push(p); lobby.updated = now;
    if (await saveLobby(env, lobby, version)) {
      return json({ ok: true, id, token: p.token, name, char: p.char, state: lobbySnapshot(lobby, id, 0) });
    }
  }
  return json({ ok: false, error: 'Lobby is busy. Try again.' }, 503);
}

async function lobbyState(env: Env, body: Record<string, unknown>): Promise<Response> {
  const now = Date.now();
  const since = Math.max(0, Math.floor(Number(body.since) || 0));
  for (let attempt = 0; attempt < 8; attempt++) {
    const { lobby, version } = await loadLobby(env);
    const me = lobbyAuth(lobby, body.id, body.token);
    if (!me) return json({ ok: false, error: 'Not in the lobby.' }, 403);
    let dirty = pruneLobby(lobby, now, me.id);
    // heartbeat: only write presence every ~1.2s when nothing else changed
    if (now - me.lastSeen > 1200) { me.lastSeen = now; dirty = true; }
    const nx = cleanNum(body.x, -75, 75, me.x), nz = cleanNum(body.z, -72, 72, me.z);
    const ny = cleanNum(body.yaw, -10, 10, me.yaw);
    if (me.duelSide !== null) {
      // in a duel: the client sends its fight input mask instead of a plaza pose
      const d = lobby.duel;
      if (d && d.sim.phase !== 'matchOver') {
        const side = me.duelSide;
        const mask = cleanMask(body.mask);
        const held = mask & HELD_BITS, press = mask & PRESS_BITS;
        if (d.held[side] !== held) { d.held[side] = held; dirty = true; }
        d.heldUntil[side] = held ? now + 320 : 0;
        if (press) { d.press[side] |= press; dirty = true; }
        if (advanceLobbyDuel(lobby, now) > 0) dirty = true;
      }
      me.lastSeen = now;
    } else {
      if (me.warp && Number(body.warp) !== me.warp.n) { me.x = me.warp.x; me.z = me.warp.z; } // moved by an admin; wait until their game has caught up
      else if (Math.abs(nx - me.x) > 0.012 || Math.abs(nz - me.z) > 0.012 || Math.abs(ny - me.yaw) > 0.04) { me.x = nx; me.z = nz; me.yaw = ny; dirty = true; }
      const em = body.emote === null ? null : typeof body.emote === 'string' && LOBBY_EMOTES.has(body.emote) ? body.emote : undefined;
      if (em !== undefined) {
        const et = em === null ? 0 : cleanNum(body.emoteT, 0, 6, 0);
        if (me.emote !== em || Math.abs(me.emoteT - et) > 0.2) { me.emote = em; me.emoteT = et; dirty = true; }
      }
      // challenge: start a server-authoritative duel with another nearby fighter
      const targetId = typeof body.challenge === 'string' ? body.challenge : '';
      if (targetId && !lobby.duel) {
        const target = lobby.players.find((p) => p.id === targetId && p.id !== me.id && p.duelSide === null);
        if (target && Math.hypot(target.x - me.x, target.z - me.z) <= 3.6) {
          const d: LobbyDuelRec = {
            a: me.id, b: target.id, sim: createMatch(me.char, target.char, (now ^ Math.floor(Math.random() * 0x7fffffff)) | 1),
            held: [0, 0], heldUntil: [0, 0], press: [0, 0], events: [], seq: 0, lastWall: now, endedAt: null,
          };
          me.duelSide = 0; target.duelSide = 1; me.emote = null; target.emote = null; target.emoteT = 0;
          lobby.duel = d; dirty = true;
        }
      }
      if (advanceLobbyDuel(lobby, now) > 0) dirty = true;
    }
    if (dirty) lobby.updated = now;
    if (dirty && !(await saveLobby(env, lobby, version))) continue;
    return json(lobbySnapshot(lobby, me.id, since));
  }
  return json({ ok: false, error: 'Lobby is busy. Try again.' }, 503);
}

async function lobbySync(env: Env, request: Request, url: URL): Promise<Response> {
  const now = Date.now();
  const since = Math.max(0, Math.floor(Number(url.searchParams.get('since')) || 0));
  for (let attempt = 0; attempt < 8; attempt++) {
    const { lobby, version } = await loadLobby(env);
    const me = lobbyAuth(lobby, url.searchParams.get('id'), url.searchParams.get('token'));
    if (!me) return json({ ok: false, error: 'Not in the lobby.' }, 403);
    let dirty = pruneLobby(lobby, now, me.id);
    if (now - me.lastSeen > 1200) { me.lastSeen = now; dirty = true; }
    if (advanceLobbyDuel(lobby, now) > 0) dirty = true;
    if (dirty && !(await saveLobby(env, lobby, version))) continue;
    return json(lobbySnapshot(lobby, me.id, since));
  }
  return json({ ok: false, error: 'Lobby is busy. Try again.' }, 503);
}

async function lobbyLeave(env: Env, body: Record<string, unknown>): Promise<Response> {
  const now = Date.now();
  for (let attempt = 0; attempt < 8; attempt++) {
    const { lobby, version } = await loadLobby(env);
    const me = lobbyAuth(lobby, body.id, body.token);
    if (!me) return json({ ok: true });
    pruneLobby(lobby, now, me.id);
    forfeitLobbyDuel(lobby, me.id, now);
    lobby.players = lobby.players.filter((p) => p.id !== me.id);
    lobby.updated = now;
    if (await saveLobby(env, lobby, version)) return json({ ok: true });
  }
  return json({ ok: false, error: 'Lobby is busy. Try again.' }, 503);
}

/** Things only a signed-in admin may do to the public plaza and to private rooms. */
async function adminAct(env: Env, act: string, body: Record<string, unknown>): Promise<Response> {
  const user = await whoIs(env, body.token); if (!user) return json({ ok: false, error: 'Sign in again.' }, 401);
  if (act === 'bans') { if (body.lift) await env.DB.prepare('DELETE FROM bans WHERE ip = ?').bind(String(body.lift)).run(); const b = await env.DB.prepare('SELECT ip, name, until FROM bans WHERE until > ? ORDER BY until DESC LIMIT 50').bind(Date.now()).all(); return json({ ok: true, bans: b.results ?? [] }); }
  if (act === 'rooms') { const code = cleanCode(body.close); if (body.close === '*') await env.DB.prepare('DELETE FROM rooms').bind().run(); else if (code) await env.DB.prepare('DELETE FROM rooms WHERE code = ?').bind(code).run(); const q = await env.DB.prepare('SELECT code, updated_at AS at FROM rooms WHERE updated_at > ? ORDER BY updated_at DESC LIMIT 30').bind(Date.now() - 6e5).all(); return json({ ok: true, rooms: q.results ?? [] }); }
  for (let attempt = 0; attempt < 8; attempt++) {
    const { lobby, version } = await loadLobby(env), now = Date.now(), target = lobby.players.find((p) => p.id === String(body.id ?? '')); let lost: LobbyPlayerRec | null = null;
    if (act === 'link') { const me = lobbyAuth(lobby, body.id, body.seat); if (!me) return json({ ok: false, error: 'Not in the lobby.' }, 403); me.admin = body.off ? undefined : { user: user.user, god: !!body.god, power: !!body.power, nocd: !!body.nocd }; }
    else if (act === 'say') { const text = String(body.text ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 120); if (!text) return json({ ok: false, error: 'Type a message first.' }, 400); lobby.notice = { n: (lobby.notice?.n ?? 0) + 1, text }; }
    else if (act === 'weather') lobby.rain = body.rain === 'on' || body.rain === 'off' ? body.rain : undefined;
    else if (act === 'stop') { const d = lobby.duel; if (d) forfeitLobbyDuel(lobby, d.b, now); }
    else if (!target) return json({ ok: false, error: 'They already left.' }, 404);
    else if (act === 'bring') { if (target.duelSide !== null) return json({ ok: false, error: 'They are in a fight.' }, 409); const x = cleanNum(body.x, -75, 75, 0), z = cleanNum(body.z, -72, 72, 10); target.warp = { n: (target.warp?.n ?? 0) + 1, x, z }; target.x = x; target.z = z; }
    else if (act === 'kick' || act === 'ban') {
      if (target.admin) return json({ ok: false, error: 'You cannot remove another admin.' }, 403);
      forfeitLobbyDuel(lobby, target.id, now); lobby.players = lobby.players.filter((p) => p !== target); lost = target;
    } else return json({ ok: false, error: 'Not found.' }, 404);
    lobby.updated = now; if (!(await saveLobby(env, lobby, version))) continue;
    if (lost?.ip) await ban(env, lost.ip, lost.name, act === 'ban' ? 60 * 24 * 3650 : 5);
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Lobby is busy. Try again.' }, 503);
}
async function admin(env: Env, act: string, body: Record<string, unknown>, ip: string): Promise<Response> {
  const a = await account(env, act, body, ip); if (!a) return adminAct(env, act, body);
  if (a.data.removed) for (let k = 0; k < 8; k++) { const { lobby, version } = await loadLobby(env); let hit = false; for (const p of lobby.players) if (p.admin?.user === a.data.removed) { p.admin = undefined; hit = true; } if (!hit || (await saveLobby(env, lobby, version))) break; }
  return json(a.data, a.status);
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
        await ensureSchema(env); await adminSchema(env); if (url.pathname.startsWith('/api/endless')) await endlessSchema(env);
        if (url.pathname.startsWith('/api/admin/') && request.method === 'POST') return admin(env, url.pathname.slice(11), await readJson(request), await visitor(request));
        const joins = ['/api/rooms/create', '/api/rooms/join', '/api/lobby/join', '/api/endless/join'].includes(url.pathname), ip = joins ? await visitor(request) : '';
        if (joins) { const why = await banned(env, ip); if (why) return json({ ok: false, error: why }, 403); }
        if (url.pathname === '/api/rooms/create' && request.method === 'POST') return createRoom(env, await readJson(request));
        if (url.pathname === '/api/rooms/join' && request.method === 'POST') return joinRoom(env, await readJson(request));
        if (url.pathname === '/api/rooms/sync' && request.method === 'GET') return syncRoom(env, request, url);
        if (url.pathname === '/api/rooms/input' && request.method === 'POST') return inputRoom(env, await readJson(request));
        if (url.pathname === '/api/lobby/join' && request.method === 'POST') return lobbyJoin(env, await readJson(request), ip);
        if (url.pathname === '/api/lobby/state' && request.method === 'POST') return lobbyState(env, await readJson(request));
        if (url.pathname === '/api/lobby/leave' && request.method === 'POST') return lobbyLeave(env, await readJson(request));
        if (url.pathname === '/api/lobby/sync' && request.method === 'GET') return lobbySync(env, request, url);
        if (url.pathname.startsWith('/api/endless/')) {
          const act = url.pathname.slice(13), post = request.method === 'POST', o = act === 'count' && !post ? await endlessCount(env) : !post ? null : act === 'join' ? await endlessJoin(env, await readJson(request), ip) : act === 'sync' ? await endlessSync(env, await readJson(request)) : act === 'leave' ? await endlessLeave(env, await readJson(request)) : null;
          if (o) return json(o.data, o.status ?? 200);
        }
        if (url.pathname === '/api/health') return json({ ok: true, game: 'LEAK', referee: 'D1', time: Date.now() });
        return json({ ok: false, error: 'Not found.' }, 404);
      } catch (err) {
        return json({ ok: false, error: 'Referee error.', detail: String((err as Error)?.message ?? err).slice(0, 160) }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
