// The other half of Half Sword's sword. He carries a snapped blade; while he holds somebody else's power this grows
// out of the break, made of that power: fire, ice, blood, lightning, whatever it was.
import * as THREE from 'three';
import type { CharId } from './moves';
import { INK } from './vfx';

/** Where the sword sits in his fist, in the model's rest pose, relative to the right hand bone. */
const O = new THREE.Vector3(-0.1062, -0.0343, 0.0139), U = new THREE.Vector3(-0.9917, 0.0, -0.1289), L = new THREE.Vector3(-0.1289, 0.0297, 0.9912), N = new THREE.Vector3(0.0038, 0.9996, -0.0295);
const LEN = 1.3;
/** How each power looks as a blade: [solidity, flow speed, raggedness]. Keyed by fighter, so a new one without a blade does not compile. */
export const LOOK: Record<CharId, [number, number, number]> = {
  0: [0.75, 1.1, 0.8], 1: [0.15, 4, 0.5], 2: [0.3, 2.4, 1], 3: [0.95, 0.3, 0.15], 4: [0.95, 0.5, 0.35], 5: [0.1, 5, 0.6], 6: [0.1, 2.2, 0.3], 7: [0.95, 0.12, 0.1], 8: [0.8, 0.6, 0.45],
  9: [0.45, 0.8, 0.7], 10: [0.25, 3, 0.9], 11: [0.5, 1.8, 0.7], 12: [0.7, 0.4, 0.1], 13: [1, 0.15, 0], 14: [0.85, 1.4, 1], 15: [1, 0.08, 0.05], 16: [0.9, 0.35, 0.25], 17: [0.9, 0.6, 0.15],
  18: [0.2, 3.4, 0.2], 19: [1, 0.05, 0.02], 20: [1, 0.2, 0.3],
  21: [1, 0.3, 0.2], 22: [1, 0.25, 0.35], 23: [0.9, 2.2, 0.15], 32: [1.0, 0.55, 1.3], 33: [0.5, 0.5, 0.72], 34: [0.3, 1.1, 0.7], 35: [1.3, 0.55, 0.15], 36: [0.2, 1.2, 0.95], 37: [1.1, 0.9, 1.2], 24: [1.1, 0.4, 0.5], 25: [1, 0.2, 0.3], 26: [1, 0.3, 0.3], 27: [1, 0.25, 0.3], 28: [1.1, 0.5, 0.45], 29: [1, 0.5, 0.2], 30: [1.1, 0.3, 0.2], 31: [0.5, 0.3, 0.3],
};

const VERT = /* glsl */`varying vec2 vB; varying vec3 vN, vV; void main(){ vB = position.xy; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }`;
const FRAG = /* glsl */`
  uniform vec3 uC, uH, uLook; uniform float uT, uGrow, uHalo; varying vec2 vB; varying vec3 vN, vV;
  float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  void main(){
    float y = (vB.y - 0.44) / ${(LEN - 0.44).toFixed(3)}, t = uT * uLook.y, f = n(vec2(vB.x * 22.0, vB.y * 9.0 - t * 2.2)) * 0.62 + n(vec2(vB.x * 52.0, vB.y * 21.0 - t * 3.7)) * 0.38;
    if (y > uGrow * 1.04 - 0.06 * f) discard;
    float edge = smoothstep(0.018, 0.056, abs(vB.x)), tip = smoothstep(0.55, 1.0, y), lead = smoothstep(0.16, 0.0, uGrow - y) * step(uGrow, 0.995), rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
    if (uHalo > 0.5) { float a = (1.0 - smoothstep(0.03, 0.105, abs(vB.x) + f * 0.05 * uLook.z)) * (0.5 + 0.5 * f) * (1.0 - tip * 0.7) * (1.15 - uLook.x * 0.75); gl_FragColor = vec4(mix(uC, uH, f * 0.5) * 0.55, a * 0.5); return; }
    if (f + edge * 0.25 * uLook.z + tip * 0.3 * uLook.z > 1.18) discard;
    vec3 heart = mix(uH, uC, smoothstep(0.2, 0.75, f)), body = uC * (0.3 + 0.55 * f); vec3 c = mix(heart, body, uLook.x) + uH * (edge * 0.55 + rim * 0.35 + lead * 1.6) + uH * uLook.x * smoothstep(0.1, 0.0, abs(f - 0.52)) * 0.45;
    gl_FragColor = vec4(c, 1.0);
  }`;

