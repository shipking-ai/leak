// LEAK — free-roam plaza lobby: AI walkers, remote online players and emote timers.
// Pure logic (no DOM / three.js): main.ts feeds player state, characters.ts reads the actors.
import { type CharId, ownerOnly, ROSTER } from './game/moves';
import { clamp, mulberry32 } from './engine/math';

export type EmoteId = 'wave' | 'taunt' | 'sit' | 'cheer';
export const EMOTES: { id: EmoteId; label: string; dur: number }[] = [
  { id: 'wave', label: 'WAVE', dur: 2.4 },
  { id: 'taunt', label: 'TAUNT', dur: 2.2 },
  { id: 'sit', label: 'SIT', dur: 5.0 },
  { id: 'cheer', label: 'CHEER', dur: 2.8 },
];
export const EMOTE_DUR: Record<EmoteId, number> = { wave: 2.4, taunt: 2.2, sit: 5.0, cheer: 2.8 };
export function isEmote(v: unknown): v is EmoteId { return v === 'wave' || v === 'taunt' || v === 'sit' || v === 'cheer'; }

import { open, slide } from './game/cityMap';
export const ROAM = { minX: -20, maxX: 20, minZ: -17, maxZ: 17 };
/** How close another fighter must be before an attack (or confirm) starts a duel. */
export const CHALLENGE_RANGE = 2.9;
/** Extra distance an online challenge is allowed to cover (server-side lag tolerance). */
export const CHALLENGE_LAG = 0.7;
export const MAX_OTHERS = 5;

export interface RemoteActor {
  id: string; name: string; char: CharId; x: number; z: number; yaw: number;
  emote: EmoteId | null; emoteT: number; duel: boolean; look?: string;
}

export interface LobbyActor {
  id: string; name: string; char: CharId; side: 0 | 1; online: boolean; look?: string;
  x: number; z: number; yaw: number; speed: number;
  emote: EmoteId | null; emoteT: number;
  // smoothed pose the renderer reads (remote players interpolate toward server positions)
  dx: number; dz: number; dyaw: number; dspeed: number; dmoving: boolean;
  // AI brain
  tx: number; tz: number; wait: number; lookT: number; lookYaw: number; yawT: number;
  mode: 'walk' | 'idle' | 'look'; emoteCd: number; curious: boolean; cruise: number; vx: number; vz: number;
  // remote interpolation targets
  rx: number; rz: number; ryaw: number;
  /** somewhere it has been told to be, such as behind the ball */ job?: { x: number; z: number; v: number } | null;
  /** walking round something in the way: how long it has been held up, and which side it is trying */ held?: number; turn?: number; round?: number;
  /** a move being played once, newest number wins */ act?: { n: number; clip: string; t: number } | null;
}

export interface LobbyStepOpts {
  playerX: number; playerZ: number;
  avoid: { x: number; z: number; r: number } | null;
  frozenId: string | null;
}

const CALLSIGNS = ['NYX', 'VOLT', 'KESTREL', 'BRIM', 'MOTH', 'RUNE', 'SPARKS', 'DUSK', 'ONYX', 'PIXEL', 'TALON', 'WISP', 'ECHO', 'GALE', 'VEX', 'JINX', 'ASH', 'KITE'];
const SPAWNS: [number, number][] = [
  [-3.4, 6.8], [3.8, 5.4], [-6.4, 2.4], [5.8, 8.6], [-1.2, 2.6], [7.2, 3.4],
];

