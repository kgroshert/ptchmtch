import type { NoteEvent } from "./score";

export interface TakeSample {
  beat: number;
  /** Real time in seconds (AudioContext clock, latency-corrected), so onsets are judged independent of tempo. */
  time: number;
  midi: number | null;
}

export type NoteStatus = "good" | "close" | "off" | "missed";

export interface NoteResult {
  /** Median signed deviation in cents (positive = sharp). */
  cents: number;
  /** Share of voiced samples within tolerance. */
  inTune: number;
  /** Share of the note's duration with a detected pitch. */
  coverage: number;
  status: NoteStatus;
}

export interface Settings {
  toleranceCents: number;
  /** Treat singing in another octave as correct (e.g. a tenor part sung by an alto). */
  octaveFree: boolean;
}


/** Signed distance in cents from target, folded into ±600 when octaves don't matter. */
export function centsOff(sung: number, target: number, octaveFree: boolean): number {
  let c = (sung - target) * 100;
  if (octaveFree) c = c - 1200 * Math.round(c / 1200);
  return c;
}

export function statusColor(status: NoteStatus): string {
  return { good: "#1f9d55", close: "#d08700", off: "#d13b3b", missed: "#8a8f98" }[status];
}

/** Judges one note from the (smoothed) pitch samples sung over it. */
export function evaluate(ev: NoteEvent, samples: TakeSample[], s: Settings): NoteResult {
  const dur = ev.end - ev.start;
  // Ignore the attack and the very end, where every singer glides.
  const from = ev.start + Math.min(0.35, dur * 0.2);
  const to = ev.end - Math.min(0.15, dur * 0.1);
  const body = samples
    .filter((x) => x.beat >= from && x.beat <= to)
    .map((x) => ({ time: x.time, cents: x.midi === null ? null : centsOff(x.midi, ev.midi, s.octaveFree) }));
  const devs = body.map((x) => x.cents).filter((c): c is number => c !== null);
  const coverage = body.length ? devs.length / body.length : 0;
  if (devs.length < 3 || coverage < 0.3)
    return { cents: 0, inTune: 0, coverage, status: "missed" };

  devs.sort((a, b) => a - b);
  const cents = devs[Math.floor(devs.length / 2)];
  const inTune = devs.filter((d) => Math.abs(d) <= s.toleranceCents).length / devs.length;
  const a = Math.abs(cents);
  const status: NoteStatus = a <= s.toleranceCents ? "good" : a <= s.toleranceCents * 2 ? "close" : "off";
  return { cents, inTune, coverage, status };
}

export interface Summary {
  notes: number;
  sung: number;
  good: number;
  /** Share of the notes' total length (in beats) that was sung within tolerance, 0–1. */
  goodShare: number;
  /** Means over the sung notes, each note weighted by its length. */
  meanAbsCents: number;
  meanCents: number;
}

/** A note's weight in scores and averages: its length, so a whole note counts as much as four quarters. */
export const noteWeight = (ev: NoteEvent) => ev.end - ev.start;

/** Summarizes the scored notes among `events`; unscored events are ignored. */
export function summarize(events: NoteEvent[], resultsById: Map<number, NoteResult>): Summary {
  const scored = events.filter((ev) => resultsById.has(ev.id));
  const results = scored.map((ev) => resultsById.get(ev.id)!);
  const sungEvs = scored.filter((ev) => resultsById.get(ev.id)!.status !== "missed");
  const sung = sungEvs.map((ev) => resultsById.get(ev.id)!);
  const total = scored.reduce((a, ev) => a + noteWeight(ev), 0) || 1;
  const sungLen = sungEvs.reduce((a, ev) => a + noteWeight(ev), 0) || 1;
  const weighted = (f: (r: NoteResult) => number) =>
    sungEvs.reduce((a, ev) => a + f(resultsById.get(ev.id)!) * noteWeight(ev), 0) / sungLen;
  return {
    notes: results.length,
    sung: sung.length,
    good: sung.filter((r) => r.status === "good").length,
    goodShare: sungEvs.filter((ev) => resultsById.get(ev.id)!.status === "good").reduce((a, ev) => a + noteWeight(ev), 0) / total,
    meanAbsCents: weighted((r) => Math.abs(r.cents)),
    meanCents: weighted((r) => r.cents),
  };
}

/**
 * 0–100 for one note: 62.5% for how close the median pitch is (0¢ → full, 100¢ → none) and
 * 37.5% for how steadily it stayed within tolerance.
 */
