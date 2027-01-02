// Turns duel simulation events into impact: effects, sound, camera and announcer calls.
import * as THREE from 'three';
import * as Sim from './sim';
import { audio } from './audio';
import { MOVES, CHAR_NAMES, CharId } from './game/moves';
import { FighterStage, STRIKES } from './game/characters';
import { INK, K, VFX } from './game/vfx';
import { clamp } from './game/anim';
import type { UI } from './ui';

const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z), UP = v(0, 1);
export const audChar = (c: CharId) => (['rook', 'cable', 'blastforge', 'cipher', 'bloodking', 'voltstrike', 'halfsword', 'coldforge', 'epochus', 'lavaeyes', 'skullbash', 'shipking', 'wockee', 'cassian', 'silhouette', 'widow', 'vex', 'gunner', 'echo', 'marcus', 'reflect', 'gravity', 'voidbane', 'spinover', 'og', 'au', 'sup', 'f88', 'f666', 'robo', 'prime', 'weak', 'atomic', 'oblivion', 'ante', 'farid', 'architect', 'prism'] as const)[c];
/** Hit weight per move: drives effects, camera and sound together. */
const WEIGHT = { light1: 0.12, light2: 0.35, light3: 0.8, heavy: 1.25, launcher: 1, throw: 0.95, air: 0.55 } as const;

