/**
 * Support page: Siren. A live strip of the sung pitch across the whole voice range, newest at the
 * right edge, for watching sirens (slow slides low to high and back). No targets and no grading:
 * where the pitch drops out the line has a gap, and where it cracks (jumps more than JUMP_SEMIS
 * between two polls) a thin red connector marks it. Pause freezes the strip; drag to look back.
 * The Circle view shows the note you are passing through instead (the graph keeps recording).
 */
import { midiName, type PitchSample } from "./pitch";
import { MAX_POINTS, midiToY, PX_PER_SEC, segments, viewSpan, type SirenPoint } from "./siren-line";
import { PitchCircle } from "./pitch-circle";
import type { SupportHost, SupportPrefs } from "./support";
import type { VoiceRange } from "./voice";

const LABEL_GUTTER = 34;

export class SirenView {
  private active = false;
  private paused = false;
  private points: SirenPoint[] = [];
  private gapNext = false;
  /** Seconds back from the newest point that the right edge shows (when paused). */
  private offset = 0;
  private dirty = true;
  private fresh = false;
  private raf = 0;
  private drag: { x: number; offset: number } | null = null;
  private circle: PitchCircle;
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;

  constructor(
    private root: HTMLElement,
    private host: SupportHost,
    private range: () => VoiceRange,
    private prefs: SupportPrefs,
    private save: () => void,
  ) {
    this.circle = new PitchCircle(this.$<HTMLCanvasElement>("siCircle"));
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#siView button"))
      b.addEventListener("click", () => {
        this.prefs.sirenView = b.dataset.v === "circle" ? "circle" : "graph";
        this.save();
        this.showView();
      });
    this.showView();
    this.$("siPause").addEventListener("click", () => this.setPaused(!this.paused));
    const cv = this.$<HTMLCanvasElement>("siCanvas");
    cv.addEventListener("pointerdown", (e) => {
      if (!this.paused) return;
      this.drag = { x: e.clientX, offset: this.offset };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      this.offset = Math.max(0, Math.min(this.maxOffset(cv.clientWidth), this.drag.offset + (e.clientX - this.drag.x) / PX_PER_SEC));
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
    this.dirty = true;
    this.loop();
  }

  /** Stops drawing and clears the strip (leaving the page or the exercise). */
  deactivate(): void {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.points = [];
    this.gapNext = false;
    this.offset = 0;
    this.drag = null;
    this.setPaused(false);
    this.circle.clear();
  }

  private get onCircle(): boolean {
    return this.prefs.sirenView === "circle";
  }

  /** Shows the chosen view: the strip (with Pause) or the circle. The circle is always live. */
  private showView(): void {
    const c = this.onCircle;
    if (c && this.paused) this.setPaused(false);
    this.$("siCanvas").classList.toggle("si-off", c);
    this.$("siPause").classList.toggle("si-off", c);
    this.$("siCircle").classList.toggle("si-off", !c);
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#siView button")) b.classList.toggle("on", (b.dataset.v === "circle") === c);
    this.dirty = true;
  }

  /** Redraws everything (e.g. the voice changed, so the scale moves). */
  refresh(): void {
    this.dirty = true;
  }

  private setPaused(p: boolean): void {
    if (this.paused && !p) {
      if (this.points.length) this.gapNext = true;
      this.offset = 0;
      this.dirty = true;
    }
    this.paused = p;
    const b = this.$<HTMLButtonElement>("siPause");
    b.textContent = p ? "Play" : "Pause";
    b.title = p ? "Back to live" : "Freeze the strip; drag it to look back";
    this.$("siCanvas").classList.toggle("paused", p);
  }

  private maxOffset(cw: number): number {
    const n = this.points.length;
    if (n < 2) return 0;
    return Math.max(0, this.points[n - 1].t - this.points[0].t - (cw - LABEL_GUTTER) / PX_PER_SEC);
  }

  // --- input ---

  push(s: PitchSample): void {
    // The microphone is busy elsewhere (the voice setup): nothing is shown. Paused: nothing goes on the strip.
    if (!this.active || !this.host.micOn()) return;
    this.circle.update(s.midi);
    if (this.paused) return;
    const p: SirenPoint = { t: s.time, midi: s.midi };
    if (this.gapNext) {
      p.gap = true;
      this.gapNext = false;
    }
    this.points.push(p);
    if (this.points.length > MAX_POINTS + 2000) this.points.splice(0, this.points.length - MAX_POINTS);
    this.fresh = true;
  }

  // --- drawing ---

  private loop(): void {
    if (!this.active) return;
    this.raf = requestAnimationFrame(() => this.loop());
    this.render();
  }

  private render(): void {
    const micOff = !this.host.micOn();
    const overlay = this.$("siMicOff");
    if (overlay.hidden !== !micOff) overlay.hidden = !micOff;
    // The microphone went off: a gap where it comes back.
    if (micOff && this.points.length) this.gapNext = true;
    if (this.onCircle) {
      this.circle.render();
      return;
    }

    const cv = this.$<HTMLCanvasElement>("siCanvas");
    const cw = cv.clientWidth;
    const ch = cv.clientHeight;
    if (!cw || !ch) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
      this.dirty = true;
    }
    if (!this.dirty && !(this.fresh && this.offset === 0)) return;
    this.dirty = false;
    this.fresh = false;

    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, cw, ch);
    // Only the points in view (plus one either side, so lines reach the edges).
    const n = this.points.length;
    const right = n ? this.points[n - 1].t - this.offset : 0;
    const x = (t: number) => cw - (right - t) * PX_PER_SEC;
    let vis: SirenPoint[] = [];
    if (n) {
      let a = n - 1;
      while (a > 0 && x(this.points[a].t) > LABEL_GUTTER) a--;
      let b = n - 1;
      while (b > 0 && x(this.points[b - 1].t) > cw) b--;
      vis = this.points.slice(a, b + 1);
    }
    // The scale grows to fit what is in view (falsetto above the voice type, say).
    let seen: { low: number; high: number } | null = null;
    for (const p of vis) {
      if (p.midi === null) continue;
      if (!seen) seen = { low: p.midi, high: p.midi };
      else {
        if (p.midi < seen.low) seen.low = p.midi;
        if (p.midi > seen.high) seen.high = p.midi;
      }
    }
    const { low, high } = viewSpan(this.range(), seen);
    const y = (m: number) => midiToY(m, low, high, ch);

    // Semitone lines, stronger on each C, with C names at the left.
    g.font = "11px system-ui, sans-serif";
    g.lineWidth = 1;
    for (let m = Math.ceil(low); m <= Math.floor(high); m++) {
      const c = m % 12 === 0;
      g.strokeStyle = c ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.08)";
      g.beginPath();
      g.moveTo(c ? 0 : LABEL_GUTTER, y(m) + 0.5);
      g.lineTo(cw, y(m) + 0.5);
      g.stroke();
      if (c) {
        g.fillStyle = "rgba(255,255,255,0.8)";
        g.fillText(midiName(m), 4, y(m) - 3);
      }
    }

