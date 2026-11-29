// Évaluation de la justesse note par note.

export type Verdict = "good" | "near" | "off" | "octave" | "missed";

export interface Grade {
  verdict: Verdict;
  /** Écart en cents (après correction d'octave pour "octave"). */
  cents: number;
  /** Hauteur chantée médiane (MIDI fractionnaire). */
  sung: number | null;
  /** -1 trop bas, 0 juste, 1 trop haut. */
  dir: number;
}

export type Strictness = "souple" | "normal" | "strict";

export interface Tolerance {
  /** Écart max en cents pour "juste". */
  good: number;
  /** Écart max en cents pour "presque". Reste sous 100 (un demi-ton) pour qu'une mauvaise note reste fausse. */
  near: number;
}

export const TOLERANCES: Record<Strictness, Tolerance> = {
  souple: { good: 50, near: 80 },
  normal: { good: 35, near: 65 },
  strict: { good: 20, near: 45 },
};

export const STRICTNESS_LABELS: [Strictness, string][] = [
  ["souple", "Souple"],
  ["normal", "Normal"],
  ["strict", "Strict"],
];

/**
 * `samples` = hauteurs MIDI captées pendant la note. On ignore le premier tiers
 * (attaque, glissando d'approche) et on prend la médiane du reste.
 */
export function gradeNote(samples: number[], target: number, tol: Tolerance = TOLERANCES.souple): Grade {
  const tail = samples.slice(Math.floor(samples.length * 0.35));
  if (tail.length < 2) return { verdict: "missed", cents: 0, sung: null, dir: 0 };

  const sorted = [...tail].sort((a, b) => a - b);
  const sung = sorted[Math.floor(sorted.length / 2)];
  const cents = Math.round((sung - target) * 100);
  const abs = Math.abs(cents);
  const dir = abs <= tol.good ? 0 : Math.sign(cents);

  if (abs <= tol.good) return { verdict: "good", cents, sung, dir: 0 };
  if (abs <= tol.near) return { verdict: "near", cents, sung, dir };
  for (const octave of [12, -12, 24, -24]) {
    const c = Math.round((sung - target - octave) * 100);
    if (Math.abs(c) <= tol.near) return { verdict: "octave", cents: c, sung, dir: octave > 0 ? 1 : -1 };
  }
  return { verdict: "off", cents, sung, dir };
}

/** Score en % : juste = 1, presque = 0.5, le reste 0. Les notes non entendues ne comptent pas. */
export function scoreOf(grades: (Grade | undefined)[]): number | null {
  const counted = grades.filter((g): g is Grade => !!g && g.verdict !== "missed");
  if (!counted.length) return null;
  const pts = counted.reduce((sum, g) => sum + (g.verdict === "good" ? 1 : g.verdict === "near" ? 0.5 : 0), 0);
  return Math.round((pts / counted.length) * 100);
}
