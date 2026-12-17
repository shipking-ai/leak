// Headless smoke test of the pure simulation: AI vs AI match, specials, rounds, match end.
import { createMatch, stepMatch, IN_LIGHT, IN_BLOCK, IN_AWAKEN } from '../src/sim';
import { AIController } from '../src/game/ai';

function runAiMatch(seed: number, l0 = 2, l1 = 1) {
  const st = createMatch(0, 1, seed);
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
