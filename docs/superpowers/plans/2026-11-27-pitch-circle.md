# Pitch Circle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reusable canvas `PitchCircle` (the 12 notes on a ring, a moving mark, the note big in the centre) and a Graph | Circle switch on Siren.

**Architecture:** `src/pitch-circle.ts` holds a pure `circleReading` and the `PitchCircle` class, which knows nothing about Siren. `SirenView` owns one `PitchCircle`, feeds it samples, and renders whichever view is chosen. The choice is saved in `SupportPrefs.sirenView`.

**Tech Stack:** TypeScript, canvas 2D, tsx checks.

**Spec:** `docs/superpowers/specs/2026-11-27-pitch-circle-design.md`

## Global Constraints

- Branch `pitch-circle` from main. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The ring has C at the top, runs clockwise, with one turn = one octave, and labels from `midiName` (pitch class only).
- Hold time: the last note stays dimmed for 0.5 s (`HOLD_SEC = 0.5`) after the pitch is lost, then the centre shows "—" and the mark and the lit segment disappear.
- The circle is square, at most 360 px, centred, on a dark background; the mark is green.
- Pause is hidden in circle mode. The graph keeps recording while the circle shows.
- Messa, Glide, Resonance and the Siren graph behave as before.

## Review Focus

1. **Pitch at the B→C boundary** (e.g. 71.6): the lit segment is C (of the next octave) and the centre shows "C5 −40¢", with no flicker to B5 or C4. Pinned in Task 1.
2. **Negative or low MIDI values** (e.g. 35.5): the angle stays in [0, 2π). Pinned in Task 1.
3. **Switching to Circle while paused:** the graph's Pause state is cleared, or at least doesn't stop the circle (the circle gets live samples).
4. **Mic off / voice setup:** the circle shows the overlay and no stale note once the hold has passed.
5. **A saved `sirenView` value that isn't "graph" or "circle"** falls back to "graph".

---

### Task 1: `circleReading` and its check

**Files:** Create `src/pitch-circle.ts` (just the function for now); modify `scripts/check-siren.ts`.

**Interfaces:** Produces `export function circleReading(midi: number): { nearest: number; cents: number; angle: number }`. Here `nearest` = `Math.round(midi)`, `cents` = `Math.round((midi - nearest) * 100)`, and `angle` = `(((midi % 12) + 12) % 12) / 12 * 2π`.

- [ ] **Step 1:** Add the checks to `scripts/check-siren.ts`:
  - "circle at C": `circleReading(60)` → nearest 60, cents 0, angle 0;
  - "circle between notes": `circleReading(61.5).angle ≈ 1.5/12·2π` (within 1e-9);
  - "circle at B→C": `circleReading(71.6)` → nearest 72, cents −40, and angle > 11.5/12·2π;
  - "circle sharp": `circleReading(60.4)` → nearest 60, cents 40;
  - "circle low notes": `circleReading(35.5).angle` lies in [0, 2π) and ≈ 11.5/12·2π.
- [ ] **Step 2:** `npx tsx scripts/check-siren.ts`. Expected: fails to import `circleReading`.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** `npm run check`. Expected: every suite passes.
- [ ] **Step 5:** Commit "Add the pitch circle reading".

### Task 2: `PitchCircle`, the Siren switch, the README

**Files:** Modify `src/pitch-circle.ts`, `src/siren.ts`, `src/support.ts` (prefs), `index.html`, `src/style.css`, `README.md`.

**Interfaces:**
- Consumes: `circleReading` from Task 1.
- Produces: `export class PitchCircle { constructor(canvas: HTMLCanvasElement); update(midi: number | null, time: number): void; render(): void }`.
  - `update` keeps the last pitch and its time.
  - `render` sizes the canvas for the DPR and draws, using the time of the latest `update` to apply `HOLD_SEC`.
  - `SupportPrefs` gains `sirenView: "graph" | "circle"` (default "graph").

- [ ] **Step 1: `PitchCircle.render`.** It draws:
  - the 12 ring segments with labels;
  - the nearest note's segment lit (light fill);
  - a green mark (a short thick arc or dot) at `angle`;
  - in the centre, `midiName(nearest)` big (~28% of the radius) and the cents small, e.g. "+12¢" / "−5¢" / "0¢";
  - within `HOLD_SEC` after the pitch is lost, the same things dimmed;
  - after that, "—" alone.
- [ ] **Step 2: HTML and CSS.**
  - The switch: `<span data-for="siren" class="seg" id="siView"><button data-v="graph">Graph</button><button data-v="circle">Circle</button></span>` next to `siPause`.
  - `<canvas id="siCircle" class="si-circle" hidden>` in the Siren stage, inside the same `rs-wrap`, so `siMicOff` covers it.
  - `.si-circle`: `display:block; width:min(100%,360px); aspect-ratio:1; margin:0 auto; background:#000; border-radius:var(--radius)`.
  - In circle mode the `rs-wrap` background stays transparent.
- [ ] **Step 3: `SirenView`.**
  - It takes `prefs: SupportPrefs` and `save: () => void` (the constructor gains these after `range`; update the call in `support.ts`).
  - `push` also calls `circle.update(s.midi, s.time)` while active and `host.micOn()` (pause doesn't apply).
  - The switch sets `prefs.sirenView` and saves. It toggles `hidden` on `siCanvas`/`siCircle`/`siPause`, unpauses the graph when going to the circle, and marks things dirty.
  - The frame loop calls `circle.render()` when the circle shows, and the graph render otherwise. The mic-off overlay logic runs in both.
  - The `support.ts` prefs check: if `sirenView` isn't "graph" or "circle", it becomes "graph".
- [ ] **Step 4: README.** In the Siren section: "**Circle** shows the note you're passing through: the twelve notes on a ring (C at the top), the nearest one lit, a green mark at your exact pitch, and the note with its octave big in the centre (cents below). One turn is one octave."
- [ ] **Step 5:** `npx tsc --noEmit && npm run check`. Expected: no errors, and every suite passes.
- [ ] **Step 6: Preview check.**
  - Support → Siren → Circle: the circle is shown, and the strip and Pause are hidden.
  - Feeding simulated samples through a second `SirenView` (as in the Siren check) shows a lit segment, the mark and the centre text.
  - Graph shows the strip again.
  - There are no console errors.
- [ ] **Step 7:** Commit "Siren: a Graph | Circle switch, with a reusable pitch circle".
