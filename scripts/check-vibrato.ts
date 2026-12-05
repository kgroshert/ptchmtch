/** Offline checks for the Vibrato exercise's logic (verdicts, held notes, the flicker hold, labels). */
import { centreTarget, judge, labelText, liveVerdict, nextCentre, NoteSplitter, VerdictHold, type HeldNote, type Verdict } from "../src/vibrato-live";
import { done, expect, rng } from "./check-util";

const DT = 0.015;
type P = { time: number; midi: number };
/** Points for `sec` seconds from t0, pitch from f(t since t0). */
function note(t0: number, sec: number, f: (t: number) => number): P[] {
  const out: P[] = [];
  for (let t = 0; t < sec - 1e-9; t += DT) out.push({ time: t0 + t, midi: f(t) });
  return out;
}
const vib = (rate: number, cents: number, base = 55) => (t: number) => base + (cents / 100) * Math.sin(2 * Math.PI * rate * t);
const show = (v: Verdict | null) => (v ? `${v.kind} [${v.reasons.join(",")}] ${v.rate.toFixed(2)}/s ±${v.extent.toFixed(0)}` : "null");

// --- verdicts ---
{
  const r = rng(1);
  const v = judge(note(0, 2, () => 55 + (r() - 0.5) * 0.1));
  expect("straight", v?.kind === "straight", show(v));
}
{
  const v = judge(note(0, 2, vib(6, 50)));
  expect("vibrato", v?.kind === "vibrato" && v.reasons.length === 0 && Math.abs(v.rate - 6) < 0.3, show(v));
}
{
  const v = judge(note(0, 2, vib(4, 60)));
  expect("too slow", v?.kind === "wobble" && v.reasons.includes("too slow"), show(v));
}
{
  const v = judge(note(0, 2, vib(6, 150)));
  expect("too wide", v?.kind === "wobble" && v.reasons.includes("too wide"), show(v));
}
{
  const v = judge(note(0, 2, vib(8.5, 50)));
  expect("too fast", v?.kind === "wobble" && v.reasons.includes("too fast"), show(v));
}
{
  const r = rng(7);
  let level = 0;
  let next = 0;
  const v = judge(
    note(0, 2, (t) => {
      if (t >= next) {
        level = (r() * 2 - 1) * 0.6;
        next = t + 0.1 + r() * 0.1;
      }
      return 55 + level;
    }),
  );
  expect("uneven", v?.kind === "wobble" && v.reasons.includes("uneven"), show(v));
}

// --- splitting into held notes ---
function split(points: (P | { time: number; midi: null })[]): HeldNote[] {
  const s = new NoteSplitter();
  const out: HeldNote[] = [];
  for (const p of points) {
    const n = s.push(p.time, p.midi);
    if (n) out.push(n);
  }
  const end = points[points.length - 1].time;
  for (let t = end + DT; t < end + 0.5; t += DT) {
    const n = s.push(t, null);
    if (n) out.push(n);
  }
  return out;
}
const silence = (t0: number, sec: number) => note(t0, sec, () => 0).map((p) => ({ time: p.time, midi: null }));
{
  const ns = split([...note(0, 1.5, () => 55), ...silence(1.5, 0.3), ...note(1.8, 1.5, () => 57)]);
  expect("two notes", ns.length === 2 && Math.abs(ns[0].midi - 55) < 0.05 && Math.abs(ns[1].midi - 57) < 0.05, JSON.stringify(ns.map((n) => n.midi)));
}
{
  const ns = split([...note(0, 0.7, () => 55), ...silence(0.7, 0.05), ...note(0.75, 0.8, () => 55)]);
  expect("short dropout", ns.length === 1, `${ns.length} notes`);
}
{
  const ns = split(note(0, 0.4, () => 55));
  expect("short note", ns.length === 1 && ns[0].verdict === null, JSON.stringify(ns));
}
{
  const ns = split(note(0, 2, vib(6, 150)));
  expect("wide wobble is one note", ns.length === 1, `${ns.length} notes`);
}
{
  const ns = split([...note(0, 0.15, (t) => 53 + (t / 0.15) * 2), ...note(0.15, 1.5, vib(6, 50))]);
  expect("scoop ignored", ns.length === 1 && ns[0].verdict?.kind === "vibrato", `${ns.length} notes, ${show(ns[0]?.verdict ?? null)}`);
}

// --- the live verdict ---
{
  const pts = note(0, 2, vib(6, 50));
  const early = pts.filter((p) => p.time <= 0.5);
  expect("live holds early", liveVerdict({ from: 0, points: early }, 0.5) === "hold");
  const v = liveVerdict({ from: 0, points: pts }, 2);
  expect("live vibrato", typeof v === "object" && v?.kind === "vibrato", typeof v === "object" ? show(v) : String(v));
  expect("live silent", liveVerdict(null, 2) === null);
}

