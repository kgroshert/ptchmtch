/** Offline checks for judging an Echo answer (splitting it into notes, and the sung pitch). */
import { judgeAnswer, isWobbly } from "../src/echo";
import { done, expect } from "./check-util";

const DT = 0.015;
type Frame = { time: number; midi: number | null };
/** Frames from [from, to, pitch] pieces; pitch is a number, a function of time, or null for silence. */
function answer(...pieces: [number, number, number | null | ((t: number) => number)][]): Frame[] {
  const fr: Frame[] = [];
  for (const [a, b, p] of pieces)
    for (let t = a; t < b - 1e-9; t += DT) fr.push({ time: t, midi: typeof p === "function" ? p(t) : p });
  return fr;
}
const strict = { toleranceCents: 25, octaveFree: false } as const;
const free = { toleranceCents: 25, octaveFree: true } as const;
const show = (r: ReturnType<typeof judgeAnswer>) =>
  r.map((n) => `${n.target}: ${n.sung?.toFixed(2)} ${n.status} ${n.from.toFixed(2)}–${n.to.toFixed(2)}`).join(" | ");

// A wrong last note that is an octave of the first target must not swallow the middle note.
{
  const fr = answer([0, 1, 60], [1, 1.1, null], [1.1, 2, 54.7], [2, 2.1, null], [2.1, 4.2, 48.3]);
  for (const s of [strict, free]) {
    const r = judgeAnswer(fr, [60, 55, 52], s);
    const ok = r[0].sung === 60 && r[0].to < 1.05 && Math.abs(r[1].sung! - 54.7) < 1e-9 && r[1].from > 1.05 && r[1].to < 2.05 && r[2].from > 2.05;
    expect(`separate notes stay separate (ignore octave ${s.octaveFree})`, ok, show(r));
  }
}

// An octave-up stretch inside a note doesn't drag its pitch sharp when octaves are ignored.
{
  const fr = answer([0, 0.4, (t) => 48 + t * 5], [0.4, 1.1, (t) => 50.2 + 0.5 * Math.sin(t * 9)], [1.1, 1.9, 62.2], [1.9, 3.4, 54], [3.4, 5, 57]);
  const r = judgeAnswer(fr, [50, 53, 57], free);
  expect("octave stretch folds into the note", r[0].status === "good" && Math.abs(r[0].cents) <= 25, show(r));
}

// Ignoring octaves, a whole answer an octave low is judged good, reported in the octave sung, and steady.
{
  const fr = answer([0, 1, 48], [1, 2, 52], [2, 3, 55]);
  const r = judgeAnswer(fr, [60, 64, 67], free);
  expect("octave low is good", r.every((n) => n.status === "good"), show(r));
  expect("octave low is reported low", r[0].sung === 48 && r[2].sung === 55, show(r));
  expect("octave low is steady", r.every((n) => !isWobbly(n, 3)), show(r));
}

// A note with an octave flicker inside is steady (the flicker is the detector, not the voice).
{
  const fr = answer([0, 0.8, 50], [0.8, 1.1, 62], [1.1, 2, 50], [2, 3, 53]);
  const r = judgeAnswer(fr, [50, 53], free);
  expect("octave flicker folds", r[0].sung === 50 && r[0].status === "good" && !isWobbly(r[0], 3), show(r));
}

// Legato with no breaks (semitone steps, sliding): still split by fit.
{
  const fr = answer([0, 0.8, 60], [0.8, 0.9, (t) => 60 + (t - 0.8) * 10], [0.9, 1.7, 61], [1.7, 1.8, (t) => 61 + (t - 1.7) * 10], [1.8, 2.6, 62]);
  const r = judgeAnswer(fr, [60, 61, 62], strict);
  expect("legato steps", r.every((n) => n.status === "good"), show(r));
}

// A breath inside a long note (more breaks than notes): the breath is the break that's crossed.
{
  const fr = answer([0, 1, 60], [1, 1.2, null], [1.2, 2, 60], [2, 2.1, null], [2.1, 3, 64], [3, 3.1, null], [3.1, 4, 67]);
  const r = judgeAnswer(fr, [60, 64, 67], strict);
  expect("breath inside a note", r.every((n) => n.status === "good") && r[0].to > 1.9 && r[1].from > 2.05, show(r));
}

// Fewer sung notes than targets: the missing one is still judged (squeezed in), not skipped silently.
{
  const fr = answer([0, 1, 60], [1, 1.1, null], [1.1, 2, 67]);
  const r = judgeAnswer(fr, [60, 64, 67], strict);
  expect("fewer notes", r[0].status === "good" && r[2].status === "good" && r[1].status !== "good", show(r));
}

done("echo");
