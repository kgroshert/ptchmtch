/**
 * Analysis for the voice setup wizard, free of the DOM: the microphone threshold from the room's
 * quiet, the check that a held note shows a pitch, and the sung range from a slide down and up.
 */

/** The threshold sits this far above the room's noise; it stays within these limits (dB). */
export const GATE_MARGIN_DB = 10;
export const GATE_MIN_DB = -75;
export const GATE_MAX_DB = -30;
/** A level this far above the noise counts as voice. */
export const VOICED_DB = 6;
/** A range end counts only if the voice stayed there this long (s). */
export const HOLD_SEC = 0.2;
/** Readings are smoothed with a median over this long (s). */
const SMOOTH_SEC = 0.15;
/** A hold window may not have a gap in pitch longer than this (s). */
const MAX_GAP_SEC = 0.05;

const clampGate = (db: number) => Math.min(GATE_MAX_DB, Math.max(GATE_MIN_DB, Math.round(db)));

/** The value at fraction `q` of the sorted values (nearest rank, rounded down). */
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The room's noise (loudest tenth of the quiet) and the threshold above it; null if too few levels. */
export function noiseGate(levelsDb: number[]): { noiseDb: number; gateDb: number } | null {
  if (levelsDb.length < 20) return null;
  const noiseDb = quantile(levelsDb, 0.9);
  return { noiseDb, gateDb: clampGate(noiseDb + GATE_MARGIN_DB) };
}

export interface LevelFrame {
  db: number;
  /** The tracker found a pitch in this frame. */
  pitched: boolean;
}

export type GateCheck = { kind: "ok" } | { kind: "lower"; gateDb: number } | { kind: "too-quiet" };

/**
 * Whether a held note shows a pitch with the threshold at `gateDb`. If the voice is clearly there
 * but mostly without pitch, the threshold is too high: it moves halfway down to the noise from the
 * voice's quiet end. If the voice is barely above the noise, no threshold helps.
 */
export function checkGate(noiseDb: number, gateDb: number, frames: LevelFrame[]): GateCheck {
  const voiced = frames.filter((f) => f.db >= noiseDb + VOICED_DB);
  if (voiced.length < 20) return { kind: "too-quiet" };
  if (voiced.filter((f) => f.pitched).length >= voiced.length / 2) return { kind: "ok" };
  const lower = clampGate((noiseDb + quantile(voiced.map((f) => f.db), 0.25)) / 2);
  return lower <= gateDb - 1 ? { kind: "lower", gateDb: lower } : { kind: "too-quiet" };
}

export interface SlideFrame {
  /** Seconds (any origin). */
  t: number;
  /** Fractional MIDI pitch, or null where no pitch was found. */
  midi: number | null;
}

/**
 * The lowest and highest note of a slide (whole semitones), or null if no stretch held long enough.
 * Octave errors are folded by continuity (a slide can't jump an octave between frames), the track is
 * smoothed, and each end is where the voice stayed for HOLD_SEC: the lowest pitch it stayed at or
 * below that long, and the highest it stayed at or above. Short cracks and squeaks don't count.
 */
export function slideRange(frames: SlideFrame[]): { low: number; high: number } | null {
  const pts = frames.filter((f): f is { t: number; midi: number } => f.midi !== null);
  // Fold each reading to within half an octave of the recent median, or after a breath of the
  // last reading before it (a lone octave error right after a pause must not become the reference).
  const folded: { t: number; m: number }[] = [];
  for (const f of pts) {
    const recent = [];
    for (let j = folded.length - 1; j >= 0 && folded[j].t >= f.t - HOLD_SEC; j--) recent.push(folded[j].m);
    const ref = recent.length ? median(recent) : folded.length ? folded[folded.length - 1].m : null;
    folded.push({ t: f.t, m: ref === null ? f.midi : f.midi - 12 * Math.round((f.midi - ref) / 12) });
  }
  // Median smoothing over a sliding window (the frames are in time order).
  const smooth: number[] = [];
  for (let i = 0, a = 0, b = 0; i < folded.length; i++) {
    while (folded[a].t < folded[i].t - SMOOTH_SEC / 2) a++;
    while (b < folded.length && folded[b].t <= folded[i].t + SMOOTH_SEC / 2) b++;
    const w: number[] = [];
    for (let j = a; j < b; j++) w.push(folded[j].m);
    smooth.push(median(w));
  }
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < folded.length; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    let n = 0;
    let ok = true;
    let j = i;
    for (; j < folded.length && folded[j].t <= folded[i].t + HOLD_SEC; j++) {
      if (j > i && folded[j].t - folded[j - 1].t > MAX_GAP_SEC) ok = false;
      lo = Math.min(lo, smooth[j]);
      hi = Math.max(hi, smooth[j]);
      n++;
    }
    // The window must cover the whole hold (not run off the end).
    if (!ok || n < 5 || folded[j - 1].t < folded[i].t + HOLD_SEC - MAX_GAP_SEC) continue;
    low = Math.min(low, hi);
    high = Math.max(high, lo);
  }
  // Too little held to tell the ends apart (the window extremes cross): no range.
  if (low === Infinity || low > high) return null;
  return { low: Math.round(low), high: Math.round(high) };
}
