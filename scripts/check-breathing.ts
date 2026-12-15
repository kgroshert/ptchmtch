/** Offline checks for the breathing exercises: sequences, the clock, the wobble, saved settings. */
import { BreathRun, DEFAULTS, lungAt, toSettings, type BreathSettings, type Cue } from "../src/breathing";
import { done, expect } from "./check-util";

const set = (o: Partial<BreathSettings>): BreathSettings => ({ ...DEFAULTS, ...o });

/** Runs an exercise on a 50 ms clock; returns its phases as "kind:seconds" and its sounds. */
function play(s: BreathSettings, opts: { wobbleAt?: number; every?: number } = {}) {
  const t0 = 100;
  const run = new BreathRun(s, t0);
  const cues: Cue[] = [];
  const phases: { kind: string; at: number }[] = [];
  let end = NaN;
  let wobbled = false;
  let ceiling: number | null = null;
  for (let i = 0; i < 200000; i++) {
    const t = t0 + i * (opts.every ?? 0.05);
    if (opts.wobbleAt !== undefined && !wobbled && t - t0 >= opts.wobbleAt) {
      ceiling = run.wobble(t);
      wobbled = true;
    }
    cues.push(...run.advance(t, 0.15));
    if (run.view(t).done) {
      end = t - t0;
      break;
    }
  }
  for (const c of cues) if (c.kind !== "tick") phases.push({ kind: c.kind, at: c.at - t0 });
  const seq = phases.slice(0, -1).map((p, i) => `${p.kind}:${+(phases[i + 1].at - p.at).toFixed(3)}`);
  return { seq, cues, end, ceiling, last: phases.at(-1)?.kind };
}
const eq = (name: string, got: string[], want: string) => expect(name, got.join(" ") === want, got.join(" "));

// sequences
eq("hiss", play(set({ id: "hiss", hissRounds: 2 })).seq, "ready:3 in:4 out:15 rest:20 in:4 out:15");
eq("hiss without rest", play(set({ id: "hiss", hissRounds: 2, hissRest: 0 })).seq, "ready:3 in:4 out:15 in:4 out:15");
eq("hiss target is in seconds, the inhale in counts", play(set({ id: "hiss", hissRounds: 1, beat: 1.5 })).seq, "ready:3 in:6 out:15");
eq("straw", play(set({ id: "straw", strawMin: 2 })).seq, "ready:3 free:120");
eq("counted", play(set({ id: "counted", countedRounds: 2, countedOut: 12 })).seq, "ready:3 in:4 out:12 rest:10 in:4 out:12");
eq("counted at 0.8 s", play(set({ id: "counted", countedRounds: 1, beat: 0.8 })).seq, "ready:3 in:3.2 out:6.4");
eq("farinelli adds a count per round and finishes the round", play(set({ id: "farinelli", farMin: 1 })).seq, "ready:3 in:4 hold:4 out:4 in:5 hold:5 out:5 in:6 hold:6 out:6 in:7 hold:7 out:7");
{
  const p = play(set({ id: "catch", catchMin: 1 }));
  eq("catch starts low and ends on a hiss", p.seq, "ready:3 in:4 out:8 in:1 out:8 in:1 out:8 in:1 out:8 in:1 out:8 in:1 out:8 in:1 out:8");
  expect("ends with the done sound", p.last === "done", p.last);
}

// the wobble, pressed in the hold of the 5-count round (3 + 12 + 7 s)
{
  const p = play(set({ id: "farinelli", farMin: 1 }), { wobbleAt: 22 });
  eq("wobble keeps the count", p.seq, "ready:3 in:4 hold:4 out:4 in:5 hold:5 out:5 in:5 hold:5 out:5 in:5 hold:5 out:5 in:5 hold:5 out:5");
  expect("ceiling", p.ceiling === 5, `${p.ceiling}`);
}
{
  // pressed just before a round ends, when the next round is already queued for its sound
  const run = new BreathRun(set({ id: "farinelli" }), 0);
  run.advance(14.9, 0.15);
  expect("late press takes the round on screen", run.wobble(14.9) === 4);
  const c: Cue[] = [];
  for (let t = 15; t < 60; t += 0.05) c.push(...run.advance(t, 0.15));
  const ins = c.filter((x) => x.kind === "in").map((x) => x.at);
  expect("late press: the next rounds stay at 4", Math.abs(ins[0] - 27) < 1e-6 && Math.abs(ins[1] - 39) < 1e-6, ins.join());
  expect("no wobble during the lead-in", new BreathRun(set({ id: "farinelli" }), 0).wobble(1) === null);
}

