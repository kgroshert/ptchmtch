/**
 * Support page: Vibrato. A live strip of the unsmoothed pitch, zoomed to ±1.5 semitones around the
 * note being sung, a verdict beside it (Straight, Vibrato or Wobble, with the reason for a wobble)
 * and a label on each held note. Pause freezes the strip; drag to look back. The logic is in
 * vibrato-live.ts; this file draws.
 */
import { midiName, unsmoothed, type PitchSample } from "./pitch";
import type { SupportHost } from "./support";
import { centreTarget, liveVerdict, MEDIAN_SEC, nextCentre, NoteSplitter, VerdictHold, labelText, verdictText, type HeldNote, type Shown } from "./vibrato-live";

/** Time scale: a 6-per-second vibrato shows as waves about 17 px apart. */
const PX_PER_SEC = 100;
/** Semitones shown above and below the centre. */
const SPAN = 1.5;
const LABEL_GUTTER = 34;
/** Room along the top edge for the note labels (two rows). */
const LABEL_TOP = 36;
/** Points kept: about 10 minutes at the tracker's rate. */
const MAX_POINTS = 40000;
const GOOD = "#3ecf6e";
const BAD = "#ff5c5c";

type Point = { t: number; midi: number | null; gap?: true };

export class VibratoView {
  private active = false;
  private paused = false;
  private points: Point[] = [];
  private notes: HeldNote[] = [];
  private gapNext = false;
  private offset = 0;
  private centre: number | null = null;
  private raf = 0;
  private drag: { x: number; offset: number } | null = null;
  private splitter = new NoteSplitter();
  private hold = new VerdictHold();
  private shown: Shown = { verdict: null, dim: false, hold: false };
  private shownKey = "";
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;