    if (!n) return;
    const { runs, cracks } = segments(vis);

    g.save();
    g.beginPath();
    g.rect(LABEL_GUTTER, 0, cw - LABEL_GUTTER, ch);
    g.clip();
    // Breaks in capture (Pause, microphone off).
    g.strokeStyle = "rgba(200,200,200,0.7)";
    for (const p of vis) {
      if (!p.gap) continue;
      g.beginPath();
      g.moveTo(Math.round(x(p.t)) + 0.5, 0);
      g.lineTo(Math.round(x(p.t)) + 0.5, ch);
      g.stroke();
    }
    // The pitch line.
    g.strokeStyle = "#5fd0ff";
    g.fillStyle = "#5fd0ff";
    g.lineWidth = 2;
    g.lineJoin = "round";
    g.lineCap = "round";
    for (const r of runs) {
      if (r.from === r.to) {
        const p = vis[r.from];
        g.fillRect(x(p.t) - 1, y(p.midi!) - 1, 2, 2);
        continue;
      }
      g.beginPath();
      for (let i = r.from; i <= r.to; i++) {
        const p = vis[i];
        if (i === r.from) g.moveTo(x(p.t), y(p.midi!));
        else g.lineTo(x(p.t), y(p.midi!));
      }
      g.stroke();
    }
    // Cracks: a thin red connector across the jump.
    g.strokeStyle = "#ff4d4d";
    g.lineWidth = 1;
    for (const c of cracks) {
      const p = vis[c.to];
      const q = vis[c.from];
      const cx = Math.round(x(p.t)) + 0.5;
      g.beginPath();
      g.moveTo(cx, y(q.midi!));
      g.lineTo(cx, y(p.midi!));
      g.stroke();
    }
    g.restore();
  }
}
