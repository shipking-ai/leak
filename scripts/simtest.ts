// Headless smoke test of the pure simulation: AI vs AI match, specials, rounds, match end.
import { createMatch, stepMatch, IN_LIGHT, IN_BLOCK, IN_AWAKEN, IN_HEAVY, IN_DASH, IN_JUMP, IN_AIR_DASH, FORGE_AWAKEN_TICKS, CIPHER_AWAKEN_TICKS, CIPHER_HP, ARENA_HALF, cloneState, maxHp, awakenMaxTicks } from '../src/sim';
import type { FighterState, MatchState } from '../src/sim';
import { CHAR_NAMES, type CharId } from '../src/game/moves';
import { AIController } from '../src/game/ai';

function runAiMatch(seed: number, l0 = 2, l1 = 1, c0: CharId = 0, c1: CharId = 1) {
  const st = createMatch(c0, c1, seed);
  const aiA = new AIController(l0), aiB = new AIController(l1);
  const counts: Record<string, number> = {};
  let ticks = 0, maxCombo = 0;
  st.phase = 'fight'; st.phaseTicks = 0; st.timer = 3600;
  while ((st.phase as string) !== 'matchOver' && ticks < 24000) {
    const masks: [number, number] = [aiA.think(st, 0), aiB.think(st, 1)];
    for (const ev of stepMatch(st, masks)) {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
      if (ev.type === 'hit') maxCombo = Math.max(maxCombo, ev.combo);
    }
    ticks++;
  }
  return { ticks, phase: st.phase, winner: st.winner, rounds: [st.f[0].roundsWon, st.f[1].roundsWon], hp: [st.f[0].hp, st.f[1].hp], maxCombo, counts };
}

for (const [seed, a, b] of [[12345, 2, 1], [999, 1, 1], [4242, 1, 2], [31337, 0, 1]] as const) {
  console.log(`AI match seed=${seed} lv=${a}v${b}:`, JSON.stringify(runAiMatch(seed, a, b)));
}

// Scripted check: P1 light chain hits P2; verify combo, damage, hitstun.
{
  const st = createMatch(0, 1, 7);
  st.phase = 'fight'; st.phaseTicks = 0;
  for (const f of st.f) f.x = f.char === 0 ? -1.05 : 0.85;
  const events: string[] = [];
  for (let t = 0; t < 90; t++) {
    let mask = 0;
    if (t === 0 || t === 6 || t === 13) mask = IN_LIGHT;
    for (const ev of stepMatch(st, [mask, 0])) events.push(ev.type + (ev.type === 'hit' ? `:${ev.move}:${ev.dmg}:c${ev.combo}` : ''));
  }
  console.log('ROOK chain:', events.join(' '), '| hp2=', st.f[1].hp.toFixed(1), 'p1meter=', st.f[0].meter.toFixed(1));
}

// Scripted check: Cable chain.
{
  const st = createMatch(1, 0, 7);
  st.phase = 'fight'; st.phaseTicks = 0;
  for (const f of st.f) f.x = f.char === 0 ? 0.85 : -1.05;
  const events: string[] = [];
  for (let t = 0; t < 110; t++) {
    let mask = 0;
    if (t === 0 || t === 9 || t === 20) mask = IN_LIGHT;
    for (const ev of stepMatch(st, [mask, 0])) events.push(ev.type + (ev.type === 'hit' ? `:${ev.move}:${ev.dmg}:c${ev.combo}` : ''));
  }
  console.log('CABLE chain:', events.join(' '), '| hp2=', st.f[1].hp.toFixed(1), 'p1meter=', st.f[0].meter.toFixed(1));
}

// Scripted: block + parry timing.
{
  const st = createMatch(0, 1, 8);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -0.95; st.f[1].x = 0.95;
  const ev1: string[] = [];
  for (let t = 0; t < 40; t++) {
    for (const ev of stepMatch(st, [t > 6 ? IN_BLOCK : 0, t === 0 ? IN_LIGHT : 0])) ev1.push(ev.type);
  }
  console.log('parry test (late block):', ev1.join(' '), 'p1hp=', st.f[0].hp.toFixed(1), 'p2hp=', st.f[1].hp.toFixed(1), 'p1meter=', st.f[0].meter.toFixed(1));
}

// Scripted: Awakening -> attack -> KO -> finisher -> roundOver -> matchOver.
{
  const st = createMatch(0, 1, 9);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -1.0; st.f[1].x = 0.9;
  st.f[0].roundsWon = 1; st.f[0].meter = 100; st.f[1].hp = 4;
  const ev2: string[] = [];
  let koTick = -1, endTick = -1, overTick = -1;
  st.f[1].state = 'idle'; st.f[0].state = 'idle';
  for (let t = 0; t < 600; t++) {
    let mask = 0;
    if (t === 0) mask = IN_AWAKEN;
    if (t === 58 || t === 64 || t === 72) mask = IN_LIGHT;
    const evs = stepMatch(st, [mask, 0]);
    for (const ev of evs) {
      ev2.push(ev.type);
      if (ev.type === 'ko') koTick = t;
      if (ev.type === 'round_end') endTick = t;
      if (ev.type === 'new_round') overTick = t;
    }
    if ((st.phase as string) === 'matchOver') break;
  }
  console.log('awaken/ko:', ev2.join(' '), '| phase=', st.phase, 'awakenTicks=', st.f[0].awakenTicks, 'rounds=', [st.f[0].roundsWon, st.f[1].roundsWon], 'koTick=', koTick, 'endTick=', endTick, 'newRound=', overTick);
}

// Scripted: breaker escape from hitstun.
{
  const st = createMatch(0, 1, 10);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -0.95; st.f[1].x = 0.95;
  st.f[0].meter = 60;
  let broke = false, hitBefore = false;
  for (let t = 0; t < 80; t++) {
    let m0 = 0, m1 = 0;
    if (t === 0) m1 = IN_LIGHT;
    if (hitBefore && !broke) { m0 = 128; }
    for (const ev of stepMatch(st, [m0, m1])) {
      if (ev.type === 'hit' && ev.target === 0) hitBefore = true;
      if (ev.type === 'breaker') broke = true;
    }
    if (broke) break;
  }
  console.log('breaker test:', { broke, p1meter: st.f[0].meter, p1state: st.f[0].state, p2state: st.f[1].state });
}

// ===================== BLASTFORGE (fighter 3) =====================
console.log('--- BLASTFORGE ---');

// 1. Full AI matches: Blastforge vs Rook, vs Cable, and mirror.
for (const [seed, a, b, c0, c1] of [[8081, 2, 1, 2, 0], [8082, 1, 2, 2, 0], [8083, 2, 1, 2, 1], [8084, 1, 2, 2, 1], [8085, 2, 2, 2, 2], [8086, 1, 1, 2, 2]] as const) {
  const r = runAiMatch(seed, a, b, c0 as CharId, c1 as CharId);
  console.log(`AI ${['ROOK', 'CABLE', 'BLASTFORGE'][c0]} vs ${['ROOK', 'CABLE', 'BLASTFORGE'][c1]} seed=${seed} lv=${a}v${b}:`, JSON.stringify({ ticks: r.ticks, phase: r.phase, winner: r.winner, rounds: r.rounds, hp: r.hp, maxCombo: r.maxCombo, patch: r.counts.heavy_impact ?? 0, burn: r.counts.burn ?? 0, jumpslam: r.counts.jumpslam ?? 0, dash: r.counts.dash ?? 0, awaken: r.counts.awaken ?? 0, ko: r.counts.ko ?? 0 }));
}

// 2. Flame punch chain (3 hits, hit 3 pushes back).
{
  const st = createMatch(2, 0, 7);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -1.05; st.f[1].x = 0.85;
  const events: string[] = [];
  for (let t = 0; t < 150; t++) {
    let mask = 0;
    if (t === 0 || t === 13 || t === 28) mask = IN_LIGHT;
    for (const ev of stepMatch(st, [mask, 0])) {
      if (ev.type === 'hit') events.push(`hit:${ev.move}:${ev.dmg}:c${ev.combo}`);
      if (ev.type === 'swing') events.push(`swing:${ev.move}`);
      if (ev.type === 'strike') events.push(`strike:${ev.move}`);
    }
  }
  console.log('BLASTFORGE chain:', events.join(' '), '| hp2=', st.f[1].hp.toFixed(1), 'p1meter=', st.f[0].meter.toFixed(1), 'p2state=', st.f[1].state, 'pushX=', st.f[1].x.toFixed(2), 'p1state=', st.f[0].state);
}

// 3. Ground slam: damage, burning patch ticks, expiry, never more than one patch.
{
  const st = createMatch(2, 1, 11);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -1.2; st.f[1].x = 6.0; // target in front but out of slam reach, then teleported into the patch
  let patchAt = -999, patchR = 0, firstHp = 0, burnTicks = 0, burnDmg = 0, expiredAt = -1, maxTicksSeen = 0, maxPatchXSeen = 0;
  const burnInfo: string[] = [];
  for (let t = 0; t < 260; t++) {
    let m0 = 0;
    if (t === 0) m0 = IN_HEAVY;
    if (t === 60) { st.f[1].x = st.f[0].patchX ?? 0; st.f[1].state = 'idle'; st.f[1].vx = 0; firstHp = st.f[1].hp; }
    const evs = stepMatch(st, [m0, 0]);
    if (st.f[0].patchTicks > 0) {
      maxTicksSeen = Math.max(maxTicksSeen, st.f[0].patchTicks);
      if (st.f[0].patchX != null) maxPatchXSeen = Math.max(maxPatchXSeen, st.f[0].patchX);
      if (patchAt < 0) { patchAt = t; patchR = st.f[0].patchR; }
    } else if (patchAt >= 0 && expiredAt < 0 && t > patchAt + 10) expiredAt = t;
    for (const ev of evs) {
      if (ev.type === 'burn') { burnTicks++; burnDmg += ev.dmg; burnInfo.push(`${t}:${ev.dmg}`); }
      if (ev.type === 'heavy_impact') burnInfo.push(`impact@${t}`);
    }
  }
  console.log('BLASTFORGE patch:', { patchAt, patchR, expiredAt, burnTicks, burnDmg, hpLostByPatch: (firstHp - st.f[1].hp).toFixed(2), maxTicksSeen, patchCleared: st.f[0].patchX, ticks: burnInfo.slice(0, 12).join(' ') });
}

// 3b. Two slams in a row: the second replaces the first, never two patches at once.
{
  const st = createMatch(2, 0, 12);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -1.2; st.f[1].x = 6.2;
  let impacts = 0, firstX = 0, secondX = 0, maxTicks = 0, ticksOver120 = 0;
  for (let t = 0; t < 260; t++) {
    let m0 = 0;
    if (t === 0 || t === 100) m0 = IN_HEAVY;
    if (t === 99) { st.f[0].state = 'idle'; st.f[0].attack = null; st.f[0].attackTicks = 0; st.f[0].x = -2.5; }
    for (const ev of stepMatch(st, [m0, 0])) {
      if (ev.type === 'heavy_impact') { impacts++; if (impacts === 1) firstX = st.f[0].patchX ?? 0; if (impacts === 2) secondX = st.f[0].patchX ?? 0; }
    }
    if (st.f[0].patchTicks > maxTicks) maxTicks = st.f[0].patchTicks;
    if (st.f[0].patchTicks > 120) ticksOver120++;
  }
  console.log('BLASTFORGE double slam:', { impacts, maxTicks, ticksOver120, firstX: firstX.toFixed(2), secondX: secondX.toFixed(2), replaced: Math.abs(secondX - firstX) > 0.3, patchTicksEnd: st.f[0].patchTicks, patchXEnd: st.f[0].patchX });
}

