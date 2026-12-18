// LEAK — main game loop, camera, effects/audio routing and local modes.
import { Renderer, FrameEnv, Camera, PointLight } from './engine/renderer';
import { Vec3, clamp, clamp01, lerp, easeInOut, v3 } from './engine/math';
import { InputManager } from './input';
import { UI } from './ui';
import { audio } from './audio';
import { AIController } from './game/ai';
import { FX } from './game/fx';
import { buildArena, resetArena, smashProps, stepArena } from './game/arena';
import { buildFighterVisual } from './game/fighterVisual';
import { CHAR_NAMES, CHAR_TAGS } from './game/moves';
import { attachOnline, OnlineHooks } from './online';
import * as Sim from './sim';

type Mode = 'menu' | 'ai' | 'local' | 'online';

const SUN_DIR: Vec3 = v3.norm([-0.42, 0.78, -0.62]);
const SUN_COLOR: Vec3 = [0.62, 0.82, 1.3];
const SUN_DIR_DAY: Vec3 = v3.norm([-0.38, 0.74, -0.56]);
const SUN_COLOR_DAY: Vec3 = [1.12, 1.04, 0.90];
const SCREEN_TICK = 1 / 60;

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const renderer = new Renderer(canvas);
const input = new InputManager();
const audioFX = new FX();
const ui = new UI(uiRoot, {
  onStartAI: () => startMatch('ai'),
  onStartLocal: () => startMatch('local'),
  onOpenOnline: () => { ui.openOnlinePanel(); onlineHooks.open?.(); },
  onCreateRoom: () => onlineHooks.create?.(),
  onJoinRoom: (code) => onlineHooks.join?.(code),
  onCancelRoom: () => { onlineHooks.cancel?.(); ui.closeOnlinePanel(); ui.resetOnlineForm(); },
  onRematch: () => { if (mode !== 'online') startMatch(mode === 'local' ? 'local' : 'ai'); },
  onMenu: () => leaveMatch(),
  onToggleSound: () => toggleSound(),
  onToggleArena: () => toggleArena(),
});
input.setupTouch(uiRoot.querySelector('#touch') as HTMLElement);

// Hooks filled by the online client module when it attaches at the bottom of this file.
const onlineHooks: OnlineHooks = {};

let mode: Mode = 'menu';
let state: Sim.MatchState | null = null;
let ai = new AIController(1);
let matchOverShown = false;
let acc = 0;
let soundMuted = false;

// ------- render/visual state -------
const menuScene = Sim.createMatch(0, 1, 0x51ee7);
Sim.resetFighterForRound(menuScene.f[0], -2.35, 1);
Sim.resetFighterForRound(menuScene.f[1], 2.35, -1);

const particleBuf = new Float32Array(2600 * 8);
const hitFlash: [number, number] = [0, 0];
const awakenBurst: [number, number] = [0, 0];
let camPos: Vec3 = [0, 2.7, 11.5];
let camTarget: Vec3 = [0, 1.45, -0.4];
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

// ------- performance -------
let lastTime = 0;
let frameMsAcc = 0, frameMsWorst = 0, frameCount = 0, fpsValue = 60, msValue = 16.7, worstMsValue = 16.7, framesTotal = 0;
let dpr = 1;
let dprCap = 2;
let lowPerfSamples = 0;

const QUERY = new URLSearchParams(location.search);
if (QUERY.get('arena') === 'roof') arenaVariant = 'roof';
const DEBUG_DPR = Math.max(0.25, Math.min(2, parseFloat(QUERY.get('dpr') ?? '') || 0)) || 0;

function arenaTag(): string { return arenaVariant === 'plaza' ? 'PLAZA 09' : 'ROOFTOP 07'; }
function arenaSub(): string { return arenaVariant === 'plaza' ? 'PLAZA 09 // CLEAR SKIES' : 'ROOFTOP 07 // STORM WARNING'; }
function toggleArena() {
  arenaVariant = arenaVariant === 'plaza' ? 'roof' : 'plaza';
  resetArena(); audioFX.reset();
  if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
  ui.setArenaLabel(arenaVariant);
}

