# Pitch circle for Siren (short design)

## Intent

During sirens the singer wants to know **which note they're passing through** right now. The Siren graph shows breaks well, but reading note names off it mid-slide is hard. They like the chromatic tuner circle of a tuner app (the 12 notes on a ring, a moving mark, and the note shown big in the centre). They want a **Graph / Circle** switch on Siren, and the circle built so other screens can use it later. This is our own design of that idea, not a copy of that app's look.

## Approaches

- **A. A canvas `PitchCircle` in its own file (chosen).** The host feeds it the pitch and it draws on a canvas. It matches the existing strips and is smooth on a phone, and any screen can reuse it.
- B. An SVG circle. Rejected: heavier at 60 updates a second, and unlike the rest of the app's live displays.
- C. Graph and circle side by side. Rejected: it narrows the strip on a phone, and the singer asked for a switch.

## Goals

- **The ring:** 12 segments, chromatic and clockwise, with C at the top, labelled with the app's note names (`midiName` spelling, e.g. E♭).
- **The lit segment:** the nearest note to the sung pitch.
- **The mark:** a green mark on the ring at the exact (fractional) pitch, so it moves smoothly between segments as you slide. One full turn is one octave.
- **The centre**, in order of size:
  - the nearest note with its octave, big ("E♭4"), since the octave tells the laps apart;
  - the cents, small ("+12¢").
- **No pitch:** the last note stays, dimmed, for 0.5 s (my call, so a breath doesn't blank it at once), then the centre shows "—" and the mark and the lit segment go.
- **On Siren:** a **Graph | Circle** switch (my call: a small segmented control next to Pause).
  - The choice is saved with the Support prefs (`sirenView`).
  - The graph keeps recording while the circle shows, so switching back shows the whole session.
  - Pause applies only to the graph, so it's hidden in circle mode (my call).
- **Mic off:** the same overlay text as the graph.
- **Size:** square, as large as fits, at most 360 px, centred (my call). Dark background and colours like the strips: the lit segment light, the mark green.

## Non-goals

- Using the circle on other screens now. It only needs to be reusable: one class, one canvas, no Siren knowledge.
- Targets, tuning verdicts or smileys.

## How it fits (builder's calls)

- **New `src/pitch-circle.ts`:**
  - a pure `circleReading(midi: number): { nearest: number; cents: number; angle: number }`, where angle is in radians from the top, clockwise, `((midi mod 12) / 12) · 2π`, and handles negatives;
  - `class PitchCircle { constructor(canvas: HTMLCanvasElement); update(midi: number | null, time: number): void; render(): void }`.
- **`SirenView`:**
  - owns a `PitchCircle` on a new `siCircle` canvas;
  - feeds it every sample in `push`;
  - calls `render()` from its frame loop when the circle shows;
  - while the mic is off (or the voice setup holds it), the circle gets no samples and shows the overlay.
- **Checks** (`scripts/check-siren.ts`):
  - 60 → nearest 60, 0 cents, angle 0;
  - 61.5 → angle 1.5/12 of a turn;
  - 71.6 → nearest 72, −40 cents, angle near a full turn;
  - 60.4 → nearest 60, +40 cents.
- **README:** a line in the Siren section.
