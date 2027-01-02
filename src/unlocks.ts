// Earned fighters and how each player has dressed everybody. Kept in this browser; admins start with everyone.
import { type CharId, CHAR_NAMES, ownerOnly } from './game/moves';
import { cleanLook, FOUND, LOOK0 } from './game/looks';
import { cleanSave, DRIPS_ALL, RUN_PAR } from './plaza';

/** What it takes to call each one out: knockouts on the roof, and anyone who has to fall first. */
export const EARN: Partial<Record<CharId, { kos: number; after?: CharId; level: number; line: string; /** how the game talks about them */ her?: boolean }>> = {
  4: { kos: 20, level: 1, line: 'He only answers people who have cleared the roof.' },
  5: { kos: 40, after: 4, level: 2, line: 'He comes down for whoever took the crown.' },
  10: { kos: 30, after: 4, level: 2, line: 'He only fights people who have already bled a king.' },
  15: { kos: 50, after: 10, level: 2, line: 'She only takes meetings with people who have cost her something.', her: true },
  8: { kos: 70, after: 5, level: 2, line: 'He does not notice anybody who has not earned it.' },
  33: { kos: 80, after: 5, level: 2, line: 'He puts out lights. He came because yours is still on.' },
  30: { kos: 90, after: 15, level: 2, line: 'He moves for people who have already moved everybody else.' },
  24: { kos: 110, after: 8, level: 2, line: 'He killed every other version of himself. Bring somebody.' },
};
/** Knockouts needed to win a boss fight. */
export const BOSS_GOAL = 3;
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as unknown; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

/** What has been done downtown. */
export const square = cleanSave(read('leak.square'));
export const keepSquare = () => write('leak.square', square);

class Unlocks {
  kos = 0; private beat: number[] = []; private looks: Record<string, string> = {};
  /** set by the admin panel: true while every fighter should be open */
  pass: () => boolean = () => false;
  /** true only for the signed-in owner; the server asks for `key` before it lets him into an online fight */
  owner: () => boolean = () => false; key: () => string | undefined = () => undefined;
  changed: () => void = () => {};
  constructor() {
    const p = read('leak.progress') as { kos?: unknown; beat?: unknown } | null; if (p && typeof p.kos === 'number' && p.kos >= 0) this.kos = Math.floor(p.kos); if (p && Array.isArray(p.beat)) this.beat = p.beat.filter((c): c is number => typeof c === 'number' && c in EARN);
    const l = read('leak.looks'); if (l && typeof l === 'object') for (const [k, v] of Object.entries(l)) this.looks[k] = cleanLook(v);
  }
  earned(c: CharId) { return !ownerOnly(c) && (!EARN[c] || this.beat.includes(c)); }
  owns(c: CharId) { return ownerOnly(c) ? this.owner() : this.earned(c) || this.pass(); }
  /** Knockouts still to go, and who has to be beaten first. */
  needs(c: CharId): { kos: number; after: CharId | null } { const e = EARN[c]; return { kos: e ? Math.max(0, e.kos - this.kos) : 0, after: e?.after !== undefined && !this.earned(e.after) ? e.after : null }; }
  ready(c: CharId) { if (ownerOnly(c)) return false; const n = this.needs(c); return !n.kos && n.after === null; }
  /** One more knockout. Returns whoever can be challenged because of it. */
  ko(): CharId | null { const all = Object.keys(EARN).map(Number) as CharId[], was = all.filter((c) => this.ready(c)); this.kos++; this.save(); return all.find((c) => this.ready(c) && !was.includes(c) && !this.earned(c)) ?? null; }
  win(c: CharId) { if (EARN[c] && !this.beat.includes(c)) { this.beat.push(c); this.save(); this.changed(); } }
  /** The line under a locked name. */
  how(c: CharId) { if (ownerOnly(c)) return 'Only the owner of LEAK can play him.'; const n = this.needs(c), e = EARN[c]!; if (n.after !== null) return `Locked. Beat ${CHAR_NAMES[n.after]} first.`; if (n.kos) return `Locked. ${e.line} ${this.kos} of ${e.kos} knockouts.`; return e.her ? `Beat her ${BOSS_GOAL} times in one fight and she is yours.` : `Beat him ${BOSS_GOAL} times in one fight and he is yours.`; }
  /** Why a piece of gear cannot be worn yet, or nothing if it can. */
  hidden(row: number, i: number): string | null { const f = FOUND.find((q) => q.row === row && q.i === i); if (!f || this.pass()) return null; return (row === 2 ? square.drips.length >= DRIPS_ALL : square.run > 0 && square.run <= RUN_PAR) ? null : f.how; }
  look(c: CharId) { return this.looks[c] ?? LOOK0; }
  dress(c: CharId, look: string) { this.looks[c] = cleanLook(look); write('leak.looks', this.looks); }
  private save() { write('leak.progress', { kos: this.kos, beat: this.beat }); }
}
export const unlocks = new Unlocks();

/** Bots earn their fighters too. Each name keeps its own record from fight to fight, and nobody can hand them anything. */
export class Careers {
  private k: Record<string, number> = {};
  constructor() { const p = read('leak.careers'); if (p && typeof p === 'object') for (const [n, v] of Object.entries(p)) if (typeof v === 'number' && v >= 0) this.k[n] = Math.floor(v); }
  kos(name: string) { return this.k[name] ?? 0; }
  has(name: string, c: CharId) { return !ownerOnly(c) && (!EARN[c] || this.kos(name) >= EARN[c]!.kos); }
  /** One more knockout for this bot. Returns a fighter it has just earned. */
  ko(name: string): CharId | null { const n = (this.k[name] = this.kos(name) + 1); write('leak.careers', this.k); return (Object.keys(EARN).map(Number) as CharId[]).find((c) => EARN[c]!.kos === n) ?? null; }
  /** Who each bot brings: the newest fighter it has earned about half the time, otherwise somebody nobody else took. */
  draft(names: string[], all: readonly CharId[], r = Math.random): CharId[] {
    const open = all.filter((c) => !ownerOnly(c) && !EARN[c]), used = new Set<CharId>();
    return names.map((n) => { const own = all.filter((c) => EARN[c] && this.has(n, c) && !used.has(c)), free = open.filter((c) => !used.has(c)), from = own.length && r() < 0.55 ? [own[own.length - 1]] : free.length ? free : open, c = from[Math.floor(r() * from.length)]; used.add(c); return c; });
  }
}
export const careers = new Careers();
