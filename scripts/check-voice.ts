/** Offline checks for the voice setup: ranges, "My voice", and the slide/gate analysis. */
import { CHORD_LEVELS, chordRound } from "../src/chords";
import { VOICES, generateExercise, tonicFor, tonicInRange } from "../src/exercises";
import { spanOk, voiceRange } from "../src/voice";
import { checkGate, noiseGate, slideRange, type LevelFrame, type SlideFrame } from "../src/voice-analysis";
import { between, done, expect, rng } from "./check-util";

const p = { sungLow: 48, sungHigh: 77, at: "" };
{
  const r = voiceRange("mine", p);
  expect("mine range", r.low === 50 && r.high === 75 && r.spill === 0, JSON.stringify(r));
  expect("mine label", r.label === "My voice (D3–E♭5)", r.label);
  expect("closest type", r.clef === "alto", r.clef);
  const f = voiceRange("mine", null);
  expect("fallback", f.low === 55 && f.high === 74 && f.label === "My voice (not set up)", JSON.stringify(f));
  expect("type unchanged", voiceRange("tenor", p).low === 48 && voiceRange("tenor", p).spill === 2);
  expect("span ok at 16", spanOk({ sungLow: 50, sungHigh: 66, at: "" }) && !spanOk({ sungLow: 50, sungHigh: 65, at: "" }));
}
// tonicInRange with spill 2 equals today's tonicFor, for every type, key and span.
for (const v of VOICES)
  for (let k = 0; k < 12; k++)
    for (const [lo, hi] of [[0, 12], [-5, 7], [0, 4], [-3, 9]])
      expect(`tonic ${v.id} ${k} ${lo}..${hi}`, tonicInRange({ ...v, spill: 2 }, k, lo, hi) === tonicFor(v.id, k, lo, hi));
// Spill 0: inside the range whenever some placement fits.
for (const [low, high] of [[50, 62], [50, 66], [44, 80]])
  for (let k = 0; k < 12; k++)
    for (const [lo, hi] of [[0, 12], [0, 7], [-5, 7]]) {
      const fits = [...Array(100).keys()].some((m) => m % 12 === k && m + lo >= low && m + hi <= high);
      const m = tonicInRange({ low, high, spill: 0 }, k, lo, hi);
      if (fits) expect(`inside ${low}-${high} ${k} ${lo}..${hi}`, m + lo >= low && m + hi <= high, `${m}`);
    }
// The narrowest allowed range still gives a chord at every level and context: inside the range
// where one fits, at most 3 semitones past an end otherwise. Ranges of 17+ always fit.
for (const [low, high, slack] of [[55, 67, 3], [50, 67, 0], [44, 63, 0]])
  for (let lv = 0; lv < CHORD_LEVELS.length; lv++)
    for (const context of ["free", "key"] as const) {
      let ok = true;
      let why = "";
      const rand = rng(lv + 1);
      for (let i = 0; i < 240; i++) {
        try {
          const c = chordRound(lv, { context, low, high, key: i % 12, minor: i % 24 >= 12 }, rand);
          if (c.notes.some((n) => n < low - slack || n > high + slack)) (ok = false), (why = `${c.notes}`);
        } catch (e) {
          ok = false;
          why = String(e);
        }
      }
      expect(`chords in ${low}-${high} (±${slack}), level ${lv + 1} ${context}`, ok, why);
    }

