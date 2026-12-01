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

/**
 * What to do with the output after the device list changed: "apply" the wanted one (it's listed
 * now, e.g. once the microphone is allowed), go back to the "default" (the one in use was
 * unplugged), or "keep" things as they are. `wanted` is the saved choice, `current` the output in
 * use ("" = default), `listed` the ids the browser lists, `picked` outputs chosen in the browser's
 * own chooser this session (usable even if not listed). An empty list says nothing (no permission).
 */
export function outputAction(wanted: string, current: string, listed: string[], picked: string[]): "apply" | "default" | "keep" {
  if (listed.length === 0) return "keep";
  if (current !== "" && !listed.includes(current) && !picked.includes(current)) return "default";
  if (wanted !== "" && wanted !== current && listed.includes(wanted)) return "apply";
  return "keep";
}

/** The output's name: as listed, else as remembered (id → name); the default output's own name if listed. */
export function outputName(id: string, listed: { id: string; label: string }[], remembered: Record<string, string>): string | null {
  const l = listed.find((d) => d.id === (id || "default"))?.label;
  if (l) return l;
  if (id === "") return "Default output";
  return remembered[id] || null;
}
