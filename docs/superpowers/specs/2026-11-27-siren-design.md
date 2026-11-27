# Siren: a live pitch strip in Support (short design)

## Intent

The singer warms up with sirens: slow, smooth slides through their whole range. They want to **watch themselves**: see the pitch as one line scrolling by, and spot where it **breaks** (drops out, or cracks into another register). There are no targets, no scores and no rounds. No current display shows this: the Score roll draws pitch only while a piece plays, and Glide draws only one graded round on a narrow scale.

## Approaches

- **A. A fourth Support exercise, "Siren" (chosen).** It works like Resonance (a live strip, Pause, drag back), reusing the Voice menu, mic handling and the strip pattern.
- B. A new Warmup page. Rejected for now: more plumbing, only worth it once there are several warmups that don't fit Support.
- C. A pitch line on top of the Resonance spectrogram. Rejected: 80 Hz–6 kHz leaves the voice range a narrow band, so breaks would be hard to see.

## Goals

- **Exercise switch:** a fourth button, "Siren", with the title "Slide through your range and watch the line: look for gaps and cracks".
- **A live strip** while the mic is on and Siren is open, newest at the right edge, the same as Resonance:
  - Pause freezes it, and dragging moves back through the session. Play returns to live, with a grey gap line where capture stopped.
  - Mic off keeps the strip and shows "Turn the microphone on to see your voice".
  - The strip is cleared on leaving the page or switching exercises. Nothing is saved.
- **Height = the whole voice range** from the shared Voice menu (including "My voice"), plus 2 semitones above and below.
  - It has faint semitone lines, stronger lines on each C, and note names (C3, C4…) at the left edge.
  - Changing the voice re-scales the strip; the stored line stays.
- **The line** is the tracker's pitch (after its jump filter and median), one point per poll.
  - **No pitch:** the line stops, leaving a gap.
  - **A crack:** pitch changing by more than **2 semitones between two polls** (~15 ms) isn't joined smoothly. It's drawn as a thin red vertical connector, so cracks stand out from gaps.
- **Speed:** **30 px per second** (my call), so a phone strip shows about 11 s, enough for one slow siren up and down.
- **Controls shown:** the Voice menu and Pause/Play. Hidden: the note row (▼▲, Hear), Start, Length/Interval, result and stats, and Resonance's own controls.
- A short explainer line under the strip: "Sing a siren on a hum, an 'ng' or a lip trill, low to high and back. Gaps mean the pitch dropped out; red ticks mean it jumped."

## Non-goals

- No grading, no targets, no History.
- No audio recording.
- Tracker changes. A flicker shorter than the jump filter's 3 readings stays smoothed out, which is fine for watching.

## Anti-goals

- Jank on the phone: drawing is per animation frame and incremental, like Resonance.
- Changing how Messa, Glide or Resonance behave.

## How it fits (builder's calls)

- **The live-view pattern:** `SupportTrainer` treats Resonance and Siren alike as "live views", objects with `activate`, `deactivate`, `refresh` and `push`. Its `res` check becomes "the current mode is a live view", and `SupportMode` gains `"siren"`.
- **New `src/siren.ts`:** `SirenView`. It stores `{time, midi | null}` points in a ring of at most 10 minutes. Pure helpers go into `src/siren-line.ts` so they can be checked offline:
  - `segments(points, jumpSemis)` splits the points into runs and returns where the cracks are;
  - `midiToY(midi, low, high, h)` maps a pitch to a height.
- **`index.html`:** the button; `siCanvas`, `siMicOff` and `siPause` in a `data-for="siren"` block.
- **Checks:** `scripts/check-siren.ts`, added to `npm run check`.
  - A null between points splits a run.
  - A 3-semitone step between polls is a crack; a 1-semitone step is not.
  - A smooth 2-octave slide over 4 s makes one run with no cracks.
  - The range edges map to the bottom and top.
- **README:** a Siren paragraph under Support.