{
  const mine = generateExercise("major-scale", 0, voiceRange("mine", p)).xml;
  const at = (name: string, xml: string) => xml.indexOf(`<part-name>${name}</part-name>`);
  expect("score has My voice first", at("My voice", mine) >= 0 && at("My voice", mine) < at("Soprano", mine));
  expect("score without My voice", at("My voice", generateExercise("major-scale", 0).xml) < 0);
}
// --- slide and gate analysis ---------------------------------------------
/** Frames every 12 ms along straight lines between `[t, midi]` points, with ±15 cents of jitter. */
function slide(points: [number, number][], seed = 7): SlideFrame[] {
  const rand = rng(seed);
  const out: SlideFrame[] = [];
  const end = points[points.length - 1][0];
  for (let t = 0, i = 0; t <= end; t += 0.012) {
    while (i < points.length - 2 && t > points[i + 1][0]) i++;
    const [t0, m0] = points[i];
    const [t1, m1] = points[i + 1];
    out.push({ t, midi: m0 + ((m1 - m0) * (t - t0)) / (t1 - t0 || 1) + (rand() - 0.5) * 0.3 });
  }
  return out;
}
const CLEAN: [number, number][] = [[0, 57], [3, 48], [3.25, 48], [7.25, 77], [7.5, 77], [9.5, 57]];
const same = (r: { low: number; high: number } | null, low: number, high: number) => !!r && r.low === low && r.high === high;
{
  const clean = slide(CLEAN);
  expect("clean slide", same(slideRange(clean), 48, 77), JSON.stringify(slideRange(clean)));
  let n = 0;
  const bursts = clean.map((f) => (f.midi !== null && f.midi < 52 && n++ % 10 < 3 ? { ...f, midi: f.midi + 12 } : f));
  expect("octave bursts", same(slideRange(bursts), 48, 77), JSON.stringify(slideRange(bursts)));
  const squeak = clean.map((f) => (f.t > 7.5 && f.t <= 7.6 ? { ...f, midi: 84 } : f));
  expect("squeak", slideRange(squeak)?.high === 77, JSON.stringify(slideRange(squeak)));
  const fast = slideRange(slide([[0, 57], [3, 48], [7, 77], [9, 57]]));
  expect("fast turn", between(fast?.low, 48, 49) && between(fast?.high, 76, 77), JSON.stringify(fast));
  const gaps = clean.map((f, i) => (i % 8 === 7 ? { ...f, midi: null } : f));
  expect("gaps", same(slideRange(gaps), 48, 77), JSON.stringify(slideRange(gaps)));
  const down = slideRange(slide([[0, 57], [0.3, 57], [3.3, 48], [3.55, 48]]));
  expect("one-sided", same(down, 48, 57), JSON.stringify(down));
  expect("empty", slideRange([]) === null);
}
{
  const levels = Array.from({ length: 200 }, (_, i) => -62 + (i % 10) * 0.5); // p90 = -57.5…
  const g = noiseGate(levels.map((x) => (x > -58 ? -58 : x)));
  expect("noise gate", g?.gateDb === -48, JSON.stringify(g));
  expect("noise gate clamp", noiseGate(Array(50).fill(-20))?.gateDb === -30);
  expect("noise gate too few", noiseGate(Array(10).fill(-60)) === null);
  const frames = (db: number, pitched: number): LevelFrame[] => Array.from({ length: 100 }, (_, i) => ({ db, pitched: i < pitched }));
  expect("gate ok", checkGate(-60, -48, frames(-50, 80)).kind === "ok");
  const low = checkGate(-60, -48, frames(-50, 20));
  expect("gate lowered", low.kind === "lower" && low.gateDb === -55, JSON.stringify(low));
  expect("gate too quiet", checkGate(-60, -48, frames(-57, 0)).kind === "too-quiet");
  expect("gate can't go lower", checkGate(-60, -56, frames(-50, 20)).kind === "too-quiet");
}

{
  // Review fixes: an octave error right after a breath must not shift the rest of the slide.
  const a = slide([[0, 57], [0.3, 57], [3.3, 48], [3.55, 48]], 11);
  const b = slide([[0, 48], [0.3, 48], [2.3, 62], [2.6, 62]], 12).map((f) => ({ ...f, t: f.t + 3.55 + 0.3 }));
  b[0] = { ...b[0], midi: 60 };
  const r = slideRange([...a, ...b]);
  expect("octave error after a breath", same(r, 48, 62), JSON.stringify(r));
  // A long slide stays fast enough to compute twice a second.
  const pts: [number, number][] = [[0, 57]];
  for (let k = 1; k <= 24; k++) pts.push([k * 5, k % 2 ? 45 : 75]);
  const long = slide(pts, 13);
  const t0 = performance.now();
  slideRange(long);
  const ms = performance.now() - t0;
  expect("120 s slide is quick", ms < 20, `${ms.toFixed(1)} ms for ${long.length} frames`);
  // A range never comes out backwards.
  const tiny = slideRange(slide([[0, 60], [0.22, 64]], 14));
  expect("never backwards", tiny === null || tiny.low <= tiny.high, JSON.stringify(tiny));
}

done("voice");
