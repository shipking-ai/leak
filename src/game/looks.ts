// What a player can change about a fighter. A look travels as five small numbers, "outfit.power.head.back.win", so it
// fits in a lobby message and the server can check it without knowing what any of them mean.
export type RGB = readonly [number, number, number];
export interface Dye { name: string; css: string; c: RGB | null; /** 0 keeps the cloth's own darkness, 1 lifts it to a light cloth */ lift: number; }
const d = (name: string, css: string, r: number, g: number, b: number, lift = 0.35): Dye => ({ name, css, c: [r, g, b], lift });
export const OUTFITS: readonly Dye[] = [{ name: 'Original', css: '', c: null, lift: 0 }, d('Black', '#1b1a1c', 0.22, 0.22, 0.24, 0), d('Bone', '#d9d2c2', 1, 0.95, 0.84, 1), d('Crimson', '#9b1b20', 1, 0.07, 0.08), d('Burnt orange', '#c4561a', 1, 0.3, 0.05, 0.5), d('Gold', '#c99a34', 1, 0.66, 0.16, 0.7), d('Forest', '#2c6a3c', 0.12, 0.72, 0.22), d('Ice', '#8fc3d8', 0.5, 0.88, 1, 0.8), d('Royal blue', '#2548a8', 0.1, 0.28, 1), d('Purple', '#5b2a92', 0.42, 0.1, 1), d('Hot pink', '#d23a86', 1, 0.13, 0.5, 0.55)];
export const POWERS: readonly Dye[] = [{ name: 'Original', css: '', c: null, lift: 0 }, d('Red', '#ff3b2e', 1.9, 0.18, 0.12), d('Orange', '#ff8a1f', 1.7, 0.62, 0.1), d('Gold', '#ffd23f', 1.5, 1.05, 0.22), d('Green', '#45e06a', 0.25, 1.5, 0.4), d('Teal', '#2fe0c8', 0.15, 1.35, 1.15), d('Blue', '#4aa0ff', 0.28, 0.85, 2), d('Purple', '#9a58ff', 0.95, 0.35, 2.1), d('Pink', '#ff5fc0', 1.8, 0.35, 1.25), d('White', '#ffffff', 1.1, 1.1, 1.15)];
export const HEADS = ['Nothing', 'Crown', 'Halo', 'Horns', 'Shades', 'Headphones', 'Pirate hat', 'Oni mask', 'Headband'] as const;
export const BACKS = ['Nothing', 'Twin swords', 'Banner', 'Wings', 'Boombox', "Ship's wheel", 'Jet pack'] as const;
export const WINS: readonly { name: string; clip: string | null; loop?: boolean }[] = [{ name: 'Original', clip: null }, { name: 'Arms folded', clip: 'foldarms', loop: true }, { name: 'Wave', clip: 'greet', loop: true }, { name: 'Dance', clip: 'dance', loop: true }, { name: 'Bounce', clip: 'dance2', loop: true }, { name: 'Dab', clip: 'dab', loop: true }, { name: 'Slow clap', clip: 'clap', loop: true }, { name: 'Power up', clip: 'power_burst' }];
/** Pieces that have to be found downtown first: which row of the look, which one, and how. */
export const FOUND: readonly { row: number; i: number; how: string }[] = [{ row: 2, i: 5, how: 'Find all ten drips downtown' }, { row: 3, i: 4, how: 'Finish the courier run in under 42 seconds' }];
export const LOOK0 = '0.0.0.0.0';
const MAX = [OUTFITS.length, POWERS.length, HEADS.length, BACKS.length, WINS.length];
export function parseLook(s: unknown): number[] { const p = String(s ?? '').split('.').map(Number); return MAX.map((n, i) => (Number.isInteger(p[i]) && p[i] >= 0 && p[i] < n ? p[i] : 0)); }
export const cleanLook = (s: unknown) => parseLook(s).join('.');
