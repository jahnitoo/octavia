import { isBlack, noteName, pitchClass, type Accidental, type Notation } from "../lib/notes";

interface Props {
  low: number;
  high: number;
  /** Touches allumées (note ou accord en cours). */
  active: Set<number>;
  root: number | null;
  /** Note chantée arrondie, entourée en vert. */
  sung: number | null;
  /** Étendue de l'exercice dans la tonalité courante. */
  span: [number, number] | null;
  notation: Notation;
  accidental: Accidental;
  onKey: (midi: number) => void;
}

export function Piano({ low, high, active, root, sung, span, notation, accidental, onKey }: Props) {
  // Le clavier commence sur un Do et finit sur un Si.
  const first = low - pitchClass(low);
  const last = high + (11 - pitchClass(high));
  const whites: number[] = [];
  for (let m = first; m <= last; m++) if (!isBlack(m)) whites.push(m);
  const w = 100 / whites.length;

  const cls = (m: number) =>
    [
      "key",
      isBlack(m) ? "black" : "white",
      active.has(m) && "on",
      m === root && "root",
      m === sung && "sung",
      span && m >= span[0] && m <= span[1] && "span",
    ]
      .filter(Boolean)
      .join(" ");

  const label = (m: number) => noteName(m, notation, accidental, root ?? m);

  return (
    <div className="piano-scroll">
      <div className="piano" style={{ minWidth: whites.length * 22 }} role="group" aria-label="Clavier">
        {whites.map((m) => (
          <button
            key={m}
            type="button"
            className={cls(m)}
            style={{ width: `${w}%` }}
            onClick={() => onKey(m)}
            aria-label={noteName(m, notation, accidental)}
          >
            {(pitchClass(m) === 0 || m === root || active.has(m)) && <span className="key-label">{label(m)}</span>}
          </button>
        ))}
        {whites.map((m, i) =>
          m + 1 <= last && isBlack(m + 1) ? (
            <button
              key={m + 1}
              type="button"
              className={cls(m + 1)}
              style={{ left: `${(i + 1) * w - w * 0.3}%`, width: `${w * 0.6}%` }}
              onClick={() => onKey(m + 1)}
              aria-label={noteName(m + 1, notation, accidental)}
            >
              {(active.has(m + 1) || m + 1 === root) && <span className="key-label">{label(m + 1)}</span>}
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}
