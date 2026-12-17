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
}

const move = (
  id: MoveId, startup: number, active: number, recovery: number, damage: number, range: number,
  hitStun: number, push: number, launch: boolean, launchVx: number, launchVy: number, heavy: boolean, fxReach: number,
): MoveDef => ({ id, startup, active, recovery, damage, range, hitStun, push, launch, launchVx, launchVy, heavy, fxReach });

// Index 0 = ROOK (fast, sharp, tendril launcher), index 1 = CABLE (heavy, slow, slam).
export const MOVES: [Record<MoveId, MoveDef>, Record<MoveId, MoveDef>] = [
  {
    light1: move('light1', 5, 3, 8, 5, 1.95, 13, 1.1, false, 0, 0, false, 1.3),
    light2: move('light2', 6, 3, 9, 6, 2.05, 15, 1.5, false, 0, 0, false, 1.45),
    light3: move('light3', 8, 4, 15, 9, 2.25, 22, 6.2, false, 5.5, 0, false, 1.7),
    heavy: move('heavy', 22, 6, 26, 18, 3.35, 30, 6.2, true, 6.2, 6.2, true, 3.0),
  },
  {
    light1: move('light1', 7, 4, 10, 7, 1.95, 15, 1.3, false, 0, 0, false, 1.3),
    light2: move('light2', 8, 4, 11, 8, 2.05, 20, 1.7, false, 0, 0, false, 1.45),
    light3: move('light3', 10, 5, 18, 12, 2.25, 24, 6.8, false, 6.0, 0, false, 1.7),
    heavy: move('heavy', 34, 6, 30, 24, 3.3, 34, 6.5, true, 5.6, 9.0, true, 2.4),
  },
];

export const CHAIN: Record<MoveId, MoveId | null> = { light1: 'light2', light2: 'light3', light3: null, heavy: null };
export const moveTotal = (m: MoveDef) => m.startup + m.active + m.recovery;
export const CHAR_NAMES = ['ROOK', 'CABLE'] as const;
export const CHAR_TAGS = ['SHADOW // VIOLET', 'STORM // WHITE-BLUE'] as const;