function computeDpr(): number {
  if (DEBUG_DPR) return DEBUG_DPR;
  const raw = window.devicePixelRatio || 1;
  return Math.min(dprCap, Math.max(1.0, raw));
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const wasTouch = input.touchEnabled;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const params = new URLSearchParams(location.search);
  const mobile = coarse || (navigator.maxTouchPoints ?? 0) > 0;
  touchUI = coarse || w < 820 || params.has('touch');
  input.touchEnabled = touchUI;
  if (!wasTouch) dprCap = mobile ? 1.5 : 2;
  dpr = computeDpr();
  renderer.resize(w, h, dpr);
  // keep both fighters framed in the menu diorama on narrow screens
  const narrow = w / Math.max(1, h) < 0.92;
  menuScene.f[0].x = narrow ? -1.3 : -0.62;
  menuScene.f[1].x = narrow ? 1.3 : 0.80;
  updateTouchVisibility();
}
window.addEventListener('resize', resize);

function toggleSound() {
  soundMuted = !soundMuted;
  audio.setMuted(soundMuted);
  ui.setSound(soundMuted);
}

function updateTouchVisibility() {
  const show = touchUI && mode !== 'menu' && state !== null && state.phase !== 'matchOver';
  ui.setTouchVisible(show);
}

function resetVisuals() {
  hitFlash[0] = hitFlash[1] = 0; awakenBurst[0] = awakenBurst[1] = 0;
  shake = 0; zoom = 0; flashScreen = 0; finalBlow = 0; koReal = 0;
  audioFX.reset();
  if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
  resetArena();
}

function startMatch(nextMode: 'ai' | 'local' | 'online') {
  mode = nextMode;
  state = Sim.createMatch(0, 1, (Date.now() & 0xfffffff) | 1);
  ai = new AIController(1);
  matchOverShown = false; acc = 0;
  resetVisuals();
  input.clearPressed(); input.releaseTouch();
  ui.resetHudCache(); ui.setFighterNames('ROOK', 'CABLE'); ui.showFight(); ui.hideCombos();
  updateTouchVisibility();
}

function leaveMatch() {
  if (mode === 'online') onlineHooks.cancel?.();
  mode = 'menu'; state = null; matchOverShown = false; acc = 0;
  input.clearPressed(); input.releaseTouch();
  ui.showMenu(); ui.hideResult(); ui.closeOnlinePanel(); ui.resetOnlineForm();
  audio.setIntensity(0); lastIntensity = 0;
  resetVisuals();
}

