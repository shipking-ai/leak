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
  time: number;
  camera: Camera;
  aspect: number;
  flash: number;
  flashColor: Vec3;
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
}
