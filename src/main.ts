// LEAK — main game loop, free-look camera, roam mode, effects/audio routing and local modes.
import { ThreeRenderer } from './engine/renderer3d';
import type { FrameEnv, Camera, PointLight } from './engine/renderApi';
import { Vec3, clamp, clamp01, lerp, easeInOut, v3 } from './engine/math';
import { InputManager } from './input';
import { OrbitLook } from './orbit';
import { UI } from './ui';
import { audio } from './audio';
import { AIController } from './game/ai';
import { FX } from './game/fx';
import { buildArena, resetArena, smashProps, stepArena } from './game/arena';
import { buildFighterVisual } from './game/fighterVisual';
import { FighterStage } from './game/characters';
import { CHAR_NAMES, CharId, MOVES } from './game/moves';
import { attachOnline, LobbyInfo, OnlineHooks } from './online';
import { Lobby, LobbyActor, CHALLENGE_RANGE, ROAM, EMOTE_DUR, isEmote, EmoteId, RemoteActor } from './lobby';
import * as Sim from './sim';

type Mode = 'menu' | 'ai' | 'local' | 'online' | 'roam';

const SUN_DIR: Vec3 = v3.norm([0.34, 0.72, 0.6]);
const SUN_COLOR: Vec3 = [0.72, 0.88, 1.28];
const SUN_DIR_DAY: Vec3 = v3.norm([0.38, 0.7, 0.62]);
const SUN_COLOR_DAY: Vec3 = [0.84, 0.94, 1.18];
const SCREEN_TICK = 1 / 60;

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const renderer = new ThreeRenderer(canvas);
const stage = new FighterStage();
const orbit = new OrbitLook(canvas);
const input = new InputManager();
const audioFX = new FX();
const ui = new UI(uiRoot, {
  onStartAI: (p1, p2) => startMatch('ai', p1 as CharId, p2 as CharId),
  onStartRoam: (p1) => startRoam(p1 as CharId),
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
  onToggleArena: () => toggleArena(),
  onPreview: (p1, p2) => setMenuPreview(p1 as CharId, p2 as CharId),
});
input.setupTouch(uiRoot.querySelector('#touch') as HTMLElement);

// Hooks filled by the online client module when it attaches at the bottom of this file.
const onlineHooks: OnlineHooks = {};

