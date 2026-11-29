// Bilan de fin d'exercice : score global, où ça casse (sens, registre, intervalle, tonalité), tendance de justesse.
import type { Exercise } from "./exercises";
import { scoreOf, type Grade } from "./grading";

export interface GradedNote {
  rep: number;
  idx: number;
  target: number;
  grade: Grade;
  /** +1 montée, -1 descente, 0 note répétée ou première note. */
  dir: number;
  /** Écart en demi-tons avec la note précédente du motif (0 pour la première). */
  step: number;
  /** Libellé de la transition, ex. "3 → 5". */
  transition: string | null;
}

export interface Group {
  label: string;
  score: number;
  count: number;
}

export interface Report {
  score: number | null;
  good: number;
  counted: number;
  missed: number;
  octaveErrors: number;
  /** Écart médian en cents sur les notes entendues (négatif = trop bas). */
  biasCents: number | null;
  direction: { up: Group | null; down: Group | null };
  register: Group[];
  worstTransitions: Group[];
  worstKeys: { rep: number; root: number; score: number }[];
  worstNotes: Group[];
  headline: string;
  tips: string[];
}

const MIN_GROUP = 3;

const ZONE_ARTICLE: Record<string, string> = { Grave: "le grave", Médium: "le médium", Aigu: "l’aigu" };
const ZONE_ARTICLE_OK: Record<string, string> = { Grave: "dans le grave", Médium: "dans le médium", Aigu: "dans l’aigu" };

const INTERVALS: Record<number, string> = {
  1: "demi-ton",
  2: "ton",
  3: "tierce mineure",
  4: "tierce majeure",
  5: "quarte",
  6: "triton",
  7: "quinte",
  8: "sixte mineure",
  9: "sixte majeure",
  10: "septième mineure",
  11: "septième majeure",
  12: "octave",
};

export function intervalName(semis: number): string {
  const a = Math.abs(semis);
  return INTERVALS[a] ?? `${a} demi-tons`;
}

/** Accord en genre et en nombre : "ton descendant", "quinte montante", "13 demi-tons montants". */
function direction(step: number): string {
  const a = Math.abs(step);
  const base = step > 0 ? "montant" : "descendant";
  if (!INTERVALS[a]) return base + "s";
  return [1, 2, 6].includes(a) ? base : base + "e";
}

export function collectNotes(ex: Exercise, roots: number[], grades: Record<number, (Grade | undefined)[]>): GradedNote[] {
  const out: GradedNote[] = [];
  for (const [repStr, arr] of Object.entries(grades)) {
    const rep = Number(repStr);
    const root = roots[rep];
    if (root === undefined) continue;
    arr.forEach((grade, idx) => {
      if (!grade) return;
      const note = ex.notes[idx];
      if (!note) return;
      const prev = idx > 0 ? ex.notes[idx - 1] : null;
      const step = prev ? note.s - prev.s : 0;
      out.push({
        rep,
        idx,
        target: root + note.s,
        grade,
        dir: Math.sign(step),
        step,
        transition: prev ? `${prev.deg} → ${note.deg}` : null,
      });
    });
  }
  return out;
}

function group(label: string, notes: GradedNote[]): Group | null {
  const heard = notes.filter((n) => n.grade.verdict !== "missed");
  if (heard.length < MIN_GROUP) return null;
  return { label, score: scoreOf(heard.map((n) => n.grade))!, count: heard.length };
}