// --- the flicker hold ---
const V = (kind: Verdict["kind"], reasons: Verdict["reasons"] = []): Verdict => ({ kind, reasons, rate: 6, extent: 50 });
{
  const h = new VerdictHold();
  let ok = true;
  for (let t = 0; t < 1; t += 0.05) h.push(t, V("vibrato"));
  for (let t = 1; t < 1.3; t += 0.05) ok &&= h.push(t, V("wobble", ["too slow"])).verdict?.kind === "vibrato";
  for (let t = 1.3; t < 2; t += 0.05) ok &&= h.push(t, V("vibrato")).verdict?.kind === "vibrato";
  expect("flicker held", ok);
  let last;
  for (let t = 2; t < 2.65; t += 0.05) last = h.push(t, V("wobble", ["too slow"]));
  expect("change taken", last?.verdict?.kind === "wobble", JSON.stringify(last));
  const held = h.push(2.7, "hold");
  expect("hold is immediate", held.hold && !held.dim, JSON.stringify(held));
}
{
  const h = new VerdictHold();
  for (let t = 0; t < 1; t += 0.05) h.push(t, V("straight"));
  const s = h.push(1, null);
  expect("silence dims", s.dim && s.verdict?.kind === "straight", JSON.stringify(s));
}

// --- the centre ---
expect("centre starts", nextCentre(null, 55.2) === 55.2);
expect("centre stays", nextCentre(55, 55.4) === 55);
expect("centre jumps", nextCentre(55, 55.6) === 55.6);

// --- a slow, wide wobble keeps the strip still (the centre follows the note, not the last 0.5 s) ---
{
  const sp = new NoteSplitter();
  const held: HeldNote[] = [];
  let centre: number | null = null;
  let jumps = 0;
  for (const p of note(0, 5, vib(3, 150))) {
    const n = sp.push(p.time, p.midi);
    if (n) held.push(n);
    const target = centreTarget(sp.current(), held, p.time, null);
    if (target === null) continue;
    const next = nextCentre(centre, target);
    // The first swings settle the note's median (during "Hold a note…"); after that it holds.
    if (centre !== null && next !== centre && p.time > 1) jumps++;
    centre = next;
  }
  expect("slow wide wobble: centre holds still", jumps === 0, `${jumps} jumps`);
}
{
  // Paused and dragged back: the note at the right edge.
  const held: HeldNote[] = [{ from: 0, to: 2, midi: 55, verdict: null }, { from: 2.5, to: 4, midi: 59, verdict: null }];
  expect("centre: a past note at the right edge", centreTarget(null, held, 1.5, 58) === 55);
  expect("centre: between notes, the recent median", centreTarget(null, held, 2.2, 57) === 57);
}

// --- pausing mid-note keeps the note ---
{
  const sp = new NoteSplitter();
  for (const p of note(0, 2, vib(6, 50))) sp.push(p.time, p.midi);
  const n = sp.end();
  expect("end: the note being sung is finished", n?.verdict?.kind === "vibrato", show(n?.verdict ?? null));
  expect("end: nothing is being sung after", sp.current() === null);
  expect("end: nothing to end twice", sp.end() === null);
}

// --- octave misreadings are folded back into the held note ---
{
  // A straight Ab3 (56) where the tracker reads Ab4 for 1.2 s and in short bursts.
  const r = rng(7);
  const sp = new NoteSplitter();
  const held: HeldNote[] = [];
  for (const p of note(0, 4, () => 56 + (r() - 0.5) * 0.08)) {
    const up = (p.time > 1.4 && p.time < 2.6) || (p.time > 0.3 && p.time % 0.7 < 0.03);
    const n = sp.push(p.time, sp.fold(p.time, up ? p.midi + 12 : p.midi));
    if (n) held.push(n);
  }
  const last = sp.end();
  if (last) held.push(last);
  expect("octave readings: one note", held.length === 1, held.map((n) => n.midi.toFixed(1)).join(" "));
  expect("octave readings: straight", held[0]?.verdict?.kind === "straight", show(held[0]?.verdict ?? null));
  expect("octave readings: at Ab3", Math.abs((held[0]?.midi ?? 0) - 56) < 0.2, String(held[0]?.midi));
}
{
  const sp = new NoteSplitter();
  for (const p of note(0, 1, () => 56)) sp.push(p.time, sp.fold(p.time, p.midi));
  expect("fold leaves a step to another note", sp.fold(1, 58) === 58 && sp.fold(1, 63) === 63);
  expect("fold brings an octave back", Math.abs(sp.fold(1, 68.2) - 56.2) < 1e-9 && Math.abs(sp.fold(1, 43.9) - 55.9) < 1e-9);
  expect("fold after a breath leaves it (a new note)", sp.fold(1.3, 68) === 68);
  expect("fold with no note leaves it", new NoteSplitter().fold(0, 68) === 68);
}

// --- label text ---
const N = (v: Verdict | null): HeldNote => ({ from: 0, to: 1, midi: 55, verdict: v });
const cases: [Verdict, string][] = [
  [{ kind: "vibrato", reasons: [], rate: 5.8, extent: 45 }, "G3 · Vibrato · 5.8/s · ±45¢"],
  [{ kind: "straight", reasons: [], rate: 0, extent: 8 }, "G3 · Straight · ±8¢"],
  [{ kind: "wobble", reasons: ["too slow"], rate: 4.1, extent: 60 }, "G3 · Wobble: too slow · 4.1/s · ±60¢"],
  [{ kind: "wobble", reasons: ["uneven"], rate: 0, extent: 60 }, "G3 · Wobble: uneven · ±60¢"],
];
for (const [v, want] of cases) expect(`label "${want}"`, labelText(N(v)) === want, labelText(N(v)));

done("vibrato");