// ------- loading screen orchestration (real asset bytes + real scene frames) -------
const PLAY_TIPS = [
  'Press S just before a hit lands for a perfect parry.',
  'Awakening spends the whole meter. Press Q when it is full.',
  'Shift air-dashes once per jump.',
  'Heavy hits smash crates and cars.',
  'In LOCAL 2P, Player 2 moves with the arrow keys.',
  'In ROAM, press F near another fighter to start a duel.',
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

function setMenuPreview(p1: CharId, p2: CharId) {
  menuScene.f[0].char = p1; menuScene.f[1].char = p2;
  const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
  Sim.resetFighterForRound(menuScene.f[0], narrow ? -1.15 : -0.95, 1);
  Sim.resetFighterForRound(menuScene.f[1], narrow ? 1.18 : 0.98, -1);
}
const audChar = (c: CharId): 'rook' | 'cable' | 'blastforge' | 'cipher' => c === 0 ? 'rook' : c === 1 ? 'cable' : c === 2 ? 'blastforge' : 'cipher';

const particleBuf = new Float32Array(2600 * 8);
const hitFlash: [number, number] = [0, 0];
const awakenBurst: [number, number] = [0, 0];
let camPos: Vec3 = [0, 1.5, 6.7];
let camTarget: Vec3 = [0, 1.25, 0];
let camRoll = 0;
let camFov = 40;
let shake = 0;
let zoom = 0;
let flashScreen = 0;
let flashColor: Vec3 = [1, 1, 1.3];
let finalBlow = 0;
let koReal = 0;
let tintCur: Vec3 = [0, 0, 0];
let awakenAmt = 0;
let lastIntensity = -1;
let touchUI = false;
let arenaVariant: 'plaza' | 'roof' = 'plaza';
let dispDt = 0;

// ------- roam (free walk) state -------
interface LobbyDuelState { id: string; name: string; char: CharId; online: boolean; actorId: string | null; }
const roam = { x: 0, z: 10.6, yaw: Math.PI, vx: 0, vz: 0, speed: 0, moving: false };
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
if (QUERY.get('arena') === 'roof') arenaVariant = 'roof';
// Only honour ?dpr= when the value is actually present (an empty param must never force a low render scale).
const DPR_PARAM = parseFloat(QUERY.get('dpr') ?? '');
const DEBUG_DPR = Number.isFinite(DPR_PARAM) ? Math.max(0.25, Math.min(MAX_DPR, DPR_PARAM)) : 0;

function arenaTag(): string { return arenaVariant === 'plaza' ? 'PLAZA 09' : 'ROOFTOP 07'; }
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function toggleArena() {
  arenaVariant = arenaVariant === 'plaza' ? 'roof' : 'plaza';
  resetArena(); audioFX.reset();
  if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
  ui.setArenaLabel(arenaVariant);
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
  const show = touchUI && (mode === 'roam' || inFight);
  ui.setTouchMode(mode === 'roam');
  ui.setTouchVisible(show);
}

function resetVisuals() {
  hitFlash[0] = hitFlash[1] = 0; awakenBurst[0] = awakenBurst[1] = 0;
  shake = 0; zoom = 0; flashScreen = 0; finalBlow = 0; koReal = 0;
  audioFX.reset();
  if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
  resetArena();
}

function defaultOrbitForFight() {
  const portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
  orbit.setLimits(2.1, 11.0, 0.02, 1.12);
  orbit.reset(0, portrait ? 0.24 : 0.17, portrait ? 6.4 : 4.9);
}
function roamOrbitLimits() { orbit.setLimits(0.05, 10.5, -0.5, 1.12); }
function resetCamera() {
  if (mode === 'roam') {
    roamOrbitLimits();
    const portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
    orbit.reset(Math.PI / 2 - roam.yaw, 0.22, portrait ? 5.6 : 4.9);
  } else if (mode !== 'menu') defaultOrbitForFight();
}

function startMatch(nextMode: 'ai' | 'local' | 'online', p1: CharId = 0, p2: CharId = 1, lobbyOpp?: LobbyDuelState) {
  mode = nextMode;
  lobbyDuel = lobbyOpp ?? null;
  if (!lobbyOpp) lobby.clear();
  if (nextMode === 'ai') aiChars = [p1, p2];
  if (nextMode === 'local') localChars = [p1, p2];
  state = Sim.createMatch(p1, p2, (Date.now() & 0xfffffff) | 1);
  ai = new AIController(1);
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
  ui.showLoader(nextTip(), 8, 'ARENA · ' + arenaTag());
  updateTouchVisibility();
  await nextFrame(); // frame 1: arena, fighters and fight camera render
  if (run !== loadRun) return;
  ui.setLoader(56, `FIGHTERS · ${CHAR_NAMES[p1]} VS ${CHAR_NAMES[p2]}`);
  await nextFrame(); // frame 2: rigs posed and HUD settled
  if (run !== loadRun) return;
  loadingBusy = false;
  ui.setLoader(100, 'READY');
  input.clearPressed();
  acc = 0;
  ui.hideLoader();
  updateTouchVisibility();
}

function startRoam(p1: CharId = 0) {
  if (loadingBusy) cancelLoading();
  if (mode === 'online') onlineHooks.cancel?.();
  mode = 'roam'; roamChar = p1;
  state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  resetVisuals();
  roam.x = 0; roam.z = 10.6; roam.yaw = Math.PI; roam.vx = 0; roam.vz = 0; roam.speed = 0; roam.moving = false;
  lobby.clear();
  lobby.reset(p1, minOthers());
  roamOrbitLimits();
  orbit.reset(-Math.PI / 2, 0.22, touchUI ? 5.4 : 4.9);
  const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
  camPos = [roam.x, 1.55 + orbit.dist * sp + 0.35, roam.z + orbit.dist * cp];
  camTarget = [roam.x, 1.45, roam.z - 0.9];
  input.clearPressed(); input.releaseTouch();
  ui.showRoam(); ui.setTouchMode(true);
  ui.setRoamNet('AI WALKERS');
  audio.setIntensity(0); lastIntensity = 0;
  updateTouchVisibility();
  lobbyJoinPending = true;
  onlineHooks.lobbyJoin?.(p1).then((ok) => {
    lobbyJoinPending = false;
    if (ok && mode === 'roam') ui.toast('PUBLIC LOBBY · WALK UP AND FIGHT', 'breaker', 1500);
  }).catch(() => { lobbyJoinPending = false; });
}

/** Back to free roam from a plaza / lobby duel (keeps the online lobby session alive). */
function resumeLobby() {
  mode = 'roam'; state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  resetVisuals();
  roam.x = 0; roam.z = 10.6; roam.yaw = Math.PI; roam.vx = 0; roam.vz = 0; roam.speed = 0; roam.moving = false;
  roamOrbitLimits();
  orbit.reset(-Math.PI / 2, 0.22, touchUI ? 5.4 : 4.9);
  input.clearPressed(); input.releaseTouch();
  ui.showRoam(); ui.closeEmotes(); ui.hideResult(); ui.setTouchMode(true);
  audio.setIntensity(0); lastIntensity = 0;
  updateTouchVisibility();
}

function leaveMatch() {
  cancelLoading();
  if (mode === 'online') onlineHooks.cancel?.();
  mode = 'menu'; state = null; matchOverShown = false; acc = 0;
  lobbyDuel = null; playerEmote = null; playerEmoteT = 0;
  lobby.clear(); lobbyJoinPending = false;
  input.clearPressed(); input.releaseTouch();
  ui.showMenu(); ui.hideResult(); ui.closeOnlinePanel(); ui.resetOnlineForm();
  setMenuPreview(0, 1);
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
      id: p.id, name: p.name, char: p.char, x: p.x, z: p.z, yaw: p.yaw,
      emote: isEmote(p.emote) ? p.emote : null, emoteT: p.emoteT, duel: p.duel !== null,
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
    if (!ok) { ui.toast('PUBLIC LOBBY NOT READY · TRY AGAIN', 'breaker', 1100); return; }
    ui.toast(`CHALLENGING ${actor.name}…`, 'breaker', 1000);
    return;
  }
  startMatch('ai', roamChar, actor.char, { id: actor.id, name: actor.name, char: actor.char, online: false, actorId: actor.id });
  ui.toast(`DUEL · ${actor.name}`, 'breaker', 900);
}

/** F / Enter / FIGHT NOW: fight the nearest fighter in range. */
function quickChallenge() {
  if (mode !== 'roam' || lobbyDuel) return;
  const near = lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE);
  if (near) { startLobbyDuel(near.actor); return; }
  ui.toast('WALK UP TO SOMEONE TO FIGHT', 'breaker', 1000);
}

/** Attack in the plaza: throws hands with whoever is in range. */
function lobbyAttack() {
  if (mode !== 'roam' || lobbyDuel) return;
  if (playerEmote) { playerEmote = null; playerEmoteT = 0; }
  const near = lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE);
  if (near) { startLobbyDuel(near.actor); return; }
  ui.toast('NO ONE IN RANGE · WALK CLOSER', 'breaker', 800);
}

function playEmote(id: EmoteId) {
  if (mode !== 'roam' || lobbyDuel) return;
  playerEmote = id; playerEmoteT = 0;
}

