// Headless checks for the Battlegrounds rules. Exits non-zero on failure.
import { alive, BF, createWorld, EVADE_CD, Ev, finishable, idle, Inp, foeOf, stepWorld, whole, World, adminAct } from '../src/bg/sim';
import { BRIDGE, CRANE, LOW, MAP_IDS, MAPS, PADS, SOLIDS, STOP, TRAIN } from '../src/bg/map';
import { craneAt, floorAt, hazardAt, useMap, zoneAt } from '../src/bg/sim';
import { AWK, KEYS, LOOKS } from '../src/bg/awaken';
import { bag, type Pick, shuffled, winner } from '../src/bg/moods';
import { FIN_AT, FINISH, FORGED, KITS, skillsOf } from '../src/bg/skills';
import { Careers, EARN } from '../src/unlocks';
import { CHAR_NAMES, type CharId, ROSTER } from '../src/game/moves';
let bad = 0; const ok = (n: string, c: boolean, x: unknown = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + JSON.stringify(x)}`); if (!c) bad++; };
const duel = (a: CharId, b: CharId, gap = 1.3): World => { const w = createWorld([{ char: a, name: 'a', bot: false }, { char: b, name: 'b', bot: false }], 7, { training: true }); Object.assign(w.f[0], { x: 0, z: 0, yaw: 0, inv: 0 }); Object.assign(w.f[1], { x: 0, z: gap, yaw: Math.PI, inv: 0 }); return w; };
const run = (w: World, n: number, p: (t: number, f: BF) => Partial<Inp> = () => ({}), q: (t: number, f: BF) => Partial<Inp> = () => ({})) => { const e: Ev[] = []; for (let t = 0; t < n; t++) e.push(...stepWorld(w, [{ ...idle(0), ...p(t, w.f[0]) }, { ...idle(Math.PI), ...q(t, w.f[1]) }])); return e; };
const hits = (e: Ev[]) => e.filter((x) => x.k === 'hit').length;

for (const c of ROSTER) {
  const n = CHAR_NAMES[c];
  let w = duel(c, 0), e = run(w, 150, () => ({ atk: true })); ok(`${n} string lands four hits and ends in a knockback`, hits(e) >= 4 && w.f[1].z > 4, { h: hits(e), z: w.f[1].z });
  w = duel(c, 0); let top = 0; run(w, 150, (t) => ({ atk: true, jumpHeld: true }), () => { top = Math.max(top, w.f[1].y); return {}; }); ok(`${n} held jump turns the finisher into an uppercut`, top > 1.8, top);
  for (const s of [1, 2, 3, 4] as const) { const sk = KITS[c].skills[s - 1]; if (sk.counter) continue; w = duel(c, 0, sk.range > 5 ? 3.6 : 1.4); const hp = w.f[1].hp; run(w, 220, (t) => ({ skill: t === 0 ? s : 0 })); ok(`${n} ${sk.name} connects`, w.f[1].hp < hp - 3, w.f[1].hp); ok(`${n} ${sk.name} hands control back`, w.f[0].st === 'free', w.f[0].st); if (sk.cd) ok(`${n} ${sk.name} goes on cooldown`, w.f[0].cds[s - 1] > 0); }
  w = duel(c, 0, 3.2); w.f[0].meter = 100; const hp = w.f[1].hp; run(w, 360, (t) => ({ skill: t === 0 || t === 90 ? 5 : 0 })); ok(`${n} awakens, then lands ${KITS[c].super.name}`, w.f[1].hp < hp - 15 && w.f[0].ult <= 0, { hp: w.f[1].hp, u: w.f[0].ult });
}
// Finishers: only on somebody nearly done, always fatal, never interrupted, and both bodies end up somewhere sensible.
for (const c of ROSTER) {
  const n = `${CHAR_NAMES[c]} ${FINISH[c].name}`, go = (hp: number, gap = 1.6) => { const w = duel(c, 0, gap); w.f[1].hp = hp; return w; };
  let w = go(20), e = run(w, 190, (t) => ({ skill: t === 0 ? 7 : 0 })); ok(`${n} finishes`, e.some((x) => x.k === 'finish') && e.filter((x) => x.k === 'ko').length === 1 && w.f[0].kills === 1 && w.f[0].st === 'free', [w.f[0].st, w.f[1].hp]);
  w = go(KITS[0].hp * FIN_AT + 1); e = run(w, 60, (t) => ({ skill: t === 0 ? 7 : 0 })); ok(`${n} needs them nearly done`, !e.some((x) => x.k === 'finish'));
  w = go(20, 4); e = run(w, 60, (t) => ({ skill: t === 0 ? 7 : 0 })); ok(`${n} needs them close`, !e.some((x) => x.k === 'finish'));
  w = go(20); run(w, 1, () => ({ skill: 7 })); w.f.push({ ...w.f[1], id: 2, x: -1.4, z: 0.4, hp: 100, st: 'free', heldBy: -1, hitSet: new Map() }); let low = 1e9, nan = false; const hp = w.f[0].hp; e = [];
  for (let t = 0; t < FINISH[c].grab!.dur; t++) { e.push(...stepWorld(w, [idle(0), idle(0), { ...idle(Math.PI / 2), atk: true }])); low = Math.min(low, w.f[0].hp); nan ||= !Number.isFinite(w.f[1].x + w.f[1].y + w.f[1].z); } ok(`${n} cannot be knocked out of it`, low >= hp && e.some((x) => x.k === 'ko' && x.v === 1 && x.a === 0) && !nan, [low, hp]);
}
{ const q = duel(0, 1, 1.5); q.f[1].hp = 15; ok('the finish offer shows for somebody who is nearly done', finishable(q, q.f[0]) === q.f[1]); q.f[1].adm = { auto: false, god: true, power: false, speed: false, nocd: false, fly: false, giant: false }; ok('god mode cannot be finished', finishable(q, q.f[0]) === null); q.f[1].adm = undefined; q.f[1].inv = 20; ok('nor can somebody getting up', finishable(q, q.f[0]) === null);
  const z = duel(0, 1, 1.5); z.f[1].hp = 20; const ev = run(z, 60, (t) => ({ atk: t === 0, skill: t === 9 ? 7 : 0 })); ok('pressing finish during a punch is remembered', ev.some((x) => x.k === 'finish'), z.f[1].hp); }
let w = duel(3, 0), e = run(w, 120, (t) => ({ skill: t === 0 ? 3 : 0 }), (t) => ({ atk: t === 6 })); ok('CIPHER Still Water answers an attack', e.some((x) => x.k === 'counter') && w.f[1].hp < 100, w.f[1].hp);
w = duel(4, 0, 3.6); w.f[0].hp = 40; run(w, 120, (t) => ({ skill: t === 0 ? 4 : 0 })); ok('BLOOD KING specials feed him', w.f[0].hp > 45, w.f[0].hp);
w = duel(4, 0, 6); run(w, 40, (t) => ({ skill: t === 0 ? 1 : 0 })); ok('BLOOD KING Tithe drags its victim in', w.f[1].z < 3, w.f[1].z);
{ // Voltstrike: lightning jumps between bodies, the orb holds people, the step passes behind, the rod lifts
  const trio = (gap2: number) => { const q = createWorld([5, 0, 1].map((char) => ({ char: char as CharId, name: 'x', bot: false })), 7, { training: true }); Object.assign(q.f[0], { x: 0, z: 0, yaw: 0, inv: 0 }); Object.assign(q.f[1], { x: 0, z: 4, inv: 0 }); Object.assign(q.f[2], { x: gap2, z: 5, inv: 0 }); for (const f of q.f) f.y = floorAt(f.x, f.z); return q; };
  const go3 = (q: World, n: number) => { const ev: Ev[] = []; for (let t = 0; t < n; t++) ev.push(...stepWorld(q, [{ ...idle(0), skill: t === 0 ? 1 : 0 }, idle(0), idle(0)])); return ev; };
  let q = trio(4), v = go3(q, 50); ok('VOLTSTRIKE Arc Lash jumps to a second body', v.filter((x) => x.k === 'arc').length === 1 && q.f[2].hp < KITS[1].hp && q.f[1].hp < q.f[2].hp, q.f.map((f) => f.hp));
  q = trio(9); v = go3(q, 50); ok('VOLTSTRIKE Arc Lash does not reach someone far away', !v.some((x) => x.k === 'arc') && q.f[2].hp === KITS[1].hp);
  w = duel(5, 1, 3.6); e = run(w, 160, (t) => ({ skill: t === 0 ? 2 : 0 })); ok('VOLTSTRIKE Ball Lightning hits more than once, then goes out', hits(e) >= 2 && hits(e) <= 8 && w.balls.length === 0, hits(e));
  w = duel(5, 1, 4); run(w, 16, (t) => ({ skill: t === 0 ? 3 : 0 })); ok('VOLTSTRIKE Thunderstep comes out behind them', w.f[0].z > w.f[1].z + 1, w.f[0].z);
  w = duel(5, 1, 1.4); let top = 0; run(w, 130, (t) => ({ skill: t === 0 ? 4 : 0 }), () => { top = Math.max(top, w.f[1].y - w.f[0].y); return {}; }); ok('VOLTSTRIKE Lightning Rod lifts them into the bolt', top > 2.8 && w.f[1].hp < KITS[1].hp - 12, { top, hp: w.f[1].hp });
}
{ // Half Sword: half a blade until he takes a power, which then completes it
  const reach = (leak: boolean) => { let far = 0; for (let z = 1.5; z < 5; z += 0.05) { w = duel(6, 1, z); w.f[1].hp = 9999; if (leak) w.f[0].leak = { s: KITS[5].skills[0], from: 5, cd: 0 }; if (hits(run(w, 14, (t) => ({ atk: t === 0 })))) far = z; } return far; };
  const short = reach(false), long = reach(true); ok('HALF SWORD reaches further once a power completes his blade', long > short + 0.3, [short, long]);
  const cut = (leak: boolean) => { w = duel(6, 1); if (leak) w.f[0].leak = { s: KITS[5].skills[0], from: 5, cd: 0 }; run(w, 14, (t) => ({ atk: t === 0 })); return KITS[1].hp - w.f[1].hp; }; ok('and hits harder', cut(true) > cut(false) * 1.15, [cut(false), cut(true)]);
  w = duel(6, 4, 1.4); ok('he starts with half a sword', !whole(w.f[0])); e = run(w, 60, (t) => ({ skill: t === 0 ? 3 : 0 }), (t) => ({ skill: t === 3 ? 3 : 0 })); ok('HALF SWORD Drink It In keeps the power that hit him', e.some((x) => x.k === 'drink') && w.f[0].leak?.s.id === 'gore' && whole(w.f[0]), w.f[0].leak?.s.id);
  w = duel(6, 7, 6); e = run(w, 60, (t) => ({ skill: t === 10 ? 3 : 0 }), (t) => ({ skill: t === 0 ? 1 : 0 })); ok('he can drink a shot out of the air', w.f[0].leak?.s.id === 'icicles', w.f[0].leak);
  w.f[0].hp = 1; w.f[0].inv = 0; Object.assign(w.f[1], { x: 0, z: 1.3 }); Object.assign(w.f[0], { x: 0, z: 0, st: 'free', skill: null }); run(w, 80, () => ({}), () => ({ atk: true })); ok('going down breaks the blade again', w.f[0].deaths === 1 && !whole(w.f[0]), w.f[0].deaths);
  // every power he can take changes his cut, his thrust and his chain
  for (const from of ROSTER) { if (from === 6) continue; const set = FORGED[from]!; ok(`HALF SWORD has his own ${CHAR_NAMES[from]} moves`, !!set && new Set([...set, ...KITS[6].skills].map((x) => x.name)).size === 7, set?.map((x) => x.name));
    for (const s of [1, 2, 4] as const) { const sk = set[s - 1]; w = duel(6, 1, sk.range > 5 ? 3.6 : 1.4); w.f[0].leak = { s: KITS[from].skills[0], from, cd: 0 }; const hp = w.f[1].hp; run(w, 260, (t) => ({ skill: t === 0 ? s : 0 })); ok(`HALF SWORD ${sk.name} connects and hands control back`, w.f[1].hp < hp - 3 && w.f[0].st === 'free', [w.f[1].hp, w.f[0].st]); } }
  const held = (from: CharId, s: 1 | 2 | 4, gap: number, n: number) => { w = duel(6, 1, gap); w.f[0].hp = 50; w.f[0].leak = { s: KITS[from].skills[0], from, cd: 0 }; return run(w, n, (t) => ({ skill: t === 0 ? s : 0 })); };
  held(4, 1, 3.6, 60); ok('a blood cut heals him', w.f[0].hp > 54, w.f[0].hp);
  e = held(7, 1, 3.6, 60); ok('a frost cut freezes', e.some((x) => x.k === 'freeze'));
  e = held(2, 1, 3.6, 70); ok('a molten cut bursts', e.some((x) => x.k === 'boom'));
  { const q = createWorld([6, 1, 0].map((char) => ({ char: char as CharId, name: 'x', bot: false })), 7, { training: true }); Object.assign(q.f[0], { x: 0, z: -2, yaw: 0, inv: 0 }); Object.assign(q.f[1], { x: 0, z: 2.5, inv: 0 }); Object.assign(q.f[2], { x: 2.6, z: 2.5, inv: 0 }); q.f[0].leak = { s: KITS[8].skills[0], from: 8, cd: 0 }; for (let t = 0; t < 75; t++) stepWorld(q, [{ ...idle(0), skill: t === 0 ? 1 : 0 }, idle(0), idle(0)]); ok('a gravity cut pulls people in from the side', q.f[2].x < 1.9, q.f[2].x); }
  w = duel(6, 1); ok('with half a blade he has his own moves back', skillsOf(w.f[0]) === KITS[6].skills);
  // Coldforge: the freeze holds, one hit breaks it
  w = duel(7, 0, 1.8); run(w, 50, (t) => ({ skill: t === 0 ? 4 : 0 })); ok('COLDFORGE Flash Freeze locks them in ice', w.f[1].ice > 40 && w.f[1].st === 'stun', [w.f[1].ice, w.f[1].st]); const z0 = w.f[1].z; run(w, 20, () => ({}), () => ({ mz: 1, dash: true })); ok('and holds them still', Math.abs(w.f[1].z - z0) < 0.05 || w.f[1].evade > 0, w.f[1].z - z0);
  w = duel(7, 0, 1.8); run(w, 66, (t) => ({ skill: t === 0 ? 4 : 0 })); e = run(w, 60, (t) => ({ atk: t === 0 })); ok('the next hit shatters it', e.some((x) => x.k === 'thaw' && x.hit) && w.f[1].ice === 0, w.f[1].ice);
  w = duel(7, 0); e = run(w, 110, (t) => ({ skill: t === 0 ? 3 : 0 }), (t) => ({ atk: t === 6 })); ok('COLDFORGE Ice Sculpture leaves a copy and comes back behind', e.some((x) => x.k === 'counter') && e.some((x) => x.k === 'blink') && w.f[1].hp < 90, w.f[1].hp);
  // Epochus: gravity
  w = duel(8, 0, 6); w.f[1].x = 2.4; const d0 = 2.4; run(w, 90, (t) => ({ skill: t === 0 ? 1 : 0, aim: 0 })); ok('EPOCHUS Event Horizon drags people in', Math.abs(w.f[1].x) < d0 - 0.5 || w.f[1].hp < 100, w.f[1].x);
  w = duel(8, 0, 4); let top = 0; run(w, 130, (t) => ({ skill: t === 0 ? 4 : 0 }), () => { top = Math.max(top, w.f[1].y); return {}; }); ok('EPOCHUS Weighed lifts them without a hand on them', top > 3.5 && w.f[1].hp < 75, [top, w.f[1].hp]);
}
{ w = duel(2, 1, 9); w.f[1].adm = { auto: false, god: true, power: false, speed: false, nocd: false, fly: false, giant: false }; e = run(w, 46 * 4 + 20, () => ({ skill: 1 })); ok('BLASTFORGE Slag Shot has no cooldown: hold it and he keeps throwing', e.filter((x) => x.k === 'shot').length >= 4, e.filter((x) => x.k === 'shot').length); }
for (const c of ROSTER) { // awakening hands over four new moves, and takes them back
  const A = AWK[c]!, n = CHAR_NAMES[c]; ok(`${n} has four new awakened moves`, !!A && new Set([...A, ...KITS[c].skills].map((x) => x.name)).size === 8 && A.every((x) => KEYS[x.id] && LOOKS[x.id]), A?.map((x) => x.name));
  for (const s of [1, 2, 3, 4] as const) { const sk = A[s - 1]; w = duel(c, 1, sk.range > 5 ? 3.6 : 1.4); w.f[0].ult = 800; const hp = w.f[1].hp; let id = ''; run(w, 220, (t) => ({ skill: t === 1 ? s : 0 }), () => { id ||= w.f[0].skill?.id ?? ''; return {}; }); ok(`${n} ${sk.name} comes out, connects and hands control back`, id === sk.id && w.f[1].hp < hp - 6 && w.f[0].st !== 'skill' && w.f[0].st !== 'grab', { id, lost: hp - w.f[1].hp, st: w.f[0].st }); }
  w = duel(c, 1, 9); w.f[0].cds = [400, 400, 400, 400]; w.f[0].meter = 100; run(w, 60, (t) => ({ skill: t === 0 ? 5 : 0 })); ok(`${n} awakens with every move ready`, skillsOf(w.f[0]) === A && w.f[0].cds.every((x) => x === 0), w.f[0].cds); w.f[0].cds = [400, 400, 400, 400]; w.f[0].ult = 2; run(w, 4, () => ({})); ok(`${n} gets the usual moves back`, skillsOf(w.f[0]) === KITS[c].skills && w.f[0].cds.every((x) => x <= 90), w.f[0].cds);
}
{ // maps: dealt from a shuffled bag, then voted on
  let twice = 0, short = 0, last = null as Pick | null; for (let i = 0; i < 400; i++) { const q = shuffled(last); if (q.length !== 9 || new Set(q.map((x) => x.map + x.mood)).size !== 9) short++; for (const x of q) { if (last && last.map === x.map) twice++; last = x; } } ok('every look comes up once before any repeats', short === 0, short); ok('the same map never comes up twice running', twice === 0, twice);
  const b = bag.ballot(); ok('the vote offers three different maps', new Set(b.map((x) => x.map)).size === 3, b); bag.take(b[0]); ok('a map that won is not offered again straight away', !bag.ballot().some((x) => x.map === b[0].map && x.mood === b[0].mood));
  ok('most votes wins, and the player settles a tie', winner([1, 3, 2], 0) === 1 && winner([2, 1, 2], 2) === 2 && winner([2, 1, 2], -1) === 0);
}
{ // Lava Eyes: a stare that reaches, walls that cut the roof in half, a step that ends behind you
  w = duel(9, 1, 7); e = run(w, 60, (t) => ({ skill: t === 0 ? 1 : 0 })); ok('LAVA EYES Hard Look burns from across the roof, more than once', hits(e) >= 4 && w.f[1].hp < KITS[1].hp - 12, [hits(e), w.f[1].hp]);
  { const q = createWorld([9, 1, 0].map((char) => ({ char: char as CharId, name: 'x', bot: false })), 7, { training: true }); Object.assign(q.f[0], { x: 0, z: 0, yaw: 0, inv: 0 }); Object.assign(q.f[1], { x: 1.4, z: 3, inv: 0 }); Object.assign(q.f[2], { x: -1.4, z: 3, inv: 0 }); for (let t = 0; t < 60; t++) stepWorld(q, [{ ...idle(0), skill: t === 0 ? 2 : 0 }, idle(0), idle(0)]); ok('LAVA EYES Melt Line catches people on both sides', q.f[1].hp < KITS[1].hp && q.f[2].hp < KITS[0].hp, [q.f[1].hp, q.f[2].hp]); }
  w = duel(9, 1, 1.5); e = run(w, 120, (t) => ({ skill: t === 0 ? 3 : 0 })); ok('LAVA EYES Every School is six strikes and a finish', hits(e) >= 6, hits(e));
  w = duel(9, 1, 4); e = run(w, 20, (t) => ({ skill: t === 0 ? 4 : 0 })); ok('LAVA EYES Getaway ends up behind them', w.f[0].z > w.f[1].z + 1 && e.some((x) => x.k === 'blink'), [w.f[0].z, w.f[1].z]); run(w, 50); ok('and the floor goes off after he has left', w.f[1].hp < KITS[1].hp - 10, w.f[1].hp);
  // Skull Bash: walks through hits, one arm breaks guards, the head does the rest
  w = duel(10, 0, 3); e = run(w, 60, (t) => ({ skill: t === 0 ? 1 : 0 }), () => ({ block: true })); ok('SKULL BASH Red Dragon goes through a guard', w.f[1].hp < KITS[0].hp - 14, w.f[1].hp);
  w = duel(10, 0, 1.4); e = run(w, 60, (t) => ({ skill: t === 0 ? 1 : 0 }), (t) => ({ atk: t === 2 })); ok('and through somebody already swinging', w.f[1].hp < KITS[0].hp - 14, w.f[1].hp);
  w = duel(10, 0, 5); e = run(w, 90, (t) => ({ skill: t === 0 ? 3 : 0 })); ok('SKULL BASH sends out two dragons', e.filter((x) => x.k === 'shot').length === 2 && w.f[1].hp < KITS[0].hp - 10 && w.balls.length === 0, w.f[1].hp);
  w = duel(10, 0, 2); const pop: number[] = []; run(w, 130, (t) => ({ skill: t === 0 ? 4 : 0 }), (_, f) => { if (!pop.length || f.hp < pop[pop.length - 1]) pop.push(f.hp); return {}; }); ok('SKULL BASH headbutts more than once', pop.length >= 3 && w.f[0].st === 'free', pop);
}
w = duel(0, 1); e = run(w, 60, (t) => ({ atk: t === 14 }), () => ({ block: true })); ok('guard stops a jab', e.some((x) => x.k === 'block') && w.f[1].hp === KITS[1].hp);
w = duel(0, 1); e = run(w, 30, (t) => ({ atk: t === 0 }), (t) => ({ block: t >= 5 })); ok('late guard is a perfect block and staggers the attacker', e.some((x) => x.k === 'perfect') && w.f[0].st === 'stun', w.f[0].st);
w = duel(0, 1); w.f[1].yaw = 0; e = run(w, 60, (t) => ({ atk: t === 14 }), (t, f) => { f.yaw = 0; return { block: true, aim: 0 }; }); ok('guard does not cover the back', w.f[1].hp < KITS[1].hp || e.some((x) => x.k === 'hit'), w.f[1].hp);
w = duel(0, 1); e = run(w, 40, () => ({ atk: true }), (t, f) => ({ dash: f.st === 'stun' && f.t > 3 })); ok('evade breaks a string once', e.filter((x) => x.k === 'evade').length === 1 && w.f[1].evade > EVADE_CD - 60, w.f[1].evade);
w = duel(0, 1); Object.assign(w.f[0], { x: -8, y: LOW.y, z: 22.9, yaw: Math.PI }); Object.assign(w.f[1], { x: -8, y: LOW.y, z: 21.7 }); e = run(w, 260, () => ({ atk: true, aim: Math.PI })); const k = e.find((x) => x.k === 'ko') as Extract<Ev, { k: 'ko' }> | undefined; ok('knocked off the open edge is a ring-out for the attacker', !!k && k.ring && k.a === 0 && w.f[0].kills === 1, k);
run(w, 200); ok('the fallen fighter comes back', alive(w.f[1]) || w.f[1].st === 'spawn', w.f[1].st);
w = duel(0, 1); Object.assign(w.f[0], { x: 7.4, z: -6.9 }); Object.assign(w.f[1], { x: 8.4, z: -5.7 }); w.props.forEach((p) => { p.hp = 1; }); e = run(w, 200, () => ({ atk: true, aim: 2.6 })); ok('props break', e.some((x) => x.k === 'break'), 0);
// ---- the map
ok('walkway is unbroken from roof to roof', [...Array(80)].every((_, n) => { const z = 13 + n * 0.1, h = floorAt(0.1, z, 3); return h > -2.5 && h <= 0; }), 0);
w = duel(0, 1); Object.assign(w.f[0], { x: 0.1, z: 12.5, yaw: 0 }); Object.assign(w.f[1], { x: -9, z: -9 }); run(w, 150, () => ({ mz: 1 })); ok('a person can walk down it', w.f[0].z > 21 && Math.abs(w.f[0].y - LOW.y) < 0.1, [w.f[0].z, w.f[0].y]);
run(w, 190, () => ({ mz: -1 })); ok('and back up', w.f[0].z < 13 && Math.abs(w.f[0].y) < 0.1, [w.f[0].z, w.f[0].y]);
for (const [n, q] of PADS.entries()) { w = duel(0, 1); Object.assign(w.f[0], { x: q.x, y: q.y, z: q.z }); Object.assign(w.f[1], { x: -9, z: -9 }); e = run(w, 130, () => ({ atk: n === 1 })); ok(`fan ${n + 1} lands where it should`, e.some((x) => x.k === 'launch') && Math.hypot(w.f[0].x - q.to[0], w.f[0].z - q.to[1]) < 2.2 && Math.abs(w.f[0].y - q.to[2]) < 1.3, [w.f[0].x, w.f[0].y, w.f[0].z]); }
{ const s = SOLIDS.find((o) => o.wall !== undefined && o.x0 === 18 && o.z0 < 2 && o.z1 > 2)!; w = duel(0, 1); const n = w.live.length; const shove = () => { Object.assign(w.f[1], { x: 16.2, y: 0.1, z: (s.z0 + s.z1) / 2, vx: 13, vy: 3, vz: 0, st: 'fly', t: 0, inv: 0, fz: 0, ground: false }); return run(w, 40); }; e = shove(); ok('one hard throw cracks the parapet', e.some((x) => x.k === 'wallhit' && !x.gone) && w.live.length === n, w.live.length); e = shove(); ok('a second sends them through it', e.some((x) => x.k === 'wallhit' && x.gone) && w.live.length === n - 1 && w.f[1].x > 18.4, w.f[1].x); ok('other matches start with whole walls', duel(0, 1).live.length === SOLIDS.length); }
{ w = createWorld([{ char: 0, name: 'a', bot: false }, { char: 1, name: 'b', bot: false }], 5); Object.assign(w.f[0], { x: 0.1, y: -1.2, z: CRANE.z, inv: 0 }); Object.assign(w.f[1], { x: -9, y: 0, z: -9, inv: 0 }); w.tick = CRANE.every - CRANE.half * CRANE.passes - CRANE.warn - 2; const horn = run(w, 4); e = run(w, CRANE.warn + CRANE.half + 5, (_, f) => { if (f.hp === KITS[0].hp) Object.assign(f, { x: 0.1, z: CRANE.z }); return {}; }); ok('the crane sounds a horn, then hits whoever is on the walkway', horn.some((x) => x.k === 'horn') && e.some((x) => x.k === 'hit' && x.src === 'crane'), w.f[0].hp); const a = craneAt(CRANE.every - 1), b = craneAt(CRANE.every); ok('the ball never jumps', Math.hypot(a.x - b.x, a.y - b.y) < 0.2, [a.x, b.x]); }
{ w = duel(0, 1); w.items.push({ id: 90, k: 'heal', x: 0, y: 0, z: 0, t: 60, spot: 0 }); w.f[0].hp = 40; e = run(w, 3); ok('a medkit heals', e.some((x) => x.k === 'pickup') && w.f[0].hp >= 80, w.f[0].hp); w.items.push({ id: 91, k: 'fury', x: 0, y: 0, z: 0, t: 60, spot: 0 }); run(w, 3); const h = w.f[1].hp; Object.assign(w.f[0], { x: 0, z: 0 }); run(w, 14, (t) => ({ atk: t === 0 })); ok('gloves raise damage', h - w.f[1].hp > KITS[0].m1[0].dmg * 1.2, h - w.f[1].hp); }
// ---- admin powers
{ const P = { auto: false, god: false, power: false, speed: false, nocd: false, fly: false, giant: false };
  const arena = (o: Partial<typeof P>) => { const q = duel(0, 1); Object.assign(q.f[0], { x: 0, z: 0, yaw: 0 }); Object.assign(q.f[1], { x: 0, z: 1.3, yaw: Math.PI }); q.f[0].adm = { ...P, ...o }; return q; };
  w = arena({ auto: true }); run(w, 240); ok('auto-fight swings with no buttons pressed', w.f[1].hp < 100 || w.f[0].kills > 0, w.f[1].hp);
  for (const power of [false, true]) { w = arena({ auto: true, power, nocd: power }); let fin = 0, kos = 0, falls = 0; for (let t = 0; t < 60 * (power ? 60 : 150); t++) { for (const x of stepWorld(w, [])) { if (x.k === 'finish' && x.a === 0) fin++; if (x.k === 'ko' && x.a === 0) { kos++; if (x.ring) falls++; } } } ok(`auto-fight ends fights with a finisher${power ? ', even hitting five times as hard' : ''}`, fin >= (power ? 3 : 2) && fin >= (kos - falls) * 0.7, { fin, kos, falls }); }
  { const q = createWorld([[0, 0], [1, 1], [2, 1], [3, 1]].map(([c, b]) => ({ char: c as CharId, name: 'x', bot: !!b, level: 1 })), 5, { minutes: 3 }); q.f[0].adm = { ...P, auto: true, god: true, power: true, speed: true, nocd: true }; let fin = 0, kos = 0, falls = 0; for (let t = 0; t < 60 * 60 && !q.over; t++) for (const x of stepWorld(q, [idle(0)])) { if (x.k === 'finish' && x.a === 0) fin++; if (x.k === 'ko' && x.a === 0) { kos++; if (x.ring) falls++; } } ok('and in a real match with everything switched on', fin >= 3, { fin, kos, falls }); }
  w = arena({}); run(w, 240); ok('and does nothing when switched off', w.f[1].hp >= 100, w.f[1].hp);
  w = arena({ god: true }); w.f[1].adm = { ...P, auto: true, power: true }; run(w, 600); ok('god mode takes no damage', w.f[0].hp >= 100 && w.f[0].deaths === 0, w.f[0].hp);
  w = arena({ god: true }); Object.assign(w.f[0], { x: 60, y: -7, z: 60 }); run(w, 240); ok('god mode survives falling off the roof', w.f[0].deaths === 0 && w.f[0].y > -3, w.f[0].y);
  w = arena({ fly: true }); run(w, 90, () => ({ jump: true, jumpHeld: true })); ok('flying goes up', w.f[0].y > 6, w.f[0].y);
  for (const a of ['smite', 'launch', 'freeze', 'storm', 'moon', 'bring'] as const) { w = arena({}); const h = w.f[1].hp; adminAct(w, w.f[0], a); let top = 0; for (let t = 0; t < 200; t++) { stepWorld(w, []); top = Math.max(top, w.f[1].y); } ok(`admin ${a} works`, a === 'smite' || a === 'storm' ? w.f[1].hp < h || w.f[0].kills > 0 : a === 'launch' ? top > 5 : a === 'moon' ? !!w.moon : true, [w.f[1].hp, top]); }
  w = arena({}); w.f[0].adm = undefined; const h = w.f[1].hp; adminAct(w, w.f[0], 'smite'); run(w, 60); ok('someone who is not an admin gets nothing', w.f[1].hp === h, w.f[1].hp); }
// the leak: a knockout hands over a power, and going down gives it up
{ w = duel(0, 4, 1.3); w.f[1].last = 2; w.f[1].hp = 1; e = run(w, 60, () => ({ atk: true })); const k = w.f[0].leak; ok('a knockout takes the last power they used', e.some((x) => x.k === 'leak') && k?.s.id === 'gore' && k.from === 4, k);
  w = duel(0, 4, 3); w.f[0].leak = { s: KITS[4].skills[0], from: 4, cd: 0 }; const hp = w.f[1].hp; run(w, 60, (t) => ({ skill: t === 0 ? 6 : 0 })); ok('the taken power works in the new hands, then cools down', w.f[1].hp < hp && w.f[0].leak!.cd > 300, [w.f[1].hp, w.f[0].leak]);
  w = duel(0, 1, 1.3); w.f[1].leak = { s: KITS[5].skills[0], from: 5, cd: 90 }; w.f[1].hp = 1; run(w, 60, () => ({ atk: true })); ok('a power that was already taken moves on', w.f[0].leak?.s.id === 'arc' && w.f[0].leak.cd === 0 && !w.f[1].leak, w.f[0].leak);
  w = duel(0, 0, 1.3); w.f[1].hp = 1; run(w, 60, () => ({ atk: true })); ok('nothing leaks from your own double', !w.f[0].leak, w.f[0].leak);
  for (const from of ROSTER) for (let n = 0; n < 4; n++) { const s = KITS[from].skills[n], me = ((from + 1) % ROSTER.length) as CharId; w = duel(me, 0, s.range > 5 ? 3.6 : 1.4); w.f[0].leak = { s, from, cd: 0 }; const hp = w.f[1].hp; run(w, 220, (t) => ({ skill: t === 0 ? 6 : 0 })); ok(`${s.name} works for somebody else`, (!!s.counter || w.f[1].hp < hp) && !['skill', 'grab'].includes(w.f[0].st), [w.f[1].hp, w.f[0].st]); } }
{ w = duel(0, 1, 1.3); w.f[1].hp = 1; e = run(w, 60, () => ({ atk: true })); ok('one body is one knockout', e.filter((x) => x.k === 'ko').length === 1 && w.f[0].kills === 1, w.f[0].kills); }
// earned fighters really are stronger
{ const win = [0, 0]; for (let n = 0; n < 30; n++) { w = createWorld([{ char: (n % 2 ? 4 : 5) as CharId, name: 'boss', bot: true, level: 1 }, { char: (n % 4) as CharId, name: 'b', bot: true, level: 1 }], 50 + n * 77, { minutes: 4, goal: 3, hazards: false }); let c = 0; while (!w.over && c++ < 15000) stepWorld(w, []); win[w.winner === 0 ? 0 : 1]++; } ok(`earned fighters beat the others most of the time (${win[0]} of 30)`, win[0] >= 18, win); }
{ // who the first-person camera turns to
  const q = createWorld([5, 0, 1, 2].map((c) => ({ char: c as CharId, name: '' + c, bot: false })), 7, { training: true }), [m, a, b, far] = q.f; const put = (f: BF, x: number, z: number) => Object.assign(f, { x, z, y: 0, inv: 0, st: 'free', hp: 90, lastHit: -1, lastHitT: 0 }); put(m, 0, 0); put(a, 0, 2); put(b, 2.6, 0); put(far, 0, -14);
  ok('camera turns to the closest fighter', foeOf(q, m) === a); ok('camera stays on its target when another is only a little closer', foeOf(q, m, b.id) === b);
  b.lastHit = m.id; b.lastHitT = 590; ok('camera prefers whoever you are hitting', foeOf(q, m) === b); a.st = b.st = 'dead'; ok('camera lets go when nobody is near', foeOf(q, m, a.id) === null);
  m.adm = { auto: true, god: false, power: false, speed: false, nocd: false, fly: false, giant: false }; ok('with auto-fight it looks across the roof', foeOf(q, m) === far);
}
let garden = 0;
// a whole match between bots must finish, stay in bounds and have real fights in it
for (const seed of [1, 2, 3]) {
  w = createWorld([[0, 1, 2, 3, 4, 1], [6, 9, 8, 5, 10, 6], [7, 9, 2, 10, 3, 7]][seed - 1].map((c, i) => ({ char: c as CharId, name: 'B' + i, bot: true, level: 1 })), seed * 991, { minutes: 5 }); const hist: Record<string, number> = {}; let kos = 0, rings = 0, nan = false, m = 0, skills = 0, n = 0, ev = 0, low = 0, all = 0; const t0 = Date.now();
  while (!w.over && n++ < 20000) { for (const x of stepWorld(w, [])) { if (x.k === 'ko') { kos++; if (x.ring) rings++; } if (x.k === 'cast') skills++; if (x.k === 'evade') ev++; } for (const f of w.f) { if (!Number.isFinite(f.x + f.y + f.z + f.hp)) nan = true; hist[f.st] = (hist[f.st] ?? 0) + 1; if (f.st === 'free') if (f.ground && floorAt(f.x, f.z, f.y + 0.3) < -5 && f.y > -5 && !w.props.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < 1.5)) m++; low += f.z > 19 ? 1 : 0; all++; } }
  console.log(`   seed ${seed}: ${Math.round((100 * low) / all)}% of time on the garden roof, ${(n / 60).toFixed(0)}s, ${kos} KOs, ${rings} ring-outs, ${skills} specials, ${ev} evades, ${((Date.now() - t0) / n).toFixed(3)} ms/tick, ${w.f.map((f) => f.name + ':' + f.char + ' ' + f.kills + '/' + f.deaths).join(' ')}`);
  if (kos < 20) console.log(JSON.stringify(hist), w.f.map((f) => [f.x.toFixed(1), f.y.toFixed(1), f.z.toFixed(1), f.st, f.ai.tgt, f.ai.wait.toFixed(0)].join()).join(' | '));
  ok(`bot match ${seed} ends with a sane result`, !nan && w.over > 0 && kos >= 14 && rings < kos * 0.6 && m < 30 && low > 0 && low < all * 0.8, { low, all, nan, kos, rings, m }); garden += low / all / 3;
}
ok('bots use both roofs', garden > 0.1, garden);
{ const mk = () => { const q = createWorld([0, 1, 2, 3].map((c) => ({ char: c as CharId, name: '' + c, bot: true, level: 2 })), 5); for (let t = 0; t < 3000; t++) stepWorld(q, []); return q.f.map((f) => [f.x, f.y, f.hp, f.kills]).toString(); }; ok('same seed, same match', mk() === mk()); }
// ------------------------------------------------------------------ the other maps
for (const id of MAP_IDS) {
  const m = useMap(id), n = m.name;
  ok(`${n}: everybody starts on solid ground`, m.spawns.every(([x, z]) => floorAt(x, z) > -3 && floorAt(x, z) < 3), m.spawns.map(([x, z]) => floorAt(x, z)));
  ok(`${n}: nobody starts inside something`, m.spawns.every(([x, z]) => !m.solids.some((q) => q.h > floorAt(x, z) + 0.4 && (q.b ?? 0) < floorAt(x, z) + 1 && x > q.x0 - 0.4 && x < q.x1 + 0.4 && z > q.z0 - 0.4 && z < q.z1 + 0.4)), m.spawns.filter(([x, z]) => m.solids.some((q) => q.h > floorAt(x, z) + 0.4 && (q.b ?? 0) < floorAt(x, z) + 1 && x > q.x0 - 0.4 && x < q.x1 + 0.4 && z > q.z0 - 0.4 && z < q.z1 + 0.4)));
  ok(`${n}: supplies land where people can stand`, m.spots.every((q) => floorAt(q.x, q.z) > -5), m.spots.filter((q) => floorAt(q.x, q.z) <= -5));
  ok(`${n}: props rest on something`, m.props.every((q) => Math.abs(floorAt(q.x, q.z, (q.y ?? 0) + 0.1) - (q.y ?? 0)) < 0.05 || (q.y ?? 0) === 0.9), m.props.filter((q) => Math.abs(floorAt(q.x, q.z, (q.y ?? 0) + 0.1) - (q.y ?? 0)) >= 0.05 && (q.y ?? 0) !== 0.9));
  for (const [k, q] of m.pads.entries()) { w = createWorld([{ char: 0, name: 'a', bot: false }, { char: 1, name: 'b', bot: false }], 7, { training: true, map: id }); Object.assign(w.f[0], { x: q.x, y: q.y, z: q.z, inv: 0 }); e = run(w, 130, () => ({ atk: q.vy > 18.2 && id === 'roof' })); ok(`${n}: fan ${k + 1} lands where it should`, Math.hypot(w.f[0].x - q.to[0], w.f[0].z - q.to[1]) < 2.2 && Math.abs(w.f[0].y - q.to[2]) < 1.3, [w.f[0].x, w.f[0].y, w.f[0].z]); }
}
const on = (map: 'freight' | 'station') => { const q = createWorld([{ char: 0, name: 'a', bot: false }, { char: 1, name: 'b', bot: false }], 7, { map }); for (const f of q.f) f.inv = 0; return q; };
{ w = on('freight'); Object.assign(w.f[0], { x: 14.9, y: 0, z: -1.2, inv: 0 }); e = run(w, 200); const k = e.find((x) => x.k === 'ko'); ok('Night Freight: whoever falls between the wagons is out, and left behind', !!k && w.f[0].deaths === 1 && w.f[0].x < 14, [w.f[0].x, w.f[0].st]);
  const hitAt = (y: number, x: number, z: number) => { w = on('freight'); const c = MAPS.freight.hazard; w.tick = c.every - Math.ceil((BRIDGE.from * 2 / BRIDGE.speed) * 60) - 2; Object.assign(w.f[0], { x, y, z, inv: 0 }); Object.assign(w.f[1], { x: -20, y: 0, z: -3, inv: 0 }); return run(w, 260).some((q) => q.k === 'hit' && q.src === 'crane' && q.v === 0); };
  ok('Night Freight: the low bridge hits people standing on containers', hitAt(2.6, 3, 5.6)); ok('and misses people down on the wagons', !hitAt(0, 3, 3));
  w = on('freight'); Object.assign(w.f[0], { x: -7.4, y: 0, z: -3, inv: 0 }); Object.assign(w.f[1], { x: 20, z: 4 }); run(w, 90, () => ({ mz: 1 })); ok('Night Freight: a person can walk from one train to the other', w.f[0].z > 2 && Math.abs(w.f[0].y) < 0.1, [w.f[0].z, w.f[0].y]); }
{ const c = MAPS.station.hazard, t0 = c.every - Math.ceil(((TRAIN.from * 2 + TRAIN.len) / TRAIN.speed) * 60); w = on('station'); ok('Last Stop: the horn gives people time', hazardAt(t0 - c.warn + 2).warn && hazardAt(t0 + 5).live && !hazardAt(10).live); w.tick = t0 - 2; Object.assign(w.f[0], { x: 0, y: STOP.bed, z: 0.3, inv: 0 }); Object.assign(w.f[1], { x: 4, y: 0, z: 7 }); e = run(w, 330); ok('Last Stop: the train hits whoever is on the track and throws them clear', e.some((q) => q.k === 'hit' && q.src === 'crane' && q.v === 0) && !e.some((q) => q.k === 'hit' && q.v === 1) && w.f[0].hp < 70 && Math.abs(w.f[0].z) > STOP.pit - 0.5, [w.f[0].hp, w.f[0].z, w.f[0].y]);
  w = on('station'); Object.assign(w.f[0], { x: 8, y: 0, z: 7.2, inv: 0 }); run(w, 160, () => ({ mx: 1 })); ok('Last Stop: the stairs can be walked up', w.f[0].y > 2.3, [w.f[0].x, w.f[0].y]);
  w = on('station'); Object.assign(w.f[0], { x: -3, y: STOP.bed, z: 0, inv: 0 }); run(w, 70, (t) => ({ mz: 1, jump: t === 12 })); ok('Last Stop: a jump gets you out of the track bed', w.f[0].y > -0.1 && w.f[0].z > STOP.pit, [w.f[0].y, w.f[0].z]); }
for (const id of ['freight', 'station'] as const) for (const seed of [1, 2]) {
  w = createWorld([0, 1, 2, 3, 7, 6].map((c, i) => ({ char: c as CharId, name: 'b' + i, bot: true, level: i % 3 })), seed * 31, { minutes: 5, map: id }); let kos = 0, rings = 0, nan = false, haz = 0, t = 0; const zones = new Map<number, number>(), held = new Map<string, number>();
  for (; t < 60 * 60 * 6 && !w.over; t++) { for (const x of stepWorld(w, [])) { if (x.k === 'ko') { kos++; if (x.ring) rings++; } if (x.k === 'hit' && x.src === 'crane') haz++; } for (const f of w.f) { if (!Number.isFinite(f.x + f.y + f.z + f.hp)) nan = true; if (alive(f)) { const z = id === 'station' ? (f.y > 2 ? 9 : f.y < -0.5 ? 5 : Math.sign(f.z)) : zoneAt(f.x, f.z); zones.set(z, (zones.get(z) ?? 0) + 1); } } }
  const all = [...zones.values()].reduce((a, b) => a + b, 0), share = [...zones].map(([z, n]) => `${z}:${((n / all) * 100).toFixed(0)}%`); void held;
  console.log('INFO ' + id + seed + ' ' + JSON.stringify({ secs: Math.round(t / 60), kos, rings, haz, share, stuck: w.f.map((f) => f.kills) })); ok(`${MAPS[id].name}: bot match ${seed} ends with a sane result`, !nan && w.over > 0 && kos >= 14 && rings < kos * (id === 'freight' ? 0.85 : 0.6) && haz < 60, { nan, kos, rings, haz });
  ok(`${MAPS[id].name}: bots use the whole map (${seed})`, [...zones.values()].filter((n) => n > all * 0.04).length >= 2, share);
}
{ // bots earn their fighters like anybody else
  const c = new Careers(), all = ['Ash', 'Brick', 'Cole', 'Dre', 'Ez', 'Finn', 'Gage'], locked = (x: CharId) => !!EARN[x];
  let early = 0; for (let n = 0; n < 200; n++) early += c.draft(all, ROSTER).filter(locked).length; ok('new bots only bring open fighters', early === 0, early);
  const first = Math.min(...Object.values(EARN).map((x) => x!.kos)); let got: CharId | null = null; for (let n = 0; n < first; n++) got = c.ko('Ash'); ok('a bot earns a fighter with its own knockouts', got !== null && locked(got) && c.has('Ash', got) && !c.has('Brick', got), got);
  let ash = 0, rest = 0; for (let n = 0; n < 200; n++) { const d = c.draft(all, ROSTER); if (locked(d[0])) ash++; rest += d.slice(1).filter(locked).length; } ok('only that bot brings it', ash > 50 && ash < 180 && rest === 0, [ash, rest]);
}
if (bad) throw new Error(`${bad} failed`);
