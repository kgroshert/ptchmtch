# Mic test: design

## Intent

The singer has three microphones (built-in, EarPods, a Notepad 12FX line from a mixing console) and wants to know **whether each one carries the overtones at all**. Resonance shows overtones up to 6 kHz, but if a mic cuts off the upper overtones, those bands are missing for a reason that has nothing to do with the voice. The test should show where each mic stops passing sound and how the three compare.

## Goals

### 1. One curve per microphone, overlaid

- A **frequency-response curve** per mic: level (dB) against frequency, on a log axis from **40 Hz up to the mic's Nyquist frequency** (normally 20 kHz is shown; my call: cap at 20 kHz).
- Each mic's curve is **saved under its name** (as the threshold and latency calibrations are), so you can switch mics in Settings, measure, and see all of them together. Measuring a mic again replaces its curve.
- A legend lists the saved curves: the mic's name, its colour, the date, and an × to delete it.

### 2. Two sources, the singer's choice: test noise and your voice

A **Source** switch: **Test noise** or **Your voice**. Curves are kept separately per source (a mic can have one of each). The chart shows the curves of the selected source.

- **Test noise:** the app plays steady **pink noise** (equal energy per octave, so a flat mic gives a roughly flat curve on a log axis) through the output device for **6 s**. The curve averages seconds 1–6, after the noise has settled.
  - This shows whether a mic *can* carry high frequencies, whatever the voice does.
  - The speaker and room colour the sound, but the same way for every mic, so **differences between curves are real**. The page says so, and asks to put each mic at the same spot.
  - It must play through speakers, not headphones: the page says so (it can't detect headphones).
  - **Same device in and out: refused** (the singer's choice). If the output device's name matches the mic's name (e.g. the 12FX or the EarPods are both), Measure doesn't play noise and says: "The noise would play through the <mic> itself. Choose the computer's speakers (or another speaker) as the output in Settings." Otherwise the noise could loop back over USB without passing through the air and the mic, and give a falsely flat curve. Your voice is unaffected.
- **Your voice:** **Measure** records **10 s** while you sing (a held note or a phrase, the singer's choice). Only frames above the mic's pitch threshold (its calibrated gate) count, so pauses and breaths don't pull the curve down.
  - This shows whether *your* overtones come through.

### 3. The noise floor, to see where a mic stops carrying

- Before every measurement, **1 s of silence** is recorded ("Stay quiet…"). Its curve is drawn **dashed** in the mic's colour.
- Where a mic's curve sinks into its dashed floor, that mic carries nothing there. That's the answer to "are overtones carried": the gap between curve and floor.

### 4. Comparable levels

- The mics have very different gains (a console line vs a phone mic). Each curve (and its floor, by the same amount) is **shifted so its average between 500 Hz and 2 kHz is 0 dB** (my call), so the curves line up in the middle and differ only in shape.
- The y axis runs from +10 dB down to −50 dB, and **extends downwards to fit the lowest floor shown** (my call), so the gap between a curve and its floor is never cut off. A low-noise line input can have its floor 60–70 dB below the middle.

### 5. Reading aids

- A shaded band at **2–4 kHz** (the singer's formant, as on Resonance), and gridlines at 100 Hz, 1 kHz, 10 kHz with labels.
- Curves smoothed into **1/6-octave** bands, so the curve is readable (my call). With the voice the harmonic peaks are smeared into a curve; that's fine for "how high does it reach".

## Where it lives

In **Settings**, a **Microphone test** section beneath the microphone and threshold settings (my call: it's about the device, like calibration). It has: the current mic's name ("Testing: Notepad 12FX"), the Source switch, a **Measure** button, a status line (Stay quiet… / Playing noise… / Sing…, with a countdown), the chart and the legend. It turns the microphone on if it's off.

## Non-goals

- Absolute, calibrated responses: there's no reference mic, so only differences between mics mean something.
- Measuring several mics at once (one input at a time).
- Exporting curves, or changing pitch tracking or Resonance.

## Anti-goals

- Curves that differ only because of input gain (hence the normalisation).
- Silence or breaths counted in the voice average.
- A curve saved under the wrong mic (e.g. the mic changes during a measurement: then the measurement is abandoned with a message).
- Noise blasting: it fades in and out over 0.3 s at a moderate level, and stops at once on Stop, leaving Settings, or an error.

## Approaches

- **A. Voice only:** answers the question with your own overtones, but takes vary and it can't show anything above the voice's top overtones.
- **B. Test noise only:** the same sound every time, the whole range, but not your voice.
- **C. Both, with a Source switch** (chosen by the singer): the averaging and the chart are shared; the only difference is whether noise plays. Both answers side by side.

## Left to the builder

- How samples are captured: the tracker's raw window via its buffer listener and `SignalBuffer`, or a dedicated analyser on the same stream. The averaging must be of power (not dB) over many windows (Welch), with the existing `spectrum` (4096 window) or a larger one.
- How pink noise is made (e.g. Paul Kellet's filter into an AudioBuffer) and routed through the `Player`'s output (it must follow the chosen output device; whether it bypasses the compressor).
- Colours, chart drawing, the storage key and format (versioned; per mic name and source).
- README section and checks: the band smoothing, normalisation, power averaging, gating of voice frames and the pink-noise generator's slope are offline-checkable.
