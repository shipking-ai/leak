import { MOODS, STAGE_OF } from './bg/moods';
import { MapId, MAPS } from './bg/map';
import { keepSquare, square, unlocks } from './unlocks';
import { parseLook, POWERS } from './game/looks';
import * as THREE from 'three';
import { City } from './game/city';
import { PlazaKit } from './game/plazaKit';
import { Plaza } from './plaza';
import { PlazaHud } from './plazaHud';
import { eyeFov, FirstPerson } from './game/eye';
import { slide, reach as cityReach , floor as groundAt, MACHINE } from './game/cityMap';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
// LEAK — main game loop, free-look camera, roam mode, effects/audio routing and local modes.
import { ThreeRenderer } from './engine/renderer3d';
import type { FrameEnv, Camera, PointLight } from './engine/renderApi';
import { Vec3, clamp, clamp01, lerp, easeInOut, v3 } from './engine/math';
import { InputManager } from './input';
import { OrbitLook } from './orbit';
import { admin } from './admin';
import { boostAfter, boostBefore } from './game/boost';
import { UI } from './ui';
import { audio } from './audio';
import { AIController } from './game/ai';
import { Battle } from './bg/battle';
import type { Inp } from './bg/sim';
import type { BattleOpts } from './bg/hud';
import { tintInk, VFX } from './game/vfx';
import { duelEvents, duelFrame } from './duel';
import { type BrawlStage, type StageDef, STAGES, STAGE_IDS, StageId } from './engine/stage3d';
import { FighterStage } from './game/characters';
import { CHAR_NAMES, CharId, MOVES, ROSTER } from './game/moves';
import { attachOnline, LobbyInfo, OnlineHooks } from './online';
import { Lobby, LobbyActor, CHALLENGE_RANGE, EMOTE_DUR, isEmote, EmoteId, RemoteActor } from './lobby';
import * as Sim from './sim';

type Mode = 'menu' | 'ai' | 'local' | 'online' | 'roam' | 'bg';

const SCREEN_TICK = 1 / 60;

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const renderer = new ThreeRenderer(canvas);
const stage = new FighterStage(renderer.lowPower);
const orbit = new OrbitLook(canvas);
const input = new InputManager();
const fx = new VFX(renderer.lowPower);
renderer.scene.add(fx.group);
const ui = new UI(uiRoot, {
  onStartAI: (p1, p2) => startMatch('ai', p1 as CharId, p2 as CharId),
  onStartRoam: (p1) => startRoam(p1 as CharId),
  onStartBattle: (o) => void startBattle(o), onEndless: (c, how) => startEndless(c, how),
  onRoamFight: () => { if (mode === 'roam') quickChallenge(); },
  onStartLocal: (p1, p2) => startMatch('local', p1 as CharId, p2 as CharId),
  onOpenOnline: () => { ui.openOnlinePanel(); onlineHooks.open?.(); },
  onCreateRoom: (char) => onlineHooks.create?.(char),
  onJoinRoom: (code, char) => onlineHooks.join?.(code, char),
  onCancelRoom: () => { onlineHooks.cancel?.(); ui.closeOnlinePanel(); ui.resetOnlineForm(); },
  onRematch: () => {
    if (lobbyDuel) { resumeLobby(); return; }
    if (mode === 'online') return;
    const pair = mode === 'local' ? localChars : aiChars;
    startMatch(mode === 'local' ? 'local' : 'ai', pair[0], pair[1]);
  },
  onRoamEmote: (id) => { if (mode === 'roam' && isEmote(id)) { playerEmote = id; playerEmoteT = 0; ui.closeEmotes(); } },
  onRoamCam: () => resetCamera(),
  onMenu: () => leaveMatch(),
  onToggleSound: () => toggleSound(),
  onToggleRain: () => setRain(!rainOn),
  onPickBeat: (t) => audio.music.pick(t),
  onToggleArena: () => toggleArena(),
  onTurn: () => { menuTurn = menuTurn > 1 ? 0 : Math.PI - 0.5; },
  onPreview: (p1, p2) => setMenuPreview(p1 as CharId, p2 as CharId),
});
input.setupTouch(uiRoot.querySelector('#touch') as HTMLElement);

// Hooks filled by the online client module when it attaches at the bottom of this file.
const onlineHooks: OnlineHooks = {};

// ------- loading screen orchestration (real asset bytes + real scene frames) -------
const PLAY_TIPS = [
  'Block just before a hit lands and the attacker is wide open.',
  'Hold Space on the fourth hit to throw someone up, then chase them.',
  'The south wall is broken. People fall through it. Help them.',
  'Knock someone out and you take one of their powers. Press 5 to use it. Go down and it is gone.',
  'Red drums and gas bottles explode.',
  'Caught in a combo? Dash to break out, once every 25 seconds.',
  'Press G when the bar is full, then G again for the finisher.',
];
let tipIndex = 0;
const nextTip = () => PLAY_TIPS[tipIndex++ % PLAY_TIPS.length];
// Resolve after one rendered frame; the timeout fallback keeps the loader from ever stalling.
const nextFrame = (): Promise<void> => new Promise((resolve) => {
  let done = false;
  const go = () => { if (done) return; done = true; resolve(); };
  requestAnimationFrame(go);
  window.setTimeout(go, 150);
});
let loadRun = 0;
let loadingBusy = false;
function cancelLoading() {
  loadRun++;
  loadingBusy = false;
  ui.hideLoader(true);
}

let mode: Mode = 'menu';
let state: Sim.MatchState | null = null;
let ai = new AIController(1);
let matchOverShown = false;
let acc = 0;
let soundMuted = false;
let aiChars: [CharId, CharId] = [0, 1];
let localChars: [CharId, CharId] = [0, 1];
let roamChar: CharId = 0;

// ------- render/visual state -------
const menuScene = Sim.createMatch(0, 1, 0x51ee7);
Sim.resetFighterForRound(menuScene.f[0], -0.95, 1);
Sim.resetFighterForRound(menuScene.f[1], 0.98, -1);

/** The title fighter turns round so a back piece can be seen. */
let menuTurn = 0, menuTurnNow = 0;
/** What the two bodies on screen are wearing. */
function looksNow(): [string | null, string | null] {
  const my = (c: CharId) => unlocks.look(c);
  if (mode === 'roam') return [my(roamChar), null];
  if (!state) return [my(menuScene.f[0].char), null];
  if (mode === 'local') return [my(state.f[0].char), my(state.f[1].char)];
  if (mode === 'online') { if (!lobbyDuel) return onlineHooks.looks?.() ?? [null, null]; const side = onlineHooks.side?.() ?? 0, rival = onlineHooks.lobbyInfo?.().players.find((p) => p.id === lobbyDuel!.id)?.look ?? null, me = my(state.f[side as 0 | 1].char); return side === 0 ? [me, rival] : [rival, me]; }
  return [my(state.f[0].char), null];
}
/** Effects are painted per fighter, so the local player's choice wins a mirror match. */
let inkKey = '';
function paintEffects() {
  if (mode === 'bg') { inkKey = ''; return; } const v = state ?? menuScene, L = looksNow(), key = `${v.f[0].char}${L[0]}|${v.f[1].char}${L[1]}`; if (key === inkKey) return; inkKey = key;
  for (const c of ROSTER) tintInk(c, null); const mine = mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0; for (const i of [1 - mine, mine] as (0 | 1)[]) if (L[i]) tintInk(v.f[i].char, POWERS[parseLook(L[i])[1]].c);
}
function setMenuPreview(p1: CharId, p2: CharId) {
  menuScene.f[0].char = p1; menuScene.f[1].char = p2;
  const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
  Sim.resetFighterForRound(menuScene.f[0], narrow ? -1.15 : -0.95, 1);
  Sim.resetFighterForRound(menuScene.f[1], narrow ? 1.18 : 0.98, -1);
}

let camPos: Vec3 = [0, 1.5, 6.7];
let camTarget: Vec3 = [0, 1.25, 0];
let camRoll = 0;
let camFov = 40;
let finalBlow = 0;
let koReal = 0;
let awakenAmt = 0;
let lastIntensity = -1;
let touchUI = false;
let stageId: StageId = 'square';
let dispDt = 0;

// ------- roam (free walk) state -------
interface LobbyDuelState { id: string; name: string; char: CharId; online: boolean; actorId: string | null; }
const roam = { x: 0, y: 0, z: 10.6, yaw: Math.PI, vx: 0, vy: 0, vz: 0, speed: 0, moving: false, air: false, act: null as { n: number; clip: string; t: number; dur: number } | null, lift: 0 };
const lobby = new Lobby();
let lobbyDuel: LobbyDuelState | null = null;
let playerEmote: EmoteId | null = null;
let playerEmoteT = 0;
let lobbyJoinPending = false;
let roamFirstPerson = false;
const minOthers = (): number => (touchUI ? 2 : 4);

// ------- performance -------
let lastTime = 0;
let frameMsAcc = 0, frameMsWorst = 0, frameCount = 0, fpsValue = 60, msValue = 16.7, worstMsValue = 16.7, framesTotal = 0;
let dpr = 1;
const MAX_DPR = 3;
let slowSamples = 0, fastSamples = 0;

