# Pitch smoothing, and dropping onset and vibrato judging: design

## Intent

On an easy long note, the singer stays within 5–10 cents on a tuner (Tonal Energy, Voice mode, Ultra-fine), but ptchmtch looks much more wobbly.

**Why it differs:**
- The detector is accurate. An offline test on a steady G3 with overtones gave a spread of 0.15¢ with mild noise and 1¢ with strong noise, at the default 2048-sample window.
- ptchmtch shows every reading (about 67 a second, each covering ~43 ms) almost unaveraged. Only a jump filter and a 3-point median are applied.
- A tuner averages over a fraction of a second, so it shows the voice's average rather than its moment-to-moment wobble.

**What the singer wants:**
- **One smoothing setting** in Settings → Pitch detection, next to the method and the window, that applies **everywhere**. That includes how singing is judged, not just what is drawn.
- **Onset judging (scoop and fall) and vibrato detection are removed from judging.** Averaging would erase vibrato and blur onsets anyway, and the singer doesn't need either there.
- **Vibrato comes back later** as its own Support exercise (a separate design). That exercise will read the unsmoothed pitch, so `src/vibrato.ts` stays.

**Success:** with smoothing at its default, an easy held note looks about as steady in ptchmtch (circle, live note, pitch lines, in-tune share) as on the tuner.

## Goals

### 1. The setting

