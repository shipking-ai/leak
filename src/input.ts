// Keyboard and touch controls. Produces 8-bit input masks per fixed simulation tick.
import { IN_AIR_DASH, IN_AWAKEN, IN_BLOCK, IN_BREAK, IN_DASH, IN_HEAVY, IN_JUMP, IN_LEFT, IN_LIGHT, IN_RIGHT } from './sim';

// Shared controls for every fighter: A/D move, Space jump, J light, K heavy, L dash,
// Shift air-dash, S block/parry, Q Awaken, E breaker. P2 mirrors on arrows + 1/2/3/4/5
// (ArrowUp jumps; 3 in the air is the once-per-jump air-dash).
const P1_BINDINGS: Record<string, number> = {
  KeyA: IN_LEFT, KeyD: IN_RIGHT, KeyS: IN_BLOCK,
  KeyJ: IN_LIGHT, Space: IN_JUMP, KeyK: IN_HEAVY, KeyL: IN_DASH, ShiftLeft: IN_AIR_DASH, ShiftRight: IN_AIR_DASH,
  KeyQ: IN_AWAKEN, KeyE: IN_BREAK,
};
const P2_BINDINGS: Record<string, number> = {
  ArrowLeft: IN_LEFT, ArrowRight: IN_RIGHT, ArrowDown: IN_BLOCK, ArrowUp: IN_JUMP,
  Digit1: IN_LIGHT, Numpad1: IN_LIGHT, Digit2: IN_HEAVY, Numpad2: IN_HEAVY,
  Digit3: IN_DASH, Numpad3: IN_DASH, Digit4: IN_AWAKEN, Numpad4: IN_AWAKEN,
  Digit5: IN_BREAK, Numpad5: IN_BREAK, Numpad0: IN_AWAKEN, Enter: IN_BREAK,
};
const HELD_MASK = IN_LEFT | IN_RIGHT | IN_BLOCK;