const QUERY = new URLSearchParams(location.search);
const STAGE_PARAM = QUERY.get('map');
if (STAGE_PARAM && STAGE_PARAM in STAGES) stageId = STAGE_PARAM as StageId;
// Only honour ?dpr= when the value is actually present (an empty param must never force a low render scale).
const DPR_PARAM = parseFloat(QUERY.get('dpr') ?? '');
const DEBUG_DPR = Number.isFinite(DPR_PARAM) ? Math.max(0.25, Math.min(MAX_DPR, DPR_PARAM)) : 0;

const city = new City(renderer.lowPower); renderer.scene.add(city.group);
const tagAt = new THREE.Vector3(), plaza = new Plaza(square, keepSquare), kit = new PlazaKit(); renderer.scene.add(kit.group);
const plazaHud = new PlazaHud(uiRoot.querySelector('#roam-hud') as HTMLElement, (x, y, z) => { const p = tagAt.set(x, y, z).project(renderer.camera); return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight, p.z < 1]; });
const battle = new Battle(renderer, stage, fx, orbit, uiRoot, { exit: () => leaveMatch(), next: (p) => void startBattle({ ...battle.opts, ...p }), wake: (t) => startStreet(t), calm: () => endStreet(), tag: (id) => { const a = lobby.actor(id); endStreet(); if (a) startLobbyDuel(a); }, stick: () => input.getMove2D(), jump: () => touchUI && input.consumeKey('Space') });
/** Touch: tapping the open screen hits; holding still keeps swinging on the roof. */
orbit.onHit = (down) => { if (mode === 'bg') battle.touchHit(down); else if (down && touchUI) input.tapHit(); };
let homeStage: StageId = 'square';
/** The rooftop brawl. It brings its own simulation, camera and screen, so the duel state stays empty. */
const PLAIN = Object.fromEntries(Object.values(STAGE_OF).map((k) => [k, { ...STAGES[k] }])) as Record<BrawlStage, StageDef>, BACKDROP = STAGE_OF, brawlStage = (id: StageId) => Object.values(BACKDROP).includes(id as 'skyline');
async function startBattle(o0: Omit<BattleOpts, 'map'> & { map?: MapId }) {
  const o: BattleOpts = { ...o0, map: o0.map ?? 'roof' }, say = MAPS[o.map].go, back = BACKDROP[o.map]; STAGES[back] = { ...PLAIN[back], ...MOODS[o.map][o.mood ?? 0].def };
  if (loadingBusy) cancelLoading();
  if (mode === 'online') onlineHooks.cancel?.();
  const run = ++loadRun; loadingBusy = true;
  if (!brawlStage(stageId)) homeStage = stageId;
  ui.showLoader(nextTip(), 6, say);
  try {
    await Promise.all([setStage(back, (f) => { if (run === loadRun) ui.setLoader(6 + f * 40, say); }), battle.load(o.map, (f) => { if (run === loadRun) ui.setLoader(46 + f * 48, say); })]);
  } catch (e) {
    console.error(e); if (run !== loadRun) return; loadingBusy = false; ui.hideLoader(); void setStage(homeStage); ui.toast(`${MAPS[o.map].name} did not load. Check your connection.`, 'warn', 2600); return;
  }
  if (run !== loadRun) return;
  mode = 'bg'; state = null; lobbyDuel = null; lobby.clear(); resetVisuals(); input.clearPressed(); input.releaseTouch(); stage.hideAll(); ui.showBattle(); updateTouchVisibility(); void battle.start(o);
  await nextFrame(); if (run !== loadRun) return;
  loadingBusy = false; ui.setLoader(100, ''); ui.hideLoader();
}

function arenaTag(): string { return STAGES[stageId].name; }
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
async function setStage(id: StageId, onProgress?: (f: number) => void): Promise<boolean> {
  stageId = id;
  fx.reset();
  if (!brawlStage(id)) ui.setArenaLabel(STAGES[id].name);
  return renderer.arena.load(id, onProgress);
}
function toggleArena() {
  void setStage(STAGE_IDS[(STAGE_IDS.indexOf(stageId as (typeof STAGE_IDS)[number]) + 1) % STAGE_IDS.length]);
}

function computeDpr(): number {
  if (DEBUG_DPR) return DEBUG_DPR;
  const raw = window.devicePixelRatio || 1;
  // Render at the screen's native pixel density (phones are 2x-3x): never downscale the picture.
  return Math.min(MAX_DPR, Math.max(1.0, raw));
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const params = new URLSearchParams(location.search);
  touchUI = coarse || w < 820 || params.has('touch');
  input.touchEnabled = touchUI;
  dpr = computeDpr();
  renderer.resize(w, h, dpr);
  // keep both fighters framed in the menu diorama on narrow screens
  const narrow = w / Math.max(1, h) < 0.92;
  menuScene.f[0].x = narrow ? -1.15 : -0.95;
  menuScene.f[1].x = narrow ? 1.18 : 0.98;
  updateTouchVisibility();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => { resize(); window.setTimeout(resize, 120); });
window.visualViewport?.addEventListener('resize', resize);

function toggleSound() {
  soundMuted = !soundMuted;
  audio.setMuted(soundMuted);
  ui.setSound(soundMuted);
}

function updateTouchVisibility() {
  const inFight = !loadingBusy && mode !== 'menu' && state !== null && state.phase !== 'matchOver';
  const show = touchUI && (mode === 'roam' || battle.street || inFight);
  ui.setTouchMode(mode === 'roam' || battle.street, battle.street);
  ui.setTouchVisible(show);
}

function resetVisuals() {
  finalBlow = 0; koReal = 0; fx.reset();
}

function defaultOrbitForFight() {
  const portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
  orbit.setLimits(0.3, 11.0, 0.02, 1.12, mode !== 'local');
  orbit.reset(0, portrait ? 0.24 : 0.17, portrait ? 6.4 : 4.9);
}
function roamOrbitLimits() { orbit.setLimits(0.3, 10.5, -0.5, 1.12, true); }
function resetCamera() {
  if (mode === 'roam') {
    roamOrbitLimits();
    const portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
    orbit.reset(Math.PI / 2 - roam.yaw, 0.22, portrait ? 5.6 : 4.9);
  } else if (mode !== 'menu') defaultOrbitForFight();
}

function startMatch(nextMode: 'ai' | 'local' | 'online', p1: CharId = 0, p2: CharId = 1, lobbyOpp?: LobbyDuelState) {
  battle.hud.hide();
  if (mode === 'roam') { duelFrom = [roam.x, roam.z, roam.yaw]; plaza.reset(); for (const a of lobby.actors) a.job = null; }
  mode = nextMode;
  lobbyDuel = lobbyOpp ?? null;
  if (lobbyDuel) lobby.clearCourt(lobbyDuel.actorId);
  if (!lobbyOpp) lobby.clear();
  if (nextMode === 'ai') aiChars = [p1, p2];
  if (nextMode === 'local') localChars = [p1, p2];
  state = Sim.createMatch(p1, p2, (Date.now() & 0xfffffff) | 1);
  ai = new AIController(lobbyOpp && !lobbyOpp.online ? [1, 1, 2, 2, 3][Math.min(4, plaza.streak)] : 1); // a winning streak downtown draws better opponents
  matchOverShown = false; acc = 0;
  resetVisuals();
  defaultOrbitForFight();
  input.clearPressed(); input.releaseTouch();
  ui.resetHudCache(); ui.setHudFighters(p1, p2); ui.showFight(); ui.hideCombos();
  startMatchLoad(p1, p2);
}

/** Loader shown at every match start: progress follows the real scene-prep frames, then input opens. */
async function startMatchLoad(p1: CharId, p2: CharId) {
  const run = ++loadRun;
  loadingBusy = true;
  ui.showLoader(nextTip(), 8, 'Arena, ' + arenaTag());
  updateTouchVisibility();
  await nextFrame(); // frame 1: arena, fighters and fight camera render
  if (run !== loadRun) return;
  ui.setLoader(56, `Fighters, ${CHAR_NAMES[p1]} vs ${CHAR_NAMES[p2]}`);
  await nextFrame(); // frame 2: rigs posed and HUD settled
  if (run !== loadRun) return;
  loadingBusy = false;
  ui.setLoader(100, 'Ready');
  input.clearPressed();
  acc = 0;
  ui.hideLoader();
  updateTouchVisibility();
}

