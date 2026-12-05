/**
 * Settings → Microphone test, without the DOM: frames from the tracker's raw windows, power (Welch)
 * averaging, 1/6-octave bands, normalisation at 500 Hz–2 kHz, pink test noise, the saved curves and
 * the same-device test. Only differences between microphones mean something: the speaker, the room
 * and the voice colour every curve alike.
 */
import { SignalBuffer, spectrum, WINDOW, type SpectrumScratch } from "./spectrum";

/** Seconds: the quiet before each measurement, the noise (averaged after it settles), the singing. */
export const FLOOR_SEC = 1;
export const NOISE_SEC = 6;
export const NOISE_SETTLE_SEC = 1;
export const VOICE_SEC = 10;
/** Fade of the noise in and out (s), and its level (RMS, about −20 dBFS). */
export const FADE_SEC = 0.3;
export const NOISE_RMS = 0.1;
/** Less singing than this above the threshold saves nothing (s). */
export const MIN_VOICE_SEC = 1;
/** The chart's frequency range (Hz). */
export const LOW_HZ = 40;
export const HIGH_HZ = 20000;
/** Each curve is shifted so its mean over these bands is 0 dB. */
export const MID_LO = 500;
export const MID_HI = 2000;
/** The chart's dB range; the bottom extends to fit the lowest value shown. */
export const TOP_DB = 10;
export const BOTTOM_DB = -50;
/** The voice band the threshold compares (Hz), as in the tracker. */
export const VOICE_LO = 70;
export const VOICE_HI = 1500;

export type Source = "noise" | "voice";

export interface Frame {
  /** Per bin: amplitude² (amplitude relative to a full-scale sine). */
  power: Float64Array;
  binHz: number;
  /** Level in the voice band (RMS), as the threshold compares. */
  voiceRms: number;
}

/** Turns the tracker's overlapping raw windows into Hann-windowed spectra at 50% overlap. */
export class Collector {
  private sig = new SignalBuffer(WINDOW);
  private win = new Float64Array(WINDOW);
  private scratch: SpectrumScratch = { re: new Float64Array(WINDOW), im: new Float64Array(WINDOW), db: new Float64Array(WINDOW / 2 + 1) };
  private lastFrame: number | null = null;
  private lastEnd: number | null = null;

  hopSec(sampleRate: number): number {
    return WINDOW / 2 / sampleRate;
  }

  push(buf: Float32Array, endTime: number, sampleRate: number): Frame | null {
    // A late poll lost samples: start the window over rather than splice the gap into a frame.
    if (this.lastEnd !== null && (endTime - this.lastEnd) * sampleRate > buf.length + 256) this.reset();
    this.lastEnd = endTime;
    this.sig.push(buf, endTime, sampleRate);
    if (this.lastFrame !== null && endTime - this.lastFrame < this.hopSec(sampleRate) - 1e-9) return null;
    if (!this.sig.window(this.win)) return null;
    this.lastFrame = endTime;
    const s = spectrum(this.win, sampleRate, this.scratch);
    const power = new Float64Array(s.db.length);
    for (let k = 0; k < power.length; k++) power[k] = 10 ** (s.db[k] / 10);
    return { power, binHz: s.binHz, voiceRms: bandRms(power, s.binHz, VOICE_LO, VOICE_HI) };
  }

  reset(): void {
    this.sig.reset();
    this.lastFrame = null;
    this.lastEnd = null;
  }
}

/** RMS of the bins with centre in [lo, hi]: a sine of amplitude A gives about A/√2 (1.5 = Hann's noise bandwidth). */
export function bandRms(power: Float64Array, binHz: number, lo: number, hi: number): number {
  let sum = 0;
  for (let k = Math.ceil(lo / binHz); k <= Math.floor(hi / binHz) && k < power.length; k++) sum += power[k];
  return Math.sqrt(sum / 2 / 1.5);
}

/** Mean power per bin over many frames. */
export class PowerAverage {
  private sum: Float64Array | null = null;
  private n = 0;

  add(power: Float64Array): void {
    if (!this.sum || this.sum.length !== power.length) {
      this.sum = new Float64Array(power.length);
      this.n = 0;
    }
    for (let k = 0; k < power.length; k++) this.sum[k] += power[k];
    this.n++;
  }

  get count(): number {
    return this.n;
  }

  mean(): Float64Array | null {
    if (!this.sum || this.n === 0) return null;
    return this.sum.map((v) => v / this.n);
  }
}

export interface Bands {
  hz: number[];
  db: number[];
}

/**
 * 1/6-octave bands centred at 1000·2^(k/6) Hz, from LOW_HZ up to HIGH_HZ or just below Nyquist.
 * Each band's level is its mean power density times its width, so pink noise comes out flat.
 */
