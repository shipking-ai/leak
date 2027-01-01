// The same map never looks the same twice running: every map has three skies, and every match draws the next
// map and sky from a shuffled bag. Nothing repeats until the bag is empty. After a match, three of them go to a vote.
import type { BrawlStage, StageDef } from '../engine/stage3d';
import { MAP_IDS, MAPS, type MapId } from './map';

export interface Mood {
  id: string; name: string;
  /** what changes on the map's own light and sky */
  def: Partial<StageDef>;
  /** what the distance fades to, and how much of the city has its lights on (0..1) */
  haze: [number, number, number]; lit: number;
  /** underground: how much of the strip lighting works, and how hard the red emergency lamps glow */
  power?: number; red?: number;
}
export interface Pick { map: MapId; mood: number; }

const CLEAR: Partial<StageDef> = { file: 'clear', yaw: 210, rain: 0, wet: 0, key: { yaw: 34, elev: 46, color: 0xfff0d6, power: 6.4 }, rim: { yaw: -140, elev: 30, color: 0x9cc4ff, power: 1.5 }, env: 0.8, exposure: 0.92, dust: 0.25, bloom: 0.16 };
const NIGHT: Partial<StageDef> = { file: 'night', yaw: 20, rain: 0, key: { yaw: 36, elev: 30, color: 0xa9c6ff, power: 3.2 }, rim: { yaw: -120, elev: 34, color: 0xff9a5c, power: 1.3 }, env: 2.1, exposure: 1.2, bloom: 0.34 };
const SQUARE: Mood = { id: 'dusk', name: '', def: {}, haze: [0.115, 0.108, 0.125], lit: 0.1 };
export const MOODS: Record<MapId, [Mood, Mood, Mood]> = {
  plaza: [SQUARE, SQUARE, SQUARE],
  roof: [
    { id: 'dusk', name: 'Sundown rain', def: {}, haze: [0.115, 0.108, 0.125], lit: 0.1 },
    { id: 'storm', name: 'Midnight storm', def: { ...NIGHT, rain: 1.25 }, haze: [0.022, 0.03, 0.045], lit: 0.34 },
    { id: 'clear', name: 'Morning after', def: CLEAR, haze: [0.34, 0.42, 0.52], lit: 0.02 },
  ],
  freight: [
    { id: 'dusk', name: 'Last light', def: {}, haze: [0.115, 0.108, 0.125], lit: 0.1 },
    { id: 'moon', name: 'Full moon', def: { ...NIGHT, yaw: 60 }, haze: [0.024, 0.032, 0.046], lit: 0.34 },
    { id: 'clear', name: 'Running late', def: { ...CLEAR, yaw: 330 }, haze: [0.34, 0.42, 0.52], lit: 0.02 },
  ],
  station: [
    { id: 'late', name: 'After closing', def: {}, haze: [0.1, 0.1, 0.1], lit: 0.1, power: 1, red: 0 },
    { id: 'cut', name: 'Power cut', def: { key: { yaw: -140, elev: 74, color: 0xff6a4a, power: 0.9 }, rim: { yaw: 60, elev: 42, color: 0x5f8dff, power: 1.7 }, env: 0.3, exposure: 1.14, bloom: 0.36 }, haze: [0.05, 0.03, 0.03], lit: 0.1, power: 0.05, red: 1 },
    { id: 'rush', name: 'First train', def: { key: { yaw: -140, elev: 70, color: 0xffe6bd, power: 3.3 }, rim: { yaw: 60, elev: 42, color: 0xfff3dc, power: 1.6 }, env: 1.05, exposure: 1.02, bloom: 0.2 }, haze: [0.2, 0.18, 0.15], lit: 0.1, power: 1.25, red: 0 },
  ],
};
export const STAGE_OF: Record<MapId, BrawlStage> = { roof: 'skyline', freight: 'freight', station: 'station', plaza: 'skyline' };

const ALL: Pick[] = MAP_IDS.flatMap((map) => [0, 1, 2].map((mood) => ({ map, mood })));
const tag = (p: Pick) => `${p.map}${p.mood}`;
export const pickName = (p: Pick) => `${MAPS[p.map].name}, ${MOODS[p.map][p.mood].name.toLowerCase()}`;
/** Shuffle so that the same map never comes up twice running, including across two bags. */
export function shuffled(last: Pick | null, rnd: () => number = Math.random): Pick[] {
  const left = [...ALL], out: Pick[] = []; let was = last?.map;
  while (left.length) { // when one map has more looks left than everything else can separate, it has to go now
    const count = (m: MapId) => left.filter((p) => p.map === m).length, must = MAP_IDS.find((m) => m !== was && count(m) > left.length - count(m)), c = left.filter((p) => (must ? p.map === must : p.map !== was)), q = (c.length ? c : left)[Math.floor(rnd() * (c.length || left.length))];
    left.splice(left.indexOf(q), 1); out.push(q); was = q.map;
  }
  return out;
}
class Bag {
  private q: Pick[] = []; private last: Pick | null = null;
  constructor() { try { const t = JSON.parse(localStorage.getItem('leak.bag') ?? '[]') as unknown; if (Array.isArray(t)) this.q = t.map((x) => ALL.find((p) => tag(p) === x)).filter((p): p is Pick => !!p); } catch { /* private window */ } }
  private save() { try { localStorage.setItem('leak.bag', JSON.stringify(this.q.map(tag))); } catch { /* private window */ } }
  private fill(n: number) { while (this.q.length < n) this.q.push(...shuffled(this.q.at(-1) ?? this.last).filter((p) => !this.q.some((x) => tag(x) === tag(p)))); }
  next(): Pick { this.fill(1); const p = this.q.shift()!; this.last = p; this.save(); return p; }
  /** Three candidates, one for each map, in the order the bag would have dealt them. The bag keeps them until one wins. */
  ballot(): Pick[] { this.fill(ALL.length); return MAP_IDS.map((m) => this.q.find((p) => p.map === m)!).sort((a, b) => this.q.indexOf(a) - this.q.indexOf(b)); }
  take(p: Pick) { this.q = this.q.filter((x) => tag(x) !== tag(p)); this.last = p; this.save(); }
}
export const bag = new Bag();

/** Who wins a vote: most votes, and the person playing settles a tie. */
export function winner(votes: number[], mine: number): number { const top = Math.max(...votes); return mine >= 0 && votes[mine] === top ? mine : votes.indexOf(top); }
