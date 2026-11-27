# Pitch Smoothing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Smoothing setting that averages the tracked pitch for everything, plus removing onset judging and vibrato results, which averaging would break.

**Architecture:** A pure `PitchSmoother` (in `src/pitch-filter.ts`, next to `JumpFilter`) runs inside `PitchTracker` after the jump filter and the median, and also on pYIN's output. `PitchSample` carries both `midi` (smoothed) and `rawMidi`. Onset and vibrato judging are then removed from Score, Echo, the Pitch trainer, Messa, Glide and History. `src/vibrato.ts` stays for the later Vibrato exercise.

**Tech Stack:** TypeScript, Vite, tsx checks.

**Spec:** `docs/superpowers/specs/2026-11-27-smoothing-design.md` (read its "Settled after the builder check" section too)

## Global Constraints

- Branch `smoothing` from main. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Smoothing choices are Off (0) · 0.1 · 0.2 · 0.4 s; the default is 0.2. The pref is `pitchSmooth` (seconds), and other saved values fall back to 0.2.
- Restart the average on: null; more than 0.1 s since the previous reading; a reading more than 150 cents from the current average.
- The window is time-based, and the reported time is the mean of the averaged readings' times.
- `rawMidi` goes to the voice setup (range measuring) and later Vibrato. The method compare panel keeps the unsmoothed per-method readings.
- Note score = 62.5% accuracy + 37.5% in tune.
- `src/vibrato.ts` stays. Old saved prefs and History records with removed fields must still load.

## Review Focus

1. **Legato steps smaller than 1.5 semitones** (scales) are averaged across the note change for up to the window length. Score's judging window skips each note's start, but check that Echo's note splitting still finds the steps at 0.2 s and 0.4 s.
2. **Siren crack ticks** with smoothing on: a 3-semitone crack still produces a red tick (the restart puts the jump into one reading pair). Pinned in Task 1 (the step test).
3. **Changing Smoothing while singing:** no exception, and the averaging restarts.
4. **Old saved data:** prefs that contain `onsetMs`, and History records with `cleanRate`/`vibrato*`, load and render without errors.
5. **pYIN selected with smoothing on:** samples still arrive at pYIN's delayed times, smoothed, with no doubled delay beyond half the window.

---

### Task 1: The smoother, wired into the tracker and Settings

**Files:**
- Modify: `src/pitch-filter.ts`, `src/pitch.ts` (`PitchSample`, `PitchTracker`), `src/main.ts` (prefs, `applyDetection`, the Pitch detection dialog, `detectSummary`, `onSample` → `voiceSetup.push`), `index.html` (the dialog), `README.md` (Settings), `scripts/check-tracker.ts`.

**Interfaces:**
- Produces:
  - `export const SMOOTH_RESTART_CENTS = 150, SMOOTH_GAP_SEC = 0.1;`
  - `export class PitchSmoother { windowSec: number; push(t: number, midi: number | null): { time: number; midi: number | null }; reset(): void }`. With `windowSec` 0 it returns `{time: t, midi}` unchanged. Setting `windowSec` resets.
  - `PitchSample.rawMidi: number | null`;
  - `PitchTracker.smoothSec` (get/set; the setter resets the smoother).
  - Every place that builds a `PitchSample` literal must set `rawMidi`.

- [ ] **Step 1:** Add these to `scripts/check-tracker.ts`, using DT = 0.015 and seeded `rng` from check-util:
  - "smoothing calms jitter": 400 readings of `60 + (rng()-0.5)*0.4` at window 0.2 → the sd of the outputs (after the first 20) is < sd(input)/3;
  - "smoothing off passes through": window 0 → every output equals its input, with the same time;
  - "step is sharp": 30 × 60 then 30 × 62 → the first output after the step is ≥ 61.9;
  - "time is the mean": window 0.2, steady input at t = 0, 0.015, … → the output time at t = 0.3 equals the mean of the input times within [0.1, 0.3] (within 1e-9);
  - "null restarts": 20 × 60, null, then 61 → the output after the null is exactly 61;
  - "gap restarts": 20 × 60 at DT, then 61 at t + 0.2 → the output is exactly 61.
- [ ] **Step 2:** `npx tsx scripts/check-tracker.ts`. Expected: fails to import `PitchSmoother`.
- [ ] **Step 3:** Implement `PitchSmoother`:
  - keep `{t, m}` entries;
  - on push, restart if there's a null, a gap over `SMOOTH_GAP_SEC`, or `|m − mean| > SMOOTH_RESTART_CENTS/100`;
  - drop entries older than `t − windowSec` (keep `t_i ≥ t − windowSec − 1e-9`);
  - return the means.
- [ ] **Step 4:** `npm run check`. Expected: all suites pass.
- [ ] **Step 5: Tracker.**
  - **Normal path:** in `poll`, `rawMidi` = the value from `smooth()` (after the jump filter and median); `midi` and `time` come from the smoother.
  - **pYIN path:** `rawMidi` = the decoded value, and it is smoothed at `pyinOut.time`.
  - **Resets:** the smoother resets in `start`, in the `windowSize` setter, and when the method changes.
