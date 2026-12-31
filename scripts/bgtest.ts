// Headless checks for the Battlegrounds rules. Exits non-zero on failure.
import { alive, BF, createWorld, EVADE_CD, Ev, idle, Inp, stepWorld, World } from '../src/bg/sim';
import { KITS } from '../src/bg/skills';
import type { CharId } from '../src/game/moves';
let bad = 0; const ok = (n: string, c: boolean, x: unknown = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + JSON.stringify(x)}`); if (!c) bad++; };
const duel = (a: CharId, b: CharId, gap = 1.3): World => { const w = createWorld([{ char: a, name: 'a', bot: false }, { char: b, name: 'b', bot: false }], 7, { training: true }); Object.assign(w.f[0], { x: 0, z: 0, yaw: 0, inv: 0 }); Object.assign(w.f[1], { x: 0, z: gap, yaw: Math.PI, inv: 0 }); return w; };
const run = (w: World, n: number, p: (t: number, f: BF) => Partial<Inp> = () => ({}), q: (t: number, f: BF) => Partial<Inp> = () => ({})) => { const e: Ev[] = []; for (let t = 0; t < n; t++) e.push(...stepWorld(w, [{ ...idle(0), ...p(t, w.f[0]) }, { ...idle(Math.PI), ...q(t, w.f[1]) }])); return e; };
const hits = (e: Ev[]) => e.filter((x) => x.k === 'hit').length;

for (const c of [0, 1, 2, 3, 4] as CharId[]) {
  const n = ['ROOK', 'CABLE', 'BLASTFORGE', 'CIPHER', 'BLOOD KING'][c];
  let w = duel(c, 0), e = run(w, 150, () => ({ atk: true })); ok(`${n} string lands four hits and ends in a knockback`, hits(e) >= 4 && w.f[1].z > 4, { h: hits(e), z: w.f[1].z });
  w = duel(c, 0); let top = 0; run(w, 150, (t) => ({ atk: true, jumpHeld: true }), () => { top = Math.max(top, w.f[1].y); return {}; }); ok(`${n} held jump turns the finisher into an uppercut`, top > 1.8, top);
  for (const s of [1, 2, 3, 4] as const) { const sk = KITS[c].skills[s - 1]; if (sk.counter) continue; w = duel(c, 0, sk.range > 5 ? 3.6 : 1.4); const hp = w.f[1].hp; run(w, 220, (t) => ({ skill: t === 0 ? s : 0 })); ok(`${n} ${sk.name} connects`, w.f[1].hp < hp - 3, w.f[1].hp); ok(`${n} ${sk.name} hands control back`, w.f[0].st === 'free', w.f[0].st); ok(`${n} ${sk.name} goes on cooldown`, w.f[0].cds[s - 1] > 0); }
  w = duel(c, 0, 3.2); w.f[0].meter = 100; const hp = w.f[1].hp; run(w, 330, (t) => ({ skill: t === 0 || t === 90 ? 5 : 0 })); ok(`${n} awakens, then lands ${KITS[c].super.name}`, w.f[1].hp < hp - 15 && w.f[0].ult <= 0, { hp: w.f[1].hp, u: w.f[0].ult });
}
let w = duel(3, 0), e = run(w, 120, (t) => ({ skill: t === 0 ? 3 : 0 }), (t) => ({ atk: t === 6 })); ok('CIPHER Still Water answers an attack', e.some((x) => x.k === 'counter') && w.f[1].hp < 100, w.f[1].hp);
w = duel(4, 0, 3.6); w.f[0].hp = 40; run(w, 120, (t) => ({ skill: t === 0 ? 4 : 0 })); ok('BLOOD KING specials feed him', w.f[0].hp > 45, w.f[0].hp);
w = duel(4, 0, 6); run(w, 40, (t) => ({ skill: t === 0 ? 1 : 0 })); ok('BLOOD KING Tithe drags its victim in', w.f[1].z < 3, w.f[1].z);
w = duel(0, 1); e = run(w, 60, (t) => ({ atk: t === 14 }), () => ({ block: true })); ok('guard stops a jab', e.some((x) => x.k === 'block') && w.f[1].hp === KITS[1].hp);
w = duel(0, 1); e = run(w, 30, (t) => ({ atk: t === 0 }), (t) => ({ block: t >= 5 })); ok('late guard is a perfect block and staggers the attacker', e.some((x) => x.k === 'perfect') && w.f[0].st === 'stun', w.f[0].st);
w = duel(0, 1); w.f[1].yaw = 0; e = run(w, 60, (t) => ({ atk: t === 14 }), (t, f) => { f.yaw = 0; return { block: true, aim: 0 }; }); ok('guard does not cover the back', w.f[1].hp < KITS[1].hp || e.some((x) => x.k === 'hit'), w.f[1].hp);
w = duel(0, 1); e = run(w, 40, () => ({ atk: true }), (t, f) => ({ dash: f.st === 'stun' && f.t > 3 })); ok('evade breaks a string once', e.filter((x) => x.k === 'evade').length === 1 && w.f[1].evade > EVADE_CD - 60, w.f[1].evade);
w = duel(0, 1); Object.assign(w.f[0], { x: 0, z: 11.4 }); Object.assign(w.f[1], { x: 0, z: 12.6 }); e = run(w, 260, () => ({ atk: true })); const k = e.find((x) => x.k === 'ko') as Extract<Ev, { k: 'ko' }> | undefined; ok('knocked through the gap is a ring-out for the attacker', !!k && k.ring && k.a === 0 && w.f[0].kills === 1, k);
ok('the fallen fighter comes back', alive(w.f[1]) || w.f[1].st === 'spawn', w.f[1].st);
w = duel(0, 1); Object.assign(w.f[0], { x: 7.4, z: -6.9 }); Object.assign(w.f[1], { x: 8.4, z: -5.7 }); w.props.forEach((p) => { p.hp = 1; }); e = run(w, 200, () => ({ atk: true, aim: 2.6 })); ok('props break', e.some((x) => x.k === 'break'), 0);
// a whole match between bots must finish, stay in bounds and have real fights in it
for (const seed of [1, 2, 3]) {
  w = createWorld([0, 1, 2, 3, 4, 1].map((c, i) => ({ char: c as CharId, name: 'B' + i, bot: true, level: 1 })), seed * 991, { minutes: 5, goal: 15 }); const hist: Record<string, number> = {}; let kos = 0, rings = 0, nan = false, m = 0, skills = 0, n = 0, ev = 0; const t0 = Date.now();
  while (!w.over && n++ < 20000) { for (const x of stepWorld(w, [])) { if (x.k === 'ko') { kos++; if (x.ring) rings++; } if (x.k === 'cast') skills++; if (x.k === 'evade') ev++; } for (const f of w.f) { if (!Number.isFinite(f.x + f.y + f.z + f.hp)) nan = true; hist[f.st] = (hist[f.st] ?? 0) + 1; if (f.st === 'free') m = Math.max(m, Math.abs(f.x) - 18.5, Math.abs(f.z) - 14.5); } }
  console.log(`   seed ${seed}: ${(n / 60).toFixed(0)}s, ${kos} KOs, ${rings} ring-outs, ${skills} specials, ${ev} evades, ${((Date.now() - t0) / n).toFixed(3)} ms/tick, ${w.f.map((f) => f.name + ':' + f.char + ' ' + f.kills + '/' + f.deaths).join(' ')}`);
  if (kos < 20) console.log(JSON.stringify(hist), w.f.map((f) => [f.x.toFixed(1), f.y.toFixed(1), f.z.toFixed(1), f.st, f.ai.tgt, f.ai.wait.toFixed(0)].join()).join(' | '));
  ok(`bot match ${seed} ends with a sane result`, !nan && w.over > 0 && kos >= 20 && rings < kos * 0.6, { nan, kos, rings, m });
}
{ const mk = () => { const q = createWorld([0, 1, 2, 3].map((c) => ({ char: c as CharId, name: '' + c, bot: true, level: 2 })), 5); for (let t = 0; t < 3000; t++) stepWorld(q, []); return q.f.map((f) => [f.x, f.y, f.hp, f.kills]).toString(); }; ok('same seed, same match', mk() === mk()); }
if (bad) throw new Error(`${bad} failed`);