// ------- roam input / movement -------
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
  const sprint = input.anyDown('ShiftLeft', 'ShiftRight');
  const maxSpeed = sprint ? 6.0 : 4.8;
  const tvx = mag > 0.04 ? dx * mag * maxSpeed : 0;
  const tvz = mag > 0.04 ? dz * mag * maxSpeed : 0;
  const k = 1 - Math.exp(-dt * (mag > 0.04 ? 11 : 14));
  roam.vx = lerp(roam.vx, tvx, k); roam.vz = lerp(roam.vz, tvz, k);
  roam.x = clamp(roam.x + roam.vx * dt, ROAM.minX, ROAM.maxX);
  roam.z = clamp(roam.z + roam.vz * dt, ROAM.minZ, ROAM.maxZ);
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
  if (input.consumeKey('Digit1')) { playEmote('wave'); ui.closeEmotes(); }
  if (input.consumeKey('Digit2')) { playEmote('taunt'); ui.closeEmotes(); }
  if (input.consumeKey('Digit3')) { playEmote('sit'); ui.closeEmotes(); }
  if (input.consumeKey('Digit4')) { playEmote('cheer'); ui.closeEmotes(); }
  if (input.consumeKey('KeyR')) resetCamera();
  if (input.consumeKey('KeyF') || input.consumeKey('Enter')) quickChallenge();
  const atk = input.consumeKey('KeyJ') || input.consumeKey('KeyK') || input.consumeRoamAttack();
  if (atk) lobbyAttack();
  if (mode !== 'roam') return;
  // online lobby: real players join the plaza, and a server duel pulls us into the fight
  const info = refreshLobbyFromNet();
  if (info && info.duel && info.duel.mine && !info.duel.ended && !lobbyDuel) {
    startMatch('online', info.duel.youChar, info.duel.oppChar, { id: info.duel.oppId, name: info.duel.oppName, char: info.duel.oppChar, online: true, actorId: null });
    return;
  }
  lobby.step(dt, { playerX: roam.x, playerZ: roam.z, avoid: null, frozenId: null });
  const near = lobby.nearest(roam.x, roam.z, CHALLENGE_RANGE);
  ui.setRoamTarget(near ? `${near.actor.name} · ATTACK [J/K] OR F TO FIGHT` : null);
  const onlineN = info ? info.players.length + 1 : 0;
  ui.setRoamNet(lobbyJoinPending ? (touchUI ? 'JOINING…' : 'JOINING PUBLIC LOBBY…') : (info && info.online && info.status !== 'OFFLINE') ? (touchUI ? `PUBLIC · ${onlineN} ONLINE` : `PUBLIC LOBBY · ${onlineN} ONLINE`) : 'AI WALKERS');
}