- [ ] **Step 6: Settings.**
  - **Pref:** `prefs.pitchSmooth`, default 0.2, validated against [0, 0.1, 0.2, 0.4].
  - **Dialog:** a "Smoothing" `<select id="detectSmooth">` (Off / 0.1 s / 0.2 s / 0.4 s) next to the window in the Pitch detection dialog. A hint: "Averages your pitch over this long, like a tuner's needle. Note changes stay sharp."
  - **Apply:** `applyDetection` sets `tracker.smoothSec`.
  - **Reset** restores it.
  - **Summary:** `detectSummary` appends `, smoothing 0.2 s` (or `, no smoothing`).
- [ ] **Step 7:** In `onSample`, the voice setup gets `{ ...s, midi: s.rawMidi }`.
- [ ] **Step 8: README.** Add a Settings bullet saying what Smoothing does, its choices and default, and that note changes stay sharp.
- [ ] **Step 9:** `npx tsc --noEmit && npm run check`. Expected: no type errors, and all suites pass.
- [ ] **Step 10:** Commit "Smooth the tracked pitch (Settings → Pitch detection)".

### Task 2: Remove onset judging

**Files:**
- Modify: `src/analysis.ts` (`analyseOnset`, `Onset`, `OnsetKind`, the summary onset fields, `noteScore`, `Settings.onsetMs`), `src/roll.ts` (onset colouring and tooltip), `src/diagnosis.ts` (the Onset column), `src/main.ts` (prefs and the UI for `onsetMs`, the session line "Onsets: …", `cleanRate` in `recordRun`), `index.html` (the `onsetMs` select and its label), `src/history.ts` (the `cleanRate` field, chart and column), `src/trainer.ts` (its `Settings` literal), `README.md`.
- Test: a new `scripts/check-score.ts`, appended to `npm run check`.

**Interfaces:**
- Produces: `NoteResult` without `onset`; `Settings = { toleranceCents; octaveFree }`; `noteScore(r) = 100 · (0.625·accuracy + 0.375·inTune)`.

- [ ] **Step 1:** Write `scripts/check-score.ts`:
  - "perfect note": `noteScore({cents:0,inTune:1,coverage:1,status:"good"} as NoteResult) === 100`;
  - "half off": `noteScore({cents:50,inTune:0,coverage:1,status:"close"} as NoteResult) === 31.25`;
  - "missed": `noteScore({…status:"missed"}) === 0`.
- [ ] **Step 2:** Run it. Expected: "half off" fails (the old formula gives 45).
- [ ] **Step 3:** Remove the onset pieces listed under Files and change `noteScore`. Old prefs carrying `onsetMs` are simply ignored, as are old History records carrying `cleanRate`.
- [ ] **Step 4:** `npx tsc --noEmit && npm run check`. Expected: no errors, and all suites pass, including score.
- [ ] **Step 5:** Commit "Drop onset judging".

### Task 3: Remove vibrato results

**Files:**
- Modify:
  - `src/analysis.ts`: in `evaluate`, no vibrato or centre line; the `singerRate` parameter goes; `NoteResult.vibrato` and `summarizeVibrato` go;
  - `src/main.ts`: `singerRate`, the vibrato summary line, and the `vibrato*` fields in `recordRun`;
  - `src/roll.ts`: the tooltip line;
  - `src/trainer.ts`: the vibrato KPI and averaging over a vibrato cycle; judge the pitch as it comes;
  - `src/echo.ts`: `SungNote.vibrato`, its exception in the steadiness check, and the "even vibrato" label;
  - `src/messa.ts` and `src/glide.ts`: the `vibrato` result field and its finding. Any internal use that keeps other findings correct stays;
  - `src/history.ts`: the `vibrato*` fields, charts and column, and the `vibrato` field on Messa/Glide sessions if present;
  - `scripts/check-messa.ts` and `scripts/check-glide.ts`: vibrato assertions removed. Glide's vibrato cases keep asserting that no false findings appear;
  - `README.md`: the Vibrato section goes, plus mentions of vibrato results in Score, the Pitch trainer, Echo, Messa, Glide and History. Add one line: "Vibrato will come back as its own exercise in Support."

- [ ] **Step 1:** Remove the pieces above. `src/vibrato.ts` and its own check stay untouched, even if nothing imports them now.
- [ ] **Step 2:** `npx tsc --noEmit && npm run check`. Expected: no errors, and all suites pass.
- [ ] **Step 3: Preview check.**
  - Settings shows Smoothing in the Pitch detection dialog, and the summary line updates when it changes.
  - The Score page loads, and History opens with no vibrato or clean-onset charts.
  - A stored History record carrying old fields (inject one into localStorage) renders without errors.
  - The console is clean.
- [ ] **Step 4:** Commit "Drop vibrato results (vibrato returns as a Support exercise)".
