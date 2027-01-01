// Online 1v1 client: room codes, server-authoritative referee polling, input upload and
// client-side prediction (own inputs are replayed on each snapshot; the referee still decides every hit).
import { unlocks } from './unlocks';
import {
  MatchState, SimEvent, cloneState, stepMatch, TICK,
  IN_LEFT, IN_RIGHT, IN_BLOCK, IN_LIGHT, IN_HEAVY, IN_DASH, IN_AWAKEN, IN_BREAK, IN_JUMP, IN_AIR_DASH,
} from './sim';
import { ownerOnly, CHAR_NAMES } from './game/moves';
import type { CharId } from './game/moves';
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
  lobbyJoin?: (char: number) => Promise<boolean>;
  lobbyLeave?: () => void;
  lobbyLocal?: () => { x: number; z: number; yaw: number; emote: string | null; emoteT: number };
  lobbyInfo?: () => LobbyInfo;
  lobbyChallenge?: (targetId: string) => boolean;
  lobbyDuelStep?: (dt: number) => { state: MatchState; events: SimEvent[] } | null;
  lobbyDebug?: () => unknown;
  /** what the two fighters in a private room are wearing */
  looks?: () => [string | null, string | null];
}
export interface OnlineDeps {
  ui: UI; input: InputManager; onEnterMatch: () => void;
  lobbyLocal?: () => { x: number; z: number; yaw: number; emote: string | null; emoteT: number };
  /** An admin moved us, or sent everyone a message. */
  lobbyWarp?: (x: number, z: number) => void; lobbyNotice?: (text: string) => void;
}

export interface LobbyPlayerInfo { look?: string; admin?: boolean; id: string; name: string; char: CharId; x: number; z: number; yaw: number; emote: string | null; emoteT: number; duel: 0 | 1 | null; }
export interface LobbyDuelInfo {
  mine: boolean; ended: boolean; youAre: 0 | 1; oppId: string; oppName: string; oppChar: CharId; youChar: CharId;
  youSideChar: CharId;
}
export interface LobbyInfo {
  online: boolean; status: 'OFFLINE' | 'LOBBY' | 'DUEL' | 'CONNECTING'; ping: number;
  /** admin weather for everyone in the plaza */
  rain?: 'on' | 'off'; seat: string | null;
  you: string | null; name: string | null; char: CharId; players: LobbyPlayerInfo[]; duel: LobbyDuelInfo | null;
}

