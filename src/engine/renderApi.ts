// Shared immediate-mode render API used by the arena builder, FX and fighter visuals.
import { Vec3, Vec4 } from './math';

export type MatName = 'concrete' | 'brick' | 'stone' | 'tile' | 'metal' | 'darkmetal' | 'wood' | 'paint' | 'rubber' | 'glass' | 'leaf' | 'roof';

export interface InstOpts {
  color: Vec3;
  /** optional procedural PBR material for this instance (defaults from gloss when omitted) */
  mat?: MatName;
  emissive?: Vec3;
  intensity?: number;
  gloss?: number;
  rim?: number;
  ao?: number;
  rimColor?: Vec3;
  matId?: number;
  seed?: number;
  grid?: [number, number, number, number];
  rot?: Vec3;
}
export interface RibbonSpec {
  pts: Vec3[];
  widths: number[];
  colors: Vec4[];
  additive?: boolean;
}
export interface Camera {
  pos: Vec3;
  target: Vec3;
  fov: number;
  roll?: number;
}
export interface PointLight {
  pos: Vec3;
  color: Vec3;
  radius: number;
}
export interface FrameEnv {
  time: number;
  camera: Camera;
  aspect: number;
  sunDir: Vec3;
  sunColor: Vec3;
  skyFlash: number;
  flash: number;
  flashColor: Vec3;
  awakenTint: Vec3;
  awakenAmt: number;
  shadows: [number, number];
  shadowY: [number, number];
  exposure: number;
  bloom: number;
  saturation: number;
  finalBlow: number;
  rain: number;
  lights: PointLight[];
  groundGlow: number;
  day: number;
}
export interface SkinData {
  [key: string]: unknown;
}
export interface RenderAPI {
  width: number; height: number; dpr: number;
  stage: string;
  externalSkins?: boolean;
  begin(): void;
  resize(w: number, h: number, dpr: number): void;
  setSkin(key: string, data: SkinData): void;
  drawSkin(key: string, bones: Float32Array): void;
  cube(pos: Vec3, scale: Vec3, o: InstOpts): void;
  sphere(pos: Vec3, diam: number | Vec3, o: InstOpts): void;
  capsule(a: Vec3, b: Vec3, r: number, o: InstOpts, r2?: number): void;
  cone(base: Vec3, tip: Vec3, r: number, o: InstOpts): void;
  ribbon(spec: RibbonSpec): void;
  render(env: FrameEnv, particles: Float32Array, particleCount: number): void;
}