export class InputManager {
  private down = new Set<string>();
  private pressed: [number, number] = [0, 0];
  private touchHeld = 0;
  private touchPressed = 0;
  touchEnabled = false;
  onGesture: (() => void) | null = null;
  private stickPointer = -1;
  private btnPointers = new Map<number, { bit: number; el: HTMLElement }>();
  private stickEl: HTMLElement | null = null;
  private knobEl: HTMLElement | null = null;
  private direction = 0;
  private stick2D = { x: 0, y: 0 };
  private pressedKeys = new Set<string>();

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.onGesture?.();
      if (this.isGameKey(e.code)) e.preventDefault();
      this.down.add(e.code);
      this.pressedKeys.add(e.code);
      const p1 = P1_BINDINGS[e.code] ?? 0, p2 = P2_BINDINGS[e.code] ?? 0;
      if (p1 & ~HELD_MASK) this.pressed[0] |= p1;
      if (p2 & ~HELD_MASK) this.pressed[1] |= p2;
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => { this.down.clear(); this.releaseTouch(); });
    window.addEventListener('pointerdown', () => this.onGesture?.(), { passive: true });
  }

  private isGameKey(code: string): boolean {
    return code in P1_BINDINGS || code in P2_BINDINGS || code === 'ArrowUp' || code === 'ArrowDown';
  }

  /** Call once after the UI markup exists. */
  setupTouch(touchLayer: HTMLElement, onInteract?: () => void) {
    this.stickEl = touchLayer.querySelector('#stick');
    this.knobEl = touchLayer.querySelector('#stick-knob');
    const stick = this.stickEl;
    if (stick) {
      const moveStick = (e: PointerEvent) => {
        if (e.pointerId !== this.stickPointer) return;
        const r = stick.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let dx = (e.clientX - cx) / (r.width * 0.36);
        let dy = (e.clientY - cy) / (r.width * 0.36);
        dx = Math.max(-1, Math.min(1, dx)); dy = Math.max(-1, Math.min(1, dy));
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        this.stick2D.x = dx; this.stick2D.y = -dy;
        if (this.knobEl) this.knobEl.style.transform = `translate(${dx * r.width * 0.24}px, ${dy * r.width * 0.24}px)`;
        const nd = dx < -0.26 ? -1 : dx > 0.26 ? 1 : 0;
        if (nd !== this.direction) {
          this.direction = nd;
          this.touchHeld &= ~(IN_LEFT | IN_RIGHT);
          if (nd < 0) this.touchHeld |= IN_LEFT; else if (nd > 0) this.touchHeld |= IN_RIGHT;
        }
      };
      const endStick = (e: PointerEvent) => {
        if (e.pointerId !== this.stickPointer) return;
        this.stickPointer = -1; this.direction = 0;
        this.stick2D.x = 0; this.stick2D.y = 0;
        this.touchHeld &= ~(IN_LEFT | IN_RIGHT);
        if (this.knobEl) this.knobEl.style.transform = 'translate(0px, 0px)';
      };
      stick.addEventListener('pointerdown', (e) => {
        if (this.stickPointer !== -1) return;
        e.preventDefault(); this.onGesture?.(); onInteract?.();
        this.stickPointer = e.pointerId;
        try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        moveStick(e);
      });
      stick.addEventListener('pointermove', moveStick);
      stick.addEventListener('pointerup', endStick);
      stick.addEventListener('pointercancel', endStick);
    }
    touchLayer.querySelector('#tbtn-jump')?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onGesture?.(); this.pressedKeys.add('Space'); });
    touchLayer.querySelectorAll<HTMLElement>('.tbtn').forEach((btn) => {
      const name = btn.dataset.t ?? '';
      const bit = name === 'light' ? IN_LIGHT : name === 'heavy' ? IN_HEAVY : name === 'dash' ? IN_DASH : name === 'block' ? IN_BLOCK : name === 'awaken' ? IN_AWAKEN : name === 'break' ? IN_BREAK : 0;
      if (!bit) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); this.onGesture?.(); onInteract?.();
        try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        this.btnPointers.set(e.pointerId, { bit, el: btn });
        btn.classList.add('down');
        if (bit & HELD_MASK) this.touchHeld |= bit; else this.touchPressed |= bit;
      });
      const up = (e: PointerEvent) => {
        const rec = this.btnPointers.get(e.pointerId);
        if (!rec || rec.el !== btn) return;
        this.btnPointers.delete(e.pointerId);
        btn.classList.remove('down');
        if (rec.bit & HELD_MASK) {
          let still = false;
          for (const b of this.btnPointers.values()) if (b.bit === rec.bit) still = true;
          if (!still) this.touchHeld &= ~rec.bit;
        }
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  releaseTouch() {
    this.touchHeld = 0; this.touchPressed = 0; this.direction = 0; this.stickPointer = -1; this.btnPointers.clear(); this.stick2D.x = 0; this.stick2D.y = 0;
    if (this.knobEl) this.knobEl.style.transform = 'translate(0px, 0px)';
    document.querySelectorAll('.tbtn.down').forEach((el) => el.classList.remove('down'));
  }

  /** Admin auto-fight: plays the duel whenever the player is not pressing anything. */
  brain: (() => number) | null = null;
  /** First person turns left / right into back / forward. */
  remap: ((mask: number) => number) | null = null;
  /** Returns the input mask for this tick for player 0 (P1) or 1 (P2). */
  getMask(player: 0 | 1, includeTouch = true): number {
    let mask = 0;
    const map = player === 0 ? P1_BINDINGS : P2_BINDINGS;
    for (const code of this.down) {
      const bit = map[code] ?? 0;
      if (bit & HELD_MASK) mask |= bit;
    }
    mask |= this.pressed[player];
    this.pressed[player] = 0;
    if (player === 0 && includeTouch && this.touchEnabled) {
      mask |= this.touchHeld | this.touchPressed;
      this.touchPressed = 0;
    }
    if (player === 0 && !mask && this.brain) return this.brain();
    return player === 0 && this.remap ? this.remap(mask) : mask;
  }

  clearPressed() { this.pressed[0] = 0; this.pressed[1] = 0; this.touchPressed = 0; this.pressedKeys.clear(); }
  anyDown(...codes: string[]): boolean { return codes.some((c) => this.down.has(c)); }
  /** 2D joystick vector for free roam; y is forward. */
  getMove2D(): { x: number; y: number } { return this.stick2D; }
  /** Clears one-frame key presses so they can be used as roam commands. */
  consumeKey(code: string): boolean { if (this.pressedKeys.has(code)) { this.pressedKeys.delete(code); return true; } return false; }
  /** A tap on the open screen is a light attack. */
  tapHit() { this.touchPressed |= IN_LIGHT; }
  /** True once per touch press of LIGHT / HEAVY (used in ROAM as the attack that starts a duel). */
  consumeRoamAttack(): boolean {
    const hit = (this.touchPressed & (IN_LIGHT | IN_HEAVY)) !== 0;
    if (hit) this.touchPressed = 0;
    return hit;
  }
}
