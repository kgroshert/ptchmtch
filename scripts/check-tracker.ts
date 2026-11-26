/** Offline checks for the pitch tracker's jump filter. */
import { JumpFilter } from "../src/pitch-filter";
import { findLost, type SupportFrame } from "../src/support-analysis";
import { done, expect } from "./check-util";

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

done("tracker");