/** The fight that never ends. Without a connection it still runs, with bots. */
async function startEndless(c: CharId, how: Parameters<typeof battle.net.open>[3] = {}): Promise<string> {
  ui.showLoader(nextTip(), 4, how.code ? 'Finding the room' : how.make ? 'Opening your room' : how.solo ? 'Setting up' : 'Finding people'); const no = await battle.net.open(c, unlocks.look(c), admin.pass, how); if (no) { ui.hideLoader(); return no; } const t = battle.net.turn;
  await startBattle({ char: c, bots: 0, level: 1, minutes: 5, training: false, hazards: true, endless: true, map: t.map, mood: t.mood }); if (mode !== 'bg') battle.net.close(); return '';
}
async function countPeople() { try { const r = await (await fetch('/api/endless/count')).json() as { n?: number }; ui.setHere(r.n ?? 0); } catch { /* no server here */ } }
/** Somebody throws a move in the square: the brawl's own rules take over on the spot, and hand back when it is over. */
function startStreet(first: Partial<Inp>) {
  if (mode !== 'roam' || lobbyDuel || plaza.punch) return; if (ui.emotesOpen) ui.closeEmotes(); playerEmote = null; playerEmoteT = 0; roam.act = null; plaza.run = null;
  mode = 'bg'; state = null; stage.hideAll(); input.clearPressed(); ui.showBattle();
  void battle.start({ char: roamChar, bots: 0, level: 1, minutes: 5, training: false, hazards: false, map: 'plaza', street: { at: [roam.x, roam.y, roam.z, roam.yaw], cam: [...camPos] as [number, number, number], folk: lobby.actors.map((a) => ({ id: a.id, char: a.char, name: a.name, x: a.dx, z: a.dz, yaw: a.dyaw, online: a.online, look: a.look })) } }, first);
  const f = battle.world!.f[0]; f.vx = roam.vx; f.vz = roam.vz; f.ground = !roam.air; f.vy = roam.vy; updateTouchVisibility();
}
/** Keeps the walk in step with the fight, for the city, the server and for afterwards. */
function followStreet() {
  const f = battle.world!.f; Object.assign(roam, { x: f[0].x, z: f[0].z, yaw: f[0].yaw, speed: Math.hypot(f[0].vx, f[0].vz) }); roam.y = roam.lift = Math.max(0, f[0].y);
  const info = refreshLobbyFromNet(); for (const q of f) { if (!q.net || !q.who) continue; const a = lobby.actor(q.who); if (!a) { q.gone = true; q.st = 'dead'; continue; } q.vx = (a.rx - q.x) * 4; q.vz = (a.rz - q.z) * 4; q.yaw = a.ryaw; a.dx = q.x; a.dz = q.z; }
  if (info?.duel?.mine && !info.duel.ended) endStreet(); // a real person has started a duel with us
}
function endStreet() {
  if (!battle.street) return; const f = battle.settle(), me = f[0]; mode = 'roam';
  roam.x = me.x; roam.z = me.z; roam.y = roam.lift = Math.max(0, me.y); roam.yaw = me.yaw; roam.vx = me.vx; roam.vz = me.vz; roam.vy = 0; roam.air = false; roam.act = null;
  for (const q of f) { const a = q.who ? lobby.actor(q.who) : null; if (!a || a.online || q.st === 'dead' || q.st === 'spawn') continue; [a.x, a.z] = slide(q.x, q.z); a.dx = a.x; a.dz = a.z; a.yaw = a.dyaw = a.yawT = q.yaw; a.vx = a.vz = 0; a.mode = 'idle'; a.wait = 0.6 + Math.random(); }
  roamOrbitLimits(); input.clearPressed(); ui.showRoam(); ui.setTouchMode(true); battle.hud.stroll(roamChar); audio.setIntensity(0); lastIntensity = 0; updateTouchVisibility();
}
async function startRoam(p1: CharId = 0) {
  if (loadingBusy) cancelLoading();
  const run = ++loadRun; loadingBusy = true; if (!brawlStage(stageId)) homeStage = stageId;
  ui.showLoader(nextTip(), 6, 'Walking downtown');
  STAGES.skyline = { ...PLAIN.skyline };
  try {
    await Promise.all([setStage('skyline', (f) => { if (run === loadRun) ui.setLoader(6 + f * 40, 'Walking downtown'); }), city.load((f) => { if (run === loadRun) ui.setLoader(46 + f * 48, 'Walking downtown'); }), battle.load('plaza')]);
  } catch (e) { console.error(e); if (run !== loadRun) return; loadingBusy = false; ui.hideLoader(); void setStage(homeStage); ui.toast('The streets did not load. Check your connection.', 'warn', 2600); return; }
  if (run !== loadRun) return;
  loadingBusy = false; city.group.visible = true; ui.hideLoader();
  if (mode === 'online') onlineHooks.cancel?.();
  mode = 'roam'; roamChar = p1; plaza.reset(); plaza.streak = 0;
  state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  resetVisuals();
  roam.y = roam.vy = roam.lift = 0; roam.air = false; roam.act = null; roam.x = 0; roam.z = 10.6; roam.yaw = Math.PI; roam.vx = 0; roam.vz = 0; roam.speed = 0; roam.moving = false;
  lobby.clear();
  lobby.reset(p1, minOthers());
  roamOrbitLimits();
  orbit.reset(-Math.PI / 2, 0.22, touchUI ? 5.4 : 4.9);
  const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
  camPos = outPos = [roam.x, 1.55 + orbit.dist * sp + 0.35, roam.z + orbit.dist * cp];
  camTarget = [roam.x, 1.45, roam.z - 0.9];
  input.clearPressed(); input.releaseTouch();
  ui.showRoam(); ui.setTouchMode(true); battle.hud.stroll(p1); battle.view.warm(lobby.actors.map((a) => a.char), p1);
  ui.setRoamNet('Solo');
  audio.setIntensity(0); lastIntensity = 0;
  updateTouchVisibility();
  lobbyJoinPending = true;
  onlineHooks.lobbyJoin?.(p1).then((ok) => {
    lobbyJoinPending = false;
    if (ok && mode === 'roam') ui.toast('Public lobby, walk up and fight', 'breaker', 1500);
  }).catch(() => { lobbyJoinPending = false; });
}

/** Back to free roam from a plaza / lobby duel (keeps the online lobby session alive). */
let duelFrom: [number, number, number] = [0, 10.6, Math.PI];
function resumeLobby() {
  mode = 'roam'; state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  resetVisuals();
  roam.y = roam.vy = roam.lift = 0; roam.air = false; roam.act = null; roam.x = duelFrom[0]; roam.z = duelFrom[1]; roam.yaw = duelFrom[2]; roam.vx = 0; roam.vz = 0; roam.speed = 0; roam.moving = false;
  roamOrbitLimits();
  orbit.reset(Math.PI / 2 - roam.yaw, 0.22, touchUI ? 5.4 : 4.9);
  input.clearPressed(); input.releaseTouch();
  ui.showRoam(); ui.closeEmotes(); ui.hideResult(); ui.setTouchMode(true); battle.hud.stroll(roamChar);
  audio.setIntensity(0); lastIntensity = 0;
  updateTouchVisibility();
}

function leaveMatch() {
  cancelLoading();
  battle.stop();
  city.group.visible = false; void countPeople(); if (brawlStage(stageId)) void setStage(homeStage);
  if (mode === 'online') onlineHooks.cancel?.();
  mode = 'menu'; state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  lobby.clear(); lobbyJoinPending = false;
  input.clearPressed(); input.releaseTouch();
  ui.showMenu(); ui.closeOst(); ui.hideResult(); ui.closeOnlinePanel(); ui.resetOnlineForm();
  setMenuPreview(ui.pick, 1);
  audio.setIntensity(0); lastIntensity = 0;
  resetVisuals();
  orbit.setLimits(2.1, 11.0, 0.02, 1.12);
  orbit.reset(0, 0.22, 5.6);
}

// ------- roam lobby (walkers, emotes, duels) -------
function refreshLobbyFromNet(): LobbyInfo | null {
  const info = onlineHooks.lobbyInfo?.() ?? null;
  if (info) {
    if (info.online && info.status === 'OFFLINE') onlineHooks.lobbyLeave?.();
    const remotes: RemoteActor[] = info.players.map((p) => ({
      id: p.id, name: p.admin ? p.name + ' (Admin)' : p.name, char: p.char, x: p.x, z: p.z, yaw: p.yaw,
      emote: isEmote(p.emote) ? p.emote : null, emoteT: p.emoteT, duel: p.duel !== null, look: p.look,
    }));
    lobby.syncRemotes(remotes, minOthers(), roamChar, null);
  }
  return info;
}

function startLobbyDuel(actor: LobbyActor) {
  if (mode !== 'roam' || lobbyDuel) return;
  playerEmote = null; playerEmoteT = 0; ui.closeEmotes();
  if (actor.online) {
    // real players: ask the worker referee to open a server-authoritative duel; it starts when the snapshot arrives
    const ok = onlineHooks.lobbyChallenge?.(actor.id.slice(2)) ?? false;
    if (!ok) { ui.toast('Public lobby not ready, try again', 'breaker', 1100); return; }
    ui.toast(`Challenging ${actor.name}…`, 'breaker', 1000);
    return;
  }
  startMatch('ai', roamChar, actor.char, { id: actor.id, name: actor.name, char: actor.char, online: false, actorId: actor.id });
  ui.toast(`Duel, ${actor.name}`, 'breaker', 900);
}

/** F / Enter / FIGHT NOW: fight the nearest fighter in range. */
function quickChallenge() {
  if (mode !== 'roam' || lobbyDuel) return;
  const near = lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE);
  if (near) { startLobbyDuel(near.actor); return; }
  ui.toast('Walk up to someone to fight', 'breaker', 1000);
}

