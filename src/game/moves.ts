// launcher (block + heavy): anti-air riser. throw (block + light, close): beats blocking. air: jump-in strike.
export type MoveId = 'light1' | 'light2' | 'light3' | 'heavy' | 'launcher' | 'throw' | 'air';
type CoreMove = 'light1' | 'light2' | 'light3' | 'heavy';
export type CharId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37;
export const ROSTER: readonly CharId[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37];
/** SHIP KING and WOCKEE belong to whoever owns the game. The server checks who that is. */
export const ownerOnly = (c: unknown) => c === 11 || c === 12;

export interface MoveDef {
  id: MoveId;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  range: number;
  hitStun: number;
  push: number;
  launch: boolean;
  launchVx: number;
  launchVy: number;
  heavy: boolean;
  fxReach: number;
  // forward step (metres) applied on each startup tick
  lunge: number;
}

const move = (
  id: MoveId, startup: number, active: number, recovery: number, damage: number, range: number,
  hitStun: number, push: number, launch: boolean, launchVx: number, launchVy: number, heavy: boolean, fxReach: number,
  lunge: number,
): MoveDef => ({ id, startup, active, recovery, damage, range, hitStun, push, launch, launchVx, launchVy, heavy, fxReach, lunge });

// Index 0 = ROOK (fast, sharp, tendril launcher), index 1 = CABLE (heavy, slow, slam),
// index 2 = BLASTFORGE (medium speed, medium-heavy damage, fire control, slow dash recovery),
// index 3 = CIPHER (fastest movement, lowest HP/damage, longest combos, Rewrite Step teleport).
// index 4 = BLOOD KING (armoured executioner: long reach, hits like a door, slow to start).
// index 5 = VOLTSTRIKE (storm in a coat: quick hands, long legs, folds if you catch him).
const CORE_MOVES: Record<CharId, Record<CoreMove, MoveDef>> = {
  0: {
    light1: move('light1', 10, 3, 9, 5, 1.95, 14, 1.1, false, 0, 0, false, 1.3, 0.032),
    light2: move('light2', 12, 3, 10, 6, 2.05, 16, 1.5, false, 0, 0, false, 1.45, 0.045),
    light3: move('light3', 15, 4, 17, 10, 2.3, 24, 6.4, false, 5.5, 0, false, 1.75, 0.068),
    heavy: move('heavy', 32, 6, 28, 19, 3.4, 32, 6.2, true, 6.2, 6.2, true, 3.0, 0.046),
  },
  1: {
    light1: move('light1', 12, 4, 12, 7, 1.95, 16, 1.4, false, 0, 0, false, 1.3, 0.026),
    light2: move('light2', 14, 4, 13, 9, 2.1, 20, 1.8, false, 0, 0, false, 1.45, 0.042),
    light3: move('light3', 18, 5, 20, 13, 2.3, 26, 7.0, false, 6.0, 0, false, 1.75, 0.060),
    heavy: move('heavy', 40, 6, 32, 25, 3.35, 36, 6.5, true, 5.6, 9.0, true, 2.4, 0.021),
  },
  2: {
    light1: move('light1', 12, 4, 11, 6, 2.0, 15, 1.2, false, 0, 0, false, 1.35, 0.030),
    light2: move('light2', 14, 4, 12, 8, 2.1, 18, 1.6, false, 0, 0, false, 1.5, 0.040),
    light3: move('light3', 17, 4, 20, 12, 2.3, 24, 7.2, false, 5.2, 0, false, 1.8, 0.050),
    heavy: move('heavy', 36, 7, 32, 22, 3.0, 34, 5.8, true, 5.2, 8.2, true, 2.3, 0.018),
  },
  3: {
    // CIPHER: fastest, lightest chain. Hitstun 15/17 lets light1 > light2 > light3 link as a true combo
    // (gaps are active + next startup = 13 and 15 ticks); light3 launches only on counter-hit.
    light1: move('light1', 8, 3, 12, 4, 2.05, 15, 1.0, false, 0, 0, false, 1.45, 0.036),
    light2: move('light2', 10, 3, 14, 5, 2.1, 17, 1.3, false, 0, 0, false, 1.55, 0.048),
    light3: move('light3', 12, 4, 26, 8, 2.25, 22, 5.0, false, 4.6, 6.0, false, 1.8, 0.060),
    // Rewrite Step: 12-tick glitch telegraph, teleports behind at tick 11, long recovery, big block lock.
    heavy: move('heavy', 12, 4, 34, 13, 2.35, 26, 3.6, false, 0, 0, true, 1.75, 0.015),
  },
  4: {
    light1: move('light1', 11, 4, 11, 9, 2.1, 16, 1.3, false, 0, 0, false, 1.35, 0.028),
    light2: move('light2', 13, 4, 12, 11, 2.2, 19, 1.7, false, 0, 0, false, 1.5, 0.042),
    light3: move('light3', 17, 5, 20, 17, 2.5, 26, 7.0, false, 5.8, 0, false, 1.85, 0.056),
    heavy: move('heavy', 34, 6, 30, 31, 3.3, 35, 6.0, true, 5.4, 8.6, true, 2.5, 0.022),
  },
  5: {
    light1: move('light1', 9, 3, 10, 7, 2.05, 14, 1.1, false, 0, 0, false, 1.35, 0.034),
    light2: move('light2', 11, 3, 11, 8, 2.15, 16, 1.5, false, 0, 0, false, 1.5, 0.046),
    light3: move('light3', 14, 4, 18, 12, 2.4, 24, 6.2, false, 5.4, 0, false, 1.8, 0.066),
    heavy: move('heavy', 29, 6, 28, 24, 3.4, 32, 6.0, true, 6.0, 6.8, true, 2.7, 0.044),
  },
  6: {
    light1: move('light1', 10, 3, 11, 7, 2.4, 14, 1.0, false, 0, 0, false, 1.5, 0.026),
    light2: move('light2', 12, 3, 12, 8, 2.5, 16, 1.3, false, 0, 0, false, 1.6, 0.034),
    light3: move('light3', 15, 4, 20, 11, 2.8, 23, 5.4, false, 5.0, 0, false, 2.0, 0.05),
    heavy: move('heavy', 30, 5, 30, 22, 3.5, 31, 5.4, true, 5.6, 6.2, true, 2.8, 0.036),
  },
  7: {
    light1: move('light1', 12, 4, 12, 8, 2.1, 17, 1.2, false, 0, 0, false, 1.35, 0.022),
    light2: move('light2', 14, 4, 13, 10, 2.2, 20, 1.6, false, 0, 0, false, 1.5, 0.03),
    light3: move('light3', 18, 5, 22, 14, 2.5, 27, 6.2, false, 5.2, 0, false, 1.85, 0.044),
    heavy: move('heavy', 35, 6, 32, 26, 3.5, 38, 5.2, true, 5.0, 7.0, true, 2.7, 0.018),
  },
  8: {
    light1: move('light1', 10, 4, 10, 9, 2.3, 16, 1.4, false, 0, 0, false, 1.5, 0.03),
    light2: move('light2', 12, 4, 11, 11, 2.4, 19, 1.8, false, 0, 0, false, 1.6, 0.042),
    light3: move('light3', 15, 5, 18, 16, 2.7, 27, 7.0, false, 6.0, 0, false, 2.0, 0.06),
    heavy: move('heavy', 31, 6, 28, 31, 3.7, 36, 6.4, true, 6.2, 8.4, true, 2.9, 0.034),
  },
  9: {
    light1: move('light1', 9, 3, 9, 5, 2.0, 13, 1.0, false, 0, 0, false, 1.35, 0.034),
    light2: move('light2', 10, 3, 10, 6, 2.1, 15, 1.3, false, 0, 0, false, 1.5, 0.046),
    light3: move('light3', 14, 4, 17, 11, 2.5, 24, 6.2, false, 5.6, 0, false, 1.9, 0.066),
    heavy: move('heavy', 29, 6, 29, 20, 3.5, 32, 6.0, true, 6.0, 6.6, true, 3.0, 0.044),
  },
  10: {
    light1: move('light1', 12, 4, 12, 10, 2.3, 19, 1.6, false, 0, 0, false, 1.35, 0.024),
    light2: move('light2', 14, 4, 13, 11, 2.3, 21, 2.0, false, 0, 0, false, 1.5, 0.032),
    light3: move('light3', 19, 5, 22, 17, 2.6, 28, 7.4, false, 6.2, 0, false, 1.85, 0.05),
    heavy: move('heavy', 37, 6, 32, 33, 3.6, 39, 7.2, true, 6.4, 8.8, true, 2.7, 0.02),
  },
  11: {
    light1: move('light1', 9, 5, 9, 14, 3.1, 19, 1.4, false, 0, 0, false, 1.4, 0.04),
    light2: move('light2', 9, 5, 9, 16, 3.2, 22, 1.8, false, 0, 0, false, 1.5, 0.05),
    light3: move('light3', 13, 5, 15, 24, 3.5, 30, 8, false, 6.6, 0, false, 1.9, 0.07),
    heavy: move('heavy', 26, 7, 24, 42, 4.4, 42, 8, true, 7, 9.5, true, 2.8, 0.05),
  },
  12: {
    light1: move('light1', 7, 4, 8, 13, 3.3, 20, 1.2, false, 0, 0, false, 1.5, 0.03),
    light2: move('light2', 7, 4, 8, 14, 3.4, 22, 1.5, false, 0, 0, false, 1.6, 0.04),
    light3: move('light3', 11, 5, 13, 23, 3.7, 30, 8, false, 6.4, 0, false, 2, 0.06),
    heavy: move('heavy', 22, 6, 22, 40, 4.8, 44, 8, true, 7, 9.5, true, 3, 0.05),
  },
  13: {
    light1: move('light1', 9, 3, 10, 5, 2.1, 13, 1, false, 0, 0, false, 1.35, 0.034),
    light2: move('light2', 10, 3, 11, 6, 2.2, 15, 1.3, false, 0, 0, false, 1.5, 0.044),
    light3: move('light3', 14, 4, 18, 11, 2.7, 24, 6.4, false, 5.6, 0, false, 1.9, 0.06),
    heavy: move('heavy', 29, 6, 29, 20, 3.6, 32, 6, true, 6, 6.6, true, 3, 0.044),
  },
  14: {
    light1: move('light1', 8, 3, 9, 5, 2.3, 13, 0.9, false, 0, 0, false, 1.4, 0.036),
    light2: move('light2', 9, 3, 10, 6, 2.4, 15, 1.2, false, 0, 0, false, 1.5, 0.046),
    light3: move('light3', 13, 4, 17, 10, 2.8, 24, 6, false, 5.4, 0, false, 1.9, 0.066),
    heavy: move('heavy', 27, 6, 28, 19, 3.8, 32, 5.6, true, 5.8, 6.4, true, 3, 0.05),
  },
  15: {
    light1: move('light1', 10, 3, 10, 6, 2.5, 14, 1.2, false, 0, 0, false, 1.45, 0.03),
    light2: move('light2', 11, 3, 11, 7, 2.6, 16, 1.5, false, 0, 0, false, 1.55, 0.04),
    light3: move('light3', 15, 4, 18, 13, 3, 25, 6.8, false, 5.8, 0, false, 1.95, 0.055),
    heavy: move('heavy', 30, 6, 29, 23, 4, 34, 6.6, true, 6.2, 7, true, 3, 0.04),
  },
  16: {
    light1: move('light1', 8, 3, 9, 4, 1.9, 13, 0.9, false, 0, 0, false, 1.25, 0.038),
    light2: move('light2', 8, 3, 10, 5, 2, 15, 1.1, false, 0, 0, false, 1.35, 0.048),
    light3: move('light3', 13, 4, 17, 10, 2.4, 24, 6, false, 5.6, 0, false, 1.7, 0.066),
    heavy: move('heavy', 26, 6, 27, 18, 3.3, 32, 5.6, true, 6, 6.6, true, 2.8, 0.054),
  },
  17: {
    light1: move('light1', 10, 3, 10, 7, 2.6, 15, 1.6, false, 0, 0, false, 1.5, 0.026),
    light2: move('light2', 11, 4, 11, 8, 2.7, 17, 2, false, 0, 0, false, 1.6, 0.034),
    light3: move('light3', 15, 4, 18, 14, 3.1, 26, 7.6, false, 5.6, 0, false, 2, 0.045),
    heavy: move('heavy', 33, 6, 32, 25, 4, 35, 7.4, true, 6.4, 6.6, true, 3.2, 0.034),
  },
  18: {
    light1: move('light1', 9, 3, 10, 4, 2.5, 13, 1, false, 0, 0, false, 1.35, 0.036),
    light2: move('light2', 10, 3, 11, 5.5, 2.7, 15, 1.2, false, 0, 0, false, 1.45, 0.045),
    light3: move('light3', 14, 4, 18, 11, 3.1, 24, 6.4, false, 5.8, 0, false, 1.8, 0.06),
    heavy: move('heavy', 28, 6, 28, 19, 4.3, 33, 5.8, true, 6, 6.4, true, 3, 0.046),
  },
  19: {
    light1: move('light1', 8, 3, 10, 6, 2.1, 15, 1.1, false, 0, 0, false, 1.3, 0.034),
    light2: move('light2', 9, 3, 11, 7, 2.2, 17, 1.4, false, 0, 0, false, 1.4, 0.042),
    light3: move('light3', 14, 4, 18, 13, 2.5, 26, 6.6, false, 5.6, 0, false, 1.75, 0.058),
    heavy: move('heavy', 27, 6, 28, 24, 3.2, 34, 6.2, true, 6.2, 6.8, true, 2.7, 0.045),
  },
  20: {
    light1: move('light1', 10, 3, 10, 5.5, 2.4, 14, 1.2, false, 0, 0, false, 1.4, 0.034),
    light2: move('light2', 11, 3, 12, 6.5, 2.5, 16, 1.5, false, 0, 0, false, 1.5, 0.042),
    light3: move('light3', 15, 4, 19, 12, 2.9, 25, 6.8, false, 5.8, 0, false, 1.85, 0.055),
    heavy: move('heavy', 29, 6, 29, 22, 3.9, 34, 6.2, true, 6.2, 6.6, true, 3, 0.042),
  },
  21: {
    light1: move('light1', 10, 3, 11, 6, 2.1, 15, 1.3, false, 0, 0, false, 1.35, 0.034),
    light2: move('light2', 11, 3, 12, 7, 2.3, 17, 1.6, false, 0, 0, false, 1.45, 0.042),
    light3: move('light3', 15, 4, 19, 12, 2.7, 26, 6.8, false, 6.4, 0, false, 1.8, 0.055),
    heavy: move('heavy', 30, 6, 29, 23, 3.4, 35, 6.4, true, 6.6, 7.2, true, 2.8, 0.042),
  },
  22: {
    light1: move('light1', 11, 3, 11, 6, 2.7, 15, 1.2, false, 0, 0, false, 1.55, 0.034),
    light2: move('light2', 12, 3, 13, 7, 2.9, 17, 1.5, false, 0, 0, false, 1.65, 0.042),
    light3: move('light3', 16, 4, 20, 13, 3.3, 26, 6.6, false, 5.8, 0, false, 2, 0.055),
    heavy: move('heavy', 30, 6, 30, 24, 4.4, 35, 6.2, true, 6.2, 6.6, true, 3.2, 0.042),
  },
  23: {
    light1: move('light1', 8, 3, 9, 4.5, 2.4, 13, 1, false, 0, 0, false, 1.35, 0.038),
    light2: move('light2', 9, 3, 10, 5.5, 2.6, 15, 1.2, false, 0, 0, false, 1.45, 0.046),
    light3: move('light3', 13, 4, 17, 10.5, 3, 24, 6.4, false, 5.8, 0, false, 1.8, 0.06),
    heavy: move('heavy', 26, 6, 27, 18, 4.2, 33, 5.8, true, 6, 6.4, true, 2.9, 0.048),
  },
  24: {
    light1: move('light1', 10, 3, 11, 6.2, 2.42, 15, 1.3, false, 0, 0, false, 1.54, 0.034),
    light2: move('light2', 11, 3, 12, 7.3, 2.64, 17, 1.6, false, 0, 0, false, 1.65, 0.042),
    light3: move('light3', 15, 4, 19, 13.4, 3.08, 26, 6.8, false, 6, 0, false, 1.98, 0.055),
    heavy: move('heavy', 31, 6, 30, 24.6, 3.96, 35, 6.4, true, 6.4, 7, true, 3.08, 0.042),
  },
  25: {
    light1: move('light1', 10, 3, 11, 5.5, 2.31, 15, 1.3, false, 0, 0, false, 1.47, 0.034),
    light2: move('light2', 11, 3, 12, 6.5, 2.52, 17, 1.6, false, 0, 0, false, 1.58, 0.042),
    light3: move('light3', 15, 4, 19, 12, 2.94, 26, 6.8, false, 6, 0, false, 1.89, 0.055),
    heavy: move('heavy', 31, 6, 30, 22, 3.78, 35, 6.4, true, 6.4, 7, true, 2.94, 0.042),
  },
  26: {
    light1: move('light1', 10, 3, 11, 5.7, 2.46, 15, 1.3, false, 0, 0, false, 1.57, 0.034),
    light2: move('light2', 11, 3, 12, 6.8, 2.69, 17, 1.6, false, 0, 0, false, 1.68, 0.042),
    light3: move('light3', 15, 4, 19, 12.5, 3.14, 26, 6.8, false, 6, 0, false, 2.02, 0.055),
    heavy: move('heavy', 29, 6, 28, 22.9, 4.03, 35, 6.4, true, 6.4, 7, true, 3.14, 0.042),
  },
  27: {
    light1: move('light1', 10, 3, 11, 5.5, 2.31, 15, 1.3, false, 0, 0, false, 1.47, 0.034),
    light2: move('light2', 11, 3, 12, 6.5, 2.52, 17, 1.6, false, 0, 0, false, 1.58, 0.042),
    light3: move('light3', 14, 4, 18, 12, 2.94, 26, 6.8, false, 6, 0, false, 1.89, 0.055),
    heavy: move('heavy', 29, 6, 28, 22, 3.78, 35, 6.4, true, 6.4, 7, true, 2.94, 0.042),
  },
  28: {
    light1: move('light1', 10, 3, 11, 5.9, 2.38, 15, 1.3, false, 0, 0, false, 1.51, 0.034),
    light2: move('light2', 11, 3, 12, 7.0, 2.59, 17, 1.6, false, 0, 0, false, 1.62, 0.042),
    light3: move('light3', 15, 4, 19, 13.0, 3.02, 26, 6.8, false, 6, 0, false, 1.94, 0.055),
    heavy: move('heavy', 30, 6, 29, 23.8, 3.89, 35, 6.4, true, 6.4, 7, true, 3.02, 0.042),
  },
  29: {
    light1: move('light1', 10, 3, 11, 5.6, 2.33, 15, 1.3, false, 0, 0, false, 1.48, 0.034),
    light2: move('light2', 11, 3, 12, 6.6, 2.54, 17, 1.6, false, 0, 0, false, 1.59, 0.042),
    light3: move('light3', 15, 4, 19, 12.2, 2.97, 26, 6.8, false, 6, 0, false, 1.91, 0.055),
    heavy: move('heavy', 29, 6, 28, 22.4, 3.82, 35, 6.4, true, 6.4, 7, true, 2.97, 0.042),
  },
  30: {
    light1: move('light1', 12, 3, 13, 6.6, 2.55, 15, 1.3, false, 0, 0, false, 1.62, 0.034),
    light2: move('light2', 13, 3, 14, 7.8, 2.78, 17, 1.6, false, 0, 0, false, 1.74, 0.042),
    light3: move('light3', 17, 4, 22, 14.4, 3.25, 26, 6.8, false, 6, 0, false, 2.09, 0.055),
    heavy: move('heavy', 35, 6, 34, 26.4, 4.18, 35, 6.4, true, 6.4, 7, true, 3.25, 0.042),
  },
  31: {
    light1: move('light1', 9, 3, 10, 4.0, 2.07, 15, 1.3, false, 0, 0, false, 1.32, 0.034),
    light2: move('light2', 10, 3, 11, 4.7, 2.26, 17, 1.6, false, 0, 0, false, 1.41, 0.042),
    light3: move('light3', 14, 4, 17, 8.6, 2.63, 26, 6.8, false, 6, 0, false, 1.69, 0.055),
    heavy: move('heavy', 28, 6, 27, 15.8, 3.38, 35, 6.4, true, 6.4, 7, true, 2.63, 0.042),
  },
  32: {
    light1: move('light1', 10, 3, 12, 5.8, 2.33, 15, 1.3, false, 0, 0, false, 1.48, 0.034),
    light2: move('light2', 12, 3, 13, 6.9, 2.54, 17, 1.6, false, 0, 0, false, 1.59, 0.042),
    light3: move('light3', 16, 4, 20, 12.7, 2.97, 26, 6.8, false, 6, 0, false, 1.91, 0.055),
    heavy: move('heavy', 32, 6, 30, 23.3, 3.82, 35, 6.4, true, 6.4, 7, true, 2.97, 0.042),
  },
  33: {
    light1: move('light1', 10, 3, 11, 6.2, 2.46, 15, 1.3, false, 0, 0, false, 1.57, 0.034),
    light2: move('light2', 11, 3, 12, 7.3, 2.69, 17, 1.6, false, 0, 0, false, 1.68, 0.042),
    light3: move('light3', 15, 4, 19, 13.4, 3.14, 26, 6.8, false, 6, 0, false, 2.02, 0.055),
    heavy: move('heavy', 31, 6, 30, 24.6, 4.03, 35, 6.4, true, 6.4, 7, true, 3.14, 0.042),
  },
  34: {
    light1: move('light1', 9, 3, 10, 5.3, 2.24, 15, 1.3, false, 0, 0, false, 1.43, 0.034),
    light2: move('light2', 10, 3, 11, 6.2, 2.45, 17, 1.6, false, 0, 0, false, 1.53, 0.042),
    light3: move('light3', 14, 4, 18, 11.5, 2.86, 26, 6.8, false, 6, 0, false, 1.84, 0.055),
    heavy: move('heavy', 28, 6, 27, 21.1, 3.67, 35, 6.4, true, 6.4, 7, true, 2.86, 0.042),
  },
  35: {
    light1: move('light1', 10, 3, 11, 5.5, 2.29, 15, 1.3, false, 0, 0, false, 1.46, 0.034),
    light2: move('light2', 11, 3, 12, 6.5, 2.5, 17, 1.6, false, 0, 0, false, 1.56, 0.042),
    light3: move('light3', 15, 4, 19, 12, 2.91, 26, 6.8, false, 6, 0, false, 1.87, 0.055),
    heavy: move('heavy', 31, 6, 30, 22, 3.74, 35, 6.4, true, 6.4, 7, true, 2.91, 0.042),
  },
  36: {
    light1: move('light1', 10, 3, 11, 5.3, 2.51, 15, 1.3, false, 0, 0, false, 1.6, 0.034),
    light2: move('light2', 11, 3, 12, 6.2, 2.74, 17, 1.6, false, 0, 0, false, 1.71, 0.042),
    light3: move('light3', 14, 4, 18, 11.5, 3.19, 26, 6.8, false, 6, 0, false, 2.05, 0.055),
    heavy: move('heavy', 29, 6, 28, 21.1, 4.1, 35, 6.4, true, 6.4, 7, true, 3.19, 0.042),
  },
  37: {
    light1: move('light1', 9, 3, 10, 5.2, 2.29, 15, 1.3, false, 0, 0, false, 1.46, 0.034),
    light2: move('light2', 10, 3, 11, 6.1, 2.5, 17, 1.6, false, 0, 0, false, 1.56, 0.042),
    light3: move('light3', 14, 4, 17, 11.3, 2.91, 26, 6.8, false, 6, 0, false, 1.87, 0.055),
    heavy: move('heavy', 28, 6, 27, 20.7, 3.74, 35, 6.4, true, 6.4, 7, true, 2.91, 0.042),
  },
};