export function buildReport(
  ex: Exercise,
  roots: number[],
  grades: Record<number, (Grade | undefined)[]>,
  name: (midi: number) => string,
): Report {
  const all = collectNotes(ex, roots, grades);
  const heard = all.filter((n) => n.grade.verdict !== "missed");
  const score = scoreOf(all.map((n) => n.grade));
  const good = heard.filter((n) => n.grade.verdict === "good").length;
  const missed = all.length - heard.length;
  const octaveErrors = heard.filter((n) => n.grade.verdict === "octave").length;

  const cents = heard.filter((n) => n.grade.verdict !== "octave").map((n) => n.grade.cents).sort((a, b) => a - b);
  const biasCents = cents.length >= MIN_GROUP ? cents[Math.floor(cents.length / 2)] : null;

  // Sens : chaque note jugée selon qu'on y arrive en montant ou en descendant.
  const up = group("En montée", all.filter((n) => n.dir > 0));
  const down = group("En descente", all.filter((n) => n.dir < 0));

  // Registre : notes visées coupées en trois zones égales.
  const register: Group[] = [];
  if (heard.length) {
    const lo = Math.min(...heard.map((n) => n.target));
    const hi = Math.max(...heard.map((n) => n.target));
    const span = hi - lo;
    if (span >= 5) {
      const cut1 = lo + Math.round(span / 3);
      const cut2 = lo + Math.round((2 * span) / 3);
      const zones: [string, number, number][] = [
        ["Grave", lo, cut1 - 1],
        ["Médium", cut1, cut2 - 1],
        ["Aigu", cut2, hi],
      ];
      for (const [label, a, b] of zones) {
        const g = group(`${label} (${name(a)}–${name(b)})`, all.filter((n) => n.target >= a && n.target <= b));
        if (g) register.push(g);
      }
    }
  }

  // Transitions du motif, la plus ratée d'abord.
  const byTransition = new Map<string, GradedNote[]>();
  for (const n of all) {
    if (!n.transition) continue;
    const key = `${n.transition}|${n.step}`;
    byTransition.set(key, [...(byTransition.get(key) ?? []), n]);
  }
  const transitions: Group[] = [];
  for (const [key, notes] of byTransition) {
    const [label, stepStr] = key.split("|");
    const step = Number(stepStr);
    const kind = step === 0 ? "note répétée" : `${intervalName(step)} ${direction(step)}`;
    const g = group(`${label} (${kind})`, notes);
    if (g) transitions.push(g);
  }
  const worstTransitions = transitions.filter((g) => g.score < 70).sort((a, b) => a.score - b.score).slice(0, 3);

  // Tonalités.
  const worstKeys = roots
    .map((root, rep) => ({ rep, root, score: scoreOf(grades[rep] ?? []) }))
    .filter((k): k is { rep: number; root: number; score: number } => k.score !== null && k.score < 70)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3);

  // Notes absolues les plus ratées.
  const byNote = new Map<number, GradedNote[]>();
  for (const n of all) byNote.set(n.target, [...(byNote.get(n.target) ?? []), n]);
  const notes: Group[] = [];
  for (const [midi, ns] of byNote) {
    const g = group(name(midi), ns);
    if (g) notes.push(g);
  }
  const worstNotes = notes.filter((g) => g.score < 60).sort((a, b) => a.score - b.score).slice(0, 3);

  // ---------- Synthèse ----------
  const tips: string[] = [];
  const gaps: { gap: number; text: string }[] = [];
  if (up && down && Math.abs(up.score - down.score) >= 15) {
    const [bad, ok] = up.score < down.score ? [up, down] : [down, up];
    gaps.push({
      gap: ok.score - bad.score,
      text: `La difficulté est ${bad === up ? "dans la montée" : "dans la descente"} : ${bad.score} % contre ${ok.score} % ${bad === up ? "en descente" : "en montée"}.`,
    });
  }
  if (register.length >= 2) {
    const sorted = [...register].sort((a, b) => a.score - b.score);
    const bad = sorted[0];
    const ok = sorted[sorted.length - 1];
    if (ok.score - bad.score >= 15) {
      gaps.push({
        gap: ok.score - bad.score,
        text: `Ça décroche dans ${ZONE_ARTICLE[bad.label.split(" ")[0]]} ${bad.label.slice(bad.label.indexOf("("))} : ${bad.score} % contre ${ok.score} % ${ZONE_ARTICLE_OK[ok.label.split(" ")[0]]}.`,
      });
    }
  }
  if (worstTransitions[0] && score !== null && score - worstTransitions[0].score >= 20) {
    gaps.push({
      gap: (score - worstTransitions[0].score) * 0.6,
      text: `Le passage le plus fragile est ${worstTransitions[0].label} : ${worstTransitions[0].score} % de réussite.`,
    });
  }
  gaps.sort((a, b) => b.gap - a.gap);

  let headline: string;
  if (score === null) headline = "Pas assez de notes entendues pour faire un bilan.";
  else if (score >= 90) headline = gaps[0] ? `Excellent. Seul point faible : ${lower(gaps[0].text)}` : "Excellent, justesse solide sur tout l’exercice.";
  else if (score >= 70) headline = gaps[0] ? `Bon travail. ${gaps[0].text}` : "Bon travail, sans faiblesse marquée : c’est la régularité qui fera la différence.";
  else if (score >= 50) headline = gaps[0] ? `En progrès. ${gaps[0].text}` : "En progrès, les erreurs sont réparties sur tout l’exercice.";
  else headline = gaps[0] ? `Exercice difficile pour l’instant. ${gaps[0].text}` : "Exercice difficile pour l’instant : essayez à vitesse réduite.";

  for (const g of gaps.slice(1)) tips.push(g.text);
  if (biasCents !== null && Math.abs(biasCents) >= 15) {
    tips.push(
      `Tendance à chanter ${biasCents < 0 ? "trop bas" : "trop haut"} (${biasCents > 0 ? "+" : ""}${biasCents} cents en moyenne) : ${
        biasCents < 0 ? "visez le haut de la note, surtout en fin de phrase" : "relâchez, laissez la note se poser"
      }.`,
    );
  }
  if (octaveErrors >= 2) tips.push(`${octaveErrors} notes chantées à la mauvaise octave : vérifiez le registre de départ.`);
  if (all.length && missed / all.length >= 0.2) {
    tips.push(`${missed} notes non entendues : chantez plus fort ou vérifiez le retard de la voix.`);
  }
  if (score !== null && score < 60 && !tips.some((t) => t.includes("vitesse"))) {
    tips.push("Passez à 0,75× ou 0,5× pour fixer les intervalles, puis remontez.");
  }

  return {
    score,
    good,
    counted: heard.length,
    missed,
    octaveErrors,
    biasCents,
    direction: { up, down },
    register,
    worstTransitions,
    worstKeys,
    worstNotes,
    headline,
    tips: tips.slice(0, 4),
  };
}

function lower(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

// ---------- Historique par exercice ----------

export interface HistoryEntry {
  date: string;
  score: number;
  notes: number;
  speed: number;
}

const HISTORY_KEY = "octavia.history.v1";

export function loadHistory(exerciseId: string): HistoryEntry[] {
  try {
    const all = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "{}") as Record<string, HistoryEntry[]>;
    return all[exerciseId] ?? [];
  } catch {
    return [];
  }
}

export function saveHistory(exerciseId: string, entry: HistoryEntry): void {
  try {
    const all = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "{}") as Record<string, HistoryEntry[]>;
    all[exerciseId] = [...(all[exerciseId] ?? []), entry].slice(-30);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
  } catch {
    /* stockage indisponible */
  }
}
