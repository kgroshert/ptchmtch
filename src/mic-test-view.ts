/**
 * Settings → Microphone test: measures the microphone in use (test noise or your voice, after 1 s of
 * quiet for its noise floor), saves the curve under its name and draws every saved curve of the
 * selected source together. The maths is in mic-test.ts; this file runs the steps and draws.
 */
import {
  buildCurve,
  Collector,
  colourOf,
  FADE_SEC,
  FLOOR_SEC,
  HIGH_HZ,
  LOW_HZ,
  MIN_VOICE_SEC,
  NOISE_SEC,
  NOISE_SETTLE_SEC,
  pinkNoise,
  PowerAverage,
  putCurve,
  removeCurve,
  sameDevice,
  STORE_KEY,
  TOP_DB,
  toMicCurves,
  VOICE_SEC,
  yBottom,
  type MicCurve,
  type Source,
} from "./mic-test";

export interface MicTestHost {
  /** Turns the microphone on if it's off; false if that failed. */
  ensureMic(): Promise<boolean>;
  micName(): string | null;
  outName(): string | null;
  /** The microphone threshold (RMS) for the microphone in use. */
  gate(): number;
  sampleRate(): number;
  bufferListeners: Set<(buf: Float32Array, endTime: number, sampleRate: number) => void>;
  startNoise(samples: Float32Array): { stop(): void };
  /** Stops any playback (score, exercises) before measuring. */
  stopPlayback(): void;
}

const HINTS: Record<Source, string> = {
  noise:
    "Plays pink noise through the output for 6 seconds. Use speakers, not headphones, and put each microphone at the same spot: the speaker and the room colour every curve the same way, so the differences between microphones are real.",
  voice:
    "Sing for 10 seconds, a held note or a phrase. Only sound above this microphone's threshold counts, so pauses and breaths don't pull the curve down.",
};

const CHART_H = 220;
const PAD = { l: 38, r: 8, t: 8, b: 20 };

interface Run {
  source: Source;
  mic: string;
  gate: number;
  started: number;
  phase: "floor" | "signal";
  floor: PowerAverage;
  signal: PowerAverage;
  binHz: number;
  hopSec: number;
  listener: (buf: Float32Array, endTime: number, sampleRate: number) => void;
  noise: { stop(): void } | null;
  timer: number;
}

export class MicTestView {
  private source: Source = "noise";
  private curves: MicCurve[] = [];
  private run: Run | null = null;
  /** Bumped by stop(): a measurement still waiting for the microphone then doesn't start. */
  private pending = 0;
  private starting = false;
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;

  constructor(
    private root: HTMLElement,
    private host: MicTestHost,
  ) {
    this.curves = this.load();
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#mtSource button"))
      b.addEventListener("click", () => {
        if (this.run) return;
        this.source = b.dataset.source as Source;
        this.refresh();
      });
    this.$("mtMeasure").addEventListener("click", () => {
      if (this.starting) return;
      if (this.run) {
        this.abandon();
        this.status("Stopped.");
      } else void this.measure();
    });
  }

