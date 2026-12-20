// Online 1v1 client: room codes, server-authoritative referee polling, input upload and
// client-side prediction (own inputs are replayed on each snapshot; the referee still decides every hit).
import {
  MatchState, SimEvent, cloneState, stepMatch, TICK,
  IN_LEFT, IN_RIGHT, IN_BLOCK, IN_LIGHT, IN_HEAVY, IN_DASH, IN_AWAKEN, IN_BREAK, IN_JUMP, IN_AIR_DASH,
} from './sim';
import { CHAR_NAMES } from './game/moves';
import type { InputManager } from './input';
import type { UI } from './ui';

const HELD_BITS = IN_LEFT | IN_RIGHT | IN_BLOCK;
const PRESS_BITS = IN_LIGHT | IN_HEAVY | IN_DASH | IN_AWAKEN | IN_BREAK | IN_JUMP | IN_AIR_DASH;
const MAX_LEAD = 7;

export interface OnlineHooks {
  open?: () => void;
  create?: (char?: number) => void;
  join?: (code: string, char?: number) => void;
  cancel?: () => void;
  masks?: () => [number, number];
  info?: () => { ping: number; status: string };
  side?: () => number;
  step?: (dt: number, now: number) => { state: MatchState; events: SimEvent[] } | null;
}
export interface OnlineDeps { ui: UI; input: InputManager; onEnterMatch: () => void; }

interface RoomRef { code: string; side: 0 | 1; token: string; }
interface SnapRes {
  ok: boolean; error?: string;
  state?: MatchState; joined?: [boolean, boolean]; held?: [number, number];
  events?: { n: number; ev: SimEvent }[];
  side?: number;
}

let deps: OnlineDeps | null = null;
let gen = 0;
let room: RoomRef | null = null;
let inMatch = false;
let pollTimer = 0;
let pollBusy = false;
let ping = 24;
let lastSeq = 0;

let latest: MatchState | null = null;
let latestHeld: [number, number] = [0, 0];
let snapDirty = false;
let pred: MatchState | null = null;
let predAcc = 0;
let pendingEvents: SimEvent[] = [];
const hist = new Map<number, number>();

let localHeld = 0;
let localPress = 0;
let pressSendDirty = false;
let sentHeld = 0;
let lastSendAt = 0;
let sendInFlight = false;
let reportedOver = false;

const nowMs = () => performance.now();

function clearTimers() {
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = 0; }
}

function resetState() {
  gen++;
  clearTimers();
  room = null; inMatch = false; pollBusy = false; sendInFlight = false; reportedOver = false;
  lastSeq = 0; latest = null; latestHeld = [0, 0]; snapDirty = false; pred = null; predAcc = 0; pendingEvents = []; hist.clear();
  localHeld = 0; localPress = 0; pressSendDirty = false; sentHeld = 0; lastSendAt = 0;
}

function schedulePoll(g: number, delay: number) {
  clearTimers();
  pollTimer = window.setTimeout(() => { void pollOnce(g); }, delay);
}

async function postJson(path: string, body: unknown): Promise<SnapRes> {
  const res = await fetch(path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  });
  try { return await res.json() as SnapRes; } catch { return { ok: false, error: 'Bad server reply.' }; }
}

function consume(data: SnapRes) {
  if (data.held) latestHeld = data.held;
  if (data.state && (!latest || data.state.tick >= latest.tick)) {
    latest = data.state;
    if (pred === null) { pred = cloneState(latest); predAcc = 0; snapDirty = false; } else { snapDirty = true; }
  }
  if (data.events && data.events.length) {
    for (const e of data.events) {
      if (e.n > lastSeq) { lastSeq = e.n; pendingEvents.push(e.ev); }
    }
  }
}

function updateWaitingStatus() {
  deps?.ui.setOnlineStatus(room ? 'ROOM OPEN · SHARE THE CODE WITH A FRIEND' : 'CONNECTING…', room ? 'ok' : '', room ? room.code : undefined);
}