/** Attack in the plaza: throws hands with whoever is in range. */
function lobbyAttack() {
  if (mode !== 'roam' || lobbyDuel) return;
  if (playerEmote) { playerEmote = null; playerEmoteT = 0; }
  if (roam.act && roam.act.t > roam.act.dur * 0.45) return;
  const at = plaza.offer(me()); if (at === 'punch') { roam.yaw = Math.atan2(MACHINE.x - roam.x, MACHINE.z - roam.z); } const did = plaza.hit(me(), lobby.actors);
  if (did) { if (did === 'ball') act('kick_front', 0.55); else if (did === 'punch' && plaza.punch?.phase === 'hit') act('cross', 0.62); return; }
  if (plaza.game || plaza.run) { act(roam.air ? 'air_slash' : SWINGS[swings % SWINGS.length], 0.45); audio.play('whoosh_light'); return; }
  startStreet({ atk: true });
}
const SWINGS = ['jab_l', 'jab_r', 'hook', 'kick_round']; let swings = 0;
const me = () => ({ x: roam.x, y: roam.y, z: roam.z, yaw: roam.yaw, vx: roam.vx, vz: roam.vz });
function act(clip: string, dur: number) { roam.act = { n: (roam.act?.n ?? swings) + 1, clip, t: dur, dur }; swings++; }

function playEmote(id: EmoteId) {
  if (mode !== 'roam' || lobbyDuel) return;
  playerEmote = id; playerEmoteT = 0;
}

// ------- roam input / movement -------
let autoT = 1; const adminBrain = new AIController(3);
input.brain = () => { if (!admin.ok || !admin.pow.auto || !state || !(mode === 'ai' || (mode === 'online' && lobbyDuel))) return 0; return adminBrain.think(state, mode === 'ai' ? 0 : onlineHooks.lobbyInfo?.().duel?.youAre ?? 0); };
function updateRoam(dt: number) {
  let ix = 0, iy = 0;
  if (input.anyDown('KeyA', 'ArrowLeft')) ix -= 1;
  if (input.anyDown('KeyD', 'ArrowRight')) ix += 1;
  if (input.anyDown('KeyW', 'ArrowUp')) iy += 1;
  if (input.anyDown('KeyS', 'ArrowDown')) iy -= 1;
  const stick = input.getMove2D();
  ix += stick.x; iy += stick.y;
  let mag = Math.hypot(ix, iy);
  if (mag > 1) { ix /= mag; iy /= mag; mag = 1; }
  const cy = orbit.yaw;
  // Camera looks along +fwd; screen-right is cross(fwd, up) = (-sin yaw, cos yaw).
  const fwdX = Math.cos(cy), fwdZ = Math.sin(cy);
  const rightX = -Math.sin(cy), rightZ = Math.cos(cy);
  const dx = fwdX * iy + rightX * ix;
  const dz = fwdZ * iy + rightZ * ix;
  const sprint = input.anyDown('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.y) > 0.94; // the stick pushed right out is a run
  const maxSpeed = (sprint ? 8.2 : 4.8) * (admin.ok && admin.pow.speed ? 1.7 : 1);
  const tvx = mag > 0.04 ? dx * mag * maxSpeed : 0;
  const tvz = mag > 0.04 ? dz * mag * maxSpeed : 0;
  const k = 1 - Math.exp(-dt * (mag > 0.04 ? 11 : 14));
  roam.vx = lerp(roam.vx, tvx, k); roam.vz = lerp(roam.vz, tvz, k);
  if (input.consumeKey('Space') && !roam.air) { roam.air = true; roam.vy = 7.1; playerEmote = null; audio.play('whoosh_light'); }
  const planted = plaza.punch ? 0.25 : 1; [roam.x, roam.z] = slide(roam.x + roam.vx * dt * planted, roam.z + roam.vz * dt * planted, 0.38, roam.y);
  { const under = groundAt(roam.x, roam.z, roam.y); if (!roam.air && under < roam.y - 0.05) { roam.air = true; roam.vy = 0; } if (roam.air) { roam.vy -= 17 * dt; roam.y += roam.vy * dt; if (roam.y <= under && roam.vy <= 0) { if (roam.vy < -4) { fx.land(new THREE.Vector3(roam.x, under, roam.z), Math.min(0.45, -roam.vy / 20)); audio.play('land'); } roam.y = under; roam.vy = 0; roam.air = false; } } else roam.y = under; }
  roam.lift += (roam.y - roam.lift) * (1 - Math.exp(-dt * 9)); if (roam.act && (roam.act.t -= dt) <= 0) roam.act = null;
  roam.speed = Math.hypot(roam.vx, roam.vz);
  roam.moving = mag > 0.04 && roam.speed > 0.35;
  if (mag > 0.08) {
    const want = Math.atan2(dx, dz);
    let d = want - roam.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    roam.yaw += d * (1 - Math.exp(-dt * 13));
  }
  // emotes: play in place, cancel as soon as the player walks or attacks
  if (playerEmote) {
    if (mag > 0.1) { playerEmote = null; playerEmoteT = 0; }
    else { playerEmoteT += dt; if (playerEmoteT >= EMOTE_DUR[playerEmote]) { playerEmote = null; playerEmoteT = 0; } }
  }
  // emote panel / camera reset / challenge keys
  if (input.consumeKey('KeyB')) ui.toggleEmotes();
  if (!ui.emotesOpen) for (const n of [1, 2, 3, 4] as const) if (input.consumeKey(`Digit${n}`)) { startStreet({ skill: n }); return; }
  if (input.consumeKey('KeyG')) { startStreet({ skill: 5 }); return; } if (input.consumeKey('Digit5') || input.consumeKey('KeyE')) { startStreet({ skill: 6 }); return; } if (input.consumeKey('KeyQ')) { startStreet({ dash: true }); return; }
  if (input.consumeKey('Digit1')) { playEmote('wave'); ui.closeEmotes(); }
  if (input.consumeKey('Digit2')) { playEmote('taunt'); ui.closeEmotes(); }
  if (input.consumeKey('Digit3')) { playEmote('sit'); ui.closeEmotes(); }
  if (input.consumeKey('Digit4')) { playEmote('cheer'); ui.closeEmotes(); }
  if (input.consumeKey('KeyR')) resetCamera();
  if (input.consumeKey('KeyF') || input.consumeKey('Enter')) quickChallenge();
  const atk = input.consumeKey('KeyJ') || input.consumeKey('KeyK') || input.consumeRoamAttack();
  if (atk) lobbyAttack();
  // an admin on auto-fight takes on anyone who comes close
  if (admin.ok && admin.pow.auto && !admin.isOpen) { autoT -= dt; if (autoT <= 0 && !plaza.game && !plaza.run && !plaza.punch) { const n = lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE); if (n) { autoT = 4; if (n.actor.online) startLobbyDuel(n.actor); else { startStreet({ atk: true }); return; } } } } else autoT = Math.max(autoT, 1);
  if (mode !== 'roam') return;
  // online lobby: real players join the plaza, and a server duel pulls us into the fight
  const info = refreshLobbyFromNet();
  if (info && info.duel && info.duel.mine && !info.duel.ended && !lobbyDuel) {
    startMatch('online', info.duel.youChar, info.duel.oppChar, { id: info.duel.oppId, name: info.duel.oppName, char: info.duel.oppChar, online: true, actorId: null });
    return;
  }
  plaza.step(dt, me(), lobby.actors); plazaEvents();
  lobby.step(dt, { playerX: roam.x, playerZ: roam.z, avoid: null, frozenId: null }); plazaHud.frame(plaza, me(), dt);
  const near = plaza.game || plaza.run || plaza.punch || plaza.offer(me()) ? null : lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE);
  ui.setRoamTarget(near ? (near.actor.online ? `${near.actor.name}, hit them to ask for a duel` : touchUI ? near.actor.name : `${near.actor.name}, F for a duel in rounds`) : null);
  const onlineN = info ? info.players.length + 1 : 0;
  ui.setRoamNet(lobbyJoinPending ? (touchUI ? 'Joining…' : 'Joining public lobby…') : (info && info.online && info.status !== 'OFFLINE') ? (touchUI ? `Public, ${onlineN} online` : `Public lobby, ${onlineN} online`) : 'Solo');
}