// 4. Awakening: drain, <15 HP block, ends cleanly, bigger patch, timeout HP rule.
{
  const st = createMatch(2, 0, 13);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -4; st.f[1].x = 4; st.f[0].meter = 100; st.f[0].hp = 60;
  const hp0 = st.f[0].hp; let awakeAt = -1, endAt = -1, ticks = 0;
  for (let t = 0; t < 560; t++) {
    const evs = stepMatch(st, [t === 0 ? IN_AWAKEN : 0, 0]);
    for (const ev of evs) { if (ev.type === 'awaken') awakeAt = t; if (ev.type === 'awaken_end') endAt = t; }
    if (st.f[0].awakenTicks > 0) ticks++;
  }
  console.log('BLASTFORGE awaken drain:', { awakeAt, endAt, activeTicks: ticks, max: FORGE_AWAKEN_TICKS, hpStart: hp0, hpEnd: st.f[0].hp.toFixed(2), drain: (hp0 - st.f[0].hp).toFixed(2), meterCost: st.f[0].meter, awakenTicksEnd: st.f[0].awakenTicks, state: st.f[0].state });
}
{
  // cannot awaken under 15 HP; can awaken at exactly 15
  const st = createMatch(2, 0, 14); st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].meter = 100; st.f[0].hp = 14.5;
  let lowAwake = false; for (let t = 0; t < 20; t++) for (const ev of stepMatch(st, [t === 0 ? IN_AWAKEN : 0, 0])) if (ev.type === 'awaken') lowAwake = true;
  const st2 = createMatch(2, 0, 15); st2.phase = 'fight'; st2.phaseTicks = 0;
  st2.f[0].meter = 100; st2.f[0].hp = 15;
  let okAwake = false; for (let t = 0; t < 20; t++) for (const ev of stepMatch(st2, [t === 0 ? IN_AWAKEN : 0, 0])) if (ev.type === 'awaken') okAwake = true;
  console.log('BLASTFORGE awaken gate:', { hp14: lowAwake, meterKept: st.f[0].meter, awakenTicks: st.f[0].awakenTicks, hp15: okAwake, activeTicks: st2.f[0].awakenTicks });
}
{
  // drain stops at 1 HP, never kills; bigger awakened patch radius
  const st = createMatch(2, 0, 16); st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].meter = 100; st.f[0].hp = 20; st.f[0].x = -4; st.f[1].x = 4;
  for (let t = 0; t < 540; t++) {
    if (t === 60) { st.f[0].hp = 2.2; st.f[1].x = 9; } // simulate damage taken while Awakened; drain must stop at 1 HP
    stepMatch(st, [t === 0 ? IN_AWAKEN : 0, 0]);
  }
  console.log('BLASTFORGE drain floor:', { hp: st.f[0].hp, alive: st.f[0].hp > 0, floorAt1: Math.abs(st.f[0].hp - 1) < 0.01, phase: st.phase, awake: st.f[0].awakenTicks });
  const stp = createMatch(2, 0, 17); stp.phase = 'fight'; stp.phaseTicks = 0;
  stp.f[0].x = -1.2; stp.f[1].x = -4.5; stp.f[0].meter = 100;
  let rNormal = 0, rAwake = 0, hpBefore = 0, hpAfter = 0;
  for (let t = 0; t < 60; t++) { for (const ev of stepMatch(stp, [t === 0 ? IN_HEAVY : 0, 0])) if (ev.type === 'heavy_impact') rNormal = stp.f[0].patchR; }
  for (let t = 0; t < 90; t++) stepMatch(stp, [0, 0]);
  for (let t = 0; t < 90; t++) { for (const ev of stepMatch(stp, [t === 0 ? IN_AWAKEN : 0, 0])) if (ev.type === 'heavy_impact') rAwake = stp.f[0].patchR; }
  for (let t = 0; t < 60; t++) { for (const ev of stepMatch(stp, [t === 0 ? IN_HEAVY : 0, 0])) if (ev.type === 'heavy_impact') rAwake = stp.f[0].patchR; }
  hpBefore = stp.f[1].hp;
  for (let t = 0; t < 30; t++) stepMatch(stp, [0, 0]);
  console.log('BLASTFORGE patch size:', { rNormal, rAwake, big: rAwake > rNormal, awakenTicks: stp.f[0].awakenTicks });
}

// 5. Core Flare perfect parry: pushes attacker back, builds extra meter (+26), brief ring event.
{
  const st = createMatch(0, 2, 18); st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -0.95; st.f[1].x = 0.95;
  const evs: string[] = []; let p2Meter = 0, p1After = 0;
  for (let t = 0; t < 45; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, t > 6 ? IN_BLOCK : 0])) {
      evs.push(ev.type);
      if (ev.type === 'parry') p2Meter = st.f[1].meter;
    }
  }
  console.log('BLASTFORGE core flare:', { events: evs.slice(0, 8).join(' '), parried: evs.includes('parry'), p2Meter, p1state: st.f[0].state, p1x: st.f[0].x.toFixed(2), p1vx: st.f[0].vx.toFixed(2), p2hp: st.f[1].hp });
}

// 6. Jump + falling gauntlet slam (K in air) lands heavy hit and ground crack event.
{
  const st = createMatch(2, 0, 19); st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = -1.0; st.f[1].x = 0.3;
  const evs: string[] = []; let maxY = 0, slamT = -1, hitT = -1;
  for (let t = 0; t < 110; t++) {
    let m = 0;
    if (t === 0) m = IN_JUMP;
    if (t === 13) m = IN_HEAVY;
    for (const ev of stepMatch(st, [m, 0])) {
      if (ev.type === 'jumpslam') { evs.push('jumpslam'); slamT = t; }
      if (ev.type === 'hit') { evs.push(`hit:${ev.move}:${ev.dmg}:${ev.heavy}`); hitT = t; }
    }
    maxY = Math.max(maxY, st.f[0].y);
  }
  console.log('BLASTFORGE jump slam:', { events: evs.join(' '), maxY: maxY.toFixed(2), slamT, hitT, hp2: st.f[1].hp, p2state: st.f[1].state, p2x: st.f[1].x.toFixed(2), p1state: st.f[0].state });
}

// 7. Dash: longer distance than Rook, slower recovery, one air-dash per jump, per-fighter cooldowns.
{
  const dist = (char: CharId) => {
    const st = createMatch(char, char === 0 ? 1 : 0, 20); st.phase = 'fight'; st.phaseTicks = 0;
    st.f[0].x = -5; st.f[1].x = 8; const x0 = st.f[0].x;
    let endT = -1, dashT = 0;
    for (let t = 0; t < 80; t++) {
      for (const ev of stepMatch(st, [t === 0 ? IN_DASH : 0, 0])) if (ev.type === 'dash') dashT = t;
      if (dashT >= 0 && st.f[0].state !== 'dash' && endT < 0) endT = t;
    }
    return { dist: +(st.f[0].x - x0).toFixed(2), dur: endT - dashT, dashCdAtStart: st.f[0].dashCd };
  };
  const rook = dist(0), cable = dist(1), forge = dist(2);
  // Blastforge dash cancel lock: pressing K at dash tick 10 must not attack during recovery.
  const st = createMatch(2, 1, 21); st.phase = 'fight'; st.phaseTicks = 0; st.f[0].x = -5; st.f[1].x = 5;
  let cancelEarly = 'none', cancelLate = 'none';
  let dashStart = -1;
  let pressedLate = false, stateAfterLate = 'none';
  for (let t = 0; t < 60; t++) {
    let m = 0;
    if (t === 0) m = IN_DASH;
    if (dashStart >= 0 && t === dashStart + 10) { m = IN_HEAVY; pressedLate = true; }
    for (const ev of stepMatch(st, [m, 0])) if (ev.type === 'dash') dashStart = t;
    if (pressedLate && t === dashStart + 10) { cancelEarly = st.f[0].state; }
    if (pressedLate && t === dashStart + 12) stateAfterLate = st.f[0].state;
  }
  cancelLate = stateAfterLate;
  // air-dash once per jump
  const st3 = createMatch(2, 1, 23); st3.phase = 'fight'; st3.phaseTicks = 0; st3.f[0].x = -5; st3.f[1].x = 8;
  const adEvents: string[] = []; let x0 = -5;
  for (let t = 0; t < 70; t++) {
    let m = 0;
    if (t === 0) m = IN_JUMP;
    if (t === 10 || t === 14) m = IN_AIR_DASH;
    for (const ev of stepMatch(st3, [m, 0])) if (ev.type === 'dash') adEvents.push('dash@' + t);
  }
  console.log('BLASTFORGE dash:', { rook, cable, forge, longerThanRook: forge.dist > rook.dist, slowerRecovery: forge.dur > rook.dur, cancelAtRecoveryState: cancelEarly, airDashEvents: adEvents.join(' '), airDashCount: adEvents.length, airDist: (st3.f[0].x - x0).toFixed(2), airCdAfter: st3.f[0].dashCd, stateAfterLateCancel: cancelLate });
}

// 8. Core shockwave breaker: same cost, knocks attacker away.
{
  const st = createMatch(2, 0, 24); st.phase = 'fight'; st.phaseTicks = 0; st.f[0].x = -0.95; st.f[1].x = 0.95; st.f[0].meter = 60;
  let broke = false, hitBefore = false, bx = 0, bmeter = 0;
  for (let t = 0; t < 90; t++) {
    let m0 = 0, m1 = 0;
    if (t === 0) m1 = IN_LIGHT;
    if (hitBefore && !broke) { m0 = 128; }
    for (const ev of stepMatch(st, [m0, m1])) {
      if (ev.type === 'hit' && ev.target === 0) hitBefore = true;
      if (ev.type === 'breaker') { broke = true; bx = st.f[1].x; bmeter = st.f[0].meter; }
    }
    if (broke) break;
  }
  let far = 0; for (let t = 0; t < 36; t++) stepMatch(st, [0, 0]); far = st.f[1].x;
  console.log('BLASTFORGE breaker:', { broke, meterAfter: bmeter, p1state: st.f[0].state, p2state: st.f[1].state, p2xAtBreak: bx.toFixed(2), p2xLater: far.toFixed(2), pushedAway: far > bx + 0.6 });
}

// 9. Timeout with an Awakened Blastforge: HP still decides the round.
{
  const st = createMatch(2, 0, 25); st.phase = 'fight'; st.phaseTicks = 0;
  st.timer = 30; st.f[0].meter = 100; st.f[0].hp = 80; st.f[1].hp = 50; st.f[0].x = -4; st.f[1].x = 4;
  const evs: string[] = [];
  for (let t = 0; t < 45; t++) for (const ev of stepMatch(st, [t === 0 ? IN_AWAKEN : 0, 0])) evs.push(ev.type);
  console.log('BLASTFORGE timeout:', { winner: st.winner, timeout: evs.includes('round_end'), p1hp: +st.f[0].hp.toFixed(2), p2hp: st.f[1].hp, rounds: [st.f[0].roundsWon, st.f[1].roundsWon], phase: st.phase });
}

// ===================== CIPHER (fighter 4) =====================
console.log('--- CIPHER ---');
let cipherFails = 0;
const check = (name: string, ok: boolean, info: unknown = '') => {
  if (!ok) cipherFails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, typeof info === 'string' ? info : JSON.stringify(info));
};
function beginFightC(c0: CharId, c1: CharId, x0: number, x1: number, seed = 100): MatchState {
  const st = createMatch(c0, c1, seed);
  st.phase = 'fight'; st.phaseTicks = 0;
  st.f[0].x = x0; st.f[1].x = x1;
  return st;
}
// Test setup only: clear transient combat state at a chosen x (keeps hp, meter, awakenTicks, echoes, rewriteCd).
function settleFighter(f: FighterState, x: number) {
  f.x = x; f.state = 'idle'; f.stateTicks = 0; f.stun = 0; f.vx = 0; f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false;
  f.rag = null; f.y = 0; f.vy = 0; f.invuln = 0; f.hitMove = null; f.burstKind = null; f.airAttack = false; f.buf = 0; f.bufTicks = 0; f.recoverLock = 0;
}
function awakenFighter(st: MatchState, idx: 0 | 1) {
  st.f[idx].meter = 100;
  for (let t = 0; t < 140; t++) {
    const m: [number, number] = idx === 0 ? [t === 0 ? IN_AWAKEN : 0, 0] : [0, t === 0 ? IN_AWAKEN : 0];
    stepMatch(st, m);
    const f = st.f[idx];
    if (t > 3 && f.awakenTicks > 0 && f.state === 'idle' && f.invuln <= 0) return true;
  }
  return st.f[idx].awakenTicks > 0;
}
function withSeededRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  let s = seed >>> 0;
  Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  try { return fn(); } finally { Math.random = orig; }
}