export class HalfBlade {
  private root = new THREE.Group(); private u = { uC: { value: new THREE.Color() }, uH: { value: new THREE.Color() }, uLook: { value: new THREE.Vector3() }, uT: { value: 0 }, uGrow: { value: 0 } };
  private rig = new THREE.Group(); private grow = 0; private v = new THREE.Vector3();
  /** the power in it right now */
  from: CharId | null = null;
  constructor(model: THREE.Object3D) {
    let body = null as THREE.SkinnedMesh | null; model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !body) body = m; }); if (!body) return;
    const sk = (body as THREE.SkinnedMesh).skeleton, i = sk.bones.findIndex((b) => b.name === 'hand_r'); if (i < 0) return;
    const shape = (w: number, top: number, pts: [number, number][]) => { const s = new THREE.Shape(); s.moveTo(w, 0.5); s.lineTo(w * 0.94, top - 0.2); s.lineTo(0.012, top); s.lineTo(-0.008, top + 0.005); s.lineTo(-w * 0.94, top - 0.24); s.lineTo(-w, 0.62); for (const p of pts) s.lineTo(p[0], p[1]); s.closePath(); return s; };
    const steel = new THREE.ExtrudeGeometry(shape(0.056, LEN, [[-0.026, 0.48], [-0.012, 0.57], [0.006, 0.435], [0.024, 0.53], [0.034, 0.45]]), { depth: 0.004, bevelEnabled: true, bevelThickness: 0.007, bevelSize: -0.012, bevelOffset: 0.0, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -0.002);
    const mk = (halo: number) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.u, uHalo: { value: halo } }, side: THREE.DoubleSide, transparent: halo > 0, depthWrite: halo === 0, blending: halo ? THREE.AdditiveBlending : THREE.NormalBlending });
    const halo = mk(1); this.rig.add(new THREE.Mesh(steel, mk(0)));
    for (const r of [0, Math.PI / 2]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, LEN - 0.36, 1, 8).translate(0, 0.44 + (LEN - 0.44) / 2, 0), halo); m.rotation.y = r; this.rig.add(m); }
    this.rig.matrixAutoUpdate = false; this.rig.matrix.makeBasis(U, L, N).setPosition(this.v.setFromMatrixPosition(sk.boneInverses[i].clone().invert()).add(O));
    this.root.matrixAutoUpdate = false; this.root.matrix.copy(sk.boneInverses[i]); this.root.add(this.rig); this.root.visible = false; sk.bones[i].add(this.root);
  }
  /** Fill the blade with a power, or let it go out. */
  take(from: CharId | null) { if (from === this.from) return; if (from !== null) { this.grow = 0; this.u.uC.value.setRGB(...INK[from][0]); this.u.uH.value.setRGB(...INK[from][1]); this.u.uLook.value.set(...LOOK[from]); } this.from = from; }
  tick(dt: number) { const on = this.from !== null; this.grow = Math.max(0, Math.min(1, this.grow + dt * (on ? 3.2 : -6))); this.root.visible = this.grow > 0; if (!this.root.visible) return; this.u.uT.value += dt; this.u.uGrow.value = this.grow; }
  /** World position along the new half: 0 at the break, 1 at the tip. */
  at(k: number, out: THREE.Vector3) { return out.set(0, 0.5 + (LEN - 0.5) * k * this.grow, 0).applyMatrix4(this.rig.matrixWorld); }
}
