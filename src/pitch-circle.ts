/**
 * A chromatic pitch circle: the twelve notes on a ring (C at the top, clockwise), the nearest note
 * lit, a mark at the exact pitch, and the note with its octave big in the centre. One turn is one
 * octave. Knows nothing about the page it sits on: feed it pitches and render it each frame.
 */

const TAU = 2 * Math.PI;

/** Where a (fractional) MIDI pitch sits on the circle: the nearest note, cents from it, and the angle (radians from the top, clockwise). */
export function circleReading(midi: number): { nearest: number; cents: number; angle: number } {
  const nearest = Math.round(midi);
  return { nearest, cents: Math.round((midi - nearest) * 100), angle: ((((midi % 12) + 12) % 12) / 12) * TAU };
}
