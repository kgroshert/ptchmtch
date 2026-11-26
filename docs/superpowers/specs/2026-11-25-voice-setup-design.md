# Voice setup wizard: design

## Intent

Getting ptchmtch ready for a new device and voice takes three manual steps today:
- Settings → mic Calibrate;
- picking one of five voice types, separately on the Score exercises, Audiation and Support;
- latency, which only matters for singing along with a score.

On a phone, the mic threshold step is the one that silently breaks things: no pitch is shown until you calibrate.

The idea comes from Vocalify, which runs a one-minute setup where you sing and the app sets itself up. The user wants the same: **sing for about a minute, and the app knows your microphone and your own range**. Every exercise then sits in *your* voice instead of a textbook type.

**Success:** on a fresh phone, the user opens the app and follows the wizard. Echo, Chords, Messa and Glide then detect pitch and sit comfortably in their range without touching Settings.

## Goals

- A short wizard (≈1 minute) in three sung steps and a summary.
  - It sets the mic threshold for this device.
  - It measures the user's own lowest and highest note.
- A new voice choice, **"My voice (G3–D♯5)"**, in every existing voice menu: Audiation (`ecVoice`), Support (`mvVoice`), and the Score exercises' parts.
  - Each page keeps its own menu, so another page can still use Tenor, etc.
- Saving the wizard switches all three to "My voice".
- The wizard shows on first start (skippable), and again any time from Settings.

## Non-goals

- **Latency is not part of the wizard.** It stays in Settings. On a phone speaker the measurement can mistake playback for the voice, and only score sing-along needs it.
- No "home note" that exercises start from. The comfortable note sung in step 2 is only used to check the mic.
- No per-exercise ranges, no accounts, no sync.
- The five voice types are not removed or changed.

## Anti-goals

- The wizard must never block using the app: Skip is always there, and nothing requires a measured range.
- Exercises must not land at the edges of the voice. The stored range is the full sung range, but exercises use it **2 semitones in from each end**.
- No mic permission prompt before the user has chosen to start the wizard.

## Approaches considered

- **A. Shared voice module; "My voice" as one more value in each page's menu (chosen).**
  - A small module stores the measured range and resolves any voice choice to `{ low, high, label }`.
  - Pages keep their menus, and their exercise logic is untouched apart from where the range comes from.
- **B. One app-wide voice setting replacing the three menus.**
  - Simpler to explain, and it removes the triple storage.
  - But it changes three pages, and the user loses choosing a different voice per exercise.
  - Rejected by the user in favour of A.
- **C. Inject "My voice" into the fixed `VOICES` list at runtime.**
  - Least code, but `VOICES` also drives clefs and part names, and a measured range would masquerade as a fixed type.
  - Dropped.

## Design

### Voice module (`src/voice.ts`, new)

- `type VoiceChoice = VoiceType | "mine"`.
- **Profile** in localStorage `ptchmtch.voice`: `{ sungLow: number; sungHigh: number; at: string }`. These are MIDI integers: the full range as sung.
- `MARGIN = 2` semitones.
- `voiceRange(choice): { low, high, label }`.
  - For a type: the `VOICES` entry.
  - For `"mine"`:
    - `low = sungLow + 2`, `high = sungHigh − 2`;
    - label "My voice (G3–D♯5)", using the margin-applied notes.
  - If `"mine"` is chosen but no profile exists (e.g. storage cleared), fall back to Alto, with the label "My voice (not set up)".
- `closestType(low, high)`: the `VOICES` type whose range centre is nearest. It's shown in the summary, and used for the clef of the "My voice" Score part.
- **Every place that does `VOICES.find(... prefs.voice)` goes through `voiceRange` instead:**
  - `echo.ts` `voiceRange` / `tonicFor`;
  - `messa.ts:186`, `glide.ts:493`, `support.ts:109`.
- `tonicFor` gets a variant taking `{ low, high, spill }` rather than a `VoiceType`.
  - `spill` is how far past the range the placement may go before it costs anything.
  - The fixed types keep today's 2. "My voice" uses 0, because its margin already is the spill zone. So exercises reach the sung extremes only when nothing else fits. *(Builder-check call.)*
- The voice `<select>`s get a "My voice …" option.
  - It's listed first, and only if a profile exists. If the saved choice is `"mine"`, it's shown anyway, with the fallback label.
  - Pages re-read the label when the profile changes. A simple `voiceChanged` event or callback is enough.

### Score exercises

- `generateExercise` adds a **"My voice"** part when a profile exists.
  - It's placed before Soprano to Bass.
  - Its clef comes from `closestType`, and it's placed with the margin range.
