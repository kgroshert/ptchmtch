/**
 * The spectrum behind the Resonance strip: a steady 4096-sample window rebuilt from the tracker's
 * polls, its magnitude spectrum, the strip's log-frequency rows and colour bytes, and the sections
 * (sung notes) the strip labels. No DOM here. The FFT, `spectrum` and `SignalBuffer` come from the
 * earlier Resonance work (branch `resonance`).
 */

/** Analysis window, samples: ~85–93 ms, ~11–12 Hz bins, whatever the pitch window setting is. */
export const WINDOW = 4096;

// --- FFT ---------------------------------------------------------------------------------

/** In-place radix-2 FFT; the length must be a power of 2. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const hannCache = new Map<number, Float64Array>();
function hann(n: number): Float64Array {
  let w = hannCache.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    hannCache.set(n, w);
  }
  return w;
}

// --- spectrum and harmonics -------------------------------------------------------------------

export interface Spectrum {
  /** Level per bin, 0 … sampleRate/2, in dB relative to a full-scale sine's amplitude. */
  db: Float64Array;
  binHz: number;
}

/** Work arrays for `spectrum`, reused between calls (n, n and n/2+1 long) so a live view makes no garbage. */
export interface SpectrumScratch {
  re: Float64Array;
  im: Float64Array;
  db: Float64Array;
}

/**
 * Magnitude spectrum (Hann window) of `x`, whose length must be a power of 2. With `scratch`, its
 * arrays are reused and the result's `db` is `scratch.db` (overwritten by the next call).
 */
export function spectrum(x: ArrayLike<number>, sampleRate: number, scratch?: SpectrumScratch): Spectrum {
  const n = x.length;
  const w = hann(n);
  const re = scratch?.re ?? new Float64Array(n);
  const im = scratch?.im ?? new Float64Array(n);
  if (scratch) im.fill(0);
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    re[i] = x[i] * w[i];
    wsum += w[i];
  }
  fft(re, im);
  const db = scratch?.db ?? new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) db[k] = 20 * Math.log10(Math.max(1e-12, (2 * Math.hypot(re[k], im[k])) / wsum));
  return { db, binHz: sampleRate / n };
}

/**
 * The microphone signal rebuilt from the tracker's overlapping windows: each push appends only the
 * samples newer than the previous window's end, so the analysis window has a fixed size whatever the
 * tracker's own window is.
 */
export class SignalBuffer {
  private data: Float64Array;
  private pos = 0;
  private filled = 0;
  private lastEnd: number | null = null;

  constructor(private size = WINDOW) {
    this.data = new Float64Array(size);
  }

  push(buf: Float32Array, endTime: number, sampleRate: number): void {
    let fresh = buf.length;
    if (this.lastEnd !== null) {
      fresh = Math.max(0, Math.min(buf.length, Math.round((endTime - this.lastEnd) * sampleRate)));
      // The clock and the analyser's data can be a block apart: align on the overlap, by matching the
      // new window just before its fresh part against the samples already stored.
      fresh = this.align(buf, fresh);
    }
    this.lastEnd = endTime;
    for (let i = buf.length - fresh; i < buf.length; i++) {
      this.data[this.pos] = buf[i];
      this.pos = (this.pos + 1) % this.size;
    }
    this.filled = Math.min(this.size, this.filled + fresh);
  }

  /** The fresh-sample count near `est` whose overlap with the stored tail matches best. */
  private align(buf: Float32Array, est: number): number {
    const K = 64;
    if (this.filled < K) return est;
    const tail = (i: number) => this.data[(this.pos - K + i + this.size) % this.size];
    let best = est;
    let bestErr = Infinity;
    const lo = Math.max(0, est - 256);
    const hi = Math.min(buf.length - K, est + 256);
    for (let f = lo; f <= hi; f++) {
      const start = buf.length - f - K;
      let err = 0;
      for (let i = 0; i < K; i++) {
        err += Math.abs(buf[start + i] - tail(i));
        if (err > bestErr + 1e-9) break;
      }
      // Prefer the clock's estimate when it matches as well as any other.
      if (err < bestErr - 1e-9 || (Math.abs(err - bestErr) <= 1e-9 && Math.abs(f - est) < Math.abs(best - est))) {
        bestErr = err;
        best = f;
      }
    }
    return best;
  }

  /** The window, oldest sample first, into `out` when given (reused, no garbage); null until full. */
  window(out = new Float64Array(this.size)): Float64Array | null {
    if (this.filled < this.size) return null;
    for (let i = 0; i < this.size; i++) out[i] = this.data[(this.pos + i) % this.size];
    return out;
  }

  reset(): void {
    this.pos = 0;
    this.filled = 0;
    this.lastEnd = null;
  }
}

// --- the strip's rows and colours ----------------------------------------------------------

/**
 * The strip's frequency range (Hz), the levels its columns store (dB, as bytes 0–255: wide, so a loud
 * voice never clips; ~0.5 dB a step) and the most rows it draws.
 */