// ------- event handling -------
function handleSimEvents(evs: Sim.SimEvent[], st: Sim.MatchState) {
  for (const ev of evs) {
    const midX = (st.f[0].x + st.f[1].x) / 2;
    const pan = clamp(midX / 11, -0.75, 0.75);
    switch (ev.type) {
      case 'round_start':
        ui.announce(`ROUND ${st.round}`, arenaSub(), 'round', 1250);
        audio.play('round_start', { power: 0.8 });
        break;
      case 'fight':
        ui.announce('FIGHT!', '', 'fight', 650);
        audio.play('ui_confirm', { power: 0.9 });
        if (arenaVariant === 'roof') audioFX.lightningTimer = Math.min(audioFX.lightningTimer, 1.1);
        break;
      case 'swing': {
        const heavy = ev.heavy || ev.move === 'heavy';
        audio.play(heavy ? 'whoosh_heavy' : 'whoosh_light', { char: st.f[ev.attacker].char === 0 ? 'rook' : 'cable', pan, power: ev.move === 'heavy' ? 0.9 : 0.6 });
        break;
      }
      case 'heavy_impact': {
        const f = st.f[ev.attacker];
        if (f.char === 1) {
          const ix = clamp(f.x + f.facing * 0.85, -11, 11);
          audioFX.slam(ix, -0.15, 1, 1, f.awakenTicks > 0);
          smashProps(ix, 3.4, 10, f.facing);
          audio.play('slam', { char: 'cable', pan, power: 1 });
          shake = Math.min(3.0, shake + 1.45); zoom = Math.min(0.9, zoom + 0.46); flashScreen += 0.22; flashColor = [0.6, 0.82, 1.25];
        } else {
          const ix = clamp(f.x + f.facing * 1.3, -11, 11);
          audioFX.tendrilLaunch(ix, 1.3, f.facing, f.awakenTicks > 0);
          smashProps(ix, 3.0, 9, f.facing);
          audio.play('whoosh_heavy', { char: 'rook', pan, power: 0.8 });
          audio.play('land', { pan, power: 0.55 });
          shake = Math.min(2.8, shake + 0.8); zoom = Math.min(0.8, zoom + 0.28); flashScreen += 0.12; flashColor = [0.62, 0.34, 1.15];
        }
        break;
      }
      case 'dash': {
        const f = st.f[ev.attacker];
        audioFX.dash(f.x, 0.8, 0.1, f.facing, f.char);
        audio.play('dash', { char: f.char === 0 ? 'rook' : 'cable', pan });
        break;
      }
      case 'hit': {
        const att = st.f[ev.attacker];
        const ch = att.char === 0 ? 'rook' : 'cable';
        const isHeavy = ev.heavy || ev.move === 'light3';
        audioFX.hit(ev.x, ev.y, 0.28, att.facing, ev.heavy || ev.move === 'light3', att.char, ev.awakened, ev.combo);
        hitFlash[ev.target] = 1; hitFlash[ev.attacker] = 0.25;
        flashColor = att.char === 0 ? [0.72, 0.36, 1.3] : [0.45, 0.72, 1.35];
        shake = Math.min(3.0, shake + (ev.heavy ? 1.05 : ev.move === 'light3' ? 0.58 : 0.3));
        zoom = Math.min(0.95, zoom + (ev.heavy ? 0.5 : ev.move === 'light3' ? 0.3 : 0.15));
        flashScreen += ev.heavy ? 0.28 : ev.move === 'light3' ? 0.18 : 0.10;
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
        audio.play('block', { char: att.char === 0 ? 'rook' : 'cable', pan, power: ev.heavy ? 1 : 0.7 });
        shake = Math.min(2.2, shake + 0.18);
        flashScreen += 0.06; flashColor = [0.6, 0.8, 1.2];
        break;
      }
      case 'parry': {
        audioFX.parry(ev.x, ev.y, 0.3);
        audio.play('parry', { pan, power: 1 });
        ui.toast('PERFECT PARRY', 'parry', 850);
        shake = Math.min(2.4, shake + 0.35); zoom = Math.min(0.8, zoom + 0.22); flashScreen += 0.42; flashColor = [1.2, 1.05, 0.75];
        break;
      }
      case 'breaker': {
        audioFX.breaker(ev.x, ev.y, 0.3);
        audio.play('breaker', { pan, power: 1 });
        ui.toast('COMBO BREAKER', 'breaker', 900);
        smashProps(ev.x, 2.2, 6.5, st.f[ev.attacker].facing);
        shake = Math.min(2.6, shake + 0.7); zoom = Math.min(0.85, zoom + 0.3); flashScreen += 0.34; flashColor = [0.9, 0.7, 1.25];
        break;
      }
      case 'awaken': {
        const f = st.f[ev.fighter];
        awakenBurst[ev.fighter] = 1;
        audioFX.awaken(f.x, 1.1, f.char);
        smashProps(f.x, 3.4, 8.5, f.facing);
        flashScreen += 0.28; flashColor = f.char === 0 ? [0.65, 0.35, 1.25] : [0.45, 0.78, 1.3];
        shake = Math.min(2.8, shake + 0.7); zoom = Math.min(0.9, zoom + 0.4);
        if (f.char === 1) audioFX.triggerLightning(true);
        audio.play('awaken', { char: f.char === 0 ? 'rook' : 'cable', pan, power: 1 });
        ui.toast(`${CHAR_NAMES[f.char]} AWAKENED`, 'awaken', 1250);
        break;
      }
      case 'getup':
        audio.play('getup', { pan, power: 0.7 });
        break;
      case 'ko': {
        const win = st.f[ev.winner];
        audioFX.ko(ev.x, ev.y, 0.3, win.char);
        smashProps(ev.x, 4.2, 11.5, win.facing);
        ui.announce('K.O.', '', 'ko', 0);
        ui.hideCombos();
        flashScreen += 0.5; flashColor = [1.1, 1.05, 1.4];
        shake = Math.min(3.2, shake + 1.0); zoom = Math.min(1.1, zoom + 0.62);
        koReal = 0;
        break;
      }
      case 'round_end': {
        const w = ev.winner;
        const title = w >= 0 ? `${CHAR_NAMES[st.f[w].char]} WINS` : ev.timeout ? 'TIME OVER' : 'DRAW';
        const sub = ev.timeout ? `DECISION // ${arenaTag()}` : w >= 0 ? `ROUND ${st.round} // ${st.f[w].roundsWon} OF 2` : 'NO POINT // RESET';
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
      default: break;
    }
  }
}

function update(dt: number, now: number) {
  const time = now / 1000;
  // ---- fixed step simulation ----
  const st = state;
  let frozenVisual = false;
  if (mode === 'online') {
    // The referee owns the simulation; the online client returns a predictable view + server events.
    const res = onlineHooks.step?.(dt, now) ?? null;
    if (res) {
      state = res.state;
      frozenVisual = state.hitstop > 0;
      if (res.events.length) handleSimEvents(res.events, state);
      if (state.phase === 'matchOver' && !matchOverShown) {
        matchOverShown = true;
        const score = `${state.f[0].roundsWon} – ${state.f[1].roundsWon}`;
        ui.showResult(state.winner, ['ROOK', 'CABLE'], true, `${score} · ${arenaTag()} · ONLINE · ${onlineHooks.info?.().ping ?? 0} MS`);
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
      const detail = `${score} · ${arenaTag()} · ${mode === 'local' ? 'LOCAL 2P' : 'ARCADE'}`;
      ui.showResult(w, ['ROOK', 'CABLE'], false, detail);
    }
    if (st.phase !== 'matchOver') updateTouchVisibility();
  } else {
    // menu diorama animates slowly
    menuScene.tick += Math.max(1, dt * 60);
    if (menuScene.phase === 'intro') menuScene.f[0].stateTicks += 1;
  }
  const view = state ?? menuScene;
  if (state && mode !== 'menu') {
    ui.updateHUD(state, { online: mode === 'online' ? onlineHooks.info?.() ?? { ping: 0, status: 'LIVE' } : null, me: mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0 });
  }
  // breakable plaza props and flying debris chunks (ragdolls smash through props they hit)
  const ragHits: { x: number; vx: number; z: number }[] = [];
  if (state && mode !== 'menu') {
    for (const f of state.f) if (f.rag) ragHits.push({ x: f.x, vx: f.vx, z: f.rag.joints.pelvis[2] });
  }
  stepArena(dt, ragHits);
  const fxDt = mode === 'menu' ? dt : frozenVisual ? 0 : dt * (view.phase === 'finisher' ? 0.55 : 1);
  audioFX.onLightning = () => { if (mode !== 'menu' || !soundMuted) audio.play('thunder', { power: 0.3 }); };
  audioFX.update(fxDt, time, mode === 'menu' ? null : st);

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
      const c: Vec3 = f.char === 0 ? [0.55, 0.2, 1.0] : [0.24, 0.55, 1.0];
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

  // camera
  updateCamera(view, dt, time);

  // audio tension
  let inten = 0;
  if (st && mode !== 'menu') {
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
  let desPos: Vec3, desTar: Vec3, desRoll = 0, desFov = 38, speed = 5.5;
  if (mode === 'menu' || !state) {
    const sw = Math.sin(time * 0.11), sw2 = Math.sin(time * 0.07 + 1.0);
    if (portrait) {
      desPos = [0.08 + sw * 0.3, 1.52 + sw2 * 0.07, 11.0 + sw * 0.22];
      desTar = [0.0, 1.36, 0.0];
      desFov = 40;
    } else {
      // close hero face-off framed in the lower centre, below the menu panels
      desPos = [0.0 + sw * 0.18, 1.35 + sw2 * 0.04, 7.5 + sw * 0.15];
      desTar = [0.0, 2.34, 0.0];
      desFov = 40;
    }
    speed = 1.1;
    desRoll = Math.sin(time * 0.05) * 0.012;
  } else {
    const st = view;
    const a = st.f[0], b = st.f[1];
    const me = mode === 'online' ? (onlineHooks.side?.() ?? 0) : 0;
    const own = st.f[me], opp = st.f[1 - me];
    const midX = (a.x + b.x) / 2;
    const sep = Math.abs(a.x - b.x);
    let lift = 0, awF = 0;
    for (const f of st.f) {
      if (f.rag) lift = Math.max(lift, clamp((f.rag.joints.chest[1] - 1.4) * 0.32, 0, 1.3));
      if (f.awakenTicks > 0 || f.state === 'awaken') awF = 1;
    }
    // Third-person battlegrounds camera: behind the player's own fighter, slightly above shoulder height,
    // looking through own fighter toward the opponent. Own fighter sits lower/left of centre and large,
    // the opponent reads ahead and to the right, with the whole plaza framed behind them.
    const side: number = Math.abs(opp.x - own.x) > 0.15 ? (opp.x > own.x ? 1 : -1) : own.facing;
    const fovDeg = portrait ? 56 : 44;
    const back = portrait ? clamp(2.8 + sep * 0.28, 2.8, 5.4) : clamp(1.7 + sep * 0.22, 1.7, 4.2);
    const lat = portrait ? 0.22 : 0.5;
    let pz = (portrait ? clamp(5.4 + sep * 0.52, 5.4, 9.2) : clamp(4.0 + sep * 0.42, 4.0, 7.4));
    if (st.phase === 'intro') pz += (portrait ? 0.8 : 0.9) * (1 - clamp01(st.phaseTicks / 128));
    pz *= 1 - 0.06 * awF;
    let px = own.x - side * (back - lat);
    let py = (portrait ? 2.6 : 2.38) + sep * 0.055 + lift * 0.35 + awF * 0.04;
    let tx = own.x + (opp.x - own.x) * 0.52;
    let ty = 1.2 + lift * 0.5 + awF * 0.04 - sep * 0.012;
    let tz = 0.0;
    if (st.phase === 'finisher') {
      const p = clamp01(st.phaseTicks / 44);
      const e = easeInOut(clamp01(p * 1.6));
      const wf = st.winner === 0 ? st.f[0] : st.winner === 1 ? st.f[1] : own;
      const wside: number = (opp.x - wf.x) >= 0 ? 1 : -1;
      pz = lerp(pz, portrait ? 8.4 : 5.4, e);
      px = lerp(px, wf.x - wside * (portrait ? 2.9 : 2.4) + Math.sin(p * 2.2) * 0.4, e);
      py = lerp(py, 2.15 + lift * 0.42, e);
      tx = lerp(tx, wf.x + (opp.x - wf.x) * 0.55, e);
      ty = lerp(ty, 1.12 + lift * 0.55, e);
      desRoll = lerp(0, -0.055 + 0.05 * Math.sin(p * 3.0), e);
      speed = 7.5;
    }
    void midX;
    desPos = [px, py, pz];
    desTar = [tx, ty, tz];
    desFov = fovDeg;
    speed = Math.max(speed, 6.2);
  }
  const k = 1 - Math.exp(-dt * speed);
  camPos = [lerp(camPos[0], desPos[0], k), lerp(camPos[1], desPos[1], k), lerp(camPos[2], desPos[2], k)];
  camTarget = [lerp(camTarget[0], desTar[0], k), lerp(camTarget[1], desTar[1], k), lerp(camTarget[2], desTar[2], k)];
  camRoll = lerp(camRoll, desRoll, k);
  camFov = lerp(camFov, desFov, k);
}

function buildLights(view: Sim.MatchState, time: number, midX: number): PointLight[] {
  const sf = audioFX.skyFlash;
  const lights: PointLight[] = arenaVariant === 'plaza' ? [
    { pos: [0, 9, 6], color: [0.34, 0.33, 0.29], radius: 34 },
    { pos: [-9, 5, -6], color: [0.28, 0.29, 0.34], radius: 22 },
    { pos: [midX * 0.5, 13, -4], color: [0.3 + 1.2 * sf, 0.4 + 2.0 * sf, 0.7 + 4.2 * sf], radius: 36 },
  ] : [
    { pos: [0, -1.3, -5.2], color: [1.55, 0.64, 0.22], radius: 16 },
    { pos: [-10.5, 8.8, -10.4], color: [1.55, 0.28, 1.05], radius: 18 },
    { pos: [11.2, 8.0, -10.6], color: [0.3, 1.1, 1.8], radius: 18 },
    { pos: [0, 9.5, -13], color: [0.24, 0.5, 1.1], radius: 26 },
    { pos: [midX * 0.5, 13, -7], color: [0.5 + 1.6 * sf, 0.75 + 2.7 * sf, 1.2 + 5.2 * sf], radius: 38 },
  ];
  for (const f of view.f) {
    if (f.awakenTicks > 0) {
      const c: Vec3 = f.char === 0 ? [1.7, 0.55, 3.0] : [0.5, 1.2, 2.9];
      const pulse = 0.85 + 0.15 * Math.sin(time * 6.5);
      lights.push({ pos: [f.x, 1.5, 1.1], color: [c[0] * pulse, c[1] * pulse, c[2] * pulse], radius: 9.5 });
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
  const cam: Camera = {
    pos: [camPos[0] + (Math.random() - 0.5) * shake * 0.34, camPos[1] + (Math.random() - 0.5) * shake * 0.28, camPos[2] * (1 - zoom * 0.14)],
    target: [camTarget[0] + (Math.random() - 0.5) * shake * 0.12, camTarget[1] + (Math.random() - 0.5) * shake * 0.1, camTarget[2]],
    fov: ((camFov - zoom * 2.4) * Math.PI) / 180,
    roll: camRoll + (Math.random() - 0.5) * shake * 0.015,
  };
  const day = arenaVariant === 'plaza';
  const env: FrameEnv = {
    time, camera: cam, aspect,
    sunDir: day ? SUN_DIR_DAY : SUN_DIR, sunColor: day ? SUN_COLOR_DAY : SUN_COLOR,
    skyFlash: audioFX.skyFlash,
    flash: Math.min(0.4, flashScreen * 0.46),
    flashColor,
    awakenTint: tintCur, awakenAmt,
    shadows: [clamp(view.f[0].x, -11.5, 11.5), clamp(view.f[1].x, -11.5, 11.5)],
    shadowY: [clamp(view.f[0].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2), clamp(view.f[1].rag?.joints.pelvis[2] ?? 0, -1.2, 1.2)],
    exposure: day ? 1.02 : 1.18,
    bloom: (day ? 0.34 : 0.44) + finalBlow * 0.2 + zoom * 0.06,
    saturation: day ? 1.12 : 1.16 - finalBlow * 0.14,
    finalBlow, rain: day ? 0 : 0.95, lights, groundGlow: day ? 0.22 : 1.0,
    day: day ? 1 : 0,
  };
  renderer.begin();
  buildArena(renderer, { time, lightning: audioFX.skyFlash, variant: arenaVariant });
  for (let i = 0; i < 2; i++) {
    buildFighterVisual(renderer, { f: view.f[i], st: view, time, flash: hitFlash[i], awakenBurst: awakenBurst[i] });
  }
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
  if (!debugPaused) update(dt, now);
  render(now);
  const work = performance.now() - t0;
  // js update+render cost + rAF cadence
  frameMsAcc += rawDt * 1000; frameMsWorst = Math.max(frameMsWorst, rawDt * 1000); frameCount++; framesTotal++;
  if (frameCount >= 30) {
    msValue = frameMsAcc / frameCount; worstMsValue = frameMsWorst; fpsValue = 1000 / msValue;
    frameMsAcc = 0; frameMsWorst = 0; frameCount = 0;
    if (!DEBUG_DPR && msValue > 29 && dpr > 1.0) { lowPerfSamples++; if (lowPerfSamples >= 2) { dpr = Math.max(1.0, dpr - 0.25); dprCap = Math.min(dprCap, dpr); renderer.resize(window.innerWidth, window.innerHeight, dpr); lowPerfSamples = 0; } }
    else lowPerfSamples = 0;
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
    if (ui.onlineOpen) { onlineHooks.cancel?.(); ui.closeOnlinePanel(); ui.resetOnlineForm(); }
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
      start: (m: 'ai' | 'local') => void; menu: () => void;
      state: () => Sim.MatchState | null; view: () => Sim.MatchState;
      perf: () => { fps: number; ms: number; worstMs: number; frames: number; dpr: number; w: number; h: number };
      setMeter: (p1: number, p2: number) => void;
      setHp: (p1: number, p2: number) => void;
      awaken: (who: 0 | 1) => void;
      input: InputManager; ui: UI; fx: FX; onlineBridge: OnlineBridge;
      cam: (pos: Vec3 | null, target?: Vec3, fov?: number, lock?: boolean) => void;
      pause: (p: boolean) => void;
      forcePhase?: (p: any) => void;
    };
  }
}
window.__LEAK__ = {
  start: (m) => startMatch(m),
  menu: () => leaveMatch(),
  state: () => state,
  view: () => state ?? menuScene,
  perf: () => ({ fps: fpsValue, ms: msValue, worstMs: worstMsValue, frames: framesTotal, dpr, w: renderer.width, h: renderer.height }),
  setMeter: (p1, p2) => { if (state) { state.f[0].meter = p1; state.f[1].meter = p2; } },
  setHp: (p1, p2) => { if (state) { state.f[0].hp = p1; state.f[1].hp = p2; } },
  awaken: (who) => { if (state) { state.f[who].meter = 100; state.f[who].buf |= Sim.IN_AWAKEN; state.f[who].bufTicks = 9; } },
  input, ui, fx: audioFX, onlineBridge: onlineHooks,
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

attachOnline(onlineHooks, { ui, input, onEnterMatch: () => { startMatch('online'); } });

resize();
ui.setArenaLabel(arenaVariant);
if (arenaVariant === 'plaza') audioFX.lightningTimer = 99999;
ui.showMenu();
requestAnimationFrame(frame);
