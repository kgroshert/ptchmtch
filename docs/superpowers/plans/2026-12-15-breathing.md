# Breathing Exercises Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A Breathing tab in Support with five guided breathing timers.

**Architecture:** `src/breathing.ts` (no DOM) generates each exercise's steps and runs them against a clock passed in; `scripts/check-breathing.ts` checks it offline. `src/breathing-view.ts` draws and handles the controls. `Player.breathCue` makes the sounds. `support.ts` adds the "breathing" mode.

**Spec:** `docs/superpowers/specs/2026-12-15-breathing-design.md`

## Global Constraints

- Branch `breathing`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The other Support exercises behave as before. The microphone isn't used.
- Settings in `localStorage` under `ptchmtch.breathing`; bad values fall back to the defaults.

## Review Focus

1. Pressing It wobbles in any phase: the running round finishes at its count, later rounds stay there.
2. A late timer (background tab): steps stay on the clock, nothing drifts, missed ticks aren't played in a burst.
3. Leaving the page, switching exercise or Stop: no sound afterwards.
4. Broken saved settings: defaults, no endless or empty exercise.
5. Rest 0 and a count of 0.8 or 1.5 s: the sequence and the counts stay right.

### Task 1: Sequences and clock

- [ ] Checks for every sequence, the wobble, timed endings, late timers and saved settings; watch them fail.
- [ ] `src/breathing.ts`: `steps(settings, control)`, `BreathRun` (`advance(t, ahead)`, `view(t)`, `wobble(t)`), `toSettings(x)`.
- [ ] `npm run check`, `npx tsc --noEmit`; commit.

### Task 2: The tab

- [ ] `Player.breathCue`, `BreathingView`, markup, CSS, wiring in `support.ts` and `main.ts`.
- [ ] Preview: every exercise starts, counts, stops and ends; phone width; no console errors.
- [ ] README section; commit.
