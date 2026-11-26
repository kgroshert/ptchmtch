/** Offline checks for the Resonance spectrogram: spectrum, log rows, colour bytes, sections. */
import { byteToDb, column, dbToByte, freqRow, viewRange, rowFreq, rowMap, Sections, SignalBuffer, spectrum, WINDOW, type SectionLabel, type Spectrum } from "../src/spectrum";
import { between, done, expect, rng } from "./check-util";

const SR = 48000;

function tone(f0: number, amps: (k: number) => number, { n = WINDOW, seed = 1 } = {}): Float64Array {
  const rand = rng(seed);
  const x = new Float64Array(n);
  for (let k = 1; k * f0 < 8000; k++) {
    const a = amps(k);
    if (!a) continue;
    const ph = rand() * Math.PI * 2;
    for (let i = 0; i < n; i++) x[i] += a * Math.sin((2 * Math.PI * k * f0 * i) / SR + ph);
  }
  return x.map((v) => v * 0.1);
}
const inv = (k: number) => 1 / k;
const brightest = (c: Uint8Array) => c.reduce((b, v, i) => (v > c[b] ? i : b), 0);

// --- SignalBuffer (ported) ---
for (const size of [1024, 2048, 4096]) {
  const stream = tone(180, inv, { n: 20000, seed: 3 });
  const buf = new SignalBuffer();
  const step = Math.min(720, size);
  let ok = true;
  for (let end = size; end <= stream.length; end += step) buf.push(Float32Array.from(stream.subarray(end - size, end)), end / SR, SR);
  const last = Math.floor((stream.length - size) / step) * step + size;
  const w = buf.window();
  if (!w) ok = false;
  else for (let i = 0; i < WINDOW; i++) if (Math.abs(w[i] - Math.fround(stream[last - WINDOW + i])) > 1e-9) ok = false;
  expect(`buffer from ${size} windows`, ok);
}
{
  const stream = tone(180, inv, { n: 30000, seed: 4 });
  const buf = new SignalBuffer();
  const jitter = rng(5);
  let end = 2048;
  for (; end <= stream.length; end += 720) {
    const off = jitter() < 0.3 ? (jitter() < 0.5 ? -128 : 128) : 0;
    buf.push(Float32Array.from(stream.subarray(end - 2048, end)), (end + off) / SR, SR);
  }
  end -= 720;
  const w = buf.window()!;
  let worst = 0;
  for (let i = 0; i < WINDOW; i++) worst = Math.max(worst, Math.abs(w[i] - Math.fround(stream[end - WINDOW + i])));
  expect("buffer survives jittered timestamps", worst < 1e-6, `${worst}`);
}

// --- rows and columns ---
const ROWS = 200;
{
  const s = spectrum(tone(440, (k) => (k === 1 ? 1 : 0)), SR);
  const r = brightest(column(s, rowMap(ROWS, s.binHz, s.db.length)));
  const want = Math.floor(freqRow(440, ROWS));
  expect("sine lands in its row", Math.abs(r - want) <= 1, `${r} vs ${want}`);
}
{
  const s = spectrum(tone(220, (k) => (k === 1 || k === 12 ? 1 : 0)), SR);
  const c = column(s, rowMap(ROWS, s.binHz, s.db.length));
  const lo = brightest(c.map((v, i) => (i < freqRow(1000, ROWS) ? v : 0)));
  const hi = brightest(c.map((v, i) => (i >= freqRow(1000, ROWS) ? v : 0)));
  const want = freqRow(2640, ROWS) - freqRow(220, ROWS);
  expect("two sines", Math.abs(hi - lo - want) <= 2, `${hi - lo} vs ${want.toFixed(1)}`);
}
{
  let mono = true;
  for (let r = 0; r < ROWS; r++) if (!(rowFreq(r + 1, ROWS) > rowFreq(r, ROWS))) mono = false;
  expect("row edges", rowFreq(0, ROWS) === 80 && Math.abs(rowFreq(ROWS, ROWS) - 6000) < 1e-6 && mono);
  const m = rowMap(300, SR / WINDOW, WINDOW / 2 + 1);
  let empty = 0;
  for (let r = 0; r < 300; r++) if (m.to[r] < m.from[r]) empty++;
  expect("rowMap has no empty rows", empty === 0, `${empty}`);
}
{
  const binHz = SR / WINDOW;
  const db = new Float64Array(WINDOW / 2 + 1).fill(-120);
  const bin = Math.round(3000 / binHz);
  db[bin] = -30;
  const s: Spectrum = { db, binHz };
  const c = column(s, rowMap(300, binHz, db.length));
  expect("single-bin peak kept", Math.abs(Math.max(...c) - dbToByte(-30)) <= 1, `${Math.max(...c)}`);
}
{
  const binHz = SR / WINDOW;
  const at = (v: number) => column({ db: new Float64Array(WINDOW / 2 + 1).fill(v), binHz }, rowMap(10, binHz, WINDOW / 2 + 1))[5];
  expect("colour mapping", at(-120) === 0 && at(0) === 255 && at(-150) === 0 && at(10) === 255, `${at(-120)} ${at(0)} ${at(-150)} ${at(10)}`);
}

