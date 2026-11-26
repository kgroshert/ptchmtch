# Tracker Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gate pitch on a band-passed voice level, and drop octave-error bursts in the tracker itself.

**Architecture:**
- A pure `JumpFilter` (new `src/pitch-filter.ts`) runs in `PitchTracker` before the existing 3-point median.
- A second analyser behind 70 Hz high-pass and 1500 Hz low-pass `BiquadFilterNode`s gives `PitchSample.voiceLevel`. The gate, Calibrate and the setup wizard use it.

**Tech Stack:** TypeScript, Web Audio, tsx checks.

**Spec:** `docs/superpowers/specs/2026-11-26-tracker-filters-design.md`

## Global Constraints

- **Jump filter numbers:**
  - a jump is > 7 semitones from the stable pitch;
  - it's confirmed by 3 consecutive readings, each within 3 semitones of the previous pending one;
  - fresh start after ≥ 0.3 s without pitch;
  - pending frames report `null`.
- **Band-pass:** high-pass 70 Hz, then low-pass 1500 Hz, both `BiquadFilterNode` with the default Q.
- **Unchanged:**
  - the detectors get the unfiltered buffer;
  - `PitchSample.level` stays unfiltered RMS;
  - the pYIN path doesn't use the jump filter.
- **No commits** until the user says so.

## Review Focus

1. **Mic restarted (device change, `start()` again):** the filter state resets; no stale pending jump. → Task 1, step 3 (`reset` in `start`).
2. **A long octave error (> 3 frames)** is accepted by design: don't "fix" it with heuristics beyond the spec.
3. **Users with a calibrated `micGate`:** the threshold value is unchanged, and now compared to a slightly lower filtered level. Note it in the README Settings line. → Task 2.
4. **Score mode and `onBuffer` consumers** (latency calibration, recording) still see the raw buffer. → Task 2, step 3.

---

### Task 1: Jump filter

**Files:**
- Create: `src/pitch-filter.ts`
- Create: `scripts/check-tracker.ts`; add `&& tsx scripts/check-tracker.ts` to `check` in `package.json`
- Modify: `src/pitch.ts` (`smooth`, `start`)

**Interfaces:**
- Produces:
  - `class JumpFilter { push(t: number, midi: number | null): number | null; reset(): void }`
  - exported constants `JUMP_ST = 7`, `AGREE_ST = 3`, `CONFIRM = 3`, `FRESH_SEC = 0.3`

- [ ] **Step 1: Write `scripts/check-tracker.ts`.** Feed frames every 0.015 s, using a helper `run(values: (number|null)[]): (number|null)[]`. Expectations:
  - **steady:** a line 60 → 62 → 59 passes unchanged;
  - **1-frame burst:** a `72` among 60s → `null` at that frame, 60s around it;
  - **2-frame burst** → both `null`;
  - **held leap:** 60×10 then 72×10 → frames 11–12 are `null`, frame 13 onward is 72;
  - **small leap:** 60 then 65 → passes at once;
  - **wandering:** 60s, then 72, 79, 72, 72, 72 → the 79 restarts confirmation, so the first accepted 72 is the third of the final run;
  - **fresh after pause:** 60s, 20 nulls (0.3 s), then 75 → accepted at once;
  - **short pause:** 60s, 10 nulls (0.15 s), then 75 ×5 → the first two are `null`;
  - **reset:** after `reset()`, a 75 following 60s is accepted at once.
- [ ] **Step 2: Run `npx tsx scripts/check-tracker.ts`.** Expected: fails (the module is missing).
- [ ] **Step 3: Implement `JumpFilter`.**
  - Wire it into `PitchTracker`: `smooth(midi)` becomes `smooth(time, midi)`, which runs `jump.push(time, midi)` and then the existing median on its output.
  - `start()` calls `jump.reset()`.
- [ ] **Step 4: Run `npm run check && npx tsc --noEmit`.** Expected: everything passes.

### Task 2: Voice level through a band-pass

**Files:**
- Modify: `src/pitch.ts`:
  - `PitchSample` gets `voiceLevel: number` (RMS of the band-passed signal);
  - `start()` builds source → highpass(70) → lowpass(1500) → a second analyser, with the same `fftSize` (keep it in sync in the `windowSize` setter);
  - `poll()` computes `voiceLevel` and uses `loud = voiceLevel >= gate`;
  - `stop()` disconnects the new nodes.
- Modify: `src/main.ts`: `calLevels` collects `s.voiceLevel`.
- Modify: `src/voice-setup.ts` `push`: `db` from `s.voiceLevel`; the level bar keeps `s.level`.
- Modify: any other `PitchSample` construction sites (grep `onSample(` and `{ time:`): pYIN's sample also carries `voiceLevel`.
- Modify: `README.md`: in the Settings → Microphone threshold line, say the threshold is compared to the voice band (70–1500 Hz) so rumble and hiss count less; and that the jump filter drops brief octave jumps.

- [ ] **Step 1: Implement it.** Then run `npx tsc --noEmit && npm run check`. Expected: clean.
- [ ] **Step 2: Check in the browser preview.** The mic isn't available, so verify the filter in isolation:
  - In `javascript_tool`, render an `OfflineAudioContext` through the same two-filter chain.
  - A 40 Hz sine plus white noise loses at least 10 dB more than a 220 Hz sawtooth, which keeps ≥ 80% of its RMS within 2 dB.
  - The app page loads with no console errors.
- [ ] **Step 3: Confirm by reading the code** that `onBuffer` still receives the raw `this.buf`.