interface RoomRef { code: string; side: 0 | 1; token: string; }
interface SnapRes {
  ok: boolean; error?: string;
  state?: MatchState; joined?: [boolean, boolean]; held?: [number, number];
  events?: { n: number; ev: SimEvent }[];
  side?: number; looks?: [string, string];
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

// ---------- public lobby session (free-roam plaza; the same worker referee steps lobby duels) ----------
interface LobbySession { id: string; token: string; name: string; char: CharId; }
interface LobbySnap {
  ok: boolean; error?: string; you?: string;
  players?: LobbyPlayerInfo[];
  notice?: { n: number; text: string }; rain?: 'on' | 'off'; warp?: { n: number; x: number; z: number };
  duel?: { a: string; b: string; sim: MatchState; seq: number; endedAt: number | null; events?: { n: number; ev: SimEvent }[] } | null;
}
interface LobbyDuelPred {
  side: 0 | 1; latest: MatchState | null; pred: MatchState | null; predAcc: number; snapDirty: boolean;
  lastSeq: number; localHeld: number; localPress: number; sendPress: number; pendingPress: number; hist: Map<number, number>;
  oppId: string; oppName: string; oppChar: CharId; youChar: CharId; ended: boolean; reported: boolean; events: SimEvent[];
  sent: number; sentCount: number;
}
let lobGen = 0;
let lobSess: LobbySession | null = null;
let lobPlayers: LobbyPlayerInfo[] = [];
let lobDuelRaw: LobbySnap['duel'] = null;
let lobStatus: LobbyInfo['status'] = 'OFFLINE';
let lobOffline = false;
let lobPing = 40;
let lobBusy = false;
let lobTimer = 0;
let lobFails = 0;
let lobPendingChallenge = '';
let ld: LobbyDuelPred | null = null;
let lobWarp = 0, lobNotice = -1, lobRain: 'on' | 'off' | undefined;

function clearLobbyTimers() { if (lobTimer) { clearTimeout(lobTimer); lobTimer = 0; } }

function resetLobbyLocal() {
  lobGen++;
  clearLobbyTimers();
  lobBusy = false; lobDuelRaw = null; ld = null; lobPendingChallenge = '';
}

function lobbyLocalSnapshot(): LobbyInfo {
  let duel: LobbyDuelInfo | null = null;
  const d = lobDuelRaw;
  if (d && lobSess) {
    const youAre: 0 | 1 = d.a === lobSess.id ? 0 : d.b === lobSess.id ? 1 : 0;
    const mine = d.a === lobSess.id || d.b === lobSess.id;
    const oppId = youAre === 0 ? d.b : d.a;
    const opp = lobPlayers.find((p) => p.id === oppId);
    duel = {
      mine, ended: d.sim.phase === 'matchOver', youAre, oppId,
      oppName: opp?.name ?? 'Rival', oppChar: d.sim.f[1 - youAre].char,
      youChar: d.sim.f[youAre].char, youSideChar: d.sim.f[youAre].char,
    };
  }
  return {
    online: !!lobSess, status: lobOffline ? 'OFFLINE' : lobStatus, ping: Math.round(lobPing),
    rain: lobSess ? lobRain : undefined, seat: lobSess?.token ?? null,
    you: lobSess?.id ?? null, name: lobSess?.name ?? null, char: lobSess?.char ?? 0,
    players: lobPlayers.filter((p) => p.id !== lobSess?.id), duel,
  };
}

function scheduleLobby(delay: number) {
  clearLobbyTimers();
  const g = lobGen;
  lobTimer = window.setTimeout(() => { void lobbyTick(g); }, delay);
}

function lobbyKick() { if (lobSess && !lobBusy) scheduleLobby(0); }

function applyLobbySnapshot(snap: LobbySnap) {
  lobRain = snap.rain; if (snap.warp && snap.warp.n !== lobWarp) { lobWarp = snap.warp.n; deps?.lobbyWarp?.(snap.warp.x, snap.warp.z); }
  const n = snap.notice?.n ?? 0; if (lobNotice >= 0 && n > lobNotice && snap.notice) deps?.lobbyNotice?.(snap.notice.text); lobNotice = n;
  lobPlayers = Array.isArray(snap.players) ? snap.players : [];
  const prev = lobDuelRaw;
  const next = snap.duel ?? null;
  lobDuelRaw = next;
  if (!next || !lobSess || (next.a !== lobSess.id && next.b !== lobSess.id)) {
    ld = null;
    return;
  }
  const side: 0 | 1 = next.a === lobSess.id ? 0 : 1;
  const oppId = side === 0 ? next.b : next.a;
  const opp = lobPlayers.find((p) => p.id === oppId);
  const isNew = !ld || ld.oppId !== oppId || (!prev && !ld);
  if (isNew) {
    ld = {
      side, latest: null, pred: null, predAcc: 0, snapDirty: false, lastSeq: 0,
      localHeld: 0, localPress: 0, sendPress: 0, pendingPress: 0, hist: new Map(),
      oppId, oppName: opp?.name ?? 'Rival', oppChar: next.sim.f[1 - side].char, youChar: next.sim.f[side].char,
      ended: false, reported: false, events: [], sent: 0, sentCount: 0,
    };
  }
  const p = ld!;
  p.oppName = opp?.name ?? p.oppName;
  if (next.events && next.events.length) {
    for (const e of next.events) if (e.n > p.lastSeq) { p.lastSeq = e.n; p.events.push(e.ev); }
  }
  // A finished duel is always adopted, even when our prediction ran a few ticks ahead of the referee.
  const over = next.sim.phase === 'matchOver';
  if (!p.latest || next.sim.tick >= p.latest.tick || over) {
    if (p.latest && (next.sim.tick > p.latest.tick || (over && p.pred?.phase !== 'matchOver'))) p.snapDirty = true;
    if (!p.latest || next.sim.tick >= p.latest.tick) p.latest = next.sim;
    else p.latest = { ...next.sim };
    if (p.pred === null) { p.pred = cloneState(next.sim); p.predAcc = 0; p.snapDirty = false; }
  }
  if (over) p.ended = true;
}

async function lobbyTick(g: number): Promise<void> {
  if (g !== lobGen || !lobSess) return;
  if (lobBusy) { scheduleLobby(30); return; }
  lobBusy = true;
  const sess = lobSess;
  const t0 = nowMs();
  const inDuel = !!(ld && ld.latest && ld.latest.phase !== 'matchOver' && lobDuelRaw && (lobDuelRaw.a === sess.id || lobDuelRaw.b === sess.id));
  let body: Record<string, unknown>;
  let sentPress = 0;
  if (inDuel && ld) {
    sentPress = ld.pendingPress | ld.sendPress;
    ld.pendingPress = 0; ld.sendPress = 0;
    body = { id: sess.id, token: sess.token, mask: ld.localHeld | sentPress, since: ld.lastSeq };
    ld.sent = ld.localHeld | sentPress; ld.sentCount++;
  } else {
    const loc = deps?.lobbyLocal?.() ?? { x: 0, z: 10.6, yaw: Math.PI, emote: null, emoteT: 0 };
    body = { id: sess.id, token: sess.token, x: loc.x, z: loc.z, yaw: loc.yaw, emote: loc.emote, emoteT: loc.emoteT, since: 0, warp: lobWarp };
    if (lobPendingChallenge) { body.challenge = lobPendingChallenge; lobPendingChallenge = ''; }
  }
  let ok = false;
  let lastErr = '';
  let delay = inDuel ? 70 : 210;
  try {
    const data = await postJson('/api/lobby/state', body) as unknown as LobbySnap;
    if (g !== lobGen) return;
    if (data.ok) {
      ok = true; lobFails = 0; lobOffline = false;
      lobPing = lobPing * 0.75 + Math.min(600, nowMs() - t0) * 0.25;
      applyLobbySnapshot(data);
      lobStatus = (ld && lobDuelRaw && !ld.ended) ? 'DUEL' : 'LOBBY';
      delay = (ld && ld.latest && ld.latest.phase !== 'matchOver') ? 70 : 210;
    } else {
      lastErr = data.error || 'Connection lost.';
      // A busy referee is transient (two duelists writing the same lobby row): keep our seat and retry.
      const authLost = /not in the lobby/i.test(lastErr);
      if (ld && sentPress) ld.pendingPress |= sentPress;
      lobFails++;
      if (authLost || lobFails >= 8) {
        lobOffline = true; lobStatus = 'OFFLINE'; lobFails = 0;
        deps?.ui.toast('Lobby: ' + lastErr.toUpperCase(), 'breaker', 1800);
        return;
      }
      delay = Math.min(900, 140 + lobFails * 110);
    }
  } catch {
    if (g !== lobGen) return;
    if (ld && sentPress) ld.pendingPress |= sentPress;
    lobFails++;
    if (lobFails >= 8) {
      lobOffline = true; lobStatus = 'OFFLINE';
      deps?.ui.toast('Lobby: connection lost', 'breaker', 1800);
      return;
    }
    delay = Math.min(900, 120 + lobFails * 110);
  } finally {
    lobBusy = false;
  }
  if (g === lobGen && lobSess) scheduleLobby(delay);
}

async function lobbyJoinSession(char: number): Promise<boolean> {
  const prev = lobSess;
  if (prev) { void fetch('/api/lobby/leave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: prev.id, token: prev.token }), keepalive: true }).catch(() => {}); }
  resetLobbyLocal();
  lobOffline = false; lobStatus = 'CONNECTING'; lobFails = 0;
  lobPlayers = []; lobDuelRaw = null; ld = null; lobSess = null; lobWarp = 0; lobNotice = -1;
  const g = lobGen;
  try {
    const data = await postJson('/api/lobby/join', { char, look: unlocks.look(char as CharId), admin: ownerOnly(char) ? unlocks.key() : undefined }) as unknown as LobbySnap & { id?: string; token?: string; name?: string; char?: CharId };
    if (g !== lobGen) {
      if (data.ok && data.id && data.token) void fetch('/api/lobby/leave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: data.id, token: data.token }), keepalive: true }).catch(() => {});
      return false;
    }
    if (data.error && /admin removed|banned/.test(data.error)) deps?.ui.toast(data.error, 'breaker', 4000);
    if (!data.ok || !data.id || !data.token) { lobOffline = true; lobStatus = 'OFFLINE'; return false; }
    lobSess = { id: data.id, token: data.token, name: data.name ?? 'FIGHTER', char: data.char ?? (char as CharId) };
    lobStatus = 'LOBBY';
    applyLobbySnapshot(data);
    scheduleLobby(40);
    return true;
  } catch {
    if (g === lobGen) { lobOffline = true; lobStatus = 'OFFLINE'; }
    return false;
  }
}

function lobbyLeaveSession() {
  const prev = lobSess;
  resetLobbyLocal();
  lobSess = null; lobPlayers = []; lobDuelRaw = null; ld = null; lobStatus = 'OFFLINE'; lobOffline = false; lobFails = 0; lobPendingChallenge = '';
  if (prev && prev.token) {
    void fetch('/api/lobby/leave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: prev.id, token: prev.token }), keepalive: true }).catch(() => {});
  }
}

function lobbyChallengeTarget(targetId: string): boolean {
  if (!lobSess || lobOffline || lobDuelRaw) return false;
  lobPendingChallenge = targetId;
  lobbyKick();
  return true;
}

/** Advance the lobby duel using the same prediction/replay scheme as 1v1 rooms. */
function stepLobbyDuel(dt: number): { state: MatchState; events: SimEvent[] } | null {
  if (!ld || !deps || !lobSess) return null;
  const p = ld;
  const side = p.side, opp = 1 - side;
  const raw = deps.input.getMask(0, true);
  const held = raw & HELD_BITS, press = raw & PRESS_BITS;
  p.localHeld = held;
  if (press) { p.localPress |= press; p.sendPress |= press; }
  if (!p.latest || !p.pred) return null;
  if (p.snapDirty) {
    p.snapDirty = false;
    const oldTick = p.pred.tick;
    const next = cloneState(p.latest);
    if (oldTick > next.tick && oldTick - next.tick <= 16 && next.phase !== 'matchOver') {
      for (let tk = next.tick + 1; tk <= oldTick; tk++) {
        const m = p.hist.get(tk) ?? 0;
        const masks: [number, number] = [0, 0];
        masks[side] = m; masks[opp] = 0;
        stepMatch(next, masks);
      }
    }
    p.pred = next;
    pruneHistoryMap(p.hist, p.latest.tick);
    p.predAcc = Math.min(p.predAcc, TICK);
  }
  if (p.pred.phase === 'matchOver') { p.ended = true; }
  else {
    p.predAcc += dt;
    let steps = 0;
    while (p.predAcc >= TICK && steps < 3) {
      if (p.pred.tick - p.latest.tick >= MAX_LEAD) { p.predAcc = TICK * 0.5; break; }
      const usePress = p.localPress;
      const masks: [number, number] = [0, 0];
      masks[side] = p.localHeld | usePress; masks[opp] = 0;
      p.hist.set(p.pred.tick + 1, masks[side]);
      stepMatch(p.pred, masks);
      if (usePress) p.localPress &= ~usePress;
      p.predAcc -= TICK; steps++;
      if ((p.pred.phase as string) === 'matchOver') { p.ended = true; break; }
    }
  }
  const evs = p.events; p.events = [];
  return { state: p.pred, events: evs };
}

function pruneHistoryMap(h: Map<number, number>, baseTick: number) {
  if (h.size < 40) return;
  for (const key of h.keys()) if (key < baseTick - 24) h.delete(key);
}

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

let roomLooks: [string, string] | null = null;
function consume(data: SnapRes) {
  if (data.looks) roomLooks = data.looks;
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
  deps?.ui.setOnlineStatus(room ? 'Room open, share the code' : 'Connecting…', room ? 'ok' : '', room ? room.code : undefined);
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
      deps?.ui.toast('Online: ' + (data.error || 'Connection lost'), 'breaker', 1600);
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
    if (!inMatch) deps?.ui.setOnlineStatus('No network. Reconnecting…', '');
  } finally {
    pollBusy = false;
  }
  if (g === gen && inMatch && latest?.phase !== 'matchOver') schedulePoll(g, 85);
}

function resetPanel(g: number) {
  if (g !== gen) return;
  clearTimers();
  room = null; inMatch = false;
  deps?.ui.setOnlineStatus('Open a room or enter a code.', '');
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
      deps?.ui.toast(`Online, you are ${CHAR_NAMES[myChar] ?? 'ROOK'}`, 'breaker', 1400);
  if (g === gen) schedulePoll(g, 80);
}

async function apiCreate(char = 0) {
  if (lobSess) lobbyLeaveSession();
  resetState();
  const g = gen;
  deps?.ui.setOnlineStatus('Opening room…', '');
  try {
    const data = await postJson('/api/rooms/create', { char, look: unlocks.look(char as CharId), admin: ownerOnly(char) ? unlocks.key() : undefined });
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
  if (lobSess) lobbyLeaveSession();
  resetState();
  const g = gen;
  deps?.ui.setOnlineStatus(`Joining ${code}…`, '');
  try {
    const data = await postJson('/api/rooms/join', { code, char, look: unlocks.look(char as CharId), admin: ownerOnly(char) ? unlocks.key() : undefined });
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
  hooks.cancel = () => { resetState(); lobbyLeaveSession(); };
  hooks.masks = () => [0, 0];
  hooks.info = () => {
    if (ld) return { ping: Math.round(lobPing), status: ld.ended ? 'DONE' : 'LIVE' };
    return { ping: Math.round(ping), status: inMatch ? (latest?.phase === 'matchOver' ? 'DONE' : 'LIVE') : (lobSess ? 'LOBBY' : 'WAITING') };
  };
  hooks.side = () => ld?.side ?? room?.side ?? 0;
  hooks.step = (dt) => (ld ? stepLobbyDuel(dt) : stepOnline(dt));
  hooks.looks = () => roomLooks ?? [null, null];
  hooks.lobbyJoin = (char: number) => lobbyJoinSession(char);
  hooks.lobbyLeave = () => lobbyLeaveSession();
  hooks.lobbyLocal = () => {
    const loc = d.lobbyLocal ? d.lobbyLocal() : { x: 0, z: 10.6, yaw: Math.PI, emote: null, emoteT: 0 };
    // in a duel our plaza pose is frozen at the arena side; out of a duel report what the player sees
    return loc;
  };
  hooks.lobbyInfo = () => lobbyLocalSnapshot();
  hooks.lobbyChallenge = (targetId: string) => lobbyChallengeTarget(targetId);
  hooks.lobbyDuelStep = (dt: number) => stepLobbyDuel(dt);
  hooks.lobbyDebug = () => ({
    status: lobStatus, offline: lobOffline, fails: lobFails, busy: lobBusy, pendingChallenge: lobPendingChallenge, players: lobPlayers.length,
    duelRaw: lobDuelRaw ? { a: lobDuelRaw.a, b: lobDuelRaw.b, phase: lobDuelRaw.sim.phase, tick: lobDuelRaw.sim.tick, endedAt: lobDuelRaw.endedAt } : null,
    ld: ld ? { side: ld.side, latest: ld.latest?.tick, latestPhase: ld.latest?.phase, pred: ld.pred?.tick, predPhase: ld.pred?.phase, held: ld.localHeld, localPress: ld.localPress, sendPress: ld.sendPress, pendingPress: ld.pendingPress, sent: ld.sent, sentCount: ld.sentCount, ended: ld.ended, snapDirty: ld.snapDirty, hist: ld.hist.size } : null,
  });
}