/** What the square did this frame, seen and heard. */
function plazaEvents() {
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = P(0, 1, 0), best = plazaHud;
  for (const e of plaza.take()) {
    if (e.k === 'kick') { fx.puff(P(e.x, 0.1, e.z), 4, 0.3, 1.4); fx.ring(P(e.x, e.y, e.z), P(roam.vx, 0.2, roam.vz).normalize(), 0.9, 0.18, [0.9, 0.86, 0.78], 0.4); audio.play('hit_medium', { power: 0.3 + e.w * 0.4 }); }
    else if (e.k === 'bounce') audio.play('land', { power: e.w * 0.5 });
    else if (e.k === 'net') kit.net(e.x, e.w);
    else if (e.k === 'goal') { best.big(e.mine ? 'Goal' : `${plaza.game?.name ?? 'They'} scored`.replace(/^They/, 'Own goal'), plaza.game ? `${plaza.game.me} – ${plaza.game.them}` : ''); audio.play(e.mine ? 'combo' : 'breaker', { power: 0.8 }); if (e.mine) { fx.sparks(P(e.x, 1.2, e.z), up, 26, 6, [2.4, 1.1, 0.4], 1.2); for (const a of lobby.actors) if (!a.online && a.id !== plaza.game?.rival && !a.emote && Math.hypot(a.x, a.z) < 16) { a.emote = 'cheer'; a.emoteT = 0; } } }
    else if (e.k === 'match') { best.big(e.won ? 'You win' : 'You lose', `Won so far: ${square.games}`, 2.6); audio.play('round_end'); }
    else if (e.k === 'go') { best.big('Go', square.run ? `Beat ${square.run.toFixed(1)}s` : 'Follow the gates', 1.2); audio.play('round_start'); fx.wave(P(e.x, 0, e.z), 3, 0.4); }
    else if (e.k === 'gate') { audio.play('parry', { power: 0.35 + e.w * 0.3 }); fx.ring(P(e.x, 1.2, e.z), up, 4.5, 0.35, [1.8, 0.8, 0.25], 0.7); fx.wave(P(e.x, 0, e.z), 5, 0.45); }
    else if (e.k === 'run') { best.big(`${e.time.toFixed(2)}s`, e.best ? 'New best' : `Best ${square.run.toFixed(2)}s`, 3); audio.play('round_end'); fx.sparks(P(roam.x, 1.4, roam.z), up, 40, 8, [2.4, 1.3, 0.4], 1.1); }
    else if (e.k === 'drip') { best.big(`${e.w} of 10`, e.w < 10 ? 'Drip found' : 'That is all of them', 1.8); audio.play('cipher_echo', { char: 'cipher' }); fx.sparks(P(e.x, e.y, e.z), up, 22, 4.5, [2.6, 0.7, 0.2], 1.3); fx.light(P(e.x, e.y, e.z), [1, 0.35, 0.12], 5, 0.5, 5); unlocks.changed(); }
    else if (e.k === 'gift') { const what = e.what; setTimeout(() => plazaHud.big(what, 'Yours now, in Customize', 3.4), 2000); unlocks.changed(); }
    else if (e.k === 'aim') audio.play('ui_confirm');
    else if (e.k === 'swing') { const at = P(e.x, e.y, e.z); setTimeout(() => { audio.play('hit_heavy', { power: 0.5 + e.w * 0.5 }); fx.sparks(at, P(0, 0.3, 1), Math.round(8 + e.w * 26), 5 + e.w * 5, [2.5, 1.5, 0.6], 0.9); fx.ring(at, P(0, 0, 1), 1 + e.w, 0.24, [1.2, 1, 0.8], 0.6); }, 130); }
    else if (e.k === 'punch') { if (e.score >= 950) { fx.sparks(P(MACHINE.x, 2.4, MACHINE.z + 0.1), up, 50, 8, [2.6, 1.4, 0.5], 1.2); audio.play('combo', { power: 1 }); } else audio.play('ui_confirm'); best.big(String(e.score), e.best ? 'New best' : e.score >= 950 ? 'Off the top' : `Best ${square.punch}`, 1.5, true); }
  }
  const g = plaza.ghost(); if (g) { const q = P(g[0], g[1] + 1, g[2]); fx.motes(q, 2, 0.5, [0.5, 1.1, 2.2]); fx.light(q, [0.3, 0.6, 1], 1.6, 0.12, 4); }
}

// ------- event handling -------
function handleSimEvents(evs: Sim.SimEvent[], st: Sim.MatchState) { duelEvents(evs, st, fx, stage, ui, arenaTag(), { newRound: () => { resetVisuals(); matchOverShown = false; } }); }

function update(dt: number, now: number) {
  const time = now / 1000;
  // lobby walkers keep roaming behind a duel that started in the plaza
  if (lobbyDuel && mode !== 'menu') {
    refreshLobbyFromNet();
    const mx = state ? (state.f[0].x + state.f[1].x) / 2 : 0;
    lobby.step(dt, { playerX: state ? state.f[0].x : roam.x, playerZ: state ? 0 : roam.z, avoid: { x: mx, z: 0, r: 8.6 }, frozenId: lobbyDuel.actorId });
  }
  // ---- fixed step simulation ----
  const st = state;
  let frozenVisual = false;
  if (mode === 'bg') {
    if (!loadingBusy) battle.update(dt); if (battle.street) followStreet(); if ((mode as Mode) === 'roam') return;
    if (!battle.paused) fx.update(dt);
    if (camOverride?.lock) updateCamera(menuScene, dt, time); else { camPos = [...battle.view1]; camTarget = [...battle.tar1]; camFov = battle.lens; camRoll = battle.roll; gaze = battle.gaze; }
    awakenAmt = 0; finalBlow = 0; return;
  }
  if (mode === 'roam') {
    updateRoam(dt);
  } else if (loadingBusy) {
    // Loader is up at match start: frame() keeps rendering the scene, the simulation waits for READY.
  } else if (mode === 'online') {
    if (lobbyDuel?.online && onlineHooks.lobbyInfo?.().status === 'OFFLINE') {
      // lost the lobby mid-duel: leave the online duel locally and settle back into the AI plaza
      onlineHooks.lobbyLeave?.();
      resumeLobby();
      ui.toast('Lobby connection lost, back in the plaza', 'breaker', 1700);
      return;
    }
    // The referee owns the simulation; the online client returns a predictable view + server events.
    const res = onlineHooks.step?.(dt, now) ?? null;
    if (res) {
      state = res.state;
      frozenVisual = state.hitstop > 0;
      if (res.events.length) handleSimEvents(res.events, state);
      if (state.phase === 'matchOver' && !matchOverShown) {
        matchOverShown = true;
        const score = `${state.f[0].roundsWon} – ${state.f[1].roundsWon}`;
        const tag = lobbyDuel?.online ? `, lobby duel vs ${lobbyDuel.name}` : '';
        ui.showResult(state.winner, [CHAR_NAMES[state.f[0].char], CHAR_NAMES[state.f[1].char]], true, `${score}, ${arenaTag()}, online, ${onlineHooks.info?.().ping ?? 0} ms${tag}`, !!lobbyDuel);
      }
      if (state.phase !== 'matchOver') updateTouchVisibility();
    }
  } else if (st && mode !== 'menu') {
    frozenVisual = st.hitstop > 0;
    const slow = st.phase === 'finisher' ? 0.22 : 1;
    acc += dt * slow;
    let steps = 0;
    while (acc >= SCREEN_TICK && steps < 6) {
      let masks: [number, number] = [0, 0];
      if (debugMasks) masks = debugMasks;
      else if (mode === 'ai') masks = [input.getMask(0), ai.think(st, 1)];
      else masks = [input.getMask(0), input.getMask(1)];
      const boost = admin.ok && mode === 'ai' && !debugMasks ? admin.pow : null, was = boost ? boostBefore(st, 0, boost) : 0;
      const evs = Sim.stepMatch(st, masks); if (boost) boostAfter(st, 0, boost, was);
      handleSimEvents(evs, st);
      acc -= SCREEN_TICK; steps++;
      if (st.phase === 'matchOver') break;
    }
    if (acc > SCREEN_TICK * 6) acc = 0;
    if (st.phase === 'matchOver' && !matchOverShown) {
      matchOverShown = true;
      const w = st.winner;
      const score = `${st.f[0].roundsWon} – ${st.f[1].roundsWon}`;
      const detail = lobbyDuel ? `${score}, ${arenaTag()}, plaza duel vs ${lobbyDuel.name}` : `${score}, ${arenaTag()}, ${mode === 'local' ? 'Two players' : 'One on one'}`;
      ui.showResult(w, [CHAR_NAMES[st.f[0].char], CHAR_NAMES[st.f[1].char]], false, detail, !!lobbyDuel);
      if (lobbyDuel && !lobbyDuel.online) { lobby.finishDuel(lobbyDuel.actorId, w === 0 ? 'sit' : 'taunt'); plaza.fought(w === 0); if (w === 0 && plaza.streak > 1) ui.toast(`${plaza.streak} in a row. The next one is better.`, 'breaker', 2400); }
    }
    if (st.phase !== 'matchOver') updateTouchVisibility();
  } else {
    // menu diorama animates slowly
    menuScene.tick += Math.max(1, dt * 60);
    if (menuScene.phase === 'intro') menuScene.f[0].stateTicks += 1;
  }
  const view = state ?? menuScene;
  if (state && mode !== 'menu' && mode !== 'roam') {
    ui.setHudFighters(view.f[0].char, view.f[1].char);
    ui.updateHUD(state, { online: mode === 'online' ? onlineHooks.info?.() ?? { ping: 0, status: 'LIVE' } : null, me: mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0 });
  }
  fx.update(frozenVisual ? dt * 0.12 : dt * (view.phase === 'finisher' ? 0.4 : 1));

  // awakened fighters dim the location behind them
  const anyAwake = view.f.some((f) => f.awakenTicks > 0);
  awakenAmt = lerp(awakenAmt, anyAwake ? 1 : 0, 1 - Math.exp(-dt * 2.6));

  if (st) {
    if (st.phase === 'finisher' || (st.phase === 'roundOver' && koReal < 1.15)) koReal += dt;
    const fbTarget = st.phase === 'finisher' || (st.phase === 'roundOver' && koReal < 1.15 && st.winner >= 0 && st.f[st.winner === 0 ? 0 : 1].roundsWon > 0 && st.f[st.winner === 0 ? 1 : 0].hp <= 0) ? 1 : 0;
    finalBlow = lerp(finalBlow, fbTarget, 1 - Math.exp(-dt * (fbTarget ? 5.5 : 2.8)));
  } else {
    finalBlow = lerp(finalBlow, 0, 1 - Math.exp(-dt * 3));
  }

  // camera (roam zooms smoothly into first person when the orbit distance gets very small)
  roamFirstPerson = mode === 'roam' && orbit.first;
  updateCamera(view, dt, time);

  // audio tension
  let inten = 0;
  if (st && mode !== 'menu' && mode !== 'roam') {
    const maxMeter = Math.max(st.f[0].meter, st.f[1].meter) / 100;
    const anyAw = st.f[0].awakenTicks > 0 || st.f[1].awakenTicks > 0;
    const lowHp = 1 - Math.min(st.f[0].hp, st.f[1].hp) / 100;
    inten = clamp(0.12 + maxMeter * 0.38 + (anyAw ? 0.55 : 0) + lowHp * 0.28 + finalBlow * 0.25, 0, 1);
  }
  if (Math.abs(inten - lastIntensity) > 0.04) { lastIntensity = inten; audio.setIntensity(inten); }
}

