/**
 * Support page: Breathing. Five guided timers: a circle that fills as you breathe in and empties as
 * you breathe out, the count, and a sound on every change so it works with closed eyes. The
 * sequences and the clock are in breathing.ts; this file draws, plays and keeps the settings.
 */
import { BreathRun, CHOICES, toSettings, type BreathId, type BreathSettings, type ChoiceKey, type Cue } from "./breathing";
import type { SupportHost } from "./support";

const KEY = "ptchmtch.breathing";
/** Sounds are scheduled this far ahead (s), so they sit exactly on the count. */
const AHEAD = 0.15;

const TEXT: Record<BreathId, { sub: string; how: string; avoid: string; warn?: string }> = {
  hiss: {
    sub: "Even, controlled airflow",
    how: "Breathe in low and wide, then a steady “sss” until the time is up: one smooth stream, no surges. Start at 15–20 s and add about 2 s a week.",
    avoid: "Going for length instead of evenness, or straining.",
  },
  straw: {
    sub: "Easy fold vibration, balanced pressure",
    how: "Hum through a straw (or a lip trill), quietly sliding through your comfortable range. A wide straw first, a narrower one later.",
    avoid: "Loud or forced sound. Keep it quiet and easy.",
  },
  counted: {
    sub: "Spending air slowly",
    how: "Breathe in for 4 counts, out on “sss” or “vvv” for 8. Once that's easy, lengthen the exhale to 12, then 16.",
    avoid: "Letting the inhale grow. Only the exhale gets longer.",
  },
  farinelli: {
    sub: "Stamina, ribs wide but not locked",
    how: "In, hold and out for the same count, one count more each round. Press “It wobbles” when it does: the count then stays there. A typical first ceiling is 7–8.",
    avoid: "A clamped throat on the hold.",
    warn: "Skip the hold if you are pregnant or have blood-pressure concerns: do Counted breath instead.",
  },
  catch: {
    sub: "Quick refills between fast phrases",
    how: "Hiss for 8 counts, take one silent low breath through the mouth on a single count, hiss again. The belly pops out, the shoulders stay still.",
    avoid: "An audible gasp: it tightens the throat before the next phrase.",
  },
};

export class BreathingView {
  private s: BreathSettings;
  private run: BreathRun | null = null;
  private wobbled = false;
  private timer = 0;
  private raf = 0;
  private wake: WakeLockSentinel | null = null;
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;