  /** Redraws the mic line, the source switch, the hint, the chart and the legend. */
  refresh(): void {
    const mic = this.host.micName();
    this.$("mtMic").textContent = mic ? `Testing: ${mic}` : "Testing: microphone off (Measure turns it on)";
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#mtSource button")) {
      b.classList.toggle("on", b.dataset.source === this.source);
      b.disabled = !!this.run || this.starting;
    }
    const measure = this.$<HTMLButtonElement>("mtMeasure");
    measure.textContent = this.run ? "Stop" : "Measure";
    measure.disabled = this.starting;
    this.$("mtHint").textContent = HINTS[this.source];
    this.draw();
    this.legend();
  }

  /** Abandons a running measurement (the dialog closed), clearing its countdown. */
  stop(): void {
    this.pending++;
    if (!this.run) return;
    this.abandon();
    this.status("");
  }

  private status(t: string): void {
    this.$("mtStatus").textContent = t;
  }

  private load(): MicCurve[] {
    try {
      return toMicCurves(JSON.parse(localStorage.getItem(STORE_KEY) || "null"));
    } catch {
      return [];
    }
  }

  private save(): void {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, curves: this.curves }));
  }

  private async measure(): Promise<void> {
    const source = this.source;
    this.host.stopPlayback();
    const token = ++this.pending;
    this.starting = true;
    this.refresh();
    let ok = false;
    try {
      ok = await this.host.ensureMic();
    } finally {
      this.starting = false;
    }
    if (token !== this.pending) {
      this.refresh(); // Settings was closed meanwhile
      return;
    }
    if (!ok) {
      this.status("Microphone unavailable.");
      this.refresh();
      return;
    }
    const mic = this.host.micName();
    if (!mic) {
      this.status("Microphone unavailable.");
      this.refresh();
      return;
    }
    if (source === "noise" && sameDevice(mic, this.host.outName())) {
      this.status(`The noise would play through the ${mic} itself. Choose the computer's speakers (or another speaker) as the output in Settings.`);
      this.refresh();
      return;
    }
    const sr = this.host.sampleRate();
    const collector = new Collector();
    const run: Run = {
      source,
      mic,
      gate: this.host.gate(),
      started: performance.now(),
      phase: "floor",
      floor: new PowerAverage(),
      signal: new PowerAverage(),
      binHz: 0,
      hopSec: collector.hopSec(sr),
      listener: () => {},
      noise: null,
      timer: 0,
    };
    let signalFrom = Infinity;
    run.listener = (buf, endTime, rate) => {
      const f = collector.push(buf, endTime, rate);
      if (!f || this.run !== run) return;
      run.binHz = f.binHz;
      const age = (performance.now() - run.started) / 1000;
      if (run.phase === "floor") run.floor.add(f.power);
      else if (age >= signalFrom && (source === "noise" || f.voiceRms >= run.gate)) run.signal.add(f.power);
    };
    this.run = run;
    this.host.bufferListeners.add(run.listener);
    this.refresh();
    run.timer = window.setInterval(() => this.tick(run, (s) => (signalFrom = s)), 100);
    this.tick(run, (s) => (signalFrom = s));
  }

  /** The countdown, the step from floor to signal, the end, and the checks for a changed mic. */
  private tick(run: Run, setSignalFrom: (s: number) => void): void {
    if (this.run !== run) return;
    if (this.host.micName() !== run.mic) {
      this.abandon();
      this.status("The microphone changed or went off: measurement abandoned.");
      return;
    }
    const age = (performance.now() - run.started) / 1000;
    const signalSec = run.source === "noise" ? NOISE_SEC : VOICE_SEC;
    if (run.phase === "floor") {
      if (age < FLOOR_SEC) {
        this.status(`Stay quiet… ${Math.ceil(FLOOR_SEC - age)}`);
        return;
      }
      run.phase = "signal";
      run.started = performance.now();
      if (run.source === "noise") {
        setSignalFrom(NOISE_SETTLE_SEC);
        run.noise = this.host.startNoise(pinkNoise(Math.ceil((NOISE_SEC + FADE_SEC) * this.host.sampleRate()), Math.random));
      } else setSignalFrom(0);
    }
    const left = signalSec - (performance.now() - run.started) / 1000;
    if (left > 0) {
      this.status(`${run.source === "noise" ? "Playing noise…" : "Sing…"} ${Math.ceil(left)}`);
      return;
    }
    this.finish(run);
  }

  private finish(run: Run): void {
    this.end(run);
    const floor = run.floor.mean();
    const signal = run.signal.mean();
    if (run.source === "voice" && run.signal.count * run.hopSec < MIN_VOICE_SEC) {
      this.status("Too little singing above the threshold: sing louder, or calibrate the threshold.");
    } else if (!floor || !signal || !run.binHz) {
      this.status("Couldn't measure: is the microphone on?");
    } else {
      const c = buildCurve(signal, floor, run.binHz);
      this.curves = putCurve(this.curves, { ...c, mic: run.mic, source: run.source, date: new Date().toISOString() });
      this.save();
      this.status(`Saved for ${run.mic}.`);
    }
    this.refresh();
  }

  /** Stops the noise, the timer and the listening. */
  private end(run: Run): void {
    run.noise?.stop();
    window.clearInterval(run.timer);
    this.host.bufferListeners.delete(run.listener);
    if (this.run === run) this.run = null;
  }

  private abandon(): void {
    if (!this.run) return;
    this.end(this.run);
    this.refresh();
  }

  private shown(): MicCurve[] {
    return this.curves.filter((c) => c.source === this.source);
  }

  private legend(): void {
    const ul = this.$("mtLegend");
    ul.replaceChildren();
    for (const c of this.shown()) {
      const li = document.createElement("li");
      const sw = document.createElement("span");
      sw.className = "mt-swatch";
      sw.style.background = colourOf(c.mic, this.curves);
      const name = document.createElement("span");
      name.textContent = c.mic;
      const date = document.createElement("span");
      date.className = "muted";
      date.textContent = new Date(c.date).toLocaleDateString();
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn ghost small";
      del.textContent = "×";
      del.title = "Delete this curve";
      del.addEventListener("click", () => {
        this.curves = removeCurve(this.curves, c.mic, c.source);
        this.save();
        this.refresh();
      });
      li.append(sw, name, date, del);
      ul.append(li);
    }
  }

  private draw(): void {
    const cv = this.$<HTMLCanvasElement>("mtChart");
    const w = cv.clientWidth;
    if (!w) return; // dialog closed: drawn when it opens
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(CHART_H * dpr);
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, CHART_H);
    const css = getComputedStyle(cv);
    const fg = css.getPropertyValue("--fg").trim() || "#1d1f23";
    const muted = css.getPropertyValue("--muted").trim() || "#6b7079";
    const line = css.getPropertyValue("--line").trim() || "#dedcd6";
    const shown = this.shown();
    const bottom = yBottom(shown);
    const x0 = PAD.l;
    const x1 = w - PAD.r;
    const y0 = PAD.t;
    const y1 = CHART_H - PAD.b;
    const x = (hz: number) => x0 + ((x1 - x0) * Math.log(hz / LOW_HZ)) / Math.log(HIGH_HZ / LOW_HZ);
    const y = (db: number) => y0 + ((y1 - y0) * (TOP_DB - db)) / (TOP_DB - bottom);
    g.font = "11px system-ui, sans-serif";
    // the singer's formant
    g.fillStyle = "rgba(212, 160, 23, 0.14)";
    g.fillRect(x(2000), y0, x(4000) - x(2000), y1 - y0);
    // dB grid
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (let db = TOP_DB; db >= bottom; db -= 10) {
      g.strokeStyle = db === 0 ? muted : line;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0, Math.round(y(db)) + 0.5);
      g.lineTo(x1, Math.round(y(db)) + 0.5);
      g.stroke();
      g.fillStyle = muted;
      g.fillText(`${db > 0 ? "+" : ""}${db}`, x0 - 4, y(db));
    }
    // frequency grid
    g.textAlign = "center";
    g.textBaseline = "top";
    for (const [hz, label] of [[100, "100 Hz"], [1000, "1 kHz"], [10000, "10 kHz"]] as const) {
      g.strokeStyle = line;
      g.beginPath();
      g.moveTo(Math.round(x(hz)) + 0.5, y0);
      g.lineTo(Math.round(x(hz)) + 0.5, y1);
      g.stroke();
      g.fillStyle = muted;
      g.fillText(label, x(hz), y1 + 4);
    }
    if (!shown.length) {
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("No curves yet. Measure a microphone.", (x0 + x1) / 2, (y0 + y1) / 2);
      return;
    }
    const path = (hz: number[], db: number[]) => {
      g.beginPath();
      hz.forEach((h, i) => (i ? g.lineTo(x(h), y(db[i])) : g.moveTo(x(h), y(db[i]))));
      g.stroke();
    };
    for (const c of shown) {
      g.strokeStyle = colourOf(c.mic, this.curves);
      g.lineWidth = 1;
      g.setLineDash([4, 3]);
      path(c.hz, c.floor);
      g.setLineDash([]);
      g.lineWidth = 2;
      path(c.hz, c.db);
    }
  }
}