async function pollOnce(g: number): Promise<void> {
  if (g !== gen || !room) return;
  if (pollBusy) { schedulePoll(g, 40); return; }
  pollBusy = true;
  const ref = room;
  const t0 = nowMs();
  try {
    const res = await fetch(`/api/rooms/sync?code=${encodeURIComponent(ref.code)}&side=${ref.side}&token=${encodeURIComponent(ref.token)}&since=${lastSeq}`, { cache: 'no-store' });
    let data: SnapRes;
    try { data = await res.json() as SnapRes; } catch { data = { ok: false, error: 'Bad server reply.' }; }
    if (g !== gen) return;
    if (!data.ok) {
      deps?.ui.setOnlineStatus(data.error || 'Connection lost.', 'err');
      deps?.ui.toast('ONLINE: ' + (data.error || 'CONNECTION LOST'), 'breaker', 1600);
      if (!inMatch) resetPanel(g);
      return;
    }
    ping = ping * 0.72 + Math.min(600, nowMs() - t0) * 0.28;
    consume(data);
    if (!inMatch) {
      if (data.joined && data.joined[1]) beginMatch(g);
      else { updateWaitingStatus(); if (g === gen) schedulePoll(g, 360); return; }
    }
  } catch {
    if (g !== gen) return;
    ping = Math.min(999, ping + 25);
    if (!inMatch) deps?.ui.setOnlineStatus('Waiting for network…', '');
  } finally {
    pollBusy = false;
  }
  if (g === gen && inMatch && latest?.phase !== 'matchOver') schedulePoll(g, 85);
}

function resetPanel(g: number) {
  if (g !== gen) return;
  clearTimers();
  room = null; inMatch = false;
  deps?.ui.setOnlineStatus('Create a room or enter a code to connect.', '');
  deps?.ui.resetOnlineForm();
}

function beginMatch(g: number) {
  if (g !== gen || !room) return;
  if (inMatch) return;
  inMatch = true;
  lastSeq = 0; pendingEvents = []; hist.clear(); snapDirty = true;
  if (latest) { pred = cloneState(latest); predAcc = 0; } else { pred = null; }
  deps?.ui.closeOnlinePanel();
  deps?.onEnterMatch();
  const myChar = latest ? latest.f[room.side].char : room.side;
  deps?.ui.toast(`ONLINE · YOU ARE ${CHAR_NAMES[myChar] ?? 'ROOK'}`, 'awaken', 1400);
  if (g === gen) schedulePoll(g, 80);
}

async function apiCreate(char = 0) {
  resetState();
  const g = gen;
  deps?.ui.setOnlineStatus('OPENING ROOM…', '');
  try {
    const data = await postJson('/api/rooms/create', { char });
    if (g !== gen) return;
    const info = data as unknown as { ok?: boolean; error?: string; code?: string; side?: 0 | 1; token?: string };
    if (!data.ok || !info.code || !info.token) { deps?.ui.setOnlineStatus(data.error || 'Could not open a room.', 'err'); return; }
    room = { code: info.code, side: 0, token: info.token };
    consume(data);
    updateWaitingStatus();
    schedulePoll(g, 300);
  } catch {
    if (g === gen) deps?.ui.setOnlineStatus('Network error. Try again.', 'err');
  }
}

async function apiJoin(code: string, char = 1) {
  resetState();
  const g = gen;
  deps?.ui.setOnlineStatus(`JOINING ${code}…`, '');
  try {
    const data = await postJson('/api/rooms/join', { code, char });
    if (g !== gen) return;
    const info = data as unknown as { ok?: boolean; error?: string; code?: string; side?: 0 | 1; token?: string };
    if (!data.ok || !info.code || !info.token) { deps?.ui.setOnlineStatus(data.error || 'Could not join room.', 'err'); return; }
    room = { code: info.code, side: info.side === 1 ? 1 : 0, token: info.token };
    consume(data);
    beginMatch(g);
  } catch {
    if (g === gen) deps?.ui.setOnlineStatus('Network error. Try again.', 'err');
  }
}