// 1. Light chain: 3 hits, third hit does NOT launch, raw damage 4/5/8 (stun ends between hits), lowest HP.
{
  const st = beginFightC(3, 1, -1.05, 0.85, 7);
  const events: string[] = [];
  for (let t = 0; t < 120; t++) {
    const mask = (t === 0 || t === 9 || t === 20) ? IN_LIGHT : 0;
    for (const ev of stepMatch(st, [mask, 0])) {
      if (ev.type === 'hit') events.push(`hit:${ev.move}:${ev.dmg}:c${ev.combo}`);
      if (ev.type === 'swing') events.push(`swing:${ev.move}`);
    }
  }
  const hits = events.filter((e) => e.startsWith('hit:'));
  const total = 4 + 5 + 8;
  // True combo: the counter climbs c1 > c2 > c3, raw 4/5/8 stays unscaled, total 17, no launch.
  check('CIPHER chain normal (true combo 4+5+8=17)', events.join(' ') === 'swing:light1 hit:light1:4:c1 swing:light2 hit:light2:5:c2 swing:light3 hit:light3:8:c3' && hits.length === 3 && hits.join(' ') === 'hit:light1:4:c1 hit:light2:5:c2 hit:light3:8:c3' && st.f[1].hp === 100 - total && st.f[1].rag === null && st.f[1].state !== 'ragdoll' && maxHp(3) === CIPHER_HP && st.f[0].hp === CIPHER_HP,
    { events: events.join(' '), total, p2hp: st.f[1].hp, p2state: st.f[1].state, rag: st.f[1].rag, maxHp: maxHp(3) });
}

// 2. Whiff recovery: the chain advances only after each move fully ends; mashing light3 recovery
// cannot cancel it (punish window is the full 26-tick recovery).
{
  const st = beginFightC(3, 0, -4.5, 4.5, 8);
  const swings: string[] = []; let idleAt = -1, stateAt70 = '';
  for (let t = 0; t < 110; t++) {
    let mask = 0;
    if (t === 0 || t === 12 || t === 32) mask = IN_LIGHT;
    if (t > 60) mask = IN_LIGHT; // mash during light3 recovery
    for (const ev of stepMatch(st, [mask, 0])) if (ev.type === 'swing') swings.push(`${t}:${ev.move}`);
    if (t === 70) stateAt70 = st.f[0].state;
    if (idleAt < 0 && t > 50 && st.f[0].state === 'idle') idleAt = t;
  }
  const before60 = swings.filter((s) => +s.split(':')[0] < 60).join(' ');
  const nextSwing = swings.find((s) => +s.split(':')[0] >= 52);
  check('CIPHER chain whiff recovery', before60 === '1:light1 24:light2 51:light3' && idleAt === 92 && stateAt70 === 'attack' && nextSwing === '94:light1',
    { swings: swings.slice(0, 6).join(' '), idleAt, stateAt70, nextSwing });
}

// 3. Counter-hit: light3 launches only when it catches an opponent mid-attack. Whiffed light1/light2
// keep the target out of range until light3's active frames.
{
  const counter = (rookAttacks: boolean) => {
    const st = beginFightC(3, 0, -2.0, 1.2, 9);
    const hits: string[] = []; let launched = false, stateAfter = '';
    for (let t = 0; t < 72; t++) {
      let m0 = 0, m1 = 0;
      if (t === 0 || t === 8 || t === 32) m0 = IN_LIGHT;
      if (rookAttacks && t === 50) m1 = IN_HEAVY;
      for (const ev of stepMatch(st, [m0, m1])) if (ev.type === 'hit') hits.push(`${t}:${ev.move}:${ev.dmg}`);
      if (st.f[1].state === 'ragdoll') launched = true;
      if (t >= 60) stateAfter = st.f[1].state;
    }
    return { hits: hits.join(' '), launched, rag: st.f[1].rag !== null, stateAfter, p2hp: st.f[1].hp };
  };
  const normal = counter(false);
  const counterHit = counter(true);
  check('CIPHER light3 launches on counter-hit only', !normal.launched && !normal.rag && normal.hits === '62:light3:8' && normal.stateAfter === 'hit' && counterHit.launched && counterHit.rag && counterHit.hits === '62:light3:8' && counterHit.stateAfter === 'ragdoll',
    { normal, counterHit });
}

// 4. Rewrite Step hit: telegraph ticks 1-11, teleport behind at tick 11, strike at tick 12 for 13.
{
  const st = beginFightC(3, 0, -1.2, 1.2, 10);
  const rewrites: string[] = []; const hits: string[] = [];
  let cdAtStart = 0, xAt10 = 0, xAfter11 = 0, facingAfter = 0;
  for (let t = 0; t <= 12; t++) {
    const evs = stepMatch(st, [t === 0 ? IN_HEAVY : 0, 0]);
    if (t === 0) cdAtStart = st.f[0].rewriteCd;
    if (t === 10) xAt10 = st.f[0].x;
    if (t === 11) { xAfter11 = st.f[0].x; facingAfter = st.f[0].facing; }
    for (const ev of evs) {
      if (ev.type === 'rewrite') rewrites.push(`t${t}:${ev.fromX.toFixed(3)}->${ev.x.toFixed(3)}`);
      if (ev.type === 'hit') hits.push(`t${t}:${ev.move}:${ev.dmg}`);
    }
  }
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  check('CIPHER Rewrite Step hit', rewrites.length === 1 && rewrites[0] === 't11:-1.035->2.250' && hits.join(' ') === 't12:heavy:13' && near(xAt10, -1.05) && near(xAfter11, 2.25) && facingAfter === -1 && cdAtStart === 84 && st.f[1].hp === 87 && st.f[0].rewriteCd === 72,
    { rewrites, hits, xAt10: +xAt10.toFixed(3), xAfter11: +xAfter11.toFixed(3), facingAfter, cdAtStart, cdNow: st.f[0].rewriteCd, p2hp: st.f[1].hp, cipherX: +st.f[0].x.toFixed(3) });
}

// 5. Rewrite Step whiff / out of range: no teleport at 6.0 m or 4.0 m, cooldown still spent, 50 ticks total.
{
  const run = (rookX: number) => {
    const st = beginFightC(3, 0, -3.5, rookX, 11);
    let rewrites = 0, hits = 0, idleAt = -1;
    for (let t = 0; t < 60; t++) {
      for (const ev of stepMatch(st, [t === 0 ? IN_HEAVY : 0, 0])) { if (ev.type === 'rewrite') rewrites++; if (ev.type === 'hit') hits++; }
      if (idleAt < 0 && t > 5 && st.f[0].state === 'idle') idleAt = t;
    }
    return { rewrites, hits, idleAt, x: +st.f[0].x.toFixed(3), cd: st.f[0].rewriteCd };
  };
  const far = run(2.5);   // 6.0 m
  const out = run(0.5);   // 4.0 m
  check('CIPHER Rewrite Step whiff (out of range)', [far, out].every((r) => r.rewrites === 0 && r.hits === 0 && r.idleAt === 50 && r.x === -3.32 && r.cd === 25),
    { dist6: far, dist4: out });
}

// 6. Rewrite Step blocked: blocked from behind, chip 2, recoverLock 20, stays in attack 70 ticks + hitstop.
// Control: ROOK's own blocked heavy timing is unchanged (recoverLock 0).
{
  const st = beginFightC(3, 0, -1.2, 1.2, 12);
  let blockAt = -1, lockAtBlock = 0, hpAfter = 0, idleAt = -1, pressIgnored = false;
  let cipherXAfter = 0, rookXAfter = 0, hitstopAtBlock = 0;
  for (let t = 0; t < 110; t++) {
    const m0 = t === 0 ? IN_HEAVY : (t === 40 ? IN_LIGHT : 0);
    for (const ev of stepMatch(st, [m0, IN_BLOCK])) {
      if (ev.type === 'block') { blockAt = t; lockAtBlock = st.f[0].recoverLock; hpAfter = st.f[1].hp; hitstopAtBlock = st.hitstop; cipherXAfter = st.f[0].x; rookXAfter = st.f[1].x; }
    }
    if (t === 41 && st.f[0].state === 'attack' && st.f[0].attack === 'heavy') pressIgnored = true;
    if (idleAt < 0 && t > 20 && st.f[0].state === 'idle') idleAt = t;
  }
  const ctrl = beginFightC(0, 3, -1.2, 1.2, 13);
  let ctrlIdleAt = -1, ctrlLock = -1, ctrlHits = 0;
  for (let t = 0; t < 110; t++) {
    for (const ev of stepMatch(ctrl, [t === 0 ? IN_HEAVY : 0, IN_BLOCK])) if (ev.type === 'block') { ctrlHits++; ctrlLock = ctrl.f[0].recoverLock; }
    if (ctrlIdleAt < 0 && t > 20 && ctrl.f[0].state === 'idle') ctrlIdleAt = t;
  }
  check('CIPHER Rewrite Step blocked', blockAt === 12 && lockAtBlock === 20 && hpAfter === 98 && hitstopAtBlock === 8 && idleAt === 78 && pressIgnored && Math.abs(cipherXAfter - 2.395) < 1e-9 && Math.abs(rookXAfter - 0.3) < 1e-9,
    { blockAt, lockAtBlock, hpAfter, hitstopAtBlock, idleAt, pressIgnored, cipherXAfter, rookXAfter });
  check('ROOK blocked heavy recovery unchanged', ctrlHits === 1 && ctrlLock === 0 && ctrlIdleAt === 74, { ctrlHits, ctrlLock, ctrlIdleAt });
}

// 7. Rewrite Step at both arena walls (CIPHER on either side): clamped, separated, hit still lands.
{
  const run = (c0: CharId, c1: CharId, x0: number, x1: number, p2heavy: boolean) => {
    const st = beginFightC(c0, c1, x0, x1, 14);
    let rewrite: { x: number; fromX: number } | null = null; let hit = 0; let maxAbsX = 0; let cipherX = 0, targetX = 0;
    for (let t = 0; t <= 12; t++) {
      const m: [number, number] = p2heavy ? [0, t === 0 ? IN_HEAVY : 0] : [t === 0 ? IN_HEAVY : 0, 0];
      for (const ev of stepMatch(st, m)) {
        if (ev.type === 'rewrite') rewrite = { x: ev.x, fromX: ev.fromX };
        if (ev.type === 'hit') hit = ev.dmg;
      }
      maxAbsX = Math.max(maxAbsX, Math.abs(st.f[0].x), Math.abs(st.f[1].x));
    }
    const ci = st.f[0].char === 3 ? 0 : 1, ti = 1 - ci;
    cipherX = st.f[ci].x; targetX = st.f[ti].x;
    return { rewrite, hit, maxAbsX, cipherX: +cipherX.toFixed(3), targetX: +targetX.toFixed(3), facing: st.f[ci].facing };
  };
  const rightP1 = run(3, 0, 7.8, ARENA_HALF, false);
  const leftP1 = run(3, 0, -7.8, -ARENA_HALF, false);
  const rightP2 = run(0, 3, ARENA_HALF, 7.8, true);
  const ok = (r: ReturnType<typeof run>, rx: number, facing: number) => r.rewrite !== null && r.rewrite.x === rx && r.hit === 13 && r.maxAbsX <= ARENA_HALF + 1e-9 && r.facing === facing;
  check('CIPHER Rewrite Step at arena walls', ok(rightP1, ARENA_HALF, 1) && ok(leftP1, -ARENA_HALF, 1) && ok(rightP2, ARENA_HALF, -1),
    { rightP1, leftP1, rightP2 });
}