{
  // a late press shortens the queued round; the time spent must count its real length
  const p = play(set({ id: "farinelli", farStart: 3, farMin: 2, beat: 1.2 }), { wobbleAt: 3 + 10.7 });
  expect("late press: the full time is used", p.end >= 3 + 120 - 0.1, `${p.end}`);
}

// counts and what's shown
{
  const run = new BreathRun(set({ id: "counted" }), 0);
  run.advance(0, 0.15);
  expect("lead-in counts down", run.view(0.1).big === "3" && run.view(2.9).big === "1");
  run.advance(3, 0.15);
  expect("inhale counts up", run.view(3.1).big === "1" && run.view(6.9).big === "4" && run.view(3.1).label === "Breathe in");
  expect("round", run.view(3.1).info === "Round 1 of 5", run.view(3.1).info);
  run.advance(7, 0.15);
  run.advance(15, 0.15);
  expect("rest counts down", run.view(15.1).big === "10" && run.view(15.1).kind === "rest", run.view(15.1).big);
}
{
  const run = new BreathRun(set({ id: "straw" }), 0);
  run.advance(3, 0.15);
  expect("straw shows time left", run.view(3).big === "2:00" && run.view(63.5).big === "1:00", run.view(63.5).big);
}
{
  const p = play(set({ id: "counted", countedRounds: 1 }));
  expect("a tick per count, the first is the phase sound", p.cues.filter((c) => c.kind === "tick").length === 2 + 3 + 7, `${p.cues.filter((c) => c.kind === "tick").length}`);
  expect("no ticks in the rest", play(set({ id: "counted", countedRounds: 2 })).cues.filter((c) => c.kind === "tick").length === 2 + 2 * 10);
}
expect("lung", lungAt("in", 0) === 0 && lungAt("in", 1) === 1 && lungAt("hold", 0.5) === 1 && lungAt("out", 1) === 0 && lungAt("rest", 0.5) === 0);

// a late timer keeps the clock
{
  const a = play(set({ id: "farinelli", farMin: 1 })).seq.join();
  const slow = play(set({ id: "farinelli", farMin: 1 }), { every: 1.7 });
  expect("late timer: same sequence", slow.seq.join() === a, slow.seq.join());
  const run = new BreathRun(set({ id: "counted" }), 0);
  run.advance(0, 0.15);
  const burst = run.advance(30, 0.15).filter((c) => c.kind === "tick" && c.at < 29.5);
  expect("late timer: no burst of old ticks", burst.length === 0, `${burst.length}`);
  expect("late timer: no burst of old phase sounds", run.advance(60, 0.15).length <= 2);
}

// saved settings
{
  const j = (x: unknown) => JSON.stringify(x);
  expect("loads nothing", j(toSettings(null)) === j(DEFAULTS) && j(toSettings("x")) === j(DEFAULTS));
  const bad = toSettings({ id: "nope", beat: 0, hissSec: 1e9, hissRounds: NaN, hissRest: -5, strawMin: "2", countedOut: 9, farStart: 0, catchMin: null, sound: 1, ceiling: "7" });
  expect("bad values fall back", j(bad) === j(DEFAULTS), j(bad));
  const good = { ...DEFAULTS, id: "farinelli", beat: 1.2, hissSec: 17, hissRest: 0, sound: false, ceiling: 7 };
  expect("good values stay", j(toSettings(good)) === j(good));
}

done("breathing");