export const LOW_HZ = 80;
export const HIGH_HZ = 6000;
export const DB_LO = -120;
export const DB_HI = 0;
export const MAX_ROWS = 300;
/** The colours span this many dB below their top; quieter is dark blue. */
export const VIEW_DB = 80;
/**
 * The top of the colours (dB): this, or the loudest level in view if that is louder, so a loud
 * voice keeps its detail instead of turning solid red. Quieter voices keep the same fixed scale.
 */
export const MIN_TOP_DB = -20;

export const dbToByte = (db: number) => Math.max(0, Math.min(255, Math.round(((db - DB_LO) * 255) / (DB_HI - DB_LO))));
export const byteToDb = (b: number) => DB_LO + (b * (DB_HI - DB_LO)) / 255;

/** The stored levels (bytes) the colours span, from the loudest level in view. */
export function viewRange(maxByte: number): { lo: number; hi: number } {
  const hi = Math.max(maxByte, dbToByte(MIN_TOP_DB));
  return { lo: Math.max(0, dbToByte(byteToDb(hi) - VIEW_DB)), hi };
}

const OCTAVES = Math.log2(HIGH_HZ / LOW_HZ);

/** The lower edge frequency of `row` (0 = bottom, at LOW_HZ; `rows` = the top edge, HIGH_HZ). */
export function rowFreq(row: number, rows: number): number {
  return LOW_HZ * 2 ** ((row / rows) * OCTAVES);
}

/** The fractional row of a frequency (for lines and ticks). */
export function freqRow(hz: number, rows: number): number {
  return (Math.log2(hz / LOW_HZ) / OCTAVES) * rows;
}

/** The bins each row covers (inclusive); every row gets at least the bin nearest its centre. */
export interface RowMap {
  from: Int32Array;
  to: Int32Array;
}

export function rowMap(rows: number, binHz: number, bins: number): RowMap {
  const from = new Int32Array(rows);
  const to = new Int32Array(rows);
  for (let r = 0; r < rows; r++) {
    const a = Math.ceil(rowFreq(r, rows) / binHz);
    const b = Math.ceil(rowFreq(r + 1, rows) / binHz) - 1;
    const mid = Math.min(bins - 1, Math.round(Math.sqrt(rowFreq(r, rows) * rowFreq(r + 1, rows)) / binHz));
    from[r] = b >= a ? Math.min(a, bins - 1) : mid;
    to[r] = b >= a ? Math.min(b, bins - 1) : mid;
  }
  return { from, to };
}

/** One strip column: per row, the loudest bin it covers, as 0 (DB_LO and below) … 255 (DB_HI and above). */
export function column(s: Spectrum, map: RowMap): Uint8Array {
  const rows = map.from.length;
  const out = new Uint8Array(rows);
  const scale = 255 / (DB_HI - DB_LO);
  for (let r = 0; r < rows; r++) {
    let best = -Infinity;
    for (let k = map.from[r]; k <= map.to[r]; k++) if (s.db[k] > best) best = s.db[k];
    out[r] = Math.max(0, Math.min(255, Math.round((best - DB_LO) * scale)));
  }
  return out;
}

// --- sections ----------------------------------------------------------------------------------

/** What a section was sung as: the tag, vowel and note chosen when it started. */
export interface SectionLabel {
  tag: string;
  vowel: string;
  midi: number;
}

export interface Section {
  /** Seconds (the tracker's clock): the first and last sample with a pitch. */
  start: number;
  end: number;
  /** Null for a blip too short to label. */
  label: SectionLabel | null;
}

/** A section ends after this long without pitch (s); shorter ones get no label. */
export const SECTION_GAP = 0.5;
export const SECTION_MIN = 0.4;

/** Splits the stream of samples into sung notes, each labelled as it started. */
export class Sections {
  private closed: Section[] = [];
  private current: { start: number; last: number; label: SectionLabel } | null = null;
  private quietTo = -Infinity;

  /** No section starts before `t` (while the app plays the note itself). */
  quietUntil(t: number): void {
    this.quietTo = Math.max(this.quietTo, t);
  }

  push(t: number, pitched: boolean, label: SectionLabel): void {
    const c = this.current;
    if (c && t - c.last >= SECTION_GAP) this.close();
    if (!pitched) return;
    if (this.current) this.current.last = t;
    else if (t >= this.quietTo) this.current = { start: t, last: t, label: { ...label } };
  }

  private close(): void {
    const c = this.current!;
    this.closed.push({ start: c.start, end: c.last, label: c.last - c.start >= SECTION_MIN ? c.label : null });
    this.current = null;
  }

  get list(): Section[] {
    return this.closed;
  }

  /** The section being sung, labelled already (it may still turn out a blip). */
  get open(): Section | null {
    const c = this.current;
    return c ? { start: c.start, end: c.last, label: c.label } : null;
  }

  clear(): void {
    this.closed = [];
    this.current = null;
    this.quietTo = -Infinity;
  }
}
