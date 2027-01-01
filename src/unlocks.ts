// Earned fighters and how each player has dressed everybody. Kept in this browser; admins start with everyone.
import { type CharId, CHAR_NAMES } from './game/moves';
import { cleanLook, LOOK0 } from './game/looks';

/** What it takes to call each one out: knockouts on the roof, and anyone who has to fall first. */
export const EARN: Partial<Record<CharId, { kos: number; after?: CharId; level: number; line: string }>> = {
  4: { kos: 20, level: 1, line: 'He only answers people who have cleared the roof.' },
  5: { kos: 40, after: 4, level: 2, line: 'He comes down for whoever took the crown.' },
  8: { kos: 70, after: 5, level: 2, line: 'He does not notice anybody who has not earned it.' },
};
/** Knockouts needed to win a boss fight. */
export const BOSS_GOAL = 3;
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as unknown; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

class Unlocks {
  kos = 0; private beat: number[] = []; private looks: Record<string, string> = {};
  /** set by the admin panel: true while every fighter should be open */
  pass: () => boolean = () => false;
  changed: () => void = () => {};
  constructor() {
    const p = read('leak.progress') as { kos?: unknown; beat?: unknown } | null; if (p && typeof p.kos === 'number' && p.kos >= 0) this.kos = Math.floor(p.kos); if (p && Array.isArray(p.beat)) this.beat = p.beat.filter((c): c is number => typeof c === 'number' && c in EARN);
    const l = read('leak.looks'); if (l && typeof l === 'object') for (const [k, v] of Object.entries(l)) this.looks[k] = cleanLook(v);
  }
  earned(c: CharId) { return !EARN[c] || this.beat.includes(c); }
  owns(c: CharId) { return this.earned(c) || this.pass(); }
  /** Knockouts still to go, and who has to be beaten first. */
  needs(c: CharId): { kos: number; after: CharId | null } { const e = EARN[c]; return { kos: e ? Math.max(0, e.kos - this.kos) : 0, after: e?.after !== undefined && !this.earned(e.after) ? e.after : null }; }
  ready(c: CharId) { const n = this.needs(c); return !n.kos && n.after === null; }
  /** One more knockout. Returns whoever can be challenged because of it. */
  ko(): CharId | null { const all = Object.keys(EARN).map(Number) as CharId[], was = all.filter((c) => this.ready(c)); this.kos++; this.save(); return all.find((c) => this.ready(c) && !was.includes(c) && !this.earned(c)) ?? null; }
  win(c: CharId) { if (EARN[c] && !this.beat.includes(c)) { this.beat.push(c); this.save(); this.changed(); } }
  /** The line under a locked name. */
  how(c: CharId) { const n = this.needs(c), e = EARN[c]!; if (n.after !== null) return `Locked. Beat ${CHAR_NAMES[n.after]} first.`; if (n.kos) return `Locked. ${e.line} ${this.kos} of ${e.kos} knockouts.`; return `Beat him ${BOSS_GOAL} times in one fight and he is yours.`; }
  look(c: CharId) { return this.looks[c] ?? LOOK0; }
  dress(c: CharId, look: string) { this.looks[c] = cleanLook(look); write('leak.looks', this.looks); }
  private save() { write('leak.progress', { kos: this.kos, beat: this.beat }); }
}
export const unlocks = new Unlocks();