// 8. Teleport vs a dashing target: the dash always heads toward CIPHER (auto-facing), so it stays
// targetable while in range and the teleport reads the target position on tick 11; from far away
// the dash still leaves the target beyond 3.6 m at tick 11 and the teleport cancels.
{
  const inRange = beginFightC(3, 0, -2.4, 0.0, 14);
  let rewrites = 0, hits = 0; let rewriteX = 0, rookXBefore11 = 0, cipherXBefore11 = 0;
  for (let t = 0; t <= 13; t++) {
    if (t === 11) { rookXBefore11 = inRange.f[1].x; cipherXBefore11 = inRange.f[0].x; }
    const evs = stepMatch(inRange, [t === 0 ? IN_HEAVY : 0, t === 0 ? IN_DASH : 0]);
    for (const ev of evs) { if (ev.type === 'rewrite') { rewrites++; rewriteX = ev.x; } if (ev.type === 'hit') hits++; }
  }
  const escape = beginFightC(3, 0, -3.5, 3.5, 15); // 7.0 m apart, ROOK dashes in but is still > 3.6 m at tick 11
  let escRewrites = 0, escHits = 0;
  for (let t = 0; t <= 40; t++) {
    for (const ev of stepMatch(escape, [t === 0 ? IN_HEAVY : 0, t === 0 ? IN_DASH : 0])) { if (ev.type === 'rewrite') escRewrites++; if (ev.type === 'hit') escHits++; }
  }
  const behind = rookXBefore11 >= cipherXBefore11 ? 1 : -1;
  const expectedX = rookXBefore11 + behind * 1.05;
  check('CIPHER Rewrite Step vs dashing target', rewrites === 1 && hits === 1 && Math.abs(rewriteX - expectedX) < 1e-6 && Math.abs(rewriteX) <= ARENA_HALF && Number.isFinite(inRange.f[0].x) && escRewrites === 0 && escHits === 0,
    { inRange: { rewrites, hits, rewriteX: +rewriteX.toFixed(3), expectedX: +expectedX.toFixed(3), cipherX: +inRange.f[0].x.toFixed(3) }, dashEscape: { escRewrites, escHits } });
}

// 9. Cooldown gate (84 ticks) and Awakening halving (42 ticks, heavy interrupted mid-telegraph still pays it).
{
  const st = beginFightC(3, 0, -1.2, 1.2, 16);
  const swings: string[] = []; let cd0 = 0, cd70 = 0, droppedPress = false, pressAt = -1;
  for (let t = 0; t < 130; t++) {
    const mask = (t === 0 || t === 71 || t === pressAt) ? IN_HEAVY : 0;
    for (const ev of stepMatch(st, [mask, 0])) if (ev.type === 'swing' && ev.attacker === 0) swings.push(`${t}:${ev.move}`);
    if (t === 0) cd0 = st.f[0].rewriteCd;
    if (t === 70) cd70 = st.f[0].rewriteCd;
    if (t === 72) droppedPress = st.f[0].state === 'idle' && swings.length === 1; // the t=71 press was dropped while cooling down
    if (t > 80 && pressAt < 0 && st.f[0].rewriteCd === 0 && st.f[0].state === 'idle') pressAt = t + 1;
  }
  const swingTicks = swings.map((s) => +s.split(':')[0]);
  // Awakened CIPHER starts the heavy, gets hit out of the telegraph, then waits for the 42-tick cooldown.
  const aw = beginFightC(3, 0, -1.2, 1.2, 17);
  awakenFighter(aw, 0);
  settleFighter(aw.f[0], -1.2); settleFighter(aw.f[1], 1.2); aw.f[1].hp = 100; aw.f[0].hp = 90;
  const awSwings: string[] = []; const rewriteTicks: number[] = []; let awCd = 0, dropped = true, hpAfterHit = 0;
  for (let t = 0; t < 60; t++) {
    const m0 = (t === 0 || t === 31 || t === 43 || t === 47) ? IN_HEAVY : 0;
    const m1 = t === 0 ? IN_LIGHT : 0;
    for (const ev of stepMatch(aw, [m0, m1])) {
      if (ev.type === 'swing' && ev.attacker === 0) awSwings.push(`${t}:${ev.move}`);
      if (ev.type === 'rewrite') rewriteTicks.push(t);
    }
    if (t === 0) awCd = aw.f[0].rewriteCd;
    if (t === 10) hpAfterHit = aw.f[0].hp;
    if ((t === 31 || t === 43) && aw.f[0].state !== 'idle') dropped = false;
  }
  check('CIPHER Rewrite Step cooldown gate', cd0 === 84 && cd70 === 27 && droppedPress && swings.join(' ') === '1:heavy 99:heavy',
    { cd0, cd70, droppedPress, pressAt, swings: swings.join(' '), swingTicks });
  // First heavy is interrupted before its teleport tick (no rewrite event); the t=47 heavy teleports at t=58.
  check('CIPHER Rewrite Step cooldown halved in Shattered Code', awCd === 42 && rewriteTicks.join(' ') === '58' && awSwings.join(' ') === '1:heavy 48:heavy' && dropped,
    { awCd, rewriteTicks, awSwings: awSwings.join(' '), cipherHpAfterRookHit: hpAfterHit });
}

// 10. Teleport skips a ragdoll target and an airborne target (y > 0.6).
{
  const air = beginFightC(3, 0, -1.2, 2.0, 18);
  let airRewrite = 0, airHit = 0;
  for (let t = 0; t <= 20; t++) {
    for (const ev of stepMatch(air, [t === 0 ? IN_HEAVY : 0, t === 0 ? IN_JUMP : 0])) { if (ev.type === 'rewrite') airRewrite++; if (ev.type === 'hit') airHit++; }
  }
  // Ragdoll: counter-launch ROOK with light3, then swing Rewrite Step at the falling body.
  const rag = beginFightC(3, 0, -2.0, 1.2, 19);
  for (let t = 0; t < 64; t++) {
    let m0 = 0, m1 = 0;
    if (t === 0 || t === 8 || t === 32) m0 = IN_LIGHT;
    if (t === 50) m1 = IN_HEAVY;
    stepMatch(rag, [m0, m1]);
  }
  const ragBefore = rag.f[1].rag !== null;
  settleFighter(rag.f[0], rag.f[1].x - 2.4);
  let ragRewrite = 0, ragHit = 0;
  for (let t = 0; t < 20; t++) {
    for (const ev of stepMatch(rag, [t === 0 ? IN_HEAVY : 0, 0])) { if (ev.type === 'rewrite') ragRewrite++; if (ev.type === 'hit') ragHit++; }
  }
  check('CIPHER Rewrite Step skips ragdoll and airborne targets', airRewrite === 0 && airHit === 0 && ragBefore && ragRewrite === 0 && ragHit === 0, { airborne: { airRewrite, airHit }, ragdoll: { ragBefore, ragRewrite, ragHit } });
}

// 11. NULL POINTER: perfect parry swaps places, no damage, +18 meter, attacker 36-tick stun with zero vx.
{
  const st = beginFightC(0, 3, -0.95, 0.95, 30);
  let parryAt = -1, hits = 0; let snap: Record<string, unknown> = {};
  for (let t = 0; t < 60; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, t > 6 ? IN_BLOCK : 0])) {
      if (ev.type === 'hit') hits++;
      if (ev.type === 'parry') {
        parryAt = t;
        snap = { cipherX: +st.f[1].x.toFixed(3), rookX: +st.f[0].x.toFixed(3), cipherHp: st.f[1].hp, rookHp: st.f[0].hp, cipherMeter: st.f[1].meter, rookState: st.f[0].state, rookStun: st.f[0].stun, rookVx: st.f[0].vx, rookAttack: st.f[0].attack, rookFacing: st.f[0].facing, cipherFacing: st.f[1].facing, hitstop: st.hitstop };
      }
    }
  }
  check('CIPHER Null Pointer swap', parryAt === 10 && hits === 0 && snap.cipherX === -0.63 && snap.rookX === 0.95 && snap.cipherHp === 90 && snap.rookHp === 100 && snap.cipherMeter === 18 && snap.rookState === 'hit' && snap.rookStun === 36 && snap.rookVx === 0 && snap.rookAttack === null && snap.cipherFacing === 1 && snap.rookFacing === -1 && snap.hitstop === 9 && Math.abs(st.f[1].x + 0.63) < 1e-9 && Math.abs(st.f[0].x - 0.95) < 1e-9,
    { parryAt, hits, snap, final: { cipherX: +st.f[1].x.toFixed(3), rookX: +st.f[0].x.toFixed(3), cipherHp: st.f[1].hp, rookHp: st.f[0].hp } });
}

// 12. NULL POINTER at both arena walls (swap stays inside, no extra displacement), plus the normal
// ROOK parry regression: no swap, CIPHER is pushed back.
{
  const wallParry = (x0: number, x1: number) => {
    const st = beginFightC(0, 3, x0, x1, 31);
    let parryAt = -1, inside = true; let pCipher = 0, pRook = 0;
    for (let t = 0; t < 60; t++) {
      for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, t > 6 ? IN_BLOCK : 0])) {
        if (ev.type === 'parry') { parryAt = t; pCipher = st.f[1].x; pRook = st.f[0].x; }
      }
      if (Math.abs(st.f[0].x) > ARENA_HALF + 1e-9 || Math.abs(st.f[1].x) > ARENA_HALF + 1e-9) inside = false;
    }
    return { parryAt, inside, pCipher: +pCipher.toFixed(3), pRook: +pRook.toFixed(3), cipherEnd: +st.f[1].x.toFixed(3), rookEnd: +st.f[0].x.toFixed(3) };
  };
  const left = wallParry(-8.6, -ARENA_HALF);
  const right = wallParry(8.6, ARENA_HALF);
  const reg = beginFightC(3, 0, -0.95, 0.95, 32);
  let regParry = -1, regHits = 0; let regSnap: Record<string, unknown> = {};
  for (let t = 0; t < 40; t++) {
    for (const ev of stepMatch(reg, [t === 0 ? IN_LIGHT : 0, t > 4 ? IN_BLOCK : 0])) {
      if (ev.type === 'hit') regHits++;
      if (ev.type === 'parry') regSnap = { parryAt: t, rookX: +reg.f[1].x.toFixed(3), cipherX: +reg.f[0].x.toFixed(3), rookMeter: reg.f[1].meter, cipherState: reg.f[0].state, cipherStun: reg.f[0].stun, cipherVx: reg.f[0].vx, cipherHp: reg.f[0].hp };
    }
  }
  check('CIPHER Null Pointer at arena edge', left.parryAt === 10 && left.inside && left.pCipher === -8.92 && left.pRook === -10.2 && left.cipherEnd === -8.92 && left.rookEnd === -10.2 && right.parryAt === 10 && right.inside && right.pCipher === 8.92 && right.pRook === 10.2 && right.cipherEnd === 8.92 && right.rookEnd === 10.2,
    { left, right });
  check('ROOK normal parry unchanged (no swap)', regHits === 0 && regSnap.parryAt === 8 && regSnap.rookX === 0.95 && Math.abs((regSnap.cipherX as number) + 1.012) < 1e-9 && regSnap.rookMeter === 18 && regSnap.cipherState === 'hit' && regSnap.cipherStun === 36 && regSnap.cipherVx === -4.5,
    regSnap);
}

