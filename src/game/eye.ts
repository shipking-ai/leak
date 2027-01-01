// First person: a real pair of eyes on a real neck. The camera sits where the eyes are, tips forward and down with the
// head, blinks when hit, and goes wherever the head goes: over, down and back up again.
import * as THREE from 'three';
import type { Fighter } from './fighter';

const UP = new THREE.Vector3(0, 1, 0);
/** from the top of the neck to the eyes, at scale 1: up, then forward */
const RISE = 0.125, FWD = 0.115;
/** Vertical view angle that keeps the sideways view close to what a person takes in, whatever the screen shape. */
export const eyeFov = (aspect: number) => Math.min(aspect < 0.92 ? 80 : 68, 2 * Math.atan(Math.tan(0.87) / aspect) * 57.3);

export class FirstPerson {
  /** 0 = third person, 1 = behind the eyes */
  k = 0;
  readonly at = new THREE.Vector3(); readonly dir = new THREE.Vector3(0, 0, 1);
  /** head tilt (radians) and how far the eyelids are shut */
  roll = 0; lid = 0; /** wide open: nobody blinks through their own finisher */ stare = false;
  private piv = new THREE.Vector3(); private h = new THREE.Vector3(); private u = new THREE.Vector3(); private s = new THREE.Vector3(); private q = new THREE.Quaternion(); private hq = new THREE.Quaternion();
  private who: Fighter | null = null; private loose = 0; private was = 0; private kick = 0; private kickV = 0; private tilt = 0;
  /** `yaw` and `pitch` are where the player looks; `go` is how much the body's own tumbling carries the head, 0..1. */
  step(f: Fighter | null, on: boolean, dt: number, yaw: number, pitch: number, go = 0, shut = 0): number {
    const k0 = this.k; this.k += (on ? 1 : -1) * dt / 0.22; this.k = Math.max(0, Math.min(1, this.k));
    if (this.who && this.who !== f) this.who.eyes = 0; const fresh = this.who !== f || k0 <= 0; this.who = f; if (!f) { this.lid = 0; return this.k = 0; }
    const s = f.scale, e = (r: number) => (fresh ? 1 : 1 - Math.exp(-dt * r)), cx = Math.cos(yaw), cz = Math.sin(yaw);
    // the neck: steady sideways, honest about every step, lean and landing
    f.joint('Head', this.h).sub(f.pos); this.h.y -= 0.03 * s; this.piv.lerp(this.h, e(go > 0.5 ? 26 : 18));
    this.loose += (go - this.loose) * e(go > this.loose ? 7 : 4.5); f.headTurn(this.hq); if (fresh) this.q.copy(this.hq); else this.q.slerp(this.hq, e(11));
    // a knock snaps the head aside and shuts the eyes for a moment
    if (f.jolt > this.was + 0.3) { this.kickV += (Math.random() < 0.5 ? -1 : 1) * Math.min(1, f.jolt) * 1.5; this.lid = Math.max(this.lid, Math.min(this.stare ? 0.25 : 0.85, f.jolt * 0.7)); } this.was = f.jolt;
    this.kickV += (-this.kick * 170 - this.kickV * 15) * Math.min(dt, 0.033); this.kick += this.kickV * Math.min(dt, 0.033); this.lid = Math.max(shut, this.lid - dt * 6);
    const side = -(f.speed.x * -cz + f.speed.z * cx); this.tilt += (Math.max(-1, Math.min(1, side / 9)) * 0.03 - this.tilt) * e(6);
    // looking down turns the head about the neck, so the eyes travel forward and past the chest
    // and chin to chest the eyes themselves roll further down, which is what brings your own body into view
    const look = pitch > 0 ? Math.min(1.46, pitch + 0.27 * pitch * pitch) : pitch, hp = pitch > 0 ? pitch * 0.52 : pitch * 0.85, c = Math.cos(hp), n = Math.sin(hp), up = (RISE * c - FWD * n) * s, fw = (FWD * c + RISE * n + 0.2 * Math.max(0, n)) * s, m = this.loose * this.loose * (3 - 2 * this.loose);
    const cp = Math.cos(look); this.dir.set(cx * cp, -Math.sin(look), cz * cp); this.at.set(cx * fw, up, cz * fw); this.u.copy(UP);
    if (m > 0.002) {
      this.h.set(0, RISE * s, FWD * s).applyQuaternion(this.q); this.at.lerp(this.h, m);
      this.h.set(0, -0.1, 1).normalize().applyQuaternion(this.q); this.dir.lerp(this.h, m); this.h.copy(UP).applyQuaternion(this.q); this.u.lerp(this.h, m);
      if (this.dir.lengthSq() < 0.05) this.dir.copy(this.h); this.dir.normalize(); if (Math.abs(this.dir.y) > 0.985) { this.dir.x += cx * 0.18; this.dir.z += cz * 0.18; this.dir.normalize(); }
    }
    this.at.add(this.piv).add(f.pos); this.at.y = Math.max(this.at.y, f.pos.y + 0.15);
    this.s.crossVectors(this.dir, UP).normalize(); this.h.crossVectors(this.s, this.dir); this.roll = (m > 0.002 ? -Math.atan2(this.u.dot(this.s), this.u.dot(this.h)) * m : 0) + this.kick * 0.9 + this.tilt;
    f.eyes = on && this.k > 0.45 ? 1 : 0; return this.k * this.k * (3 - 2 * this.k);
  }
}
