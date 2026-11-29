import { useEffect, useRef } from "react";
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
  /** Appui sur une touche : démarre le son, renvoie la fonction qui le coupe. */
  onPress: (midi: number) => () => void;
}

export function Piano({ low, high, active, root, sung, span, notation, accidental, onPress }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const spanLow = span?.[0];
  const spanHigh = span?.[1];
  // Clavier plus large que l'écran (téléphone) : on garde la zone de l'exercice visible.
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth || spanLow === undefined || spanHigh === undefined) return;
    const keys = el.querySelectorAll<HTMLElement>(".key.span");
    if (!keys.length) return;
    const first = keys[0].offsetLeft;
    const lastKey = keys[keys.length - 1];
    const center = (first + lastKey.offsetLeft + lastKey.offsetWidth) / 2;
    el.scrollTo({ left: center - el.clientWidth / 2, behavior: "smooth" });
  }, [spanLow, spanHigh]);

  // Une note par doigt / pointeur, relâchée au lever.
  const pressed = useRef(new Map<number, () => void>());
  const keyHandlers = (m: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      pressed.current.get(e.pointerId)?.();
      pressed.current.set(e.pointerId, onPress(m));
    },
    onPointerUp: (e: React.PointerEvent) => release(e.pointerId),
    onPointerCancel: (e: React.PointerEvent) => release(e.pointerId),
    onPointerLeave: (e: React.PointerEvent) => release(e.pointerId),
    // Clavier d'ordinateur (Entrée / Espace sur une touche focalisée) : note brève.
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) window.setTimeout(onPress(m), 600);
    },
  });
  const release = (id: number) => {
    pressed.current.get(id)?.();
    pressed.current.delete(id);
  };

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
    <div className="piano-scroll" ref={scroller}>
      <div className="piano" style={{ minWidth: whites.length * 22 }} role="group" aria-label="Clavier">
        {whites.map((m) => (
          <button
            key={m}
            type="button"
            className={cls(m)}
            style={{ width: `${w}%` }}
            {...keyHandlers(m)}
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
              {...keyHandlers(m + 1)}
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
