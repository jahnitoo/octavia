// Piano-roll de la répétition en cours : notes cibles en pastilles (couleur du verdict une fois jugées),
// voix tracée en courbe par-dessus, tête de lecture sur la note jouée.
import type { PatternNote } from "../lib/exercises";
import type { Grade } from "../lib/grading";

export interface TracePoint {
  /** Position en temps (noires depuis le début du motif). */
  beat: number;
  /** Hauteur chantée, MIDI fractionnaire. */
  midi: number;
  /** Note du motif pendant laquelle le point a été capté (coupe la courbe entre deux notes). */
  idx: number;
}

interface Props {
  notes: PatternNote[];
  articulation: number;
  root: number;
  /** Note jouée en ce moment (affichage), null hors note. */
  current: number | null;
  grades: (Grade | undefined)[];
  trace: TracePoint[];
  name: (midi: number) => string;
  describe: (g: Grade, target: number) => string;
  phase: string;
  phaseClass: string;
  /** Prise en cours d'enregistrement. */
  recording?: boolean;
}

const W = 384;
const H = 196;
const LEFT = 30;
const RIGHT = 6;
const PAD = 12;

const VERDICT: Record<string, { fill: string; stroke: string }> = {
  good: { fill: "rgba(61,220,132,0.28)", stroke: "#3ddc84" },
  near: { fill: "rgba(255,209,102,0.25)", stroke: "#ffd166" },
  off: { fill: "rgba(255,93,93,0.25)", stroke: "#ff5d5d" },
  octave: { fill: "rgba(255,93,93,0.25)", stroke: "#ff5d5d" },
  missed: { fill: "rgba(125,140,160,0.12)", stroke: "#4a5a70" },
};

export function PianoRoll({ notes, articulation, root, current, grades, trace, name, describe, phase, phaseClass, recording }: Props) {
  // Axe du temps : début de chaque note en noires.
  const starts: number[] = [];
  let total = 0;
  for (const n of notes) {
    starts.push(total);
    total += n.d;
  }
  const span = Math.max(total, 1);
  const x = (beat: number) => LEFT + (beat / span) * (W - LEFT - RIGHT);

  // Axe des hauteurs, en demi-tons depuis la tonique, avec une marge.
  const semis = notes.map((n) => n.s);
  const lo = Math.min(...semis) - 2;
  const hi = Math.max(...semis) + 2;
  const y = (s: number) => PAD + ((hi - s) / (hi - lo)) * (H - 2 * PAD);
  const lines = [...new Set(semis)].sort((a, b) => b - a);

  // Courbe de voix : un segment par note, coupé entre deux notes.
  let path = "";
  let prevIdx = -1;
  let last: TracePoint | null = null;
  for (const p of trace) {
    const s = Math.max(lo - 1, Math.min(hi + 1, p.midi - root));
    path += `${p.idx === prevIdx ? "L" : "M"}${x(p.beat).toFixed(1)} ${y(s).toFixed(1)} `;
    prevIdx = p.idx;
    last = p;
  }

  return (
    <div className="roll">
      <span className={"roll-phase " + phaseClass}>{phase}</span>
      {recording && <span className="roll-rec">● REC</span>}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Piano-roll : notes cibles et courbe de la voix">
        {lines.map((s) => (
          <g key={s}>
            <line x1={LEFT - 2} y1={y(s)} x2={W} y2={y(s)} className="roll-line" />
            <text x={2} y={y(s) + 3} className="roll-label">
              {name(root + s)}
            </text>
          </g>
        ))}
        {notes.map((n, i) => {
          const g = grades[i];
          const state = g ? VERDICT[g.verdict] : null;
          const cls = g ? "" : i === current ? "now" : current !== null && i < current ? "done" : "next";
          return (
            <rect
              key={i}
              x={x(starts[i])}
              y={y(n.s) - 4.5}
              width={Math.max(6, x(starts[i] + n.d * articulation) - x(starts[i]))}
              height={9}
              rx={4.5}
              className={"roll-bar " + cls}
              style={state ? { fill: state.fill, stroke: state.stroke } : undefined}
            >
              {g && <title>{describe(g, root + n.s)}</title>}
            </rect>
          );
        })}
        {path && <path d={path} className="roll-voice" />}
        {current !== null && (
          <line x1={x(starts[current])} y1={4} x2={x(starts[current])} y2={H - 4} className="roll-head" />
        )}
        {last && <circle cx={x(last.beat)} cy={y(Math.max(lo - 1, Math.min(hi + 1, last.midi - root)))} r={4} className="roll-dot" />}
      </svg>
    </div>
  );
}