export function duelEvents(evs: Sim.SimEvent[], st: Sim.MatchState, fx: VFX, bodies: FighterStage, ui: UI, place: string, hooks: { newRound(): void }) {
  for (const ev of evs) {
    const pan = clamp((st.f[0].x + st.f[1].x) / 22, -0.75, 0.75);
    switch (ev.type) {
      case 'round_start': ui.announce(st.f[0].roundsWon + st.f[1].roundsWon >= 2 ? 'Final round' : `Round ${st.round}`, '', 'round', 1250); audio.play('round_start', { power: 0.8 }); break;
      case 'fight': ui.announce('Fight', '', 'fight', 650); audio.play('ui_confirm', { power: 0.9 }); break;
      case 'swing': { const f = st.f[ev.attacker], h = ev.heavy || ev.move === 'heavy'; audio.play(h ? 'whoosh_heavy' : 'whoosh_light', { char: audChar(f.char), pan, power: 0.55 + WEIGHT[ev.move] * 0.35 }); if (h) fx.step(v(f.x, 0), 0.8); break; }
      case 'strike': break;
      case 'heavy_impact': {
        const f = st.f[ev.attacker], d = v(f.facing, 0.1);
        if (f.char === 1 || f.char === 2) { const p = v(clamp(f.x + f.facing, -11, 11), 0); fx.slam(p, f.char === 1 ? 2.1 : 1.9, f.char); audio.play('slam', { char: audChar(f.char), pan, power: 1 }); }
        else if (f.char === 0) { for (let i = 0; i < 9; i++) fx.shade(v(f.x + f.facing * (0.6 + i * 0.28), 1.25 + Math.random() * 0.2), d, 5, 0.75, 2); audio.play('whoosh_heavy', { char: 'rook', pan, power: 1 }); fx.shake += 0.3; }
        else { audio.play('cipher_slash', { char: 'cipher', pan, power: 1 }); fx.sign(v(f.x + f.facing, 1.2), d, 3, 1.2); fx.shake += 0.25; }
        break;
      }
      case 'jumpslam': fx.slam(v(ev.x, 0), 1.6, 2, 0.8); audio.play('land', { char: 'blastforge', pan, power: 0.9 }); break;
      case 'burn': fx.flame(v(ev.x, 0.3), UP, 1.6, 0.4, 4); bodies.body(ev.target as 0 | 1)?.flash(0.4, new THREE.Color(1.6, 0.6, 0.1)); break;
      case 'dash': { const f = st.f[ev.attacker]; fx.dash(v(f.x, 0), v(Math.sign(f.vx) || f.facing, 0), f.char); audio.play('dash', { char: audChar(f.char), pan }); break; }
      case 'hit': { if (ev.payback) { fx.payback(v(ev.x, ev.y, 0.1), v(st.f[ev.attacker].facing, 0), st.f[ev.attacker].char); audio.play('lightning', { power: 1.1 }); audio.play('slam', { power: 1.2 }); ui.toast('Payback', 'parry', 1000); }
        const a = st.f[ev.attacker], w = ev.ko ? 1.6 : WEIGHT[ev.move], p = v(ev.x, ev.y, 0.12);
        const body = bodies.body(ev.attacker as 0 | 1); const limb = STRIKES[a.char][ev.move].limb;
        if (body && limb) { const q = body.joint(limb, v(0, 0)); if (Math.abs(q.x - ev.x) < 1.2) p.set((q.x + ev.x) / 2, clamp(q.y, 0.7, 1.75), 0.15); }
        fx.hit(p, v(a.facing, ev.move === 'launcher' ? 0.9 : 0.12), a.char, w, { ground: true });
        if (ev.ko) { audio.play('hit_heavy', { char: audChar(a.char), pan, power: 1.2 }); audio.play('ko', { char: audChar(a.char), pan }); }
        else audio.play(w > 0.9 ? 'hit_heavy' : w > 0.5 ? 'hit_medium' : ev.combo > 1 ? 'combo' : 'hit_light', { char: audChar(a.char), pan, power: 0.85 + w * 0.15 });
        break;
      }
      case 'block': { const a = st.f[ev.attacker]; fx.guard(v(ev.x, ev.y, 0.15), v(a.facing, 0), ev.heavy ? 1 : 0.3); bodies.body((1 - ev.attacker) as 0 | 1)?.flinch(a.facing, 0, ev.heavy ? 0.5 : 0.22, 0.2); audio.play('block', { char: audChar(a.char), pan, power: ev.heavy ? 1 : 0.7 }); break; }
      case 'parry': { const f = st.f[ev.target]; fx.parry(v(ev.x, ev.y, 0.2), v(-f.facing, 0)); bodies.body(ev.target as 0 | 1)?.flash(0.7); audio.play('parry', { char: f.char === 3 ? 'cipher' : undefined, pan, power: 1 }); ui.toast('Hit them back', 'parry', 1000); fx.neg = 0.09; fx.negC = INK[f.char][1]; break; }
      case 'breaker': { const f = st.f[ev.attacker]; fx.burst(v(ev.x, 1.1), f.char); audio.play('breaker', { char: f.char === 3 ? 'cipher' : undefined, pan, power: 1 }); ui.toast('Breaker', 'breaker', 850); break; }
      case 'awaken': { const f = st.f[ev.fighter]; fx.burst(v(f.x, 1.1), f.char); fx.crater(v(f.x, 0), 1.2); audio.play('awaken', { char: audChar(f.char), pan, power: 1 }); break; }
      case 'getup': audio.play('getup', { pan, power: 0.7 }); break;
      case 'ko': { const w = st.f[ev.winner]; fx.light(v(ev.x, 1.4, 1), [1, 0.94, 0.82], 3, 0.4, 14); fx.ring(v(ev.x, ev.y), v(w.facing, 0), 3.6, 0.5, [1.8, 1.7, 1.5], 0.8); ui.announce('K.O.', '', 'ko', 0); ui.hideCombos(); break; }
      case 'round_end': { const w = ev.winner; ui.announce(w >= 0 ? `${CHAR_NAMES[st.f[w].char]} wins` : ev.timeout ? 'Time' : 'Draw', ev.timeout && w >= 0 ? 'Time over. More health left.' : '', 'win', 1700); audio.play('round_end', { power: 0.9 }); ui.hideCombos(); break; }
      case 'new_round': hooks.newRound(); break;
      case 'rewrite': fx.sign(v(ev.fromX, 1.1), UP, 3, 1.6); fx.sign(v(ev.x, 1.1), UP, 3, 1.2); audio.play('cipher_rewrite', { pan, power: 1 }); break;
      case 'echo': fx.hit(v(ev.x, ev.y, 0.2), v(Math.sign(ev.x - st.f[ev.attacker].x) || 1, 0), 3, 0.2); bodies.body(ev.target as 0 | 1)?.flash(0.5); audio.play('cipher_echo', { pan, power: 0.8 }); break;
      case 'dive': fx.land(v(ev.x, 0), 0.9); fx.sign(v(ev.x, 0.3), UP, 3, 1.2); audio.play('cipher_dive', { pan, power: 1 }); break;
      default: break;
    }
  }
}

/** Per-frame effects that follow the bodies: limb trails, footfalls, power. */
export function duelFrame(st: Sim.MatchState, fx: VFX, bodies: FighterStage, dt: number) {
  for (const i of [0, 1] as const) {
    const f = st.f[i], b = bodies.body(i); if (!b) continue;
    if (f.state === 'attack' && f.attack) { const m = MOVES[f.char][f.attack], limb = STRIKES[f.char][f.attack].limb; if (limb && f.attackTicks > m.startup * 0.55 && f.attackTicks <= m.startup + m.active + 1) fx.swing(b, limb, f.awakenTicks > 0 ? [[0.55, 0.3, 1.2, 0.8], [0.7, 1.1, 1.8, 0.8], [2.6, 0.9, 0.15, 0.8], [0.3, 1.4, 1, 0.8]][f.char] : undefined); }
    if (f.awakenTicks > 0) fx.aura(b, dt);
    if (f.rag && f.y < 0.4 && Math.abs(f.vx) > 2 && Math.random() < dt * 40) fx.puff(v(f.x, 0), 1, 0.4, 0.8, 0.3);
  }
}
export { K };
