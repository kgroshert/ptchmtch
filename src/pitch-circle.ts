/**
 * A chromatic pitch circle: the twelve notes on a ring (C at the top, clockwise), the nearest note
 * lit, a mark at the exact pitch, and the note with its octave big in the centre. One turn is one
 * octave. Knows nothing about the page it sits on: feed it pitches and render it each frame.
 */

import { midiName } from "./pitch";

const TAU = 2 * Math.PI;

/** Where a (fractional) MIDI pitch sits on the circle: the nearest note, cents from it, and the angle (radians from the top, clockwise). */
export function circleReading(midi: number): { nearest: number; cents: number; angle: number } {
  const nearest = Math.round(midi);
  return { nearest, cents: Math.round((midi - nearest) * 100), angle: ((((midi % 12) + 12) % 12) / 12) * TAU };
}

/** After the pitch is lost, the last note stays (dimmed) this long, so a breath doesn't blank it at once. */
export const HOLD_SEC = 0.5;

const pcName = (pc: number) => midiName(60 + pc).replace(/-?\d+$/, "");

export class PitchCircle {
  private midi: number | null = null;
  /** Wall-clock seconds when a pitch was last seen (so the hold runs out even when samples stop). */
  private seenAt = -Infinity;
  private live = false;

  constructor(private canvas: HTMLCanvasElement) {}

  /** The current pitch reading (null = no pitch). */
  update(midi: number | null): void {
    this.live = midi !== null;
    if (midi === null) return;
    this.midi = midi;
    this.seenAt = performance.now() / 1000;
  }

  /** Forgets the last pitch (e.g. when the view is cleared). */
  clear(): void {
    this.midi = null;
    this.live = false;
    this.seenAt = -Infinity;
  }

  render(): void {
    const cv = this.canvas;
    const size = Math.min(cv.clientWidth, cv.clientHeight);
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(cv.clientWidth * dpr) || cv.height !== Math.round(cv.clientHeight * dpr)) {
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    const cx = cv.clientWidth / 2;
    const cy = cv.clientHeight / 2;
    const R = size / 2 - 4;
    const r = R * 0.7;

    // Live only while readings keep coming (they stop when the microphone goes off).
    const since = performance.now() / 1000 - this.seenAt;
    const live = this.live && since < 0.1;
    const held = !live && since <= HOLD_SEC;
    const shown = this.midi !== null && (live || held) ? circleReading(this.midi) : null;
    const litPc = shown ? ((shown.nearest % 12) + 12) % 12 : -1;
    const seg = TAU / 12;
    const at = (a: number) => a - Math.PI / 2;

    // The ring: twelve segments centred on their notes, C at the top.
    g.lineWidth = 2;
    g.strokeStyle = "#000";
    for (let pc = 0; pc < 12; pc++) {
      const a0 = at(pc * seg - seg / 2);
      const a1 = at(pc * seg + seg / 2);
      const lit = pc === litPc;
      g.globalAlpha = lit && held ? 0.45 : 1;
      g.fillStyle = lit ? "#5fd0ff" : pc % 2 ? "#1c2330" : "#252e3d";
      g.beginPath();
      g.arc(cx, cy, R, a0, a1);
      g.arc(cx, cy, r, a1, a0, true);
      g.closePath();
      g.fill();
      g.stroke();
      const mid = at(pc * seg);
      const lr = (R + r) / 2;
      g.fillStyle = lit ? "#000" : "rgba(255,255,255,0.85)";
      g.font = `600 ${Math.round(R * 0.11)}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(pcName(pc), cx + lr * Math.cos(mid), cy + lr * Math.sin(mid));
    }
    g.globalAlpha = 1;

    // The inner disc.
    g.fillStyle = "#000";
    g.beginPath();
    g.arc(cx, cy, r - 1, 0, TAU);
    g.fill();

    if (!shown) {
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.font = `600 ${Math.round(R * 0.28)}px system-ui, sans-serif`;
      g.fillText("—", cx, cy);
      return;
    }
    g.globalAlpha = held ? 0.45 : 1;
    // The mark: a green band just inside the ring at the exact pitch.
    const a = at(shown.angle);
    g.strokeStyle = "#3ddc84";
    g.lineWidth = Math.max(6, R * 0.07);
    g.lineCap = "round";
    g.beginPath();
    g.arc(cx, cy, r - g.lineWidth, a - seg * 0.18, a + seg * 0.18);
    g.stroke();
    // The note, big, and the cents.
    g.fillStyle = "#fff";
    g.font = `700 ${Math.round(R * 0.28)}px system-ui, sans-serif`;
    g.fillText(midiName(shown.nearest), cx, cy - R * 0.04);
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.font = `${Math.round(R * 0.11)}px system-ui, sans-serif`;
    const c = shown.cents;
    g.fillText(`${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c)}¢`, cx, cy + R * 0.2);
    g.globalAlpha = 1;
  }
}
