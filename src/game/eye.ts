// First person: where the eyes are, and how the camera slides in and out of them.
import * as THREE from 'three';
import type { Fighter } from './fighter';

const EYE = 1.6; // metres above the feet at scale 1
export class FirstPerson {
  /** 0 = third person, 1 = behind the eyes */
  k = 0; private off = new THREE.Vector3(); private h = new THREE.Vector3(); private who: Fighter | null = null;
  readonly at = new THREE.Vector3();
  /** Follow a fighter's head: steady at rest, moving with leans, landings and hits but never with a full spin. */
  step(f: Fighter | null, on: boolean, dt: number, fx: number, fz: number): number {
    this.k += (on ? 1 : -1) * dt / 0.22; this.k = Math.max(0, Math.min(1, this.k));
    if (this.who && this.who !== f) this.who.eyes = 0; this.who = f; if (!f) return this.k = 0;
    const s = f.scale, y = EYE * s; f.joint('Head', this.h).sub(f.pos); this.h.y += 0.1 * s - y; this.h.clampLength(0, 0.32).multiplyScalar(0.62);
    this.off.lerp(this.h, 1 - Math.exp(-dt * 16)); this.at.set(f.pos.x + this.off.x + fx * 0.07, f.pos.y + y + this.off.y, f.pos.z + this.off.z + fz * 0.07);
    f.eyes = on && this.k > 0.45 ? 1 : 0; return this.k * this.k * (3 - 2 * this.k);
  }
}
