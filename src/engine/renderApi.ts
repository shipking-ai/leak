// What the game hands the renderer each frame.
import type { Vec3 } from './math';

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
  /** the rain's own clock, so it can be slowed down or stopped */
  rainTime?: number;
  time: number;
  camera: Camera;
  aspect: number;
  flash: number;
  flashColor: Vec3;
  /** 0..1 how far the picture is turned to a negative, in the flash colour */
  neg?: number;
  /** fighter ground positions for contact shading: x of both, then z of both */
  shadows: [number, number];
  shadowY: [number, number];
  /** centre of the shadow map on the ground (x, z) */
  focus: [number, number];
  exposure: number;
  /** added on top of the stage's own bloom */
  bloom: number;
  finalBlow: number;
  /** 1 = normal; lower darkens the whole location behind a super move or finisher */
  dim: number;
  /** background softness in mip levels */
  soft: number;
  lights: PointLight[];
  /** weather: 0 = dry, 1 = as wet as the location gets */
  rain: number;
  ground: 'flat' | 'roof' | 'train' | 'none';
  /** looking out of a fighter's eyes, 0..1, and how far the eyelids are shut */
  eyes: number; lid: number;
  /** distant lightning, 0..1 */
  bolt: number;
}
