/**
 * Support page: Resonance. A live spectrogram strip, like the ones in singing videos: time runs right
 * to left, pitch upwards on a log scale, colour is loudness. Sing a note one way, then another (with a
 * tag such as "tight" or "loose jaw"), and compare the two stretches by eye, especially the 2–4 kHz
 * band where a ringing voice carries. Every sung note becomes a labelled section by itself.
 * Nothing is measured or saved: the strip lives for the session.
 */
import { midiName, type PitchSample } from "./pitch";
import { column, freqRow, MAX_ROWS, rowMap, Sections, SignalBuffer, spectrum, viewRange, WINDOW, type RowMap, type SectionLabel } from "./spectrum";
import type { SupportHost, SupportPrefs } from "./support";
import type { VoiceRange } from "./voice";

export const TAGS = ["none", "tight", "loose jaw", "open mouth", "low larynx", "posture", "soft palate up"] as const;
export const VOWELS = ["a", "e", "i", "o", "u"] as const;

/** At most 10 minutes of columns (one per tracker poll, ~15 ms). */
const MAX_COLS = 40000;
/** The app's own note keeps sections from starting until this long after it ends (s). */
const QUIET_AFTER = 0.3;
/** How long Hear (and a step) plays the note (s). */
const HEAR_SEC = 1.2;

/** dark blue → blue → cyan → yellow → orange → red, as 256 RGB entries. */
const LUT = (() => {
  const stops: [number, number, number][] = [
    [0, 0, 40],
    [10, 40, 190],
    [0, 190, 230],
    [240, 225, 30],
    [245, 130, 20],
    [220, 20, 10],
  ];
  const out = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const p = (v / 255) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(p));
    const k = p - i;
    for (let c = 0; c < 3; c++) out[v * 3 + c] = stops[i][c] + (stops[i + 1][c] - stops[i][c]) * k;
  }
  return out;
})();

export class ResonanceView {
  private active = false;
  private paused = false;
  private signal = new SignalBuffer();
  /** Reused for every column: the window and the spectrum's work arrays (no garbage ~67 times a second). */
  private win = new Float64Array(WINDOW);
  private scratch = { re: new Float64Array(WINDOW), im: new Float64Array(WINDOW), db: new Float64Array(WINDOW / 2 + 1) };
  private map: RowMap | null = null;
  private mapBin = 0;
  /** Columns (MAX_ROWS bytes each, bottom row first) and the time each describes; `dropped` = how many fell off the front. */
  private cols: Uint8Array[] = [];
  /** Each column's loudest level (byte), for the colour range. */
  private colMax: number[] = [];
  private times: number[] = [];
  /** The levels (bytes) the colours span now, and the byte → colour step table for it. */
  private levels = { lo: 0, hi: 255 };
  private remap = new Uint8Array(256).map((_, i) => i);
  private dropped = 0;
  /** Absolute column indices where capture resumed after a break (pause, microphone off). */
  private gaps: number[] = [];
  private gapNext = false;
  private sections = new Sections();
  /** Columns not drawn yet, and how many columns back from the newest the view is (when paused). */
  private fresh = 0;
  private offset = 0;
  private dirty = true;
  private raf = 0;
  private strip = document.createElement("canvas");
  private column1: ImageData | null = null;
  private drag: { x: number; offset: number } | null = null;
  private colors: { line: string } | null = null;
  private readonly listener = (buf: Float32Array, end: number, sr: number) => this.onBuffer(buf, end, sr);
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;

  constructor(
    private root: HTMLElement,
    private host: SupportHost,
    private prefs: SupportPrefs,
    private range: () => VoiceRange,
    private save: () => void,
  ) {
    const vowel = this.$<HTMLSelectElement>("rsVowel");
    for (const v of VOWELS) vowel.append(new Option(v, v));
    vowel.value = prefs.resVowel;
    vowel.addEventListener("change", () => {
      prefs.resVowel = vowel.value;
      this.save();
    });
    const tag = this.$<HTMLSelectElement>("rsTag");
    for (const t of TAGS) tag.append(new Option(t, t));
    tag.value = prefs.resTag;
    tag.addEventListener("change", () => {
      prefs.resTag = tag.value;
      this.save();
    });
    this.$("rsPause").addEventListener("click", () => this.setPaused(!this.paused));
    const cv = this.$<HTMLCanvasElement>("rsCanvas");
    cv.addEventListener("pointerdown", (e) => {
      if (!this.paused) return;
      this.drag = { x: e.clientX, offset: this.offset };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      const max = Math.max(0, this.cols.length - cv.clientWidth);
      this.offset = Math.max(0, Math.min(max, Math.round(this.drag.offset + (e.clientX - this.drag.x))));
      this.dirty = true;
    });
    const end = () => (this.drag = null);
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
  }

  // --- life cycle ---

  activate(): void {
    if (this.active) return;
    this.active = true;
    this.setPaused(false);
    this.host.bufferListeners.add(this.listener);
    this.dirty = true;
    this.loop();
  }