- Saving the wizard sets the remembered exercise part (`ptchmtch.exercise.part`) to "My voice". The next loaded exercise opens on it.

### The wizard (dialog `#voiceSetup`, like `#calibration`)

It turns the mic on when the user presses **Start**, not before. There are three steps, each with one line of instruction and a live readout: the level bar plus the current note.

1. **Quiet, 2 s.** Same rule as today's `calibrateMic`: the threshold is the room noise p90 + 10 dB, clamped −75 to −30 dB.
   - Refactor that into a shared function used by both Settings and the wizard. Remember the noise level for step 2.
2. **Hold a comfortable note, ≈2 s.** The wizard moves on once it has heard ~1.5 s of steady pitch.
   - **The mic check:** while the level is clearly above the noise (≥ noise + 6 dB) but pitch is found in under half of those frames, the threshold was too high.
     - Lower it to the dB midpoint between the noise p90 and the voice's quiet end (p25 of voiced levels), within the same clamp, and keep listening.
   - If the voice isn't ≥ 6 dB above the noise at all: "Too quiet here: sing louder or move closer". The user can retry the step.
3. **Slide from that note down as low as is easy, then up as high as is easy.** Free pace, as with Glide.
   - Show a live pitch trace plus "lowest so far / highest so far".
   - The step ends with **Done**, or after 1.5 s of silence once the voice has gone both below and above the start note.
   - **Extracting the range:**
     - Fold octave errors by continuity: each reading is folded to within 600 cents of the running median of the previous ~0.2 s, since a slide can't jump an octave between frames.
     - Then smooth with a ~0.15 s median.
     - The **low** is the lowest pitch the voice stayed at or below for a continuous 0.2 s: slide a 0.2 s window over the smoothed track and take the minimum of the windows' maxima.
     - The **high** is the reverse: the maximum of the windows' minima.
     - So a crack or squeak shorter than 0.2 s doesn't count. A fast turnaround loses at most what the slide covers in 0.2 s; voices naturally slow at the turn. *(Builder-check call.)*
     - Round to the nearest semitone.
4. **Summary:** "You sang F3–F5 · exercises use G3–D♯5 · closest to Alto", plus the mic line ("Pitch from −52 dB").
   - **Save** stores the profile and the threshold, sets all three pages to "My voice", and closes.
   - **Again** restarts at step 1.
   - **Too narrow:** if the range after the margin is under an octave (sung range under 16 semitones), Save is disabled, with "That's under an octave and a bit; try sliding further, or pick a voice type instead".
     - This guarantees every exercise (Chords up to sevenths, Glide up to a fifth, Echo phrases) has room, so the exercise code needs no new narrow-range handling. The fixed types are 19 semitones wide. *(Builder-check call: Chords would otherwise throw when no chord fits.)*

The mic threshold is saved only on Save. Cancel or Skip leaves everything as it was.

### When it appears

- **First start:** when there's no profile and no `ptchmtch.setupSeen` flag, a small dismissible banner or the dialog says "Set up your voice and microphone (1 minute)", with Start and Skip.
  - Skip and Save both set the flag.
  - It doesn't open the mic by itself.
- **Settings:** a "Voice & microphone: Set up…" button next to the mic threshold, showing the current profile ("My voice: G3–D♯5").

### History

- Context labels already come from the voice label, so they read "My voice (G3–D♯5)" automatically.
- Older rows stay as they are.

### Checks (`scripts/check-voice.ts`, added to `npm run check`)

Run on synthetic pitch-frame streams, not audio:
- a clean slide down and up gives the right min and max;
- octave-error bursts in low notes are folded and don't change the range;
- a brief crack or squeak at the top (< 0.2 s) doesn't count;
- the margin and label are right;
- a fallback is used without a profile;
- the threshold decision covers three cases: too high gets lowered, OK stays, and a voice too close to the noise is rejected;
- `tonicFor` with a type's range and spill 2 matches today's result for each `VOICES` entry;
- with spill 0, notes stay inside the range whenever the span fits;
- a 12-semitone "My voice" range gets a valid chord at every Chords level and a fitting start note in Glide and Messa.

## Left to the builder

- Exact copy, styling, and the step indicator.
- Whether first start uses a banner or opens the dialog straight away; either is fine if it's skippable and doesn't prompt for the mic.
- How pages learn that the profile changed.
- The trace drawing in step 3; reusing the Glide graph style is fine.
- Prefs migration details: `voice` fields simply widen to `VoiceChoice`, with no version bump needed if old values stay valid.
