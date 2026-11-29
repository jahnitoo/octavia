// Bibliothèque d'exercices, parseur de motifs en degrés, tessitures et parcours de tonalités.

export type Mode = "major" | "minor";
export type Direction = "up" | "down" | "updown";

export interface PatternNote {
  /** Écart en demi-tons par rapport à la tonique. */
  s: number;
  /** Durée en temps (noires). */
  d: number;
  /** Degré affiché ("1", "♭3", "♯4"). */
  deg: string;
}

export interface Exercise {
  id: string;
  name: string;
  family: string;
  description: string;
  mode: Mode;
  /** Part de la durée réellement jouée (1 = legato, 0.4 = staccato). */
  articulation: number;
  bpm: number;
  notes: PatternNote[];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** "3", "b3", "#4", "10"... -> demi-tons depuis la tonique. */
function degreeToSemitones(token: string, mode: Mode): number | null {
  const m = /^([b#♭♯]*)(\d{1,2})$/.exec(token.trim());
  if (!m) return null;
  const degree = parseInt(m[2], 10);
  if (degree < 1 || degree > 15) return null;
  const scale = mode === "major" ? MAJOR : MINOR;
  const octave = Math.floor((degree - 1) / 7);
  let semis = scale[(degree - 1) % 7] + 12 * octave;
  for (const c of m[1]) semis += c === "#" || c === "♯" ? 1 : -1;
  return semis;
}

/**
 * Parse un motif type "1 2 3 4 5 4 3 2 1:3".
 * ":n" = durée en croches (défaut 1, la dernière note vaut 3).
 */
export function parsePattern(text: string, mode: Mode): { notes: PatternNote[]; error?: string } {
  const tokens = text.split(/[\s,–-]+/).filter(Boolean);
  if (!tokens.length) return { notes: [], error: "Saisissez au moins un degré, par ex. 1 3 5 3 1." };

  const notes: PatternNote[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const [deg, dur] = tokens[i].split(":");
    const s = degreeToSemitones(deg, mode);
    if (s === null) {
      return {
        notes: [],
        error: `« ${tokens[i]} » n'est pas un degré valide (1 à 15, avec b ou # en option).`,
      };
    }
    const eighths = dur ? parseFloat(dur) : i === tokens.length - 1 ? 3 : 1;
    if (!(eighths > 0) || eighths > 16) return { notes: [], error: `Durée invalide dans « ${tokens[i]} ».` };
    notes.push({ s, d: eighths / 2, deg: deg.replace("b", "♭").replace("#", "♯") });
  }
  return { notes };
}

function exercise(
  id: string,
  name: string,
  family: string,
  pattern: string,
  description: string,
  opts: { mode?: Mode; articulation?: number; bpm?: number } = {},
): Exercise {
  const mode = opts.mode ?? "major";
  return {
    id,
    name,
    family,
    description,
    mode,
    articulation: opts.articulation ?? 0.92,
    bpm: opts.bpm ?? 96,
    notes: parsePattern(pattern, mode).notes,
  };
}

export const EXERCISES: Exercise[] = [
  exercise("five-major", "Gamme de 5 notes", "Gammes", "1 2 3 4 5 4 3 2 1:3",
    "Le grand classique de l’échauffement : monter jusqu’à la quinte et redescendre."),
  exercise("octave-major", "Gamme majeure complète", "Gammes", "1 2 3 4 5 6 7 8 7 6 5 4 3 2 1:3",
    "Une octave entière, montante puis descendante.", { bpm: 108 }),
  exercise("five-minor", "Gamme mineure de 5 notes", "Gammes", "1 2 3 4 5 4 3 2 1:3",
    "Même parcours en mineur naturel, pour travailler la tierce mineure.", { mode: "minor" }),
  exercise("octave-minor", "Gamme mineure complète", "Gammes", "1 2 3 4 5 6 7 8 7 6 5 4 3 2 1:3",
    "Mineur naturel sur une octave.", { mode: "minor", bpm: 108 }),
  exercise("chromatic", "Chromatique 1 → 5", "Gammes", "1 #1 2 #2 3 4 #4 5 #4 4 3 #2 2 #1 1:3",
    "Tous les demi-tons jusqu’à la quinte : justesse fine.", { bpm: 88 }),
  exercise("triad", "Arpège 1-3-5-3-1", "Arpèges", "1:2 3:2 5:2 3:2 1:4",
    "Accord parfait majeur, sauts de tierce.", { bpm: 92 }),
  exercise("arp-octave", "Arpège 1-3-5-8-5-3-1", "Arpèges", "1 3 5 8:2 5 3 1:3",
    "Arpège sur l’octave, idéal sur « a » ou « o »."),
  exercise("arp-ninth", "Arpège de neuvième", "Arpèges", "1 3 5 8 10 9 7 5 4 2 1:3",
    "Arpège 1-3-5-8-10 puis descente de gamme : l’exercice « Rossini ».", { bpm: 104 }),
  exercise("octave-jump", "Saut d’octave 1-8-1", "Intervalles", "1:2 8:4 1:4",
    "Saut d’octave tenu : connexion entre registres.", { bpm: 80 }),
  exercise("fifth-down", "Descente 5-4-3-2-1", "Intervalles", "5:2 4 3 2 1:4",
    "Partir de la quinte et descendre en douceur, voix de tête vers voix de poitrine.", { bpm: 84 }),
  exercise("staccato", "Staccato 1-3-5-8-5-3-1", "Agilité", "1 3 5 8 5 3 1:2",
    "Notes piquées et détachées, appui du diaphragme.", { articulation: 0.4, bpm: 112 }),
  exercise("agility", "Vocalise rapide 1-2-3-2-1-2-3-4-5…", "Agilité", "1 2 3 2 1 2 3 4 5 4 3 2 1:3",
    "Vocalise en croches pour l’agilité.", { bpm: 120 }),
];

export const FAMILIES = ["Gammes", "Arpèges", "Intervalles", "Agilité", "Personnalisé"];

export function exerciseRange(ex: Exercise): { min: number; max: number } {
  const semis = ex.notes.map((n) => n.s);
  return { min: Math.min(...semis), max: Math.max(...semis) };
}

export interface Voice {
  id: string;
  name: string;
  low: number;
  high: number;
}

export const VOICES: Voice[] = [
  { id: "bass", name: "Basse", low: 40, high: 62 },
  { id: "baritone", name: "Baryton", low: 43, high: 65 },
  { id: "tenor", name: "Ténor", low: 48, high: 69 },
  { id: "alto", name: "Alto", low: 53, high: 74 },
  { id: "mezzo", name: "Mezzo-soprano", low: 57, high: 77 },
  { id: "soprano", name: "Soprano", low: 60, high: 81 },
];

/** Liste des toniques successives, un demi-ton par répétition, sans dépasser `top`. */
export function buildRoots(start: number, top: number, ex: Exercise, direction: Direction): number[] {
  const { max } = exerciseRange(ex);
  const last = Math.max(start, top - max);
  const up: number[] = [];
  for (let r = start; r <= last; r++) up.push(r);
  if (direction === "up") return up;
  if (direction === "down") return [...up].reverse();
  return [...up, ...up.slice(0, -1).reverse()];
}

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function speedLabel(speed: number): string {
  return speed === 1 ? "Normale" : `${speed.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}×`;
}