  /** Stops listening and clears the strip (leaving the page or the exercise). */
  deactivate(): void {
    if (!this.active) return;
    this.active = false;
    this.host.bufferListeners.delete(this.listener);
    cancelAnimationFrame(this.raf);
    this.cols = [];
    this.colMax = [];
    this.times = [];
    this.dropped = 0;
    this.gaps = [];
    this.gapNext = false;
    this.sections.clear();
    this.signal.reset();
    this.offset = 0;
    this.fresh = 0;
  }

  private setPaused(p: boolean): void {
    if (this.paused && !p) {
      this.gapNext = true;
      this.signal.reset();
      this.offset = 0;
      this.dirty = true;
    }
    this.paused = p;
    const b = this.$<HTMLButtonElement>("rsPause");
    b.textContent = p ? "Play" : "Pause";
    b.title = p ? "Back to live" : "Freeze the strip; drag it to look back";
    this.$("rsCanvas").classList.toggle("paused", p);
  }

  // --- the note ---

  refMidi(): number {
    const r = this.range();
    return Math.round((r.low + r.high) / 2) + this.prefs.resOffset;
  }

  noteText(): string {
    return midiName(this.refMidi());
  }

  canStep(d: 1 | -1): boolean {
    const m = this.refMidi() + d;
    const r = this.range();
    return m >= r.low && m <= r.high;
  }

  step(d: 1 | -1): void {
    this.prefs.resOffset += d;
  }

  /** Plays the note; sections don't start while it sounds (a phone speaker reaches the microphone). */
  hear(): { stop: () => void } {
    const p = this.host.play([{ midi: this.refMidi(), start: 0, dur: HEAR_SEC }], "piano");
    this.sections.quietUntil(p.end + QUIET_AFTER);
    return p;
  }

  /** Redraws everything (e.g. the note changed, so its overtone ticks move). */
  refresh(): void {
    this.dirty = true;
  }

  // --- input ---

  push(s: PitchSample): void {
    if (!this.active || this.paused) return;
    const label: SectionLabel = { tag: this.prefs.resTag, vowel: this.prefs.resVowel, midi: this.refMidi() };
    this.sections.push(s.time, s.midi !== null, label);
  }

  private onBuffer(buf: Float32Array, end: number, sr: number): void {
    // Paused, or the microphone is busy elsewhere (the voice setup): nothing goes on the strip.
    if (!this.active || this.paused || !this.host.micOn()) return;
    this.signal.push(buf, end, sr);
    const w = this.signal.window(this.win);
    if (!w) return;
    const s = spectrum(w, sr, this.scratch);
    if (!this.map || this.mapBin !== s.binHz) {
      this.map = rowMap(MAX_ROWS, s.binHz, s.db.length);
      this.mapBin = s.binHz;
    }
    if (this.gapNext) {
      this.gaps.push(this.dropped + this.cols.length);
      this.gapNext = false;
    }
    const col = column(s, this.map);
    this.cols.push(col);
    let mx = 0;
    for (let r = 0; r < col.length; r++) if (col[r] > mx) mx = col[r];
    this.colMax.push(mx);
    // The window's middle: when this sound reached the microphone.
    this.times.push(end - WINDOW / sr / 2);
    if (this.cols.length > MAX_COLS + 2000) {
      const n = this.cols.length - MAX_COLS;
      this.cols.splice(0, n);
      this.colMax.splice(0, n);
      this.times.splice(0, n);
      this.dropped += n;
      this.gaps = this.gaps.filter((g) => g >= this.dropped);
    }
    this.fresh++;
  }

  // --- drawing ---

  private loop(): void {
    if (!this.active) return;
    this.raf = requestAnimationFrame(() => this.loop());
    this.render();
  }

