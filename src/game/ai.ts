// Lightweight fighting-game AI. It reads the public match state and returns an input mask for one tick.
import { CHAIN, MOVES } from './moves';
import { IN_AWAKEN, IN_BLOCK, IN_BREAK, IN_DASH, IN_HEAVY, IN_JUMP, IN_LEFT, IN_LIGHT, IN_RIGHT, MatchState } from '../sim';

interface AIParams { block: number; parry: number; chain: number; aggro: number; special: number; breaker: number; dash: number; grab: number; antiAir: number; jump: number; }

const LEVELS: AIParams[] = [
  { block: 0.022, parry: 0.004, chain: 0.07, aggro: 0.065, special: 0.06, breaker: 0.16, dash: 0.012, grab: 0.012, antiAir: 0.02, jump: 0.002 },
  { block: 0.042, parry: 0.013, chain: 0.13, aggro: 0.11, special: 0.09, breaker: 0.34, dash: 0.025, grab: 0.035, antiAir: 0.07, jump: 0.004 },
  { block: 0.065, parry: 0.024, chain: 0.22, aggro: 0.16, special: 0.13, breaker: 0.6, dash: 0.04, grab: 0.07, antiAir: 0.16, jump: 0.006 },
  // Arcade boss: reads faster, punishes harder.
  { block: 0.11, parry: 0.045, chain: 0.4, aggro: 0.24, special: 0.17, breaker: 0.9, dash: 0.055, grab: 0.11, antiAir: 0.26, jump: 0.008 },
];
export const AI_LEVELS = LEVELS.length;

export class AIController {
  params: AIParams;
  private forgeHeavyCd = 0;
  // CIPHER AI bookkeeping (local to this controller, not simulation state).
  private cipherBlocks = 0;
  private cipherRewriteArmed = 0;
  private prevOppBlock = false;
  private cipherRound = 0;
  private cipherAttackRecent = 0;
  private cipherJumpCd = 0;
  constructor(level = 1) { this.params = LEVELS[level] ?? LEVELS[1]; }

