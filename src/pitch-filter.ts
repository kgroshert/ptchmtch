/**
 * The tracker's jump filter: phone microphones in particular report short bursts an octave (or a
 * fifth) off. A reading far from the current pitch only counts once a few readings in a row agree
 * on it; until then those frames report no pitch (rather than holding the old note, which would
 * draw a line that wasn't sung). After a pause, a new note may start anywhere at once.
 */

/** A move larger than this (semitones) from the current pitch is a jump. */
export const JUMP_ST = 7;
/** Readings of a pending jump must stay this close (semitones) to each other. */
export const AGREE_ST = 3;
/** This many agreeing readings in a row confirm a jump. */
export const CONFIRM = 3;
/**
 * This long (s) after the last accepted reading, the next reading starts fresh: after a pause, and
 * also as a cap on how long a real leap with flickering readings can be held back.
 */
export const FRESH_SEC = 0.3;

export class JumpFilter {
  private stable: number | null = null;
  private lastAcceptAt = -Infinity;
  private pending: number | null = null;
  private count = 0;

  /** Takes a reading (fractional MIDI, or null) at time `t` (s); returns what to report. */
  push(t: number, midi: number | null): number | null {
    if (midi === null) {
      this.pending = null;
      this.count = 0;
      return null;
    }
    const fresh = this.stable === null || t - this.lastAcceptAt >= FRESH_SEC;
    if (fresh || Math.abs(midi - this.stable!) <= JUMP_ST) return this.accept(t, midi);
    if (this.pending !== null && Math.abs(midi - this.pending) <= AGREE_ST) this.count++;
    else this.count = 1;
    this.pending = midi;
    return this.count >= CONFIRM ? this.accept(t, midi) : null;
  }

  reset(): void {
    this.stable = null;
    this.lastAcceptAt = -Infinity;
    this.pending = null;
    this.count = 0;
  }

  private accept(t: number, midi: number): number {
    this.stable = midi;
    this.lastAcceptAt = t;
    this.pending = null;
    this.count = 0;
    return midi;
  }
}

/**
 * Pitch smoothing (Settings → Pitch detection): a moving average over the last `windowSec`
 * seconds, like a tuner's needle. Each result is reported at the mean time of the readings it
 * averages, so lines stay aligned with notes. The average starts over at a gap, a dropout, or a
 * change of more than SMOOTH_RESTART_CENTS (a new note or a crack), so steps stay sharp.
 */
export const SMOOTH_RESTART_CENTS = 150;
export const SMOOTH_GAP_SEC = 0.1;

export class PitchSmoother {
  private win = 0;
  private ts: number[] = [];
  private ms: number[] = [];
  private sumT = 0;
  private sumM = 0;
  private lastT = -Infinity;

  get windowSec(): number {
    return this.win;
  }

  set windowSec(s: number) {
    this.win = Math.max(0, s);
    this.reset();
  }

  /** Takes a reading at time `t`; returns the smoothed reading and the time it describes. */
  push(t: number, midi: number | null): { time: number; midi: number | null } {
    const gap = t - this.lastT > SMOOTH_GAP_SEC;
    this.lastT = t;
    if (this.win <= 0) return { time: t, midi };
    if (midi === null) {
      this.clear();
      return { time: t, midi: null };
    }
    if (this.ts.length && (gap || Math.abs(midi - this.sumM / this.ms.length) * 100 > SMOOTH_RESTART_CENTS)) this.clear();
    this.ts.push(t);
    this.ms.push(midi);
    this.sumT += t;
    this.sumM += midi;
    while (this.ts[0] < t - this.win - 1e-9) {
      this.sumT -= this.ts.shift()!;
      this.sumM -= this.ms.shift()!;
    }
    const n = this.ts.length;
    return { time: this.sumT / n, midi: this.sumM / n };
  }

  reset(): void {
    this.clear();
    this.lastT = -Infinity;
  }

  private clear(): void {
    this.ts = [];
    this.ms = [];
    this.sumT = 0;
    this.sumM = 0;
  }
}
