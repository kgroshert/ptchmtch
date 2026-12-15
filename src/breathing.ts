/**
 * Support → Breathing, without the DOM: the steps of the five exercises, the run that plays them
 * against a clock (passed in, so a late timer never drifts), and the saved settings.
 */

export const EXERCISES = ["hiss", "straw", "counted", "farinelli", "catch"] as const;
export type BreathId = (typeof EXERCISES)[number];
export type StepKind = "ready" | "in" | "hold" | "out" | "rest" | "free";
/** A sound to play at `at`: a phase starting, a count within it, or the end. */
export interface Cue {
  kind: StepKind | "tick" | "done";
  at: number;
}

export interface BreathSettings {
  id: BreathId;
  /** Seconds per count. */
  beat: number;
  /** Slow hiss: target and rest (s). */
  hissSec: number;
  hissRounds: number;
  hissRest: number;
  /** Straw: minutes. */
  strawMin: number;
  /** Counted breath: the exhale (counts) and the rest (s). */
  countedOut: number;
  countedRounds: number;
  countedRest: number;
  /** Farinelli: the first round's count, minutes, and the count where it last wobbled. */
  farStart: number;
  farMin: number;
  ceiling: number | null;
  /** Catch breaths: minutes. */
  catchMin: number;
  sound: boolean;
}

export const DEFAULTS: BreathSettings = {
  id: "hiss",
  beat: 1,
  hissSec: 15,
  hissRounds: 3,
  hissRest: 20,
  strawMin: 2,
  countedOut: 8,
  countedRounds: 5,
  countedRest: 10,
  farStart: 4,
  farMin: 3,
  ceiling: null,
  catchMin: 2,
  sound: true,
};

const rests = [0, 5, 10, 15, 20, 30, 45, 60];
/** The choices for each setting (the menus list them; anything else saved falls back to the default). */
export const CHOICES = {
  beat: [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5],
  hissSec: Array.from({ length: 51 }, (_, i) => 10 + i),
  hissRounds: [1, 2, 3, 4, 5, 6],
  hissRest: rests,
  strawMin: [1, 2, 3, 4, 5],
  countedOut: [8, 12, 16],
  countedRounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  countedRest: rests,
  farStart: [3, 4, 5, 6, 7, 8, 9, 10],
  farMin: [1, 2, 3, 4, 5],
  catchMin: [1, 2, 3, 4, 5],
} satisfies Partial<Record<keyof BreathSettings, number[]>>;
export type ChoiceKey = keyof typeof CHOICES;

export function toSettings(x: unknown): BreathSettings {
  const o = (x && typeof x === "object" ? x : {}) as Partial<Record<keyof BreathSettings, unknown>>;
  const s = { ...DEFAULTS };
  if ((EXERCISES as readonly unknown[]).includes(o.id)) s.id = o.id as BreathId;
  for (const k of Object.keys(CHOICES) as ChoiceKey[]) if ((CHOICES[k] as unknown[]).includes(o[k])) s[k] = o[k] as number;
  if (typeof o.sound === "boolean") s.sound = o.sound;
  if (Number.isInteger(o.ceiling) && (o.ceiling as number) > 0) s.ceiling = o.ceiling as number;
  return s;
}

/** The low inhale before an exhale (counts), and the count down before an exercise (s). */
const INHALE = 4;
const READY_SEC = 3;

interface Step {
  kind: StepKind;
  /** Length, in units of `unit` seconds (a count, or a second). */
  n: number;
  unit: number;
  round: number;
}

/** What the singer can change while it runs: Farinelli's count doesn't grow past `cap`. */
interface Control {
  cap: number;
}

function* steps(s: BreathSettings, ctl: Control): Generator<Step> {
  const b = s.beat;
  yield { kind: "ready", n: READY_SEC, unit: 1, round: 0 };
  if (s.id === "straw") {
    yield { kind: "free", n: s.strawMin * 60, unit: 1, round: 1 };
  } else if (s.id === "hiss" || s.id === "counted") {
    const hiss = s.id === "hiss";
    const rounds = hiss ? s.hissRounds : s.countedRounds;
    const rest = hiss ? s.hissRest : s.countedRest;
    for (let r = 1; r <= rounds; r++) {
      yield { kind: "in", n: INHALE, unit: b, round: r };
      yield hiss ? { kind: "out", n: s.hissSec, unit: 1, round: r } : { kind: "out", n: s.countedOut, unit: b, round: r };
      if (rest && r < rounds) yield { kind: "rest", n: rest, unit: 1, round: r };
    }
  } else if (s.id === "farinelli") {
    let spent = 0;
    for (let r = 1; spent < s.farMin * 60 - 1e-6; r++) {
      const planned = s.farStart + r - 1;
      for (const kind of ["in", "hold", "out"] as const) {
        const step: Step = { kind, n: Math.min(planned, ctl.cap), unit: b, round: r };
        yield step;
        spent += step.n * b; // a wobble may have shortened it since
      }
    }
  } else {
    yield { kind: "in", n: INHALE, unit: b, round: 1 };
    yield { kind: "out", n: 8, unit: b, round: 1 };
    let spent = (INHALE + 8) * b;
    for (let r = 2; spent < s.catchMin * 60 - 1e-6; r++) {
      yield { kind: "in", n: 1, unit: b, round: r };
      yield { kind: "out", n: 8, unit: b, round: r };
      spent += 9 * b;
    }
  }
}