// 13. SHATTERED CODE duration: 480 ticks, awaken_end once, no HP drain, echo queue cleared at the end.
{
  const st = beginFightC(3, 0, -5, 5, 40);
  st.f[0].meter = 100;
  let awakeAt = -1, endAt = -1, ends = 0, activeTicks = 0, echoEvents = 0, injected = false;
  const hp0 = st.f[0].hp;
  for (let t = 0; t < 700; t++) {
    if (t === 480 && !injected) { injected = true; st.f[0].echoes.push({ t: 20, d: 2, m: 'light1' }); }
    for (const ev of stepMatch(st, [t === 0 ? IN_AWAKEN : 0, 0])) {
      if (ev.type === 'awaken') awakeAt = t;
      if (ev.type === 'awaken_end') { endAt = t; ends++; }
      if (ev.type === 'echo') echoEvents++;
    }
    if (st.f[0].awakenTicks > 0) activeTicks++;
  }
  check('CIPHER Shattered Code duration', awakeAt === 0 && endAt === 490 && ends === 1 && activeTicks === 490 && st.f[0].hp === hp0 && st.f[0].hp === CIPHER_HP && echoEvents === 0 && st.f[0].echoes.length === 0 && st.f[0].awakenTicks === 0 && st.f[0].meter === 0 && CIPHER_AWAKEN_TICKS === 480 && awakenMaxTicks(3) === 480,
    { awakeAt, endAt, activeTicks, ends, hp0, hpEnd: st.f[0].hp, echoEvents, echoesLeft: st.f[0].echoes.length, awakenMax: CIPHER_AWAKEN_TICKS });
}

// 14. Echo shards: each clean light hit queues one at 30% of the landed damage, fires 20 fight ticks
// later (hitstop pauses it), adds no stun or meter, never more than 3 queued.
{
  const st = beginFightC(3, 0, -5, 5, 50);
  const awoken = awakenFighter(st, 0);
  settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9); st.f[1].hp = 100; st.f[1].meter = 0;
  const hits: { ft: number; dmg: number; move: string }[] = [];
  const echoes: { ft: number; dmg: number; move: string; ko: boolean; noStun: boolean; noMeter: boolean }[] = [];
  let fightTick = 0, maxQueued = 0;
  for (let t = 0; t < 130; t++) {
    const adv = st.phase === 'fight' && st.hitstop === 0;
    const prevStun = st.f[1].stun, prevState = st.f[1].state, prevMeterT = st.f[1].meter, prevMeterO = st.f[0].meter;
    const evs = stepMatch(st, [(t === 0 || t === 5 || t === 20) ? IN_LIGHT : 0, 0]);
    if (adv && st.phase === 'fight') fightTick++;
    const hasHit = evs.some((e) => e.type === 'hit');
    for (const ev of evs) {
      if (ev.type === 'hit' && ev.attacker === 0) hits.push({ ft: fightTick, dmg: ev.dmg, move: ev.move });
      if (ev.type === 'echo') echoes.push({ ft: fightTick, dmg: ev.dmg, move: ev.move, ko: ev.ko, noStun: prevState !== 'hit' ? st.f[1].stun === 0 : st.f[1].stun === Math.max(0, prevStun - 1), noMeter: !hasHit && st.f[1].meter === prevMeterT && st.f[0].meter === prevMeterO });
    }
    maxQueued = Math.max(maxQueued, st.f[0].echoes.length);
  }
  const delayOk = hits.length === 3 && echoes.length === 3 && echoes.every((e, k) => e.ft - hits[k].ft === 20 && e.move === hits[k].move && e.dmg === Math.max(1, Math.round(hits[k].dmg * 0.3)));
  const hpOk = st.f[1].hp === 100 - hits.reduce((s, h) => s + h.dmg, 0) - echoes.reduce((s, e) => s + e.dmg, 0);
  const dmgOk = hits.map((h) => h.dmg).join('/') === '5/7/10' && echoes.map((e) => e.dmg).join('/') === '2/2/3' && st.f[1].hp === 71;
  check('CIPHER Shattered Code echo (30% after 20 fight ticks)', awoken && delayOk && hpOk && dmgOk && maxQueued <= 3 && maxQueued >= 2 && echoes.every((e) => e.noStun && e.noMeter && !e.ko),
    { hits, echoes, maxQueued, p2hp: st.f[1].hp, echoesLeft: st.f[0].echoes.length, fightTick });
}

// 15. Echo fizzle on an invulnerable target; no echo without Awakening; no echo on Rewrite Step.
{
  const fz = beginFightC(3, 0, -5, 5, 51);
  awakenFighter(fz, 0);
  settleFighter(fz.f[0], -1.0); settleFighter(fz.f[1], 0.9); fz.f[1].hp = 100;
  let hitAt = -1, echoesSeen = 0, hpAfterHit = 0, queued = 0;
  for (let t = 0; t < 80; t++) {
    for (const ev of stepMatch(fz, [t === 0 ? IN_LIGHT : 0, 0])) {
      if (ev.type === 'hit' && ev.attacker === 0) { hitAt = t; hpAfterHit = fz.f[1].hp; queued = fz.f[0].echoes.length; fz.f[1].invuln = 80; }
      if (ev.type === 'echo') echoesSeen++;
    }
  }
  const na = beginFightC(3, 0, -1.05, 0.85, 52);
  let naHit = 0, naEcho = 0, naQueued = 0;
  for (let t = 0; t < 70; t++) {
    for (const ev of stepMatch(na, [t === 0 ? IN_LIGHT : 0, 0])) { if (ev.type === 'hit') naHit++; if (ev.type === 'echo') naEcho++; }
    naQueued = Math.max(naQueued, na.f[0].echoes.length);
  }
  const hv = beginFightC(3, 0, -5, 5, 53);
  awakenFighter(hv, 0);
  settleFighter(hv.f[0], -1.2); settleFighter(hv.f[1], 1.2); hv.f[1].hp = 100;
  let hvHit = 0, hvDmg = 0, hvEcho = 0, hvQueued = 0;
  for (let t = 0; t < 90; t++) {
    for (const ev of stepMatch(hv, [t === 0 ? IN_HEAVY : 0, 0])) { if (ev.type === 'hit' && ev.attacker === 0) { hvHit++; hvDmg = ev.dmg; } if (ev.type === 'echo') hvEcho++; }
    hvQueued = Math.max(hvQueued, hv.f[0].echoes.length);
  }
  check('CIPHER Shattered Code echo fizzle', hitAt >= 0 && queued === 1 && echoesSeen === 0 && fz.f[1].hp === hpAfterHit && fz.f[0].echoes.length === 0,
    { hitAt, queuedAtHit: queued, echoesSeen, hpAfterHit, hpEnd: fz.f[1].hp, echoesLeft: fz.f[0].echoes.length });
  check('CIPHER no echo without Awakening or on heavy', naHit === 1 && naEcho === 0 && naQueued === 0 && hvHit === 1 && hvDmg === 17 && hvEcho === 0 && hvQueued === 0,
    { notAwakened: { naHit, naEcho, naQueued }, heavyAwakened: { hvHit, hvDmg, hvEcho, hvQueued } });
}

// 16. SHATTERED CODE vulnerability: takes x1.2 (ROOK heavy 19 -> 23) while BLASTFORGE keeps x1.12 (19 -> 21).
{
  const dmgTaken = (targetChar: CharId, awake: boolean, move: 'light' | 'heavy', block = false) => {
    const st = beginFightC(0, targetChar, -1.0, 0.9, 60);
    if (awake) {
      awakenFighter(st, 1);
      settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9);
      st.f[0].hp = 100; st.f[0].meter = 0; st.f[1].hp = maxHp(targetChar); st.f[1].meter = 0; st.f[1].invuln = 0;
    }
    const hpBefore = st.f[1].hp;
    let dmg = 0;
    for (let t = 0; t < 60; t++) {
      const m0 = t === 0 ? (move === 'light' ? IN_LIGHT : IN_HEAVY) : 0;
      const m1 = block && t >= 5 ? IN_BLOCK : 0;
      for (const ev of stepMatch(st, [m0, m1])) if (ev.type === 'hit' && ev.attacker === 0) dmg = ev.dmg;
      if (block) dmg = hpBefore - st.f[1].hp;
    }
    return dmg;
  };
  const r = { lightN: dmgTaken(3, false, 'light'), lightC: dmgTaken(3, true, 'light'), lightF: dmgTaken(2, true, 'light'), heavyN: dmgTaken(3, false, 'heavy'), heavyC: dmgTaken(3, true, 'heavy'), heavyF: dmgTaken(2, true, 'heavy'), chipN: dmgTaken(3, false, 'heavy', true), chipC: dmgTaken(3, true, 'heavy', true), chipF: dmgTaken(2, true, 'heavy', true) };
  // Forge chip is not asserted: its Awakening drain runs on the same ticks (printed as chipF).
  check('CIPHER Shattered Code increased damage taken', r.lightN === 5 && r.lightC === 6 && r.lightF === 6 && r.heavyN === 19 && r.heavyC === 23 && r.heavyF === 21 && r.chipN === 2 && r.chipC === 3, r);
}

// 17. Air dive hit: dive event, 10 damage, light3 hitstun 22, CIPHER rebounds off the target and lands.
{
  const st = beginFightC(3, 0, -1.2, 0.3, 70);
  const events: string[] = []; let diveAt = -1, hitAt = -1, hitDmg = 0, maxYAfter = 0, bounceVx = 0, bounceVy = 0, bounceY = 0;
  let stateAtHit = '', p2StateAtHit = '', p2StunAtHit = 0;
  for (let t = 0; t < 110; t++) {
    let m = 0;
    if (t === 0) m = IN_JUMP;
    if (t === 10) m = IN_HEAVY;
    for (const ev of stepMatch(st, [m, 0])) {
      if (ev.type === 'dive') { events.push(`dive@${t}`); diveAt = t; }
      if (ev.type === 'jumpslam') events.push('WRONG_jumpslam');
      if (ev.type === 'hit') {
        events.push(`hit:${ev.move}:${ev.dmg}@${t}`); hitAt = t; hitDmg = ev.dmg;
        stateAtHit = st.f[0].state; bounceVx = st.f[0].vx; bounceVy = st.f[0].vy; bounceY = st.f[0].y; p2StateAtHit = st.f[1].state; p2StunAtHit = st.f[1].stun;
      }
    }
    if (hitAt >= 0 && t > hitAt) maxYAfter = Math.max(maxYAfter, st.f[0].y);
  }
  check('CIPHER air dive hit + bounce', diveAt >= 0 && hitAt === diveAt && hitDmg === 10 && stateAtHit === 'idle' && bounceVx === -3 && bounceVy === 8.4 && bounceY > 0 && p2StateAtHit === 'hit' && p2StunAtHit === 22 && maxYAfter > 0.5 && st.f[0].y === 0 && st.f[0].state === 'idle' && st.f[1].hp === 90 && !events.some((e) => e.includes('jumpslam')),
    { events: events.join(' '), diveAt, hitAt, hitDmg, stateAtHit, bounceVx, bounceVy, bounceY, p2StateAtHit, p2StunAtHit, maxYAfter: +maxYAfter.toFixed(2), cipherEnd: st.f[0].state, p2hp: st.f[1].hp });
}

// 18. Air dive blocked: chip 1, no bounce, recoverLock 18, long grounded recovery.
{
  const st = beginFightC(3, 0, -1.2, 0.3, 71);
  let diveAt = -1, blockAt = -1, lock = 0, hits = 0, idleAt = -1, maxYAfterBlock = 0;
  for (let t = 0; t < 140; t++) {
    let m = 0;
    if (t === 0) m = IN_JUMP;
    if (t === 10) m = IN_HEAVY;
    for (const ev of stepMatch(st, [m, IN_BLOCK])) {
      if (ev.type === 'dive') diveAt = t;
      if (ev.type === 'hit') hits++;
      if (ev.type === 'block') { blockAt = t; lock = st.f[0].recoverLock; }
    }
    if (blockAt >= 0 && t > blockAt) maxYAfterBlock = Math.max(maxYAfterBlock, st.f[0].y);
    if (idleAt < 0 && blockAt >= 0 && st.f[0].state === 'idle') idleAt = t;
  }
  check('CIPHER air dive blocked', diveAt >= 0 && blockAt === diveAt && lock === 18 && hits === 0 && maxYAfterBlock === 0 && idleAt - blockAt >= 50 && st.f[1].hp === 99,
    { diveAt, blockAt, lock, hits, maxYAfterBlock, idleAt, recoveryTicks: idleAt - blockAt, p2hp: st.f[1].hp });
}

