import { DETECTORS, DetectorBank, PYinTracker, type DetectorId, type Estimate } from "./detectors";
import { JumpFilter, PitchSmoother } from "./pitch-filter";

export interface PitchSample {
  /** AudioContext time at which this sound reached the microphone (centre of the analysis window). */
  time: number;
  /** Fractional MIDI pitch (smoothed per Settings → Pitch detection), or null when no clear pitch was found. */
  midi: number | null;
  /** The same reading before smoothing (after the jump filter and median), for measuring range and vibrato. */
  rawMidi: number | null;
  /** When the unsmoothed reading was taken (`time` is the mean time of the smoothed readings). */
  rawTime: number;
  /**
   * A smoothed reading reported late, when a stretch ended (the rest of its average): it has no
   * unsmoothed reading of its own, so whatever measures the raw pitch skips it.
   */
  flushed?: true;
  /** Input level, 0..1 (RMS). */
  level: number;
  /** Level in the voice band (70–1500 Hz, RMS): what the pitch gate compares, so rumble and hiss count less. */
  voiceLevel: number;
}

/** One method's reading of the current frame, for comparing methods live. */
/** The reading before smoothing, at its own time (for measuring range, and later vibrato). */
export function unsmoothed<T extends { time: number; midi: number | null; rawTime: number; rawMidi: number | null }>(s: T): T {
  return { ...s, time: s.rawTime, midi: s.rawMidi };
}

export interface MethodReading {
  id: DetectorId;
  estimate: Estimate | null;
  /** Confidence reached that method's threshold. */
  accepted: boolean;
}

/** Tracks the singer's pitch from the microphone with a selectable detection method. */
/** The voice band the gate listens to (Hz). */
export const BAND_LOW_HZ = 70;
export const BAND_HIGH_HZ = 1500;

export class PitchTracker {
  onSample: (s: PitchSample) => void = () => {};
  /**
   * Receives the raw analysis window on every poll, with the AudioContext time of its last sample.
   * The buffer is reused, so read it synchronously.
   */
  onBuffer: ((buf: Float32Array, endTime: number) => void) | null = null;
  /** Further listeners for the raw window (alongside `onBuffer`), with the sample rate. */
  bufferListeners = new Set<(buf: Float32Array, endTime: number, sampleRate: number) => void>();
  /** Detection method, and the minimum confidence (0..1) per method for a pitch to be accepted. */
  method: DetectorId = "mpm";
  thresholds: Record<DetectorId, number> = Object.fromEntries(DETECTORS.map((d) => [d.id, d.threshold])) as Record<DetectorId, number>;
  /** When set, every method runs on every frame and reports here (for comparing them). */
  onCompare: ((readings: MethodReading[], level: number) => void) | null = null;
  /** RMS below this counts as silence. */
  gate = 0.008;

  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  /** The voice band (high-pass, low-pass) and its analyser, for the gate's level. */
  private band: BiquadFilterNode[] = [];
  private bandAnalyser: AnalyserNode | null = null;
  private bandBuf = new Float32Array(2048);
  private timer = 0;
  private bank = new DetectorBank(2048);
  private buf = new Float32Array(2048);
  private pyin = new PYinTracker();
  private pyinOn = false;
  private history: (number | null)[] = [];
  private jump = new JumpFilter();
  private smoother = new PitchSmoother();

  constructor(private ctx: AudioContext) {}

  /** Analysis window in samples. */
  get windowSize(): number {
    return this.bank.size;
  }

  set windowSize(n: number) {
    if (n === this.bank.size) return;
    this.bank = new DetectorBank(n);
    this.buf = new Float32Array(n);
    this.bandBuf = new Float32Array(n);
    if (this.analyser) this.analyser.fftSize = n;
    if (this.bandAnalyser) this.bandAnalyser.fftSize = n;
    this.history = [];
    this.pyin.reset();
    this.smoother.reset();
  }

  /** Smoothing window (s); 0 = off. Setting it restarts the averaging. */
  get smoothSec(): number {
    return this.smoother.windowSec;
  }

  set smoothSec(s: number) {
    this.smoother.windowSec = s;
  }

  get active(): boolean {
    return this.stream !== null;
  }

  /** The name of the microphone in use (also when it is the default one); null when off or unnamed. */
  get inputName(): string | null {
    return this.stream?.getAudioTracks()[0]?.label || null;
  }

  /** Called when the microphone goes away by itself (e.g. unplugged); the tracker has stopped. */
  onEnded?: () => void;