/** How full the lungs are (0..1), `p` of the way through a phase. */
export function lungAt(kind: StepKind, p: number): number {
  if (kind === "in") return p;
  if (kind === "hold") return 1;
  if (kind === "out") return 1 - p;
  return kind === "free" ? 0.7 : 0;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

export interface BreathView {
  done: boolean;
  kind: StepKind;
  label: string;
  /** The count (or the time left), large in the circle. */
  big: string;
  /** Round and time left. */
  info: string;
  lung: number;
}

type Timed = Step & { start: number };
const endOf = (s: Timed) => s.start + s.n * s.unit;
/** A tick this late (s) is left out instead of played in a burst. */
const LATE = 0.25;

/** One run of an exercise. Times are seconds on the caller's clock. */
export class BreathRun {
  private ctl: Control = { cap: Infinity };
  private gen: Generator<Step>;
  /** The step on screen, then any already begun ahead of time for its sound. */
  private queue: Timed[] = [];
  /** Counts of the last queued step that have been given out. */
  private given = 0;
  private finishedAt: number | null = null;
  private doneGiven = false;

  constructor(
    private s: BreathSettings,
    private t0: number,
  ) {
    this.gen = steps(s, this.ctl);
    this.pull(t0);
  }

  private pull(start: number): void {
    const n = this.gen.next();
    if (n.done) this.finishedAt = start;
    else this.queue.push(Object.assign(n.value, { start }));
    this.given = 0;
  }

  /** Moves on to time `t` and returns the sounds due up to `ahead` seconds later. */
  advance(t: number, ahead: number): Cue[] {
    const out: Cue[] = [];
    const to = t + ahead;
    while (this.finishedAt === null) {
      const s = this.queue[this.queue.length - 1];
      const over = endOf(s) <= t;
      for (; this.given < s.n && s.start + this.given * s.unit <= to + 1e-9; this.given++) {
        const at = s.start + this.given * s.unit;
        if (this.given === 0) {
          if (!over) out.push({ kind: s.kind, at });
        } else if (s.kind !== "rest" && s.kind !== "free" && at >= t - LATE) out.push({ kind: "tick", at });
      }
      if (endOf(s) > to + 1e-9) break;
      this.pull(endOf(s));
    }
    while (this.queue.length > 1 && endOf(this.queue[0]) <= t + 1e-9) this.queue.shift();
    if (this.finishedAt !== null && !this.doneGiven) {
      this.doneGiven = true;
      out.push({ kind: "done", at: this.finishedAt });
    }
    return out;
  }

  /** The step at time `t`. */
  private at(t: number): Timed {
    return this.queue.find((s) => t < endOf(s) - 1e-9) ?? this.queue[this.queue.length - 1];
  }

  /**
   * Farinelli: the count on screen wobbled, so it doesn't grow any more. Returns that count, or
   * null when there is none (another exercise, the lead-in, already pressed).
   */
  wobble(t: number): number | null {
    const s = this.at(t);
    if (this.s.id !== "farinelli" || s.kind === "ready" || this.ctl.cap !== Infinity) return null;
    this.ctl.cap = s.n;
    // The next round may be queued already (for its first sound).
    for (const q of this.queue) if (q.start > t) q.n = Math.min(q.n, s.n);
    return s.n;
  }

  view(t: number): BreathView {
    const s = this.at(t);
    const gone = Math.max(0, t - s.start);
    const len = s.n * s.unit;
    const left = Math.max(0, Math.ceil(len - gone - 1e-6));
    const countsUp = s.kind === "in" || s.kind === "hold" || s.kind === "out";
    return {
      done: this.finishedAt !== null && t >= this.finishedAt - 1e-9,
      kind: s.kind,
      label: this.label(s),
      big: s.kind === "free" ? clock(left) : countsUp ? String(Math.min(s.n, Math.floor(gone / s.unit + 1e-6) + 1)) : String(left),
      info: this.info(s, t),
      lung: lungAt(s.kind, Math.min(1, gone / len)),
    };
  }

  private label(s: Step): string {
    if (s.kind === "ready") return "Get ready";
    if (s.kind === "rest") return "Rest";
    if (s.kind === "free") return "Hum, sliding";
    if (s.kind === "hold") return "Hold, throat open";
    if (s.kind === "in") return this.s.id === "catch" && s.round > 1 ? "Breath!" : "Breathe in";
    return this.s.id === "farinelli" ? "Breathe out" : "sss";
  }

  private info(s: Step, t: number): string {
    if (s.round === 0 || this.s.id === "straw") return "";
    if (this.s.id === "hiss") return `Round ${s.round} of ${this.s.hissRounds}`;
    if (this.s.id === "counted") return `Round ${s.round} of ${this.s.countedRounds}`;
    const total = (this.s.id === "farinelli" ? this.s.farMin : this.s.catchMin) * 60;
    const left = Math.ceil(total - (t - this.t0 - READY_SEC) - 1e-6);
    return `Round ${s.round} · ${left > 0 ? `${clock(left)} left` : "last one"}`;
  }
}