// 19. Mirror match (P1 CIPHER vs P2 CIPHER, scripted): both own their own Rewrite Step cooldown and HP 90.
{
  const st = beginFightC(3, 3, -1.2, 1.2, 80);
  const rewrites: string[] = []; const hits: string[] = [];
  for (let t = 0; t < 120; t++) {
    const m0 = t === 0 ? IN_HEAVY : 0;
    const m1 = t === 60 ? IN_HEAVY : 0;
    for (const ev of stepMatch(st, [m0, m1])) {
      if (ev.type === 'rewrite') rewrites.push(`t${t}:p${ev.attacker}`);
      if (ev.type === 'hit') hits.push(`t${t}:p${ev.attacker}->p${ev.target}:${ev.dmg}`);
    }
  }
  check('CIPHER mirror match (P1 vs P2)', st.f[0].char === 3 && st.f[1].char === 3 && maxHp(3) === 90 && rewrites.join(' ') === 't11:p0 t71:p1' && hits.join(' ') === 't12:p0->p1:13 t72:p1->p0:13' && st.f[0].hp === 77 && st.f[1].hp === 77 && st.f[0].rewriteCd === 0 && st.f[1].rewriteCd > 0,
    { rewrites: rewrites.join(' '), hits: hits.join(' '), hp: [st.f[0].hp, st.f[1].hp], cd: [st.f[0].rewriteCd, st.f[1].rewriteCd] });
}

// 20. CIPHER vs BLASTFORGE burning patch: patch ticks 1.5 on CIPHER, SHATTERED CODE has no drain and
// leaves the patch alone, and Forge's own drain still runs.
{
  const setup = (seed: number) => {
    const st = beginFightC(3, 2, -1.0, 0.8, seed);
    let patchX = 0, patchAt = -1, patchR = 0, hitDmg = 0, forgeHits = 0;
    for (let t = 0; t < 60; t++) {
      for (const ev of stepMatch(st, [0, t === 0 ? IN_HEAVY : 0])) {
        if (ev.type === 'heavy_impact') { patchAt = t; patchX = st.f[1].patchX ?? 0; patchR = st.f[1].patchR; }
        if (ev.type === 'hit' && ev.attacker === 1) { forgeHits++; hitDmg = ev.dmg; }
      }
    }
    return { st, patchX, patchAt, patchR, hitDmg, forgeHits };
  };
  // A: not awakened, standing in the patch.
  const A = setup(90);
  settleFighter(A.st.f[0], A.patchX); settleFighter(A.st.f[1], A.patchX + 6);
  const hp0 = A.st.f[0].hp; let burnsA = 0, sumA = 0;
  for (let t = 0; t < 40; t++) for (const ev of stepMatch(A.st, [0, 0])) if (ev.type === 'burn') { burnsA++; sumA += ev.dmg; if (ev.attacker !== 1 || ev.target !== 0) sumA += 100; }
  const dropA = hp0 - A.st.f[0].hp;
  // B: Awakened CIPHER in the patch: 480-tick Awakening, no drain, patch still ticks 1.5.
  const B = setup(91);
  settleFighter(B.st.f[0], B.patchX); settleFighter(B.st.f[1], B.patchX + 8); B.st.f[0].meter = 100;
  let awake = false;
  for (let t = 0; t < 80; t++) {
    for (const ev of stepMatch(B.st, [t === 0 ? IN_AWAKEN : 0, 0])) if (ev.type === 'awaken') awake = true;
    if (awake && B.st.f[0].state === 'idle' && B.st.f[0].invuln <= 0 && B.st.f[0].awakenTicks > 0) break;
  }
  const hpB0 = B.st.f[0].hp; let burnsB = 0, sumB = 0;
  for (let t = 0; t < 35; t++) for (const ev of stepMatch(B.st, [0, 0])) if (ev.type === 'burn') { burnsB++; sumB += ev.dmg; }
  const dropB = hpB0 - B.st.f[0].hp;
  // C: Forge Awakening drain still applies (2 HP/s) while fighting CIPHER.
  const C = beginFightC(3, 2, -4, 4, 92);
  C.f[1].meter = 100; C.f[1].hp = 60;
  for (let t = 0; t < 80; t++) stepMatch(C, [0, t === 0 ? IN_AWAKEN : 0]);
  check('CIPHER vs Blastforge burning patch', A.forgeHits === 1 && A.hitDmg === 22 && A.patchR === 1.8 && A.st.f[0].hp === 90 - 22 - sumA && burnsA >= 2 && Math.abs(dropA - sumA) < 1e-9 && Math.abs(sumA - burnsA * 1.5) < 1e-9 && awake && burnsB >= 1 && Math.abs(dropB - sumB) < 1e-9 && Math.abs(sumB - burnsB * 1.5) < 1e-9 && B.st.f[0].awakenTicks > 0,
    { patch: { patchAt: A.patchAt, patchX: +A.patchX.toFixed(3), patchR: A.patchR, forgeHit: A.hitDmg }, cipherInPatch: { burnsA, sumA, dropA, hpEnd: A.st.f[0].hp }, cipherAwakenedInPatch: { burnsB, sumB, dropB, hpB0, hpEnd: B.st.f[0].hp, awakeTicks: B.st.f[0].awakenTicks } });
  check('BLASTFORGE Awakening drain intact vs CIPHER', Math.abs(C.f[1].hp - 57.7) < 1e-9 && C.f[1].awakenTicks > 0 && C.f[0].hp === 90,
    { forgeHp: +C.f[1].hp.toFixed(3), expected: 57.7, forgeAwake: C.f[1].awakenTicks, cipherHp: C.f[0].hp });
}

// 21. Timeout with pending echoes: HP decides the round, echoes never fire, next round resets all fields.
{
  const st = beginFightC(3, 0, -5, 5, 100);
  awakenFighter(st, 0);
  settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9); st.f[1].hp = 100;
  let queued = 0;
  for (let t = 0; t < 20; t++) {
    stepMatch(st, [t === 0 ? IN_LIGHT : 0, 0]);
    if (queued === 0 && st.f[0].echoes.length > 0) queued = st.f[0].echoes.length;
  }
  const pendingAtTimeout = st.f[0].echoes.length;
  st.timer = 1; st.f[1].hp = 50;
  let echoAfter = 0, timeoutEv: { winner: number; timeout: boolean } | null = null, newRoundAt = -1;
  for (let t = 0; t < 200; t++) {
    for (const ev of stepMatch(st, [0, 0])) {
      if (ev.type === 'echo') echoAfter++;
      if (ev.type === 'round_end') timeoutEv = { winner: ev.winner, timeout: ev.timeout };
      if (ev.type === 'new_round' && newRoundAt < 0) newRoundAt = t;
    }
    if (newRoundAt >= 0) break;
  }
  check('CIPHER timeout with pending echoes', queued === 1 && pendingAtTimeout === 1 && timeoutEv !== null && timeoutEv.timeout === true && timeoutEv.winner === 0 && echoAfter === 0 && newRoundAt >= 0 && st.f[0].echoes.length === 0 && st.f[0].rewriteCd === 0 && st.f[0].recoverLock === 0 && st.f[0].hp === 90 && st.f[0].awakenTicks === 0 && st.round === 2,
    { queued, pendingAtTimeout, timeoutEv, echoAfter, newRoundAt, echoesLeft: st.f[0].echoes.length, hp: st.f[0].hp, cd: st.f[0].rewriteCd, lock: st.f[0].recoverLock, round: st.round });
}

// 22. KO clears echoes: direct light KO (queued echo dropped) and echo KO (echo fires and finishes).
{
  const st = beginFightC(3, 0, -5, 5, 101);
  awakenFighter(st, 0);
  settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9); st.f[1].hp = 5;
  const evs: string[] = []; let koAt = -1, echoesSeen = 0, clearedAtKo = false;
  for (let t = 0; t < 260; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, 0])) {
      evs.push(ev.type);
      if (ev.type === 'echo') echoesSeen++;
      if (ev.type === 'ko' && koAt < 0) { koAt = t; clearedAtKo = st.f[0].echoes.length === 0; }
    }
  }
  check('CIPHER KO clears echoes (direct KO)', koAt >= 0 && echoesSeen === 0 && clearedAtKo && !evs.includes('echo') && evs.includes('ko') && evs.includes('new_round'),
    { koAt, echoesSeen, clearedAtKo, phase: st.phase, round: st.round, events: evs.slice(0, 10).join(' ') });
}
{
  const st = beginFightC(3, 0, -5, 5, 102);
  awakenFighter(st, 0);
  settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9); st.f[1].hp = 7;
  const echoEvents: string[] = []; let koEvent = false, hpAfterHit = 0;
  for (let t = 0; t < 90; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, 0])) {
      if (ev.type === 'hit') hpAfterHit = st.f[1].hp;
      if (ev.type === 'echo') echoEvents.push(`t${t}:d${ev.dmg}:ko${ev.ko}`);
      if (ev.type === 'ko') koEvent = true;
    }
  }
  check('CIPHER echo KO', hpAfterHit === 2 && echoEvents.length === 1 && echoEvents[0].endsWith(':d2:kotrue') && koEvent && st.phase === 'finisher' && st.f[0].echoes.length === 0 && st.f[1].hp === 0 && st.winner === 0,
    { hpAfterHit, echoEvents, koEvent, phase: st.phase, echoesLeft: st.f[0].echoes.length, p2hp: st.f[1].hp, winner: st.winner });
}

// 23. Determinism: two full scripted CIPHER vs BLASTFORGE runs produce byte-identical state JSON.
{
  const masksFor = (t: number): [number, number] => {
    let a = 0, b = 0;
    if (t === 0) a = IN_AWAKEN;
    if (t === 40 || t === 46 || t === 56) a = IN_LIGHT;
    if (t === 100) a = IN_HEAVY;
    if (t === 160) a = IN_JUMP;
    if (t === 170) a = IN_HEAVY;
    if (t === 220) a = IN_DASH;
    if (t === 260 || t === 268 || t === 280) a = IN_LIGHT;
    if (t === 320) a = IN_HEAVY;
    if (t === 5) b = IN_DASH;
    if (t === 30) b = IN_JUMP;
    if (t === 38) b = IN_HEAVY;
    if (t === 70 || t === 80 || t === 94) b = IN_LIGHT;
    if (t === 130) b = IN_AWAKEN;
    if (t === 180) b = IN_HEAVY;
    if (t === 240) b = IN_LIGHT;
    return [a, b];
  };
  const runRange = (st: MatchState, from: number, to: number) => { for (let t = from; t < to; t++) stepMatch(st, masksFor(t)); };
  const mk = () => { const st = beginFightC(3, 2, -1.5, 1.4, 424242); st.f[0].meter = 100; st.f[1].meter = 100; return st; };
  const A = mk(); runRange(A, 0, 500);
  const B = mk(); runRange(B, 0, 500);
  const bytesA = JSON.stringify(A);
  check('CIPHER determinism (identical state bytes)', bytesA === JSON.stringify(B) && bytesA.length > 0 && Number.isFinite(A.f[0].hp) && Number.isFinite(A.f[1].hp),
    { bytes: bytesA.length, identicalRuns: bytesA === JSON.stringify(B), phase: A.phase, tick: A.tick, cipherEchoes: A.f[0].echoes.length, cipherCd: A.f[0].rewriteCd });

  // 24. cloneState round trip mid-fight: equal bytes, deep copy, and both copies evolve identically.
  const C = mk(); runRange(C, 0, 250);
  const D = cloneState(C);
  const roundTrip = JSON.stringify(C) === JSON.stringify(D) && C !== D && C.f[0] !== D.f[0] && D.f[0].rewriteCd === C.f[0].rewriteCd && D.f[0].echoes.length === C.f[0].echoes.length && !Number.isNaN(D.f[0].rewriteCd);
  runRange(C, 250, 500); runRange(D, 250, 500);
  const bytesC = JSON.stringify(C);
  check('CIPHER cloneState round trip', roundTrip && bytesC === bytesA && JSON.stringify(D) === bytesC,
    { roundTrip, bytesAtEnd: bytesC.length, sameAsFullRun: bytesC === bytesA });
}

