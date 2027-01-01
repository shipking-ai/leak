// House rules for an endless fight. Every rule is a short list of choices, so that whatever arrives over the network can
// only ever be one of them. Shared by the page and the worker: no DOM here.
import { MAP_IDS, type MapId } from './map';

export interface Rules {
  /** how many bots keep the place busy, how good they are, and who they are allowed to be */ bots: number; skill: number; cast: 'mix' | 'open' | 'boss' | 'all' | 'same';
  /** everybody for themselves, or people against bots */ side: 'all' | 'coop';
  map: 'shuffle' | MapId; /** -1 shuffles */ mood: number; /** minutes on a map, 0 for good */ stay: number;
  hp: number; dmg: number; kb: number; speed: number; grav: number;
  /** how long powers take to come back (0: no wait), how fast the meter fills (99: always full) */ cool: number; meter: number;
  powers: number; steal: number; fin: number; hazards: number; drops: number; /** frames on the floor after a knockout */ back: number;
}
type Choice = readonly [number | string, string];
const PCT: readonly Choice[] = [[0.5, 'Half'], [1, 'Normal'], [1.5, '1.5x'], [2, 'Double'], [3, 'Triple']], ON: readonly Choice[] = [[1, 'On'], [0, 'Off']];
/** What can be set, in the order it is shown. The first column groups them. */
export const BOOK: readonly { k: keyof Rules; g: string; n: string; o: readonly Choice[] }[] = [
  { k: 'side', g: 'Who', n: 'Sides', o: [['all', 'Free for all'], ['coop', 'People against bots']] },
  { k: 'bots', g: 'Who', n: 'Bots', o: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n, n ? String(n) : 'None'] as const) },
  { k: 'skill', g: 'Who', n: 'Bot skill', o: [[0, 'Easy'], [1, 'Normal'], [2, 'Brutal']] },
  { k: 'cast', g: 'Who', n: 'Bot fighters', o: [['mix', 'The regulars'], ['open', 'Any open fighter'], ['boss', 'Bosses only'], ['all', 'Absolutely anyone'], ['same', 'Copies of me']] },
  { k: 'map', g: 'Where', n: 'Map', o: [['shuffle', 'Shuffle'], ['roof', 'Level Nine'], ['freight', 'Night Freight'], ['station', 'Last Stop']] },
  { k: 'mood', g: 'Where', n: 'Time of day', o: [[-1, 'Shuffle'], [0, 'Evening'], [1, 'Night'], [2, 'Morning']] },
  { k: 'stay', g: 'Where', n: 'Change map', o: [[2, 'Every 2 min'], [5, 'Every 5 min'], [10, 'Every 10 min'], [0, 'Never']] },
  { k: 'hazards', g: 'Where', n: 'Hazards', o: ON }, { k: 'drops', g: 'Where', n: 'Pickups', o: ON },
  { k: 'hp', g: 'Bodies', n: 'Health', o: [...PCT, [5, '5x']] }, { k: 'dmg', g: 'Bodies', n: 'Damage', o: PCT }, { k: 'kb', g: 'Bodies', n: 'Knockback', o: PCT },
  { k: 'speed', g: 'Bodies', n: 'Speed', o: [[0.75, 'Slow'], [1, 'Normal'], [1.3, 'Fast'], [1.7, 'Silly']] }, { k: 'grav', g: 'Bodies', n: 'Gravity', o: [[0.3, 'Moon'], [0.6, 'Light'], [1, 'Normal'], [1.6, 'Heavy']] },
  { k: 'back', g: 'Bodies', n: 'Get back up', o: [[60, 'After 1 second'], [170, 'After 3 seconds'], [360, 'After 6 seconds']] },
  { k: 'powers', g: 'Powers', n: 'Powers', o: [[1, 'On'], [0, 'Fists only']] }, { k: 'cool', g: 'Powers', n: 'Cooldowns', o: [[0, 'None'], [0.5, 'Half'], [1, 'Normal'], [2, 'Double']] },
  { k: 'meter', g: 'Powers', n: 'Awakening', o: [[0.5, 'Slow'], [1, 'Normal'], [3, 'Fast'], [99, 'Always ready']] }, { k: 'steal', g: 'Powers', n: 'Steal powers', o: ON }, { k: 'fin', g: 'Powers', n: 'Finishers', o: ON },
];
export const PLAIN: Rules = { bots: 4, skill: 1, cast: 'mix', side: 'all', map: 'shuffle', mood: -1, stay: 5, hp: 1, dmg: 1, kb: 1, speed: 1, grav: 1, cool: 1, meter: 1, powers: 1, steal: 1, fin: 1, hazards: 1, drops: 1, back: 170 };
export const SETS: readonly { n: string; t: string; r: Partial<Rules> }[] = [
  { n: 'Standard', t: 'The usual fight.', r: {} },
  { n: 'Chaos', t: 'No cooldowns, full meters, seven bots.', r: { bots: 7, cool: 0, meter: 99, speed: 1.3, hp: 2, back: 60 } },
  { n: 'Boss rush', t: 'Everybody against the strongest in the story.', r: { side: 'coop', bots: 3, cast: 'boss', skill: 2, meter: 3 } },
  { n: 'Us against them', t: 'People on one side, seven bots on the other.', r: { side: 'coop', bots: 7, skill: 1, cast: 'open' } },
  { n: 'Glass', t: 'Two or three hits and somebody is down.', r: { dmg: 3, hp: 0.5, back: 60 } },
  { n: 'Moonwalk', t: 'Low gravity, big knockback, long falls.', r: { grav: 0.3, kb: 2 } },
  { n: 'Fists only', t: 'No powers, no finishers. Just hands.', r: { powers: 0, steal: 0, fin: 0, meter: 0.5 } },
  { n: 'Mirror', t: 'Six of you.', r: { cast: 'same', bots: 5, skill: 2 } },
  { n: 'Titans', t: 'Five times the health. Nobody goes down easy.', r: { hp: 5, speed: 0.75, kb: 0.5 } },
];
/** Whatever this is, as a full and legal set of rules. */
export function cleanRules(v: unknown): Rules {
  const q = v && typeof v === 'object' ? v as Record<string, unknown> : {}, out = { ...PLAIN } as Record<string, unknown>;
  for (const b of BOOK) if (b.o.some(([x]) => x === q[b.k])) out[b.k] = q[b.k]; return out as unknown as Rules;
}
export const sameRules = (a: Rules, b: Rules) => BOOK.every((q) => a[q.k] === b[q.k]);
/** The few words that say what is different here. */
export function gist(r: Rules): string { const s = SETS.find((q) => sameRules({ ...PLAIN, ...q.r }, r)); return s ? s.n : 'House rules'; }
export const isMap = (m: unknown): m is MapId => MAP_IDS.includes(m as MapId);
