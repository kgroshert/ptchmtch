# Vibrato exercise in Support: design

## Intent

The singer wants to **develop a vibrato**. While singing they want to know whether what they produce is:
- **straight:** wanted;
- **vibrato:** wanted;
- **wobble:** unwanted.

The page is for finding a vibrato by feel: try something, hear it, see it, adjust. They want feedback **while singing**, plus a short verdict on each note they held, so attempts can be compared.

This is the "Vibrato exercise in Support" promised when vibrato results were removed from judging (smoothing design, 2026-11-27). `src/vibrato.ts` was kept for it.

## Goals

### 1. A fifth Support exercise

- A **Vibrato** button after Siren on the Support page, with its own stage, hint and explainer, like the others.
- It is remembered as the open exercise (`SupportPrefs.exercise`), like Siren.

### 2. Three verdicts, and why it's a wobble (the singer's choice)

- **Straight**, **Vibrato**, **Wobble**, from the existing detector's five kinds:
  - `straight` → Straight;
  - `vibrato` → Vibrato;
  - `wobble`, `fast` and `unsteady` → Wobble.
- **A wobble always says why**, one or more of:
  - **too slow:** rate under 4.8 per second;
  - **too wide:** wider than ±110¢;
  - **too fast:** over 7.5 per second;
  - **uneven:** regularity under 0.35, no regular swing.
- **Wanted vs unwanted** is shown by colour: straight and vibrato green, wobble red (my call).
- The thresholds stay those of `src/vibrato.ts` (5–7 per second is the healthy band; ±15¢ or less is straight). The page doesn't change them.

### 3. The live view

**The strip** (my calls on the numbers):
- **What it draws:** the **unsmoothed** pitch (`rawMidi`), newest at the right, like Siren.
- **Time scale:** about **100 px per second**, so a 6-per-second vibrato shows as clear waves (~17 px per swing).
- **Pitch scale:** zoomed to **±1.5 semitones** around the note being sung.
  - The centre follows the median pitch of the last 0.5 s.
  - It jumps to a new note when the median moves more than half a semitone.
  - Lines for the nearest semitones carry note names.
- **Gaps** where the pitch drops out, as on Siren.
- **Pause** freezes the strip, and dragging looks back, as on Siren.
- **Mic off:** the same "Turn the microphone on" overlay.

**The verdict:**
- **Where:** large, next to (desktop) or above (phone) the strip.
- **What:** the verdict word, the reason if it's a wobble, and the numbers: "Vibrato · 5.8 per second · ±45¢".
- **What it judges:** the last **1.5 s** of unbroken voiced singing on one note.
- **Updates:** several times a second.
- **Hold against flicker:** a new verdict replaces the shown one only after it has held for **0.5 s** (my call).
- **Too short:** under 0.6 s of unbroken voiced singing shows "Hold a note…".
- **After stopping:** the last verdict stays, dimmed.

### 4. A label for each held note

