/**
 * The singer's own voice, measured by the setup wizard, and the voice choice every page's menu
 * offers: one of the fixed types, or "mine" (the measured range, a margin in from each end).
 */
import { VOICES, type VoiceType } from "./exercises";
import { midiName } from "./pitch";

export type VoiceChoice = VoiceType | "mine";

/** The full range as sung in the wizard (MIDI, whole semitones). */
export interface VoiceProfile {
  sungLow: number;
  sungHigh: number;
  /** When it was measured (ISO). */
  at: string;
}

/** Exercises keep this many semitones in from each sung extreme. */
export const MARGIN = 2;
/** The smallest usable range after the margin: every exercise has room in an octave. */
export const MIN_SPAN = 12;

export interface VoiceRange {
  low: number;
  high: number;
  label: string;
  /** How far past the range an exercise may go at no cost. */
  spill: number;
  /** The fixed type whose clef (and feel) suits this range. */
  clef: VoiceType;
}

const KEY = "ptchmtch.voice";
const EVENT = "ptchmtch:voice";
const FALLBACK: VoiceType = "alto";

export function loadProfile(): VoiceProfile | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "null");
    if (p && Number.isInteger(p.sungLow) && Number.isInteger(p.sungHigh) && p.sungHigh > p.sungLow) return p as VoiceProfile;
  } catch {
    /* none (or no storage) */
  }
  return null;
}

/** Stores the profile and tells every page to switch to "My voice". */
export function saveProfile(p: VoiceProfile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* not stored */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: { adopt: true } }));
}

export function onProfileChange(fn: (adopt: boolean) => void): void {
  window.addEventListener(EVENT, (e) => fn(!!(e as CustomEvent<{ adopt?: boolean }>).detail?.adopt));
}

/** The fixed type whose range centre is nearest. */
export function closestType(low: number, high: number): VoiceType {
  const c = (low + high) / 2;
  let best = VOICES[0];
  for (const v of VOICES) if (Math.abs((v.low + v.high) / 2 - c) < Math.abs((best.low + best.high) / 2 - c)) best = v;
  return best.id;
}

export const rangeText = (low: number, high: number) => `${midiName(low)}–${midiName(high)}`;

export function spanOk(p: VoiceProfile): boolean {
  return p.sungHigh - MARGIN - (p.sungLow + MARGIN) >= MIN_SPAN;
}

export function voiceRange(choice: VoiceChoice, profile: VoiceProfile | null = loadProfile()): VoiceRange {
  if (choice !== "mine") {
    const v = VOICES.find((x) => x.id === choice) ?? VOICES.find((x) => x.id === FALLBACK)!;
    return { low: v.low, high: v.high, label: v.label, spill: 2, clef: v.id };
  }
  if (!profile) {
    const v = VOICES.find((x) => x.id === FALLBACK)!;
    return { low: v.low, high: v.high, label: "My voice (not set up)", spill: 2, clef: v.id };
  }
  const low = profile.sungLow + MARGIN;
  const high = profile.sungHigh - MARGIN;
  return { low, high, label: `My voice (${rangeText(low, high)})`, spill: 0, clef: closestType(low, high) };
}

/** Fills a voice menu: "My voice" first (when measured, or chosen), then the fixed types. */
export function fillVoiceSelect(sel: HTMLSelectElement, current: VoiceChoice): void {
  sel.replaceChildren();
  if (loadProfile() || current === "mine") sel.append(new Option(voiceRange("mine").label, "mine"));
  for (const v of VOICES) sel.append(new Option(v.label, v.id));
  sel.value = current;
}
