/** Offline checks for the pitch tracker's jump filter. */
import { JumpFilter, PitchSmoother } from "../src/pitch-filter";
import { unsmoothed } from "../src/pitch";
import { segments } from "../src/siren-line";
import { findLost, type SupportFrame } from "../src/support-analysis";
import { done, expect, rng } from "./check-util";

const DT = 0.015;

function run(values: (number | null)[], f = new JumpFilter(), t0 = 0): (number | null)[] {
  return values.map((v, i) => f.push(t0 + i * DT, v));
}
const rep = <T>(v: T, n: number): T[] => Array(n).fill(v);
const eq = (a: (number | null)[], b: (number | null)[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const show = (a: (number | null)[]) => a.map((x) => (x === null ? "·" : x)).join(" ");

{
  const line = [60, 60.5, 61, 62, 61, 60, 59, 59.5];
  expect("steady", eq(run(line), line), show(run(line)));
}
{
  const out = run([60, 60, 60, 72, 60, 60]);
  expect("1-frame burst", eq(out, [60, 60, 60, null, 60, 60]), show(out));
}
{
  const out = run([60, 60, 60, 72, 72, 60, 60]);
  expect("2-frame burst", eq(out, [60, 60, 60, null, null, 60, 60]), show(out));
}
{
  const out = run([...rep(60, 10), ...rep(72, 10)]);
  expect("held leap", eq(out, [...rep(60, 10), null, null, ...rep(72, 8)]), show(out));
}
{
  const out = run([60, 60, 65, 65]);
  expect("small leap", eq(out, [60, 60, 65, 65]), show(out));
}
{
  const out = run([60, 60, 72, 79, 72, 72, 72, 72]);
  expect("wandering", eq(out, [60, 60, null, null, null, null, 72, 72]), show(out));
}
{
  const out = run([60, 60, ...rep(null, 20), 75, 75]);
  expect("fresh after pause", eq(out, [60, 60, ...rep(null, 20), 75, 75]), show(out));
}
{
  const out = run([60, 60, ...rep(null, 10), ...rep(75, 5)]);
  expect("short pause", eq(out, [60, 60, ...rep(null, 10), null, null, 75, 75, 75]), show(out));
}
{
  const f = new JumpFilter();
  run([60, 60, 60], f);
  f.reset();
  const out = run([75, 75], f, 1);
  expect("reset", eq(out, [75, 75]), show(out));
}

{
  // Review fix: a real leap whose readings flicker (no pitch every other frame) must not stay
  // locked out for the whole note; at most FRESH_SEC after the last accepted reading.
  const flicker = [...rep(60, 10), ...Array.from({ length: 60 }, (_, i) => (i % 2 ? null : 72))];
  const out = run(flicker);
  const first = out.findIndex((v, i) => i >= 10 && v === 72);
  expect("flickering leap gets through", first >= 10 && (first - 9) * DT <= 0.3 + DT, `first 72 at frame ${first}`);
}

{
  // Review fix: Support judges "no pitch" on the voice band, like the tracker's gate. A rumbly room
  // raises the full level above the gate while the voice band (and so the tracker) stays below it.
  const frames = Array.from({ length: 300 }, (_, i) => {
    const t = i * 0.01;
    const soft = t > 1 && t < 2;
    return { t, db: soft ? -40 : -30, vdb: soft ? -52 : -30, cents: soft ? null : 0 } as SupportFrame;
  });
  const lost = findLost(frames, 0, frames.length - 1, -70, undefined, false, -50);
  expect("rumble isn't 'no pitch'", lost === null, JSON.stringify(lost));
}

// --- smoothing ---
const last = (o: { time: number; midi: number | null }[]) => o[o.length - 1];
{
  const sd = (a: number[]) => {
    const m = a.reduce((x, y) => x + y, 0) / a.length;
    return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length);
  };
  const rand = rng(7);
  const sm = new PitchSmoother();
  sm.windowSec = 0.2;
  const ins: number[] = [];
  const outs: number[] = [];
  for (let i = 0; i < 400; i++) {
    const v = 60 + (rand() - 0.5) * 0.4;
    ins.push(v);
    const o = last(sm.push(i * DT, v)).midi!;
    if (i >= 20) outs.push(o);
  }
  expect("smoothing calms jitter", sd(outs) < sd(ins) / 3, `${sd(outs).toFixed(4)} vs ${sd(ins).toFixed(4)}`);

  const off = new PitchSmoother();
  off.windowSec = 0;
  let same = true;
  for (let i = 0; i < 50; i++) {
    const v = 60 + Math.sin(i);
    const o = last(off.push(i * DT, v));
    if (o.midi !== v || o.time !== i * DT) same = false;
  }
  expect("smoothing off passes through", same);

  const st = new PitchSmoother();
  st.windowSec = 0.2;
  let after = 0;
  for (let i = 0; i < 60; i++) {
    const o = last(st.push(i * DT, i < 30 ? 60 : 62));
    if (i === 30) after = o.midi!;
  }
  expect("step is sharp", after >= 61.9, `${after}`);

  const tm = new PitchSmoother();
  tm.windowSec = 0.2;
  let outT = 0;
  const ts: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i * DT;
    const o = last(tm.push(t, 60));
    if (i === 20) outT = o.time;
  }
  const tNow = 20 * DT;
  for (let i = 0; i <= 20; i++) if (i * DT >= tNow - 0.2 - 1e-9) ts.push(i * DT);
  const meanT = ts.reduce((a, b) => a + b, 0) / ts.length;
  expect("time is the mean", Math.abs(outT - meanT) < 1e-9, `${outT} vs ${meanT}`);

  const nu = new PitchSmoother();
  nu.windowSec = 0.2;
  for (let i = 0; i < 20; i++) nu.push(i * DT, 60);
  nu.push(20 * DT, null);
  expect("null restarts", last(nu.push(21 * DT, 61)).midi === 61);

  const gp = new PitchSmoother();
  gp.windowSec = 0.2;
  for (let i = 0; i < 20; i++) gp.push(i * DT, 60);
  expect("gap restarts", last(gp.push(19 * DT + 0.2, 61)).midi === 61);
}

