import { useEffect, useRef, useState } from "react";
import { Metronome } from "../audio/metronome";
import { MAX_EVENTS, OnsetDetector, syncStats, tapDelay, WARMUP, WINDOW } from "../lib/tapSync";

export type TestKind = "image" | "voice";

interface Props {
  kind: TestKind;
  volume: number;
  /** Synchro image / son déjà appliquée (sert à convertir la mesure micro). */
  avOffsetMs: number;
  /** Test micro : branche un écouteur sur les trames micro (niveau, heure). null pour débrancher. */
  setVoiceListener: (fn: ((level: number, t: number) => void) | null) => void;
  micReady: boolean;
  onApply: (ms: number) => void;
  onClose: () => void;
}

type Phase = "intro" | "running" | "done";

export function LatencyTest({ kind, volume, avOffsetMs, setVoiceListener, micReady, onApply, onClose }: Props) {
  const [bpm, setBpm] = useState(100);
  const [phase, setPhase] = useState<Phase>("intro");
  const [delays, setDelays] = useState<number[]>([]);
  const [flash, setFlash] = useState(0); // incrémenté à chaque clic, pour l'animation
  const [hit, setHit] = useState(0); // incrémenté à chaque tap / "top" détecté
  const [level, setLevel] = useState(0);
  const metroRef = useRef<Metronome | null>(null);
  const clicksRef = useRef<number[]>([]);
  const delaysRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>("intro");
  phaseRef.current = phase;

  const interval = 60000 / bpm;
  const stats = syncStats(delays);

  // Résultat appliqué : image = retard du son entendu ; voix = retard restant une fois la synchro image appliquée.
  const result =
    stats.estimate === null
      ? null
      : kind === "image"
        ? Math.max(0, Math.round(stats.estimate / 10) * 10)
        : Math.max(0, Math.round((stats.estimate - avOffsetMs) / 10) * 10);

  const register = (t: number) => {
    if (phaseRef.current !== "running") return;
    const d = tapDelay(t, clicksRef.current, interval);
    setHit((h) => h + 1);
    if (d === null) return;
    delaysRef.current = [...delaysRef.current, d];
    setDelays(delaysRef.current);
    const s = syncStats(delaysRef.current);
    if (s.stable || delaysRef.current.length >= MAX_EVENTS + WARMUP) finish();
  };

  const start = async () => {
    clicksRef.current = [];
    delaysRef.current = [];
    setDelays([]);
    const m = new Metronome(bpm, volume, (perf) => {
      clicksRef.current.push(perf);
      if (clicksRef.current.length > 64) clicksRef.current.shift();
      window.setTimeout(() => setFlash((f) => f + 1), Math.max(0, perf - performance.now()));
    });
    metroRef.current = m;
    setPhase("running");
    await m.start();
  };

  const finish = () => {
    metroRef.current?.stop();
    metroRef.current = null;
    setPhase("done");
  };

  // Test micro : détection des "top".
  useEffect(() => {
    if (kind !== "voice") return;
    const det = new OnsetDetector();
    setVoiceListener((lvl, t) => {
      setLevel(lvl);
      if (det.push(lvl, t)) register(t);
    });
    return () => setVoiceListener(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, bpm]);

  // Test image : barre d'espace / Entrée = tap, en plus du gros bouton.
  useEffect(() => {
    if (kind !== "image") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) register(performance.now());
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, bpm]);

  useEffect(() => () => metroRef.current?.stop(), []);

  const title = kind === "image" ? "Test de synchro image / son" : "Test de latence du micro";
  const progress = Math.min(1, stats.count / WINDOW);

  return (
    <div className="test-screen" role="dialog" aria-modal="true" aria-label={title}>
      <header className="test-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {phase === "intro" && (
        <div className="test-body">
          <p>
            {kind === "image"
              ? "Un métronome va jouer. À chaque clic que vous entendez dans le casque, tapez sur le gros bouton (ou la barre d’espace). Restez régulier : le test s’arrête tout seul quand la mesure est fiable."
              : "Un métronome va jouer. À chaque clic que vous entendez, dites « top » dans le micro, bien net. Le test s’arrête tout seul quand la mesure est fiable."}
          </p>
          {kind === "voice" && !micReady && <p className="error">Le micro démarre… autorisez-le si le navigateur le demande.</p>}
          <div className="field">
            <span>Tempo du métronome</span>
            <div className="seg">
              {[100, 60].map((b) => (
                <button key={b} type="button" className={bpm === b ? "on" : ""} onClick={() => setBpm(b)}>
                  {b} BPM
                </button>
              ))}
            </div>
            <span className="small muted">
              À 100 BPM on mesure jusqu’à {Math.round(60000 / 100 - 150)} ms de retard. Si le résultat semble faux, refaites à 60 BPM
              (jusqu’à {Math.round(60000 / 60 - 150)} ms).
            </span>
          </div>
          <button
            type="button"
            className="play-btn test-start"
            onClick={start}
            disabled={kind === "voice" && !micReady}
            aria-label="Démarrer"
          >
            <svg viewBox="0 0 24 24" width="30" height="30">
              <path d="M7 4v16l13-8z" fill="currentColor" />
            </svg>
          </button>
        </div>
      )}

      {phase === "running" && (
        <div className="test-body">
          <div key={flash} className="beat-dot" aria-hidden="true" />
          {kind === "image" ? (
            <button
              type="button"
              className="tap-pad"
              onPointerDown={(e) => {
                e.preventDefault();
                register(performance.now());
              }}
            >
              <span key={hit} className="tap-pulse">
                TAP
              </span>
            </button>
          ) : (
            <div className="voice-pad">
              <span key={hit} className="tap-pulse">
                TOP
              </span>
              <div className="level" aria-label="Niveau du micro">
                <span style={{ width: `${Math.round(level * 100)}%` }} />
              </div>
            </div>
          )}
          <div className="test-stats">
            <div>
              <span className="key-caption">{kind === "image" ? "Taps" : "Tops"}</span>
              <span className="meta-num">
                {stats.count}
                <small> / {WINDOW} min.</small>
              </span>
            </div>
            <div>
              <span className="key-caption">Retard</span>
              <span className="meta-num">
                {stats.estimate ?? "…"}
                <small> ms</small>
              </span>
            </div>
            <div>
              <span className="key-caption">Régularité</span>
              <span className="meta-num">
                {stats.spread !== null ? `±${stats.spread}` : "…"}
                <small> ms</small>
              </span>
            </div>
          </div>
          <div className="test-progress" aria-hidden="true">
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="small muted">
            {delays.length < WARMUP
              ? `Calage sur le métronome… (${WARMUP - delays.length} encore)`
              : stats.stable
                ? "Mesure fiable."
                : "Continuez, la mesure se stabilise."}
          </p>
          <button type="button" className="link-btn" onClick={finish}>
            Arrêter
          </button>
        </div>
      )}

      {phase === "done" && (
        <div className="test-body">
          {result === null ? (
            <p className="error">Pas assez de {kind === "image" ? "taps" : "« top »"} pour mesurer. Recommencez.</p>
          ) : (
            <>
              <span className="key-caption">{kind === "image" ? "Retard du son mesuré" : "Retard de la voix mesuré"}</span>
              <span className="key-big">
                {result}
                <small className="test-unit"> ms</small>
              </span>
              <p className="small muted">
                {stats.count} mesures, régularité ±{stats.spread} ms.{" "}
                {!stats.stable && "Mesure irrégulière : à refaire si possible."}
                {kind === "voice" && avOffsetMs > 0 && ` Synchro image (${avOffsetMs} ms) déjà déduite.`}
              </p>
              <button
                type="button"
                className="chip-btn on"
                onClick={() => {
                  onApply(result);
                  onClose();
                }}
              >
                Appliquer {result} ms
              </button>
            </>
          )}
          <button type="button" className="chip-btn" onClick={() => setPhase("intro")}>
            Recommencer
          </button>
        </div>
      )}
    </div>
  );
}
