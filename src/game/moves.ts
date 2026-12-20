export type MoveId = 'light1' | 'light2' | 'light3' | 'heavy';
export type CharId = 0 | 1 | 2;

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
// index 2 = BLASTFORGE (medium speed, medium-heavy damage, fire control, slow dash recovery).
// ROOK and CABLE entries are unchanged from Build 0.6.
export const MOVES: Record<CharId, Record<MoveId, MoveDef>> = {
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
};

export const CHAIN: Record<MoveId, MoveId | null> = { light1: 'light2', light2: 'light3', light3: null, heavy: null };
export const moveTotal = (m: MoveDef) => m.startup + m.active + m.recovery;
export const CHAR_NAMES = ['ROOK', 'CABLE', 'BLASTFORGE'] as const;
export const CHAR_TAGS = ['SHADOW // VIOLET', 'STORM // WHITE-BLUE', 'FORGE // MOLTEN'] as const;
export const CHAR_STATS: { power: number; speed: number; reach: number; weight: number }[] = [
  { power: 62, speed: 92, reach: 86, weight: 40 },
  { power: 96, speed: 52, reach: 58, weight: 88 },
  { power: 86, speed: 44, reach: 62, weight: 90 },
];
export const CHAR_DESCS = [
  'Lean hooded street fighter in dark techwear. Fast light chains, shadow-step dash, tendril launcher. His Awakening turns the arena violet with living shadow arms.',
  'Stocky hi-vis brawler with a coil of cable over one shoulder. Heavy hooks, a slow earth-shaking slam, and white-blue lightning that never stands still.',
  'Combustion-powered armored fighter. Flame punch chain, molten ground slam that burns the floor, rocket dash and a core shockwave. His Awakening rips out his own core for 8 seconds of power at the cost of HP.',
];