export function toBands(power: Float64Array, binHz: number): Bands {
  const top = Math.min(HIGH_HZ, (binHz * (power.length - 1)) / 2 ** (1 / 12));
  const hz: number[] = [];
  const db: number[] = [];
  for (let k = Math.ceil(6 * Math.log2(LOW_HZ / 1000)); ; k++) {
    const fc = 1000 * 2 ** (k / 6);
    if (fc > top) break;
    const lo = fc * 2 ** (-1 / 12);
    const hi = fc * 2 ** (1 / 12);
    let sum = 0;
    let n = 0;
    for (let b = Math.ceil(lo / binHz); b * binHz < hi && b < power.length; b++) {
      sum += power[b];
      n++;
    }
    const mean = n ? sum / n : power[Math.min(power.length - 1, Math.round(fc / binHz))];
    hz.push(fc);
    db.push(10 * Math.log10(Math.max(1e-30, mean * (hi - lo))));
  }
  return { hz, db };
}

export interface Curve {
  hz: number[];
  db: number[];
  floor: number[];
}

/** The signal's and the floor's bands, both shifted so the signal's 500 Hz–2 kHz mean is 0 dB. */
export function buildCurve(signal: Float64Array, floor: Float64Array, binHz: number): Curve {
  const s = toBands(signal, binHz);
  const f = toBands(floor, binHz);
  const mid = s.db.filter((_, i) => s.hz[i] >= MID_LO && s.hz[i] <= MID_HI);
  const shift = mid.length ? -mid.reduce((a, v) => a + v, 0) / mid.length : 0;
  return { hz: s.hz, db: s.db.map((v) => v + shift), floor: f.db.map((v) => v + shift) };
}

/** The chart's bottom (dB): BOTTOM_DB, or lower in 10 dB steps to fit every value shown. */
export function yBottom(curves: Curve[]): number {
  let low = Infinity;
  for (const c of curves) for (const v of [...c.db, ...c.floor]) low = Math.min(low, v);
  return Number.isFinite(low) ? Math.min(BOTTOM_DB, Math.floor(low / 10) * 10) : BOTTOM_DB;
}

/** Pink noise (Paul Kellet's refined filter) scaled to NOISE_RMS. */
export function pinkNoise(n: number, rand: () => number): Float32Array {
  const out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    out[i] = v;
    sq += v * v;
  }
  const g = n && sq ? NOISE_RMS / Math.sqrt(sq / n) : 0;
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

// --- saved curves ------------------------------------------------------------------------

export interface MicCurve extends Curve {
  mic: string;
  source: Source;
  /** ISO date of the measurement. */
  date: string;
}

export const STORE_KEY = "ptchmtch.micCurves";

const finiteList = (x: unknown): x is number[] => Array.isArray(x) && x.every((v) => typeof v === "number" && Number.isFinite(v));

/** Saved data ({ v: 1, curves }) back into curves, dropping anything malformed. */
export function toMicCurves(x: unknown): MicCurve[] {
  if (!x || typeof x !== "object" || (x as { v?: unknown }).v !== 1) return [];
  const list = (x as { curves?: unknown }).curves;
  if (!Array.isArray(list)) return [];
  return list.filter((c): c is MicCurve => {
    if (!c || typeof c !== "object") return false;
    const o = c as Partial<Record<keyof MicCurve, unknown>>;
    return (
      typeof o.mic === "string" &&
      (o.source === "noise" || o.source === "voice") &&
      typeof o.date === "string" &&
      finiteList(o.hz) &&
      finiteList(o.db) &&
      finiteList(o.floor) &&
      o.hz.length > 0 &&
      o.db.length === o.hz.length &&
      o.floor.length === o.hz.length
    );
  });
}

/** The list with `c` in place of the curve of the same mic and source (or added). */
export function putCurve(list: MicCurve[], c: MicCurve): MicCurve[] {
  const i = list.findIndex((x) => x.mic === c.mic && x.source === c.source);
  return i < 0 ? [...list, c] : list.map((x, j) => (j === i ? c : x));
}

export function removeCurve(list: MicCurve[], mic: string, source: Source): MicCurve[] {
  return list.filter((x) => !(x.mic === mic && x.source === source));
}

/** A device name without "Default - " in front or a USB id "(xxxx:xxxx)" behind. */
const bareName = (s: string) =>
  s
    .replace(/^\s*default\s*-\s*/i, "")
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "")
    .trim()
    .toLowerCase();

/** Whether the microphone and the output are the same device (by name). */
export function sameDevice(mic: string | null, out: string | null): boolean {
  if (mic === null || out === null) return false;
  const a = bareName(mic);
  return a !== "" && a === bareName(out);
}

export const COLOURS = ["#2f6fde", "#e8772e", "#2fa35a", "#b54fd8", "#d4a017", "#d94848"];

/** A mic's colour: by its place among the saved mic names, so it keeps it across sources. */
export function colourOf(mic: string, list: MicCurve[]): string {
  const names = [...new Set(list.map((c) => c.mic))].sort();
  const i = names.indexOf(mic);
  return COLOURS[(i < 0 ? names.length : i) % COLOURS.length];
}
