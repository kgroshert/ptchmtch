/**
 * The Vibrato exercise's logic, apart from drawing: the verdict for a stretch of singing
 * (Straight, Vibrato or Wobble, with the reason for a wobble), splitting the singing into held
 * notes, a hold so the shown verdict doesn't flicker, when the strip re-centres, and the label text.
 * It works on the unsmoothed pitch; the detector itself is `analyseVibrato` (thresholds there).
 */
import { midiName } from "./pitch";
import { analyseVibrato, type Vibrato } from "./vibrato";

export type WobbleReason = "too slow" | "too wide" | "too fast" | "uneven";

export interface Verdict {
  kind: "straight" | "vibrato" | "wobble";
  reasons: WobbleReason[];
  /** Swings per second (0 if no regular swing was found). */
  rate: number;
  /** Swing to either side, in cents. */
  extent: number;
}

/** A dropout longer than this (s) ends a note. */
export const NOTE_GAP_SEC = 0.15;
/** A note ends when the running median moves further than this (semitones) from the note's median. */
export const SPLIT_SEMIS = 1;
/** The strip re-centres when the running median is further than this (semitones) from the centre. */
export const RECENTRE_SEMIS = 0.5;
/** A reading this close (semitones) to an octave or two from the held note is a misreading of it. */
export const OCTAVE_SLACK = 3;
/** Window of the running median (s). */
export const MEDIAN_SEC = 0.5;
/** Shortest note that gets a label (s). */
export const LABEL_MIN_SEC = 0.9;
/** Left out of a note when judging it: the way in and the way out (s). */
export const TRIM_IN = 0.2;
export const TRIM_OUT = 0.1;
/** The live verdict waits this long into a note (s), then judges its last LIVE_SEC. */
export const LIVE_MIN_SEC = 0.8;
export const LIVE_SEC = 1.5;
/** A different verdict must persist this long (s) before it replaces the shown one. */
export const HOLD_SEC = 0.5;

/** Over this extent (cents) a swing is too wide; under this rate (per second) too slow (as in vibrato.ts). */
const WIDE_CENTS = 110;
const SLOW_HZ = 4.8;

type Point = { time: number; midi: number };

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function verdictOf(v: Vibrato): Verdict {
  const base = { rate: v.rate, extent: v.extent };
  if (v.kind === "straight") return { kind: "straight", reasons: [], ...base };
  if (v.kind === "vibrato") return { kind: "vibrato", reasons: [], ...base };
  const reasons: WobbleReason[] = [];
  if (v.kind === "unsteady") reasons.push("uneven");
  else if (v.kind === "fast") reasons.push("too fast");
  else if (v.rate > 0 && v.rate < SLOW_HZ) reasons.push("too slow");
  if (v.extent > WIDE_CENTS) reasons.push("too wide");
  return { kind: "wobble", reasons, ...base };
}

/** The verdict for a stretch of pitch; null if it is too short to say. */
export function judge(points: Point[]): Verdict | null {
  if (!points.length) return null;
  const m = median(points.map((p) => p.midi));
  const v = analyseVibrato(points.map((p) => ({ time: p.time, cents: (p.midi - m) * 100 })));
  return v ? verdictOf(v) : null;
}

export interface HeldNote {
  from: number;
  to: number;
  /** The note's median pitch. */
  midi: number;
  /** Null when the note is shorter than LABEL_MIN_SEC. */
  verdict: Verdict | null;
}

/** Splits the pitch into held notes; `push` returns a note when one has just ended. */
export class NoteSplitter {
  private cur: { from: number; points: Point[] } | null = null;
  private lastVoiced = -Infinity;

  push(t: number, midi: number | null): HeldNote | null {
    if (midi === null) {
      return this.cur && t - this.lastVoiced > NOTE_GAP_SEC ? this.finish() : null;
    }
    let done: HeldNote | null = null;
    if (this.cur && t - this.lastVoiced > NOTE_GAP_SEC) done = this.finish();
    this.lastVoiced = t;
    if (!this.cur) {
      this.cur = { from: t, points: [{ time: t, midi }] };
      return done;
    }
    const pts = this.cur.points;
    pts.push({ time: t, midi });
    // Moved to another note: the running median left the note's median.
    const recent = pts.filter((p) => p.time >= t - MEDIAN_SEC).map((p) => p.midi);
    if (pts[0].time <= t - MEDIAN_SEC && Math.abs(median(recent) - median(pts.map((p) => p.midi))) > SPLIT_SEMIS) {
      // The change happened about half a median window ago: the rest starts the new note.
      const cut = t - MEDIAN_SEC / 2;
      const rest = pts.filter((p) => p.time > cut);
      this.cur.points = pts.filter((p) => p.time <= cut);
      done = this.finish();
      this.cur = { from: rest[0].time, points: rest };
    }
    return done;
  }

