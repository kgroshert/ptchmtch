/**
 * The voice setup wizard: about a minute of singing sets the microphone threshold for this device
 * and measures the singer's range for "My voice". Steps: stay quiet (room noise → threshold), hold
 * a comfortable note (checks that pitch shows; lowers the threshold if needed), slide down and up
 * (the range), then a summary to save.
 */
import { VOICES } from "./exercises";
import { midiName, type PitchSample, type PitchTracker } from "./pitch";
import { checkGate, noiseGate, slideRange, VOICED_DB, type LevelFrame, type SlideFrame } from "./voice-analysis";
import { closestType, MARGIN, rangeText, saveProfile, spanOk } from "./voice";

export interface VoiceSetupDeps {
  /** Turns the microphone on if needed; null if unavailable. */
  mic: () => Promise<PitchTracker | null>;
  micWasOn: () => boolean;
  micOff: () => void;
  /** The saved threshold (dB). */
  savedGateDb: () => number;
  /** Sets the tracker's threshold for now, without saving it. */
  setTrackerGate: (db: number) => void;
  /** Saves the threshold. */
  saveGate: (db: number) => void;
  onSaved: () => void;
  /** Which microphone the threshold is set for, as a sentence. */
  device: () => string;
}

type Step = "intro" | "quiet" | "hold" | "slide" | "summary" | "stopped";

const QUIET_SEC = 2;
/** Pitch heard while holding before the threshold is judged (s). */
const HOLD_PITCHED_SEC = 1.5;
/** …or this long after the voice was first heard. */
const HOLD_MAX_SEC = 2.5;
const MAX_LOWERINGS = 3;
/** With no voice heard this long into the hold, say so (s). */
const HINT_AFTER_SEC = 8;
/** Done is offered this long into the slide (s). */
const DONE_AFTER_SEC = 1;
/** The slide ends by itself after this much silence, once it went both ways. */
const END_SILENCE_SEC = 1.5;
/** "Both ways" means at least this many semitones below and above the held note. */
const BOTH_WAYS = 2;
const SEEN_KEY = "ptchmtch.setupSeen";

const toDb = (level: number) => 20 * Math.log10(Math.max(1e-6, level));
const typeLabel = (low: number, high: number) => VOICES.find((v) => v.id === closestType(low, high))!.label;

export class VoiceSetup {
  private step: Step = "intro";
  private timer = 0;
  private wasOn = false;
  private saved = false;
  // Quiet.
  private levels: number[] = [];
  private noiseDb = -70;
  private gateDb = -48;
  // Hold.
  private held: LevelFrame[] = [];
  private heldPitches: number[] = [];
  private pitchedSec = 0;
  private voiceAt: number | null = null;
  private lastT: number | null = null;
  private lowerings = 0;
  private holdFrom: number | null = null;
  private hinted = false;
  private start = 60;
  // Slide.
  private slide: SlideFrame[] = [];
  private slideAt = 0;
  private lastPitchAt = 0;
  private range: { low: number; high: number } | null = null;
  private rangeAt = 0;
  private colors: { line: string; muted: string; accent: string } | null = null;

  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.dlg.querySelector<T>(`#${id}`)!;

  constructor(
    private dlg: HTMLDialogElement,
    private deps: VoiceSetupDeps,
  ) {
    this.$("vsCancel").addEventListener("click", () => this.dlg.close());
    this.$("vsStart").addEventListener("click", () => void this.begin());
    this.$("vsAgain").addEventListener("click", () => this.quiet());
    this.$("vsRetry").addEventListener("click", () => this.hold());
    this.$("vsDone").addEventListener("click", () => this.endSlide());
    this.$("vsSave").addEventListener("click", () => this.save());
    this.dlg.addEventListener("close", () => this.cleanup());
  }

  open(): void {
    this.saved = false;
    this.step = "intro";
    this.show({
      stepText: "",
      text: "Set up your voice and microphone · about a minute. You'll stay quiet for a moment, hold a comfortable note, then slide down and up.",
      buttons: ["vsStart"],
      cancel: "Skip",
    });
    if (!this.dlg.open) this.dlg.showModal();
  }

  /** A step is listening to the microphone (other trainers should leave the samples alone). */
  get listening(): boolean {
    return this.dlg.open && (this.step === "quiet" || this.step === "hold" || this.step === "slide");
  }

  /** Receives every pitch sample; only used while a step is listening. */
  push(s: PitchSample): void {
    if (this.step !== "quiet" && this.step !== "hold" && this.step !== "slide") return;
    // Thresholds are judged on the voice band, like the tracker's gate.
    const db = toDb(s.voiceLevel);
    this.$("vsLevel").style.width = `${Math.min(100, s.level * 400)}%`;
    this.$("vsNote").textContent = s.midi === null ? "—" : midiName(s.midi);
    if (this.step === "quiet") this.levels.push(db);
    else if (this.step === "hold") this.pushHold(s, db);
    else this.pushSlide(s);
  }

  // --- steps ---