export function noteScore(r: NoteResult | undefined): number {
  if (!r || r.status === "missed") return 0;
  const accuracy = Math.max(0, 1 - Math.abs(r.cents) / 100);
  return 100 * (0.625 * accuracy + 0.375 * r.inTune);
}

/** Score for a whole run: the note scores weighted by note length, with unsung notes counting as 0. */
export function runScore(events: NoteEvent[], results: Map<number, NoteResult>): number {
  const total = events.reduce((a, ev) => a + noteWeight(ev), 0);
  if (!total) return 0;
  return events.reduce((a, ev) => a + noteScore(results.get(ev.id)) * noteWeight(ev), 0) / total;
}

export interface WeakRange {
  /** Measure indices, inclusive. */
  from: number;
  to: number;
  /** Length-weighted note score of the range, 0–100. */
  score: number;
}

/**
 * The stretches that need the most work: bars whose (length-weighted) note score is below
 * `threshold` and below the median bar, grouped with weak neighbours into ranges of at most
 * `maxBars`, most points lost first (so a long weak passage ranks above a single bar). The median keeps ranges focused when most bars are below the threshold.
 */
export function weakRanges(
  events: NoteEvent[],
  results: Map<number, NoteResult>,
  { threshold = 60, maxBars = 4, maxRanges = 4 } = {},
): WeakRange[] {
  const bars = new Map<number, { sum: number; len: number }>();
  for (const ev of events) {
    const r = results.get(ev.id);
    if (!r) continue;
    const b = bars.get(ev.measureIndex) ?? { sum: 0, len: 0 };
    b.sum += noteScore(r) * noteWeight(ev);
    b.len += noteWeight(ev);
    bars.set(ev.measureIndex, b);
  }
  const scoreOf = (m: number) => {
    const b = bars.get(m);
    return b && b.len ? b.sum / b.len : null;
  };
  const all = [...bars.keys()].map((m) => scoreOf(m)!).sort((a, b) => a - b);
  const limit = Math.min(threshold, all[Math.floor(all.length / 2)] ?? threshold);
  const weak = (m: number) => {
    const s = scoreOf(m);
    return s !== null && s < limit;
  };
  const covered = new Set<number>();
  const out: (WeakRange & { lost: number })[] = [];
  const worstFirst = [...bars.keys()].filter(weak).sort((a, b) => scoreOf(a)! - scoreOf(b)!);
  for (const m of worstFirst) {
    if (out.length >= maxRanges) break;
    if (covered.has(m)) continue;
    let from = m;
    let to = m;
    // Grow towards the weaker neighbour while it is weak and not already listed.
    while (to - from + 1 < maxBars) {
      const left = from - 1;
      const right = to + 1;
      const canL = weak(left) && !covered.has(left);
      const canR = weak(right) && !covered.has(right);
      if (!canL && !canR) break;
      if (canL && (!canR || scoreOf(left)! <= scoreOf(right)!)) from = left;
      else to = right;
    }
    let sum = 0;
    let len = 0;
    for (let i = from; i <= to; i++) {
      covered.add(i);
      const b = bars.get(i);
      if (b) {
        sum += b.sum;
        len += b.len;
      }
    }
    out.push({ from, to, score: len ? sum / len : 0, lost: 100 * len - sum });
  }
  return out.sort((a, b) => b.lost - a.lost).map(({ from, to, score }) => ({ from, to, score }));
}

export interface Precision {
  /** Notes sung in at least two passes. */
  notes: number;
  passes: number;
  /** Mean standard deviation of a note's median pitch between passes, in cents (weighted by note length). */
  spread: number;
  /** Mean absolute deviation of each note's average pitch, in cents (weighted by note length). */
  accuracy: number;
}

/**
 * Precision (how consistently a note comes out the same between repetitions) is a different skill
 * from accuracy (how close it is on average); see Pfordresher et al. 2010.
 */
export function precision(mediansByNote: Map<number, number[]>, weightOf: (id: number) => number): Precision | null {
  let notes = 0;
  let spread = 0;
  let accuracy = 0;
  let total = 0;
  let passes = 0;
  for (const [id, v] of mediansByNote) {
    passes = Math.max(passes, v.length);
    if (v.length < 2) continue;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const variance = v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1);
    const w = weightOf(id);
    spread += Math.sqrt(variance) * w;
    accuracy += Math.abs(mean) * w;
    total += w;
    notes++;
  }
  if (!notes || !total) return null;
  return { notes, passes, spread: spread / total, accuracy: accuracy / total };
}