// --- sections ---
const L = (tag: string): SectionLabel => ({ tag, vowel: "a", midi: 63 });
function feed(sec: Sections, spans: [number, boolean][], label = L("tight"), dt = 0.015): number {
  let t = 0;
  for (const [dur, pitched] of spans) for (const end = t + dur; t < end - 1e-9; t += dt) sec.push(t, pitched, label);
  // Plenty of silence at the end closes the last section.
  for (const end = t + 1; t < end; t += dt) sec.push(t, false, label);
  return t;
}
{
  const s = new Sections();
  feed(s, [[1, true], [0.6, false], [1, true]]);
  expect("two sections", s.list.length === 2 && s.list.every((x) => x.label?.tag === "tight"), JSON.stringify(s.list));
}
{
  const s = new Sections();
  feed(s, [[1, true], [0.3, false], [1, true]]);
  expect("short silence doesn't split", s.list.length === 1, JSON.stringify(s.list));
}
{
  const s = new Sections();
  feed(s, [[0.3, true]]);
  expect("blip gets no label", s.list.length === 1 && s.list[0].label === null, JSON.stringify(s.list));
}
{
  const s = new Sections();
  s.quietUntil(0.5);
  feed(s, [[1, true]]);
  expect("quiet while the note plays", s.list.length === 1 && s.list[0].start >= 0.5, JSON.stringify(s.list));
}
{
  const s = new Sections();
  let t = 0;
  for (; t < 0.5; t += 0.015) s.push(t, true, L("tight"));
  for (; t < 1; t += 0.015) s.push(t, true, L("loose jaw"));
  for (; t < 2; t += 0.015) s.push(t, false, L("loose jaw"));
  expect("label from the start", s.list.length === 1 && s.list[0].label?.tag === "tight", JSON.stringify(s.list));
  expect("section end is the last pitched sample", between(s.list[0].end, 0.97, 1), `${s.list[0].end}`);
}

// --- speed ---
{
  const x = tone(220, inv);
  const s0 = spectrum(x, SR);
  const map = rowMap(300, s0.binHz, s0.db.length);
  column(spectrum(x, SR), map);
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) column(spectrum(x, SR), map);
  const ms = (performance.now() - t0) / 100;
  expect("column fast enough", ms <= 3, `${ms.toFixed(2)} ms`);
}

// --- review fix: no garbage per poll (reused buffers give the same results) ---
{
  const x = tone(220, inv);
  const plain = spectrum(x, SR);
  const scratch = { re: new Float64Array(WINDOW), im: new Float64Array(WINDOW), db: new Float64Array(WINDOW / 2 + 1) };
  const a = spectrum(x, SR, scratch);
  spectrum(tone(330, inv), SR, scratch);
  const b = spectrum(x, SR, scratch);
  let same = a.db === scratch.db && b.db === scratch.db;
  for (let k = 0; k < plain.db.length; k++) if (Math.abs(plain.db[k] - b.db[k]) > 1e-9) same = false;
  expect("spectrum reuses scratch", same);
  const buf = new SignalBuffer();
  const stream = tone(180, inv, { n: 10000, seed: 6 });
  for (let end = 2048; end <= stream.length; end += 720) buf.push(Float32Array.from(stream.subarray(end - 2048, end)), end / SR, SR);
  const out = new Float64Array(WINDOW);
  const w1 = buf.window();
  const w2 = buf.window(out);
  let eq = w2 === out;
  for (let i = 0; i < WINDOW; i++) if (w1![i] !== w2![i]) eq = false;
  expect("window reuses its output", eq);
}

// --- colours: the old scale (top -20 dB, 80 dB span); a louder voice lifts the top so it doesn't clip ---
{
  const r = viewRange(dbToByte(-8));
  expect("loud voice lifts the top", Math.abs(byteToDb(r.hi) - -8) < 0.5, `${byteToDb(r.hi)}`);
  expect("view spans 80 dB", Math.abs(byteToDb(r.hi) - byteToDb(r.lo) - 80) < 1, `${byteToDb(r.lo)}`);
  const q = viewRange(dbToByte(-45));
  expect("otherwise the old scale", Math.abs(byteToDb(q.hi) - -20) < 0.5 && Math.abs(byteToDb(q.lo) - -100) < 1, `${byteToDb(q.lo)}..${byteToDb(q.hi)}`);
}

done("spectrogram");
