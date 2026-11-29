// Noms de notes, notations et conversions MIDI <-> fréquence.

export type Notation = "en" | "fr" | "fr3";
export type Accidental = "auto" | "sharp" | "flat";

const SHARP_EN = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT_EN = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const SHARP_FR = ["Do", "Do♯", "Ré", "Ré♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const FLAT_FR = ["Do", "Ré♭", "Ré", "Mi♭", "Mi", "Fa", "Sol♭", "Sol", "La♭", "La", "Si♭", "Si"];

/** Classes de hauteur des tonalités qui s'écrivent avec des bémols (Ré♭, Mi♭, La♭, Si♭). */
const FLAT_KEYS = new Set([1, 3, 8, 10]);

export const NOTATIONS: { id: Notation; label: string; example: string }[] = [
  { id: "en", label: "International", example: "C4 = do central" },
  { id: "fr", label: "Solfège", example: "Do4 = do central" },
  { id: "fr3", label: "Solfège français", example: "Do3 = do central" },
];

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function octaveOf(midi: number, notation: Notation = "en"): number {
  const octave = Math.floor(midi / 12) - 1;
  return notation === "fr3" ? octave - 1 : octave;
}

function usesFlats(accidental: Accidental, root?: number): boolean {
  if (accidental === "flat") return true;
  if (accidental === "sharp") return false;
  return root !== undefined && FLAT_KEYS.has(pitchClass(root));
}

/** Nom sans octave ("Sol♯", "A♭"). `root` sert à choisir dièse ou bémol en mode auto. */
export function pitchName(
  midi: number,
  notation: Notation = "en",
  accidental: Accidental = "auto",
  root: number = midi,
): string {
  const flats = usesFlats(accidental, root);
  const table = notation === "en" ? (flats ? FLAT_EN : SHARP_EN) : flats ? FLAT_FR : SHARP_FR;
  return table[pitchClass(midi)];
}

/** Nom complet avec octave ("Sol2", "C4"). */
export function noteName(
  midi: number,
  notation: Notation = "en",
  accidental: Accidental = "auto",
  root: number = midi,
): string {
  return pitchName(midi, notation, accidental, root) + octaveOf(midi, notation);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function isBlack(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(pitchClass(midi));
}
