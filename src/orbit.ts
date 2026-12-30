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

  constructor(private el: HTMLElement) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.dragging = true;
      if (this.pointers.size === 2) this.pinchDist = this.twoDist();
      el.classList.add('looking');
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (this.pointers.size >= 2) {
        const d = this.twoDist();
        if (this.pinchDist > 0 && d > 0) this.setDist(this.dist * (this.pinchDist / d));
        this.pinchDist = d;
        return;
      }
      this.yaw -= dx * 0.0058;
      this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch + dy * 0.0042));
    });
    const up = (e: PointerEvent) => {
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
  setDist(d: number) { this.dist = Math.max(this.minDist, Math.min(this.maxDist, d)); }
  /** Clamp the zoom / pitch range for a mode (roam allows zooming all the way into first person). */
  setLimits(minDist: number, maxDist: number, minPitch: number, maxPitch: number) {
    this.minDist = minDist; this.maxDist = maxDist; this.minPitch = minPitch; this.maxPitch = maxPitch;
    this.dist = Math.max(minDist, Math.min(maxDist, this.dist));
    this.pitch = Math.max(minPitch, Math.min(maxPitch, this.pitch));
  }
  reset(yaw: number, pitch: number, dist: number) { this.yaw = yaw; this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, pitch)); this.dist = Math.max(this.minDist, Math.min(this.maxDist, dist)); }
}