// Debug-only camera hold (used for close-up screenshots through window.__LEAK__.cam).
let camOverride: { pos: Vec3; target: Vec3; fov: number; lock: boolean } | null = null;
/** Through the fighter's eyes, right always means forward, whichever side of the opponent they stand on. */
function eyeKeys(mask: number, me: 0 | 1): number {
  if (!orbit.first || !state || state.f[1 - me].x >= state.f[me].x) return mask;
  return (mask & ~(Sim.IN_LEFT | Sim.IN_RIGHT)) | (mask & Sim.IN_LEFT ? Sim.IN_RIGHT : 0) | (mask & Sim.IN_RIGHT ? Sim.IN_LEFT : 0);
}
input.remap = (m) => (mode === 'ai' ? eyeKeys(m, 0) : mode === 'online' ? eyeKeys(m, (onlineHooks.side?.() ?? 0) as 0 | 1) : m);
let gaze: [number, number] = [0, 0];
const eye = new FirstPerson(); let outPos: Vec3 = [0, 2, 6], outTar: Vec3 = [0, 1, 0], outFov = 48; // the third-person rig underneath first person
function updateCamera(view: Sim.MatchState, dt: number, time: number) {
  if (input.consumeKey('KeyV') && (mode === 'roam' || mode === 'ai' || mode === 'online')) orbit.toggleFirst();
  if (!camOverride?.lock) { camPos = outPos; camTarget = outTar; camFov = outFov; }
  rigCamera(view, dt, time);
  if (camOverride?.lock) return;
  outPos = camPos; outTar = camTarget; outFov = camFov;
  // zoomed all the way in: look out of the fighter's own eyes, and step outside for falls and finishers
  let on = false, go = 0, yaw = orbit.yaw, f = null as ReturnType<typeof stage.body>;
  if (mode === 'roam') { on = orbit.first; f = stage.body(0); }
  else if (state && (mode === 'ai' || mode === 'online')) {
    const me = mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0, own = state.f[me], opp = state.f[1 - me]; f = stage.body(me as 0 | 1);
    orbit.quiet += dt;
    if (orbit.first && orbit.quiet > 0.8) { // look back at the opponent, up or down with them too
      const k = 1 - Math.exp(-dt * 7), want = clamp(Math.atan2(own.y - opp.y + 0.3, Math.max(0.9, Math.abs(opp.x - own.x))), -0.9, 0.8) + 0.17; orbit.yaw -= Math.atan2(Math.sin(orbit.yaw), Math.cos(orbit.yaw)) * k; orbit.pitch += (want - orbit.pitch) * k;
    }
    yaw = (opp.x >= own.x ? 0 : Math.PI) + orbit.yaw; on = orbit.first && state.phase === 'fight' && own.hp > 0; go = own.rag ? 1 : 0;
  }
  const fight = mode !== 'roam';
  if (orbit.eyes) { orbit.minPitch = orbit.first ? -1.1 : fight ? 0.02 : -0.5; orbit.maxPitch = orbit.first ? 1.2 : 1.12; if (!orbit.first) orbit.pitch = clamp(orbit.pitch, orbit.minPitch, orbit.maxPitch); }
  if (f) f.guard = fight; const k = eye.step(f, on, dt, yaw, orbit.pitch - (fight ? 0.17 : 0), go); gaze = [k, eye.lid]; if (k <= 0) return;
  const e = eye.at, g = eye.dir, a: Vec3 = [e.x, e.y, e.z], b: Vec3 = [e.x + g.x * 3, e.y + g.y * 3, e.z + g.z * 3];
  camPos = outPos.map((v, i) => lerp(v, a[i], k)) as Vec3; camTarget = outTar.map((v, i) => lerp(v, b[i], k)) as Vec3; camFov = lerp(outFov, eyeFov(renderer.width / renderer.height), k); camRoll = lerp(camRoll, eye.roll, k);
}
function rigCamera(view: Sim.MatchState, dt: number, time: number) {
  if (camOverride && camOverride.lock) {
    camPos = [camOverride.pos[0], camOverride.pos[1], camOverride.pos[2]];
    camTarget = [camOverride.target[0], camOverride.target[1], camOverride.target[2]];
    camFov = camOverride.fov; camRoll = 0;
    return;
  }
  const cw = renderer.width / renderer.dpr, ch = renderer.height / renderer.dpr;
  const aspect = Math.max(0.3, cw / Math.max(1, ch));
  const portrait = aspect < 0.92;
  let desPos: Vec3, desTar: Vec3, desRoll = 0, desFov = 42, speed = 8.5;
  if (mode === 'roam') {
    // free-look orbit camera: third person zoomed out, blending smoothly into first person when zoomed all the way in
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    const fx = Math.cos(orbit.yaw), fz = Math.sin(orbit.yaw);
    const back = cityReach(roam.x, roam.z, -fx, -fz, (orbit.first ? 4.6 : orbit.dist) * cp) / cp; // a wall behind the player pushes the camera in
    const near = clamp01((2.6 - back) / 2); // and up over the shoulder
    const hx = Math.sin(roam.yaw), hz = Math.cos(roam.yaw);
    const tpPos: Vec3 = [
      roam.x - fx * back * cp,
      Math.max(0.4, 1.55 + back * sp + 0.35) + near * 0.35 + roam.lift,
      roam.z - fz * back * cp,
    ];
    const reachOut = 1 - near, tpTar: Vec3 = [roam.x + hx * 1.1 * reachOut + fx * (0.4 + near * 5), 1.4 + roam.lift + orbit.pitch * 0.2 - near * 0.3, roam.z + hz * 1.1 * reachOut + fz * (0.4 + near * 5)];
    desPos = tpPos; desTar = tpTar; desFov = portrait ? 58 : 48; speed = orbit.dragging ? 18 : 11;
  } else if (mode === 'menu' || !state) {
    const sw = Math.sin(time * 0.11), sw2 = Math.sin(time * 0.07 + 1.0);
    if (!ui.selectOpen) { // title screen: one fighter, large, beside the menu
      const f = menuScene.f[0].x;
      desPos = portrait ? [f + 1.5 + sw * 0.2, 1.35, 4.9] : [f + 1.35 + sw * 0.25, 1.32 + sw2 * 0.05, 3.75]; desTar = portrait ? [f, 0.62, 0] : [f - (innerHeight <= 520 ? 1.42 : 0.92), 1.08, 0]; desFov = portrait ? 44 : 38; // a phone on its side: clear of the portraits
    } else if (portrait) {
      desPos = [0.05 + sw * 0.25, 1.55 + sw2 * 0.05, 7.9 + sw * 0.18];
      desTar = [0.0, 1.26, 0.0];
      desFov = 44;
    } else {
      desPos = [-0.62 + sw * 0.22, 1.72 + sw2 * 0.04, 8.9 + sw * 0.16];
      desTar = [-0.62, 1.12, 0.0];
      desFov = 36;
    }
    speed = 1.1;
    desRoll = Math.sin(time * 0.05) * 0.010;
  } else {
    // Fight camera: soft follow behind the player's own fighter, free orbit offsets from drag / touch.
    const st = view;
    const me = mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0;
    const own = st.f[me], opp = st.f[1 - me];
    const sep = Math.abs(own.x - opp.x);
    const dirSign = opp.x >= own.x ? 1 : -1;
    const baseYaw = dirSign > 0 ? -0.78 : Math.PI + 0.78;
    const yaw = baseYaw + orbit.yaw;
    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    const pitch = clamp(orbit.pitch + 0.05, 0.04, 1.08);
    const dist = (orbit.first ? 4.9 : orbit.dist) + sep * 0.12 + (portrait ? 0.8 : 0);
    let lift = 0, awF = 0;
    for (const f of st.f) {
      if (f.rag) lift = Math.max(lift, clamp((f.rag.joints.chest[1] - 1.4) * 0.32, 0, 1.3));
      if (f.awakenTicks > 0 || f.state === 'awaken') awF = 1;
    }
    let px = own.x - fx * dist * Math.cos(pitch);
    let pz = -fz * dist * Math.cos(pitch);
    let py = 1.28 + Math.sin(pitch) * dist + 0.45 + lift * 0.3 + awF * 0.05;
    let tx = own.x + (opp.x - own.x) * 0.45 + fx * 0.55;
    let ty = 1.1 + lift * 0.45 + awF * 0.04 - sep * 0.012;
    let tz = fz * 0.55;
    if (st.phase === 'intro') {
      const k = 1 - clamp01(st.phaseTicks / 128);
      tx = lerp(tx, (own.x + opp.x) * 0.5 + fx * 0.5, k * 0.55);
      ty = lerp(ty, 1.3, k * 0.5);
      pz += k * 1.2;
    }
    if (st.phase === 'finisher') {
      const p = clamp01(st.phaseTicks / 44);
      const e = easeInOut(clamp01(p * 1.6));
      tx = lerp(tx, (own.x + opp.x) * 0.5 + fx * 0.3, e * 0.6);
      ty = lerp(ty, 1.15 + lift * 0.5, e);
      py = lerp(py, py - 0.25, e);
      desRoll = lerp(0, -0.05 + 0.04 * Math.sin(p * 3.0), e);
    }
    desPos = [clamp(px, -15.0, 15.0), py, clamp(pz, -6.0, 16.0)];
    desTar = [tx, ty, tz];
    desFov = portrait ? 57 : 47;
    speed = orbit.dragging ? 15 : 8.5;
  }
  const k = 1 - Math.exp(-dt * speed);
  camPos = [lerp(camPos[0], desPos[0], k), lerp(camPos[1], desPos[1], k), lerp(camPos[2], desPos[2], k)];
  if (mode === 'roam') { // the smoothed camera may lag behind a corner: never let it end up inside a wall
    const dx = camPos[0] - roam.x, dz = camPos[2] - roam.z, d = Math.hypot(dx, dz);
    if (d > 0.35) { const m = Math.min(d, 9, cityReach(roam.x, roam.z, dx / d, dz / d, d)); camPos[0] = roam.x + (dx / d) * m; camPos[2] = roam.z + (dz / d) * m; }
  }
  camTarget = [lerp(camTarget[0], desTar[0], k), lerp(camTarget[1], desTar[1], k), lerp(camTarget[2], desTar[2], k)];
  camRoll = lerp(camRoll, desRoll, k);
  camFov = lerp(camFov, desFov, k);
}