  /**
   * Folds an octave misreading back into the note being held: the tracker sometimes locks onto the
   * second harmonic (or below the fundamental) for a while, and that is never part of a vibrato.
   * A reading 12 or 24 semitones (± OCTAVE_SLACK) from the note's last 0.5 s goes back to it; any
   * other move, or one after a dropout that ends the note, is left alone.
   */
  fold(t: number, midi: number): number {
    if (!this.cur || t - this.lastVoiced > NOTE_GAP_SEC) return midi;
    const ref = median(this.cur.points.filter((p) => p.time >= t - MEDIAN_SEC).map((p) => p.midi));
    const k = Math.round((midi - ref) / 12);
    return k !== 0 && Math.abs(k) <= 2 && Math.abs(midi - 12 * k - ref) <= OCTAVE_SLACK ? midi - 12 * k : midi;
  }

  /** The note being sung (null in a pause). */
  current(): { from: number; points: Point[] } | null {
    return this.cur;
  }

  /** Ends the note being sung now (at a pause), so it still gets its label. */
  end(): HeldNote | null {
    const done = this.finish();
    this.lastVoiced = -Infinity;
    return done;
  }

  reset(): void {
    this.cur = null;
    this.lastVoiced = -Infinity;
  }

  private finish(): HeldNote | null {
    const c = this.cur;
    this.cur = null;
    if (!c || !c.points.length) return null;
    const from = c.points[0].time;
    const to = c.points[c.points.length - 1].time;
    const midi = median(c.points.map((p) => p.midi));
    const verdict = to - from >= LABEL_MIN_SEC ? judge(c.points.filter((p) => p.time >= from + TRIM_IN && p.time <= to - TRIM_OUT)) : null;
    return { from, to, midi, verdict };
  }
}

/** The live verdict for the note being sung: "hold" while it's too young to judge, null when not singing. */
export function liveVerdict(note: { from: number; points: Point[] } | null, now: number): Verdict | "hold" | null {
  if (!note) return null;
  if (now - note.from < LIVE_MIN_SEC) return "hold";
  const start = Math.max(note.from + TRIM_IN, now - LIVE_SEC);
  return judge(note.points.filter((p) => p.time >= start)) ?? "hold";
}

export interface Shown {
  verdict: Verdict | null;
  /** Not singing: the last verdict, dimmed. */
  dim: boolean;
  /** A note has started but is too young to judge. */
  hold: boolean;
}

const keyOf = (v: Verdict) => `${v.kind}:${v.reasons.join(",")}`;

/** Keeps the shown verdict until a different one (with its reasons) has lasted HOLD_SEC. */
export class VerdictHold {
  private shown: Verdict | null = null;
  /** The shown verdict is fresh to replace at once (nothing shown, or after a pause or a new note). */
  private open = true;
  private cand: { key: string; since: number } | null = null;

  push(t: number, v: Verdict | "hold" | null): Shown {
    if (v === null || v === "hold") {
      this.open = true;
      this.cand = null;
      return { verdict: this.shown, dim: v === null, hold: v === "hold" };
    }
    const key = keyOf(v);
    if (this.open || !this.shown || key === keyOf(this.shown)) {
      this.shown = v;
      this.open = false;
      this.cand = null;
    } else if (this.cand?.key === key) {
      if (t - this.cand.since >= HOLD_SEC - 1e-9) {
        this.shown = v;
        this.cand = null;
      }
    } else this.cand = { key, since: t };
    return { verdict: this.shown, dim: false, hold: false };
  }

  reset(): void {
    this.shown = null;
    this.open = true;
    this.cand = null;
  }
}

/**
 * What the strip centres on, for the note at time `right` (the strip's right edge): the note being
 * sung (live), else the held note under the right edge (paused and dragged back), else `recent`
 * (the median of the last 0.5 s at the edge). The whole note's median, so a slow, wide wobble,
 * whose 0.5 s median swings by a third of its width, doesn't make the strip jump.
 */
export function centreTarget(current: { from: number; points: Point[] } | null, notes: HeldNote[], right: number, recent: number | null): number | null {
  if (current && current.points.length && right >= current.from) return median(current.points.map((p) => p.midi));
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    if (n.from <= right && right <= n.to) return n.midi;
    if (n.to < right) break;
  }
  return recent;
}

/** The strip's centre: stays until the running median is more than RECENTRE_SEMIS away, then jumps. */
export function nextCentre(centre: number | null, med: number): number {
  return centre === null || Math.abs(med - centre) > RECENTRE_SEMIS ? med : centre;
}

/** "Vibrato · 5.8/s · ±45¢", "Straight · ±8¢", "Wobble: too slow · 4.1/s · ±60¢". */
export function verdictText(v: Verdict): string {
  const width = `±${Math.round(v.extent)}¢`;
  if (v.kind === "straight") return `Straight · ${width}`;
  const word = v.kind === "vibrato" ? "Vibrato" : `Wobble: ${v.reasons.join(", ")}`;
  return v.rate > 0 ? `${word} · ${v.rate.toFixed(1)}/s · ${width}` : `${word} · ${width}`;
}

/** The label on a held note: its name, then the verdict ("G3 · Vibrato · 5.8/s · ±45¢"). */
export function labelText(n: HeldNote): string {
  const name = midiName(Math.round(n.midi));
  return n.verdict ? `${name} · ${verdictText(n.verdict)}` : name;
}
