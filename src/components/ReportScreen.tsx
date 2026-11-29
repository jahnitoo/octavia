import { useState } from "react";
import type { Group, HistoryEntry, Report } from "../lib/report";

interface Props {
  exerciseName: string;
  report: Report;
  /** Séances précédentes de cet exercice (sans celle-ci). */
  history: HistoryEntry[];
  keyName: (midi: number) => string;
  onDrillKey: (rep: number) => void;
  onRestart: () => void;
  onClose: () => void;
  takeUrl: string | null;
  takeName: string;
  replaying: boolean;
  onReplay: () => void;
}

function tone(score: number): string {
  return score >= 80 ? "good" : score >= 50 ? "mid" : "bad";
}

function Bar({ g }: { g: Group }) {
  return (
    <div className="rbar">
      <span className="rbar-label">{g.label}</span>
      <span className="rbar-track">
        <span className={"rbar-fill " + tone(g.score)} style={{ width: `${g.score}%` }} />
      </span>
      <span className="rbar-val">{g.score} %</span>
    </div>
  );
}

/**
 * Bilan pensé pour tenir sur un écran de téléphone : score, une phrase sur la difficulté principale,
 * deux conseils au plus, les tonalités à reprendre. Le détail chiffré est replié.
 */
export function ReportScreen({
  exerciseName,
  report,
  history,
  keyName,
  onDrillKey,
  onRestart,
  onClose,
  takeUrl,
  takeName,
  replaying,
  onReplay,
}: Props) {
  const [detail, setDetail] = useState(false);
  const prev = history[history.length - 1];
  const delta = prev && report.score !== null ? report.score - prev.score : null;
  const bars = [
    report.direction.up,
    report.direction.down,
    ...report.register,
    ...report.worstTransitions,
    ...report.worstNotes,
  ].filter((g): g is Group => !!g);

  return (
    <div className="test-screen report" role="dialog" aria-modal="true" aria-label="Bilan de l’exercice">
      <header className="test-head">
        <h2>Bilan</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="report-body">
        <div className="report-score">
          <span className={"report-big " + (report.score === null ? "" : tone(report.score))}>
            {report.score ?? "–"}
            <small> %</small>
          </span>
          <div className="report-score-meta">
            <strong>{exerciseName}</strong>
            <span className="muted small">
              {report.good} justes sur {report.counted}
              {delta !== null && delta !== 0 && (
                <b className={delta > 0 ? "up" : "down"}>
                  {" · "}
                  {delta > 0 ? "▲ +" : "▼ "}
                  {delta} vs dernière
                </b>
              )}
            </span>
          </div>
        </div>

        <p className="report-headline">{report.headline}</p>

        {report.tips.length > 0 && (
          <ul className="report-tips">
            {report.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}

        {report.worstKeys.length > 0 && (
          <div className="report-keys">
            <span className="muted small">Reprendre :</span>
            {report.worstKeys.map((k) => (
              <button
                key={k.rep}
                type="button"
                className="chip-btn small-chip"
                onClick={() => onDrillKey(k.rep)}
                title="Boucler sur cette tonalité"
              >
                {keyName(k.root)} · {k.score} %
              </button>
            ))}
          </div>
        )}

        {takeUrl && (
          <div className="report-take">
            <button type="button" className={"pill voice" + (replaying ? " on" : "")} onClick={onReplay}>
              {replaying ? "Arrêter l’écoute" : "▶ Réécouter la prise"}
            </button>
            <a className="pill" href={takeUrl} download={takeName}>
              Télécharger
            </a>
          </div>
        )}

        <div className="report-actions">
          <button type="button" className="chip-btn on" onClick={onRestart}>
            Recommencer
          </button>
          <button type="button" className="chip-btn" onClick={onClose}>
            Fermer
          </button>
          {bars.length > 0 && (
            <button type="button" className="chip-btn detail-toggle" onClick={() => setDetail((d) => !d)} aria-expanded={detail}>
              {detail ? "Masquer le détail" : "Voir le détail"}
            </button>
          )}
        </div>

        {detail && (
          <div className="report-detail">
            {bars.map((g) => (
              <Bar key={g.label} g={g} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
