import { EXERCISES, buildRoots } from "/home/claude/octavia/src/lib/exercises.ts";
import { buildReport } from "/home/claude/octavia/src/lib/report.ts";
import { noteName } from "/home/claude/octavia/src/lib/notes.ts";
const ex = EXERCISES.find((e) => e.id === "octave-half")!;
const roots = buildRoots(48, 74, ex, "up");
const grades: Record<number, any[]> = {};
roots.forEach((root, rep) => {
  grades[rep] = ex.notes.map((n, i) => {
    const down = i > 0 && n.s < ex.notes[i - 1].s;
    const high = root + n.s >= 72;
    if (down && i % 2 === 0) return { verdict: "off", cents: -70, sung: 0, dir: -1 };
    if (high) return { verdict: "near", cents: -45, sung: 0, dir: -1 };
    return { verdict: "good", cents: -20, sung: 0, dir: 0 };
  });
});
const r = buildReport(ex, roots, grades, (m) => noteName(m));
console.log("score:", r.score, "| headline:", r.headline);
console.log("tips:", r.tips);
console.log("sens:", r.direction, "\nregistre:", r.register.map((g) => `${g.label} ${g.score}%`).join(" · "));
console.log("passages:", r.worstTransitions.map((g) => `${g.label} ${g.score}%`));
console.log("notes:", r.worstNotes.map((g) => `${g.label} ${g.score}%`), "| tonalités:", r.worstKeys.length);
