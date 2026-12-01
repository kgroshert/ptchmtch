/** Offline checks for the per-device calibration store (Settings: threshold and latency per device). */
import { clearGate, emptyCal, gateFor, latencyFor, outputAction, outputName, setGate, setLatency, toDeviceCal } from "../src/devices";
import { done, expect } from "./check-util";

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

expect("falls back", eq(gateFor(emptyCal(), "EarPods", 0.008), { value: 0.008, own: false }));

{
  const c = emptyCal();
  setGate(c, "EarPods", 0.01);
  setGate(c, "Notepad-12FX", 0.002);
  expect("per mic", eq(gateFor(c, "EarPods", 0.008), { value: 0.01, own: true }) && eq(gateFor(c, "Notepad-12FX", 0.008), { value: 0.002, own: true }), JSON.stringify(c));
  clearGate(c, "EarPods");
  expect("clear", eq(gateFor(c, "EarPods", 0.008), { value: 0.008, own: false }) && gateFor(c, "Notepad-12FX", 0.008).own);
}

{
  const c = emptyCal();
  setLatency(c, "EarPods", "EarPods", 40);
  setLatency(c, "Notepad-12FX", "Notepad-12FX", 12);
  expect(
    "per pair",
    eq(latencyFor(c, "EarPods", "EarPods", 5), { value: 40, own: true }) &&
      eq(latencyFor(c, "Notepad-12FX", "Notepad-12FX", 5), { value: 12, own: true }) &&
      eq(latencyFor(c, "Notepad-12FX", "EarPods", 5), { value: 5, own: false }),
    JSON.stringify(c),
  );
  setLatency(c, null, "EarPods", 99);
  setLatency(c, "EarPods", null, 99);
  expect("pair needs both names", eq(latencyFor(c, "EarPods", "EarPods", 5), { value: 40, own: true }) && Object.keys(c.latencies).length === 2);
}

{
  const c = emptyCal();
  setGate(c, null, 1);
  expect("unknown name", eq(c, emptyCal()) && eq(gateFor(c, null, 0.008), { value: 0.008, own: false }));
}

expect("loads nothing", eq(toDeviceCal(undefined), emptyCal()));
expect("loads old data", eq(toDeviceCal({ gates: { a: "x", b: 0.01, c: NaN }, latencies: 5 }), { gates: { b: 0.01 }, latencies: {} }), JSON.stringify(toDeviceCal({ gates: { a: "x", b: 0.01 }, latencies: 5 })));

// Which output to use after the device list changes (startup, mic allowed, plugging in or out).
expect("not listed yet: keep waiting", outputAction("12fx", "", [], []) === "keep");
expect("listed once the mic is allowed: apply", outputAction("12fx", "", ["12fx", "spk"], []) === "apply");
expect("unplugged: back to default", outputAction("12fx", "12fx", ["spk"], []) === "default");
expect("picked in the chooser but not listed: keep", outputAction("x", "x", ["spk"], ["x"]) === "keep");
expect("no names listed (no permission): keep", outputAction("12fx", "12fx", [], []) === "keep");
expect("default wanted: keep", outputAction("", "", ["spk"], []) === "keep");
expect("in use and listed: keep", outputAction("12fx", "12fx", ["12fx"], []) === "keep");

// The output's name, for its calibration: listed, else remembered from an earlier listing or pick.
expect("named from the list", outputName("12fx", [{ id: "12fx", label: "Notepad-12FX" }], {}) === "Notepad-12FX");
expect("named from memory before listing", outputName("12fx", [], { "12fx": "Notepad-12FX" }) === "Notepad-12FX");
expect("unknown output", outputName("zz", [], {}) === null);
expect("default listed", outputName("", [{ id: "default", label: "MacBook Pro-Lautsprecher" }], {}) === "MacBook Pro-Lautsprecher");
expect("default unlisted", outputName("", [], {}) === "Default output");

done("devices");
