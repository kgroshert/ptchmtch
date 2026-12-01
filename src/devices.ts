/**
 * Calibration per device: the microphone threshold per microphone, and the latency correction per
 * microphone + output pair. Keyed by the device's name (label), which stays the same when ids change.
 * A null name (not known yet, e.g. the mic is off) reads the fallback and writes nothing.
 */

export interface DeviceCal {
  /** Microphone threshold (RMS) by microphone name. */
  gates: Record<string, number>;
  /** Latency correction (ms) by "microphone|output". */
  latencies: Record<string, number>;
}

export const emptyCal = (): DeviceCal => ({ gates: {}, latencies: {} });

const pair = (mic: string, out: string) => `${mic}|${out}`;

export function gateFor(cal: DeviceCal, mic: string | null, fallback: number): { value: number; own: boolean } {
  const v = mic === null ? undefined : cal.gates[mic];
  return v === undefined ? { value: fallback, own: false } : { value: v, own: true };
}

export function latencyFor(cal: DeviceCal, mic: string | null, out: string | null, fallback: number): { value: number; own: boolean } {
  const v = mic === null || out === null ? undefined : cal.latencies[pair(mic, out)];
  return v === undefined ? { value: fallback, own: false } : { value: v, own: true };
}

export function setGate(cal: DeviceCal, mic: string | null, value: number): void {
  if (mic !== null) cal.gates[mic] = value;
}

export function clearGate(cal: DeviceCal, mic: string | null): void {
  if (mic !== null) delete cal.gates[mic];
}

export function setLatency(cal: DeviceCal, mic: string | null, out: string | null, ms: number): void {
  if (mic !== null && out !== null) cal.latencies[pair(mic, out)] = ms;
}

/** Saved data back into a DeviceCal, dropping anything that isn't a finite number. */
export function toDeviceCal(x: unknown): DeviceCal {
  const nums = (o: unknown): Record<string, number> => {
    const r: Record<string, number> = {};
    if (o && typeof o === "object")
      for (const [k, v] of Object.entries(o)) if (typeof v === "number" && Number.isFinite(v)) r[k] = v;
    return r;
  };
  const o = (x && typeof x === "object" ? x : {}) as Partial<Record<keyof DeviceCal, unknown>>;
  return { gates: nums(o.gates), latencies: nums(o.latencies) };
}