// Universal moves, tuned per fighter: [startup, recovery, damage] for ROOK, CABLE, BLASTFORGE, CIPHER, BLOOD KING, VOLTSTRIKE, HALF SWORD, COLDFORGE, EPOCHUS, LAVA EYES, SKULL BASH, SHIP KING, WOCKEE, CASSIAN, SILHOUETTE, THE WIDOW, VEX, GUNNER, ECHO, MARCUS, REFLECT.
const LAUNCHER: Record<CharId, [number, number, number]> = [[10, 24, 9], [13, 28, 13], [13, 28, 12], [10, 24, 8], [13, 28, 13], [10, 24, 9], [11, 25, 9], [13, 28, 12], [12, 25, 13], [9, 23, 9], [14, 28, 15], [9, 22, 20], [8, 20, 19], [11, 25, 10], [9, 23, 9], [12, 26, 13], [9, 22, 9], [14, 28, 14], [10, 23, 9], [10, 25, 11], [11, 24, 11], [11, 25, 11], [12, 26, 12], [9, 22, 9], [11, 26, 12], [11, 26, 11], [11, 24, 11], [11, 24, 11], [11, 25, 12], [11, 24, 11], [13, 29, 13], [10, 23, 8], [12, 26, 12], [11, 26, 12], [10, 23, 11], [11, 26, 11], [11, 24, 11], [10, 23, 10]];
const THROW: Record<CharId, [number, number, number]> = [[6, 26, 11], [7, 28, 15], [7, 28, 14], [6, 26, 10], [7, 28, 15], [6, 26, 11], [6, 26, 11], [7, 28, 14], [6, 26, 15], [5, 25, 11], [7, 28, 18], [5, 20, 26], [5, 19, 25], [6, 26, 13], [5, 25, 11], [6, 27, 16], [5, 24, 11], [7, 28, 17], [5, 25, 12], [5, 26, 15], [6, 25, 13], [6, 26, 13], [6, 26, 14], [5, 24, 11], [6, 27, 15], [6, 27, 13], [6, 25, 14], [6, 25, 13], [6, 26, 14], [6, 25, 13], [7, 30, 16], [6, 24, 9], [6, 27, 14], [6, 27, 15], [6, 24, 12], [6, 27, 13], [6, 25, 12], [6, 24, 12]];
const AIR: Record<CharId, [number, number, number]> = [[6, 10, 7], [8, 12, 10], [8, 12, 9], [6, 10, 6], [8, 12, 10], [6, 10, 7], [7, 10, 7], [8, 12, 9], [7, 11, 10], [6, 10, 7], [9, 12, 12], [7, 9, 18], [6, 8, 17], [7, 11, 8], [6, 9, 7], [7, 11, 10], [6, 9, 7], [9, 13, 12], [7, 10, 8], [7, 10, 9], [7, 11, 9], [8, 11, 10], [8, 11, 10], [6, 9, 8], [8, 11, 10], [8, 11, 9], [8, 11, 9], [8, 11, 9], [8, 11, 10], [8, 11, 9], [9, 13, 11], [7, 10, 6], [8, 12, 10], [8, 11, 10], [7, 10, 9], [8, 11, 9], [8, 11, 9], [7, 10, 8]];
const universal = (c: CharId): Record<'launcher' | 'throw' | 'air', MoveDef> => ({
  launcher: move('launcher', LAUNCHER[c][0], 4, LAUNCHER[c][1], LAUNCHER[c][2], 1.95, 30, 2.0, true, 2.2, 10.2, false, 1.2, 0.034),
  throw: move('throw', THROW[c][0], 3, THROW[c][1], THROW[c][2], 1.42, 30, 5.0, true, 7.4, 5.2, false, 0.9, 0.03),
  air: move('air', AIR[c][0], 9, AIR[c][1], AIR[c][2], 1.95, 22, 2.6, false, 0, 0, false, 1.2, 0),
});
export const MOVES: Record<CharId, Record<MoveId, MoveDef>> = {
  0: { ...CORE_MOVES[0], ...universal(0) }, 1: { ...CORE_MOVES[1], ...universal(1) },
  2: { ...CORE_MOVES[2], ...universal(2) }, 3: { ...CORE_MOVES[3], ...universal(3) }, 4: { ...CORE_MOVES[4], ...universal(4) }, 5: { ...CORE_MOVES[5], ...universal(5) },
  6: { ...CORE_MOVES[6], ...universal(6) }, 7: { ...CORE_MOVES[7], ...universal(7) }, 8: { ...CORE_MOVES[8], ...universal(8) },
  9: { ...CORE_MOVES[9], ...universal(9) }, 10: { ...CORE_MOVES[10], ...universal(10) }, 11: { ...CORE_MOVES[11], ...universal(11) }, 12: { ...CORE_MOVES[12], ...universal(12) },
  13: { ...CORE_MOVES[13], ...universal(13) }, 14: { ...CORE_MOVES[14], ...universal(14) }, 15: { ...CORE_MOVES[15], ...universal(15) },
  16: { ...CORE_MOVES[16], ...universal(16) }, 17: { ...CORE_MOVES[17], ...universal(17) },
  18: { ...CORE_MOVES[18], ...universal(18) }, 19: { ...CORE_MOVES[19], ...universal(19) }, 20: { ...CORE_MOVES[20], ...universal(20) },
  21: { ...CORE_MOVES[21], ...universal(21) }, 22: { ...CORE_MOVES[22], ...universal(22) }, 23: { ...CORE_MOVES[23], ...universal(23) },
  24: { ...CORE_MOVES[24], ...universal(24) }, 25: { ...CORE_MOVES[25], ...universal(25) }, 26: { ...CORE_MOVES[26], ...universal(26) }, 27: { ...CORE_MOVES[27], ...universal(27) }, 28: { ...CORE_MOVES[28], ...universal(28) }, 29: { ...CORE_MOVES[29], ...universal(29) }, 30: { ...CORE_MOVES[30], ...universal(30) }, 31: { ...CORE_MOVES[31], ...universal(31) },
  32: { ...CORE_MOVES[32], ...universal(32) }, 33: { ...CORE_MOVES[33], ...universal(33) }, 34: { ...CORE_MOVES[34], ...universal(34) }, 35: { ...CORE_MOVES[35], ...universal(35) }, 36: { ...CORE_MOVES[36], ...universal(36) }, 37: { ...CORE_MOVES[37], ...universal(37) },
};