  constructor(
    private root: HTMLElement,
    private host: SupportHost,
  ) {
    this.$("viPause").addEventListener("click", () => this.setPaused(!this.paused));
    const cv = this.$<HTMLCanvasElement>("viCanvas");
    cv.addEventListener("pointerdown", (e) => {
      if (!this.paused) return;
      this.drag = { x: e.clientX, offset: this.offset };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      this.offset = Math.max(0, Math.min(this.maxOffset(cv.clientWidth), this.drag.offset + (e.clientX - this.drag.x) / PX_PER_SEC));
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
    this.showVerdict();
    this.loop();
  }

  /** Stops drawing and clears everything (leaving the page or the exercise). */
  deactivate(): void {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.points = [];
    this.notes = [];
    this.gapNext = false;
    this.offset = 0;
    this.centre = null;
    this.drag = null;
    this.splitter.reset();
    this.hold.reset();
    this.shown = { verdict: null, dim: false, hold: false };
    this.shownKey = "";
    this.setPaused(false);
  }

  private setPaused(p: boolean): void {
    if (this.paused && !p) {
      if (this.points.length) this.gapNext = true;
      this.offset = 0;
    }
    if (p) {
      // A note can't run across the pause: end it here, so it still gets its label.
      const done = this.splitter.end();
      if (done?.verdict) this.notes.push(done);
      this.setShown({ ...this.shown, dim: true, hold: false });
    }
    this.paused = p;
    const b = this.$<HTMLButtonElement>("viPause");
    b.textContent = p ? "Play" : "Pause";
    b.title = p ? "Back to live" : "Freeze the strip; drag it to look back";
    this.$("viCanvas").classList.toggle("paused", p);
  }

  private maxOffset(cw: number): number {
    const n = this.points.length;
    if (n < 2) return 0;
    return Math.max(0, this.points[n - 1].t - this.points[0].t - (cw - LABEL_GUTTER) / PX_PER_SEC);
  }

  // --- input ---

  push(s: PitchSample): void {
    // Not shown, the microphone is busy elsewhere, or paused: nothing goes on the strip.
    if (!this.active || !this.host.micOn() || this.paused) return;
    // The raw pitch: smoothing would flatten the vibrato. Flushed samples have no reading of their own.
    if (s.flushed) return;
    const r = unsmoothed(s);
    // An octave misreading goes back into the note being held, on the strip and in the verdicts.
    const midi = r.midi === null ? null : this.splitter.fold(r.time, r.midi);
    const p: Point = { t: r.time, midi };
    if (this.gapNext) {
      p.gap = true;
      this.gapNext = false;
    }
    this.points.push(p);
    if (this.points.length > MAX_POINTS + 2000) this.points.splice(0, this.points.length - MAX_POINTS);
    const done = this.splitter.push(r.time, midi);
    if (done?.verdict) {
      this.notes.push(done);
      if (this.notes.length > 2000) this.notes.splice(0, this.notes.length - 1000);
    }
    this.setShown(this.hold.push(r.time, liveVerdict(this.splitter.current(), r.time)));
  }

  // --- the verdict box ---

  private setShown(s: Shown): void {
    this.shown = s;
    const key = `${s.hold}|${s.dim}|${s.verdict ? verdictText(s.verdict) : ""}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.showVerdict();
  }

  private showVerdict(): void {
    const box = this.$("viVerdict");
    const word = box.querySelector<HTMLElement>(".vi-word")!;
    const detail = box.querySelector<HTMLElement>(".vi-detail")!;
    const { verdict, dim, hold } = this.shown;
    box.classList.toggle("dim", dim);
    box.classList.remove("good", "bad");
    if (hold) {
      word.textContent = "Hold a note…";
      detail.textContent = "";
    } else if (!verdict) {
      word.textContent = "Sing a note";
      detail.textContent = "and hold it";
    } else {
      box.classList.add(verdict.kind === "wobble" ? "bad" : "good");
      word.textContent = verdict.kind === "straight" ? "Straight" : verdict.kind === "vibrato" ? "Vibrato" : "Wobble";
      detail.textContent = verdictText(verdict).split(" · ").slice(verdict.kind === "wobble" ? 0 : 1).join(" · ").replace(/^Wobble: /, "");
    }
  }

  // --- drawing ---

  private loop(): void {
    if (!this.active) return;
    this.raf = requestAnimationFrame(() => this.loop());
    this.render();
  }

  private render(): void {
    const micOff = !this.host.micOn();
    const overlay = this.$("viMicOff");
    if (overlay.hidden !== !micOff) overlay.hidden = !micOff;
    if (micOff && this.points.length) this.gapNext = true;
    const pyin = this.$("viPyin");
    const isPyin = this.host.pitchMethod() === "pyin";
    if (pyin.hidden === isPyin) pyin.hidden = !isPyin;

    const cv = this.$<HTMLCanvasElement>("viCanvas");
    const cw = cv.clientWidth;
    const ch = cv.clientHeight;
    if (!cw || !ch) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, cw, ch);

    const n = this.points.length;
    const right = n ? this.points[n - 1].t - this.offset : 0;
    const x = (t: number) => cw - (right - t) * PX_PER_SEC;
    let vis: Point[] = [];
    if (n) {
      let a = n - 1;
      while (a > 0 && x(this.points[a].t) > LABEL_GUTTER) a--;
      let b = n - 1;
      while (b > 0 && x(this.points[b - 1].t) > cw) b--;
      vis = this.points.slice(a, b + 1);
    }

    // The centre: the note at the right edge (live: the one being sung).
    const recent: number[] = [];
    for (let i = vis.length - 1; i >= 0 && vis[i].t >= right - MEDIAN_SEC; i--) if (vis[i].midi !== null) recent.push(vis[i].midi!);
    recent.sort((p, q) => p - q);
    const target = centreTarget(this.paused ? null : this.splitter.current(), this.notes, right, recent.length ? recent[Math.floor(recent.length / 2)] : null);
    if (target !== null) this.centre = nextCentre(this.centre, target);
    const centre = this.centre ?? 60;
    const top = LABEL_TOP;
    const h = ch - top - 6;
    const y = (m: number) => top + h / 2 - ((m - centre) / (2 * SPAN)) * h;

    // Semitone lines with names.
    g.font = "11px system-ui, sans-serif";
    g.lineWidth = 1;
    for (let m = Math.ceil(centre - SPAN); m <= Math.floor(centre + SPAN); m++) {
      g.strokeStyle = "rgba(255,255,255,0.18)";
      g.beginPath();
      g.moveTo(LABEL_GUTTER, Math.round(y(m)) + 0.5);
      g.lineTo(cw, Math.round(y(m)) + 0.5);
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.8)";
      g.fillText(midiName(m), 4, y(m) + 4);
    }
    if (!n) return;

    g.save();
    g.beginPath();
    g.rect(LABEL_GUTTER, 0, cw - LABEL_GUTTER, ch);
    g.clip();
    // Breaks in capture (Pause, microphone off).
    g.strokeStyle = "rgba(200,200,200,0.5)";
    for (const p of vis) {
      if (!p.gap) continue;
      g.beginPath();
      g.moveTo(Math.round(x(p.t)) + 0.5, top);
      g.lineTo(Math.round(x(p.t)) + 0.5, ch);
      g.stroke();
    }
    // The pitch line, with gaps where there is no pitch.
    g.save();
    g.beginPath();
    g.rect(LABEL_GUTTER, top, cw - LABEL_GUTTER, ch - top);
    g.clip();
    g.strokeStyle = "#5fd0ff";
    g.lineWidth = 2;
    g.lineJoin = "round";
    g.beginPath();
    let pen = false;
    for (const p of vis) {
      if (p.midi === null || p.gap) {
        pen = false;
        if (p.midi === null) continue;
      }
      if (pen) g.lineTo(x(p.t), y(p.midi));
      else g.moveTo(x(p.t), y(p.midi));
      pen = true;
    }
    g.stroke();
    g.restore();
    // Labels of held notes along the top, on two rows so neighbours don't overlap.
    g.font = "12px system-ui, sans-serif";
    let row = 0;
    let lastEnd = -Infinity;
    for (const note of this.notes) {
      const x0 = x(note.from);
      const x1 = x(note.to);
      if (x1 < LABEL_GUTTER || x0 > cw) continue;
      const colour = note.verdict!.kind === "wobble" ? BAD : GOOD;
      const text = labelText(note);
      row = x0 < lastEnd ? 1 - row : 0;
      const ty = 14 + row * 15;
      g.fillStyle = colour;
      g.fillRect(x0, top - 3, Math.max(2, x1 - x0), 2);
      g.fillText(text, Math.max(LABEL_GUTTER + 2, x0), ty);
      lastEnd = Math.max(LABEL_GUTTER + 2, x0) + g.measureText(text).width + 8;
    }
    g.restore();
  }
}
