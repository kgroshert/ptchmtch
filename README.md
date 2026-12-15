# ptchmtch

A practice tool for singers. Load a MusicXML score, pick your part, sing along with the other parts, and see how close your pitch is to what is written.

## Running

```bash
npm install
npm run dev
```

Open http://localhost:5173 in Chrome, Edge, Firefox or Safari. The browser only allows microphone access on `localhost` or over HTTPS.

## Voice setup

On first start the app offers to set up your voice and microphone, about a minute of singing (**Skip** if you'd rather not; **Settings → Voice & microphone: Set up…** runs it any time). It asks for the microphone only once you press **Start**:

1. **Stay quiet for 2 seconds**: sets the microphone threshold, as **Calibrate…** in Settings does.
2. **Hold a comfortable note**: checks that your singing shows a pitch. If it is clearly louder than the room but mostly without pitch (phone microphones often are), the threshold is lowered until it does; if your voice is barely above the room's noise it asks you to sing louder or come closer.
3. **Slide down as low as is easy, then up as high as is easy**, at your own pace: this measures your range. Each end counts where your voice stayed for a fifth of a second, so a crack or a squeak doesn't stretch it, and octave errors from the tracker are folded back.

The summary shows the range you sang and the one exercises use: two semitones in from each end, so phrases stay clear of your limits. **Save** stores both and switches every voice menu to **My voice (E3–C♯5)**: Echo, Syllables, Chords, Messa di voce, Glides, and a **My voice** part in generated practice scores. The five voice types stay in the menus. Save needs at least an octave after the margin. Latency isn't part of the setup: it only matters for singing along with a score, and on a phone speaker it can't be measured reliably (see Latency calibration).

## Using it

The menu bar has three pages, **Score** (singing from a score: everything below), **Audiation** (the Echo trainer, with its Syllables and Chords modes) and **Support** (messa di voce, glides, resonance, siren, vibrato and breathing), plus **History** and **Settings**, which open over any page, and the **Microphone** toggle with a live level and pitch. The app reopens on the page you used last. History opens on the tab that fits the page: Echo, Syllables or Chords on Audiation, Messa di voce or Glides on Support (whichever exercise is open), the current score's run-throughs on Score.

- **Open score…** (or drag a file onto the score area) loads `.musicxml`, `.xml` or compressed `.mxl`. **Practice scores ▾** generates an exercise in any key, written out for soprano, alto, tenor, baritone (A2–E4, between tenor and bass) and bass (each in the comfortable middle of its range) plus piano, and a **My voice** part in your own range once you have set it up (see [Voice setup](#voice-setup)). Choose your voice under **Your part**; the app remembers it for the next exercise:
  - *Scales*: major, natural minor, harmonic minor and chromatic, one octave up, a half rest, and back down.
  - *Warm-ups*: the five-note scale (1-2-3-4-5-4-3-2-1) and arpeggios (1-3-5-8-5-3-1), major and minor, each sung twice.
  - *Triplets* (three notes to a beat): the five-note scale, stepping groups (1-2-3, 2-3-4 … up to the octave and back down), the arpeggio, the octave scale, and the 1.5-octave scale (up to the 5th above the octave and back; the final do is held over into the next beat).
  - *Pieces*: a short SATB chorale.

  Every exercise starts with a half rest, to breathe and find the first note.

  Each exercise has movable-do solfège under the notes (minor is la-based: la ti do re mi fa sol, with si for the raised 7th; the chromatic scale uses di ri fi si li going up and te le se me ra going down) and a piano part with simple I, IV and V chords (a held tonic chord under the chromatic scale). Turn the piano down with **Other parts**, or hide it from the score with **Only my part**. Each exercise and key keeps its own history per part.
- **Play / Pause** (Space): Play continues from where you paused, at the start of that beat, and the run or loop statistics carry on. **⏮** (Home) jumps back to the start of the selection without starting or stopping playback. Changing the part or the bars also starts over from the beginning.
- **Your part** lists every part, and every voice within a part, that contains notes. The selected part is coloured blue in the score. While playing, the cursor moves on every beat, also through long notes and rests.
- **Your part in playback**: *Loud* to learn the notes, *Normal* to sing with it, *Muted* to test yourself. **Other parts** sets the volume of the accompaniment.
- **Tempo** slows the playback down (or speeds it up) without changing pitch.
- **Bars**: type the first and last bar to practise, or drag across the bar numbers above the pitch graph. **All** selects the whole piece. Clicking in the score doesn't change the selection, so double-clicking a note only opens the trainer. **Loop** repeats the selection.
- **Loop** is off whenever you open the app.
- **Only my part** hides the other parts' staves in the score, for more room. For a voice inside a piano part, only the staff it is written on is kept.
- **Pitch graph**: while playing, the graph scrolls along with the music, keeping the playhead at about a third of its width. The line is drawn lightly smoothed (over about 50 ms, never across a change of note), so it shows the pitch you're heard at rather than every wobble; scoring uses the pitch as tracked (with the Smoothing from Settings). Drag the handle between the score and the graph to make the graph taller (double-click it to reset). **↕ Fit** fits the pitch axis to the notes in view, for taller rows and thicker lines; switch it off to see the part's whole range. The mouse wheel scrolls in time and ⌘/Ctrl + wheel zooms in time. To zoom the pitch axis, use the wheel over the note names, or ⌥/Alt + wheel anywhere; drag the note names to move up or down, and double-click them to reset.
- **Hide graph while playing** (G) gives the score the whole window during playback. The graph comes back when playback ends or you pause.
- **Count-in** gives one bar of clicks before playback starts; **Starting note** plays your first note during the count-in.
- **Microphone** (M) turns on pitch detection. The readout next to it works as a tuner even when nothing is playing.

Keyboard: `Space` plays or pauses, `Home` jumps back to the start, `L` toggles looping, `M` turns the microphone on or off, `G` toggles hiding the graph.

### Echo trainer (audiation)

The **Audiation** page (the Echo trainer) trains hearing a phrase in your head and singing it back:

1. The piano plays the key once (I–IV–V–I), then there is a short silence.
2. **Listen**: a short phrase plays (piano by default; change it under *Phrase sound*).
3. **Hold it in your mind**: a silence of 1.5–4 s, longer at higher levels (other notes in between would disturb the memory; silence doesn't).
4. **Sing it back**, in your own time. Only the notes count, not when you start or how long each note is: the answer is split into the phrase's notes wherever they fall (first at the breaks in your singing, a pause or a jump, then by fit), and each note is judged on its steady middle (the way into and out of it is left out). With *Ignore octave* on, readings an octave off within a note count as that note. The answer ends after about a second of silence, or press Enter / **Done**.
5. The result: each note right and in tune (within your tolerance), right but out of tune (within 50 cents), or wrong (with the note you sang), plus your line against the targets. The phrase plays again so you can compare. If not every note was in tune, the same phrase comes again, up to 3 more times (*Repeat until in tune*; **New phrase** skips ahead). With **Repeat on wobble** (off, 1 lenient, 2, 3 strict) a note that is in tune but unsteady also brings the phrase back. Steadiness is measured without the way into and out of the note: the spread of the pitch around its centre and the largest swing away from it (level 1 allows a spread of ±22¢ and a swing of 70¢, level 2 ±14¢ and 50¢, level 3 ±9¢ and 35¢). A wobbly note is marked orange with its spread. **Repeat on slide** works the same way for landing: how long a note takes from its start until it settles within ±20¢ (or your tolerance, if wider) of its pitch for 0.1 s, and whether it came from above or below. Only a start at least 40¢ off counts as sliding in; level 1 allows 0.3 s, level 2 0.2 s, level 3 0.12 s. The note card then says e.g. "slid in from above · 0.4 s" (any slide over 0.3 s is shown even with the setting off), and the Echo history tracks the average landing time. **Practice again** (Space) runs one more listen-and-sing round on the same phrase whenever you like. Unticking *Continue automatically* takes effect at once, so you can stay on a phrase and practise it by hand; **Next round** (Enter) moves on.

No pitch is shown while you sing, so you learn to judge by ear (live feedback helps at first but makes you depend on it). With **Rate yourself first** you say how it sounded (flat, in tune, sharp, wrong notes) before you see the result, and the session counts how often you heard it right.

The level adapts: 3 right rounds in a row move you up, 2 wrong ones down (or pick a fixed level). On a new day it starts again at level 1 and warms up: each right round moves straight up a level until you're back where you left off, after which the usual rule applies. Levels go from single notes through 2–5 notes, from steps to thirds and leaps, then chord outlines (do-mi-sol, sol-ti-re, la-do-mi …) and scale runs, and longer silences. The phrases are in the key you choose, major or minor, in your voice's range, and new every round. Minor is la-based: the same syllables as its relative major, so a phrase in minor centres on la; the key is played as i–iv–V–i, with the raised si in the V chord. The level and settings are remembered in this browser.

### Syllables (solfège)

**Syllables**, switched at the top right of the Audiation page, trains movable-do solfège the other way round from Echo: you see the syllables and sing them without hearing them first. The key plays once at the start; then for each phrase:

**Help** sets how much the app helps, so you can move through the usual steps of learning solfège:

- **Learn: hear it first** (the default): the phrase plays while each card lights up in turn, then you sing it back. This ties the sound to the syllable, the first step in Kodály and Gordon teaching.
- **Hint: on request**: you read the phrase and sing when ready (Enter or **Sing now**; nothing starts by itself). If lost, **Hint** (H) plays the first note, and pressed again the whole phrase. A phrase heard whole as a hint doesn't count towards the level.
- **Test: read cold**: nothing plays until afterwards.

After 6 of the last 8 phrases right, the result suggests moving to less help, with a button to switch. Each kind of help is its own session in History (shown with the key and voice).

1. *Before each phrase*: the home note plays (do in major, la in minor), shown as its own faded card marked "home", set apart from the phrase and lit while it sounds, followed by a short pause; or the whole key; or nothing.
2. **Read it**: the syllables appear with Curwen's hand signs, each raised by its pitch as the hand rises with the tones (low and high octaves are marked). Hear them in your head.
3. **Sing it**: after the phrase in Learn, when you're ready in Hint, after a moment in Test (or at once with Enter). The syllables stay up while you sing. Judging, repeats, wobble and slide work as in Echo, and afterwards the phrase plays so you hear how it should have sounded.

Its levels follow the Kodály order of tone sets: sol mi; sol mi la; do mi sol la; the pentatonic do re mi sol la; with low la and low sol; up to high do with leaps; adding fa; adding ti (the whole scale); the whole scale with leaps. From the third level on, phrases often end on the home tone. Syllables has its own level (with the same new-day warm-up) and its own History tab; the note map is shared.

The **note map** on the left is a bar from red through yellow to green for each pitch in your range: how well that note has gone over its last 20 or so tries (1 in tune, falling to ½ at 50 cents off, 0 for a wrong or missed note). It counts first tries only, since a repeated phrase has been heard more often; notes tried only a few times are faint. Hover for the numbers; **Reset** clears it.

### Chords (Audiation)

Switch the Audiation page to **Chords** for general ear training: a chord (or two notes at once) sounds on the piano and stops; keep it in mind, then sing its notes one after another, as asked. **Hear again** plays it once more (singing then starts over after it). The prompt only says what to sing ("bottom to top", "the top note"), never which notes.

| Level | You hear | You sing |
|---|---|---|
| 1 | Interval: third, fifth or octave | low note, then high |
| 2 | Any interval | low note, then high |
| 3 | Major or minor chord, root position | bottom to top |
| 4 | Major or minor chord | one voice: the bottom, top or middle note |
| 5 | Inversions (third or fifth at the bottom) | bottom to top |
| 6 | Seventh chords | bottom to top |

**Chords: on their own** plays any chord at any pitch; **in a key** plays the key's cadence first, then chords from the key: I, IV and V (minor: i, iv and V with the raised *si*), from level 5 all major and minor chords of the key, at level 6 V7, ii7, Imaj7 and IVmaj7 (minor: V7, iv7, IIImaj7, VImaj7). Every chord lies within your voice's range. The result names the chord and its notes (e.g. "F major · F – A – C"), in a key also its step and syllables ("IV · fa – la – do"); then the chord plays again, followed by its notes one after another. Octaves count in Chords, even with *Ignore octave* on. Levels, repeats, wobble and slide checks and the note map work as in Echo.

### Messa di voce (Support)

The **Support** page trains breath support with messa di voce: one sustained note, starting softly, swelling evenly to your loudest in the middle and fading evenly back to soft, all on the same pitch.

- **Voice** picks the note: the middle of the voice's comfortable range. **▲ / ▼** (or the arrow keys) move it by a semitone within the range, so you can work through it. **Length** is the whole swell: 6, 8, 10, 12 or 15 s.
- A round: the note plays, then **Breathe in** for 1.5 s while the room's quiet is measured, then sing. A line moves across the graph, with cues (Start softly, Grow, Loudest, Fade, Softly). It ends after a second of silence, or with Enter / **Done**. The Start button then reads **Again** (or press Enter) for another.
- The graph shows **volume** (dB above the room's quiet) and **pitch** (cents from the note) live, against a target arch: straight in dB up to the middle and back, scaled to your previous swell.
- The result lists:
  - **range**: the loudest point above the softer of the two soft ends;
  - **where the peak fell**: within 35–65% of the note counts as the middle;
  - **evenness** of the crescendo and the diminuendo: how far each strays from a steady line, plus any **sag** while growing or **swell** while fading of 3 dB or more (orange dots on the graph);
  - **pitch soft against loud**: going sharp as it grows usually means pushing, going flat when soft means sagging;
  - overall **sharp/flat**;
  - **where control gave out**: the voice stopped for 0.12 s, the pitch cracked (jumped more than 80 cents), or the pitch was lost while the voice still sounded (a red line on the graph; coming from and fading into silence at the ends doesn't count);
  - whether you held the full length;

Pitch readings a whole octave off the note are treated as detection errors (phone microphones often hear low notes an octave too high) and moved back to the note's octave, on the graph and in the analysis, so they don't count as cracks. Volume is relative: it depends on the microphone and your distance to it, so keep the same distance to compare swells and days. Very soft singing (below the microphone threshold, −42 dB of full scale unless calibrated) is too quiet for the pitch tracker, so the pitch line starts a little after the volume line, which is normal. Each session (until you stop, change the note or length, or leave the page) goes into **History**.

### Glides (Support)

Switch the Support page to **Glide** for slow glides: start on a low note, glide slowly and evenly up a **third** or a **fifth** (*Interval*) and back down. You may hold the top note a while before coming down. The pace is yours: around 10 s each way is a good start, but speed is never judged. The low note sits so that the whole glide is in the middle of your voice's range; ▲ ▼ move it. **Hear** plays the low note, the top note and the low note again; **Start** plays low and top, then you breathe in while the room's noise is measured, and sing. The cue under the graph follows what you sing (*Start on…*, *Glide up…*, *Back down…*, *Land on…*), and a round ends after a second of silence.

The pitch lane spans the glide, with the low and top note marked and the notes in between as faint landmarks. After each glide the graph zooms to the glide and draws dashed straight lines between where you actually left the first note, reached the top, left it and arrived at the last note (with a level line where you held the top); wavering, a false start or a dip before the rise, and wobbles after landing, aren't part of the glide: evenness is measured against those, on pitch smoothed over about 0.4 s so that vibrato (even a wide one) doesn't count, and with the first moments of the onset and the release left out, so a scoop in or a fall-off at the end isn't judged. The result says how even the way up and the way down were (in cents), the largest drift and the note it was near (a drift in the middle of the glide often means something moved, like the tongue or jaw), stalls and jumps, whether you reached the top note and landed back on the low one, and whether the volume stayed level (sags and swells of 3 dB or more, measured against the glide's own level, and when a sag came with a drift). Pitch readings a whole octave away from the glide are treated as detection errors (phone microphones often hear low notes an octave too high) and moved back into the glide's octave, on the graph and in the analysis. The times up and down and how long you held the top are shown for information only; if you held the top, "reached the top note" is judged on the held pitch. Each session goes into the **Glides** History tab.

### Resonance (Support)

A live spectrogram strip, like the ones in singing videos: time runs from right to left, pitch goes up (log scale, 80 Hz to 6 kHz), and colour is loudness (blue quiet, yellow and red loud). A sung note shows as a stack of bands: the note itself at the bottom and its overtones above, evenly spaced. How bright each band is depends on what the throat and mouth do with the sound, so a different jaw, larynx or vowel shows up as a different pattern.

- Pick the **Note** (▼▲, **Hear** plays it), the **Vowel** and a **Tag** (tight, loose jaw, open mouth, low larynx, posture, soft palate up), and sing. Every sung note becomes a section on the strip by itself, labelled with the tag, vowel and note chosen when it started. Change the tag and sing again to compare the two stretches side by side.
- The dashed lines mark 2 and 4 kHz: a ringing, carrying voice (the "singer's formant") is bright between them. The ticks on the left mark where the chosen note's overtones belong.
- **Pause** freezes the strip (nothing is added while paused); drag it to look back through the session; **Play** goes back to live, with a grey line where the break was.
- While Hear plays the note, no section starts (a phone speaker would otherwise be labelled as your take). Nothing is saved: the strip is cleared when you leave the page or switch exercise.
- Colours depend on the microphone and its distance, so compare takes sung the same way, at the same distance.

### Siren (Support)

A warm-up view for sirens: slide on a hum, an "ng" or a lip trill from low to high and back, and watch your pitch as one line scrolling from right to left. The strip spans your whole voice range (from **Voice**, including My voice) plus two semitones either side, with a line on every semitone and the Cs named. When you go beyond it (falsetto above a baritone range, say), the strip grows to fit what's in view, and shrinks back once that has scrolled off.

- Where the pitch drops out, the line has a gap. Where it cracks (jumps more than 2 semitones between two readings, about 15 ms), a thin red tick marks the jump, so register breaks stand out from gaps.
- There's no target and no grading. **Pause** freezes the strip; drag it to look back; **Play** goes back to live, with a grey line where the break was. Nothing is saved: the strip is cleared when you leave the page or switch exercise.
- **Circle** shows the note you're passing through: the twelve notes on a ring (C at the top), the nearest one lit, a green mark at your exact pitch, and the note with its octave big in the centre (cents below). One turn is one octave. The graph keeps recording meanwhile, so switching back shows the whole session.
- The tracker ignores single stray readings far from the line (its jump filter), so flickers shorter than about 45 ms don't show as cracks.

### Vibrato (Support)

For developing a vibrato: hold notes and see whether each one is **Straight**, a **Vibrato** or a **Wobble**. Straight and vibrato are what you want (green); a wobble isn't (red), and always says why:

- **too slow:** under 4.8 swings a second;
- **too wide:** more than ±110¢ to either side;
- **too fast:** over 7.5 swings a second;
- **uneven:** no regular swing (or none could be found).

A note within ±15¢ is straight; a regular swing at 4.8–7.5 per second and up to ±110¢ is a vibrato (5–7 a second is the usual healthy band).

- The strip shows the **unsmoothed** pitch, zoomed to ±1.5 semitones around the note you're singing (it jumps to a new note once you've moved more than half a semitone), at 100 px a second so the swings show as waves. The Smoothing setting doesn't affect this page.
- The box beside the strip judges the last 1.5 s of the note you're holding, leaving out its first 0.2 s (the way in). It shows "Hold a note…" for the first 0.8 s, and a new verdict replaces the shown one only after it has lasted half a second, so it doesn't flicker. When you stop, the last verdict stays, dimmed.
- Every note held for 0.9 s or longer gets a label along the top of the strip, with its name and verdict ("G3 · Vibrato · 5.8/s · ±45¢"). A note ends at a dropout longer than 0.15 s or when you move more than a semitone away.
- **Octave misreadings:** the pitch tracker sometimes reports a held note an octave up (its second harmonic) or down for a while. On this page a reading about an octave or two from the note you're holding is put back on that note, so a straight tone stays one straight line. A note that starts on such a misreading is taken as sung; a real octave leap needs a short break (over 0.15 s) to count as a new note.
- **Note** and **Hear** give you a pitch to start from: pick a note with ▼ ▲ (or the arrow keys, which also play it) and press Hear for a single piano hit on it. There's no Voice choice here, since the strip follows whatever you sing; the first note offered is the middle of your voice's range.
- **Pause** freezes the strip; drag it to look back. Nothing is saved.
- **pYIN** smooths the pitch with its own model, which can hide a vibrato; the page says so when it's selected. MPM or YIN show it best.

### Breathing (Support)

Five breathing exercises as guided timers; the microphone isn't used. The circle fills as you breathe in and empties as you breathe out, with the count in the middle. Counts tick softly (rests and the straw timer are silent) and every change has its own tone (high: in, middle: hold, low: out, lower: rest), so you can follow with closed eyes; **Sound** turns that off. **Start** (or Enter) counts down 3 seconds; Stop, or leaving the page or the exercise, ends it. Opening Settings ends it too, so its sounds can't disturb a calibration. The screen stays on meanwhile where the browser allows it; keep the tab in view, since browsers slow down hidden tabs and the ticks then drop out.

- **Slow hiss**: in for 4 counts, then a steady "sss" for the chosen time (15 s), rest; 3 rounds.
- **Straw**: one timer (2 min) for humming through a straw or a lip trill.
- **Counted breath**: in for 4 counts, out for 8, 12 or 16, rest; 5 rounds.
- **Farinelli**: in, hold and out for the same count, starting at 4, one count more each round, for 3 minutes. Press **It wobbles** when it does: the count stays there to the end and is remembered as *Last ceiling*. Skip the hold if you are pregnant or have blood-pressure concerns, and do Counted breath instead.
- **Catch breaths**: a low breath in, then 8 counts of hiss and a one-count breath in turn, for 2 minutes.

**Count** sets how long one count lasts (0.8–1.5 s); hiss times and rests are in seconds. Exercises set by time finish the breath you are in, so they can run a little longer. The settings are remembered; nothing goes into History.

### Pitch trainer

Double-click a note in the score (any part) or in the pitch graph to practise that one note. The trainer opens across the full window and shows:

- your pitch against the target over about 60 seconds, with the tolerance band (the line fills from the left, then scrolls)
- a live cents readout ("In tune", "A little flat", …)
- how long you've held the note in tune, your longest hold, and the share in tune over the last 5 seconds

**Stop** (Enter) stops listening, freezes the graph and shows the take's results on the left: share in tune, mean deviation, whether you were flat or sharp on average, steadiness (spread around your own average), longest hold and time sung. **Start** clears the graph for a new take. **Play note** (Space) sounds the target note continuously. **Previous** and **Next** (← →) step through the notes of the part. The trainer turns the microphone on if it's off.

### Vibrato

Vibrato isn't judged in the score or the trainer: with Smoothing on it is averaged away. It has its own exercise in Support (below).

### Precision across loop passes

When you loop a section, each note's pitch is compared across passes. **Precision** is how consistently a note comes out the same each time. That's a different skill from **accuracy**, how close it is on average (Pfordresher et al., 2010). The summary shows the spread between passes, and hovering over a note lists its deviation in each pass.

### History

**History** has eight tabs. Each one has a chart where you can pick the metric, plus a table; the bin icon at the end of a row deletes that entry (e.g. a test). Charts with a typical healthy range show it as a shaded band.

- **Run-throughs**: each time you sing the whole piece to the end with the microphone on. Metrics: score (0–100), share in tune (by note length), and mean deviation. A message after each run compares it with the last one.
- **Loop practice**: recorded when you stop after at least three passes of a loop. Metrics: accuracy of your best pass (average deviation; passes with fewer than 80% of the notes sung don't count) and spread between passes (precision). The message compares it with your last session on the same bars.
- **Long notes**: every note practised in the trainer for at least 2 seconds of singing, across all pieces. Metrics: share in tune, longest hold, and mean deviation.
- **Syllables**: the same, for the Syllables mode, on its own ladder of 9 levels.
- **Chords**: the same, for the Chords mode, on its own ladder of 6 levels.
- **Messa di voce**: each Support session: mean and best dynamic range, evenness, how far the peak was off-centre, the pitch change from soft to loud, the share of the length held, and how many swells lost control.
- **Glides**: each glide session: evenness up and down, the largest drift, volume steadiness, how far the top note was missed, and the length of a glide (only glides that went up and came back down count).
- **Echo**: each Echo trainer session with at least one round, saved when you stop, close the trainer, change key or voice, or leave the page. Counts first tries only. Metrics: share of phrases right (every note within 50 cents) and in tune, highest level, mean deviation and landing time of the right notes, and how often your own rating matched.

Each note in a run scores up to 100 points:

- 62.5% for how close its median pitch is (0¢ gives full points, 100¢ or more gives none)
- 37.5% for the share of the note held within tolerance

The run score weighs each note by its length, so a whole note counts as much as four quarter notes. The same goes for the share in tune, the mean deviation, and loop accuracy and spread. Notes you didn't sing count as 0. Runs where less than 30% of the notes were sung aren't recorded. History is kept in this browser's local storage, so it survives reloads but not clearing site data, and it isn't shared between browsers or computers.

### Recording on the pitch graph

**Load recording…** (above the pitch graph) shows the pitch of an audio file (mp3, m4a, wav and so on), such as a singer's version of your part, on the graph instead of your own takes:

- The pitch is found with the same method as for the microphone. A solo voice works best; with accompaniment, only the loudest line is followed.
- **Auto-align** finds where the score starts in the file, the recording's tempo relative to the notated tempo, and its key. The line is folded into your part's octave, so a different voice type still lines up. **Starts at**, **Tempo** and **Transpose** fine-tune the result. Alignment assumes a steady tempo; if the singer takes a lot of liberties, adjust **Starts at** for the passage you're practising.
- **Clear** removes it and brings your takes back.


When several bars are selected, the summary above the pitch graph ends with **Practise:** and up to four bars or ranges that need the most work, most points lost first. A bar counts as weak when its length-weighted note score is below 60 and below the median bar of the selection; weak neighbours are grouped into ranges of up to four bars. Click one to select it with Loop on, then press Play. All suggestions then move to the **Practise** list on the right, so they stay at hand while you practise one of them. Each entry shows its score when it was listed and, once you've sung it again, its current score. **All bars** returns to the whole piece; **×** closes the list. The list is kept per piece and part.

### Take diagnosis

When a result looks wrong, **Diagnose** (above the pitch graph) checks the last take of the selected bars:

- **Timing**: shifts your pitch line up to ±400 ms against the score and finds where it fits best. If a shift helps a lot, you sang consistently early or late, or the latency setting is off, and it suggests a latency correction.
- **Octave**: lists notes sung, or detected, about an octave away from the target, and shows the mean deviation without them.
- **Typical deviation**: compares the median with the mean, so you can tell whether a few far-off notes pull the result down.
- **Furthest off**: the notes with the largest deviation, with what was sung and the note length.

**Export take…** saves the take (notes, results, settings and every pitch sample) as a JSON file, for example to report a scoring problem.

### Settings

- **Tolerance**: ±10 to ±50 cents.
- **Ignore octave**: counts singing in another octave as correct, e.g. a tenor part sung an octave up.
- **Microphone threshold**: pitch is only detected above this input level (−42 dB of full scale by default), so room noise isn't mistaken for notes. Phone microphones are often quieter than that when you sing, so no pitch shows even though the volume moves. **Calibrate…** measures the room's quiet for 2 seconds and sets the threshold 10 dB above it (between −75 and −30 dB); **Reset** goes back to −42 dB. Each microphone keeps its own (by name, e.g. EarPods or a USB mixer); one not calibrated yet uses the last value set before per-device calibration and says so. The threshold is compared to the level in the voice band (70–1500 Hz), so low rumble and hiss count less than your voice; the level bar and Messa di voce still show the full input. The Pitch detection window shows that voice level against the threshold while you sing.
- Brief jumps in the pitch line are dropped: a reading more than 7 semitones from the note you are on only counts once three readings in a row agree (about 45 ms), which removes the short octave errors phone microphones produce. After a pause of 0.3 s or more, a new note starts anywhere at once.
- **Ignore 8va / 8vb marks**: plays and scores notes under octave marks as written, without the octave shift. Use it when a mark is only there for readability, or is a mistake in the score. History is unaffected.
- **Latency correction**: lines up your pitch line with the notes. Use **Calibrate…** to measure it (see below), or adjust it by hand if your line always looks a little late or early. It is kept per microphone and output pair (EarPods in and out is one, a mixer in and out another), so switching setups doesn't need a new calibration.
- **Microphone**: choose the input device. The list fills once the microphone has been on (browsers hide device names before that) and follows devices being plugged in or out.
- **Microphone test**: compares your microphones, e.g. whether one carries the upper overtones at all (see below).
- **Output**: where all sound plays (the score, Echo, Support, the calibration clicks), e.g. headphones on a USB mixer. Firefox only lists outputs the page may use: those of an allowed microphone, plus any you pick with **Choose another…**, which opens Firefox's own list. If a chosen output is gone, sound plays on the default output. Not shown where the browser can't choose (e.g. on iPhone).
- **Playback sound**: the instrument for your part and for the other parts: piano (default), soft tone, organ, strings, or a choir singing "aah". Piano and choir are recorded (see Credits); the others are synthesised in the browser. The trainer's **Play note** and the starting note use your part's sound (the soft tone instead of piano, since a piano note dies away).
- **Pitch detection → Change…**: choose how pitch is detected (see below), and the **Smoothing**: Off, 0.1, 0.2 (default) or 0.4 s. Smoothing averages your pitch over that long, like a tuner's needle, so a held note reads as steady as on a tuner; everything uses the smoothed pitch, including the scoring. The average starts over when the pitch steps more than 90 cents between two readings (a new note or a register break), so note changes stay sharp, and a note's line still reaches its last moment before a breath. Only the voice setup measures your range from the unsmoothed pitch.

Use headphones. With speakers, the microphone also picks up the playback.

### Pitch detection

Five methods are available. While the dialog is open, all of them run on your voice side by side: the table shows each one's note, its confidence (with a mark at its threshold) and the share of the last 3 seconds of sound it detected. Click a row to use that method.

| Method | How it works | Good for |
| --- | --- | --- |
| **McLeod (MPM)** (default) | Normalised autocorrelation | Clean, steady singing; the most precise and the fastest. |
| **YIN** | Normalised difference function | Voice in general; a little more tolerant of breathy or uneven sound. |
| **pYIN** | Probabilistic YIN: every plausible pitch per frame, then the most likely line over time (hidden Markov model) | Singing with octave flicker or stray readings, e.g. a weak fundamental in low or soft notes. Shows the pitch about 75 ms late (timing is still scored correctly). |
| **Harmonic spectrum** | Finds the note whose harmonics carry most of the energy | Buzzy or noisy sounds such as lip trills, tongue trills and breathy tone. |
| **Cepstrum** | Finds the regular spacing of the harmonics | Also buzzy sounds; needs a rich tone, so it misses very low, pure notes. |

The pitch trainer has the same settings in a row under its title (method, minimum confidence, window), so you can switch while practising a note; both places stay in sync. Each method has its own **minimum confidence**: lower it to fill gaps, raise it if stray readings appear. The **analysis window** trades response time against steadiness: 1024 samples reacts fastest but can't follow notes below about 100 Hz; 4096 is steadiest and best for low voices.

A lip trill makes the sound flutter on and off about 20–30 times a second, with breath noise in between, so the autocorrelation methods see too little regularity and reject it. pYIN (Mauch & Dixon, 2014) is the established choice for transcribing singing. Instead of trusting each frame's best guess, it keeps every candidate pitch with a probability and decodes the most plausible line, deciding each frame 5 frames (about 75 ms) later, once the following frames confirm it. On a synthetic voice with a weak, fluctuating fundamental, the frame-by-frame methods flickered an octave up in a third to all of the frames, while pYIN stayed on the right note throughout.

In tests with a synthetic lip trill, McLeod detected almost none of it, YIN about half, and both spectral methods nearly all, while all four stayed within a few cents on steady tone. Recordings loaded onto the pitch graph are still analysed with McLeod.

### Latency calibration

Between a note being played and your voice reaching the app there are several delays: the headphones (often 150–250 ms with Bluetooth), your own timing, and the microphone. **Settings → Calibrate…** measures them all together:

1. You hear four clicks, then 16 short notes.
2. Say a short **"ba"** on each note, at any pitch, as you would when singing along.
3. The app finds the start of each "ba" in the raw microphone signal (to about 1 ms), ignores the first two, and takes the median delay.
4. It shows the result and how consistent you were. **Apply** sets the latency correction.

Calibrate again whenever you change headphones or microphone.

### Microphone test

Settings → **Microphone test** shows how each microphone hears the frequencies from 40 Hz to 20 kHz, so you can see whether it carries your overtones. Choose a microphone in Settings, press **Measure**, then switch to the next microphone and measure again: every microphone's curve is kept under its name (measuring again replaces it) and drawn together, each in its own colour, with the date and an × to delete it.

- **Test noise** plays pink noise (equal energy per octave) through the output for 6 seconds and averages seconds 1–6. It shows what a microphone *can* carry, whatever your voice does. Use speakers, not headphones, and put each microphone at the same spot: the speaker and the room colour every curve the same way, so the differences between the curves are real. If the output is the microphone's own device (a USB mixer or a headset, in and out), the test refuses: the noise could loop back inside the device without ever passing through the microphone. Choose the computer's speakers as the output for the test.
- **Your voice** records 10 seconds of singing (a held note or a phrase). Only sound above the microphone's threshold counts, so pauses and breaths don't pull the curve down. It shows whether *your* overtones come through.

Before each measurement the test listens to 1 second of quiet: that's the dashed line in the microphone's colour, its noise floor. **Where a curve sinks into its dashed floor, that microphone carries nothing.** Each curve is shifted so its average between 500 Hz and 2 kHz is 0 dB, so microphones with very different input levels line up and differ only in shape. Curves are smoothed in 1/6-octave bands (a voice's single overtones blur into one line), and the band at 2–4 kHz (the singer's formant) is shaded. If the microphone changes during a measurement, nothing is saved.

## How it works

| File | Role |
| --- | --- |
| `src/score.ts` | Renders the score with [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) and reads parts, voices, notes (ties merged), bars and tempo from its model. Also handles the cursor, bar geometry and notehead colouring. |
| `src/player.ts` | Web Audio scheduler and a simple built-in synth. Handles per-part volume, count-in, metronome and looping. Maps audio time to score position. |
| `src/pitch.ts` | Microphone input, with browser voice processing turned off. |
| `src/detectors.ts` | Pitch detection methods: McLeod ([pitchy](https://github.com/ianprime0509/pitchy)), YIN, pYIN (with online fixed-lag Viterbi decoding), harmonic spectrum and cepstrum. |
| `src/analysis.ts` | Scores each note (median deviation, share in tune, coverage) and computes precision across passes. |
| `src/roll.ts` | The pitch graph (canvas). |
| `src/trainer.ts` | Single-note pitch trainer. |
| `src/exercises.ts` | Generates the practice scores (scales and warm-ups) as MusicXML. |
| `src/calibration.ts` | Latency calibration: plays the beats, detects syllable onsets, computes the correction. |
| `src/vibrato.ts` | Vibrato rate, width, regularity and classification (kept for the coming Vibrato exercise; not used at the moment). |
| `src/diagnosis.ts` | Take diagnosis: timing fit, octave slips, worst notes. |
| `src/recording.ts` | Pitch tracking of audio files and their alignment to the score. |
| `src/history.ts` | Stores runs, loop sessions and trainer sessions in local storage; charts and tables. |
| `src/main.ts` | UI wiring and state. |

All positions are measured in quarter-note beats, so the graph does not change when you change the tempo.

`npm run sample` regenerates `public/samples/chorale.musicxml` from `scripts/make-sample.mjs`.

`npm run check` runs the offline checks of the Support analyses (messa di voce and glides) on synthetic recordings: `scripts/check-messa.ts` and `scripts/check-glide.ts`.

## Credits

The piano samples in `public/samples/piano/` are from the [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) V3 by Alexander Holm (a Yamaha C5), as converted for [Tone.js](https://github.com/Tonejs/audio), under the [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) licence.

The choir "aah" samples in `public/samples/choir-aah/` come from the FluidR3_GM soundfont by Frank Wen (instrument 53, "Choir Aahs"), as rendered to MP3 by the [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) project, under the [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) licence.

The hand-sign pictures in `public/signs/` are cut from John Curwen's "Manual Signs of Tone in Key", *The Standard Course* (London, 1884), via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Curwen_Hand_Signs_MT.jpg); public domain.

## Known limitations

- Repeats and voltas are played straight through, not expanded.
- Tempo changes take effect at bar boundaries only.
- Transposing instruments are played at written pitch.
- Playback sounds are synthesised, not recorded samples, so they only approximate the real instruments.
