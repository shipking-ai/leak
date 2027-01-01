// WOCKEE's moon: built in code, in two halves, because sooner or later he cuts it. The halves share one shader; each only
// draws its own side of the cut. Local +z faces the camera, and the cut runs across at a slant.
import * as THREE from 'three';

const N = new THREE.Vector3(-0.42, 0.9, 0).normalize();
export interface Sky { /** how visible */ fade: number; /** 0 a full moon, 1 an eclipse */ dark?: number; /** the line of the cut, 0 to 1 */ line?: number; /** how far apart the halves are, in radii */ gap?: number; /** how far each half has dropped, in radii */ fall?: [number, number]; /** how far each half has tipped over */ tip?: [number, number] }
export class BigMoon {
  readonly root = new THREE.Group(); private halves: THREE.Group[] = []; private u = { uT: { value: 0 }, uFade: { value: 1 }, uDark: { value: 0 }, uLine: { value: 0 }, uN: { value: N } }; private halo: THREE.Mesh;
  constructor(private ear: THREE.Vector3) {
    const ball = new THREE.SphereGeometry(1, 72, 48), face = new THREE.CircleGeometry(0.999, 72); face.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), N));
    const vs = 'varying vec3 vP, vN, vV; void main(){ vP = position; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -m.xyz; gl_Position = projectionMatrix * m; }';
    for (const s of [1, -1]) {
      const g = new THREE.Group(), side = { value: s }, skin = new THREE.ShaderMaterial({ uniforms: { ...this.u, uSide: side }, transparent: true, vertexShader: vs, fragmentShader: `uniform float uT, uFade, uDark, uLine, uSide; uniform vec3 uN; varying vec3 vP, vN, vV;
        float h(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float pits(vec3 p){ vec3 i = floor(p); float a = 0.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 c = i + vec3(float(x), float(y), float(z)); float r = 0.18 + 0.34 * h(c + 7.0), d = length(p - c - 0.5 - 0.35 * (vec3(h(c), h(c + 3.0), h(c + 5.0)) - 0.5)) / r; a += smoothstep(1.0, 0.72, d) * -0.5 + smoothstep(0.22, 0.0, abs(d - 1.0)) * 0.6; } return a; }
        void main(){ float d = dot(vP, uN); if (d * uSide < 0.0) discard; vec3 q = normalize(vP); q += 0.05 * (vec3(n(q * 9.0), n(q * 9.0 + 20.0), n(q * 9.0 + 40.0)) - 0.5); vec3 V = normalize(vV); float nv = clamp(dot(normalize(vN), V), 0.0, 1.0);
          float sea = smoothstep(0.42, 0.66, n(q * 2.1 + 4.0) * 0.65 + n(q * 5.0) * 0.35), pit = pits(q * 3.1) * 0.55 + pits(q * 7.3) * 0.3, gr = n(q * 24.0) * 0.5 + n(q * 60.0) * 0.5;
          float lit = clamp(dot(normalize(vN), normalize(vec3(-0.5, 0.55, 0.68))), 0.0, 1.0); vec3 c = mix(vec3(0.9, 0.8, 1.1), vec3(0.46, 0.34, 0.72), sea * 0.85) * (0.62 + 0.62 * pit + 0.42 * gr) * (0.2 + 1.05 * pow(lit, 0.8)) * 1.08;
          c = mix(c, vec3(0.004, 0.002, 0.008), uDark); float rim = pow(1.0 - nv, mix(3.5, 9.0, uDark)); c += mix(vec3(0.7, 0.34, 1.5) * 0.9, vec3(3.0, 1.9, 4.6) * 2.2, uDark) * rim;
          float al = clamp(vP.x * 0.5 + 0.5, 0.0, 1.0), ln = smoothstep(0.014, 0.0, abs(d)) * step(al, uLine) * step(0.001, uLine); c += vec3(5.0, 4.0, 7.0) * ln;
          gl_FragColor = vec4(c, uFade); }` });
      const cut = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, side: THREE.DoubleSide, vertexShader: vs, fragmentShader: 'uniform float uT, uFade; varying vec3 vP; void main(){ float r = length(vP), k = 0.5 + 0.5 * sin(r * 34.0 - uT * 2.0 + sin(atan(vP.z, vP.x) * 5.0) * 1.2); vec3 c = mix(vec3(2.6, 1.9, 3.8), vec3(0.45, 0.1, 1.15), smoothstep(0.0, 0.95, r)) * (0.75 + 0.35 * k) + vec3(3.0, 2.2, 4.0) * smoothstep(0.955, 1.0, r); gl_FragColor = vec4(c, uFade); }' });
      const disc = new THREE.Mesh(face, cut); g.add(new THREE.Mesh(ball, skin), disc); g.children.forEach((m) => (m.frustumCulled = false)); disc.name = 'cut'; this.halves.push(g); this.root.add(g);
    }
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 p; void main(){ p = uv * 7.0 - 3.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uT, uFade, uDark; varying vec2 p; void main(){ float r = length(p), a = atan(p.y, p.x), e = max(0.0, r - 0.97), s = 0.6 + 0.4 * sin(a * 9.0 + sin(a * 4.0 + uT * 0.3) * 2.0) * sin(a * 23.0 - uT * 0.2), g = exp(-e * 2.3) * 0.34, k = exp(-e * mix(2.6, 1.5, s)) * s * 1.5; vec3 c = vec3(0.5, 0.25, 1.1) * g + vec3(0.9, 0.55, 1.7) * k * uDark; c *= smoothstep(3.45, 2.2, r); gl_FragColor = vec4(c * uFade, 1.0); }' })); this.halo.position.z = -0.4; this.halo.frustumCulled = false; this.halo.renderOrder = -2; this.root.add(this.halo); this.root.visible = false;
  }
  hang(p: THREE.Vector3, R: number, t: number, o: Sky) {
    const r = this.root; r.visible = o.fade > 0.01; r.position.copy(p); r.scale.setScalar(R); r.lookAt(this.ear); this.u.uT.value = t; this.u.uFade.value = Math.min(1, o.fade); this.u.uDark.value = o.dark ?? 0; this.u.uLine.value = o.line ?? 0; const gap = o.gap ?? 0;
    this.halves.forEach((g, i) => { const s = i ? -1 : 1; g.position.copy(N).multiplyScalar(s * gap * 0.5); g.position.x += s * gap * 0.55; g.position.y -= o.fall?.[i] ?? 0; g.rotation.set(0, 0, (o.tip?.[i] ?? 0) * s); g.getObjectByName('cut')!.visible = gap > 0.002; }); (this.halo.material as THREE.ShaderMaterial).visible = gap < 0.3;
  }
  rest() { this.root.visible = false; }
}
