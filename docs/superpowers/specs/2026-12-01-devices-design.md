# Microphone and output choice, calibration per device (short design)

## Intent

The singer uses two setups on the Mac: EarPods, and a Soundcraft Notepad-12FX mixing console (USB, 4 in / 4 out) with a better microphone. They want to pick the microphone and the output in ptchmtch rather than only "system default", and switch between the setups without calibrating again each time. Their desktop browser is **Firefox**.

## Today

- Settings → Microphone has a menu, but it is filled only when the mic starts or Settings opens, and before the mic has been allowed the browser hides device names, so it often shows just "Default input". Plugging a device in doesn't refresh it.
- There is no output choice: everything plays on the system output.
- The mic threshold (`prefs.micGate`, set by Calibrate microphone and by the voice setup) and the latency correction (`prefs.latencyMs`, set by Calibrate) are single values for the whole browser.

## Goals

1. **Microphone menu** that lists the devices: refreshed when the mic starts, when Settings opens, and on the browser's `devicechange` event.
2. **Output menu** in Settings next to Microphone: "Default output" plus the outputs the browser lists. In Firefox, which lists only outputs the page may use (those of an allowed microphone, or ones picked in its own chooser), an extra entry "Choose another…" opens Firefox's chooser (`selectAudioOutput`). The menu is hidden where the browser can't route sound (no `setSinkId` on `AudioContext` nor on media elements, e.g. iPhone Safari). All sound (score playback, Echo, Support, calibration clicks) goes to the chosen output.
3. **Calibration per device:**
   - the mic threshold is kept per microphone; the voice setup's threshold is saved the same way;
   - the latency correction is kept per microphone + output pair;
   - "Default" counts as the device actually in use (read from the running stream / the output's name);
   - switching device loads its saved values; a device never calibrated uses the current global values (the last calibration, as today) and Settings says "not calibrated for this device yet" next to them.
4. Range ("My voice"), smoothing, detection method and every other setting stay global.

## Non-goals

- Choosing which of the 12FX's 4 input channels to use: the browser takes the first two (its main mix), which is what's wanted.
- Device choice on iPhone (iOS routes audio itself).
- Moving or deleting existing calibrations: the current values become the fallback.

## Anti-goals

- Hearing the piano through the mic: no change in how the mic is opened (all speech processing stays off).
- A wrong latency silently applied to another setup.

## Approaches

- **A. Route the output with `AudioContext.setSinkId` where the browser has it, otherwise through an `<audio>` element fed from a `MediaStreamAudioDestinationNode` with `setSinkId` (chosen).** Works in Chrome/Edge directly and in Firefox via the element, which Firefox supports.
- B. Only `AudioContext.setSinkId`. Rejected: Firefox may not have it, and Firefox is the singer's browser.
- C. Leave output to macOS's sound settings. Rejected: it's what they asked to move into the app.

**Keys for the saved values (my call):** the device's **name** (label, e.g. "Notepad-12FX"), not its id: Firefox's ids can change when site data is cleared, names stay. Two identical devices would share values, which is acceptable.

## Left to the builder

- Where the per-device values live in prefs (e.g. `gates: Record<micName, number>`, `latencies: Record<"mic|output", number>`), keeping old saved prefs loadable.
- The exact wording of the "not calibrated for this device yet" note.
- The extra latency of the element route is covered by Calibrate for that pair; nothing more is needed.
