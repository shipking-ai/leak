// Free-look orbit input: mouse drag, touch drag and wheel / pinch zoom on the game canvas.
// Only records yaw / pitch / distance; the camera rig in main.ts applies them in roam and in fights.
export class OrbitLook {
  yaw = 0;
  pitch = 0.24;
  dist = 5.0;
  minDist = 2.1;
  maxDist = 11.0;
  minPitch = 0.02;
  maxPitch = 1.12;
  dragging = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  /** Seconds since the player last turned the view by hand. The first-person camera waits for this before it turns by itself. */
  quiet = 9;
  /** Finger on the open screen: true on a tap or a still hold, false when it lifts. */
  onHit: ((down: boolean) => void) | null = null;
  private press = { id: -1, x: 0, y: 0, hit: false, timer: 0 };
  private strike() { if (this.press.id < 0 || this.press.hit) return; this.press.hit = true; this.onHit?.(true); }
  private endPress(tap: boolean) { const p = this.press; if (p.id < 0) return; clearTimeout(p.timer); if (tap) this.strike(); p.id = -1; if (p.hit) this.onHit?.(false); }

  constructor(private el: HTMLElement) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (e.pointerType === 'touch') {
        e.preventDefault();
        if (this.pointers.size > 1) this.endPress(false);
        else this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, hit: false, timer: window.setTimeout(() => this.strike(), 170) };
      }
      this.dragging = true;
      if (this.pointers.size === 2) this.pinchDist = this.twoDist();
      el.classList.add('looking');
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (e.pointerId === this.press.id && !this.press.hit && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 12) this.endPress(false);
      if (this.pointers.size >= 2) {
        const d = this.twoDist();
        if (this.pinchDist > 0 && d > 0) this.setDist(this.dist * (this.pinchDist / d));
        this.pinchDist = d;
        return;
      }
      if (Math.abs(dx) + Math.abs(dy) > 1.5) this.quiet = 0;
      this.yaw -= dx * 0.0058;
      this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch + dy * 0.0042));
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.press.id) this.endPress(e.type === 'pointerup');
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (this.pointers.size === 0) { this.dragging = false; el.classList.remove('looking'); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setDist(this.dist * Math.exp(e.deltaY * 0.0011));
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private twoDist(): number {
    const a = [...this.pointers.values()];
    return a.length < 2 ? 0 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
  }
  /** This mode has a first-person view: zooming in close snaps to it, one notch out leaves it again. */
  eyes = false;
  get first() { return this.eyes && this.dist < 0.5; }
  toggleFirst() { if (this.eyes) this.dist = this.first ? 4.6 : 0.3; }
  setDist(d: number) {
    if (this.eyes) { if (this.first) d = d > 0.4 ? 2.5 : Math.max(0.3, d); else if (d < 1.9) d = 0.3; }
    this.dist = Math.max(this.minDist, Math.min(this.maxDist, d));
  }
  /** Clamp the zoom / pitch range for a mode (roam allows zooming all the way into first person). */
  setLimits(minDist: number, maxDist: number, minPitch: number, maxPitch: number, eyes = false) {
    this.eyes = eyes;
    this.minDist = minDist; this.maxDist = maxDist; this.minPitch = minPitch; this.maxPitch = maxPitch;
    this.dist = Math.max(minDist, Math.min(maxDist, this.dist));
    this.pitch = Math.max(minPitch, Math.min(maxPitch, this.pitch));
  }
  reset(yaw: number, pitch: number, dist: number) { this.yaw = yaw; this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, pitch)); this.dist = Math.max(this.minDist, Math.min(this.maxDist, dist)); }
}