  /** Input latency reported by the browser, in seconds (0 if unknown). */
  get inputLatency(): number {
    const s = this.stream?.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number };
    return s?.latency ?? 0;
  }

  async start(deviceId?: string): Promise<void> {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        // Processing meant for speech distorts sung pitch; turn it all off.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const stream = this.stream;
    stream.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (this.stream !== stream) return;
      this.stop();
      this.onEnded?.();
    });
    await this.ctx.resume();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.bank.size;
    this.source.connect(this.analyser);
    const hp = new BiquadFilterNode(this.ctx, { type: "highpass", frequency: BAND_LOW_HZ });
    const lp = new BiquadFilterNode(this.ctx, { type: "lowpass", frequency: BAND_HIGH_HZ });
    this.band = [hp, lp];
    this.bandAnalyser = this.ctx.createAnalyser();
    this.bandAnalyser.fftSize = this.bank.size;
    this.source.connect(hp).connect(lp).connect(this.bandAnalyser);
    this.history = [];
    this.jump.reset();
    this.pyin.reset();
    this.smoother.reset();
    this.timer = window.setInterval(() => this.poll(), 15);
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.source?.disconnect();
    for (const n of this.band) n.disconnect();
    this.band = [];
    this.bandAnalyser = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.analyser = null;
  }

  private poll(): void {
    if (!this.analyser) return;
    const sr = this.ctx.sampleRate;
    const time = this.ctx.currentTime - this.buf.length / sr / 2;
    this.analyser.getFloatTimeDomainData(this.buf);
    this.onBuffer?.(this.buf, this.ctx.currentTime);
    for (const l of this.bufferListeners) l(this.buf, this.ctx.currentTime, sr);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const level = Math.sqrt(sum / this.buf.length);
    let voiceLevel = level;
    if (this.bandAnalyser) {
      this.bandAnalyser.getFloatTimeDomainData(this.bandBuf);
      let s2 = 0;
      for (let i = 0; i < this.bandBuf.length; i++) s2 += this.bandBuf[i] * this.bandBuf[i];
      voiceLevel = Math.sqrt(s2 / this.bandBuf.length);
    }

    let midi: number | null = null;
    this.bank.newFrame();
    const loud = voiceLevel >= this.gate;

    // pYIN decodes a few frames late; run it whenever it's selected or being compared.
    const usePyin = this.method === "pyin" || !!this.onCompare;
    if (usePyin && !this.pyinOn) this.pyin.reset();
    this.pyinOn = usePyin;
    const pyinOut = usePyin ? this.pyin.push(time, loud ? this.bank.pyinCandidates(this.buf, sr) : []) : null;

    const run = (id: DetectorId): MethodReading => {
      const estimate = id === "pyin" ? (pyinOut?.estimate ?? null) : loud ? this.bank.detect(id, this.buf, sr) : null;
      return { id, estimate, accepted: !!estimate && estimate.confidence >= this.thresholds[id] };
    };
    let mine: MethodReading;
    if (this.onCompare) {
      const all = DETECTORS.map((d) => run(d.id));
      this.onCompare(all, voiceLevel);
      mine = all.find((r) => r.id === this.method)!;
    } else mine = run(this.method);
    if (mine.accepted) midi = 69 + 12 * Math.log2(mine.estimate!.hz / 440);

    if (this.method === "pyin") {
      // The decoded line is already smooth; report it at the time of the frame it describes.
      if (pyinOut) this.emit(pyinOut.time, midi, level, voiceLevel);
      return;
    }
    this.emit(time, this.smooth(time, midi), level, voiceLevel);
  }

  /** Smooths a reading and reports it (plus, when a stretch ends, the rest of its average first). */
  private emit(time: number, raw: number | null, level: number, voiceLevel: number): void {
    const out = this.smoother.push(time, raw);
    for (let i = 0; i < out.length; i++) {
      const s: PitchSample = { time: out[i].time, midi: out[i].midi, rawMidi: raw, rawTime: time, level, voiceLevel };
      if (i < out.length - 1) s.flushed = true;
      this.onSample(s);
    }
  }

  /** Drops brief jumps (octave bursts), then a 3-point median against isolated glitches. */
  private smooth(time: number, raw: number | null): number | null {
    const midi = this.jump.push(time, raw);
    this.history.push(midi);
    if (this.history.length > 3) this.history.shift();
    const voiced = this.history.filter((m): m is number => m !== null);
    if (midi === null) return null;
    if (voiced.length < 3) return midi;
    return [...voiced].sort((a, b) => a - b)[1];
  }
}

/** Display smoothing of the pitch line: σ in seconds, and how far neighbours are taken into account. */
const SMOOTH_SIGMA = 0.02;
const SMOOTH_REACH = 0.05;

/**
 * Smooths a pitch line for drawing only (the analysis keeps the raw values): a Gaussian average
 * (σ 20 ms) over neighbours within ±50 ms. Neighbours are left out when they are silent, lie in
 * another `group` (e.g. a different target note, so steps stay sharp) or are more than a semitone
 * away (a jump, not wobble).
 */
export function smoothTrace(
  times: ArrayLike<number>,
  values: ArrayLike<number | null>,
  groups?: ArrayLike<unknown>,
): (number | null)[] {
  const n = values.length;
  const out: (number | null)[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null) {
      out[i] = null;
      continue;
    }
    let sum = 0;
    let wsum = 0;
    for (const dir of [-1, 1]) {
      for (let j = dir < 0 ? i : i + 1; j >= 0 && j < n; j += dir) {
        const dt = Math.abs(times[j] - times[i]);
        const u = values[j];
        if (dt > SMOOTH_REACH || u === null) break;
        if (groups && groups[j] !== groups[i]) break;
        if (Math.abs(u - v) > 1) continue;
        const w = Math.exp(-(dt * dt) / (2 * SMOOTH_SIGMA * SMOOTH_SIGMA));
        sum += u * w;
        wsum += w;
      }
    }
    out[i] = sum / wsum;
  }
  return out;
}

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export function midiName(midi: number): string {
  const n = Math.round(midi);
  return `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}