function sendInput(g: number, ref: RoomRef, mask: number): boolean {
  if (sendInFlight) return false;
  sendInFlight = true;
  postJson('/api/rooms/input', { code: ref.code, side: ref.side, token: ref.token, mask, since: lastSeq })
    .then((data) => { if (g === gen && data.ok) consume(data); })
    .catch(() => { /* polling recovers */ })
    .finally(() => { sendInFlight = false; });
  return true;
}

function pruneHistory(baseTick: number) {
  if (hist.size < 40) return;
  for (const key of hist.keys()) if (key < baseTick - 24) hist.delete(key);
}

/** Advance prediction one frame, read input, and return the display state + new server events. */
function stepOnline(dt: number): { state: MatchState; events: SimEvent[] } | null {
  if (!room || !inMatch || !deps) return null;
  const g = gen;
  const ref = room;
  // Both online players use the P1 control set (WASD/JKL + touch buttons).
  const raw = deps.input.getMask(0, true);
  const held = raw & HELD_BITS;
  const press = raw & PRESS_BITS;
  localHeld = held;
  if (press) { localPress |= press; pressSendDirty = true; }

  const t = nowMs();
  const finished = latest?.phase === 'matchOver';
  if (!finished && (pressSendDirty || held !== sentHeld || (held !== 0 && t - lastSendAt > 110)) && t - lastSendAt > 28) {
    const maskToSend = held | localPress;
    if (sendInput(g, ref, maskToSend)) { sentHeld = held; pressSendDirty = false; lastSendAt = t; }
  }

  if (!latest || !pred) return null;
  const side = ref.side, opp = 1 - side;

  // Reconcile: take the authoritative snapshot, then replay our local inputs from the snapshot tick up
  // to the tick we had already predicted. If the server is ahead, just adopt its state.
  if (snapDirty) {
    snapDirty = false;
    const oldTick = pred.tick;
    const next = cloneState(latest);
    if (oldTick > next.tick && oldTick - next.tick <= 16 && latest.phase !== 'matchOver') {
      for (let tk = next.tick + 1; tk <= oldTick; tk++) {
        const m = hist.get(tk) ?? 0;
        const masks: [number, number] = [0, 0];
        masks[side] = m;
        masks[opp] = latestHeld[opp] & HELD_BITS;
        stepMatch(next, masks);
      }
    }
    pred = next;
    pruneHistory(latest.tick);
    predAcc = Math.min(predAcc, TICK);
  }

  predAcc += dt;
  let steps = 0;
  while (predAcc >= TICK && steps < 3) {
    if (pred.tick - latest.tick >= MAX_LEAD) { predAcc = TICK * 0.5; break; }
    const usePress = localPress;
    const masks: [number, number] = [0, 0];
    masks[side] = localHeld | usePress;
    masks[opp] = latestHeld[opp] & HELD_BITS;
    hist.set(pred.tick + 1, masks[side]);
    stepMatch(pred, masks);
    if (usePress) localPress &= ~usePress;
    predAcc -= TICK; steps++;
  }

  // Report match over once, then stop polling (the referee stops stepping too).
  if (pred.phase === 'matchOver' && !reportedOver) {
    reportedOver = true;
    clearTimers();
  }
  const evs = pendingEvents;
  pendingEvents = [];
  return { state: pred, events: evs };
}

export function attachOnline(hooks: OnlineHooks, d: OnlineDeps): void {
  deps = d;
  hooks.open = () => { /* panel opened; nothing to do */ };
  hooks.create = (char?: number) => { void apiCreate(char ?? 0); };
  hooks.join = (code: string, char?: number) => { void apiJoin(code, char ?? 1); };
  hooks.cancel = () => { resetState(); };
  hooks.masks = () => [0, 0];
  hooks.info = () => ({ ping: Math.round(ping), status: inMatch ? (latest?.phase === 'matchOver' ? 'DONE' : 'LIVE') : 'WAITING' });
  hooks.side = () => room?.side ?? 0;
  hooks.step = (dt) => stepOnline(dt);
}