// 25. Snapshot bytes from the real state shapes (pre-CIPHER shape = fields removed).
{
  const freshOld = createMatch(0, 1, 1);
  const freshNew = createMatch(3, 1, 1);
  const strip = (f: FighterState) => { const { rewriteCd, recoverLock, echoes, ...rest } = f; return rest; };
  const oldF = JSON.stringify(strip(freshOld.f[0])).length;
  const newF = JSON.stringify(freshOld.f[0]).length;
  const cipherIdle = JSON.stringify(freshNew.f[0]).length;
  const oldMatch = JSON.stringify({ ...freshOld, f: [strip(freshOld.f[0]), strip(freshOld.f[1])] }).length;
  const newMatch = JSON.stringify(freshOld).length;
  const one = cloneState(freshNew).f[0]; one.rewriteCd = 45; one.echoes = [{ t: 14, d: 2, m: 'light1' }];
  const three = cloneState(freshNew).f[0]; three.rewriteCd = 42; three.echoes = [{ t: 18, d: 2, m: 'light1' }, { t: 7, d: 3, m: 'light2' }, { t: 0, d: 4, m: 'light3' }];
  const lock = cloneState(freshNew).f[0]; lock.recoverLock = 20;
  const b1 = JSON.stringify(one).length, b3 = JSON.stringify(three).length, bl = JSON.stringify(lock).length;
  const cipherMatch = JSON.stringify(freshNew).length;
  // CIPHER's hp 90 is one byte shorter than 100, so its idle fighter grows by 41 bytes (others 42).
  check('CIPHER snapshot bytes', oldF === 406 && newF === 448 && cipherIdle === 447 && newF - oldF === 42 && cipherIdle - oldF === 41 && oldMatch === 916 && newMatch === 1000 && newMatch - oldMatch === 84 && cipherMatch === 999 && b1 === 475 && b3 === 529 && bl === 448,
    { oldFighterBytes: oldF, newFighterBytes: newF, deltaPerFighter: newF - oldF, cipherIdleBytes: cipherIdle, deltaCipherIdle: cipherIdle - oldF, oldMatchBytes: oldMatch, newMatchBytes: newMatch, deltaPerMatch: newMatch - oldMatch, cipherVsCableMatchBytes: cipherMatch, oneEchoBytes: b1, threeEchoesBytes: b3, recoverLock20Bytes: bl, deltaCipherMax: b3 - oldF });
}

// 26. AI controller: two opponent block entries (after CIPHER attacks) arm a Rewrite Step answer;
// the same armed controller never picks heavy while the opponent is Awakened.
{
  const orig = Math.random;
  Math.random = () => 0.999;
  try {
    const attackState = (st: MatchState) => { st.f[0].state = 'attack'; st.f[0].attack = 'light1'; st.f[0].attackTicks = 5; st.f[0].hitDone = false; st.f[0].chainQueued = false; };
    const idleState = (st: MatchState) => { st.f[0].state = 'idle'; st.f[0].attack = null; st.f[0].attackTicks = 0; };
    const runArm = (awake: boolean) => {
      const st = beginFightC(3, 0, -1.2, 1.2, 200);
      const ai = new AIController(1);
      const masks: number[] = [];
      for (let pass = 0; pass < 2; pass++) {
        if (awake) st.f[1].awakenTicks = 300;
        attackState(st); masks.push(ai.think(st, 0)); // CIPHER attacks
        idleState(st); st.f[1].state = 'block'; masks.push(ai.think(st, 0)); // block entry
        st.f[1].state = 'idle'; masks.push(ai.think(st, 0));
      }
      return { masks, st, ai };
    };
    const normal = runArm(false);
    const awake = runArm(true);
    let heaviesWhileAwake = 0;
    const st = awake.st, ai = awake.ai;
    for (let k = 0; k < 600; k++) {
      idleState(st); st.f[1].state = k % 3 === 0 ? 'block' : 'idle'; st.f[1].awakenTicks = 300;
      if (ai.think(st, 0) & IN_HEAVY) heaviesWhileAwake++;
    }
    check('CIPHER AI rewrite after two blocks', (normal.masks[1] & IN_HEAVY) === 0 && (normal.masks[2] & IN_HEAVY) === 0 && (normal.masks[4] & IN_HEAVY) === IN_HEAVY,
      { afterFirstBlock: normal.masks[1], inBetween: normal.masks[2], afterSecondBlock: normal.masks[4], allMasks: normal.masks.join(',') });
    check('CIPHER AI never teleports into Awakening', (awake.masks[4] & IN_HEAVY) === 0 && heaviesWhileAwake === 0, { afterSecondBlockAwake: awake.masks[4], armedMask: awake.masks[3], heaviesWhileAwake });
  } finally { Math.random = orig; }
}

// 27. AI full simulation vs a blocking opponent: Rewrite Step fires when the opponent is not Awakened;
// against an Awakened opponent the AI never emits heavy and no rewrite event happens.
{
  const runAi = (oppAwake: boolean) => withSeededRandom(2024, () => {
    const st = beginFightC(3, 0, -1.2, 1.2, 81);
    const ai = new AIController(1);
    let aiHeavies = 0, rewrites = 0, hits = 0, blocks = 0, prevBlock = false, blockEdges = 0;
    for (let t = 0; t < 600; t++) {
      if (oppAwake) st.f[1].awakenTicks = 300;
      const oppBlock = (t % 60) < 45;
      if (oppBlock && !prevBlock) blockEdges++;
      prevBlock = oppBlock;
      const m0 = ai.think(st, 0);
      if (m0 & IN_HEAVY) aiHeavies++;
      for (const ev of stepMatch(st, [m0, oppBlock ? IN_BLOCK : 0])) {
        if (ev.type === 'rewrite') rewrites++;
        if (ev.type === 'hit') hits++;
        if (ev.type === 'block') blocks++;
      }
    }
    return { aiHeavies, rewrites, hits, blocks, blockEdges, hp: [st.f[0].hp, st.f[1].hp] };
  });
  const control = runAi(false);
  const awake = runAi(true);
  check('CIPHER AI full match with blocking opponent', control.rewrites > 0 && control.aiHeavies > 0 && control.blockEdges >= 2 && control.blocks > 0, control);
  check('CIPHER AI no heavy or rewrite vs Awakened opponent (sim)', awake.aiHeavies === 0 && awake.rewrites === 0, awake);
}

// 27b. Shard dive: from mid range the AI jumps in, then dives on the way down (deterministic roll 0.03
// skips the Rewrite openings but passes the jump and dive rolls).
{
  const orig = Math.random;
  Math.random = () => 0.03;
  try {
    const st = beginFightC(3, 0, -2.5, 1.0, 84);
    const ai = new AIController(2);
    let jumps = 0, dives = 0, hits = 0, maxY = 0, heavies = 0;
    for (let t = 0; t < 240; t++) {
      const m0 = ai.think(st, 0);
      if (m0 & IN_JUMP) jumps++;
      if (m0 & IN_HEAVY) heavies++;
      for (const ev of stepMatch(st, [m0, 0])) {
        if (ev.type === 'dive') dives++;
        if (ev.type === 'hit' && ev.attacker === 0) hits++;
      }
      maxY = Math.max(maxY, st.f[0].y);
    }
    check('CIPHER AI jumps and dives on the opponent', jumps > 0 && dives > 0 && heavies > 0 && maxY > 1.0, { jumps, dives, heavies, hits, maxY: +maxY.toFixed(2) });
  } finally { Math.random = orig; }
}

// 28. AI parry rate: fresh-block roll on a fixed grid of random values (level 1). Other fighters use
// the shared 2.2x multiplier; CIPHER uses 5.0x.
{
  const orig = Math.random;
  const trials = (char: CharId) => {
    let freshBlocks = 0;
    for (let k = 0; k < 1000; k++) {
      const r = (k + 0.5) / 1000;
      const st = beginFightC(char, 0, -0.95, 0.95, 83);
      st.f[0].meter = 0;
      st.f[1].state = 'attack'; st.f[1].attack = 'light1'; st.f[1].attackTicks = 9; st.f[1].hitDone = false;
      let calls = 0;
      Math.random = () => { calls++; return calls === 1 ? r : 0.999999; };
      const ai = new AIController(1);
      if (ai.think(st, 0) & IN_BLOCK) freshBlocks++;
    }
    return freshBlocks;
  };
  let rook = 0, cable = 0, forge = 0, cipher = 0;
  try { rook = trials(0); cable = trials(1); forge = trials(2); cipher = trials(3); } finally { Math.random = orig; }
  check('CIPHER AI parries more than other AI', rook === cable && cable === forge && cipher > rook && cipher > 0,
    { rook, cable, forge, cipher });
}

// 29. Full AI matches with CIPHER (seeded random, so the counts are repeatable).
{
  const names = ['ROOK', 'CABLE', 'BLASTFORGE', 'CIPHER'];
  const cases = [[9101, 2, 1, 3, 0], [9102, 1, 2, 3, 0], [9103, 2, 1, 3, 1], [9104, 1, 2, 3, 2], [9105, 2, 2, 3, 3], [9106, 1, 1, 3, 3]] as const;
  let allDone = true; const out: { rewrite: number; dive: number }[] = [];
  const origRandom = Math.random;
  for (const [seed, a, b, c0, c1] of cases) {
    // The AI rolls Math.random; seed it so this check gives the same answer on every run.
    let s = seed >>> 0;
    Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const r = runAiMatch(seed, a, b, c0 as CharId, c1 as CharId);
    Math.random = origRandom;
    if ((r.phase as string) !== 'matchOver' || !r.hp.every(Number.isFinite)) allDone = false;
    out.push({ match: `${names[c0]} v ${names[c1]} seed=${seed} lv=${a}v${b}`, ticks: r.ticks, phase: r.phase, winner: r.winner, rounds: r.rounds, hp: r.hp.map((h) => +h.toFixed(1)), maxCombo: r.maxCombo, rewrite: r.counts.rewrite ?? 0, echo: r.counts.echo ?? 0, dive: r.counts.dive ?? 0, dash: r.counts.dash ?? 0, awaken: r.counts.awaken ?? 0, ko: r.counts.ko ?? 0 } as unknown as { rewrite: number; dive: number });
  }
  const rewrites = out.reduce((s, m) => s + m.rewrite, 0), dives = out.reduce((s, m) => s + m.dive, 0);
  const withRewrite = out.filter((m) => m.rewrite > 0).length, withDive = out.filter((m) => m.dive > 0).length;
  check('AI matches with CIPHER complete cleanly', allDone && withRewrite >= 4 && withDive >= 3 && rewrites >= 6 && dives >= 8, out);
}

