# Resonance Spectrogram Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third Support exercise, Resonance: a live, scrolling spectrogram strip like the singing video. Sung notes are labelled automatically with a tag, vowel and note.

**Architecture:**
- Pure analysis goes in `src/spectrum.ts`, ported from `resonance:src/resonance.ts` and then extended: the FFT, `spectrum()` and `SignalBuffer`, plus the log rows, column bytes and the `Sections` state machine.
- The view goes in `src/spectrogram.ts` (`ResonanceView`): a canvas strip, a column ring, pause/drag, labels and the axis.
- `SupportTrainer` switches between its round exercises (Messa, Glide) and `ResonanceView`.
- The tracker gets `bufferListeners` so the view receives raw windows.

**Tech Stack:** TypeScript, Web Audio, canvas, tsx checks.

**Spec:** `docs/superpowers/specs/2026-11-26-spectrogram-design.md`

## Global Constraints

- **Frequency axis:** log, from 80 Hz to 6 kHz. One row per device pixel of the strip's height, capped at 300 rows. Each row takes the max over its bins.
- **Colour:** dB from `spectrum()`, mapped −100 → 0 and −20 → 255, clamped. The ramp runs dark blue → blue → cyan → yellow → orange → red.
- **Analysis window:** 4096 samples via `SignalBuffer`, with one column per tracker poll.
- **Width:** 1 column = 1 CSS pixel. The ring holds at most 10 min of columns, about 40,000.
- **Sections:**
  - start at the first pitched sample; end after 0.5 s without pitch, at the last pitched sample;
  - no label under 0.4 s;
  - no start while the reference note plays, or for 0.3 s after;
  - a label records `{tag, vowel, midi}` at its start.
- **Label text:** line 1 is the tag (omitted for "none"); line 2, smaller, is `"a · E♭4"`.
- **Tags:** none, tight, loose jaw, open mouth, low larynx, posture, soft palate up. **Vowels:** a, e, i, o, u.
- **Pause** stops capture. Play continues at the right edge with a grey gap line; the same gap line appears when the mic comes back on.
- **Setting changes** never clear the strip. Leaving the Support page or switching exercise does clear it.
- **Mic off:** an overlay saying "Turn the microphone on to see your voice". Nothing is turned on automatically.
- **Hint line:** "Colours depend on the microphone and distance: compare takes sung the same way, at the same distance."
- **The 2 and 4 kHz lines** are dashed, with axis labels 500, 1k, 2k, 4k. Ticks on the left edge mark the note's harmonics k·f0, up to 6 kHz.
- **No History, no numbers, no saving of the strip.** Messa and Glide behave unchanged.
- **No commits** until the user says so.

## Review Focus

