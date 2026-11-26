# Resonance as a spectrogram strip: design

## Intent

The singer saw a spectrogram in a singing video, in which two sung notes showed a clear difference in the 2–4 kHz band. They want to see the same in their own voice:
- sing a note one way ("tight"), then another way ("loose jaw", throat more open…);
- compare the two pictures with their own eyes.

The earlier Resonance exercise (branch `resonance`, not merged) tried to turn this into numbers (Ring, Balance, Clarity). It was shelved because "Ring" stayed mid-scale on the singer's real voice through the phone mic. A picture doesn't depend on one formula being right. And since the phone mic colours both takes the same way, a side-by-side comparison stays fair.

**Success:** on the phone, the singer sings two notes differently and can see where in the strip the overtone bands got brighter or weaker.

## Goals

- **A third Support exercise, "Resonance".** It sits next to Messa di voce and Glide in the exercise switch, and shows **one long spectrogram strip** like the video:
  - time runs right to left, the newest at the right edge;
  - pitch on a log scale;
  - colour shows loudness.
- **Live while the mic is on.** The strip scrolls continuously whenever the mic is on and Resonance is open. There's no Start button and no rounds.
- **Automatic sections.** Every sung note (from when pitch appears until it has been gone a while) becomes a section.
  - The currently chosen **tag** is written above it ("tight", "loose jaw", …).
  - The tag "none" writes no label.
- **Session memory and looking back.**
  - The whole session stays on the strip.
  - **Pause** freezes the strip. While paused, dragging (or swiping) moves back through the session; **Play** returns to live.
  - **Capture stops while paused** *(builder-check call)*: paused time is simply not on the strip. Play continues from the right edge, and a thin grey vertical line marks the gap.
  - The strip is cleared when you leave the Support page or switch exercises.
- **Settings in the existing controls row:**
  - Voice (shared, including "My voice");
  - the note to sing (▼▲, defaulting to the middle of the range), with **Hear**;
  - vowel (a, e, i, o, u), only as a reminder in the label;
  - tag;
  - Pause/Play.
- **The 2–4 kHz band** is marked by dashed lines at 2 and 4 kHz, with axis labels (500, 1k, 2k, 4k).
- **The chosen note on the axis** *(builder-check call)*: small ticks on the left edge at the note's fundamental and its harmonics (k·f0 up to 6 kHz). They show where the overtone bands of that note should appear.

## Non-goals

- No numbers, meters, verdicts or target zones.
- No History tab, and nothing saved. The strip lives only for the session.
- No audio recording or playback of the takes.
- No side-by-side columns or overlay curves; the user chose the single strip.

## Anti-goals

- Jank on the phone. The strip has to keep up with the tracker's polling (every 15 ms) without stalls; drawing is incremental.
- Changing how Messa di voce or Glide behave.
- Implying precision. A one-line hint says: "Colours depend on the microphone and distance: compare takes sung the same way, at the same distance."

## Approaches considered

- **A. Rebuild on the `resonance` branch.** Merge main into it (conflicts in `support.ts`), then delete the meters, cards, History and Take flow. Rejected: most of the branch would be deleted again.
- **B. Fresh from main, porting only the spectrum math (chosen).** Copy the FFT, Hann window, `spectrum()` and `SignalBuffer` from `resonance:src/resonance.ts`. Both are tested and fast enough on the phone. Everything else is new. The `resonance` branch stays as an archive.
- **C. A separate page outside Support.** Rejected: it would duplicate voice, note and Hear, and the user wants it as a Support exercise.

## Decided with the singer

- Layout **B from the mockups**: one long strip, takes marked on it, look back by scrolling.
- Pictures only (no numbers).
- Sections are labelled **automatically** with the current tag; there's no Take button.

## How it works

### Signal and columns

- The tracker gets a **`bufferListeners`** set next to `onBuffer`. Each listener receives the raw window, the end time and the sample rate on every poll, so Resonance doesn't take `onBuffer` away from the latency calibration. The same was done on the `resonance` branch.
- A `SignalBuffer` (ported) rebuilds a steady **4096-sample** window, whatever the tracker's window setting is. That's ~11.7 Hz bins at 48 kHz, fine enough for bass harmonics at the bottom of the axis.
- **One column per poll** (~every 15 ms): `spectrum()` of the current 4096 window, resampled onto the strip's **log-frequency rows**. Each row takes the maximum over the bins it covers, so thin harmonic lines don't vanish between rows.
  - Rows cover **80 Hz – 6 kHz**.
  - There's one row per device pixel of the strip's height, capped at 300 rows.
- **Colour scale:** dBFS, the levels `spectrum()` gives, mapped from **−100 dB (dark blue) to −20 dB (red)**, with a blue → cyan → yellow → orange → red ramp like the video.
  - Columns store a wider range (−120 to 0 dB), so nothing clips.
  - *Changed after the first real-voice test:* when the loudest level in view is above −20 dB, the top of the colours rises to it (still an 80 dB span), so a loud voice doesn't turn solid red. A 45 dB span that followed the voice was tried and rejected: the singer preferred the original look.
  - All columns in view share one scale, so two takes stay comparable.

