/**
 * M7 cinematic timeline (pure). A sequence is built from instantaneous cues (`at`) and spans (`during`,
 * called every frame with progress 0..1). `skip()` jumps to the end: every pending cue runs once, in time
 * order, and every unfinished span gets its final call (u = 1), so a skipped intro leaves the scene in exactly
 * the state the full intro would have. Each cue runs exactly once.
 */
type Cue = { t: number; fn: () => void; done: boolean; order: number };
type Span = { t0: number; t1: number; fn: (u: number, dt: number) => void; started: boolean; done: boolean; order: number };

export class Timeline {
  private readonly cues: Cue[] = [];
  private readonly spans: Span[] = [];
  private seq = 0;
  time = 0;
  /** Optional named markers (e.g. 'walkout-red') for HUD captions / tests. */
  readonly markers: { t: number; label: string }[] = [];
  private finished = false;
  private readonly onEnd: (() => void)[] = [];

  at(t: number, fn: () => void): this {
    this.cues.push({ t, fn, done: false, order: this.seq++ });
    return this;
  }

  during(t0: number, t1: number, fn: (u: number, dt: number) => void): this {
    this.spans.push({ t0, t1: Math.max(t1, t0 + 1e-3), fn, started: false, done: false, order: this.seq++ });
    return this;
  }

  mark(t: number, label: string): this {
    this.markers.push({ t, label });
    return this;
  }

  /** Called once when the timeline completes (normally or by skip). */
  then(fn: () => void): this {
    this.onEnd.push(fn);
    return this;
  }

  get duration(): number {
    let d = 0;
    for (const c of this.cues) d = Math.max(d, c.t);
    for (const s of this.spans) d = Math.max(d, s.t1);
    return d;
  }

  get done(): boolean {
    return this.finished;
  }

  /** Label of the latest marker reached. */
  get label(): string {
    let l = '';
    for (const m of this.markers) if (m.t <= this.time) l = m.label;
    return l;
  }

  update(dt: number): void {
    if (this.finished) return;
    this.time += dt;
    const t = this.time;
    // cues and spans in creation order within the same time so scripts read top to bottom
    const due: (Cue | Span)[] = [];
    for (const c of this.cues) if (!c.done && c.t <= t) due.push(c);
    for (const s of this.spans) if (!s.done && s.t0 <= t) due.push(s);
    due.sort((x, y) => ('t' in x ? x.t : x.t0) - ('t' in y ? y.t : y.t0) || x.order - y.order);
    for (const d of due) {
      if ('fn' in d && 't' in d) {
        d.done = true;
        d.fn();
      } else {
        const s = d;
        const u = Math.min(1, (t - s.t0) / (s.t1 - s.t0));
        s.started = true;
        s.fn(u, dt);
        if (u >= 1) s.done = true;
      }
    }
    if (t >= this.duration) this.finish();
  }

  /** Jump to the end state. Safe to call at any time, any number of times. */
  skip(): void {
    if (this.finished) return;
    const pending: (Cue | Span)[] = [...this.cues.filter((c) => !c.done), ...this.spans.filter((s) => !s.done)];
    pending.sort((x, y) => ('t' in x ? x.t : x.t1) - ('t' in y ? y.t : y.t1) || x.order - y.order);
    for (const p of pending) {
      if ('t' in p) {
        p.done = true;
        p.fn();
      } else {
        p.done = true;
        p.fn(1, 0);
      }
    }
    this.time = Math.max(this.time, this.duration);
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    for (const fn of this.onEnd) fn();
  }
}
