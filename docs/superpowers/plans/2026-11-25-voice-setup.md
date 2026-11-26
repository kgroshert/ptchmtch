# Voice Setup Wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-minute sung setup that sets the mic threshold and measures the user's own range. A "My voice" choice in every voice menu then uses that range.

**Architecture:**
- `src/voice.ts` owns the stored profile and resolves any voice choice (`VoiceType | "mine"`) to a range.
- `src/voice-analysis.ts` holds the pure analysis: the noise gate, the gate check, and range extraction from a slide.
- `src/voice-setup.ts` is the wizard dialog.
- Pages swap their `VOICES.find(...)` lookups for `voiceRange(...)`. `tonicFor` gains a range variant with a `spill` setting.

**Tech Stack:** Vite + TypeScript, no framework; Web Audio via the existing `PitchTracker`; offline checks with tsx (`npm run check`).

**Spec:** `docs/superpowers/specs/2026-11-25-voice-setup-design.md`

## Global Constraints

- **Margin:** `MARGIN = 2` semitones in from each sung extreme. "My voice" uses `spill = 0`; the fixed types keep `spill = 2`.
- **Save:** disabled when `(sungHigh − MARGIN) − (sungLow + MARGIN) < 12`, i.e. a sung range under 16 semitones.
- **Noise gate:** room noise p90 + 10 dB, clamped to −75 … −30 dB (the same as today's `calibrateMic`).
- **Gate check:**
  - "voiced" means ≥ noise + 6 dB;
  - if under half of the voiced frames have a pitch, lower the gate to the dB midpoint of noise p90 and voiced p25, within the same clamp.
- **Range extraction:**
  - fold each reading to within 600 cents of the running median of the previous 0.2 s;
  - smooth with a 0.15 s median;
  - hold window 0.2 s; low = minimum of the windows' maxima, high = maximum of the windows' minima;
  - round to semitones.
- **Labels:** `"My voice (D3–E♭5)"`, using `midiName` of the margin-applied notes. Without a profile: `"My voice (not set up)"`, with Alto's range.
- **Storage:** the profile in `ptchmtch.voice`, as `{ sungLow, sungHigh, at }`; the first-start flag `ptchmtch.setupSeen`.
- **Mic:** no permission prompt before the user presses Start in the wizard. The mic gate is saved only on Save.
- **Latency is not touched.**
- **No commits:** the user commits when they say so. Leave the work uncommitted on branch `setup-wizard`.

## Review Focus

1. **Closing the wizard mid-step** (Esc, Cancel, Skip): timers stop, the tracker's gate goes back to the saved `prefs.micGate`, nothing is stored, and the mic is left on/off as it was before Start. → Task 5, step 4.
2. **Phone octave errors on low notes during the slide** must not move the range. → Task 2 test `octave bursts`.
3. **The saved choice is "mine" but the profile is gone** (cleared storage, another browser profile): the pages still work, with the fallback. → Task 1 test `fallback`.
4. **Re-running the wizard while an Echo or Support round runs:** the running round keeps its notes; the new range applies from the next round, and the menus relabel. → Task 3, step 4.
5. **Too-narrow or one-sided slides** (only went down, or stopped early): no crash; the summary shows what was measured, and Save is disabled if under the minimum. → Task 2 test `one-sided`, Task 5, step 3.

---

### Task 1: Voice ranges and the "My voice" choice

**Files:**
- Create: `src/voice.ts`
- Modify: `src/exercises.ts:199-215` (`tonicFor`)
- Create: `scripts/check-voice.ts`
- Modify: `package.json` (`check` script: append `&& tsx scripts/check-voice.ts`)

**Interfaces:**
- Produces (in `src/exercises.ts`):
  - `tonicInRange(r: { low: number; high: number; spill: number }, keyPc: number, lo = 0, hi = 12): number`: today's `tonicFor` body, with the hard-coded `2` replaced by `r.spill`.
  - `tonicFor(voice, keyPc, lo, hi)` keeps its signature and calls `tonicInRange({ ...VOICES entry, spill: 2 }, …)`.
- Produces (in `src/voice.ts`):
  - `type VoiceChoice = VoiceType | "mine"`
  - `interface VoiceProfile { sungLow: number; sungHigh: number; at: string }`
  - `const MARGIN = 2`, `const MIN_SPAN = 12`
  - `interface VoiceRange { low: number; high: number; label: string; spill: number; clef: VoiceType }`
  - `loadProfile(): VoiceProfile | null`: reads `ptchmtch.voice`. It returns null on missing/invalid data or when `localStorage` is unavailable (tsx).
  - `saveProfile(p: VoiceProfile): void`: stores it, then dispatches `new CustomEvent("ptchmtch:voice", { detail: { adopt: true } })` on `window` when `window` exists.
  - `onProfileChange(fn: (adopt: boolean) => void): void`: listens to that event.
  - `voiceRange(choice: VoiceChoice, profile: VoiceProfile | null = loadProfile()): VoiceRange`
    - For a type: its `VOICES` entry, `spill: 2`, `clef` = the type.
    - For "mine": `low = sungLow + MARGIN`, `high = sungHigh − MARGIN`, `spill: 0`, `clef = closestType(low, high)`.
    - For "mine" without a profile: Alto's numbers with the fallback label.
  - `closestType(low: number, high: number): VoiceType`: the nearest `VOICES` range centre.
  - `spanOk(p: VoiceProfile): boolean`: `(p.sungHigh − MARGIN) − (p.sungLow + MARGIN) >= MIN_SPAN`.
  - `fillVoiceSelect(sel: HTMLSelectElement, current: VoiceChoice): void`
    - Replaces the options.
    - "My voice …" goes first when a profile exists or `current === "mine"`, then the five types.
    - Sets `sel.value = current`.

- [ ] **Step 1: Write the failing checks in `scripts/check-voice.ts`** (pattern: `scripts/check-resonance.ts`, helpers from `check-util.ts`):

```ts
const p = { sungLow: 48, sungHigh: 77, at: "" };
const r = voiceRange("mine", p);
expect("mine range", r.low === 50 && r.high === 75 && r.spill === 0, JSON.stringify(r));
expect("mine label", r.label === "My voice (D3–E♭5)", r.label);
expect("closest type", r.clef === "alto");
const f = voiceRange("mine", null);
expect("fallback", f.low === 55 && f.high === 74 && f.label === "My voice (not set up)", JSON.stringify(f));
expect("type unchanged", voiceRange("tenor", p).low === 48 && voiceRange("tenor", p).spill === 2);
expect("span ok at 16", spanOk({ sungLow: 50, sungHigh: 66, at: "" }) && !spanOk({ sungLow: 50, sungHigh: 65, at: "" }));
// tonicInRange with spill 2 equals today's tonicFor, for every type, key and span.
for (const v of VOICES) for (let k = 0; k < 12; k++) for (const [lo, hi] of [[0, 12], [-5, 7], [0, 4], [-3, 9]])
  expect(`tonic ${v.id} ${k} ${lo}..${hi}`, tonicInRange({ ...v, spill: 2 }, k, lo, hi) === tonicFor(v.id, k, lo, hi));
// Spill 0: inside the range whenever some placement fits.
for (const [low, high] of [[50, 62], [50, 66], [44, 80]]) for (let k = 0; k < 12; k++) for (const [lo, hi] of [[0, 12], [0, 7], [-5, 7]]) {
  const fits = [...Array(100).keys()].some((m) => m % 12 === k && m + lo >= low && m + hi <= high);
  const m = tonicInRange({ low, high, spill: 0 }, k, lo, hi);
  if (fits) expect(`inside ${low}-${high} ${k} ${lo}..${hi}`, m + lo >= low && m + hi <= high, `${m}`);
}
// The narrowest allowed range still gives a chord at every level and context.
for (let lv = 0; lv < CHORD_LEVELS.length; lv++) for (const context of ["free", "key"] as const) {
  let ok = true;
  const rand = rng(lv + 1);
  for (let i = 0; i < 200; i++) {
    try {
      const c = chordRound(lv, { context, low: 55, high: 67, key: 0, minor: false }, rand);
      if (c.notes.some((n) => n < 55 || n > 67)) ok = false;
    } catch { ok = false; }
  }
  expect(`chords fit 12 semitones, level ${lv + 1} ${context}`, ok);
}
done("voice");
```

(Use the exact `ChordContext` values from `src/chords.ts` if they differ from `"free"`/`"key"`.)

- [ ] **Step 2: Run `npx tsx scripts/check-voice.ts`.** Expected: fails (the module isn't found).
- [ ] **Step 3: Implement `tonicInRange` and `src/voice.ts`** as in the Interfaces block. Add the check to `package.json`.
- [ ] **Step 4: Run `npm run check && npx tsc --noEmit`.** Expected: every script passes, including `voice: N passed, 0 failed`.
  - If a Chords level fails at 12 semitones, stop and report. Don't change `MIN_SPAN` silently.

### Task 2: Pure analysis: gate and range from a slide

**Files:**
- Create: `src/voice-analysis.ts`
- Modify: `scripts/check-voice.ts` (add checks before `done`)

**Interfaces:**
- Produces:
  - `const GATE_MARGIN_DB = 10, GATE_MIN_DB = -75, GATE_MAX_DB = -30, VOICED_DB = 6, HOLD_SEC = 0.2`
  - `noiseGate(levelsDb: number[]): { noiseDb: number; gateDb: number } | null`: p90 + 10, clamped; null if fewer than 20 levels.
  - `interface LevelFrame { db: number; pitched: boolean }`
  - `type GateCheck = { kind: "ok" } | { kind: "lower"; gateDb: number } | { kind: "too-quiet" }`
  - `checkGate(noiseDb: number, gateDb: number, frames: LevelFrame[]): GateCheck`
    - voiced = `db >= noiseDb + 6`;
    - fewer than 20 voiced frames → `too-quiet`;
    - pitched share ≥ 0.5 → `ok`;
    - otherwise `lower` to the clamped midpoint of `noiseDb` and voiced p25;
    - if that isn't at least 1 dB below `gateDb` → `too-quiet`.
  - `interface SlideFrame { t: number; midi: number | null }`
  - `slideRange(frames: SlideFrame[]): { low: number; high: number } | null`: the steps in Global Constraints. Nulls are gaps: a hold window counts only if it has ≥ 5 pitched frames and no gap > 0.05 s. Null if no window counts.
- Consumed later by `calibrateMic` (Task 5) and the wizard.

- [ ] **Step 1: Add the failing checks.** Generate the slide frames every 0.012 s with a helper `slide(points: [t, midi][], opts)` that interpolates linearly and adds ±15 cents of seeded jitter.
  - **`clean slide`:** 57 → 48 over 3 s, hold 0.25 s, 48 → 77 over 4 s, hold 0.25 s, 77 → 57 over 2 s → `{ low: 48, high: 77 }`.
  - **`octave bursts`:** the same slide, with every frame below 52 raised by +12 in bursts of 3 frames out of every 10 → same result.
  - **`squeak`:** the clean slide with 0.1 s at 84 right after the top hold → `high === 77`.
  - **`fast turn`:** no holds → `low` within 48..49 and `high` within 76..77.
  - **`gaps`:** every 8th frame is null → same as clean.
  - **`one-sided`:** only 57 → 48 with a hold → `{ low: 48, high: 57 }` (no crash).
  - **`empty`:** `slideRange([]) === null`.
  - **Noise gate:** levels of 200 values around −60 with p90 at −58 → `gateDb === -48`. Levels at −20 → clamped to `-30`. 10 values → null.
  - **`checkGate`:**
    - noise −60, gate −48, 100 frames at −50 with 80 pitched → `ok`;
    - the same with 20 pitched → `lower` with `gateDb === -55` (midpoint of −60 and p25 −50);
    - frames at −57 → `too-quiet`;
    - gate already −56, frames at −50 with 20 pitched → `too-quiet` (it can't go lower usefully).
- [ ] **Step 2: Run `npx tsx scripts/check-voice.ts`.** Expected: the new checks fail.
- [ ] **Step 3: Implement `src/voice-analysis.ts`.** No DOM, and no imports beyond small helpers. `median` from `support-analysis.ts` is fine.
- [ ] **Step 4: Run `npm run check`.** Expected: everything passes.

### Task 3: Pages use `voiceRange`; "My voice" in Audiation and Support

**Files:**
- Modify: `src/echo.ts`: `EchoPrefs.voice` (≈ line 400); select fill (≈ 521); `onChange` (≈ 566); `voiceRange` getter (≈ 731); tonic (≈ 780).
- Modify: `src/support.ts`: `SupportPrefs.voice` (≈ 37); `voiceRange` export (≈ 109); select fill and change (≈ 146-157).
- Modify: `src/messa.ts:185-187`, `src/glide.ts:492-494` (`range` getters).

**Interfaces:**
- Consumes: `VoiceChoice`, `voiceRange`, `fillVoiceSelect`, `onProfileChange` (Task 1); `tonicInRange` (Task 1).
- Produces: nothing new. `support.ts`'s exported `voiceRange` is removed; update its importers (grep).

- [ ] **Step 1: Widen the types.** Change `voice: VoiceType` to `voice: VoiceChoice` in `EchoPrefs` and `SupportPrefs`. Old saved values stay valid; no version bump.
- [ ] **Step 2: Replace the range lookups.**
  - `echo.ts` `voiceRange` → `voiceRange(this.prefs.voice)`.
  - Do-placement → `tonicInRange(voiceRange(this.prefs.voice), this.doPc, degreeSemis(lo), degreeSemis(hi))`.
  - Messa and glide `range` → `voiceRange(this.prefs.voice)`.
  - Chords setup: unchanged, since it spreads `this.voiceRange`.
- [ ] **Step 3: Fill both menus with `fillVoiceSelect`**, on construction and wherever `voiceSel.value` is set today (Echo's `showPrefs`).
- [ ] **Step 4: Handle `onProfileChange(adopt)`** on both pages.
  - If `adopt`: set `prefs.voice = "mine"`, reset Support's `offset`/`glideOffset` to 0, and save the prefs.
  - Then refill the menu.
  - Only when the page is idle (Echo `phase === "idle"`, Support `phase === "idle" || "result"`), refresh the shown note/context the way a voice change does today (`changed()` / `onChange(true)` path).
  - If a round is running, do nothing more: the next round picks it up.
- [ ] **Step 5: Run `npx tsc --noEmit && npm run check`.** Expected: clean.
- [ ] **Step 6: Check in the browser preview.**
  - Set `localStorage["ptchmtch.voice"] = '{"sungLow":48,"sungHigh":77,"at":""}'` via `javascript_tool` and reload.
  - Audiation and Support both list "My voice (D3–E♭5)" first.
  - Choosing it in Support shows a Messa note of `midiName(round((50+75)/2)) = A♭3`.
  - Removing the key and reloading with "mine" saved shows "My voice (not set up)", and the page still works.

### Task 4: "My voice" part in the generated Score exercises

**Files:**
- Modify: `src/exercises.ts:414-445` (`generateExercise`), `clefOf` (≈ 312)
- Modify: `src/main.ts`: the `exLoad` handler (≈ 1438), only if a signature changes.

**Interfaces:**
- Consumes: `loadProfile`, `voiceRange` (Task 1), `tonicInRange`.
- Produces:
  - `generateExercise(id, keyPc, mine: VoiceRange | null = null)`
  - When `mine` is given, the parts are `[{ name: "My voice", clef from mine.clef, placed with tonicInRange(mine, keyPc, lo, hi) }, ...types, Piano]`.
  - `main.ts` passes `loadProfile() ? voiceRange("mine") : null`.

- [ ] **Step 1: Add a check** to `check-voice.ts`:
  - `generateExercise("major-scale", 0, voiceRange("mine", p)).xml` contains `<part-name>My voice</part-name>` (or whatever `scoreXml` emits for names; read it), listed before "Soprano".
  - Without `mine`, it doesn't.
- [ ] **Step 2: Implement it, then run `npm run check && npx tsc --noEmit`.** Expected: passes.
- [ ] **Step 3: Check in the browser preview** with the profile from Task 3 set: load Major scale and check that the parts list shows "My voice" first, placed around D3–E♭5.

### Task 5: The wizard dialog and its wiring

**Files:**
- Create: `src/voice-setup.ts`
- Modify: `index.html`:
  - a new `<dialog id="voiceSetup" class="calibration voice-setup">` next to `#calibration`;
  - in Settings' "Microphone threshold" stack, a row "Voice & microphone" with `<span id="voiceSummary">` and `<button id="voiceSetupBtn" class="btn ghost small">Set up…</button>`.
- Modify: `src/main.ts`:
  - `calibrateMic` uses `noiseGate`;
  - `onSample` forwards to `voiceSetup.push(s)`;
  - construct `VoiceSetup`; Settings button; first-start;
  - on Save, set the remembered exercise part to "My voice".
- Modify: `src/style.css` (dialog layout and trace canvas; reuse `.calibration` styles).

**Interfaces:**
- Consumes: `noiseGate`, `checkGate`, `slideRange` (Task 2); `saveProfile`, `spanOk`, `voiceRange`, `closestType`, `MARGIN` (Task 1); `midiName`; `PitchSample`.
- Produces:

```ts
export interface VoiceSetupDeps {
  mic: () => Promise<PitchTracker | null>;   // main's ensureMic
  micWasOn: () => boolean;                   // tracker?.active before Start
  micOff: () => void;                        // main's toggleMic when it was off before
  savedGateDb: () => number;                 // toDb(prefs.micGate)
  setTrackerGate: (db: number) => void;      // live only, not saved
  saveGate: (db: number) => void;            // prefs.micGate = 10 ** (db / 20); savePrefs(); applyDetection(); showMicGate()
  onSaved: () => void;                       // main: remember exercise part "My voice", refresh #voiceSummary
}
export class VoiceSetup {
  constructor(dlg: HTMLDialogElement, deps: VoiceSetupDeps);
  open(): void;                // shows the intro (Start / Skip); no mic yet
  push(s: PitchSample): void;  // ignored unless a step is listening
}
```

- [ ] **Step 1: Markup and intro.**
  - **Intro:** "Set up your voice and microphone · about a minute. You'll stay quiet for a moment, hold a comfortable note, then slide down and up." Buttons: Skip, Start.
  - **Each step** shows a step indicator ("1 of 3"), one instruction line, a level bar and the live note.
  - **Step 3** adds a canvas with the pitch trace and "Lowest so far / Highest so far". Draw it in the Glide graph style; the x-axis is time, the y-axis is the sung range ± 2.
- [ ] **Step 2: The steps**, driven by `push(s)` with `db = 20·log10(max(1e-6, s.level))`.
  1. **Quiet:** collect 2 s of levels, then `noiseGate`.
     - If null: "Couldn't measure: is the microphone on?" with Again.
     - Otherwise call `setTrackerGate(gateDb)`.
  2. **Hold:** "Sing a comfortable note and hold it".
     - Collect `LevelFrame`s. Once 1.5 s of pitched frames are collected, or 2.5 s after the voice was first heard, run `checkGate`.
     - `ok` → step 3.
     - `lower` → `setTrackerGate`, clear the frames, show "Adjusting the microphone… keep holding", and listen again. At most 3 lowerings, then treat it as `too-quiet`.
     - `too-quiet` → "Too quiet here: sing louder or move closer", with a Retry button for this step.
     - Remember the median pitch of the held note as `start`.
  3. **Slide:** "Slide down as low as is easy, then up as high as is easy".
     - Collect `SlideFrame`s (`t` = `s.time`).
     - **Done** is enabled after 1 s.
     - The step also ends after 1.5 s without pitch, once the frames have gone ≥ 2 semitones below and above `start`.
     - Then `slideRange`. If null: "No slide heard", with Again.
- [ ] **Step 3: Summary.** Show "You sang F3–F5 · exercises use G3–D♯5 · closest to Alto" and "Pitch from −52 dB".
  - **Save** is disabled when `!spanOk(...)`, with "That's under an octave and a bit; try sliding further, or pick a voice type instead".
  - **Save** calls `saveGate(gateDb)`, `saveProfile({ sungLow, sungHigh, at: new Date().toISOString() })` and `deps.onSaved()`, then closes.
  - **Again** restarts at step 1.
- [ ] **Step 4: Closing.** Cancel, Esc (the `close` event) and Skip all:
  - clear the timers;
  - call `setTrackerGate(savedGateDb())` unless just saved;
  - call `micOff()` if the mic was off before Start;
  - set `localStorage["ptchmtch.setupSeen"] = "1"`.
- [ ] **Step 5: Wiring in `main.ts`.**
  - `calibrateMic` computes via `noiseGate(levels.map(toDb))`, keeping its messages.
  - Settings: `#voiceSummary` shows `voiceRange("mine").label` without the "My voice" prefix when a profile exists ("D3–E♭5"), else "Not set up". `#voiceSetupBtn` calls `open()`.
  - **First start:** after the page is set up, if `!loadProfile() && !localStorage["ptchmtch.setupSeen"]`, call `voiceSetup.open()`.
  - `onSaved`: write `part: "My voice"` into `EX_KEY`, the same way `rememberExercisePart` does.
- [ ] **Step 6: Run `npx tsc --noEmit && npm run check`.** Expected: clean.
- [ ] **Step 7: Check in the browser preview** (a real mic isn't available there):
  - with no `ptchmtch.voice` and no `setupSeen`, the intro opens on load without a mic prompt;
  - Skip closes it and it doesn't come back on reload;
  - Settings → Set up… opens it;
  - drive `push()` from `javascript_tool` with synthetic samples (silence, then a held note, then a slide) to see each step and the summary;
  - Save updates the menus on Audiation/Support to "My voice";
  - check on a phone-width viewport (375 px) that the dialog fits.

### Task 6: Docs and final verification

**Files:**
- Modify: `README.md`: the setup wizard and "My voice" in the features or usage section, matching its style.

- [ ] **Step 1: Update `README.md`.**
- [ ] **Step 2: Run `npm run check && npx tsc --noEmit && npm run build`.** Expected: all pass, and the build succeeds.
- [ ] **Step 3: Hand over for the real test on the phone**, via the LAN dev server. Don't commit.