const DEBUG_NO_RENDER = new URLSearchParams(location.search).has('norender');
let debugMasks: [number, number] | null = null;
let debugClock = 5000;
let debugPaused = new URLSearchParams(location.search).has('pause');
renderer.stage = new URLSearchParams(location.search).get('stage') ?? '';
function animate(dt: number, time: number) {
  if (mode === 'bg') { battle.arena.update(time); if (battle.street) { city.update(roam.x, roam.z); kit.update(plaza, 0); } else kit.group.visible = false; return; }
  kit.group.visible = mode === 'roam' && city.group.visible; kit.update(plaza, dt);
  city.update(mode === 'roam' ? roam.x : 0, mode === 'roam' ? roam.z : 0);
  const view = state ?? menuScene;
  if (state && mode !== 'menu' && mode !== 'roam' && state.hitstop <= 0) duelFrame(state, fx, stage, dt);
  // lobby walkers render in ROAM and keep walking behind a plaza duel
  const lobbyActive = lobby.actors.length > 0 && (mode === 'roam' || !!(lobbyDuel && state));
  menuTurnNow += (menuTurn - menuTurnNow) * (1 - Math.exp(-dt * 7)); paintEffects();
  stage.update({
    looks: looksNow(), turn: menuTurnNow,
    dt, time, view, mode, roamChar, solo: mode === 'menu' && !ui.selectOpen, frozen: !!state && state.hitstop > 0,
    lobby: lobbyActive ? {
      playerX: roam.x, playerZ: roam.z, playerYaw: roam.yaw, playerSpeed: roam.speed, playerMoving: roam.moving,
      playerEmote, playerEmoteT, playerY: roam.y, playerAir: roam.air, playerAct: roam.act, playerFace: roamFirstPerson ? Math.PI / 2 - orbit.yaw : null,
      actors: lobby.actors, duelActive: !!lobbyDuel, hiddenId: lobbyDuel?.actorId ?? null,
    } : null,
  });
}
// ------- weather and music -------
let rainT = 0, rainNow = true, rainOn = true; try { rainOn = localStorage.getItem('leak.rain') !== '0'; } catch { /* private window */ }
function setRain(on: boolean) { rainOn = on; ui.setRain(on); try { localStorage.setItem('leak.rain', on ? '1' : '0'); } catch { /* private window */ } }
let boltT = 0, boltAt = 14, boltAge = 9;
/** Distant lightning: one soft pulse every half minute or so, with the thunder a couple of seconds behind it. */
function weather(dt: number): number {
  const said = mode === 'roam' || lobbyDuel?.online ? onlineHooks.lobbyInfo?.().rain : undefined; rainNow = said ? said === 'on' : rainOn; admin.tick();
  const amount = rainNow ? Math.min(1, STAGES[stageId].rain) : 0; audio.setRain(amount); audio.music.scene(mode === 'menu' || (mode === 'roam' && !lobbyDuel) ? 'calm' : 'fight');
  boltAge += dt; if (amount < 0.7 || !dt) return 0; boltT += dt;
  if (boltT > boltAt) { boltT = 0; boltAt = STAGES[stageId].rain > 1 ? 6 + Math.random() * 9 : 22 + Math.random() * 26; boltAge = 0; const far = 0.9 + Math.random() * 1.8; window.setTimeout(() => audio.play('thunder', { power: 0.75 - far * 0.18 }), far * 1000); }
  return Math.min(1, boltAge * 14) * Math.exp(-boltAge * 5.5) * (reduceMotion.matches ? 0.15 : 0.55);
}
function render(now: number) {
  if (DEBUG_NO_RENDER) return;
  const time = now / 1000;
  const view = state ?? menuScene;
  const aspect = Math.max(0.3, window.innerWidth / Math.max(1, window.innerHeight));
  const midX = (view.f[0].x + view.f[1].x) / 2;
  const { shake, punch: zoom } = fx;
  // Reduced motion keeps a gentler version of shake, zoom punch and screen flash.
  const calm = reduceMotion.matches ? 0.28 : 1;
  const cam: Camera = {
    pos: [camPos[0] + (Math.random() - 0.5) * shake * 0.34 * calm, camPos[1] + (Math.random() - 0.5) * shake * 0.28 * calm, mode === 'bg' ? camPos[2] + (Math.random() - 0.5) * shake * 0.3 * calm : camPos[2] * (1 - zoom * 0.14 * calm)],
    target: [camTarget[0] + (Math.random() - 0.5) * shake * 0.12 * calm, camTarget[1] + (Math.random() - 0.5) * shake * 0.1 * calm, camTarget[2]],
    fov: ((camFov - zoom * 2.4 * calm) * Math.PI) / 180,
    roll: camRoll + (Math.random() - 0.5) * shake * 0.015 * calm,
  };
  const me = mode === 'bg' ? battle.world?.f[0] : null, bg: [number, number] | null = me ? [me.x, me.z] : null;
  const env: FrameEnv = {
    time, rainTime: (rainT += dispDt * (mode === 'bg' ? battle.still : 1)), camera: cam, aspect,
    flash: 0, flashColor: fx.neg > 0 ? (fx.negC.map((c) => Math.min(1, c / Math.max(...fx.negC))) as [number, number, number]) : [1, 1, 1], neg: Math.min(1, fx.neg / 0.12) * (reduceMotion.matches ? 0.2 : 1),
    shadows: bg ? [bg[0], 999] : mode === 'roam' ? [roam.x, 999] : [view.f[0].x, view.f[1].x],
    shadowY: bg ? [bg[1], 999] : mode === 'roam' ? [roam.z, 999] : [clamp(view.f[0].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2), clamp(view.f[1].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2)],
    focus: bg ?? (mode === 'roam' ? [roam.x, roam.z] : [midX, 0]),
    exposure: 1, bloom: finalBlow * 0.12 + zoom * 0.04,
    finalBlow, dim: 1 - awakenAmt * 0.25 - finalBlow * 0.3, soft: mode === 'menu' ? 1.6 : 0.4, lights: fx.pointLights,
    rain: rainNow ? 1 : 0, ground: bg ? ({ roof: 'roof', freight: 'train', station: 'none', plaza: 'flat' } as const)[battle.opts.map] : 'flat', bolt: weather(dispDt), eyes: camOverride?.lock ? 0 : gaze[0], lid: gaze[1],
  };
  if (dispDt > 0) animate(dispDt, time);
  renderer.render(env);
}

function frame(now: number) {
  requestAnimationFrame(frame);
  if (!lastTime) lastTime = now;
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = clamp(rawDt, 0.0001, 0.05);
  const t0 = performance.now();
  if (!debugPaused) { update(dt, now); dispDt = dt; } else dispDt = 0;
  render(now);
  const work = performance.now() - t0;
  // js update+render cost + rAF cadence
  frameMsAcc += rawDt * 1000; frameMsWorst = Math.max(frameMsWorst, rawDt * 1000); frameCount++; framesTotal++;
  if (frameCount >= 30) {
    msValue = frameMsAcc / frameCount; worstMsValue = frameMsWorst; fpsValue = 1000 / msValue;
    frameMsAcc = 0; frameMsWorst = 0; frameCount = 0;
    // Adaptive quality: keep native resolution (sharpness wins) and lower effect cost instead.
    // Recovers to the device's baseline tier when frames are fast again.
    if (!DEBUG_DPR) {
      const tier = renderer.qualityTier;
      if (msValue > 29) {
        slowSamples++; fastSamples = 0;
        if (slowSamples >= 2 && tier < 2) { renderer.setQuality(tier + 1); slowSamples = 0; }
      } else if (msValue < 20.5) {
        fastSamples++; slowSamples = 0;
        if (fastSamples >= 5 && tier > renderer.minQualityTier) { renderer.setQuality(tier - 1); fastSamples = 0; }
      } else { slowSamples = 0; fastSamples = 0; }
    }
  }
  void work;
}

