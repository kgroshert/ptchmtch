/** Offline checks for the Siren strip's line: runs, cracks, gaps and the vertical scale. */
import { circleReading } from "../src/pitch-circle";
import { midiToY, segments, viewSpan, type SirenPoint } from "../src/siren-line";
import { done, expect } from "./check-util";

const P = (...m: (number | null)[]): SirenPoint[] => m.map((midi, i) => ({ t: i * 0.015, midi }));
const J = (x: unknown) => JSON.stringify(x);

{
  const s = segments(P(60, 61, null, 62, 63));
  expect("null splits a run", J(s.runs) === J([{ from: 0, to: 1 }, { from: 3, to: 4 }]) && s.cracks.length === 0, J(s));
}
{
  const s = segments(P(60, 63));
  expect("3 semitones is a crack", J(s.cracks) === J([{ from: 0, to: 1 }]) && J(s.runs) === J([{ from: 0, to: 0 }, { from: 1, to: 1 }]), J(s));
}
{
  const s = segments(P(60, 61));
  expect("1 semitone is not", s.runs.length === 1 && s.cracks.length === 0, J(s));
}
{
  const pts: SirenPoint[] = [{ t: 0, midi: 60 }, { t: 0.015, midi: 60, gap: true }];
  const s = segments(pts);
  expect("gap marker splits, no crack", s.runs.length === 2 && s.cracks.length === 0, J(s));
}
{
  const pts: SirenPoint[] = [];
  for (let t = 0; t <= 4; t += 0.015) pts.push({ t, midi: 48 + (24 * t) / 4 });
  const s = segments(pts);
  expect("smooth 2-octave siren", s.runs.length === 1 && s.cracks.length === 0, J(s.cracks));
}
{
  const pts: SirenPoint[] = [];
  for (let t = 0; t <= 2; t += 0.015) pts.push({ t, midi: 67 + Math.sin(2 * Math.PI * 6 * t) });
  expect("vibrato is not a crack", segments(pts).cracks.length === 0);
}
{
  const v = viewSpan({ low: 50, high: 70 });
  expect("view adds the margin", v.low === 48 && v.high === 72, J(v));
  expect("bottom edge", midiToY(48, 48, 72, 200) === 200);
  expect("top edge", midiToY(72, 48, 72, 200) === 0);
  expect("above the view runs off the top", midiToY(74, 48, 72, 200) < 0);
}

// --- review fix: the tracker's jump filter turns the first readings of a big jump into nulls ---
{
  const s = segments(P(60, null, null, 72));
  expect("octave flip through the jump filter is a crack", J(s.cracks) === J([{ from: 0, to: 3 }]) && s.runs.length === 2, J(s));
  const d = segments(P(60, null, null, 61));
  expect("a short dropout on the same pitch stays a gap", d.cracks.length === 0 && d.runs.length === 2, J(d));
  const l = segments(P(60, null, null, null, null, 72));
  expect("a longer dropout is a gap, not a crack", l.cracks.length === 0, J(l));
  const g: SirenPoint[] = [{ t: 0, midi: 60 }, { t: 5, midi: null, gap: true }, { t: 5.015, midi: 72 }];
  expect("no crack across a pause", segments(g).cracks.length === 0, J(segments(g)));
}

// --- autoscale: the view grows to fit what you sang (falsetto above a baritone range) ---
{
  const v = viewSpan({ low: 45, high: 64 }, { low: 50, high: 75.4 });
  expect("grows to fit a high note, with a semitone to spare", v.low === 43 && v.high === 77, J(v));
  const d = viewSpan({ low: 45, high: 64 }, { low: 38.6, high: 60 });
  expect("grows down too", d.low === 37 && d.high === 66, J(d));
  const n = viewSpan({ low: 45, high: 64 }, null);
  expect("nothing sung: the voice range", n.low === 43 && n.high === 66, J(n));
}

// --- the pitch circle ---
{
  const TAU = 2 * Math.PI;
  const c = circleReading(60);
  expect("circle at C", c.nearest === 60 && c.cents === 0 && c.angle === 0, J(c));
  expect("circle between notes", Math.abs(circleReading(61.5).angle - (1.5 / 12) * TAU) < 1e-9);
  const bc = circleReading(71.6);
  expect("circle at B→C", bc.nearest === 72 && bc.cents === -40 && bc.angle > (11.5 / 12) * TAU, J(bc));
  const sh = circleReading(60.4);
  expect("circle sharp", sh.nearest === 60 && sh.cents === 40, J(sh));
  const lo = circleReading(35.5).angle;
  expect("circle low notes", lo >= 0 && lo < TAU && Math.abs(lo - (11.5 / 12) * TAU) < 1e-9, `${lo}`);
}

done("siren");
