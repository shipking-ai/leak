// Procedural arenas: bright daytime city plaza (default) and the storm rooftop (second arena).
// Everything here is built from code each frame.
import { RenderAPI } from '../engine/renderApi';
import { Vec3 } from '../engine/math';
import { buildPlaza } from './plaza';

export { smashProps, stepArena, resetArena, arenaPropsAlive } from './plaza';

const concreteDark: Vec3 = [0.075, 0.10, 0.16];
const concreteMid: Vec3 = [0.12, 0.16, 0.24];
const metal: Vec3 = [0.10, 0.13, 0.19];
const metalDark: Vec3 = [0.035, 0.045, 0.065];

export interface ArenaAnimate { time: number; lightning: number; variant?: 'plaza' | 'roof'; }

export function buildArena(r: RenderAPI, a: ArenaAnimate) {
  if (a.variant === 'roof') buildRoof(r, a);
  else buildPlaza(r, a);
}

function buildRoof(r: RenderAPI, a: ArenaAnimate) {
  const t = a.time;
  // ---------- Rooftop structure ----------
  // Rooftop slab thickness below the reflective plane
  r.cube([0, -0.54, -2.8], [27, 0.94, 12.5], { color: [0.010, 0.014, 0.026], gloss: 0.15, rim: 0.2 });

  // Back parapet wall with pillars and orange strip
  r.cube([0, 0.27, -4.9], [23.6, 0.54, 0.34], { color: concreteDark, gloss: 0.4 });
  r.cube([0, 0.30, -4.70], [23.62, 0.07, 0.03], { color: [0.75, 0.32, 0.08], matId: 1, intensity: 0.22, emissive: [1.0, 0.42, 0.08], rim: 0.5 });
  r.cube([0, 0.585, -4.9], [24.0, 0.10, 0.50], { color: concreteMid, gloss: 0.55 });
  for (let i = 0; i < 9; i++) {
    const x = -11.6 + i * 2.9;
    r.cube([x, 0.46, -4.82], [0.46, 0.92, 0.50], { color: [0.10, 0.135, 0.20], gloss: 0.5 });
    r.cube([x, 0.95, -4.82], [0.54, 0.07, 0.58], { color: concreteMid, gloss: 0.6 });
    r.sphere([x, 0.995, -4.55], 0.09, { color: [0.9, 0.25, 0.12], matId: 1, intensity: 0.9 + 0.4 * Math.sin(t * 2.2 + i) });
    // hazard tile on wall
    r.cube([x + 1.45, 0.30, -4.71], [0.55, 0.17, 0.025], { color: [0.55, 0.42, 0.08], gloss: 0.4, rot: [0, 0, 0.0] });
  }
  // Side rails, kept short so the camera has a clean view
  for (const side of [-1, 1]) {
    r.cube([side * 12.2, 0.26, -2.4], [0.32, 0.52, 5.2], { color: concreteDark, gloss: 0.35 });
    r.cube([side * 12.2, 0.56, -2.4], [0.48, 0.09, 5.4], { color: concreteMid, gloss: 0.55 });
    r.cube([side * 12.02, 0.30, -2.4], [0.03, 0.04, 5.1], { color: [1.0, 0.45, 0.1], matId: 1, intensity: 0.7 });
    for (const z of [-4.6, -2.4, -0.2]) {
      r.cube([side * 12.2, 0.58, z], [0.52, 0.88, 0.5], { color: [0.10, 0.135, 0.20], gloss: 0.5 });
    }
  }

  // ---------- AC units ----------
  const units: { x: number; z: number; w: number; h: number; d: number; led: Vec3; fan: boolean }[] = [
    { x: -8.4, z: -3.35, w: 2.1, h: 1.32, d: 1.25, led: [0.2, 1.6, 2.6], fan: true },
    { x: 8.6, z: -3.4, w: 1.9, h: 1.18, d: 1.25, led: [2.6, 0.5, 0.3], fan: true },
    { x: -4.6, z: -3.85, w: 1.35, h: 0.82, d: 0.9, led: [0.2, 1.6, 2.6], fan: false },
    { x: 4.8, z: -3.9, w: 1.4, h: 0.86, d: 0.9, led: [1.8, 0.4, 2.2], fan: false },
    { x: 11.1, z: -1.6, w: 1.5, h: 1.55, d: 1.4, led: [1.6, 1.1, 0.2], fan: true },
    { x: -11.0, z: -1.2, w: 1.5, h: 1.45, d: 1.3, led: [0.2, 1.5, 2.4], fan: true },
  ];
  for (const u of units) {
    const y = u.h / 2 + 0.04;
    r.cube([u.x, y, u.z], [u.w, u.h, u.d], { color: [0.105, 0.14, 0.20], gloss: 0.55, rim: 1.0 });
    r.cube([u.x, u.h + 0.07, u.z], [u.w + 0.08, 0.07, u.d + 0.08], { color: [0.16, 0.20, 0.27], gloss: 0.65 });
    // base skid
    r.cube([u.x, 0.06, u.z], [u.w + 0.14, 0.12, u.d + 0.12], { color: metalDark, gloss: 0.4 });
    // front louvers (facing camera +z)
    for (let i = 0; i < 5; i++) {
      const ly = 0.24 + i * (u.h - 0.4) / 5;
      r.cube([u.x, ly, u.z + u.d / 2 + 0.015], [u.w * 0.82, 0.055, 0.035], { color: [0.018, 0.026, 0.04], gloss: 0.25 });
    }
    // side vents
    for (let i = 0; i < 4; i++) {
      r.cube([u.x + u.w / 2 + 0.012, 0.26 + i * (u.h - 0.36) / 4, u.z], [0.028, 0.05, u.d * 0.66], { color: metalDark, gloss: 0.3 });
    }
    // panel seams and rivets (texture-free hard-surface detail)
    r.cube([u.x, u.h * 0.5, u.z + u.d / 2 + 0.012], [0.03, u.h * 0.86, 0.02], { color: [0.035, 0.045, 0.065], gloss: 0.45 });
    for (let k = 0; k < 6; k++) {
      const rx = u.x - u.w * 0.44 + k * (u.w * 0.88 / 5);
      r.sphere([rx, u.h - 0.06, u.z + u.d / 2 + 0.012], 0.028, { color: [0.17, 0.20, 0.26], gloss: 0.8 });
      r.sphere([rx, 0.12, u.z + u.d / 2 + 0.012], 0.028, { color: [0.17, 0.20, 0.26], gloss: 0.8 });
    }
    // top fan guard
    if (u.fan) {
      r.cube([u.x, u.h + 0.115, u.z], [u.w * 0.62, 0.03, u.d * 0.62], { color: [0.03, 0.04, 0.06], gloss: 0.3 });
      const ang = t * (u.x > 0 ? 5.5 : 4.2) + u.x;
      for (let b = 0; b < 2; b++) {
        const aa = ang + b * Math.PI / 2;
        r.cube([u.x, u.h + 0.15, u.z], [u.w * 0.5, 0.025, 0.09], { color: [0.20, 0.25, 0.32], gloss: 0.6, rot: [0, aa, 0] });
      }
      r.sphere([u.x, u.h + 0.16, u.z], 0.16, { color: [0.3, 0.36, 0.44], gloss: 0.7 });
    }
    // status LED
    const blink = 0.65 + 0.35 * Math.sin(t * 3.0 + u.x * 1.7);
    r.sphere([u.x - u.w * 0.32, u.h * 0.66, u.z + u.d / 2 + 0.02], 0.065, { color: u.led, matId: 1, intensity: 2.4 * blink });
    // conduit pipes to the floor
    r.capsule([u.x + u.w * 0.36, 0.06, u.z - u.d * 0.2], [u.x + u.w * 0.36, u.h + 0.08, u.z - u.d * 0.2], 0.045, { color: [0.07, 0.09, 0.12], gloss: 0.5 });
    r.capsule([u.x + u.w * 0.42, 0.06, u.z - u.d * 0.2], [u.x + u.w * 0.42, u.h * 0.8, u.z - u.d * 0.2], 0.032, { color: [0.12, 0.08, 0.07], gloss: 0.5 });
  }

  // Low vent pipe runs and a roof hatch for scale
  r.capsule([-11.2, 0.12, -4.1], [-6.2, 0.12, -4.1], 0.07, { color: [0.08, 0.10, 0.14], gloss: 0.5 });
  r.capsule([6.4, 0.12, -4.15], [11.4, 0.12, -4.15], 0.07, { color: [0.08, 0.10, 0.14], gloss: 0.5 });
  r.cube([-1.0, 0.05, -4.15], [1.25, 0.10, 1.0], { color: [0.10, 0.13, 0.19], gloss: 0.45 });
  r.cube([-1.0, 0.115, -4.15], [1.1, 0.04, 0.86], { color: [0.16, 0.20, 0.28], gloss: 0.6 });

  // ---------- Rooftop detail: railing, vents, cable trays, skylight, cabinet, antenna ----------
  for (let i = 0; i < 13; i++) {
    const x = -11.4 + i * 1.9;
    r.capsule([x, 0.62, -4.66], [x, 1.12, -4.66], 0.028, { color: [0.09, 0.11, 0.15], gloss: 0.65 });
  }
  r.capsule([-11.4, 1.12, -4.66], [11.4, 1.12, -4.66], 0.034, { color: [0.11, 0.135, 0.18], gloss: 0.7 });
  r.capsule([-11.4, 0.86, -4.66], [11.4, 0.86, -4.66], 0.022, { color: [0.085, 0.105, 0.145], gloss: 0.65 });
  // vent stacks
  for (const [vx, vz, vh] of [[-6.9, -3.0, 0.75], [6.8, -2.9, 0.62], [2.1, -4.0, 0.5], [-2.6, -4.05, 0.42]] as [number, number, number][]) {
    r.capsule([vx, 0.02, vz], [vx, vh, vz], 0.15, { color: [0.085, 0.11, 0.155], gloss: 0.6 });
    r.cone([vx, vh + 0.06, vz], [vx, vh + 0.34, vz], 0.30, { color: [0.12, 0.15, 0.21], gloss: 0.7 });
    r.sphere([vx, vh + 0.04, vz], [0.36, 0.06, 0.36], { color: [0.05, 0.065, 0.09], gloss: 0.5 });
  }
  // cable trays along the parapet base
  for (const side of [-1, 1]) {
    const x0 = side * 3.0, x1 = side * 11.6;
    r.cube([(x0 + x1) / 2, 0.44, -4.70], [Math.abs(x1 - x0), 0.05, 0.26], { color: [0.075, 0.095, 0.13], gloss: 0.55, rim: 0.9 });
    for (let i = 0; i < 4; i++) {
      r.capsule([x0, 0.39 + i * 0.035, -4.86], [x1, 0.39 + i * 0.035, -4.86], 0.028, { color: i % 2 ? [0.035, 0.04, 0.06] : [0.09, 0.07, 0.06], gloss: 0.45 });
    }
    for (let i = 0; i < 5; i++) {
      const bx = x0 + side * (0.6 + i * 1.7);
      r.cube([bx, 0.36, -4.74], [0.06, 0.28, 0.34], { color: metalDark, gloss: 0.5 });
    }
  }
  // skylight glass box glowing softly from below
  r.cube([-8.6, 0.16, -1.9], [2.3, 0.30, 1.35], { color: [0.06, 0.085, 0.13], gloss: 0.6 });
  r.cube([-8.6, 0.315, -1.9], [2.05, 0.03, 1.12], { color: [0.9, 0.62, 0.36], matId: 1, intensity: 0.20 + 0.03 * Math.sin(t * 1.4) });
  for (let i = 0; i < 4; i++) {
    r.cube([-9.45 + i * 0.57, 0.34, -1.9], [0.05, 0.04, 1.16], { color: [0.12, 0.15, 0.20], gloss: 0.7 });
  }
  // electrical cabinet with panel line and rivets
  r.cube([8.9, 0.62, -2.15], [1.15, 1.18, 0.62], { color: [0.095, 0.12, 0.17], gloss: 0.6, rim: 1.0 });
  r.cube([8.9, 1.235, -2.15], [1.22, 0.06, 0.70], { color: [0.14, 0.17, 0.23], gloss: 0.68 });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    r.sphere([8.9 + sx * 0.48, 0.62 + sy * 0.48, -1.83], 0.045, { color: [0.2, 0.24, 0.3], gloss: 0.8 });
  }
  r.cube([8.9, 0.62, -1.835], [0.03, 0.98, 0.02], { color: [0.03, 0.04, 0.06], gloss: 0.4 });
  r.cube([9.3, 0.78, -1.83], [0.10, 0.10, 0.03], { color: [1.6, 0.5, 0.2], matId: 1, intensity: 1.3 + 0.5 * Math.sin(t * 2.2) });
  // antenna mast with guy wires
  const mastX = -11.9, mastZ = -4.2;
  r.capsule([mastX, 0.5, mastZ], [mastX, 6.2, mastZ], 0.06, { color: [0.08, 0.10, 0.14], gloss: 0.6 });
  for (let i = 0; i < 3; i++) {
    const ay = 4.2 + i * 0.72;
    r.cube([mastX, ay, mastZ], [0.85 - i * 0.18, 0.04, 0.04], { color: [0.10, 0.13, 0.18], gloss: 0.65 });
    r.cube([mastX, ay, mastZ], [0.04, 0.04, 0.85 - i * 0.18], { color: [0.10, 0.13, 0.18], gloss: 0.65 });
  }
  r.sphere([mastX, 6.24, mastZ], 0.075, { color: [2.2, 0.2, 0.14], matId: 1, intensity: 1.5 + 0.8 * Math.sin(t * 2.0) });
  r.capsule([mastX, 5.6, mastZ], [mastX + 0.9, 0.6, mastZ + 0.2], 0.014, { color: [0.12, 0.14, 0.18], gloss: 0.5 });
  r.capsule([mastX, 5.6, mastZ], [mastX - 0.3, 0.6, mastZ + 1.3], 0.014, { color: [0.12, 0.14, 0.18], gloss: 0.5 });

  // ---------- Distant city skyline ----------
  // Deterministic tower generator
  let seed = 9917;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const towers: { x: number; z: number; w: number; h: number; d: number; tone: number; lit: number; cols: number; rows: number; style: number }[] = [];
  // Flanking towers framing the rooftop
  // The LEAK sign tower anchors the centre of the skyline.
  towers.push({ x: 0, z: -22.5, w: 13.5, h: 12.1, d: 6.0, tone: 0.38, lit: 0.32, cols: 24, rows: 16, style: 0 });
  towers.push({ x: -19.0, z: -27.0, w: 7.6, h: 20.5, d: 7.0, tone: 0.3, lit: 0.38, cols: 13, rows: 29, style: 1 });
  towers.push({ x: 19.6, z: -28.5, w: 7.2, h: 19.0, d: 7.0, tone: 0.42, lit: 0.34, cols: 12, rows: 27, style: 2 });
  towers.push({ x: -28.5, z: -24.0, w: 6.2, h: 17, d: 6.0, tone: 0.22, lit: 0.3, cols: 10, rows: 24, style: 2 });
  towers.push({ x: 29.0, z: -25.0, w: 6.4, h: 18, d: 6.0, tone: 0.26, lit: 0.34, cols: 10, rows: 25, style: 1 });
  // Mid-distance wall of towers, dipping low behind the LEAK sign to open a storm-sky window
  for (let i = 0; i < 16; i++) {
    const x = (rnd() * 2 - 1) * 40;
    const z = -38 - rnd() * 16;
    const w = 3.3 + rnd() * 2.1;
    const d = 4.0 + rnd() * 3.0;
    const side = Math.min(1, Math.abs(x) / 16);
    const h = 10.6 + rnd() * 3.0 + side * 4.2;
    towers.push({ x, z, w, h, d, tone: rnd(), lit: 0.18 + rnd() * 0.23, cols: Math.max(6, Math.round(w * 1.85)), rows: Math.max(14, Math.round(h * 1.5)), style: Math.floor(rnd() * 3) });
  }
  // Far haze layer
  for (let i = 0; i < 24; i++) {
    const x = (rnd() * 2 - 1) * 60;
    const z = -58 - rnd() * 28;
    const w = 4.2 + rnd() * 3.4;
    const d = 5.0 + rnd() * 3.0;
    const side = Math.min(1, Math.abs(x) / 20);
    const h = 15.6 + rnd() * 5.6 + side * 8.5;
    towers.push({ x, z, w, h, d, tone: rnd(), lit: 0.16 + rnd() * 0.2, cols: Math.max(6, Math.round(w * 1.45)), rows: Math.max(16, Math.round(h * 1.22)), style: Math.floor(rnd() * 3) });
  }
  // Deep background layer for skyline depth
  for (let i = 0; i < 14; i++) {
    const x = (rnd() * 2 - 1) * 85;
    const z = -92 - rnd() * 22;
    const w = 6.0 + rnd() * 5.0;
    const d = 6.0 + rnd() * 4.0;
    const side = Math.min(1, Math.abs(x) / 28);
    const h = 22 + rnd() * 10 + side * 12;
    towers.push({ x, z, w, h, d, tone: 0.1 + rnd() * 0.25, lit: 0.12 + rnd() * 0.16, cols: Math.max(6, Math.round(w * 1.1)), rows: Math.max(16, Math.round(h * 0.95)), style: 0 });
  }
  for (const tw of towers) {
    const baseR = 0.024 + tw.tone * 0.030;
    const facade: Vec3 = [baseR * 0.78, baseR * 1.08, baseR * 1.9];
    const baseY = -6;
    const topY = tw.h + baseY;
    const depthFade = Math.max(0.5, Math.min(1.05, 1.12 - (Math.abs(tw.z) - 28) / 90));
    r.cube([tw.x, tw.h / 2 + baseY, tw.z], [tw.w, tw.h, tw.d], {
      color: facade, emissive: [1.0, 0.86, 0.74], matId: 3, seed: tw.x * 3.7 + tw.z * 1.9,
      grid: [tw.cols, tw.rows, tw.lit, (1.65 + tw.tone * 0.95) * depthFade],
    });
    // rooftop step/crown and antenna on some towers
    if (tw.style !== 0 && tw.z > -44) {
      const cw = tw.w * 0.55, ch = 1.1 + tw.tone * 1.6;
      r.cube([tw.x, topY + ch / 2, tw.z], [cw, ch, tw.d * 0.55], { color: facade, gloss: 0.2, rim: 0.7 });
      r.capsule([tw.x, topY + ch, tw.z], [tw.x, topY + ch + 2.0 + tw.tone * 2.5, tw.z], 0.09, { color: metalDark, gloss: 0.4 });
      const b = 0.6 + 0.4 * Math.sin(t * 2.0 + tw.x);
      r.sphere([tw.x, topY + ch + 2.0 + tw.tone * 2.5, tw.z], 0.24, { color: [1.6, 0.16, 0.12], matId: 1, intensity: 1.8 * b });
    }
    if (tw.style === 1) {
      // vertical neon accent strip on a corner
      const cx = tw.x + tw.w / 2 - 0.2;
      const col: Vec3 = tw.tone > 0.5 ? [3.6, 0.45, 1.8] : [0.32, 2.3, 3.4];
      r.cube([cx, topY - tw.h * 0.34, tw.z + tw.d / 2 + 0.04], [0.16, tw.h * 0.44, 0.06], { color: col, matId: 1, intensity: 0.85 });
    } else if (tw.style === 2 && tw.z > -42) {
      // glowing roof edge band
      const col: Vec3 = tw.tone > 0.45 ? [0.3, 2.0, 3.2] : [3.2, 0.4, 1.7];
      r.cube([tw.x, topY - 0.25, tw.z + tw.d / 2 + 0.05], [tw.w * 0.8, 0.13, 0.08], { color: col, matId: 1, intensity: 0.7 });
    }
  }

  // Street canyon glow behind the parapet: orange sodium haze strips
  r.cube([0, -1.4, -14.0], [64, 0.24, 0.3], { color: [2.6, 0.92, 0.22], matId: 1, intensity: 0.7 + a.lightning * 0.15 });
  r.cube([-13.5, -0.8, -11.5], [0.28, 0.2, 6], { color: [2.4, 0.85, 0.2], matId: 1, intensity: 0.55 });
  r.cube([14.2, -0.8, -11.5], [0.28, 0.2, 6], { color: [2.4, 0.85, 0.2], matId: 1, intensity: 0.55 });

  // ---------- Big neon "LEAK" rooftop sign ----------
  const signZ = -19.38;
  r.cube([0, 5.3, signZ - 0.22], [9.0, 2.2, 0.30], { color: [0.012, 0.016, 0.032], gloss: 0.5, rim: 0.8 });
  // support struts
  for (const sx of [-3.8, 3.8]) {
    r.capsule([sx, 4.25, signZ - 0.35], [sx * 0.82, 3.0, signZ - 1.0], 0.09, { color: metalDark, gloss: 0.4 });
  }
  // letters built from bars, glowing pink/cyan
  const pink: Vec3 = [4.2, 0.42, 1.9];
  const cyan: Vec3 = [0.36, 2.7, 4.0];
  const pale: Vec3 = [2.9, 2.4, 3.4];
  const bar = (x: number, y: number, w: number, h: number, col: Vec3, rotZ = 0, z = signZ) => {
    r.cube([x, y, z], [w, h, 0.08], { color: col, matId: 1, intensity: 1.0, rot: [0, 0, rotZ] });
    r.cube([x, y, z], [w + 0.05, h + 0.05, 0.05], { color: col, matId: 1, intensity: 0.28 });
  };
  const baseY = 5.25;
  const flicker = 0.9 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 1.9);
  void flicker;
  // L
  bar(-3.35, baseY, 0.17, 1.35, pink); bar(-3.03, baseY - 0.59, 0.82, 0.17, pink);
  // E
  bar(-2.02, baseY, 0.17, 1.35, pale); bar(-1.72, baseY + 0.59, 0.76, 0.17, pale); bar(-1.78, baseY, 0.64, 0.15, pale); bar(-1.72, baseY - 0.59, 0.76, 0.17, pale);
  // A
  bar(-0.9, baseY, 0.18, 1.35, cyan); bar(0.42, baseY, 0.18, 1.35, cyan); bar(-0.24, baseY + 0.59, 1.36, 0.18, cyan); bar(-0.24, baseY - 0.03, 1.2, 0.15, cyan);
  // K
  bar(1.42, baseY, 0.18, 1.35, pink); bar(2.03, baseY + 0.36, 0.18, 0.92, pink, -0.62); bar(2.03, baseY - 0.36, 0.18, 0.92, pink, 0.62);
  // underline
  r.cube([0, 4.22, signZ], [8.3, 0.07, 0.07], { color: [3.0, 2.2, 3.4], matId: 1, intensity: 0.7 });

  // ---------- Vertical neon glyph signs ----------
  const vSign = (x: number, yTop: number, z: number, colA: Vec3, colB: Vec3, flipped: boolean) => {
    r.cube([x, yTop - 2.8, z - 0.18], [1.25, 6.2, 0.28], { color: [0.015, 0.02, 0.04], gloss: 0.4, rim: 0.8 });
    r.cube([x, yTop - 0.1, z], [1.3, 0.11, 0.1], { color: colA, matId: 1, intensity: 0.9 });
    for (let g = 0; g < 3; g++) {
      const gy = yTop - 0.75 - g * 1.95;
      const col = g % 2 === 0 ? colA : colB;
      const s = flipped ? -1 : 1;
      r.cube([x, gy, z], [0.13, 1.15, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x - 0.26 * s, gy + 0.36, z], [0.56, 0.13, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x + 0.25 * s, gy - 0.28, z], [0.44, 0.13, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x + 0.28 * s, gy + 0.1, z], [0.13, 0.42, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x - 0.25 * s, gy - 0.1, z], [0.13, 0.5, 0.07], { color: col, matId: 1, intensity: 1.0 });
    }
  };
  vSign(-17.4, 10.2, -23.42, pink, cyan, false);
  vSign(18.0, 9.9, -24.92, cyan, pale, true);
  // small horizontal neon banners
  r.cube([-7.2, 7.9, -28.2], [4.8, 0.72, 0.16], { color: [3.0, 0.36, 1.7], matId: 1, intensity: 0.85 });
  r.cube([8.4, 8.5, -30.0], [4.0, 0.62, 0.16], { color: [0.34, 2.4, 3.6], matId: 1, intensity: 0.85 });
  r.cube([-7.2, 7.9, -28.3], [3.9, 0.12, 0.08], { color: [0.02, 0.025, 0.05], matId: 1, intensity: 1.0 });
  r.cube([8.4, 8.5, -30.1], [3.2, 0.1, 0.08], { color: [0.02, 0.025, 0.05], matId: 1, intensity: 1.0 });

  // Water tower silhouette on the left mid-ground
  const wt: Vec3 = [-15.6, 4.5, -23.5];
  const wr = 1.32;
  r.capsule([wt[0], wt[1] - 1.25, wt[2]], [wt[0], wt[1] + 0.95, wt[2]], wr, { color: [0.045, 0.06, 0.10], gloss: 0.35, rim: 1.0 }, wr);
  r.cone([wt[0], wt[1] + 0.9, wt[2]], [wt[0], wt[1] + 2.0, wt[2]], wr + 0.1, { color: [0.035, 0.05, 0.085], gloss: 0.4, rim: 1.0 });
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    r.capsule([wt[0] + lx * wr * 0.72, wt[1] - 1.25, wt[2] + lz * wr * 0.72], [wt[0] + lx * wr * 0.55, -1.5, wt[2] + lz * wr * 0.55], 0.09, { color: metalDark, gloss: 0.4 });
  }
  // A blinking red beacon on the water tower
  r.sphere([wt[0], wt[1] + 2.12, wt[2]], 0.17, { color: [1.9, 0.15, 0.1], matId: 1, intensity: 1.3 + 0.7 * Math.sin(t * 2.4) });
  for (let i = 0; i < 2; i++) {
    const y = wt[1] - 0.95 + i * 1.0;
    r.capsule([wt[0] - wr - 0.02, y, wt[2]], [wt[0] + wr + 0.02, y, wt[2]], 0.04, { color: [0.08, 0.10, 0.14], gloss: 0.5 });
  }
}