- **A held note:** an unbroken voiced stretch on one pitch of at least **0.6 s** (`MIN_VIBRATO_SEC`). It ends at:
  - a dropout longer than **0.15 s**; or
  - a move of the centre to another note (more than a semitone from the note's median).
- **What is judged:** the detector runs on the whole note, leaving out its first **0.2 s** (the way in) and last **0.1 s** (the way out).
- **The label:** written above the note on the strip, e.g.:
  - "Vibrato · 5.8/s · ±45¢";
  - "Straight · ±8¢";
  - "Wobble: too slow · 4.1/s · ±60¢".

  It is coloured like the verdict.
- **Scrolling:** labels scroll with the strip and can be looked back at with Pause and drag.

### 5. Reads the unsmoothed pitch

- The page uses `unsmoothed(s)` and skips `flushed` samples, like the voice setup.
- The Smoothing setting therefore doesn't flatten the vibrato, whatever it is set to.
- The jump filter and the 3-point median still apply. They don't hurt a 5–7 per second vibrato at ~67 readings per second.

## Non-goals

- History: no sessions saved (like Resonance and Siren).
- Targets, a note to sing to, or a score.
- Exercises that train the vibrato rate (e.g. pulsing on a beat). That could come later.
- Changing the detector's thresholds, or anything outside this page.

## Anti-goals

- **Calling a good vibrato a wobble** (or the other way round) because of the smoothing, the tracker's window or onset scoops. The page must read raw pitch and leave out the way into and out of a note.
- **A verdict that jumps around** every frame.
- **Making the other Support exercises or the Siren strip behave differently.**

## Approaches

- **A. Its own Vibrato exercise in Support** (chosen). Its own strip zoomed around the note, the verdict beside it, and labels on each held note. It reuses the detector and Siren's strip mechanics.
- B. A third view inside Siren. Rejected: Siren's whole-range scale makes a ±40¢ swing a ripple, and the verdict and labels would crowd a page about range and cracks.
- C. Verdicts on the Resonance spectrogram. Rejected: vibrato only shows as faint waviness in the overtone bands.

## Checks

A new `scripts/check-vibrato.ts` (none exists yet), appended to `npm run check`. It feeds synthetic pitch at the tracker's rate (15 ms) into the pure parts:
- **The verdict mapping:**
  - a steady note with ±5¢ noise → Straight;
  - 6/s ±50¢ → Vibrato;
  - 4/s ±60¢ → Wobble, too slow;
  - 6/s ±150¢ → Wobble, too wide;
  - 8.5/s ±50¢ → Wobble, too fast;
  - random wandering ±60¢ → Wobble, uneven.
- **Splitting into held notes:**
  - two notes a whole tone apart with a 0.3 s gap → two notes;
  - a note with a 0.05 s dropout → one note;
  - a 0.4 s note → no label.
- **The flicker hold:** a verdict that changes for only 0.3 s doesn't replace the shown one.

## Left to the builder

- The file layout. For example, a pure `src/vibrato-live.ts` (verdict mapping, note splitting, flicker hold) beside `src/vibrato.ts`, and a `src/vibrato-view.ts` for the canvas, following `siren-line.ts` / `siren.ts`.
- The exact colours, fonts and layout of the verdict box, in the app's style.
- The wording of the hint and explainer, and a README section in the Support part.

## Settled after the builder check (my calls)

- **Lengths, with the way in and out left out:**
  - **Labels:** a held note gets a label from **0.9 s** of voiced singing. That leaves the detector its 0.6 s after the first 0.2 s and last 0.1 s are trimmed.
  - **The live verdict** also leaves out the first 0.2 s of the current note, so a scoop doesn't count. It shows "Hold a note…" until **0.8 s** into the note, then judges the last 1.5 s (or as much as there is after the first 0.2 s).
- **The pitch scale is one centre for the whole strip:** the centre of the note at the strip's right edge.
  - **Live:** that's the note being sung.
  - **Paused:** it's the note where you dragged to.
  - **Earlier notes:** a note far from the centre goes off the top or bottom. Its label stays visible, because labels sit along the top edge of the strip and carry the note name (e.g. "G3 · Vibrato · 5.8/s · ±45¢").
  - **Moving the centre:** it moves in a jump, never smoothly, once the 0.5 s running median is more than half a semitone from it.
- **What ends a note:** the **0.5 s running median** moving more than a semitone from the note's median, or a dropout longer than 0.15 s. Single readings don't end a note, so a wide wobble isn't cut up.
  - **On purpose:** the view re-centres at half a semitone but a note splits at a whole one, so a note that drifts 60¢ is still one note, just shown re-centred.
- **The flicker hold:** what's shown is the verdict with its reasons (e.g. "Wobble: too slow").
  - **Changing it:** a different verdict-with-reasons must hold for 0.5 s before it replaces the shown one.
  - **The numbers** (rate, width) update live only while the newest analysis has the same verdict and reasons as the one shown. Otherwise they stay with the shown verdict, so the box never contradicts itself.
  - **"Hold a note…"** and dimming when you stop happen at once, with no hold.
- **pYIN:** its decoded line is smoothed by its own model and skips the jump filter and median, which can flatten a vibrato. When pYIN is the selected method, the page shows a line: "pYIN smooths the pitch, which can hide vibrato: MPM or YIN show it best (Settings → Pitch detection)." Nothing else changes.
- **No regular swing found:** when the detector finds no rate but the pitch moves more than ±15¢, the verdict is "Wobble: uneven · ±N¢", with no rate.
- **Checks:** the "uneven" test signal wanders faster than the detector's 0.5 s drift removal (e.g. random steps every 0.1–0.2 s), so it really is uneven rather than slow drift.