  constructor(
    private root: HTMLElement,
    private host: Pick<SupportHost, "breathCue" | "stopBreathCues">,
  ) {
    let saved: unknown = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch {
      /* defaults */
    }
    this.s = toSettings(saved);
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#brExercise button"))
      b.addEventListener("click", () => {
        this.stop();
        this.s.id = b.dataset.br as BreathId;
        this.changed();
      });
    for (const sel of this.root.querySelectorAll<HTMLSelectElement>("select[data-set]")) {
      const key = sel.dataset.set as ChoiceKey;
      for (const v of CHOICES[key]) sel.add(new Option(`${key === "beat" ? v.toFixed(1) : v}${sel.dataset.unit ?? ""}`, String(v)));
      sel.value = String(this.s[key]);
      sel.addEventListener("change", () => {
        this.s[key] = +sel.value;
        this.changed();
      });
    }
    const sound = this.$<HTMLInputElement>("brSound");
    sound.checked = this.s.sound;
    sound.addEventListener("change", () => {
      this.s.sound = sound.checked;
      this.save();
    });
    this.$("brStart").addEventListener("click", () => this.toggle());
    this.$("brWobble").addEventListener("click", () => {
      const c = this.run?.wobble(performance.now() / 1000) ?? null;
      if (c === null) return;
      this.s.ceiling = c;
      this.save();
      this.$<HTMLButtonElement>("brWobble").disabled = true;
      this.wobbled = true;
      this.$("brStart").focus({ preventScroll: true }); // a disabled button loses the keyboard
      this.showCeiling(`Staying at ${c}`);
    });
    // The browser drops the screen lock when the page is hidden.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && this.run) void this.keepAwake();
    });
    this.show();
  }

  /** Start, or stop a running exercise. */
  toggle(): void {
    if (this.run) this.stop();
    else this.start();
  }

  stop(): void {
    if (!this.run) return;
    this.end();
    this.host.stopBreathCues();
    this.show();
  }

  private start(): void {
    this.wobbled = false;
    this.run = new BreathRun({ ...this.s }, performance.now() / 1000);
    this.show();
    this.timer = window.setInterval(() => this.step(), 25);
    const frame = () => {
      if (!this.run) return;
      this.draw();
      this.raf = requestAnimationFrame(frame);
    };
    this.step();
    frame();
    void this.keepAwake();
  }

  /** Plays the sounds that are due, and ends the exercise when it's over. */
  private step(): void {
    const run = this.run;
    if (!run) return;
    const now = performance.now() / 1000;
    for (const c of run.advance(now, AHEAD)) this.play(c, now);
    if (!run.view(now).done) return;
    this.end();
    this.show();
    this.$("brLabel").textContent = "Done";
  }

  private play(c: Cue, now: number): void {
    if (this.s.sound) this.host.breathCue(c.kind, Math.max(0, c.at - now));
  }

  private end(): void {
    this.run = null;
    window.clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    void this.wake?.release().catch(() => {});
    this.wake = null;
  }

  private async keepAwake(): Promise<void> {
    try {
      const w = await navigator.wakeLock?.request("screen");
      if (!w) return;
      // Stopped meanwhile, or a second request: keep one at most.
      if (!this.run || (this.wake && !this.wake.released)) void w.release().catch(() => {});
      else this.wake = w;
    } catch {
      /* not allowed here: the screen may switch off */
    }
  }

  private changed(): void {
    this.save();
    this.show();
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.s));
    } catch {
      /* not remembered */
    }
  }

  private showCeiling(text?: string): void {
    this.$("brCeiling").textContent = text ?? (this.s.ceiling ? `Last ceiling: ${this.s.ceiling}` : "");
  }

  /** The controls and texts for the chosen exercise, running or not. */
  private show(): void {
    const on = !!this.run;
    const t = TEXT[this.s.id];
    for (const b of this.root.querySelectorAll<HTMLButtonElement>("#brExercise button")) b.classList.toggle("on", b.dataset.br === this.s.id);
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-br-for]")) el.hidden = !el.dataset.brFor!.split(" ").includes(this.s.id);
    for (const sel of this.root.querySelectorAll<HTMLSelectElement>("select[data-set]")) sel.disabled = on;
    this.$("brStart").textContent = on ? "Stop" : "Start";
    this.$<HTMLButtonElement>("brWobble").disabled = true; // until the first breath (see draw)
    this.showCeiling();
    this.$("brHow").textContent = t.how;
    this.$("brAvoid").textContent = t.avoid;
    this.$("brWarn").textContent = t.warn ?? "";
    this.$("brWarn").hidden = !t.warn;
    this.$("brStage").dataset.kind = "";
    this.$("brLabel").textContent = t.sub;
    this.$("brBig").textContent = "";
    this.$("brInfo").textContent = "";
    this.lung(0);
  }

  private draw(): void {
    const v = this.run!.view(performance.now() / 1000);
    const set = (id: string, text: string) => {
      const el = this.$(id);
      if (el.textContent !== text) el.textContent = text;
    };
    this.$("brStage").dataset.kind = v.kind;
    this.$<HTMLButtonElement>("brWobble").disabled = this.wobbled || v.kind === "ready";
    set("brLabel", v.label);
    set("brBig", v.big);
    set("brInfo", v.info);
    this.lung(v.lung);
  }

  private lung(x: number): void {
    this.$("brLung").style.transform = `scale(${(0.4 + 0.6 * x).toFixed(3)})`;
  }
}