  private async begin(): Promise<void> {
    this.wasOn = this.deps.micWasOn();
    this.$("vsStatus").textContent = "";
    const mic = await this.deps.mic();
    // Closed while the browser was asking for the microphone: don't start listening.
    if (!this.dlg.open) {
      if (mic && !this.wasOn) this.deps.micOff();
      return;
    }
    if (!mic) {
      this.$("vsStatus").textContent = "The microphone is unavailable: allow it for this site and try again.";
      return;
    }
    this.gateDb = this.deps.savedGateDb();
    this.quiet();
  }

  private quiet(): void {
    clearTimeout(this.timer);
    this.step = "quiet";
    this.levels = [];
    this.lowerings = 0;
    this.deps.setTrackerGate(this.deps.savedGateDb());
    this.show({ stepText: "1 of 3", text: "Stay quiet for 2 seconds, where you'll sing.", buttons: [], live: true });
    this.timer = window.setTimeout(() => {
      const g = noiseGate(this.levels);
      if (!g) return this.fail("Couldn't measure: is the microphone on?");
      this.noiseDb = g.noiseDb;
      this.gateDb = g.gateDb;
      this.deps.setTrackerGate(g.gateDb);
      this.hold();
    }, QUIET_SEC * 1000);
  }

  private hold(): void {
    this.step = "hold";
    this.resetHold();
    this.show({ stepText: "2 of 3", text: "Sing a comfortable note and hold it.", buttons: [], live: true });
  }

  private resetHold(): void {
    this.held = [];
    this.heldPitches = [];
    this.pitchedSec = 0;
    this.voiceAt = null;
    this.lastT = null;
    this.holdFrom = null;
    this.hinted = false;
  }

  private pushHold(s: PitchSample, db: number): void {
    const dt = this.lastT === null ? 0 : Math.min(0.1, Math.max(0, s.time - this.lastT));
    this.lastT = s.time;
    this.held.push({ db, pitched: s.midi !== null });
    if (s.midi !== null) {
      this.heldPitches.push(s.midi);
      this.pitchedSec += dt;
    }
    if (this.voiceAt === null && db >= this.noiseDb + VOICED_DB) this.voiceAt = s.time;
    this.holdFrom ??= s.time;
    if (this.voiceAt === null && !this.hinted && s.time - this.holdFrom >= HINT_AFTER_SEC) {
      this.hinted = true;
      this.$("vsStatus").textContent = "Can't hear you yet: sing a little louder, or come closer to the microphone.";
    }
    if (this.pitchedSec < HOLD_PITCHED_SEC && (this.voiceAt === null || s.time - this.voiceAt < HOLD_MAX_SEC)) return;

    const c = checkGate(this.noiseDb, this.gateDb, this.held);
    if (c.kind === "lower" && this.lowerings < MAX_LOWERINGS) {
      this.lowerings++;
      this.gateDb = c.gateDb;
      this.deps.setTrackerGate(c.gateDb);
      this.resetHold();
      this.$("vsStatus").textContent = "Adjusting the microphone… keep holding.";
      return;
    }
    if (c.kind !== "ok") {
      this.step = "stopped";
      this.show({ stepText: "2 of 3", text: "Too quiet here: sing louder or move closer to the microphone.", buttons: ["vsRetry"], live: true });
      return;
    }
    const p = [...this.heldPitches].sort((a, b) => a - b);
    this.start = p[p.length >> 1];
    this.beginSlide();
  }

  private beginSlide(): void {
    this.step = "slide";
    this.slide = [];
    this.slideAt = this.lastT ?? 0;
    this.lastPitchAt = this.slideAt;
    this.range = null;
    this.rangeAt = 0;
    this.colors = null;
    this.show({
      stepText: "3 of 3",
      text: "Now slide down from that note as low as is easy, then up as high as is easy. Take your time.",
      buttons: ["vsDone"],
      live: true,
      trace: true,
    });
    this.$<HTMLButtonElement>("vsDone").disabled = true;
    this.drawTrace();
  }

  private pushSlide(s: PitchSample): void {
    if (!this.slide.length) this.slideAt = s.time;
    this.slide.push({ t: s.time, midi: s.midi });
    if (s.midi !== null) this.lastPitchAt = s.time;
    if (s.time - this.slideAt >= DONE_AFTER_SEC) this.$<HTMLButtonElement>("vsDone").disabled = false;
    // The range is worth recomputing a couple of times a second, not on every frame.
    if (s.time - this.rangeAt >= 0.5) {
      this.rangeAt = s.time;
      this.range = slideRange(this.slide);
      this.$("vsLowHigh").textContent = this.range ? `Lowest so far ${midiName(this.range.low)} · highest so far ${midiName(this.range.high)}` : "";
    }
    this.drawTrace();
    const r = this.range;
    const bothWays = !!r && r.low <= this.start - BOTH_WAYS && r.high >= this.start + BOTH_WAYS;
    if (bothWays && s.time - this.lastPitchAt >= END_SILENCE_SEC) this.endSlide();
  }

  private endSlide(): void {
    if (this.step !== "slide") return;
    const r = slideRange(this.slide);
    if (!r) return this.fail("No slide heard: slide down and up on one breath, or in two.");
    this.summary(r);
  }