export const CHAIN: Record<MoveId, MoveId | null> = { light1: 'light2', light2: 'light3', light3: null, heavy: null, launcher: null, throw: null, air: null };
export const THROW_RANGE = 1.6;
export const moveTotal = (m: MoveDef) => m.startup + m.active + m.recovery;
export const CHAR_NAMES = ['ROOK', 'CABLE', 'BLASTFORGE', 'CIPHER', 'BLOOD KING', 'VOLTSTRIKE', 'HALF SWORD', 'COLDFORGE', 'EPOCHUS', 'LAVA EYES', 'SKULL BASH', 'SHIP KING', 'WOCKEE', 'CASSIAN', 'SILHOUETTE', 'THE WIDOW', 'VEX', 'GUNNER', 'ECHO', 'MARCUS', 'REFLECT', 'GRAVITY KID', 'VOIDBANE', 'SPINOVER', 'OG BLASTFORGE', 'AU BLASTFORGE', 'SUPERIOR', 'FORGE-88', 'DEMON-666', 'ROBO-FORGE', 'PLANET PRIME', 'WEAK BLASTFORGE', 'ATOMIC FUSION', 'OBLIVION', 'ANTE', 'FARID', 'THE ARCHITECT', 'PRISM'] as const;
export const CHAR_TAGS = ['Shadow', 'Storm', 'Furnace', 'Broken glass', 'Iron and blood', 'Lightning', 'Broken blade', 'Absolute zero', 'The last star', 'Melted steel', 'Twin dragons', 'The whole ocean', 'The last moon', 'The fixer', 'No footsteps', 'Diamonds and spite', 'Sister act', 'One of one', 'No footprints', 'Ten years dead', 'Cursed arm', 'Which way is down', 'Here to cleanse', 'Burnt coffee', 'Seventeen universes', 'Load-bearing fire', 'Fire as an art form', 'Ice and fire', 'From downstairs', 'Perfect Replica', 'Has his own moons', 'Two whole candles', 'Two halves, one bad idea', 'What is left when it all goes out', 'The house always wins', 'Ghost Unit Twelve', 'You are a glitch in this', 'Everyone’s fear, held to the light'] as const;
export const CHAR_STATS: { power: number; speed: number; reach: number; weight: number }[] = [
  { power: 62, speed: 92, reach: 86, weight: 40 },
  { power: 96, speed: 52, reach: 58, weight: 88 },
  { power: 86, speed: 44, reach: 62, weight: 90 },
  { power: 42, speed: 100, reach: 70, weight: 36 },
  { power: 100, speed: 56, reach: 84, weight: 94 },
  { power: 88, speed: 100, reach: 90, weight: 60 },
  { power: 66, speed: 80, reach: 94, weight: 52 },
  { power: 84, speed: 48, reach: 80, weight: 92 },
  { power: 100, speed: 76, reach: 100, weight: 90 },
  { power: 70, speed: 94, reach: 88, weight: 50 },
  { power: 98, speed: 54, reach: 72, weight: 100 },
  { power: 100, speed: 100, reach: 100, weight: 100 },
  { power: 100, speed: 100, reach: 100, weight: 72 },
  { power: 72, speed: 78, reach: 96, weight: 52 },
  { power: 68, speed: 99, reach: 78, weight: 36 },
  { power: 92, speed: 66, reach: 90, weight: 74 },
  { power: 62, speed: 97, reach: 60, weight: 34 },
  { power: 96, speed: 38, reach: 100, weight: 92 },
  { power: 66, speed: 86, reach: 88, weight: 46 },
  { power: 88, speed: 78, reach: 46, weight: 72 },
  { power: 72, speed: 74, reach: 80, weight: 60 },
  { power: 80, speed: 64, reach: 74, weight: 58 },
  { power: 84, speed: 66, reach: 90, weight: 62 },
  { power: 62, speed: 98, reach: 68, weight: 44 },
  { power: 96, speed: 68, reach: 82, weight: 78 },
  { power: 76, speed: 64, reach: 76, weight: 80 },
  { power: 84, speed: 74, reach: 86, weight: 62 },
  { power: 78, speed: 78, reach: 78, weight: 54 },
  { power: 90, speed: 72, reach: 80, weight: 66 },
  { power: 82, speed: 70, reach: 92, weight: 72 },
  { power: 100, speed: 38, reach: 90, weight: 100 },
  { power: 18, speed: 88, reach: 40, weight: 20 },
  { power: 86, speed: 58, reach: 74, weight: 88 },
  { power: 94, speed: 66, reach: 86, weight: 84 },
  { power: 66, speed: 84, reach: 82, weight: 50 },
  { power: 78, speed: 62, reach: 90, weight: 72 },
  { power: 70, speed: 78, reach: 94, weight: 48 },
  { power: 64, speed: 86, reach: 80, weight: 46 },
];
export const CHAR_DESCS = [
  'Runaway with something living in his shadow. Quick hands, long reach, drags people across the floor.',
  'Line worker who took the storm home. Slow, close and heavy. Loves a suplex.',
  'A furnace that walked out of the foundry. Fire at range, and nobody holds the middle better.',
  'Somebody broke, and the pieces kept moving. Teleports, counters, and cuts you from behind.',
  'A king who never took the helm off. Drags you in on a chain, and every special feeds him.',
  'He got hit by lightning once and kept it. Fast, jumps between targets, and calls the sky down on you.',
  'Broke out of his cell with half a sword. Take somebody\u2019s power and it grows the other half.',
  'General of the BlastRiders. Freezes you where you stand, then walks over and breaks you.',
  'He was there before the first star and he means to see the last one out. Gravity does what he says.',
  'Jewel thief who picked up a fighting style on every job. They blindfolded him with steel and he looked straight through it.',
  'One arm hits like a red dragon, the other moves like a green one. The skull is for the last part.',
  'He went down with a hundred ships and came back wearing the wheel of the biggest one. The fleet still answers when he calls.',
  'Best dressed man on any roof, and never in a hurry. Time slows down to look at him. The moon does what he says.',
  'His card says risk management. He stays polite until somebody gets blood on the shoes.',
  'Two swords and no footsteps. Most people only meet her once, and never from the front.',
  'She always pays. The money in the briefcase is real, and so is what she keeps under it.',
  'The habit is from her last job. The knives and the gum are her own.',
  'He built the rifle himself. He names every round, and he only ever packs one of each.',
  'She can track you by the wear on your boots. By the time you see the wire you are already in it.',
  'He taught Cassian everything he knows, and then he stopped. One worn knife, no wasted movement.',
  'Steps through mirrors and comes out of whichever one you are not watching. The arm is cursed, and it does the work.',
  'Picks up the street and puts it down on people. Very strong, very young, still working on landings.',
  'She came to cleanse the world of its impurities. The scythe does not come with a manual.',
  'Waits tables, dreams about the end of the world, and moves like the wind is late for something. The apron stays on.',
  'The Blastforge who won. He burns in two colours, one of them is not a colour, and the throne goes where he goes.',
  'The one who stopped breaking things and started building them. His fire holds its shape, and so does he.',
  'A perfectionist. His fire has a mane, walks on four legs and comes when it is called.',
  'Blastforge-88. Her left hand freezes you, her right hand finishes the sentence.',
  'In his universe the furnace was already down there. Wings, horns, a tail, and a contract.',
  'A machine built to be a better Blastforge. It is, in every way you can measure.',
  'A planet that learned to make a fist. Slow, enormous, and everything nearby starts falling towards him.',
  'Blastforge-447. Power level: negligible. Made the helmet himself. Please be nice to him.',
  'Red on one side, blue on the other, and a very small sun where they meet. Everything he does is the moment before it goes off.',
  'He is not darkness. Darkness is afraid of him. He drinks the light, the sound and then you, in that order.',
  'He knows what you are holding. He knows what you will play. He would still like you to put some money on it.',
  'Combat engineer. Give him an empty room and ten minutes and you will not want to walk into it. If you ignore details, details bury you.',
  'He drew this place. He can redraw it. If a wall is suddenly where you were going to be, that was a correction.',
  'She feels the whole room. Hit her and she will carry it for you, for about half a second, and then she will hand it back in seven colours.',
];
