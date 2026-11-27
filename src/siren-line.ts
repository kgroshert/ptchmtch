/**
 * Siren strip (Support): the pure line logic. The sung pitch is kept as one point per tracker poll;
 * the line breaks where the pitch dropped out (null), where capture resumed (a gap), and where it
 * cracked (moved more than JUMP_SEMIS between two polls).
 */

/** More than this many semitones between two consecutive points is a crack (drawn red). */
export const JUMP_SEMIS = 2;
/** Strip speed: CSS pixels per second. */
export const PX_PER_SEC = 30;
/** Room above and below the voice range, semitones. */
export const MARGIN_SEMIS = 2;
/** At most this many points are kept (~10 minutes at one per 15 ms poll). */
export const MAX_POINTS = 40000;

export interface SirenPoint {
  t: number;
  midi: number | null;
  /** Capture resumed at this point (after Pause or the microphone being off). */
  gap?: true;
}

/** A stretch of consecutive pitched points, inclusive indices. */
export interface Run {
  from: number;
  to: number;
}

/**
 * Up to this many missing readings between two pitches still count as one move: the tracker's jump
 * filter reports a big jump as no pitch until it has seen it confirmed (3 readings), so an octave
 * flip arrives as pitch, null, null, pitch.
 */
export const BRIDGE_NULLS = 2;

/** A crack: the line jumps from point `from` to point `to` (more than JUMP_SEMIS apart). */
export interface Crack {
  from: number;
  to: number;
}

/** Splits the points into drawable runs, and finds the cracks (big jumps, also across a short dropout). */
export function segments(points: SirenPoint[], jump = JUMP_SEMIS): { runs: Run[]; cracks: Crack[] } {
  const runs: Run[] = [];
  const cracks: Crack[] = [];
  let open: Run | null = null;
  let last = -1;
  let nulls = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.midi === null) {
      open = null;
      nulls++;
      // Capture resumed here (after Pause or the microphone being off): never bridge across it.
      if (p.gap) last = -1;
      continue;
    }
    const prev = last >= 0 && nulls <= BRIDGE_NULLS ? points[last].midi! : null;
    const crack = !p.gap && prev !== null && Math.abs(p.midi - prev) > jump;
    if (crack) cracks.push({ from: last, to: i });
    if (open && !p.gap && !crack) open.to = i;
    else {
      open = { from: i, to: i };
      runs.push(open);
    }
    last = i;
    nulls = 0;
  }
  return { runs, cracks };
}

/**
 * The pitch span the strip shows: the voice range plus the margin, grown to fit the pitches in view
 * (with a semitone to spare), so falsetto above the voice type still shows on the strip.
 */
export function viewSpan(r: { low: number; high: number }, seen: { low: number; high: number } | null = null): { low: number; high: number } {
  const low = r.low - MARGIN_SEMIS;
  const high = r.high + MARGIN_SEMIS;
  if (!seen) return { low, high };
  return { low: Math.min(low, Math.floor(seen.low) - 1), high: Math.max(high, Math.ceil(seen.high) + 1) };
}

/** Height (px from the top) of a pitch; outside the span it runs off the edges, it is not clamped. */
export function midiToY(midi: number, low: number, high: number, h: number): number {
  return h - ((midi - low) / (high - low)) * h;
}
