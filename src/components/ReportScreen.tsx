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
}

function Bar({ g }: { g: Group }) {
  const tone = g.score >= 80 ? "good" : g.score >= 50 ? "mid" : "bad";
  return (
    <div className="rbar">
      <span className="rbar-label">{g.label}</span>
      <span className="rbar-track">
        <span className={"rbar-fill " + tone} style={{ width: `${g.score}%` }} />
      </span>
      <span className="rbar-val">{g.score} %</span>
    </div>
  );
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

export function ReportScreen({ exerciseName, report, history, keyName, onDrillKey, onRestart, onClose }: Props) {
  const prev = history[history.length - 1];
  const best = history.length ? Math.max(...history.map((h) => h.score)) : null;
  const delta = prev && report.score !== null ? report.score - prev.score : null;
  const tone = report.score === null ? "" : report.score >= 80 ? "good" : report.score >= 50 ? "mid" : "bad";
  const dirGroups = [report.direction.up, report.direction.down].filter((g): g is Group => !!g);

  return (
    <div className="test-screen report" role="dialog" aria-modal="true" aria-label="Bilan de l’exercice">
      <header className="test-head">
        <h2>Bilan · {exerciseName}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="report-body">
        <section className="report-score">
          <span className={"report-big " + tone}>
            {report.score ?? "–"}
            <small> %</small>
          </span>
          <div className="report-score-meta">
            <span>
              {report.good} notes justes sur {report.counted}
              {report.missed > 0 && `, ${report.missed} non entendues`}
            </span>
            {prev && (
              <span className="muted small">
                Dernière séance ({shortDate(prev.date)}) : {prev.score} %
                {delta !== null && delta !== 0 && (
                  <strong className={delta > 0 ? "up" : "down"}>
                    {" "}
                    {delta > 0 ? "▲ +" : "▼ "}
                    {delta}
                  </strong>
                )}
                {best !== null && ` · record ${best} %`}
              </span>
            )}
            {!prev && <span className="muted small">Première séance enregistrée sur cet exercice.</span>}
          </div>
        </section>

        <p className="report-headline">{report.headline}</p>

        {report.tips.length > 0 && (
          <section>
            <h3 className="eyebrow">À travailler</h3>
            <ul className="report-tips">
              {report.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        )}

        {(dirGroups.length > 0 || report.register.length > 0) && (
          <section className="report-grid">
            {dirGroups.length > 0 && (
              <div>
                <h3 className="eyebrow">Sens</h3>
                {dirGroups.map((g) => (
                  <Bar key={g.label} g={g} />
                ))}
              </div>
            )}
            {report.register.length > 0 && (
              <div>
                <h3 className="eyebrow">Registre</h3>
                {report.register.map((g) => (
                  <Bar key={g.label} g={g} />
                ))}
              </div>
            )}
          </section>
        )}

        {report.worstTransitions.length > 0 && (
          <section>
            <h3 className="eyebrow">Passages fragiles</h3>
            {report.worstTransitions.map((g) => (
              <Bar key={g.label} g={g} />
            ))}
          </section>
        )}

        {report.worstNotes.length > 0 && (
          <section>
            <h3 className="eyebrow">Notes les plus ratées</h3>
            {report.worstNotes.map((g) => (
              <Bar key={g.label} g={g} />
            ))}
          </section>
        )}

        {report.worstKeys.length > 0 && (
          <section>
            <h3 className="eyebrow">Tonalités à reprendre</h3>
            <div className="report-keys">
              {report.worstKeys.map((k) => (
                <button key={k.rep} type="button" className="chip-btn" onClick={() => onDrillKey(k.rep)}>
                  {keyName(k.root)} · {k.score} %
                </button>
              ))}
            </div>
            <span className="muted small">Un clic : l’exercice reste sur cette tonalité pour la travailler.</span>
          </section>
        )}

        <div className="report-actions">
          <button type="button" className="chip-btn on" onClick={onRestart}>
            Recommencer l’exercice
          </button>
          <button type="button" className="chip-btn" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
