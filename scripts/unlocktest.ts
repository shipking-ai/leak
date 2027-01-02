// Earning fighters and dressing them, with a stand-in for the browser's storage.
const mem = new Map<string, string>(); (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
import type { CharId } from '../src/game/moves';
import { cleanLook, LOOK0 } from '../src/game/looks';
import { bodyUniforms } from '../src/game/fighterMat';
let bad = 0; const ok = (n: string, c: boolean, x: unknown = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + JSON.stringify(x)}`); if (!c) bad++; };
void (async () => {
  const { unlocks: u, EARN } = await import('../src/unlocks'), { ROSTER: all } = await import('../src/game/moves');
  ok('a new player has twenty-eight fighters', all.filter((c) => u.owns(c)).join() === '0,1,2,3,6,7,9,13,14,16,17,18,19,20,21,22,23,25,26,27,28,29,31,32,34,35,36,37'); ok('nobody can be challenged yet', !u.ready(4) && !u.ready(5) && !u.ready(8) && !u.ready(10));
  let call: CharId | null = null, at = 0; for (let n = 1; n <= EARN[4]!.kos; n++) { const c = u.ko(); if (c !== null) { call = c; at = n; } } ok('enough knockouts bring out Blood King, once', call === 4 && at === EARN[4]!.kos && u.ready(4) && !u.owns(4), [call, at]);
  for (let n = 0; n < 60; n++) if (u.ko() !== null) bad++; ok('Voltstrike still waits for the crown', !u.ready(5) && u.needs(5).after === 4);
  u.win(4); ok('beating him unlocks him', u.owns(4) && u.ready(5) && !u.owns(5)); u.win(5); ok('and then Voltstrike', u.owns(5)); ok('which opens the way to Epochus', u.ready(8) && !u.owns(8)); u.win(8); ok('who can be earned too', u.owns(8)); ok('Skull Bash only answers once the king is down', u.ready(10) && !u.owns(10)); u.win(10); ok('and can be earned', u.owns(10));
  ok('progress is kept', JSON.parse(mem.get('leak.progress')!).beat.join() === '4,5,8,10');
  mem.clear(); u.pass = () => true; const own = [11, 12] as const; ok('an admin has everybody', all.every((c) => c === 11 || c === 12 || u.owns(c)) && own.every((c) => !u.owns(c))); u.owner = () => true; ok('only the owner has SHIP KING and WOCKEE', own.every((c) => u.owns(c))); u.owner = () => false; ok('and nobody else, however much they win', own.every((c) => !u.owns(c) && !u.ready(c) && (u.win(c), !u.owns(c))));
  ok('looks are cleaned', cleanLook('3.2.1.1.2') === '3.2.1.1.2' && [undefined, '', '<b>', '99.-1.x.1e9.0', {}, '0.0.0.0.0.0.0'].every((v) => cleanLook(v) === LOOK0), cleanLook('99.-1.x.1e9.0'));
  u.dress(2, '4.1.2.3.5'); ok('a look is saved per fighter', u.look(2) === '4.1.2.3.5' && u.look(1) === LOOK0);
  const un = bodyUniforms(); ok('a fighter nobody has dressed keeps his own colours', un.uDye.value.w === 0 && un.uInk.value.w === 0, [un.uDye.value.w, un.uInk.value.w]);
  if (bad) throw new Error(`${bad} failed`);
})();