1. **Switching Messa → Resonance → Glide, and leaving the page:** the buffer listener is detached, rAF/timers stop, the strip clears, and Messa and Glide rounds still work. → Task 3, step 5.
2. **A narrow phone (375 px) and resize/rotation:** the canvas redraws from the stored columns, with no blank or stretched strip. → Task 3, step 5.
3. **The mic turned off mid-session, or the voice setup halting Support:** the strip is kept, the overlay is shown, and a gap appears on resume. → Task 3, step 5.
4. **Long sessions:** the ring caps at 10 min, and per-poll work stays ≤ 3 ms (`check-spectrogram` speed check). → Task 1.
5. **The History button on the Support page while Resonance is open:** it opens the Messa tab (there's no Resonance tab), with no crash. → Task 3, step 4.

---

### Task 1: Pure spectrum, rows, columns, sections

**Files:**
- Create: `src/spectrum.ts`
- Create: `scripts/check-spectrogram.ts`; add `&& tsx scripts/check-spectrogram.ts` to `check`

**Interfaces:**
- **Ported verbatim** from `git show resonance:src/resonance.ts`:
  - `fft` (private);
  - `hann`;
  - `interface Spectrum { db: Float64Array; binHz: number }`;
  - `spectrum(x, sampleRate): Spectrum`;
  - `class SignalBuffer { push(buf: Float32Array, endTime: number, sampleRate: number); window(): Float64Array | null; reset() }`;
  - `WINDOW = 4096`.
- **New:**
  - `const LOW_HZ = 80, HIGH_HZ = 6000, DB_LO = -100, DB_HI = -20, MAX_ROWS = 300`
  - `rowFreq(row: number, rows: number): number`: the lower edge frequency of the row. Row 0 is the bottom, at 80 Hz.
  - `freqRow(hz: number, rows: number): number`: the fractional row of a frequency, for drawing lines and ticks.
  - `interface RowMap { from: Int32Array; to: Int32Array }`: an inclusive bin range per row, with at least one bin each.
  - `rowMap(rows: number, binHz: number, bins: number): RowMap`
  - `column(s: Spectrum, map: RowMap): Uint8Array`: the max dB over each row's bins, mapped to 0–255.
  - `interface SectionLabel { tag: string; vowel: string; midi: number }`
  - `interface Section { start: number; end: number; label: SectionLabel | null }`. The label is null when the section is shorter than 0.4 s.
  - `class Sections`:
    - `push(t: number, pitched: boolean, label: SectionLabel)`
    - `quietUntil(t: number)`: no start before t.
    - `get list(): Section[]`: closed sections.
    - `get open(): Section | null`
    - `clear()`

- [ ] **Step 1: Write the checks.**
  - **SignalBuffer:** port the tests from `git show resonance:scripts/check-resonance.ts`, covering the rebuild from 1024/2048/4096 windows and the jittered timestamps.
  - **`sine lands in its row`:** a 4096 sine at 440 Hz with 200 rows → the brightest row `r` satisfies `rowFreq(r) <= 440 < rowFreq(r+1)`, give or take 1 row.
  - **`two sines`:** 220 and 2640 Hz → the two brightest separated rows differ by about `freqRow(2640) − freqRow(220)` (±2).
  - **`row edges`:** `rowFreq(0, n) === 80`, `rowFreq(n, n)` ≈ 6000, and the rows are monotonic.
  - **`rowMap`:** no row is empty.
  - **`single-bin peak kept`:** a synthetic spectrum with one bin at −30 and the rest at −120 → the row containing that bin is > 200.
  - **`colour mapping`:** −100 → 0, −20 → 255, −150 → 0, 0 → 255.
  - **Sections** (frames every 0.015 s, tag "tight", vowel "a", midi 63):
    - pitch 1 s, silence 0.6 s, pitch 1 s → 2 sections, each labelled;
    - a silence of 0.3 s inside a note → 1 section;
    - a blip of 0.3 s → a section with a `null` label;
    - `quietUntil(0.5)`, then pitch from 0 to 1 s → the section starts at ≥ 0.5;
    - after the label changes mid-section, the section keeps its starting label.
  - **Speed:** `column(spectrum(window), map)` with 300 rows averages ≤ 3 ms over 100 runs.
- [ ] **Step 2: Run `npx tsx scripts/check-spectrogram.ts`.** Expected: it fails (module missing).
- [ ] **Step 3: Implement `src/spectrum.ts`.**
- [ ] **Step 4: Run `npm run check && npx tsc --noEmit`.** Expected: all pass.

### Task 2: Raw windows to the Support page

**Files:**
- Modify: `src/pitch.ts`: add `bufferListeners = new Set<(buf: Float32Array, endTime: number, sampleRate: number) => void>()`, and call each listener in `poll()` right after `onBuffer`, with the raw `this.buf`.
- Modify: `src/support.ts`, the `SupportHost` interface: add `bufferListeners: Set<(buf: Float32Array, endTime: number, sampleRate: number) => void>` and `micOn(): boolean`.
- Modify: `src/main.ts`:
  - create one `const bufferListeners = new Set<…>()`;
  - in `toggleMic`, when creating the tracker, assign `tracker.bufferListeners = bufferListeners`;
  - pass it and `micOn: () => !!tracker?.active` to `SupportTrainer`.

- [ ] **Step 1: Implement it, then run `npx tsc --noEmit && npm run check`.** Expected: clean.

### Task 3: `ResonanceView` and the Support integration

**Files:**
- Create: `src/spectrogram.ts`
- Modify: `src/support.ts`:
  - `ExerciseId` → `"messa" | "glide" | "resonance"`;
  - prefs `resVowel: string`, `resTag: string`, `resOffset: number`;
  - the switch, Hear, ▼▲, `open`/`close`, `push`, keyboard.
- Modify: `index.html`:
  - a third `#mvExercise` button, "Resonance", with the title from the spec;
  - in the settings row, `data-for="resonance"` labels: Vowel `<select id="rsVowel">`, Tag `<select id="rsTag">`, and a button `#rsPause`;
  - in `#mvStage`, a `<div data-for="resonance" class="rs-wrap">` with `<canvas id="rsCanvas">`, an overlay `<div id="rsMicOff">` and the hint `<p>`;
  - a `data-for="resonance"` explainer in the `.note` paragraph.
- Modify: `src/style.css`: the strip height is 300 px on desktop, `min(60vh, 360px)` on phones, full width; the overlay is centred.
- Modify: `src/main.ts`: the History tab mapping keeps "messa" for resonance (no change is needed if it already falls through to messa; verify).

**Interfaces:**
- Consumes:
  - Task 1's `SignalBuffer`, `spectrum`, `rowMap`, `column`, `freqRow`, `Sections`, `MAX_ROWS`, `LOW_HZ`, `HIGH_HZ`;
  - Task 2's `host.bufferListeners` and `host.micOn`.
- Produces:

```ts
export const TAGS: readonly string[]; export const VOWELS: readonly string[];
export class ResonanceView {
  constructor(root: HTMLElement, host: SupportHost, prefs: SupportPrefs, play: (midi: number) => number /* returns seconds until the note ends */);
  activate(): void;    // attach the buffer listener, start the rAF draw loop, show the mic overlay if needed
  deactivate(): void;  // detach, stop the loop, clear the ring and sections
  push(s: PitchSample): void;   // sections; ignored while paused or inactive
  refMidi(): number; noteText(): string; canStep(d: 1 | -1): boolean; step(d: 1 | -1): void;
  hear(): void;        // plays the note and calls sections.quietUntil(end + 0.3)
}
```

- [ ] **Step 1: Write `ResonanceView`.**
  - **On each buffer:**
    - `SignalBuffer.push`, then `window()`, then `spectrum`;
    - build the `RowMap` when the row count or bin size changes;
    - push the `column` onto the ring; a gap flag is set after pause or mic-off.
  - **The rAF loop:**
    - **Live:** shift the canvas left by the new columns and paint them at the right edge.
    - **Paused:** a full redraw at the drag offset.
    - **Overlays:** the 2/4 kHz dashed lines, the axis labels, the harmonic ticks of `refMidi()`, section ticks and labels, gap lines.
    - Redraw everything on resize (`ResizeObserver`) and whenever the overlays change: a note, a label or a gap.
  - **Colours:** a 256-entry RGB lookup table built from the ramp.
  - **Note:** `refMidi()` is the middle of `voiceRange(prefs.voice)` plus `prefs.resOffset`, the same rule as Messa. `canStep` keeps it inside the range.
  - **Pause:** `#rsPause` toggles between "Pause" and "Play". Dragging only while paused (pointer events on the canvas, so mouse and touch both work) moves the offset within the ring.
- [ ] **Step 2: Integrate into `SupportTrainer`.**
  - `switchTo("resonance")` ends the running round or session as today, then calls `view.activate()`; switching away calls `view.deactivate()`.
  - `showExercise` sets the title "Resonance" and the subtitle "See your overtones: sing a note one way, then another, and compare". `[data-for]` hiding covers the controls; `#mvStart`, `#mvCanvas`, `#mvPhase`, `#mvResult`, `#mvDone` and `#mvStats` are hidden while Resonance is active.
  - Hear, ▼▲ and the arrow keys go to the view (stepping still plays the note through `view.hear()`). Enter does nothing.
  - `push` forwards to `view.push` while active, and only then.
  - `close()` calls `view.deactivate()`. `open()` with the saved exercise "resonance" calls `activate()`.
  - **Prefs** load with defaults `resVowel "a"`, `resTag "none"`, `resOffset 0`. The existing guard (`if (this.prefs.exercise !== "glide") this.prefs.exercise = "messa"`) must allow "resonance".
  - Vowel and tag changes save the prefs and nothing else. A Voice change resets `resOffset`, like the other offsets, and must not clear the strip: give resonance its own path instead of `changed()`.
  - `halt()` (from the voice setup) leaves the view alone: it isn't a round.
- [ ] **Step 3: Run `npx tsc --noEmit && npm run check`.** Expected: clean.
- [ ] **Step 4: History mapping.** Verify `main.ts:900`: with resonance open, the History button opens the Messa tab.
- [ ] **Step 5: Check in the browser preview.** The mic isn't available, so feed `bufferListeners` directly from `javascript_tool`: synthetic 2048-sample windows of a 311 Hz sawtooth (with a stronger 2–4 kHz band for a second take), plus matching `support.push` samples.
  - The strip scrolls, with bands at the harmonics.
  - Two labelled sections, "tight · a · E♭4" and "loose jaw · …".
  - Pause, drag back, Play leaves a gap line.
  - Mic-off overlay.
  - Switching to Messa: a Messa round's Start works, and the listener set is empty.
  - Resizing to 375 px redraws.
  - No console errors.
  - Take a screenshot.

### Task 4: Docs and final checks

- [ ] **Step 1: README.** A "### Resonance (Support)" section after Glides: what it shows, how sections and tags work, Pause and drag, the hint about the mic and distance, and what the 2–4 kHz band is.
- [ ] **Step 2: Run `npm run check && npx tsc --noEmit && npm run build`.** Expected: all pass, and the build succeeds.