  think(st: MatchState, meIdx: number): number {
    if (st.phase !== 'fight') return 0;
    if (this.forgeHeavyCd > 0) this.forgeHeavyCd--;
    const me = st.f[meIdx], opp = st.f[1 - meIdx];
    const p = this.params;
    if (me.rag || me.state === 'getup') return 0;
    const dx = opp.x - me.x;
    const dist = Math.abs(dx);
    const dir = dx >= 0 ? IN_RIGHT : IN_LEFT;
    const back = dx >= 0 ? IN_LEFT : IN_RIGHT;

    if (me.char === 3) {
      // CIPHER AI: count opponent block entries; two of them arm a Rewrite Step answer.
      if (st.round !== this.cipherRound) { this.cipherRound = st.round; this.cipherBlocks = 0; this.cipherRewriteArmed = 0; this.prevOppBlock = false; this.cipherAttackRecent = 0; this.cipherJumpCd = 0; }
      const oppBlocking = opp.state === 'block';
      if (me.state === 'attack') this.cipherAttackRecent = 40; else if (this.cipherAttackRecent > 0) this.cipherAttackRecent--;
      if (this.cipherRewriteArmed > 0) {
        this.cipherRewriteArmed--;
        if (this.cipherRewriteArmed === 0) this.cipherBlocks = 0;
      }
      if (oppBlocking && !this.prevOppBlock && dist <= 3.6 && this.cipherAttackRecent > 0) {
        this.cipherBlocks++;
        if (this.cipherBlocks >= 2) { this.cipherBlocks = 0; this.cipherRewriteArmed = 120; }
      }
      this.prevOppBlock = oppBlocking;
    }

    // Escape long combos with a breaker when meter allows.
    if (me.state === 'hit' && me.meter >= 50 && me.combo >= 1 && Math.random() < p.breaker * 0.045) return IN_BREAK;

    // Awakening when it is safe. Blastforge only Awakens above 40 HP, or late in the round when behind.
    if (me.meter >= 100 && me.awakenTicks <= 0 && (me.state === 'idle' || me.state === 'block')) {
      let okAw = true;
      if (me.char === 2) {
        const losingLate = st.timer < 900 && me.hp < opp.hp;
        okAw = me.hp >= 15 && (me.hp > 40 || losingLate);
      }
      if (okAw && (dist > 1.8 || Math.random() < 0.05)) return IN_AWAKEN;
    }

    const oppMove = opp.attack ? MOVES[opp.char][opp.attack] : null;
    const threat = opp.state === 'attack' && oppMove !== null && opp.attackTicks <= oppMove.startup + oppMove.active && dist < oppMove.range + 0.55;
    if (threat && me.state !== 'attack' && me.state !== 'ragdoll' && me.invuln <= 0) {
      // Fresh block press near the active frames can become a parry.
      // CIPHER parries more often than the other fighters.
      if (me.state !== 'block' && opp.attackTicks >= oppMove!.startup - 3 && Math.random() < p.parry * (me.char === 3 ? 5.0 : 2.2)) return IN_BLOCK;
      if (me.state === 'block' || Math.random() < p.block) {
        // Occasionally shadow-step out of slow heavy wind-ups instead of blocking.
        if (oppMove!.heavy && me.dashCd <= 0 && Math.random() < 0.035) return back | IN_DASH;
        return IN_BLOCK;
      }
    }
    if (me.state === 'block' && threat) return IN_BLOCK;

    if (me.state === 'attack' && me.attack) {
      const mv = MOVES[me.char][me.attack];
      if (CHAIN[me.attack] && !me.chainQueued && me.attackTicks >= mv.startup - 1 && me.hitDone && Math.random() < p.chain) return IN_LIGHT;
      return 0;
    }

    if ((me.state === 'idle' || me.state === 'block') && me.y <= 0.001) {
      // Command moves: grab a turtling opponent, swat jump-ins out of the air.
      if (opp.state === 'block' && dist <= 1.5 && Math.random() < p.grab) return IN_BLOCK | IN_LIGHT;
      if (opp.y > 0.7 && opp.vy < 2 && dist <= 2.1 && !opp.rag && Math.random() < p.antiAir) return IN_BLOCK | IN_HEAVY;
      if (me.char !== 3 && opp.state === 'idle' && dist > 2.4 && dist < 4.6 && Math.random() < p.jump) return dir | IN_JUMP;
    } else if (me.char !== 3 && me.state === 'idle' && me.y > 0.5) {
      if (me.vy < 1 && dist <= 2.2 && Math.random() < 0.2) return dir | IN_LIGHT;
      return dir;
    }

    if (me.state === 'idle' || me.state === 'block') {
      const pref = me.char === 0 ? 1.82 : me.char === 1 ? 1.78 : 2.0;
      if (me.char === 3) {
        // CIPHER AI: close fast, dive from the air, Rewrite Step after blocks,
        // and never teleport (or throw any heavy) while the opponent is Awakened.
        const oppAwake = opp.awakenTicks > 0;
        const oppDown = opp.state === 'ragdoll' || opp.state === 'getup';
        const targetable = opp.hp > 0 && !oppDown;
        const canHeavy = !oppAwake && !(me.rewriteCd > 0) && targetable;
        if (me.y > 0.001 || me.vy > 0) {
          // Airborne: steer toward the opponent without air-dashing out of the jump; once falling
          // over the target, press heavy for the shard dive.
          if (me.vy < 0 && canHeavy && dist <= 2.6 && Math.random() < 0.55) return IN_HEAVY;
          return dist > 1.8 ? dir : 0;
        }
        if (this.cipherRewriteArmed > 0 && canHeavy && dist >= 1.05 && dist <= 3.4) {
          this.cipherRewriteArmed = 0; this.cipherBlocks = 0;
          return IN_HEAVY;
        }
        // Reliable Rewrite Step: teleport behind a blocking, attacking or standing opponent at step range
        // (the sim cooldown caps how often it can fire, and Awakened opponents are never targeted).
        if (canHeavy && dist >= 1.05 && dist <= 3.4) {
          const opening = opp.state === 'block' ? 0.055 : opp.state === 'attack' ? 0.04 : opp.state === 'idle' || opp.state === 'hit' ? 0.018 : 0;
          if (opening > 0 && Math.random() < opening) return IN_HEAVY;
        }
        // Shard dive from mid range: jump in, then dive on the way down (air branch above).
        if (this.cipherJumpCd > 0) this.cipherJumpCd--;
        if (canHeavy && this.cipherJumpCd <= 0 && dist >= 2.3 && dist <= 5.0 && !oppDown) {
          if (Math.random() < 0.09) { this.cipherJumpCd = 55; return dir | IN_JUMP; }
        }
        const sign = dx >= 0 ? 1 : -1;
        const safeDash = Math.abs(me.x + sign * 3.8) < 9.6;
        if (dist > 3.4 && me.dashCd <= 0 && safeDash && (opp.state === 'idle' || opp.state === 'attack' || oppDown) && Math.random() < p.dash * 1.4) return dir | IN_DASH;
        if (dist > 1.5) return dir;
        if (Math.random() < p.aggro) {
          if (canHeavy && dist <= 2.9 && Math.random() < p.special * 0.6) return IN_HEAVY;
          return IN_LIGHT;
        }
        if (dist < 1.15 && Math.random() < 0.08) return back;
        return 0;
      }
      if (me.char === 2) {
        // BLASTFORGE AI: slam to control space (never spam patches), dash in after a knockdown,
        // and never dash when the burst would carry him into the arena wall.
        const oppDown = opp.state === 'ragdoll' || opp.state === 'getup';
        const sign = dx >= 0 ? 1 : -1;
        const safeDash = Math.abs(me.x + sign * 4.4) < 9.3;
        if (oppDown && dist > 2.2 && me.dashCd <= 0 && safeDash && Math.random() < 0.18) return dir | IN_DASH;
        const canSlam = me.patchTicks <= 24 && this.forgeHeavyCd <= 0;
        if (canSlam && dist >= 1.45 && dist <= 3.25 && Math.random() < p.special * 1.35) {
          this.forgeHeavyCd = 160;
          return IN_HEAVY;
        }
        if (dist > 3.0 && me.dashCd <= 0 && safeDash && (opp.state === 'idle' || opp.state === 'attack') && Math.random() < p.dash * 1.5) return dir | IN_DASH;
        if (dist <= 2.05 && Math.random() < p.aggro) return IN_LIGHT;
        if (dist < 1.2 && Math.random() < 0.08) return back;
        if (dist > pref + 0.1 && Math.random() < 0.7) return dir;
        return 0;
      }
      // Punish whiffs and hit opponents with fast follow-ups.
      if (dist > pref + 0.25) {
        if (dist > 3.2 && me.dashCd <= 0 && Math.random() < p.dash && (opp.state === 'idle' || opp.state === 'attack')) return dir | IN_DASH;
        return dir;
      }
      if (Math.random() < p.aggro) {
        if (me.buf & 0) return 0;
        if (me.char === 1) {
          if (dist <= 2.05) return Math.random() < 0.2 ? IN_HEAVY : IN_LIGHT;
          if (dist <= 3.6) return Math.random() < p.special * 1.8 ? IN_HEAVY : dir;
        } else {
          if (dist <= 2.05) return Math.random() < p.special * 0.45 ? IN_HEAVY : IN_LIGHT;
          if (dist <= 3.5) return Math.random() < p.special ? IN_HEAVY : dir;
        }
      }
      if (dist < 1.15 && Math.random() < 0.08) return back;
      if (dist > pref + 0.1 && Math.random() < 0.7) return dir;
      return 0;
    }
    return 0;
  }
}