- **Where:** "Smoothing" in the Pitch detection dialog, next to the method and the window. The Settings summary line reads like "MPM, window 2048, smoothing 0.2 s".
- **Choices:** Off · 0.1 s · 0.2 s · 0.4 s.
  - **Default 0.2 s** (my call: about a tuner's feel without much lag).
  - **Off** behaves exactly like today.
- **Saved** with the other prefs as `pitchSmooth` (seconds). A saved value outside the choices falls back to the default.
- **Reset** in that dialog restores it, along with the method and window.

### 2. How the tracker smooths (in `PitchTracker`, after the jump filter and the 3-point median)

- **The average:** over the readings of the last `pitchSmooth` seconds.
- **Timing:** each smoothed reading is reported with the **average time of the readings it covers**, so pitch lines stay aligned with notes and latency correction still holds. A live readout lags by about half the window (0.1 s at the default).
- **The average restarts** (holding only the new reading) when:
  - there's no pitch (null);
  - more than 0.1 s has passed since the last reading;
  - a new reading is more than **150 cents** from the current average (a note change, register crack or siren step). Steps stay sharp, and Siren's crack ticks still see the jump.
- **Raw readings stay available:** `PitchSample` gains `rawMidi: number | null`, the reading before averaging (after the jump filter and median). Nothing uses it yet; the future Vibrato exercise will.
- **Every detection method,** pYIN included, goes through the same smoothing.
- **Reset:** a window or method change, or a mic restart, clears the averaging.

### 3. Remove onset judging (Score)

- **Analysis:**
  - `analyseOnset` and `Onset`/`OnsetKind` go;
  - so do the summary's onset counts (`onsets`, `clean`, `scoops`, `falls`, `unsettled`, `meanSlideMs`);
  - and the session line "Onsets: …".
- **Settings:** the **Clean onset** setting (`onsetMs`) goes from the Settings UI, the prefs and `Settings`.
- **The note score** drops the 20% "entry" part. The old weights of 50% accuracy and 30% in tune are kept in proportion (my call), so it becomes **62.5% accuracy + 37.5% in tune**.
- **Display:**
  - the piano roll's onset marks or colouring;
  - the onset line in its tooltip;
  - the Onset column in the take diagnosis table.
- **History:** the "Clean onsets" chart and column, and `cleanRate`, go. Old saved records may still contain the field; it's ignored.

### 4. Remove vibrato from judging and results

- **Score:**
  - `evaluate` no longer detects vibrato or judges "the centre of the vibrato". It judges the (smoothed) pitch directly.
  - The `singerRate` carry-over goes.
  - `NoteResult.vibrato` goes, along with the vibrato line in the roll tooltip and the session line's vibrato summary.
- **Pitch trainer:** no vibrato KPI, and no averaging over a vibrato cycle (the smoothing already does this).
- **Echo:** the "even vibrato" steadiness exception and its label go.
- **Messa and Glide:** the vibrato or wobble finding in the results goes, along with any `vibrato` field in their results and sessions.
- **History:** the vibrato rate, width and regularity charts and column, and the `vibrato*` fields on new records, go. Old records' numbers are no longer shown (the singer chose "remove them").
- **Kept:** `src/vibrato.ts` and its check script, unchanged, for the Vibrato exercise. If nothing imports it after this change, it still stays.
- **README:** the Vibrato section and every mention of onset grading, Clean onset and vibrato results are removed, and the Settings section gains Smoothing. A short line says vibrato will return as a Support exercise.

## Non-goals

- The Vibrato exercise itself (the next design).
- Changing Glide's own evenness smoothing, Messa's volume analysis, or how cracks are drawn in Siren.
- Migrating or deleting old History data. The old fields are simply ignored.

## Anti-goals

- **Lag that hurts singing along.** Note changes must not be smeared over the averaging window; the restart rule covers this.
- **Timing drift.** Smoothed pitch lines must not shift later than the notes.
- **"Off" behaving differently from today**, apart from the removed onset and vibrato judging.

## Approaches

- **A. Smooth once, inside the tracker (chosen).** One place, the same meaning everywhere, with the raw reading passed along.
- B. Smooth separately in each consumer. Rejected: about eight places that would drift apart.
- C. Smooth only for display. Rejected: the singer wants the judging to follow the setting.

## Checks

These go in `scripts/check-tracker.ts`. The smoothing goes in a pure helper (for example `PitchSmoother` in `src/pitch-filter.ts`, next to `JumpFilter`) so it can be checked offline:
- a steady 60 with ±20¢ random jitter at 15 ms steps comes out with a much smaller spread at 0.2 s (under a third of the input spread);
- **Off** passes the readings through unchanged;
- a step from 60 to 62 is sharp: the first reading after the step is already ≥ 61.9;
- the reported time is the mean of the averaged readings' times;
- a null restarts the average, and so does a gap over 0.1 s;
- `rawMidi` equals the unsmoothed input.

The existing analysis checks (messa, glide, chords, voice) must keep passing. Any check that asserts on onset or vibrato in Score, Echo, Messa or Glide results is removed or changed with them.

## Settled after the builder check (my calls)

- **Who reads smoothed and who reads raw.** Everything that judges or shows singing reads the smoothed `midi`: Score, Echo, the Pitch trainer, Messa, Glide (including its own evenness smoothing on top), Siren (graph and circle), the spectrogram's sections, and the top-bar live note. Three things read `rawMidi`:
  - **the voice setup**, because it measures your range, not your singing, and averaging would shave the top and bottom of a slide;
  - **the method comparison panel** (`onCompare`), which shows each method's own unsmoothed reading;
  - later, the Vibrato exercise.
- **Siren cracks:** a crack of more than 1.5 semitones restarts the average, so the jump arrives in the smoothed line. Cracks between 2 and 1.5 semitones can't happen (2 > 1.5). The crack ticks therefore keep working on smoothed readings.
- **Glide:** it runs on smoothed readings. If check-glide's thresholds need retuning because slopes come in slightly flattened, retune them against the same synthetic cases, and record each change.
- **pYIN:** its decoded line goes through the same smoother. It doesn't get the jump filter or the median. Its `rawMidi` is the decoded value, and the gap rule uses its (delayed) reported times.
- **The averaging rules:**
  - it works on the value after the jump filter and the median;
  - the window is **time-based** (readings within the last `pitchSmooth` seconds, by their times);
  - the 0.1 s gap is measured from the previous reading of any kind;
  - after a restart, the first readings of a note are averaged over fewer samples, which is accepted.
- **Display smoothing:** `smoothTrace` (σ 20 ms) stays as it is, with smoothing on or off.
- **Score thresholds** (tolerance, coverage, missed) stay as they are. Latency correction keeps working on `PitchSample.time`, which is now the mean time.
- **History:** the vibrato and clean-onset charts and columns are removed outright.
- **Messa and Glide internals:** if a non-vibrato finding uses the vibrato detector internally (for example, to avoid calling vibrato "drift"), that internal use stays and only the reported vibrato finding goes. `check-messa`'s vibrato assertion is removed. Glide's vibrato cases stay, asserting only that no false findings appear.
- **Where the setting lives:** only the Pitch detection dialog; the trainer's compact detection panel keeps method, threshold and window. It applies live to a running tracker, like the window does, and the averaging restarts when it changes.

## Left to the builder

- Where exactly the onset and vibrato pieces sit in each file. The list above names them, and the builder follows the code.
- The wording of the Smoothing option labels, and its hint text in the dialog.