function wrapAngle(d: number): number {
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Lobby {
  actors: LobbyActor[] = [];
  private rng = mulberry32(0x1eaf11);
  private roster = 0;

  clear() { this.actors = []; }

  reset(meChar: CharId, minOthers: number) {
    this.actors = [];
    this.rng = mulberry32((Date.now() & 0x7fffffff) | 1);
    this.roster = 0;
    this.fill(minOthers, meChar);
  }

  private usedNames(): Set<string> {
    return new Set(this.actors.map((a) => a.name));
  }

  private makeName(): string {
    const used = this.usedNames();
    for (let i = 0; i < 40; i++) {
      const n = CALLSIGNS[Math.floor(this.rng() * CALLSIGNS.length)];
      if (!used.has(n)) return n;
    }
    return 'WALKER' + (this.actors.length + 1);
  }

  private makeAi(meChar: CharId): LobbyActor {
    // cycle through the full roster so every fighter type shows up, and alternate the mirror palettes
    // (Blastforge molten / ice-blue, Cipher green / magenta)
    const folk: CharId[] = ROSTER.filter((k) => !ownerOnly(k)), n = folk.length, me = Math.max(0, folk.indexOf(meChar)), order: CharId[] = folk.map((_, k) => folk[(me + n - 1 + k) % n]);
    const idx = this.roster++;
    const char = order[idx % n];
    const side: 0 | 1 = char >= 2 && Math.floor(idx / n) % 2 === 1 ? 1 : 0;
    const sp = SPAWNS[idx % SPAWNS.length];
    let x = clamp(sp[0] + (this.rng() - 0.5) * 1.6, ROAM.minX + 0.8, ROAM.maxX - 0.8);
    if (Math.hypot(x - 0, sp[1] - 10.6) < 2.6) x += x >= 0 ? 2.6 : -2.6;
    let z = clamp(sp[1] + (this.rng() - 0.5) * 1.2, ROAM.minZ + 0.8, ROAM.maxZ - 0.8);
    [x, z] = slide(x, z);
    const a: LobbyActor = {
      id: 'ai:' + idx, name: this.makeName(), char, side, online: false,
      x, z, yaw: Math.atan2(-x, 6 - z), speed: 0,
      emote: null, emoteT: 0,
      dx: x, dz: z, dyaw: Math.atan2(-x, 6 - z), dspeed: 0, dmoving: false,
      tx: x, tz: z, wait: 0.4 + this.rng() * 1.8, lookT: 0, lookYaw: 0, yawT: Math.atan2(-x, 6 - z),
      mode: this.rng() < 0.5 ? 'idle' : 'look', emoteCd: 2 + this.rng() * 6, curious: false,
      cruise: 1.7 + this.rng() * 1.2, vx: 0, vz: 0,
      rx: x, rz: z, ryaw: 0,
    };
    return a;
  }

  private fill(minOthers: number, meChar: CharId) {
    let ai = this.actors.filter((a) => !a.online).length;
    while (this.actors.length < minOthers && ai < MAX_OTHERS) {
      this.actors.push(this.makeAi(meChar));
      ai++;
    }
  }

  /**
   * Merge the latest server player list with the AI walkers. Remote players replace AI
   * walkers one-for-one (keeping the plaza at least minOthers deep), and AI fills in again
   * when someone leaves.
   */
  syncRemotes(remotes: RemoteActor[], minOthers: number, meChar: CharId, hideId: string | null) {
    const prevRemote = new Map<string, LobbyActor>();
    const ai: LobbyActor[] = [];
    for (const a of this.actors) {
      if (a.online) prevRemote.set(a.id, a); else ai.push(a);
    }
    const nextRemote: LobbyActor[] = [];
    for (const r of remotes) {
      if (r.duel || r.id === hideId) continue;
      if (nextRemote.length >= MAX_OTHERS) break;
      const id = 'r:' + r.id;
      const old = prevRemote.get(id);
      if (old) {
        old.name = r.name; old.char = r.char; old.look = r.look; old.rx = r.x; old.rz = r.z; old.ryaw = r.yaw;
        if (r.emote) { if (old.emote !== r.emote || r.emoteT < old.emoteT - 0.05) { old.emote = r.emote; old.emoteT = clamp(r.emoteT, 0, EMOTE_DUR[r.emote] - 0.05); } }
        nextRemote.push(old);
      } else {
        nextRemote.push({
          id, name: r.name, char: r.char, side: 0, online: true, look: r.look,
          x: r.x, z: r.z, yaw: r.yaw, speed: 0,
          emote: r.emote, emoteT: r.emoteT,
          dx: r.x, dz: r.z, dyaw: r.yaw, dspeed: 0, dmoving: false,
          tx: r.x, tz: r.z, wait: 0, lookT: 0, lookYaw: 0, yawT: r.yaw,
          mode: 'idle', emoteCd: 0, curious: false, cruise: 0, vx: 0, vz: 0,
          rx: r.x, rz: r.z, ryaw: r.yaw,
        });
      }
    }
    // drop AI walkers that are not needed any more; while a duel is running, keep everyone in place
    const hidden = hideId !== null;
    const want = Math.max(0, minOthers - nextRemote.length);
    if (!hidden) while (ai.length > want && ai.length > 0) ai.pop();
    this.actors = [...nextRemote, ...ai];
    if (!hidden) this.fill(minOthers, meChar);
  }

  /** Nearest other fighter within range (AI or online, hidden duel opponents excluded). */
  nearest(x: number, z: number, range: number, excludeId?: string | null): { actor: LobbyActor; dist: number } | null {
    let best: LobbyActor | null = null; let bd = range;
    for (const a of this.actors) {
      if (a.id === excludeId) continue;
      const d = Math.hypot(a.dx - x, a.dz - z);
      if (d <= bd) { bd = d; best = a; }
    }
    return best ? { actor: best, dist: bd } : null;
  }

  actor(id: string): LobbyActor | null { return this.actors.find((a) => a.id === id) ?? null; }

  /** Called after a duel ends so the opponent goes back to walking and shows a reaction. */
  finishDuel(id: string | null, reaction: EmoteId | null) {
    const a = id ? this.actor(id) : null;
    if (!a) return;
    a.wait = 1.2 + this.rng() * 1.2; a.mode = 'idle'; a.vx = 0; a.vz = 0; a.speed = 0;
    if (reaction) { a.emote = reaction; a.emoteT = 0; a.emoteCd = 7 + this.rng() * 6; }
  }

  private aiEmote(a: LobbyActor) {
    const r = this.rng();
    const id: EmoteId = r < 0.4 ? 'wave' : r < 0.72 ? 'taunt' : r < 0.88 ? 'cheer' : 'sit';
    a.emote = id; a.emoteT = 0; a.emoteCd = 7 + this.rng() * 9;
    a.mode = 'idle'; a.vx = 0; a.vz = 0; a.speed = 0; a.wait = 1.2;
  }

  private pickTarget(a: LobbyActor, o: LobbyStepOpts) {
    let bx = a.x, bz = a.z, bestScore = -1e9;
    for (let i = 0; i < 7; i++) {
      const t = this.rng() * 6.283, far = 3 + this.rng() * 15, x = a.x + Math.cos(t) * far, z = a.z + Math.sin(t) * far;
      if (!open(a.x, a.z, x, z)) continue;
      const dSelf = Math.hypot(x - a.x, z - a.z);
      const dPlayer = Math.hypot(x - o.playerX, z - o.playerZ);
      const dAvoid = o.avoid ? Math.hypot(x - o.avoid.x, z - o.avoid.z) - o.avoid.r : 9;
      let score = Math.min(dSelf, 14) * 0.4 - Math.max(0, dPlayer - 16) * 0.35;
      if (dSelf < 2.5) score -= 6;
      if (dPlayer < 2.2) score -= 8;
      if (dAvoid < 1.6) score -= 12;
      score += this.rng() * 2;
      if (score > bestScore) { bestScore = score; bx = x; bz = z; }
    }
    a.tx = bx; a.tz = bz; a.mode = 'walk'; a.cruise = 1.6 + this.rng() * 1.35;
  }

  /** Bystanders step back to the edge of the court when a duel starts, out of the camera's way. */
  clearCourt(except: string | null) {
    for (const a of this.actors) { if (a.online || a.id === except) continue; const d = Math.hypot(a.x, a.z); if (d >= 10.6) continue; const t = d > 0.1 ? Math.atan2(a.z, a.x) : this.rng() * 6.28; [a.x, a.z] = slide(Math.cos(t) * 11, Math.sin(t) * 11); a.dx = a.x; a.dz = a.z; a.yaw = a.yawT = Math.atan2(-a.x, -a.z); a.mode = 'idle'; a.wait = 3 + this.rng() * 6; a.vx = a.vz = 0; }
  }

  step(dt: number, o: LobbyStepOpts) {
    const step = Math.min(0.05, Math.max(0, dt));
    for (const a of this.actors) {
      if (a.online) {
        // interpolate remote players toward the latest server positions
        const k = 1 - Math.exp(-step * 9);
        const ox = a.dx, oz = a.dz;
        a.dx += (a.rx - a.dx) * k; a.dz += (a.rz - a.dz) * k;
        const dy = wrapAngle(a.ryaw - a.dyaw);
        a.dyaw = wrapAngle(a.dyaw + dy * (1 - Math.exp(-step * 10)));
        a.dspeed = step > 0 ? Math.hypot(a.dx - ox, a.dz - oz) / step : 0;
        a.dmoving = a.dspeed > 0.35;
        if (a.emote) { a.emoteT += step; if (a.emoteT >= EMOTE_DUR[a.emote]) { a.emote = null; a.emoteT = 0; } }
        continue;
      }
      if (o.frozenId === a.id) {
        // challenged walker: hidden behind the fight rig, keep its feet planted
        a.vx = 0; a.vz = 0; a.speed = 0; a.dspeed = 0; a.dmoving = false;
        continue;
      }
      a.emoteCd = Math.max(0, a.emoteCd - step); if (a.act && (a.act.t -= step) <= 0) a.act = null;
      if (a.job) {
        const jx = a.job.x - a.x, jz = a.job.z - a.z, jd = Math.hypot(jx, jz), v = a.act ? 0 : Math.min(a.job.v, jd * 6), k = 1 - Math.exp(-step * 8); a.emote = null; a.mode = 'idle'; a.wait = 0.5;
        let ux = jd > 0.02 ? jx / jd : 0, uz = jd > 0.02 ? jz / jd : 0; if ((a.round ?? 0) > 0) { a.round! -= step; const c = Math.cos(1.75), q = Math.sin(1.75) * (a.turn ?? 1); [ux, uz] = [ux * c - uz * q, ux * q + uz * c]; }
        a.vx += (ux * v - a.vx) * k; a.vz += (uz * v - a.vz) * k; const x0 = a.x, z0 = a.z; [a.x, a.z] = slide(a.x + a.vx * step, a.z + a.vz * step); a.speed = Math.hypot(a.vx, a.vz);
        const won = (x0 - a.job.x) * (x0 - a.job.x) + (z0 - a.job.z) * (z0 - a.job.z) - (a.x - a.job.x) * (a.x - a.job.x) - (a.z - a.job.z) * (a.z - a.job.z); // is it actually getting any closer?
        if (v > 1 && (a.round ?? 0) <= 0) { a.held = won < jd * v * step * 0.5 ? (a.held ?? 0) + step : Math.max(0, (a.held ?? 0) - step * 2); if (a.held > 0.35) { a.held = 0; a.turn = this.rng() < 0.5 ? 1 : -1; a.round = 0.35 + this.rng() * 0.75; } } if (a.speed > 0.5) a.yawT = Math.atan2(a.vx, a.vz);
      } else if (a.emote) {
        a.emoteT += step;
        a.vx *= Math.exp(-step * 10); a.vz *= Math.exp(-step * 10);
        [a.x, a.z] = slide(a.x + a.vx * step, a.z + a.vz * step);
        if (a.emoteT >= EMOTE_DUR[a.emote]) {
          a.emote = null; a.emoteT = 0; a.wait = 0.6 + this.rng() * 1.6;
          a.mode = this.rng() < 0.5 ? 'look' : 'idle'; a.lookT = 0.3 + this.rng();
        }
      } else {
        const px = o.playerX, pz = o.playerZ;
        const dpx = px - a.x, dpz = pz - a.z, dp = Math.hypot(dpx, dpz);
        if (a.mode === 'walk') {
          const tdx = a.tx - a.x, tdz = a.tz - a.z, td = Math.hypot(tdx, tdz);
          let ax = 0, az = 0;
          if (o.avoid) {
            const vx = a.x - o.avoid.x, vz = a.z - o.avoid.z, vd = Math.hypot(vx, vz) || 0.001;
            if (vd < o.avoid.r + 1.1) {
              const push = (o.avoid.r + 1.3 - vd) * 2.4;
              ax += (vx / vd) * push; az += (vz / vd) * push;
              if (vd < o.avoid.r + 0.4) {
                a.tx = clamp(o.avoid.x + (vx / vd) * (o.avoid.r + 2.2), ROAM.minX + 1, ROAM.maxX - 1);
                a.tz = clamp(o.avoid.z + (vz / vd) * (o.avoid.r + 2.2), ROAM.minZ + 0.8, ROAM.maxZ - 0.8);
              }
            }
          }
          for (const b of this.actors) {
            if (b === a || (b.online ? false : o.frozenId === b.id)) continue;
            const sx = a.x - b.dx, sz = a.z - b.dz, sd = Math.hypot(sx, sz);
            if (sd > 0.001 && sd < 1.2) { ax += (sx / sd) * (1.2 - sd) * 2.6; az += (sz / sd) * (1.2 - sd) * 2.6; }
          }
          if (dp > 0.001 && dp < 1.3) { ax += (-dpx / dp) * (1.3 - dp) * 2.0; az += (-dpz / dp) * (1.3 - dp) * 2.0; }
          let mx = (td > 0.01 ? (tdx / td) * a.cruise : 0) + ax;
          let mz = (td > 0.01 ? (tdz / td) * a.cruise : 0) + az;
          const ml = Math.hypot(mx, mz), cap = a.cruise * 1.3;
          if (ml > cap) { mx *= cap / ml; mz *= cap / ml; }
          const k = 1 - Math.exp(-step * 5);
          a.vx += (mx - a.vx) * k; a.vz += (mz - a.vz) * k;
          [a.x, a.z] = slide(a.x + a.vx * step, a.z + a.vz * step);
          a.speed = Math.hypot(a.vx, a.vz);
          if (a.speed > 0.25) a.yawT = Math.atan2(a.vx, a.vz);
          if (td < 0.5) {
            a.mode = this.rng() < 0.55 ? 'look' : 'idle';
            a.wait = 0.9 + this.rng() * 2.4; a.lookT = 0.25 + this.rng() * 0.7; a.lookYaw = a.yaw;
            a.vx = 0; a.vz = 0; a.speed = 0;
            if (a.emoteCd <= 0 && this.rng() < 0.3) this.aiEmote(a);
          }
        } else {
          // idle / look around
          a.vx *= Math.exp(-step * 9); a.vz *= Math.exp(-step * 9);
          [a.x, a.z] = slide(a.x + a.vx * step, a.z + a.vz * step);
          a.speed = Math.hypot(a.vx, a.vz);
          a.wait -= step; a.lookT -= step;
          if (dp < 2.7 && !o.avoid) {
            // notice someone walking up: turn and face them
            a.yawT = Math.atan2(dpx, dpz); a.curious = true;
            if (dp < 1.7) a.wait = Math.max(a.wait, 0.8);
          } else if (a.mode === 'look') {
            a.curious = false;
            if (a.lookT <= 0) { a.lookT = 0.9 + this.rng() * 1.9; a.lookYaw = wrapAngle(a.yaw + (this.rng() - 0.5) * 2.6); }
            a.yawT = a.lookYaw;
          }
          if (a.wait <= 0 && dp >= 2.3) {
            if (a.emoteCd <= 0 && this.rng() < 0.2) this.aiEmote(a);
            else this.pickTarget(a, o);
          }
        }
      }
      // smooth turn + publish display pose
      const dy = wrapAngle(a.yawT - a.yaw);
      a.yaw = wrapAngle(a.yaw + dy * (1 - Math.exp(-step * 6)));
      a.dx = a.x; a.dz = a.z; a.dyaw = a.yaw; a.dspeed = a.speed; a.dmoving = a.speed > 0.35;
    }
  }
}