// ------- event handling -------
function handleSimEvents(evs: Sim.SimEvent[], st: Sim.MatchState) {
  for (const ev of evs) {
    const midX = (st.f[0].x + st.f[1].x) / 2;
    const pan = clamp(midX / 11, -0.75, 0.75);
    const sideOf = (f: Sim.FighterState): 0 | 1 => (f === st.f[1] ? 1 : 0);
    switch (ev.type) {
      case 'round_start':
        ui.announce(`ROUND ${st.round}`, arenaTag(), 'round', 1250);
        audio.play('round_start', { power: 0.8 });
        break;
      case 'fight':
        ui.announce('FIGHT!', '', 'fight', 650);
        audio.play('ui_confirm', { power: 0.9 });
        if (arenaVariant === 'roof') audioFX.lightningTimer = Math.min(audioFX.lightningTimer, 1.1);
        break;
      case 'swing': {
        const f = st.f[ev.attacker];
        const mv = MOVES[f.char][ev.move];
        const heavy = ev.heavy || ev.move === 'heavy';
        // wind-up tell at the attacker's feet and hands, sized to the move's startup
        audioFX.windup(f.x, 0.3, f.facing, f.char, ev.move, f.awakenTicks > 0, mv.startup / 60, sideOf(f));
        audio.play(heavy ? 'whoosh_heavy' : 'whoosh_light', { char: audChar(f.char), pan, power: ev.move === 'heavy' ? 0.9 : ev.move === 'light3' ? 0.78 : 0.6 });
        break;
      }
      case 'strike': {
        const f = st.f[ev.attacker];
        // release trail lands on the exact active frame that the hitbox opens
        audioFX.strike(ev.x, ev.y, 0.3, f.facing, f.char, ev.move, f.awakenTicks > 0, sideOf(f));
        break;
      }
      case 'heavy_impact': {
        const f = st.f[ev.attacker];
        const cside = sideOf(f);
        if (f.char === 3) {
          // CIPHER Rewrite Step: the release FX is the glass cut itself; no default Rook tendril here
          audio.play('cipher_slash', { char: 'cipher', pan, power: 1 });
          shake = Math.min(2.4, shake + 0.32); zoom = Math.min(0.8, zoom + 0.12); flashScreen += 0.02;
          flashColor = cside === 1 ? [1.25, 0.42, 1.08] : [0.4, 1.2, 0.66];
        } else if (f.char === 1) {
          const ix = clamp(f.x + f.facing * 0.85, -11, 11);
          audioFX.slam(ix, -0.15, 1, 1, f.awakenTicks > 0);
          smashProps(ix, 3.4, 10, f.facing);
          audio.play('slam', { char: 'cable', pan, power: 1 });
          shake = Math.min(3.0, shake + 1.2); zoom = Math.min(0.9, zoom + 0.24); flashScreen += 0.03; flashColor = [0.6, 0.82, 1.25];
        } else if (f.char === 2) {
          // BLASTFORGE molten ground slam: heavy impact + leaves the burning patch
          const ix = clamp(f.x + f.facing * 1.1, -11, 11);
          audioFX.slam(ix, -0.15, 2, 1, f.awakenTicks > 0);
          smashProps(ix, 3.2, 9.5, f.facing);
          audio.play('slam', { char: 'blastforge', pan, power: 1 });
          shake = Math.min(3.0, shake + 1.1); zoom = Math.min(0.9, zoom + 0.22); flashScreen += 0.028; flashColor = [1.3, 0.62, 0.25];
        } else {
          const ix = clamp(f.x + f.facing * 1.3, -11, 11);
          audioFX.tendrilLaunch(ix, 1.3, f.facing, f.awakenTicks > 0);
          smashProps(ix, 3.0, 9, f.facing);
          audio.play('whoosh_heavy', { char: 'rook', pan, power: 0.8 });
          audio.play('land', { pan, power: 0.55 });
          shake = Math.min(2.8, shake + 0.7); zoom = Math.min(0.8, zoom + 0.16); flashScreen += 0.02; flashColor = [0.62, 0.34, 1.15];
        }
        break;
      }
      case 'jumpslam': {
        const f = st.f[ev.attacker];
        audioFX.jumpSlam(ev.x, f.facing);
        audio.play('land', { char: 'blastforge', pan, power: 0.85 });
        smashProps(ev.x, 1.7, 6, f.facing);
        shake = Math.min(2.4, shake + 0.5); zoom = Math.min(0.8, zoom + 0.14); flashScreen += 0.02; flashColor = [1.3, 0.62, 0.25];
        break;
      }
      case 'burn': {
        audioFX.burn(ev.x, ev.y);
        hitFlash[ev.target] = Math.max(hitFlash[ev.target], 0.45);
        break;
      }
      case 'dash': {
        const f = st.f[ev.attacker];
        audioFX.dash(f.x, 0.8, 0.1, f.facing, f.char, sideOf(f));
        audio.play('dash', { char: audChar(f.char), pan });
        break;
      }
      case 'hit': {
        const att = st.f[ev.attacker], tgt = st.f[ev.target];
        const ch = audChar(att.char);
        const big = ev.move === 'heavy' || ev.heavy;
        const aside = sideOf(att);
        audioFX.hit(ev.x, ev.y, 0.28, att.facing, big, att.char, ev.awakened, ev.combo, ev.move, tgt.char, aside);
        hitFlash[ev.target] = 1; hitFlash[ev.attacker] = 0.25;
        flashColor = att.char === 0 ? [0.72, 0.36, 1.3] : att.char === 1 ? [0.45, 0.72, 1.35] : att.char === 2 ? [1.35, 0.72, 0.32] : aside === 1 ? [1.3, 0.42, 1.1] : [0.4, 1.25, 0.68];
        // light1 < light2 < light3 < heavy camera punch and screen flash
        const kShake = big ? 1.08 : ev.move === 'light3' ? 0.68 : ev.move === 'light2' ? 0.46 : 0.3;
        const kZoom = big ? 0.52 : ev.move === 'light3' ? 0.34 : ev.move === 'light2' ? 0.22 : 0.15;
        const kFlash = big ? 0.042 : ev.move === 'light3' ? 0.036 : ev.move === 'light2' ? 0.03 : 0.022;
        shake = Math.min(3.0, shake + kShake);
        zoom = Math.min(0.95, zoom + kZoom);
        flashScreen += kFlash;
        if (ev.heavy || ev.move === 'light3' || ev.ko) smashProps(ev.x, ev.heavy || ev.ko ? 3.2 : 1.8, ev.heavy || ev.ko ? 9.5 : 5.5, att.facing);
        if (ev.ko) { audio.play('hit_heavy', { char: ch, pan, power: 1.2 }); audio.play('ko', { char: ch, pan, power: 1 }); }
        else if (ev.heavy) audio.play('hit_heavy', { char: ch, pan, power: 1 });
        else if (ev.move === 'light3') audio.play('hit_medium', { char: ch, pan, power: 0.9 });
        else audio.play(ev.combo > 1 ? 'combo' : 'hit_light', { char: ch, pan, power: ev.combo > 1 ? 0.8 : 0.9 });
        break;
      }
      case 'block': {
        const att = st.f[ev.attacker];
        audioFX.block(ev.x, ev.y, 0.25, att.facing, ev.heavy);
        audio.play('block', { char: audChar(att.char), pan, power: ev.heavy ? 1 : 0.7 });
        shake = Math.min(2.2, shake + 0.18);
        flashScreen += 0.025; flashColor = [0.6, 0.8, 1.2];
        break;
      }
      case 'parry': {
        const pf = st.f[ev.target];
        const pchar = pf.char;
        const pside = sideOf(pf);
        const flare = pchar === 2;
        audioFX.parry(ev.x, ev.y, 0.3, pchar, pside);
        audio.play('parry', { char: pchar === 3 ? 'cipher' : undefined, pan, power: 1 });
        ui.toast(pchar === 3 ? 'NULL POINTER' : flare ? 'CORE FLARE' : 'PERFECT PARRY', 'parry', 850);
        shake = Math.min(2.6, shake + (flare || pchar === 3 ? 0.5 : 0.35)); zoom = Math.min(0.85, zoom + (flare || pchar === 3 ? 0.28 : 0.22)); flashScreen += flare || pchar === 3 ? 0.075 : 0.07;
        flashColor = pchar === 3 ? (pside === 1 ? [1.3, 0.5, 1.15] : [0.45, 1.25, 0.78]) : flare ? [1.35, 0.8, 0.42] : [1.2, 1.05, 0.75];
        break;
      }
      case 'breaker': {
        const bf = st.f[ev.attacker];
        const bside = sideOf(bf);
        audioFX.breaker(ev.x, ev.y, 0.3, bf.char, bf.awakenTicks > 0, bside);
        audio.play('breaker', { char: bf.char === 3 ? 'cipher' : undefined, pan, power: 1 });
        ui.toast(bf.char === 2 ? 'CORE SHOCKWAVE' : 'BREAKER', 'breaker', 900);
        smashProps(ev.x, 2.2, 6.5, bf.facing);
        shake = Math.min(2.6, shake + 0.6); zoom = Math.min(0.85, zoom + 0.22); flashScreen += 0.05;
        flashColor = bf.char === 0 ? [0.9, 0.7, 1.25] : bf.char === 1 ? [0.75, 0.9, 1.3] : bf.char === 2 ? [1.35, 0.72, 0.3] : bside === 1 ? [1.3, 0.45, 1.1] : [0.42, 1.25, 0.7];
        break;
      }
      case 'awaken': {
        const f = st.f[ev.fighter];
        const aside = sideOf(f);
        awakenBurst[ev.fighter] = 1;
        audioFX.awaken(f.x, 1.1, f.char, f.facing, aside);
        smashProps(f.x, 3.4, 8.5, f.facing);
        flashScreen += 0.045;
        flashColor = f.char === 0 ? [0.65, 0.35, 1.25] : f.char === 1 ? [0.45, 0.78, 1.3] : f.char === 2 ? [1.35, 0.55, 0.18] : aside === 1 ? [1.35, 0.45, 1.15] : [0.42, 1.3, 0.72];
        shake = Math.min(2.8, shake + 0.7); zoom = Math.min(0.9, zoom + 0.4);
        if (f.char === 1) audioFX.triggerLightning(true);
        audio.play('awaken', { char: audChar(f.char), pan, power: 1 });
        ui.toast(f.char === 2 ? 'BLASTFORGE · CORE REMOVED' : f.char === 3 ? 'CIPHER · SHATTERED CODE' : `${CHAR_NAMES[f.char]} AWAKENED`, 'awaken', 1250);
        break;
      }
      case 'getup':
        audio.play('getup', { pan, power: 0.7 });
        break;
      case 'ko': {
        const win = st.f[ev.winner];
        const wside = sideOf(win);
        audioFX.ko(ev.x, ev.y, 0.3, win.char, wside);
        smashProps(ev.x, 4.2, 11.5, win.facing);
        ui.announce('K.O.', '', 'ko', 0);
        ui.hideCombos();
        flashScreen += 0.07;
        flashColor = win.char === 3 ? (wside === 1 ? [1.3, 0.48, 1.14] : [0.45, 1.25, 0.74]) : [1.1, 1.05, 1.4];
        shake = Math.min(3.2, shake + 1.0); zoom = Math.min(1.1, zoom + 0.62);
        koReal = 0;
        break;
      }
      case 'round_end': {
        const w = ev.winner;
        const title = w >= 0 ? `${CHAR_NAMES[st.f[w].char]} WINS` : ev.timeout ? 'TIME OVER' : 'DRAW';
        const sub = ev.timeout ? `DECISION · ${arenaTag()}` : w >= 0 ? `ROUND ${st.round} · ${st.f[w].roundsWon} OF 2` : 'ROUND RESET';
        ui.announce(title, sub, 'win', 1700);
        audio.play('round_end', { power: 0.9 });
        ui.hideCombos();
        if (ev.matchWon) audioFX.triggerLightning(false);
        break;
      }
      case 'new_round':
        resetVisuals();
        matchOverShown = false;
        break;
      case 'rewrite': {
        // CIPHER Rewrite Step teleport: clean pop at the old spot and the arrival spot
        const f = st.f[ev.attacker];
        const side = sideOf(f);
        audioFX.cipherRewrite(ev.fromX, ev.x, side);
        audio.play('cipher_rewrite', { pan, power: 1 });
        shake = Math.min(2.6, shake + 0.28); zoom = Math.min(0.85, zoom + 0.12); flashScreen += 0.03;
        flashColor = side === 1 ? [1.35, 0.45, 1.15] : [0.42, 1.3, 0.7];
        break;
      }
      case 'echo': {
        // CIPHER echo shards fly from the attacker to the victim and hit again
        const att = st.f[ev.attacker];
        audioFX.cipherEcho(att.x, ev.x, ev.y, sideOf(att));
        audio.play('cipher_echo', { pan, power: 0.8 });
        hitFlash[ev.target] = Math.max(hitFlash[ev.target], 0.7);
        break;
      }
      case 'dive': {
        // CIPHER shard dive landing: glass shock rings, shards and a bounce
        const f = st.f[ev.attacker];
        const side = sideOf(f);
        audioFX.cipherDive(ev.x, f.facing, side, f.awakenTicks > 0);
        audio.play('cipher_dive', { pan, power: 1 });
        smashProps(ev.x, 1.8, 6.2, f.facing);
        shake = Math.min(2.4, shake + 0.42); zoom = Math.min(0.85, zoom + 0.16); flashScreen += 0.02;
        flashColor = side === 1 ? [1.3, 0.42, 1.1] : [0.4, 1.25, 0.68];
        break;
      }
      default: break;
    }
  }
}