// 30. Piece 4 review: NULL POINTER against an airborne attacker. The swap still happens with no
// damage and +18 meter, and the attacker now falls during the 36-tick hitstun (was frozen mid-air).
{
  const st = beginFightC(3, 3, -0.5, 0.75, 40);
  const a = st.f[0], d = st.f[1];
  a.y = 0.9; a.vy = 1.2; a.state = 'attack'; a.attack = 'light1'; a.attackTicks = 7; a.hitDone = false; a.chainQueued = false;
  d.state = 'block'; d.stateTicks = 0; d.parryTicks = 10;
  let parryAt = -1, hits = 0, yAtParry = 0, yMinInHit = 9, landedAt = -1; let snap: Record<string, unknown> = {};
  for (let t = 0; t < 70; t++) {
    for (const ev of stepMatch(st, [0, IN_BLOCK])) {
      if (ev.type === 'parry' && parryAt < 0) {
        parryAt = t;
        snap = { rookX: +a.x.toFixed(3), cipherX: +d.x.toFixed(3), rookState: a.state, stun: a.stun, vx: a.vx, attack: a.attack, cipherHp: d.hp, rookHp: a.hp, meter: d.meter, hitstop: st.hitstop };
      }
      if (ev.type === 'hit') hits++;
    }
    const stNow: string = a.state;
    if (parryAt >= 0) {
      if (t === parryAt) yAtParry = a.y;
      if (stNow === 'hit') yMinInHit = Math.min(yMinInHit, a.y);
      if (landedAt < 0 && t > parryAt && stNow !== 'hit' && a.y === 0) landedAt = t;
    }
  }
  check('CIPHER Null Pointer vs airborne attacker', parryAt >= 0 && hits === 0 && snap.rookX === 0.75 && snap.cipherX === -0.464 && snap.rookState === 'hit' && snap.stun === 36 && snap.vx === 0 && snap.attack === null && snap.cipherHp === 90 && snap.rookHp === 90 && snap.meter === 18 && snap.hitstop === 9 && yAtParry > 0.6 && yMinInHit < 0.05 && landedAt > parryAt && a.y === 0 && a.vy === 0 && Math.abs(a.x) <= ARENA_HALF && Math.abs(d.x) <= ARENA_HALF,
    { parryAt, hits, snap, yAtParry: +yAtParry.toFixed(3), yMinInHit: +yMinInHit.toFixed(3), landedAt, final: { rookX: +a.x.toFixed(3), cipherX: +d.x.toFixed(3), rookY: a.y, cipherState: d.state } });
}

// 31. Piece 4 review: the opponent dies during CIPHER's 12-tick Rewrite telegraph (killed by CIPHER's own
// pending echo shard). The teleport never fires, the KO resolves, and round 2 resets every CIPHER field.
{
  const st = beginFightC(3, 0, -1.2, 0.9, 41);
  awakenFighter(st, 0);
  settleFighter(st.f[0], -1.2); settleFighter(st.f[1], 0.9);
  st.f[1].hp = 2; st.f[0].echoes = [{ t: 6, d: 5, m: 'light1' }];
  let rewrites = 0, koAt = -1, echoAt = -1, swingAt = -1, resetAt = -1; let afterReset: Record<string, any> = {};
  for (let t = 0; t < 560; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_HEAVY : 0, 0])) {
      if (ev.type === 'rewrite') rewrites++;
      if (ev.type === 'swing' && ev.attacker === 0 && ev.move === 'heavy' && swingAt < 0) swingAt = t;
      if (ev.type === 'echo' && echoAt < 0) echoAt = t;
      if (ev.type === 'ko' && koAt < 0) koAt = t;
    }
    if (koAt >= 0 && resetAt < 0 && st.round === 2 && t > koAt) {
      resetAt = t;
      afterReset = { phase: st.phase, round: st.round, states: [st.f[0].state, st.f[1].state], attack: st.f[0].attack, echoes: st.f[0].echoes.length, cd: st.f[0].rewriteCd, lock: st.f[0].recoverLock, hp: [st.f[0].hp, st.f[1].hp], winner: st.winner };
      break;
    }
  }
  check('CIPHER Rewrite telegraph when the opponent dies mid-telegraph', swingAt === 1 && echoAt === 5 && koAt === 5 && rewrites === 0 && resetAt > koAt && afterReset.round === 2 && afterReset.states.join() === 'idle,idle' && afterReset.attack === null && afterReset.echoes === 0 && afterReset.cd === 0 && afterReset.lock === 0 && afterReset.hp.join() === '90,100',
    { swingAt, echoAt, koAt, rewrites, resetAt, afterReset });
}

// 32. Piece 4 review: an old room row (fighters without rewriteCd / recoverLock / echoes) still works.
// The AI reads the missing cooldown as ready, stepMatch recreates the fields, and Rewrite Step then runs.
{
  const stripF = (f: FighterState) => { delete (f as Partial<FighterState>).rewriteCd; delete (f as Partial<FighterState>).recoverLock; delete (f as Partial<FighterState>).echoes; };
  const st = beginFightC(3, 0, -1.2, 1.0, 42);
  stripF(st.f[0]); stripF(st.f[1]);
  const orig = Math.random;
  let aiMask = 0;
  Math.random = () => 0.001;
  try { aiMask = new AIController(1).think(st, 0); } finally { Math.random = orig; }
  const evs: string[] = [];
  for (let t = 0; t < 16; t++) for (const ev of stepMatch(st, [t === 4 ? IN_HEAVY : 0, 0])) {
    if (ev.type === 'swing' && ev.attacker === 0) evs.push(`swing@${t}:${ev.move}`);
    if (ev.type === 'rewrite') evs.push(`rewrite@${t}`);
  }
  const after = { cd: st.f[0].rewriteCd, lock: st.f[0].recoverLock, echoes: Array.isArray(st.f[0].echoes) && st.f[0].echoes.length === 0, p2cd: st.f[1].rewriteCd, p2lock: st.f[1].recoverLock, p2echoes: Array.isArray(st.f[1].echoes) };
  check('CIPHER old room row without new fields still works', (aiMask & IN_HEAVY) !== 0 && evs.join(' ') === 'swing@5:heavy rewrite@15' && after.cd === 73 && after.lock === 0 && after.echoes && after.p2cd === 0 && after.p2lock === 0 && after.p2echoes,
    { aiHeavy: (aiMask & IN_HEAVY) !== 0, evs: evs.join(' '), after });
}

// 33. Piece 4 review: an echo shard fired after the victim left hitstun adds no hitstun, hitstop, meter
// or combo. The victim stays idle, keeps meter and combo, and only HP drops by the echo amount.
{
  const st = beginFightC(3, 0, -1.0, 0.9, 43);
  awakenFighter(st, 0);
  settleFighter(st.f[0], -1.0); settleFighter(st.f[1], 0.9);
  st.f[0].meter = 0; st.f[1].meter = 0; st.f[1].hp = 80;
  let echoAt = -1; let hitSnap: Record<string, number> = {}, echoSnap: Record<string, unknown> = {};
  for (let t = 0; t < 70; t++) {
    for (const ev of stepMatch(st, [t === 0 ? IN_LIGHT : 0, 0])) {
      if (ev.type === 'hit' && ev.attacker === 0) hitSnap = { dmg: ev.dmg, hp: st.f[1].hp, tMeter: st.f[1].meter, aMeter: st.f[0].meter, queued: st.f[0].echoes.length };
      if (ev.type === 'echo' && echoAt < 0) {
        echoAt = t;
        echoSnap = { d: ev.dmg, hp: st.f[1].hp, tMeter: st.f[1].meter, aMeter: st.f[0].meter, combo: st.f[1].combo, state: st.f[1].state, stun: st.f[1].stun, hitstop: st.hitstop };
      }
    }
  }
  const d = Math.max(1, Math.round(hitSnap.dmg * 0.3));
  check('CIPHER echo after hitstun adds no stun, hitstop, meter or combo', echoAt > 0 && hitSnap.queued === 1 && d === 2 && echoSnap.d === d && echoSnap.hp === hitSnap.hp - d && echoSnap.state === 'idle' && echoSnap.stun === 0 && echoSnap.hitstop === 0 && echoSnap.combo === 0 && echoSnap.tMeter === hitSnap.tMeter && echoSnap.aMeter === hitSnap.aMeter && st.f[0].echoes.length === 0,
    { echoAt, hitSnap, echoSnap, end: { hp: st.f[1].hp, state: st.f[1].state, combo: st.f[1].combo } });
}

// 34. BLOOD KING plays the 1v1 rules: whole matches against everyone, then a mirror, and each light and heavy lands.
{
  const origRandom = Math.random, out: unknown[] = []; let fine = true;
  for (const [seed, c0, c1] of [[9201, 4, 0], [9202, 1, 4], [9203, 4, 2], [9204, 3, 4], [9205, 4, 4]] as const) {
    let s = seed >>> 0; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const r = runAiMatch(seed, 2, 2, c0, c1); Math.random = origRandom;
    if ((r.phase as string) !== 'matchOver' || !r.hp.every(Number.isFinite) || r.maxCombo < 2) fine = false;
    out.push({ c0, c1, phase: r.phase, winner: r.winner, rounds: r.rounds, maxCombo: r.maxCombo });
  }
  console.log('   BLOOD KING 1v1:', JSON.stringify(out)); check('BLOOD KING finishes 1v1 matches against every fighter', fine, out);
  const land = [IN_LIGHT, IN_HEAVY].map((key) => { const st = beginFightC(4, 0, -0.9, 0.9, 7), hp = st.f[1].hp; for (let t = 0; t < 90; t++) stepMatch(st, [t === 0 ? key : 0, 0]); return hp - st.f[1].hp; });
  check('BLOOD KING light and heavy both connect', land[0] > 3 && land[1] > 15, land);
}

// 35. VOLTSTRIKE plays the 1v1 rules: whole matches against everyone, then a mirror, and each light and heavy lands.
{
  const origRandom = Math.random, out: unknown[] = []; let fine = true;
  for (const [seed, c0, c1] of [[9301, 5, 0], [9302, 1, 5], [9303, 5, 2], [9304, 3, 5], [9305, 5, 4], [9306, 5, 5]] as const) {
    let s = seed >>> 0; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const r = runAiMatch(seed, 2, 2, c0, c1); Math.random = origRandom;
    if ((r.phase as string) !== 'matchOver' || !r.hp.every(Number.isFinite) || r.maxCombo < 2) fine = false;
    out.push({ c0, c1, phase: r.phase, winner: r.winner, rounds: r.rounds, maxCombo: r.maxCombo });
  }
  console.log('   VOLTSTRIKE 1v1:', JSON.stringify(out)); check('VOLTSTRIKE finishes 1v1 matches against every fighter', fine, out);
  const land = [IN_LIGHT, IN_HEAVY].map((key) => { const st = beginFightC(5, 0, -0.9, 0.9, 7), hp = st.f[1].hp; for (let t = 0; t < 90; t++) stepMatch(st, [t === 0 ? key : 0, 0]); return hp - st.f[1].hp; });
  check('VOLTSTRIKE light and heavy both connect', land[0] > 3 && land[1] > 15, land);
}

// 36. The story fighters play the 1v1 rules too: whole matches, and each light and heavy lands.
for (const c of [6, 7, 8, 9, 10] as CharId[]) {
  const origRandom = Math.random, out: unknown[] = []; let fine = true;
  for (const [n, foe] of ([0, 3, 5, c] as CharId[]).entries()) {
    let s = (9400 + c * 10 + n) >>> 0; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const r = runAiMatch(9400 + c * 10 + n, 2, 2, n % 2 ? foe : c, n % 2 ? c : foe); Math.random = origRandom;
    if ((r.phase as string) !== 'matchOver' || !r.hp.every(Number.isFinite) || r.maxCombo < 2) fine = false; out.push({ foe, winner: r.winner, rounds: r.rounds });
  }
  check(`${CHAR_NAMES[c]} finishes 1v1 matches`, fine, out);
  const land = [IN_LIGHT, IN_HEAVY].map((key) => { const st = beginFightC(c, 0, -0.9, 0.9, 7), hp = st.f[1].hp; for (let t = 0; t < 90; t++) stepMatch(st, [t === 0 ? key : 0, 0]); return hp - st.f[1].hp; });
  check(`${CHAR_NAMES[c]} light and heavy both connect`, land[0] > 3 && land[1] > 15, land);
}

console.log(cipherFails === 0 ? 'CIPHER OK' : `CIPHER FAILED (${cipherFails})`);
if (cipherFails > 0) throw new Error(`CIPHER FAILED (${cipherFails})`);
