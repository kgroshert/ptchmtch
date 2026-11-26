# Pitch tracker: voice-level band-pass and jump filter (short design)

**Why:** ideas from Vocalify's pitch chain.
- The threshold should be steadier on phone mics: room rumble and hiss shouldn't count as voice.
- Octave errors come in short bursts, and the tracker should remove them for every page, not just Glide and Messa (which fold octaves themselves).

**Goals**
1. **Voice level.** A second branch of the mic audio is band-passed 70–1500 Hz (a high-pass, then a low-pass Biquad, as in Vocalify), and its RMS becomes `PitchSample.voiceLevel`.
   - The tracker's gate compares `voiceLevel`.
   - Settings → Calibrate and the setup wizard measure the room noise and the voice from `voiceLevel`.
2. **Jump filter** in `PitchTracker`, before the existing 3-point median.
   - A reading more than 7 semitones from the current stable pitch is held back until 3 consecutive readings agree within 3 semitones. Until then those frames report no pitch.
   - After ≥ 0.3 s without pitch, the next reading starts fresh, with no delay.

**Non-goals**
- The detectors still get the unfiltered signal, because some methods use harmonics above 1500 Hz.
- `level` stays unfiltered: the level bar, Messa's loudness, Glide's and Support's voice detection and noise floor.
- pYIN's path is untouched.
- No decimation, no longer window, no speaker cancelling.

**Anti-goals**
- No held-over "fake" pitch while a jump is pending.
- No delay on the first note after a pause.

**Approaches**
- **Chosen:** band-pass for the gate only. The alternative was to band-pass the detector input too, as Vocalify does. That was rejected because the cepstrum and HPS methods and the Resonance work rely on the full spectrum.
- **Chosen:** a jump filter in the tracker. The alternative was folding per exercise, as now in Glide and Messa. It's kept as is, but it doesn't help Echo, Chords or Score.

**Accepted cost:** a real leap of more than 7 semitones without a break shows up about 45 ms (3 polls) later.

**Saved threshold:** stays as is; it may need recalibrating once.

**Left to the builder:** node wiring; the exact pending/reset bookkeeping, within the numbers above.
