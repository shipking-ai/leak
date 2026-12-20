export type MoveId = 'light1' | 'light2' | 'light3' | 'heavy';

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

// Index 0 = ROOK (fast, sharp, tendril launcher), index 1 = CABLE (heavy, slow, slam).
// Every move has its own wind-up, active window, recovery and step so light chains, the finisher
// and the heavy read differently for both fighters.
export const MOVES: [Record<MoveId, MoveDef>, Record<MoveId, MoveDef>] = [
  {
    light1: move('light1', 10, 3, 9, 5, 1.95, 14, 1.1, false, 0, 0, false, 1.3, 0.032),
    light2: move('light2', 12, 3, 10, 6, 2.05, 16, 1.5, false, 0, 0, false, 1.45, 0.045),
    light3: move('light3', 15, 4, 17, 10, 2.3, 24, 6.4, false, 5.5, 0, false, 1.75, 0.068),
    heavy: move('heavy', 32, 6, 28, 19, 3.4, 32, 6.2, true, 6.2, 6.2, true, 3.0, 0.046),
  },
  {
    light1: move('light1', 12, 4, 12, 7, 1.95, 16, 1.4, false, 0, 0, false, 1.3, 0.026),
    light2: move('light2', 14, 4, 13, 9, 2.1, 20, 1.8, false, 0, 0, false, 1.45, 0.042),
    light3: move('light3', 18, 5, 20, 13, 2.3, 26, 7.0, false, 6.0, 0, false, 1.75, 0.060),
    heavy: move('heavy', 40, 6, 32, 25, 3.35, 36, 6.5, true, 5.6, 9.0, true, 2.4, 0.021),
  },
];

export const CHAIN: Record<MoveId, MoveId | null> = { light1: 'light2', light2: 'light3', light3: null, heavy: null };
export const moveTotal = (m: MoveDef) => m.startup + m.active + m.recovery;
export const CHAR_NAMES = ['ROOK', 'CABLE'] as const;
export const CHAR_TAGS = ['SHADOW // VIOLET', 'STORM // WHITE-BLUE'] as const;