// --- review fixes ---
for (const win of [0.2, 0.4]) {
  // A fast siren (18 semitones a second) with ordinary timer jitter: no false cracks.
  const sm = new PitchSmoother();
  sm.windowSec = win;
  const pts: { t: number; midi: number | null }[] = [];
  const jit = rng(11);
  let t = 0;
  for (let i = 0; t < 1.6; i++) {
    // 5% of polls arrive 35–65 ms late (ordinary timer jitter).
    t += jit() < 0.05 ? 0.035 + 0.03 * jit() : DT;
    for (const o of sm.push(t, 48 + 18 * t)) pts.push({ t: o.time, midi: o.midi });
  }
  expect(`fast siren has no false cracks at ${win} s`, segments(pts).cracks.length === 0, `${segments(pts).cracks.length}`);
}
{
  // A note's tail is reported up to its last reading before the silence.
  const sm = new PitchSmoother();
  sm.windowSec = 0.4;
  let lastVoiced = -1;
  let lastIn = 0;
  for (let i = 0; i < 80; i++) {
    const v = i < 60 ? 60 : null;
    if (v !== null) lastIn = i * DT;
    for (const o of sm.push(i * DT, v)) if (o.midi !== null) lastVoiced = Math.max(lastVoiced, o.time);
  }
  expect("tail is reported", Math.abs(lastVoiced - lastIn) < 1e-9, `${lastVoiced} vs ${lastIn}`);
  // Times never go backwards, tail included.
  const s2 = new PitchSmoother();
  s2.windowSec = 0.4;
  let prev = -Infinity;
  let mono = true;
  for (let i = 0; i < 200; i++) {
    const v = i % 70 < 50 ? 60 + (i % 70 < 25 ? 0 : 2) : null;
    for (const o of s2.push(i * DT, v)) {
      if (o.time < prev - 1e-12) mono = false;
      prev = o.time;
    }
  }
  expect("times stay in order", mono);
}
{
  // A legato semitone step stays sharp even at 0.4 s.
  const sm = new PitchSmoother();
  sm.windowSec = 0.4;
  let after = 0;
  for (let i = 0; i < 40; i++) {
    const o = last(sm.push(i * DT, i < 20 ? 60 : 61));
    if (i === 20) after = o.midi!;
  }
  expect("semitone step is sharp", after >= 60.95, `${after}`);
}
{
  const s = { time: 1.2, midi: 60.1, rawTime: 1.3, rawMidi: 60.4, level: 0.1, voiceLevel: 0.1 };
  const u = unsmoothed(s);
  expect("unsmoothed sample", u.time === 1.3 && u.midi === 60.4, JSON.stringify(u));
}

done("tracker");