function update(dt: number, now: number) {
  const time = now / 1000;
  // lobby walkers keep roaming behind a duel that started in the plaza
  if (lobbyDuel && mode !== 'menu') {
    refreshLobbyFromNet();
    const mx = state ? (state.f[0].x + state.f[1].x) / 2 : 0;
    lobby.step(dt, { playerX: state ? state.f[0].x : roam.x, playerZ: state ? 0 : roam.z, avoid: { x: mx, z: 0, r: 4.1 }, frozenId: lobbyDuel.actorId });
  }
  // ---- fixed step simulation ----
  const st = state;
  let frozenVisual = false;
  if (mode === 'roam') {
    updateRoam(dt);
  } else if (loadingBusy) {
    // Loader is up at match start: frame() keeps rendering the scene, the simulation waits for READY.
  } else if (mode === 'online') {
    if (lobbyDuel?.online && onlineHooks.lobbyInfo?.().status === 'OFFLINE') {
      // lost the lobby mid-duel: leave the online duel locally and settle back into the AI plaza
      onlineHooks.lobbyLeave?.();
      resumeLobby();
      ui.toast('LOBBY CONNECTION LOST · BACK IN THE PLAZA', 'breaker', 1700);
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
        const tag = lobbyDuel?.online ? ` · LOBBY DUEL VS ${lobbyDuel.name}` : '';
        ui.showResult(state.winner, [CHAR_NAMES[state.f[0].char], CHAR_NAMES[state.f[1].char]], true, `${score} · ${arenaTag()} · ONLINE · ${onlineHooks.info?.().ping ?? 0} MS${tag}`, !!lobbyDuel);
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
      if (mode === 'ai') masks = [input.getMask(0), ai.think(st, 1)];
      else masks = [input.getMask(0), input.getMask(1)];
      const evs = Sim.stepMatch(st, masks);
      handleSimEvents(evs, st);
      acc -= SCREEN_TICK; steps++;
      if (st.phase === 'matchOver') break;
    }
    if (acc > SCREEN_TICK * 6) acc = 0;
    if (st.phase === 'matchOver' && !matchOverShown) {
      matchOverShown = true;
      const w = st.winner;
      const score = `${st.f[0].roundsWon} – ${st.f[1].roundsWon}`;
      const detail = lobbyDuel ? `${score} · ${arenaTag()} · PLAZA DUEL VS ${lobbyDuel.name}` : `${score} · ${arenaTag()} · ${mode === 'local' ? 'LOCAL 2P' : 'VS AI'}`;
      ui.showResult(w, [CHAR_NAMES[st.f[0].char], CHAR_NAMES[st.f[1].char]], false, detail, !!lobbyDuel);
      if (lobbyDuel && !lobbyDuel.online) lobby.finishDuel(lobbyDuel.actorId, w === 0 ? 'sit' : 'taunt');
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
  // breakable plaza props and flying debris chunks (ragdolls smash through props they hit)
  const ragHits: { x: number; vx: number; z: number }[] = [];
  if (state && mode !== 'menu' && mode !== 'roam') {
    for (const f of state.f) if (f.rag) ragHits.push({ x: f.x, vx: f.vx, z: f.rag.joints.pelvis[2] });
  }
  stepArena(dt, ragHits);
  const fxDt = mode === 'roam' ? dt : mode === 'menu' ? dt : frozenVisual ? 0 : dt * (view.phase === 'finisher' ? 0.55 : 1);
  audioFX.onLightning = () => { if (mode !== 'menu' || !soundMuted) audio.play('thunder', { power: 0.3 }); };
  audioFX.update(fxDt, time, mode === 'menu' || mode === 'roam' ? null : st);

  // ---- visual timers ----
  for (let i = 0; i < 2; i++) {
    hitFlash[i] = Math.max(0, hitFlash[i] - dt * (frozenVisual ? 1.2 : 7.5));
    awakenBurst[i] = Math.max(0, awakenBurst[i] - dt * 1.8);
  }
  shake *= Math.exp(-dt * 7.5);
  zoom *= Math.exp(-dt * 6.0);
  flashScreen *= Math.exp(-dt * 8.5);
  if (flashScreen < 0.002) flashScreen = 0;

  // awakening scene grade
  let tTint: Vec3 = [0, 0, 0], tAmt = 0, tints = 0;
  for (const f of view.f) {
    if (f.awakenTicks > 0) {
      const c: Vec3 = f.char === 0 ? [0.55, 0.2, 1.0] : f.char === 1 ? [0.24, 0.55, 1.0] : f.char === 2 ? [1.05, 0.34, 0.07] : [0.1, 0.4, 0.22];
      tTint = [tTint[0] + c[0], tTint[1] + c[1], tTint[2] + c[2]]; tAmt += 1; tints++;
    }
  }
  if (tints > 0) { tTint = [tTint[0] / tints, tTint[1] / tints, tTint[2] / tints]; tAmt = 1; }
  const tintK = 1 - Math.exp(-dt * 2.6);
  tintCur = [lerp(tintCur[0], tTint[0], tintK), lerp(tintCur[1], tTint[1], tintK), lerp(tintCur[2], tTint[2], tintK)];
  awakenAmt = lerp(awakenAmt, tAmt, tintK);

  if (st) {
    if (st.phase === 'finisher' || (st.phase === 'roundOver' && koReal < 1.15)) koReal += dt;
    const fbTarget = st.phase === 'finisher' || (st.phase === 'roundOver' && koReal < 1.15 && st.winner >= 0 && st.f[st.winner === 0 ? 0 : 1].roundsWon > 0 && st.f[st.winner === 0 ? 1 : 0].hp <= 0) ? 1 : 0;
    finalBlow = lerp(finalBlow, fbTarget, 1 - Math.exp(-dt * (fbTarget ? 5.5 : 2.8)));
  } else {
    finalBlow = lerp(finalBlow, 0, 1 - Math.exp(-dt * 3));
  }

  // camera (roam zooms smoothly into first person when the orbit distance gets very small)
  roamFirstPerson = mode === 'roam' && orbit.dist < 0.4;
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
function updateCamera(view: Sim.MatchState, dt: number, time: number) {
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
    const fp = clamp01((1.15 - orbit.dist) / 0.9);
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    const fx = Math.cos(orbit.yaw), fz = Math.sin(orbit.yaw);
    const hx = Math.sin(roam.yaw), hz = Math.cos(roam.yaw);
    const tpPos: Vec3 = [
      clamp(roam.x - fx * orbit.dist * cp, -15.2, 15.2),
      Math.max(0.75, 1.55 + orbit.dist * sp + 0.35),
      clamp(roam.z - fz * orbit.dist * cp, -6.05, 16.6),
    ];
    const tpTar: Vec3 = [roam.x + hx * 1.1 + fx * 0.4, 1.4 + orbit.pitch * 0.2, roam.z + hz * 1.1 + fz * 0.4];
    const lp = clamp(orbit.pitch * 0.85, -0.55, 0.95);
    const cl = Math.cos(lp), sl = Math.sin(lp);
    const fpPos: Vec3 = [roam.x, 1.6, roam.z];
    const fpTar: Vec3 = [roam.x + fx * cl * 3.0, 1.6 - sl * 3.0, roam.z + fz * cl * 3.0];
    desPos = [lerp(tpPos[0], fpPos[0], fp), lerp(tpPos[1], fpPos[1], fp), lerp(tpPos[2], fpPos[2], fp)];
    desTar = [lerp(tpTar[0], fpTar[0], fp), lerp(tpTar[1], fpTar[1], fp), lerp(tpTar[2], fpTar[2], fp)];
    desFov = lerp(portrait ? 58 : 48, 70, fp);
    speed = fp > 0.6 ? (orbit.dragging ? 24 : 18) : (orbit.dragging ? 18 : 11);
  } else if (mode === 'menu' || !state) {
    const sw = Math.sin(time * 0.11), sw2 = Math.sin(time * 0.07 + 1.0);
    if (portrait) {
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
    const dist = orbit.dist + sep * 0.12 + (portrait ? 0.8 : 0);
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
  camTarget = [lerp(camTarget[0], desTar[0], k), lerp(camTarget[1], desTar[1], k), lerp(camTarget[2], desTar[2], k)];
  camRoll = lerp(camRoll, desRoll, k);
  camFov = lerp(camFov, desFov, k);
}

function buildLights(view: Sim.MatchState, time: number, midX: number): PointLight[] {
  const sf = audioFX.skyFlash;
  // neon pools + a soft camera-side fill that keeps the fighters readable against the wet city
  const lights: PointLight[] = arenaVariant === 'plaza' ? [
    { pos: [midX, 3.3, 3.9], color: [0.9 + sf * 2.2, 1.1 + sf * 3.4, 1.55 + sf * 5.6], radius: 15 },
    { pos: [0, 4.3, -5.0], color: [1.55, 0.42, 1.18], radius: 16 },
    { pos: [-8.6, 3.2, -4.3], color: [0.3, 1.05, 1.65], radius: 15 },
    { pos: [8.4, 3.2, -4.3], color: [1.7, 0.78, 0.3], radius: 15 },
  ] : [
    { pos: [midX, 3.3, 3.9], color: [0.85 + sf * 2.2, 1.05 + sf * 3.4, 1.5 + sf * 5.6], radius: 15 },
    { pos: [0, -1.1, -5.0], color: [1.55, 0.64, 0.22], radius: 16 },
    { pos: [-10.5, 8.8, -10.4], color: [1.55, 0.28, 1.05], radius: 18 },
    { pos: [11.2, 8.0, -10.6], color: [0.3, 1.1, 1.8], radius: 18 },
  ];
  for (const f of view.f) {
    if (f.awakenTicks > 0) {
      // CIPHER: a softer green key light so SHATTERED CODE lights the fighter, not the whole plaza
      const c: Vec3 = f.char === 0 ? [1.7, 0.55, 3.0] : f.char === 1 ? [0.5, 1.2, 2.9] : f.char === 2 ? [2.6, 0.95, 0.2] : [0.2, 0.8, 0.42];
      const pulse = 0.85 + 0.15 * Math.sin(time * 6.5);
      lights.push({ pos: [f.x, 1.5, 1.1], color: [c[0] * pulse, c[1] * pulse, c[2] * pulse], radius: 8.0 });
    }
  }
  if (flashScreen > 0.03) {
    lights.push({ pos: [midX, 1.35, 1.3], color: [flashColor[0] * flashScreen * 1.5, flashColor[1] * flashScreen * 1.5, flashColor[2] * flashScreen * 1.5], radius: 9 });
  }
  return lights;
}

const DEBUG_NO_RENDER = new URLSearchParams(location.search).has('norender');
let debugPaused = new URLSearchParams(location.search).has('pause');
renderer.stage = new URLSearchParams(location.search).get('stage') ?? '';
function render(now: number) {
  if (DEBUG_NO_RENDER) return;
  const time = now / 1000;
  const view = state ?? menuScene;
  const aspect = Math.max(0.3, window.innerWidth / Math.max(1, window.innerHeight));
  const midX = (view.f[0].x + view.f[1].x) / 2;
  const lights = buildLights(view, time, midX);
  // Reduced motion keeps a gentler version of shake, zoom punch and screen flash.
  const calm = reduceMotion.matches ? 0.28 : 1;
  const cam: Camera = {
    pos: [camPos[0] + (Math.random() - 0.5) * shake * 0.34 * calm, camPos[1] + (Math.random() - 0.5) * shake * 0.28 * calm, camPos[2] * (1 - zoom * 0.14 * calm)],
    target: [camTarget[0] + (Math.random() - 0.5) * shake * 0.12 * calm, camTarget[1] + (Math.random() - 0.5) * shake * 0.1 * calm, camTarget[2]],
    fov: ((camFov - zoom * 2.4 * calm) * Math.PI) / 180,
    roll: camRoll + (Math.random() - 0.5) * shake * 0.015 * calm,
  };
  const day = arenaVariant === 'plaza';
  const env: FrameEnv = {
    time, camera: cam, aspect,
    sunDir: day ? SUN_DIR_DAY : SUN_DIR, sunColor: day ? SUN_COLOR_DAY : SUN_COLOR,
    skyFlash: audioFX.skyFlash,
    flash: Math.min(0.08, flashScreen * 0.32 * (reduceMotion.matches ? 0.4 : 1)),
    flashColor,
    awakenTint: tintCur, awakenAmt,
    shadows: [clamp(view.f[0].x, -11.5, 11.5), clamp(view.f[1].x, -11.5, 11.5)],
    shadowY: [clamp(view.f[0].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2), clamp(view.f[1].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2)],
    exposure: day ? 1.0 : 1.08,
    bloom: (day ? 0.54 : 0.58) + finalBlow * 0.12 + zoom * 0.04,
    saturation: 1.04 - finalBlow * 0.14,
    finalBlow, rain: day ? 0.72 : 1.0, lights, groundGlow: 0.6,
    day: day ? 1 : 0,
  };
  renderer.begin();
  buildArena(renderer, { time, lightning: audioFX.skyFlash, variant: arenaVariant });
  if (mode !== 'roam') {
    for (let i = 0; i < 2; i++) {
      buildFighterVisual(renderer, { f: view.f[i], st: view, time, flash: hitFlash[i], awakenBurst: awakenBurst[i] });
    }
  }
  // lobby walkers render in ROAM and keep walking behind a plaza duel
  const lobbyActive = lobby.actors.length > 0 && (mode === 'roam' || !!(lobbyDuel && state));
  stage.update({
    dt: dispDt, time, view, mode, roamChar,
    lobby: lobbyActive ? {
      playerX: roam.x, playerZ: roam.z, playerYaw: roam.yaw, playerSpeed: roam.speed, playerMoving: roam.moving,
      playerEmote, playerEmoteT, playerFirstPerson: roamFirstPerson,
      actors: lobby.actors, duelActive: !!lobbyDuel, hiddenId: lobbyDuel?.actorId ?? null,
    } : null,
  });
  const pcount = audioFX.render(renderer, particleBuf, time);
  renderer.render(env, particleBuf, pcount);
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
  if (e.key === 'Escape') {
    if (ui.emoteOpen) ui.closeEmotes();
    else if (ui.selectOpen) ui.closeSelect();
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
      start: (m: 'ai' | 'local', p1?: number, p2?: number) => void; menu: () => void;
      startRoam: (p1?: number) => void; startFight: () => void; roamState: () => typeof roam;
      lobby: () => Lobby; lobbyDuel: () => LobbyDuelState | null; lobbyInfo: () => LobbyInfo | null; lobbyDebug: () => unknown;
      emote: (id: EmoteId) => void; challenge: (id?: string) => void; resumeLobby: () => void;
      look: (yaw: number, pitch: number, dist: number) => void; resetCam: () => void;
      state: () => Sim.MatchState | null; view: () => Sim.MatchState;
      perf: () => { fps: number; ms: number; worstMs: number; frames: number; dpr: number; w: number; h: number };
      loading: () => boolean;
      setMeter: (p1: number, p2: number) => void;
      setHp: (p1: number, p2: number) => void;
      awaken: (who: 0 | 1) => void;
      input: InputManager; ui: UI; fx: FX; onlineBridge: OnlineBridge; orbit: OrbitLook; stage: FighterStage;
      cam: (pos: Vec3 | null, target?: Vec3, fov?: number, lock?: boolean) => void;
      pause: (p: boolean) => void;
      forcePhase?: (p: any) => void;
    };
  }
}
window.__LEAK__ = {
  start: (m, p1, p2) => startMatch(m, (p1 ?? 0) as CharId, (p2 ?? (m === 'ai' || m === 'local' ? 1 : 0)) as CharId),
  menu: () => leaveMatch(),
  startRoam: (p1) => startRoam((p1 ?? 0) as CharId),
  startFight: () => { if (mode === 'roam') quickChallenge(); },
  roamState: () => roam,
  lobby: () => lobby,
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
  look: (yaw, pitch, dist) => { orbit.yaw = yaw; orbit.pitch = Math.max(orbit.minPitch, Math.min(orbit.maxPitch, pitch)); orbit.setDist(dist); },
  resetCam: () => resetCamera(),
  state: () => state,
  view: () => state ?? menuScene,
  perf: () => ({ fps: fpsValue, ms: msValue, worstMs: worstMsValue, frames: framesTotal, dpr, w: renderer.width, h: renderer.height }),
  loading: () => loadingBusy || (!!document.getElementById('loader') && !document.getElementById('loader')!.classList.contains('done')),
  setMeter: (p1, p2) => { if (state) { state.f[0].meter = p1; state.f[1].meter = p2; } },
  setHp: (p1, p2) => { if (state) { state.f[0].hp = p1; state.f[1].hp = p2; } },
  awaken: (who) => { if (state) { state.f[who].meter = 100; state.f[who].buf |= Sim.IN_AWAKEN; state.f[who].bufTicks = 9; } },
  input, ui, fx: audioFX, onlineBridge: onlineHooks, orbit, stage,
  pause: (p) => { debugPaused = p; },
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
(window as any).__leakAudioFX = audioFX;

attachOnline(onlineHooks, {
  ui, input, onEnterMatch: () => { startMatch('online'); },
  lobbyLocal: () => ({ x: roam.x, z: roam.z, yaw: roam.yaw, emote: playerEmote, emoteT: playerEmoteT }),
});

resize();
ui.setArenaLabel(arenaVariant);
if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
ui.showMenu();
requestAnimationFrame(frame);

// First-load screen: real GLB download bytes, then the first rendered menu frame.
async function startBootLoad() {
  const run = ++loadRun;
  ui.showLoader(nextTip(), 2, 'LOADING ASSETS');
  const assets = stage.load(renderer.scene, (loaded, total) => {
    if (run !== loadRun) return;
    const frac = total > 0 ? Math.max(0, Math.min(1, loaded / total)) : 0;
    ui.setLoader(4 + frac * 72, 'LOADING ASSETS');
  });
  await assets;
  if (run !== loadRun) return;
  ui.setLoader(82, 'BUILDING ' + arenaTag());
  await nextFrame();
  if (run !== loadRun) return;
  ui.setLoader(100, 'READY');
  ui.hideLoader();
}
startBootLoad();
