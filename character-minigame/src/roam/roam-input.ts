export type Finger = { identifier: number; clientX?: number; clientY?: number; pageX?: number; pageY?: number; x?: number; y?: number };
export type TouchSample = { type: string; touches: Finger[]; changedTouches: Finger[] };
const point = (t: Finger) => ({ x: t.clientX ?? t.pageX ?? t.x ?? 0, y: t.clientY ?? t.pageY ?? t.y ?? 0 });

/** IDs own their initial role until that specific finger ends, even across screen halves. */
export class RoamInput {
  move = { x: 0, y: 0 };
  stick = { x: 82, y: 240, dx: 0, dy: 0, active: false };
  private left?: number;
  private right?: number;
  private last = { x: 0, y: 0 };
  private width = 1;
  private height = 1;
  readonly radius = 52;
  constructor(private look: (dx: number, dy: number) => void) {}
  resize(width: number, height: number) {
    this.width = width; this.height = height; this.clear();
    this.stick.x = Math.max(76, width * .12); this.stick.y = height - 90;
  }
  handle(event: TouchSample) {
    if (event.type === 'touchstart') {
      for (const t of event.changedTouches) {
        const p = point(t);
        if (p.x < this.width * .45 && this.left === undefined) {
          this.left = t.identifier; this.stick = { ...p, dx: 0, dy: 0, active: true };
        } else if (p.x >= this.width * .45 && this.right === undefined) {
          this.right = t.identifier; this.last = p;
        }
      }
    }
    if (event.type === 'touchend' || event.type === 'touchcancel') {
      for (const t of event.changedTouches) {
        if (t.identifier === this.left) this.releaseLeft();
        if (t.identifier === this.right) this.right = undefined;
      }
      // Also recover from platforms omitting changedTouches on cancellation.
      if (event.type === 'touchcancel') {
        if (event.changedTouches.length === 0) this.clear();
        if (!event.touches.some(t => t.identifier === this.left)) this.releaseLeft();
        if (!event.touches.some(t => t.identifier === this.right)) this.right = undefined;
      }
    }
    for (const t of event.touches) {
      const p = point(t);
      if (t.identifier === this.left) {
        const dx = p.x - this.stick.x, dy = p.y - this.stick.y;
        const length = Math.hypot(dx, dy), scale = Math.min(1, this.radius / Math.max(length, 1));
        this.stick.dx = dx * scale; this.stick.dy = dy * scale;
        const strength = Math.max(0, (Math.min(1, length / this.radius) - .12) / .88);
        this.move.x = length ? dx / length * strength : 0;
        this.move.y = length ? -dy / length * strength : 0;
      }
      if (t.identifier === this.right) {
        this.look((p.x - this.last.x) / this.height, (p.y - this.last.y) / this.height);
        this.last = p;
      }
    }
  }
  private releaseLeft() {
    this.left = undefined; this.move.x = this.move.y = 0;
    this.stick.dx = this.stick.dy = 0; this.stick.active = false;
  }
  clear() { this.releaseLeft(); this.right = undefined; }
  report() { return { left: this.left ?? null, right: this.right ?? null, move: { ...this.move } }; }
}