// ------- input gestures / audio unlock -------
input.onGesture = () => {
  if (!audio.unlocked) {
    audio.unlock().then(() => { audio.setAmbience(true); audio.setMuted(soundMuted); if (lastIntensity >= 0) audio.setIntensity(lastIntensity); }).catch(() => {});
  } else {
    audio.setAmbience(true);
  }
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mode !== 'bg') {
    if (ui.emoteOpen) ui.closeEmotes();
    else if (ui.selectOpen) ui.closeSelect();
    else if (ui.endOpen) ui.closeEndless(); else if (ui.ostOpen) ui.closeOst(); else if (ui.styling) ui.closeStyle();
    else if (ui.onlineOpen) { onlineHooks.cancel?.(); ui.closeOnlinePanel(); ui.resetOnlineForm(); }
    else if (mode !== 'menu') leaveMatch();
  }
  if (e.code === 'KeyM' && e.shiftKey) toggleSound();
});
window.addEventListener('blur', () => { acc = 0; });

// ------- online hook surface & debug API -------
export interface OnlineBridge {
  open?: () => void; create?: () => void; join?: (code: string) => void; cancel?: () => void; masks?: () => [number, number];
  info?: () => { ping: number; status: string };
}
declare global {
  interface Window {
    __LEAK__: {
      unlocks: typeof unlocks;
      start: (m: 'ai' | 'local', p1?: number, p2?: number) => void; menu: () => void;
      startRoam: (p1?: number) => void; startFight: () => void; roamState: () => typeof roam;
      lobby: () => Lobby; city: City; plaza: Plaza; lobbyDuel: () => LobbyDuelState | null; lobbyInfo: () => LobbyInfo | null; lobbyDebug: () => unknown;
      emote: (id: EmoteId) => void; challenge: (id?: string) => void; resumeLobby: () => void;
      info: () => { render: { calls: number; triangles: number } };
      look: (yaw: number, pitch: number, dist: number) => void; resetCam: () => void;
      state: () => Sim.MatchState | null; view: () => Sim.MatchState;
      perf: () => { fps: number; ms: number; worstMs: number; frames: number; dpr: number; w: number; h: number };
      loading: () => boolean;
      setMeter: (p1: number, p2: number) => void;
      setHp: (p1: number, p2: number) => void;
      awaken: (who: 0 | 1) => void;
      input: InputManager; ui: UI; fx: VFX; onlineBridge: OnlineBridge; orbit: OrbitLook; stage: FighterStage; battle: Battle; startBattle: (o?: Partial<BattleOpts>) => Promise<void>;
      cam: (pos: Vec3 | null, target?: Vec3, fov?: number, lock?: boolean) => void;
      pause: (p: boolean) => void;
      /** advance paused play by n fixed frames with the given inputs */
      step: (n: number, p1?: number, p2?: number) => void;
      forcePhase?: (p: any) => void;
    };
  }
}
window.__LEAK__ = {
  unlocks,
  start: (m, p1, p2) => startMatch(m, (p1 ?? 0) as CharId, (p2 ?? (m === 'ai' || m === 'local' ? 1 : 0)) as CharId),
  menu: () => leaveMatch(),
  startRoam: (p1) => startRoam((p1 ?? 0) as CharId),
  startFight: () => { if (mode === 'roam') quickChallenge(); },
  roamState: () => roam,
  lobby: () => lobby, city, plaza,
  lobbyDuel: () => lobbyDuel,
  lobbyInfo: () => onlineHooks.lobbyInfo?.() ?? null,
  lobbyDebug: () => onlineHooks.lobbyDebug?.() ?? null,
  emote: (id) => playEmote(id),
  challenge: (id) => {
    if (mode !== 'roam' || lobbyDuel) return;
    if (id) { const a = lobby.actor(id); if (a) { startLobbyDuel(a); return; } }
    const near = lobby.nearest(roam.x, roam.z, 99);
    if (near) startLobbyDuel(near.actor);
  },
  resumeLobby: () => resumeLobby(),
  info: () => renderer.webgl.info,
  look: (yaw, pitch, dist) => { orbit.yaw = yaw; orbit.pitch = Math.max(orbit.minPitch, Math.min(orbit.maxPitch, pitch)); orbit.setDist(dist); },
  resetCam: () => resetCamera(),
  state: () => state,
  view: () => state ?? menuScene,
  perf: () => ({ fps: fpsValue, ms: msValue, worstMs: worstMsValue, frames: framesTotal, dpr, w: renderer.width, h: renderer.height }),
  loading: () => loadingBusy || (!!document.getElementById('loader') && !document.getElementById('loader')!.classList.contains('done')),
  setMeter: (p1, p2) => { if (state) { state.f[0].meter = p1; state.f[1].meter = p2; } },
  setHp: (p1, p2) => { if (state) { state.f[0].hp = p1; state.f[1].hp = p2; } },
  awaken: (who) => { if (state) { state.f[who].meter = 100; state.f[who].buf |= Sim.IN_AWAKEN; state.f[who].bufTicks = 9; } },
  input, ui, fx, onlineBridge: onlineHooks, orbit, stage, battle, startBattle: (o) => startBattle({ char: 0, bots: 5, level: 1, minutes: 5, training: false, hazards: true, ...o }),
  pause: (p) => { debugPaused = p; },
  step: (n, p1 = 0, p2 = 0) => {
    debugMasks = [p1, p2]; acc = 0;
    for (let i = 0; i < n; i++) { debugClock += 1000 / 60; update(1 / 60 + 1e-6, debugClock); animate(1 / 60, debugClock / 1000); if (mode === 'bg') for (const b of battle.view.bodies) b.f.refreshBones(); else for (const k of [0, 1] as const) stage.body(k)?.refreshBones(); }
    debugMasks = null;
  },
  cam: (pos, target, fov, lock = true) => {
    if (!pos) { camOverride = null; return; }
    camOverride = { pos, target: target ?? [0, 1.4, 0], fov: fov ?? 38, lock };
    if (lock) { camPos = [...pos]; camTarget = [...camOverride.target]; camFov = camOverride.fov; camRoll = 0; }
  },
};
// Expose a couple of helpers for online module integration.
(window as any).__leakStartOnlineMatch = () => { startMatch('online'); };
(window as any).__leakLeave = () => leaveMatch();
(window as any).__leakHandleEvents = handleSimEvents;
(window as any).__leakSetMode = (m: Mode) => { mode = m; };
(window as any).__leakUI = ui;

attachOnline(onlineHooks, {
  ui, input, onEnterMatch: () => { startMatch('online'); },
  lobbyWarp: (x, z) => { roam.x = x; roam.z = z; roam.vx = roam.vz = 0; ui.toast('An admin moved you', 'breaker', 1600); }, lobbyNotice: (t) => ui.toast(t, 'breaker', 5200),
  lobbyLocal: () => ({ x: roam.x, z: roam.z, yaw: roam.yaw, emote: playerEmote, emoteT: playerEmoteT }),
});

resize();
ui.setArenaLabel(STAGES[stageId].name);
admin.init(uiRoot, {
  act: (a) => battle.act(a), where: () => (mode === 'bg' ? 'bg' : mode === 'menu' ? 'menu' : mode === 'roam' ? 'roam' : 'duel'), lobby: () => onlineHooks.lobbyInfo?.() ?? null, pos: () => roam, free: () => { if (mode === 'bg') battle.freeMouse(); },
  seat: () => { const l = onlineHooks.lobbyInfo?.(); return l?.online && l.you && l.seat ? { id: l.you, seat: l.seat } : null; }, goTo: (x, z) => { if (mode === 'roam') [roam.x, roam.z] = [x, z]; },
});
ui.setRain(rainOn); audio.music.onTrack = (n) => { ui.setBeat(audio.music.index); battle.hud.beat(n); }; ui.setBeat(audio.music.index);
ui.showMenu();
requestAnimationFrame(frame);

// First-load screen: real GLB download bytes, then the first rendered menu frame.
async function startBootLoad() {
  const run = ++loadRun;
  ui.showLoader(nextTip(), 2, 'Loading assets');
  const assets = stage.load(renderer.scene, (loaded, total) => {
    if (run !== loadRun) return;
    const frac = total > 0 ? Math.max(0, Math.min(1, loaded / total)) : 0;
    ui.setLoader(4 + frac * 72, 'Loading assets');
  });
  await assets;
  await setStage(stageId, (f) => { if (run === loadRun) ui.setLoader(76 + f * 18, 'Opening ' + arenaTag()); });
  if (run !== loadRun) return;
  ui.setLoader(96, 'Ready');
  await nextFrame();
  if (run !== loadRun) return;
  ui.setLoader(100, 'Ready');
  ui.hideLoader();
}
startBootLoad();
