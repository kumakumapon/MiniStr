// Keep elapsed time out of saves and deterministic command logs. Track only
// matches seen from the first move in this page, even across a trip to Home.
export class PlayClock {
  private readonly elapsed = new WeakMap<object, number>();
  private active?: object;
  private start?: number;

  private tick = () => {
    if (!this.active) return;
    const now = performance.now();
    if (this.start !== undefined) {
      const ms = Math.min(120_000, now - this.start);
      this.elapsed.set(this.active, this.elapsed.get(this.active)! + ms);
    }
    this.start = document.hidden ? undefined : now;
  };

  sync(opening?: object, commandCount = 0) {
    if (opening === this.active) return;
    if (this.active) {
      this.tick();
      this.active = this.start = undefined;
      for (const event of this.events) document.removeEventListener(event, this.tick, true);
    }
    if (!opening || (commandCount && !this.elapsed.has(opening))) return;
    if (!this.elapsed.has(opening)) this.elapsed.set(opening, 0);
    this.active = opening;
    this.tick();
    for (const event of this.events) document.addEventListener(event, this.tick, true);
  }
  private readonly events = ['visibilitychange', 'pointerdown', 'keydown'];

  finish(opening: object) {
    if (opening === this.active) this.sync();
    const ms = this.elapsed.get(opening);
    return ms === undefined ? {} : { seconds: Math.round(ms / 1000) };
  }
}

export const playClock = new PlayClock();