  private render(): void {
    const micOff = !this.host.micOn();
    const overlay = this.$("rsMicOff");
    if (overlay.hidden !== !micOff) overlay.hidden = !micOff;
    // The microphone went off: a gap where it comes back.
    if (micOff && this.cols.length) {
      if (!this.gapNext) this.signal.reset();
      this.gapNext = true;
    }

    const cv = this.$<HTMLCanvasElement>("rsCanvas");
    const cw = cv.clientWidth;
    const ch = cv.clientHeight;
    if (!cw || !ch) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
      this.dirty = true;
    }
    const W = Math.max(1, Math.round(cw));
    if (this.strip.width !== W || this.strip.height !== MAX_ROWS) {
      this.strip.width = W;
      this.strip.height = MAX_ROWS;
      this.dirty = true;
    }
    const sg = this.strip.getContext("2d")!;
    const n = this.cols.length;
    if (this.dirty || this.fresh > 0 || this.drag) this.followVoice(W);
    if (this.dirty) {
      sg.fillStyle = "#000";
      sg.fillRect(0, 0, W, MAX_ROWS);
      for (let x = 0; x < W; x++) {
        const i = n - 1 - this.offset - (W - 1 - x);
        if (i >= 0) this.paint(sg, x, this.cols[i]);
      }
      this.fresh = 0;
    } else if (this.fresh > 0 && this.offset === 0) {
      const k = Math.min(W, this.fresh);
      if (k < W) sg.drawImage(this.strip, -k, 0);
      for (let j = 0; j < k; j++) {
        const i = n - k + j;
        if (i >= 0) this.paint(sg, W - k + j, this.cols[i]);
      }
      this.fresh = 0;
    } else {
      // Nothing new: keep the frame.
      return;
    }
    this.dirty = false;

    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.strip, 0, 0, W, MAX_ROWS, 0, 0, cw, ch);
    this.overlays(g, cw, ch, W);
  }

  /**
   * Lifts the top of the colours to the loudest level in view when that is louder than the usual
   * top, so a loud voice doesn't turn solid red. Only a real change (≥ ~2 dB) redraws.
   */
  private followVoice(W: number): void {
    const n = this.cols.length;
    let mx = 0;
    for (let i = Math.max(0, n - this.offset - W); i < n - this.offset; i++) if (this.colMax[i] > mx) mx = this.colMax[i];
    const r = viewRange(mx);
    if (Math.abs(r.hi - this.levels.hi) < 4 && !this.dirty) return;
    this.levels = r;
    const span = Math.max(1, r.hi - r.lo);
    for (let b = 0; b < 256; b++) this.remap[b] = Math.max(0, Math.min(255, Math.round(((b - r.lo) * 255) / span)));
    this.dirty = true;
  }

  private paint(sg: CanvasRenderingContext2D, x: number, col: Uint8Array): void {
    this.column1 ??= sg.createImageData(1, MAX_ROWS);
    const d = this.column1.data;
    for (let r = 0; r < MAX_ROWS; r++) {
      const v = this.remap[col[r]] * 3;
      const p = (MAX_ROWS - 1 - r) * 4;
      d[p] = LUT[v];
      d[p + 1] = LUT[v + 1];
      d[p + 2] = LUT[v + 2];
      d[p + 3] = 255;
    }
    sg.putImageData(this.column1, x, 0);
  }

  /** x (CSS px) of an absolute column index, for the current view. */
  private colX(abs: number, W: number): number {
    return W - 1 - (this.dropped + this.cols.length - 1 - this.offset - abs);
  }

  /** The absolute column index nearest a time. */
  private colAt(t: number): number {
    const ts = this.times;
    let lo = 0;
    let hi = ts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ts[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return this.dropped + lo;
  }

  private overlays(g: CanvasRenderingContext2D, cw: number, ch: number, W: number): void {
    this.colors ??= { line: "rgba(255,255,255,0.75)" };
    const y = (hz: number) => ch - (freqRow(hz, MAX_ROWS) / MAX_ROWS) * ch;
    const sx = cw / W;
    g.font = "11px system-ui, sans-serif";
    g.lineWidth = 1;
    // The ring band's edges, dashed, and the frequency labels.
    g.strokeStyle = this.colors.line;
    g.setLineDash([5, 4]);
    for (const hz of [2000, 4000]) {
      g.beginPath();
      g.moveTo(0, y(hz));
      g.lineTo(cw, y(hz));
      g.stroke();
    }
    g.setLineDash([]);
    g.fillStyle = "rgba(255,255,255,0.85)";
    for (const [hz, text] of [
      [500, "500"],
      [1000, "1k"],
      [2000, "2k"],
      [4000, "4k"],
    ] as const)
      g.fillText(text, 14, y(hz) - 3);
    // Where this note's overtones should be.
    const f0 = 440 * 2 ** ((this.refMidi() - 69) / 12);
    g.strokeStyle = "rgba(255,255,255,0.9)";
    for (let k = 1; k * f0 <= 6000; k++) {
      g.beginPath();
      g.moveTo(0, y(k * f0));
      g.lineTo(k === 1 ? 10 : 6, y(k * f0));
      g.stroke();
    }
    if (!this.times.length) return;
    // Breaks in capture.
    g.strokeStyle = "rgba(200,200,200,0.8)";
    for (const abs of this.gaps) {
      const x = this.colX(abs, W) * sx;
      if (x < 0 || x > cw) continue;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, ch);
      g.stroke();
    }
    // Sections: a tick where each starts, and its label.
    const all = [...this.sections.list];
    const open = this.sections.open;
    if (open) all.push(open);
    for (const s of all) {
      if (!s.label) continue;
      const x0 = this.colX(this.colAt(s.start), W) * sx;
      const x1 = this.colX(this.colAt(s.end), W) * sx;
      if (x1 < 0 || x0 > cw) continue;
      g.strokeStyle = "#fff";
      g.beginPath();
      g.moveTo(x0, 0);
      g.lineTo(x0, 14);
      g.stroke();
      g.fillStyle = "#fff";
      let ty = 12;
      if (s.label.tag !== "none") {
        g.font = "600 12px system-ui, sans-serif";
        g.fillText(s.label.tag, x0 + 4, ty);
        ty += 13;
      }
      g.font = "11px system-ui, sans-serif";
      g.fillText(`${s.label.vowel} · ${midiName(s.label.midi)}`, x0 + 4, ty);
    }
  }
}