### Strip and memory

- Columns are stored as `Uint8Array` rows (0–255) in a ring of at most **10 minutes** (~40,000 columns); the oldest drop off.
- **Live drawing** shifts the canvas left by the new columns and paints them at the right edge. Over a whole frame (requestAnimationFrame), several columns arriving at once are drawn together.
- **Width:** 1 column = 1 CSS pixel, so a 340 px phone strip shows ~5 s.
- **Paused:** the canvas is redrawn from the stored columns at the scroll offset. Dragging by pointer or touch moves through the stored columns.

### Sections

**What a label says** *(builder-check call)*:
- Line 1 is the tag. With the tag "none", line 1 is omitted.
- Line 2, smaller, is the vowel and the note, e.g. "a · E♭4".
- Each stored section records the tag, vowel and note at its start.

**The app's own sounds** *(builder-check call)*: while Hear or a ▼▲ step plays the note, and for 0.3 s after it ends, no section starts. The strip still shows the sound, since it is real. A note change still plays the note, as on the other exercises.

**Changing settings** (note, voice, vowel, tag) never clears the strip and doesn't go through `changed()` *(builder-check call)*. The next section's label shows the new values.

**Mic off and on** (including the voice setup taking the mic): the strip is kept and columns simply stop *(builder-check call)*. While the mic is off, the strip shows "Turn the microphone on to see your voice" over the stored strip. When the mic comes back, a gap line marks the break, as after Pause.

- A section **starts** at the first sample with a pitch (`PitchSample.midi !== null`) while no section is open.
- It **ends** once there has been no pitch for **0.5 s**. The end is the last pitched sample.
- Sections shorter than **0.4 s** get no label.
- The label is the tag at the section's start, drawn above the section in white. A thin vertical tick marks each section's start.
- Changing the tag mid-section doesn't relabel it.

### UI

- **Exercise switch:** a third button, "Resonance", with the title "See your overtones: sing a note one way, then another, and compare".
- When Resonance is selected, the Support page hides the round parts that don't apply:
  - the Start/Again button;
  - Messa's Length, Glide's Interval;
  - the result panel and the stats line.
- It shows the Resonance controls (vowel, tag, Pause/Play), the strip canvas, the hint line, and a short explainer (`idleHint`-style).
- The note row (▼▲, Hear) and the Voice menu are reused.
- **Tags:** none, tight, loose jaw, open mouth, low larynx, posture, soft palate up.
- **Prefs** (saved with the Support prefs): `resVowel`, `resTag`, `resOffset` (note offset from the middle of the range).
- If the mic is off, the strip shows: "Turn the microphone on to see your voice". Nothing is turned on automatically.

### Fit in the Support host

- `SupportTrainer` keeps hosting Messa and Glide through `SupportExercise`. Resonance does **not** fit the round interface (no rounds, no frames, no result).
- So it's a separate `ResonanceView` class (new `src/spectrogram.ts`). `SupportTrainer` creates it and switches to it with the exercise switch:
  - **On `open`:** it attaches its buffer listener.
  - **On `close` or switching away:** it detaches and clears.
- `SupportTrainer.push` forwards samples to it while it's active, for the sections.
- While Resonance is active, `SupportTrainer`'s own round machinery stays idle.

### Checks (`scripts/check-spectrogram.ts`, added to `npm run check`)

- **Ported spectrum:**
  - a sine at f lands in the row containing f;
  - two sines at 220 and 2,640 Hz light rows ~3.6 octaves apart.
- **Row mapping:** 80 Hz is the bottom row, 6 kHz the top, monotonic in between. The max-over-bins rule keeps a single-bin peak.
- **Colour mapping:** −100 dB → 0, −20 dB → 255, clamped outside that.
- **`SignalBuffer`:** the same tests as on the `resonance` branch (exact rebuild from 1024/2048/4096 windows; jittered timestamps).
- **Sections:**
  - pitch 1 s, silence 0.6 s, pitch 1 s → two sections, each with the tag at its start;
  - a 0.3 s silence inside a note doesn't split it;
  - a 0.3 s blip gets no label;
  - no section starts while the reference note plays, or for 0.3 s after;
  - a label records the tag, vowel and note at the section's start.
- **Speed:** column computation (4096 FFT + row mapping) ≤ 3 ms on the dev machine.

## Left to the builder

- Exact styling, the button icons for Pause/Play, the hint copy beyond the line above, and the tick and label font.
- How `SupportTrainer` hides and shows its parts, whether through a class on the page or by toggling `hidden`.
- Device-pixel handling and resize: on resize, redraw from the stored columns.