  private summary(r: { low: number; high: number }): void {
    this.step = "summary";
    this.range = r;
    const low = r.low + MARGIN;
    const high = r.high - MARGIN;
    const ok = spanOk({ sungLow: r.low, sungHigh: r.high, at: "" });
    this.show({
      stepText: "Done",
      text:
        `You sang ${rangeText(r.low, r.high)} · exercises use ${ok || high >= low ? rangeText(low, high) : "—"} · closest to ${typeLabel(r.low, r.high)}. ` +
        `Pitch is detected from ${Math.round(this.gateDb)} dB.`,
      buttons: ["vsAgain", "vsSave"],
      cancel: "Cancel",
    });
    this.$<HTMLButtonElement>("vsSave").disabled = !ok;
    this.$("vsStatus").textContent = ok ? "" : "That's under an octave and a bit; try sliding further, or pick a voice type instead.";
  }

  private save(): void {
    if (this.step !== "summary" || !this.range) return;
    this.deps.saveGate(this.gateDb);
    saveProfile({ sungLow: this.range.low, sungHigh: this.range.high, at: new Date().toISOString() });
    this.saved = true;
    this.deps.onSaved();
    this.dlg.close();
  }

  private fail(msg: string): void {
    this.step = "stopped";
    this.show({ stepText: "", text: msg, buttons: ["vsAgain"], cancel: "Cancel" });
  }

  /** On closing, however it closed: nothing unsaved stays in effect. */
  private cleanup(): void {
    clearTimeout(this.timer);
    const listened = this.step !== "intro";
    this.step = "intro";
    if (listened && !this.saved) this.deps.setTrackerGate(this.deps.savedGateDb());
    if (listened && !this.wasOn) this.deps.micOff();
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* asked again next time */
    }
  }

  // --- display ---

  private show(o: { stepText: string; text: string; buttons: string[]; live?: boolean; trace?: boolean; cancel?: string }): void {
    this.$("vsStep").textContent = o.stepText;
    this.$("vsDevice").textContent = this.deps.device();
    this.$("vsText").textContent = o.text;
    this.$("vsStatus").textContent = "";
    this.$("vsLive").hidden = !o.live;
    this.$("vsCanvas").hidden = !o.trace;
    this.$("vsLowHigh").hidden = !o.trace;
    if (o.trace) this.$("vsLowHigh").textContent = "";
    for (const id of ["vsStart", "vsRetry", "vsAgain", "vsDone", "vsSave"]) {
      const b = this.$<HTMLButtonElement>(id);
      b.hidden = !o.buttons.includes(id);
      b.disabled = false;
    }
    this.$("vsCancel").textContent = o.cancel ?? "Cancel";
  }

  /** The slide so far: pitch over time, with the held note as a line. */
  private drawTrace(): void {
    const c = this.$<HTMLCanvasElement>("vsCanvas");
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // Theme colours, read once per slide (not on every sample).
    this.colors ??= (() => {
      const css = getComputedStyle(this.dlg);
      const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
      return { line: v("--line", "#ddd"), muted: v("--muted", "#777"), accent: v("--accent", "#2f6fde") };
    })();
    const col = this.colors;
    const pts = this.slide.filter((f): f is { t: number; midi: number } => f.midi !== null);
    let lo = this.start - 12;
    let hi = this.start + 12;
    for (const p of pts) {
      // Octave errors are drawn where the tracker put them, but don't stretch the view.
      if (Math.abs(p.midi - this.start) < 26) (lo = Math.min(lo, p.midi - 2)), (hi = Math.max(hi, p.midi + 2));
    }
    const t0 = this.slideAt;
    const span = Math.max(8, (pts.length ? pts[pts.length - 1].t : t0) - t0 + 1);
    const x = (t: number) => ((t - t0) / span) * w;
    const y = (m: number) => h - ((m - lo) / (hi - lo)) * h;
    // Octave lines (C) for orientation.
    g.strokeStyle = col.line;
    g.fillStyle = col.muted;
    g.font = "11px system-ui, sans-serif";
    g.lineWidth = 1;
    for (let m = Math.ceil(lo / 12) * 12; m <= hi; m += 12) {
      g.beginPath();
      g.moveTo(0, y(m));
      g.lineTo(w, y(m));
      g.stroke();
      g.fillText(midiName(m), 4, y(m) - 3);
    }
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(0, y(this.start));
    g.lineTo(w, y(this.start));
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = col.accent;
    g.lineWidth = 2;
    g.beginPath();
    // Octave errors are folded back next to the previous point (a slide can't jump an octave).
    let prev: { t: number; m: number } | null = null;
    for (const p of pts) {
      const near: boolean = prev !== null && p.t - prev.t < 0.1;
      const m: number = near ? p.midi - 12 * Math.round((p.midi - prev!.m) / 12) : p.midi;
      if (near) g.lineTo(x(p.t), y(m));
      else g.moveTo(x(p.t), y(m));
      prev = { t: p.t, m };
    }
    g.stroke();
  }
}
