/** Offline checks for the microphone test: frames, power averaging, bands, normalisation, pink noise, saved curves. */
import {
  buildCurve,
  Collector,
  COLOURS,
  colourOf,
  pinkNoise,
  PowerAverage,
  putCurve,
  removeCurve,
  sameDevice,
  toBands,
  toMicCurves,
  yBottom,
  type Frame,
  type MicCurve,
  type Source,
} from "../src/mic-test";
import { between, done, expect, rng } from "./check-util";

function sine(freq: number, amp: number, n: number, sr: number): Float64Array {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return x;
}

/** Feeds a Collector the way the tracker does: a 2048-sample window every 720 samples. */
function frames(signal: Float64Array, sr: number): Frame[] {
  const c = new Collector();
  const out: Frame[] = [];
  const buf = new Float32Array(2048);
  for (let end = 2048; end <= signal.length; end += 720) {
    for (let i = 0; i < 2048; i++) buf[i] = signal[end - 2048 + i];
    const f = c.push(buf, end / sr, sr);
    if (f) out.push(f);
  }
  return out;
}

// Collector: 50% overlap, frames once the window fills
{
  const f = frames(sine(300, 0.1, 3 * 48000, 48000), 48000);
  // polls every 720 samples, so a hop is 3 polls (2160 samples): about 65 frames in 3 s
  expect("hop count", between(f.length, 60, 70), `${f.length}`);
  expect("voice rms of a sine", between(f[10].voiceRms, 0.0707 * 0.95, 0.0707 * 1.05), `${f[10].voiceRms}`);
}
{
  const f = frames(sine(3000, 0.1, 48000, 48000), 48000);
  expect("high sine outside voice band", f[5].voiceRms < 0.002, `${f[5].voiceRms}`);
}

// a late poll (samples lost) refills the window instead of splicing the gap into a frame
{
  const sr = 48000;
  const x = sine(50, 0.1, 2 * sr, sr); // a period (960) longer than the alignment can shift
  const c = new Collector();
  const buf = new Float32Array(1024);
  const highDb: number[] = [];
  for (let end = 1024; end <= x.length; end += end === 24064 ? 3500 : 360) {
    for (let i = 0; i < 1024; i++) buf[i] = x[end - 1024 + i];
    const f = c.push(buf, end / sr, sr);
    if (f) highDb.push(10 * Math.log10(f.power.slice(Math.round(8000 / f.binHz)).reduce((s, v) => s + v, 0)));
  }
  expect("gap doesn't splatter", Math.max(...highDb) < -100, `${Math.max(...highDb).toFixed(1)} dB above 8 kHz`);
}

// power, not dB
{
  const a = new PowerAverage();
  a.add(Float64Array.of(1));
  a.add(Float64Array.of(100));
  expect("averages power", Math.abs(a.mean()![0] - 50.5) < 1e-9 && a.count === 2);
  expect("empty average", new PowerAverage().mean() === null);
}

// pink noise is flat after banding; white rises 3 dB/octave
{
  const sr = 48000;
  const x = pinkNoise(2 ** 18, rng(1));
  const rms = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  expect("pink level", between(rms, 0.099, 0.101), `${rms}`);
  const avg = new PowerAverage();
  for (const fr of frames(Float64Array.from(x), sr)) avg.add(fr.power);
  const b = toBands(avg.mean()!, sr / 4096);
  const mid = b.db.filter((_, i) => b.hz[i] >= 100 && b.hz[i] <= 10000);
  expect("pink is flat 100 Hz–10 kHz", Math.max(...mid) - Math.min(...mid) < 3, `${Math.max(...mid) - Math.min(...mid)}`);
}
{
  const b = toBands(new Float64Array(2049).fill(1), 48000 / 4096);
  const at = (hz: number) => b.db[b.hz.findIndex((h) => Math.abs(h - hz) / hz < 0.03)];
  expect("white rises 3 dB/oct", between(at(8000) - at(250), 14, 16), `${at(8000) - at(250)}`);
}

// bands: 40 Hz – 20 kHz at 48 kHz; stop below Nyquist at 16 kHz
{
  const b = toBands(new Float64Array(2049).fill(1), 48000 / 4096);
  expect("band range", b.hz[0] >= 40 && b.hz[0] < 45 && b.hz[b.hz.length - 1] <= 20000 && b.hz[b.hz.length - 1] > 17000, `${b.hz[0]}…${b.hz.at(-1)}`);
  const lo = toBands(new Float64Array(2049).fill(1), 16000 / 4096);
  expect("bands stop at Nyquist", lo.hz.at(-1)! < 8000 && lo.db.every(Number.isFinite), `${lo.hz.at(-1)}`);
}

// normalisation
{
  const flat = new Float64Array(2049).fill(1e-4);
  const floor = new Float64Array(2049).fill(1e-7);
  const c = buildCurve(flat, floor, 48000 / 4096);
  const mid = c.db.filter((_, i) => c.hz[i] >= 500 && c.hz[i] <= 2000);
  expect("mid is 0 dB", Math.abs(mid.reduce((s, v) => s + v, 0) / mid.length) < 1e-9);
  expect("floor keeps its distance", c.floor.every((f, i) => Math.abs(c.db[i] - f - 30) < 1e-6));
  const louder = buildCurve(flat.map((v) => v * 1000), floor.map((v) => v * 1000), 48000 / 4096);
  expect("gain doesn't change the curve", louder.db.every((v, i) => Math.abs(v - c.db[i]) < 1e-9));
}

// y axis
expect("axis default", yBottom([{ hz: [100], db: [-3], floor: [-40] }]) === -50);
expect("axis extends to the floor", yBottom([{ hz: [100], db: [-3], floor: [-63] }]) === -70);

// storage
{
  const c = (mic: string, source: Source, d = 0): MicCurve => ({ mic, source, date: "2026-12-05T10:00:00Z", hz: [100], db: [d], floor: [-40] });
  let l = putCurve([], c("EarPods", "noise", 1));
  l = putCurve(l, c("EarPods", "voice"));
  l = putCurve(l, c("EarPods", "noise", 2));
  expect("replaces per mic and source", l.length === 2 && l.find((x) => x.source === "noise")!.db[0] === 2);
  expect("remove", removeCurve(l, "EarPods", "voice").length === 1);
  expect(
    "loads only good curves",
    toMicCurves({ v: 1, curves: [c("A", "noise"), { ...c("B", "noise"), db: [NaN] }, { ...c("C", "noise"), hz: [1, 2] }, { ...c("D", "noise"), source: "x" }, 5] })
      .map((x) => x.mic)
      .join() === "A",
  );
  expect("wrong version loads nothing", toMicCurves({ v: 2, curves: [c("A", "noise")] }).length === 0 && toMicCurves(null).length === 0 && toMicCurves("x").length === 0);
  expect("colour per mic", colourOf("B", [c("B", "voice"), c("A", "noise")]) === COLOURS[1] && colourOf("A", [c("B", "voice"), c("A", "noise")]) === COLOURS[0]);
}

// same device
expect("same device", sameDevice("Notepad-12FX", "Notepad-12FX") && sameDevice("EarPods", "earpods"));
expect("same device, decorated labels", sameDevice("Notepad-12FX (0d8c:0014)", "Default - Notepad-12FX") && sameDevice("Default - EarPods", "EarPods (05ac:12ab)"));
expect("different devices", !sameDevice("Notepad-12FX", "MacBook Pro Speakers") && !sameDevice(null, "EarPods") && !sameDevice("EarPods", null));

done("mic test");
