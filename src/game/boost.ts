// What an admin's powers do inside a one-on-one duel. Shared by the browser (against the computer) and the referee (online).
import { maxHp, type MatchState } from '../sim';
export interface Boost { god: boolean; power: boolean; nocd: boolean }
/** Run just before a simulation step. Returns the rival's health, to compare afterwards. */
export function boostBefore(st: MatchState, side: 0 | 1, b: Boost): number {
  const me = st.f[side]; if (st.phase === 'fight') { if (b.god) me.hp = maxHp(me.char); if (b.nocd) me.meter = 100; } return st.f[1 - side].hp;
}
/** Run just after it: every hit that landed lands four times as hard, but the last blow is still a real one. */
export function boostAfter(st: MatchState, side: 0 | 1, b: Boost, before: number) {
  const o = st.f[1 - side], lost = before - o.hp; if (b.power && lost > 0 && o.hp > 0 && st.phase === 'fight') o.hp = Math.max(1, o.hp - lost * 3);
}
