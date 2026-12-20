// Headless smoke test of the pure simulation: AI vs AI match, specials, rounds, match end.
import { createMatch, stepMatch, IN_LIGHT, IN_BLOCK, IN_AWAKEN, IN_HEAVY, IN_DASH, IN_JUMP, IN_AIR_DASH, FORGE_AWAKEN_TICKS, awakenMaxTicks } from '../src/sim';
import type { CharId } from '../src/game/moves';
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

