# Breathing exercises: design (approved 2026-12-15)

## Intent

Five breathing exercises from the singer's one-pager (slow hiss, straw phonation, counted breath, Farinelli, catch breaths) as guided timers in the app, so they can be practised without a watch and with closed eyes.

## Goals

- A **Breathing** tab in Support, with a switch for the five exercises. Texts in English, like the app.
- A circle that grows on the inhale and shrinks on the exhale, the phase's name, the count, and the round or time left.

| Exercise | Sequence | Settings (default) |
|---|---|---|
| Slow hiss | in 4, "sss" for the target time, rest | target (15 s), rounds (3), rest (20 s) |
| Straw | one running timer | duration (2 min) |
| Counted breath | in 4, out 8, rest | out 8/12/16 (8), rounds (5), rest (10 s) |
| Farinelli | in 4 / hold 4 / out 4, +1 count each round | first count (4), duration (3 min) |
| Catch breaths | "sss" 8, one-count breath, alternating | duration (2 min) |

- A count lasts 1 s, adjustable 0.8–1.5 s. Rests can be 0.
- Farinelli: **It wobbles** stops the increase; the count stays there to the end and is remembered as "Last ceiling".
- A soft tick on every count, a different tone for each phase change; sound can be turned off.
- 3 s lead-in. Stop, or leaving the page or exercise, ends it.
- Each exercise shows its short how-to and its "avoid"; Farinelli also the pregnancy / blood-pressure warning.
- Settings are remembered.

## Non-goals

Microphone feedback, History entries, the one-pager's exercises 1, 5 and 8.

## Approaches

- **Timers only** (chosen): what the singer described.
- **Timers plus microphone** (how even the hiss is): much more work, can be added later.

## My calls

- A timed exercise finishes the breath cycle it is in rather than stopping mid-breath. Catch breaths starts with a low 4-count inhale and ends on a hiss.
- No rest after the last round.
- The inhale stays at 4 counts in Counted breath: only the exhale gets longer.
- The screen is kept on while an exercise runs, where the browser allows it.
