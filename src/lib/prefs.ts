// Préférences utilisateur persistées dans localStorage.
import type { Timbre } from "../audio/synth";
import type { Direction, Mode } from "./exercises";
import type { Strictness } from "./grading";
import type { Accidental, Notation } from "./notes";

export interface Prefs {
  exerciseId: string;
  voiceId: string;
  start: number;
  top: number;
  direction: Direction;
  bpm: number;
  speed: number;
  introChord: boolean;
  loop: boolean;
  notation: Notation;
  accidental: Accidental;
  timbre: Timbre;
  volume: number;
  customPattern: string;
  customMode: Mode;
  /** "headphones" = aucun traitement micro ; "speakers" = annulation d'écho du navigateur. */
  micMode: "headphones" | "speakers";
  /** Tolérance de justesse. */
  strictness: Strictness;
  /** Décalage entre la note jouée et la voix captée (casque, réaction, micro), en ms. */
  latencyMs: number;
  /** Synchro image / son (voir PlayerSettings.avOffsetMs). */
  avOffsetMs: number;
  /** Retour de sa voix dans le casque (mode casque uniquement). */
  monitor: boolean;
  monitorVolume: number;
  /** Empêcher la mise en veille de l'écran pendant une séance. */
  keepAwake: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  exerciseId: "five-major",
  voiceId: "tenor",
  start: 48,
  top: 69,
  direction: "updown",
  bpm: 96,
  speed: 1,
  introChord: true,
  loop: false,
  notation: "en",
  accidental: "auto",
  timbre: "piano",
  volume: 0.8,
  customPattern: "1 3 5 8 5 3 1:3",
  customMode: "major",
  micMode: "headphones",
  strictness: "souple",
  latencyMs: 120,
  avOffsetMs: 0,
  monitor: false,
  monitorVolume: 0.6,
  keepAwake: true,
};

// Clé historique (nom de code Octavia) gardée telle quelle : la changer effacerait les réglages enregistrés.
export const PREFS_KEY = "octavia.prefs.v1";

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p: Prefs = { ...DEFAULT_PREFS, ...JSON.parse(raw) };
      // Anciennes versions : vitesse jusqu'à 2x, désormais plafonnée à 1x.
      p.speed = Math.min(1, p.speed);
      return p;
    }
  } catch {
    /* stockage indisponible */
  }
  return DEFAULT_PREFS;
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible */
  }
}
