import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMicPermission, listInputs, Mic, MicError, type MicErrorCode } from "./audio/mic";
import { Player, type PlayState, type PlayerSettings } from "./audio/player";
import { TakeRecorder, takeExtension } from "./audio/take";
import { LatencyTest, type TestKind } from "./components/LatencyTest";
import { Piano } from "./components/Piano";
import { SafeSlider } from "./components/SafeSlider";
import { PianoRoll, type TracePoint } from "./components/PianoRoll";
import { ReportScreen } from "./components/ReportScreen";
import {
  buildRoots,
  EXERCISES,
  exerciseRange,
  FAMILIES,
  parsePattern,
  SPEEDS,
  speedLabel,
  VOICES,
  type Exercise,
} from "./lib/exercises";
import { CaptureTimeline, MAX_LATENCY_MS, type NoteWindow } from "./lib/capture";
import { gradeNote, scoreOf, STRICTNESS_LABELS, TOLERANCES, type Grade } from "./lib/grading";
import { micHelp } from "./lib/micHelp";
import { freqToMidi, NOTATIONS, noteName, type Accidental, type Notation } from "./lib/notes";
import { loadPrefs, savePrefs, type Prefs } from "./lib/prefs";
import { useWakeLock } from "./lib/wakeLock";
import { buildReport, loadHistory, saveHistory, type HistoryEntry } from "./lib/report";

/** Notes proposées dans les listes "Première tonalité" / "Note la plus haute" (C2 à C6). */
const RANGE_OPTIONS = Array.from({ length: 49 }, (_, i) => 36 + i);

export function App() {
  // ---------- Préférences ----------
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const setPref = useCallback(<K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    setPrefs((p) => ({ ...p, [key]: value }));
  }, []);
  useEffect(() => savePrefs(prefs), [prefs]);

  // ---------- Exercice courant et parcours ----------
  const custom = useMemo(() => parsePattern(prefs.customPattern, prefs.customMode), [prefs.customPattern, prefs.customMode]);
  const customExercise = useMemo<Exercise>(
    () => ({
      id: "custom",
      name: "Mon exercice",
      family: "Personnalisé",
      mode: prefs.customMode,
      articulation: 0.92,
      bpm: prefs.bpm,
      notes: custom.notes.length ? custom.notes : parsePattern("1", "major").notes,
    }),
    [custom, prefs.customMode, prefs.bpm],
  );
  const exercise =
    prefs.exerciseId === "custom" ? customExercise : (EXERCISES.find((e) => e.id === prefs.exerciseId) ?? EXERCISES[0]);
  const range = exerciseRange(exercise);
  const roots = useMemo(
    () => buildRoots(prefs.start, prefs.top, exercise, prefs.direction),
    [prefs.start, prefs.top, exercise, prefs.direction],
  );
  const rangeTooSmall = prefs.top - prefs.start < range.max;

  // ---------- Lecture ----------
  const playerRef = useRef<Player | null>(null);
  const [playState, setPlayState] = useState<PlayState>("idle");
  const [rep, setRep] = useState(0);
  const [noteIdx, setNoteIdx] = useState<number | null>(null);
  const [activeKeys, setActiveKeys] = useState<Set<number>>(new Set());
  const [inChord, setInChord] = useState(false);
  /** Écran de test de latence ouvert (image ou micro). */
  const [test, setTest] = useState<TestKind | null>(null);
  /** Bilan ouvert : "auto" en fin d'exercice (enregistré dans l'historique), "manual" sur demande. */
  const [reportState, setReportState] = useState<{ mode: "auto" | "manual"; history: HistoryEntry[] | null } | null>(
    null,
  );

  const settings: PlayerSettings = {
    exercise,
    roots,
    bpm: prefs.bpm,
    speed: prefs.speed,
    introChord: prefs.introChord,
    loop: prefs.loop,
    timbre: prefs.timbre,
    volume: prefs.volume,
    avOffsetMs: prefs.avOffsetMs,
  };

  // ---------- Évaluation ----------
  const [grades, setGrades] = useState<Record<number, (Grade | undefined)[]>>({});
  const micOnRef = useRef(false);
  const tol = TOLERANCES[prefs.strictness] ?? TOLERANCES.souple;
  // Lu depuis les callbacks audio : une ref évite de capturer une valeur périmée.
  const tolRef = useRef(tol);
  tolRef.current = tol;
  const latRef = useRef(prefs.latencyMs);
  latRef.current = prefs.latencyMs;
  const timelineRef = useRef(new CaptureTimeline());
  /** Courbe de la voix pour le piano-roll, rattachée à une répétition. */
  const traceRef = useRef<{ rep: number; pts: TracePoint[] }>({ rep: -1, pts: [] });
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;
  /** Instant de remise à zéro de chaque répétition : une fenêtre plus ancienne n'y écrit plus. */
  const repResetRef = useRef<Record<number, number>>({});

  /** Évalue une note une fois sa fenêtre (décalée de la latence) écoulée. */
  const gradeWindow = (w: NoteWindow) => {
    const samples = timelineRef.current.collect(w);
    if (!samples || !micOnRef.current || (repResetRef.current[w.rep] ?? 0) > w.createdAt) return;
    const grade = gradeNote(samples, w.target, tolRef.current);
    setGrades((prev) => {
      const arr = [...(prev[w.rep] ?? [])];
      arr[w.idx] = grade;
      return { ...prev, [w.rep]: arr };
    });
  };
  const resetScore = () => {
    setGrades({});
  };

  if (!playerRef.current) playerRef.current = new Player(settings);
  const player = playerRef.current;

  useEffect(() => {
    player.onState = setPlayState;
    player.onUi = (ev) => {
      switch (ev.type) {
        case "rep":
          if (micOnRef.current) {
            repResetRef.current[ev.repIndex] = performance.now();
            setGrades((g) => ({ ...g, [ev.repIndex]: [] }));
          }
          setRep(ev.repIndex);
          setNoteIdx(null);
          setActiveKeys(new Set());
          break;
        case "chord": {
          const third = exercise.mode === "major" ? 4 : 3;
          setInChord(true);
          setActiveKeys(new Set([ev.root - 12, ev.root, ev.root + third, ev.root + 7]));
          break;
        }
        case "note":
          if (micOnRef.current && ev.noteIndex !== undefined) {
            const n = exercise.notes[ev.noteIndex];
            const expectedMs = n ? (n.d * exercise.articulation * 60000) / (prefs.bpm * prefs.speed) : 300;
            timelineRef.current.open(ev.repIndex, ev.noteIndex, ev.midi!, performance.now(), latRef.current, expectedMs);
          }
          setInChord(false);
          setNoteIdx(ev.noteIndex ?? null);
          setActiveKeys(new Set([ev.midi!]));
          break;
        case "noteoff": {
          const lat = latRef.current;
          const w = timelineRef.current.close(ev.repIndex, ev.noteIndex!, performance.now(), lat);
          if (w) window.setTimeout(() => gradeWindow(w), lat + 80);
          setActiveKeys((s) => (s.size ? new Set() : s));
          break;
        }
        case "end":
          // Bilan une fois la dernière note évaluée (sa fenêtre est décalée de la latence de la voix).
          if (micOnRef.current) {
            window.setTimeout(() => setReportState({ mode: "auto", history: null }), latRef.current + 400);
          }
          // Exercice terminé : la prochaine lecture repart de la première tonalité.
          setRep(0);
          setNoteIdx(null);
          setActiveKeys(new Set());
          setInChord(false);
          break;
      }
    };
  });

  useEffect(() => () => player.destroy(), [player]);

  useEffect(() => {
    player.update(settings);
    if (rep >= roots.length) setRep(Math.max(0, roots.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise, roots, prefs.bpm, prefs.speed, prefs.introChord, prefs.loop, prefs.timbre, prefs.volume, prefs.avOffsetMs]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => resetScore(), [exercise.id, roots.join()]);

  const togglePlay = useCallback(() => {
    if (player.state === "playing") player.pause();
    else if (player.state === "paused") player.play();
    else player.play(rep);
  }, [player, rep]);

  const goTo = useCallback(
    (i: number) => {
      const target = Math.max(0, Math.min(i, roots.length - 1));
      setRep(target);
      setNoteIdx(null);
      setActiveKeys(new Set());
      timelineRef.current.clearWindows();
      traceRef.current = { rep: -1, pts: [] };
      if (player.state === "playing") player.jump(target);
      else if (player.state === "paused") player.stop();
    },
    [player, roots.length],
  );

  const stopAll = useCallback(() => {
    player.stop();
    timelineRef.current.clearWindows();
    traceRef.current = { rep: -1, pts: [] };
    setRep(0);
    setNoteIdx(null);
    setActiveKeys(new Set());
    setInChord(false);
  }, [player]);

  /** Retour à la première tonalité et relance immédiate. */
  const restart = useCallback(() => {
    player.stop();
    timelineRef.current.clearWindows();
    setRep(0);
    setNoteIdx(null);
    setActiveKeys(new Set());
    setInChord(false);
    player.play(0);
  }, [player]);

  const stepSpeed = useCallback((dir: number) => {
    setPrefs((p) => {
      const i = SPEEDS.findIndex((v) => v >= p.speed - 1e-6);
      const next = SPEEDS[i] === p.speed ? i + dir : dir > 0 ? i : i - 1;
      return { ...p, speed: SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, next))] };
    });
  }, []);

  // ---------- Clavier jouable ----------
  const [heldKeys, setHeldKeys] = useState<Set<number>>(new Set());
  /** Dernière touche jouée : devient la cible de l'accordeur quand l'exercice ne tourne pas. */
  const [practiceTarget, setPracticeTarget] = useState<number | null>(null);
  const pressKey = (m: number) => {
    setPracticeTarget(m);
    setHeldKeys((s) => new Set(s).add(m));
    const stop = player.holdKey(m);
    return () => {
      stop();
      setHeldKeys((s) => {
        const next = new Set(s);
        next.delete(m);
        return next;
      });
    };
  };

  const setAvOffset = (v: number) => setPref("avOffsetMs", Math.max(-1000, Math.min(1000, Math.round(v))));

  const setBpm = (v: number) => setPref("bpm", Math.max(40, Math.min(200, Math.round(v))));

  // ---------- Raccourcis clavier ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (test || reportState) return; // écran de test ou bilan ouvert : il gère ses propres touches
      if ((e.target as HTMLElement).closest("input, textarea, select, [role=slider]")) return;
      if (e.code === "Space" || e.key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") goTo(rep + 1);
      else if (e.key === "ArrowLeft") goTo(rep - 1);
      else if (e.key === ">" || (e.shiftKey && e.key === ".")) stepSpeed(1);
      else if (e.key === "<" || (e.shiftKey && e.key === ",")) stepSpeed(-1);
      else if (e.key === "l") setPrefs((p) => ({ ...p, loop: !p.loop }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, goTo, stepSpeed, rep, test, reportState]);

  // ---------- Micro ----------
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<{ code: MicErrorCode; detail: string } | null>(null);
  const [sungMidi, setSungMidi] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [micLabel, setMicLabel] = useState("");
  const [echoActive, setEchoActive] = useState<boolean | null>(null);
  const micRef = useRef<Mic | null>(null);
  const smoothRef = useRef<number[]>([]);

  useEffect(() => {
    getMicPermission().then((state) => {
      if (state === "denied") setMicError({ code: "denied", detail: "Autorisation déjà refusée pour cette page." });
    });
  }, []);

  const stopMic = () => {
    takeRef.current?.stop(0);
    micRef.current?.stop();
    micRef.current = null;
    micOnRef.current = false;
    timelineRef.current.clear();
    setMicOn(false);
    setSungMidi(null);
    setLevel(0);
  };

  const startMic = (dev?: string, mode: Prefs["micMode"] = prefs.micMode) => {
    micRef.current?.stop();
    setMicError(null);
    const mic = new Mic();
    mic
      .start((freq, lvl, t) => {
        setLevel(lvl);
        voiceListenerRef.current?.(lvl, t);
        if (freq === null) {
          smoothRef.current = [];
          setSungMidi(null);
          return;
        }
        const midi = freqToMidi(freq);
        timelineRef.current.push(t, midi);
        // Piano-roll : on place la voix dans la note qu'elle est censée chanter (latence comprise).
        const hit = timelineRef.current.windowAt(t);
        if (hit) {
          const ex = exerciseRef.current;
          const note = ex.notes[hit.w.idx];
          // Au-delà de 9 demi-tons de la cible, c'est un raté de détection (souvent au changement de note) : on ne le trace pas.
          if (note && Math.abs(midi - hit.w.target) <= 9) {
            if (traceRef.current.rep !== hit.w.rep) traceRef.current = { rep: hit.w.rep, pts: [] };
            let start = 0;
            for (let i = 0; i < hit.w.idx; i++) start += ex.notes[i].d;
            const beat = start + Math.min(1, hit.progress) * note.d * ex.articulation;
            traceRef.current.pts.push({ beat, midi, idx: hit.w.idx });
          }
        }
        // Médiane glissante sur 5 trames pour stabiliser l'accordeur.
        const buf = smoothRef.current;
        buf.push(midi);
        if (buf.length > 5) buf.shift();
        const sorted = [...buf].sort((a, b) => a - b);
        setSungMidi(sorted[Math.floor(sorted.length / 2)]);
      }, dev, mode === "speakers")
      .then(async () => {
        micRef.current = mic;
        micOnRef.current = true;
        // Le mode (casque / haut-parleurs) peut avoir changé pendant le démarrage.
        mic.setMonitor(mode === "headphones" && prefs.monitor ? prefs.monitorVolume : 0);
        setMicOn(true);
        setMicLabel(mic.label);
        setEchoActive(mic.echoCancellationActive);
        setDevices(await listInputs());
      })
      .catch((e) => {
        stopMic();
        setMicError(e instanceof MicError ? { code: e.code, detail: e.detail } : { code: "unknown", detail: String(e) });
      });
  };

  const chooseMicMode = (mode: Prefs["micMode"]) => {
    setPref("micMode", mode);
    if (micOn) startMic(deviceId || undefined, mode);
  };
  // ---------- Écrans de test de latence ----------
  const voiceListenerRef = useRef<((level: number, t: number) => void) | null>(null);
  const openTest = (kind: TestKind) => {
    stopAll();
    if (kind === "voice" && !micOn) startMic(deviceId || undefined);
    setTest(kind);
  };

  // ---------- Prise audio (voix + piano), en mémoire, jamais conservée ----------
  const takeRef = useRef<TakeRecorder | null>(null);
  if (!takeRef.current) takeRef.current = new TakeRecorder();
  const [takeUrl, setTakeUrl] = useState<string | null>(null);
  const [replaying, setReplaying] = useState(false);
  const replayRef = useRef<HTMLAudioElement | null>(null);
  const stopReplay = () => {
    replayRef.current?.pause();
    replayRef.current = null;
    setReplaying(false);
  };
  useEffect(() => {
    const take = takeRef.current!;
    take.onChange = (url) => {
      if (!url) stopReplay();
      setTakeUrl(url);
    };
    return () => take.clear();
  }, []);
  // Chaque lecture (pause comprise) démarre une prise neuve ; pause, arrêt ou fin la clôt.
  useEffect(() => {
    const take = takeRef.current!;
    const shift = Math.max(0, prefs.latencyMs + prefs.avOffsetMs);
    if (playState === "playing") {
      stopReplay();
      const voice = micRef.current?.mediaStream;
      if (voice) take.start(voice, player.outputStream, shift);
      else take.clear();
    } else {
      take.stop(shift + 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playState]);
  // Changement d'exercice : la prise précédente n'a plus de sens.
  useEffect(() => takeRef.current!.clear(), [exercise.id]);
  const toggleReplay = () => {
    if (replaying) return stopReplay();
    if (!takeUrl) return;
    const a = new Audio(takeUrl);
    a.onended = () => setReplaying(false);
    replayRef.current = a;
    a.play().then(() => setReplaying(true)).catch(() => setReplaying(false));
  };
  const stamp = (() => {
    const d = new Date();
    const p2 = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}h${p2(d.getMinutes())}`;
  })();
  const takeName = `holy-pitch-${exercise.id}-${stamp}.${takeExtension(takeRef.current.mime)}`;

  // Écran maintenu allumé tant qu'un exercice tourne ou que le micro écoute.
  const sessionActive = playState === "playing" || micOn;
  const wake = useWakeLock(prefs.keepAwake && sessionActive);

  const toggleMic = () => (micOn ? stopMic() : startMic(deviceId || undefined));
  useEffect(() => () => micRef.current?.stop(), []);

  const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
  const help = micHelp(isMac);
  const micHelpBox = micError && (
    <div className="mic-help" role="alert">
      <strong>{help[micError.code].title}</strong>
      <ol>
        {help[micError.code].steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="mic-help-foot">
        <button type="button" className="chip-btn" onClick={() => startMic(deviceId || undefined)}>
          Réessayer
        </button>
        {micError.detail && <code>{micError.detail}</code>}
      </div>
    </div>
  );

  // ---------- Valeurs dérivées ----------
  const notation: Notation = prefs.notation;
  const accidental: Accidental = prefs.accidental;
  const root = roots[rep] ?? prefs.start;
  /** Nom d'une note écrit selon la tonalité courante. */
  const inKey = (m: number) => noteName(m, notation, accidental, root);
  /** Nom d'une note écrit selon sa propre tonalité (pour nommer une tonique). */
  const asKey = (m: number) => noteName(m, notation, accidental, m);

  // Cible de l'accordeur décalée de la latence : on compare la voix à la note qu'elle est censée chanter.
  // Hors lecture, la cible est la dernière touche jouée au clavier (travail d'une note isolée).
  const target = micOn
    ? (timelineRef.current.targetAt(performance.now()) ?? (playState !== "playing" ? practiceTarget : null))
    : null;
  const sungRounded = sungMidi !== null ? Math.round(sungMidi) : null;
  const cents = sungMidi !== null && target !== null ? Math.round((sungMidi - target) * 100) : null;
  const realBpm = Math.round(prefs.bpm * prefs.speed);

  const repGrades = grades[rep] ?? [];
  const allGrades = Object.values(grades).flat();
  const sessionScore = scoreOf(allGrades);
  const gradedCount = allGrades.filter((g) => g && g.verdict !== "missed").length;
  const goodCount = allGrades.filter((g) => g?.verdict === "good").length;
  const repScores = roots.map((_, i) => scoreOf(grades[i] ?? []));
  const weakest = repScores
    .map((sc, i) => ({ sc, i }))
    .filter((x): x is { sc: number; i: number } => x.sc !== null && x.sc < 70)
    .sort((a, b) => a.sc - b.sc)
    .slice(0, 3);

  // ---------- Bilan ----------
  const report = useMemo(
    () => (reportState ? buildReport(exercise, roots, grades, (m) => noteName(m, notation, accidental, m)) : null),
    [reportState, exercise, roots, grades, notation, accidental],
  );
  useEffect(() => {
    if (!reportState || reportState.history !== null || !report) return;
    const prior = loadHistory(exercise.id);
    if (reportState.mode === "auto" && report.score !== null && report.counted >= 5) {
      saveHistory(exercise.id, {
        date: new Date().toISOString(),
        score: report.score,
        notes: report.counted,
        speed: prefs.speed,
      });
    }
    setReportState({ ...reportState, history: prior });
  }, [reportState, report, exercise.id, prefs.speed]);

  const describeGrade = (g: Grade, t: number) => {
    switch (g.verdict) {
      case "good":
        return `Juste sur ${inKey(t)}`;
      case "near":
        return `${inKey(t)} presque : ${g.dir > 0 ? "un peu haut" : "un peu bas"} (${g.cents > 0 ? "+" : ""}${g.cents} cents)`;
      case "off":
        return `${inKey(t)} manqué : ${g.dir > 0 ? "trop haut" : "trop bas"}, vous chantiez ${inKey(Math.round(g.sung!))}`;
      case "octave":
        return `Bonne note, mauvaise octave : ${inKey(Math.round(g.sung!))} au lieu de ${inKey(t)}`;
      default:
        return `${inKey(t)} : je ne vous ai pas entendu`;
    }
  };

  const pianoLow = Math.min(prefs.start, ...roots) - 2;
  const pianoHigh = Math.max(prefs.top, roots[roots.length - 1] + range.max) + 2;
  const phaseLabel =
    playState === "idle" ? "Prêt" : playState === "paused" ? "En pause" : inChord ? "Écoutez l’accord" : "Chantez";

  const chooseVoice = (id: string) => {
    const v = VOICES.find((x) => x.id === id)!;
    setPrefs((p) => ({ ...p, voiceId: id, start: v.low, top: v.high }));
    goTo(0);
  };
  const cycleExercise = (dir: number) => {
    const list = [...EXERCISES.map((e) => e.id), "custom"];
    const k = list.indexOf(exercise.id);
    chooseExercise(list[(k + dir + list.length) % list.length]);
  };
  const chooseExercise = (id: string) => {
    const ex = EXERCISES.find((x) => x.id === id);
    setPrefs((p) => ({ ...p, exerciseId: id, bpm: ex ? ex.bpm : p.bpm }));
  };

  // ---------- Rendu ----------
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              d="M2 12h3l2-6 3 12 3-9 2 5 2-2h5"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Holy Pitch!</span>
          <span className="version" title={`Commit ${__COMMIT__}`}>
            v{__APP_VERSION__} · {__BUILD_DATE__}
          </span>
        </div>
      </header>

      <main className="layout">
        {/* ----- Bibliothèque ----- */}
        <aside className="library" aria-label="Exercices">
          {FAMILIES.map((family) => {
            const items = family === "Personnalisé" ? [customExercise] : EXERCISES.filter((e) => e.family === family);
            return (
              <section key={family} className="lib-group">
                <h3 className="eyebrow">{family}</h3>
                {items.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className={"lib-item" + (ex.id === exercise.id ? " selected" : "")}
                    onClick={() => chooseExercise(ex.id)}
                  >
                    <span className="lib-name">{ex.name}</span>
                    <span className="lib-degrees">{ex.notes.map((n) => n.deg).join(" ")}</span>
                  </button>
                ))}
              </section>
            );
          })}
          {exercise.id === "custom" && (
            <div className="custom-editor">
              <label className="field">
                <span>Degrés (":n" = durée en croches)</span>
                <input
                  id="custom-pattern"
                  value={prefs.customPattern}
                  onChange={(e) => setPref("customPattern", e.target.value)}
                  spellCheck={false}
                />
              </label>
              <div className="seg small">
                {(["major", "minor"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={prefs.customMode === m ? "on" : ""}
                    onClick={() => setPref("customMode", m)}
                  >
                    {m === "major" ? "Majeur" : "Mineur"}
                  </button>
                ))}
              </div>
              {custom.error && <p className="error">{custom.error}</p>}
            </div>
          )}
        </aside>

        {/* ----- Scène ----- */}
        <section className="stage" aria-live="polite">
          <div className="preset">
            <button type="button" className="preset-arrow" onClick={() => cycleExercise(-1)} aria-label="Exercice précédent">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
            <h1>{exercise.name}</h1>
            <button type="button" className="preset-arrow" onClick={() => cycleExercise(1)} aria-label="Exercice suivant">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </div>

          <PianoRoll
            notes={exercise.notes}
            articulation={exercise.articulation}
            root={root}
            current={noteIdx}
            grades={repGrades}
            trace={micOn && traceRef.current.rep === rep ? traceRef.current.pts : []}
            name={inKey}
            describe={describeGrade}
            phase={phaseLabel}
            phaseClass={playState + (inChord ? " chord" : "")}
            recording={playState === "playing" && micOn}
          />

          <div className="key-row">
            <div className="key-main">
              <span className="key-caption">Tonalité</span>
              <span className="key-big">{asKey(root)}</span>
            </div>
            <div className="tiles">
              <div className="tile">
                <span className="key-caption">Rép.</span>
                <span className="tile-val">
                  {rep + 1}/{roots.length}
                </span>
              </div>
              <div className="tile">
                <span className="key-caption">Suivante</span>
                <span className="tile-val">{rep + 1 < roots.length ? asKey(roots[rep + 1]) : "—"}</span>
              </div>
              <div className="tile">
                <span className="key-caption">BPM</span>
                <span className="tile-val">{realBpm}</span>
              </div>
            </div>
          </div>

          {micOn ? (
            <div className="meter-led">
              <div className="meter-led-head">
                <span className="key-caption">Justesse</span>
                <span className={"meter-led-val " + (cents === null ? "" : Math.abs(cents) <= tol.good ? "good" : Math.abs(cents) <= tol.near ? "near" : "off")}>
                  {sungRounded === null
                    ? "Chantez…"
                    : cents === null
                      ? inKey(sungRounded)
                      : `${inKey(sungRounded)} · ${cents > 0 ? "+" : ""}${cents} cents`}
                </span>
              </div>
              <div className="led-row" aria-hidden="true">
                {Array.from({ length: 21 }, (_, k) => {
                  const segCents = (k - 10) * 5;
                  const on = cents !== null && Math.abs(Math.max(-50, Math.min(50, cents)) - segCents) <= 5;
                  const zone = Math.abs(segCents) <= tol.good ? "good" : Math.abs(segCents) <= tol.near ? "near" : "off";
                  return <span key={k} className={"led" + (on ? " on " + zone : "")} />;
                })}
              </div>
              <div className="led-scale" aria-hidden="true">
                <span>−50</span>
                <span>0</span>
                <span>+50</span>
              </div>
            </div>
          ) : (
            <button type="button" className="mic-cta" onClick={toggleMic}>
              <MicIcon />
              Activer le micro pour voir votre voix
            </button>
          )}

          {micHelpBox}

          <Piano
            low={pianoLow}
            high={pianoHigh}
            active={heldKeys.size ? new Set([...activeKeys, ...heldKeys]) : activeKeys}
            root={root}
            sung={micOn ? sungRounded : null}
            span={[root + range.min, root + range.max]}
            notation={notation}
            accidental={accidental}
            onPress={pressKey}
          />

          <div className="transport">
            {/* Lecture pile au centre : arrêt et précédent à gauche, suivant à droite. */}
            <div className="transport-buttons">
              <div className="transport-side left">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={stopAll}
                  disabled={playState === "idle"}
                  aria-label="Arrêter"
                  title="Arrêter"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => goTo(rep - 1)}
                  disabled={rep === 0}
                  aria-label="Demi-ton précédent"
                  title="Demi-ton précédent (←)"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M7 5v14M19 5l-9 7 9 7z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
              <button
                type="button"
                className="play-btn"
                onClick={togglePlay}
                aria-label={playState === "playing" ? "Pause" : "Lecture"}
                title="Lecture / pause (Espace)"
              >
                {playState === "playing" ? (
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path d="M7 4v16l13-8z" fill="currentColor" />
                  </svg>
                )}
              </button>
              <div className="transport-side right">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => goTo(rep + 1)}
                  disabled={rep >= roots.length - 1}
                  aria-label="Demi-ton suivant"
                  title="Demi-ton suivant (→)"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M17 5v14M5 5l9 7-9 7z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="transport-pills">
              <button
                type="button"
                className={"pill accent" + (prefs.loop ? " on" : "")}
                onClick={() => setPref("loop", !prefs.loop)}
                aria-pressed={prefs.loop}
                title="Répéter la même tonalité (L)"
              >
                Rester sur {inKey(root)}
              </button>
              <button type="button" className="pill" onClick={restart} title="Repartir de la première tonalité">
                Recommencer
              </button>
              {/* Toujours à la même place : grisée sans prise ou pendant la lecture, pour ne pas faire bouger les autres. */}
              <button
                type="button"
                className={"pill take" + (replaying ? " on" : "")}
                onClick={toggleReplay}
                disabled={!takeUrl || playState === "playing"}
                title={takeUrl ? "Réécouter la dernière prise" : "Activez le micro et lancez un exercice pour enregistrer une prise"}
              >
                {replaying ? "■ Stop" : "▶ Réécouter"}
              </button>
            </div>
          </div>

          <div className="speed-row">
            <div className="speed" role="group" aria-label="Vitesse de lecture">
              <div className="speed-head">
                <span className="key-caption">Vitesse</span>
                <strong>{speedLabel(prefs.speed)}</strong>
              </div>
              <div className="speed-pills">
                {SPEEDS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={prefs.speed === v ? "on" : ""}
                    onClick={() => setPref("speed", v)}
                  >
                    {v === 1 ? "1×" : v.toLocaleString("fr-FR") + "×"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="roadmap">
            <div className="roadmap-head">
              <span className="key-caption">Parcours · un demi-ton à chaque répétition</span>
              <span className="muted small">Cliquez une tonalité pour y aller</span>
            </div>
            <div className="roadmap-keys">
              {roots.map((r, i) => {
                const sc = repScores[i];
                return (
                  <button
                    key={i}
                    type="button"
                    className={
                      "rkey" +
                      (i === rep ? " now" : i < rep ? " done" : "") +
                      (sc === null ? "" : sc >= 80 ? " sc-good" : sc >= 50 ? " sc-mid" : " sc-bad")
                    }
                    onClick={() => goTo(i)}
                    title={sc !== null ? `${sc} % de justesse` : undefined}
                  >
                    {asKey(r)}
                  </button>
                );
              })}
            </div>
            {rangeTooSmall && (
              <p className="error">
                L’exercice couvre {range.max} demi-tons : la note la plus haute doit être au moins{" "}
                {inKey(prefs.start + range.max)} pour faire plus d’une répétition.
              </p>
            )}
          </div>
        </section>

        {/* ----- Réglages ----- */}
        <aside className="settings" aria-label="Réglages">
          <section className="panel">
            <h3 className="eyebrow">Tessiture</h3>
            <div className="voice-grid">
              {VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={"voice" + (prefs.voiceId === v.id ? " on" : "")}
                  onClick={() => chooseVoice(v.id)}
                >
                  <span>{v.name}</span>
                  <small>
                    {noteName(v.low, notation, accidental)}–{noteName(v.high, notation, accidental)}
                  </small>
                </button>
              ))}
            </div>
            <div className="row2">
              <label className="field">
                <span>Première tonalité</span>
                <select
                  id="start"
                  value={prefs.start}
                  onChange={(e) => {
                    setPref("start", +e.target.value);
                    setPref("voiceId", "");
                    goTo(0);
                  }}
                >
                  {RANGE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {noteName(m, notation, accidental)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Note la plus haute</span>
                <select
                  id="top"
                  value={prefs.top}
                  onChange={(e) => {
                    setPref("top", +e.target.value);
                    setPref("voiceId", "");
                  }}
                >
                  {RANGE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {noteName(m, notation, accidental)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field">
              <span>Sens</span>
              <div className="seg">
                {(
                  [
                    ["up", "Monter"],
                    ["updown", "Monter puis redescendre"],
                    ["down", "Descendre"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={prefs.direction === id ? "on" : ""}
                    onClick={() => {
                      setPref("direction", id);
                      goTo(0);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="panel">
            <h3 className="eyebrow">Son</h3>

            <div className="setting">
              <span className="setting-title">Tempo de base</span>
              {/* Boutons plutôt qu'un curseur : un curseur se fait embarquer par le défilement. */}
              <div className="stepper" role="group" aria-label="Tempo de base">
                {[-10, -1].map((d) => (
                  <button key={d} type="button" onClick={() => setBpm(prefs.bpm + d)} aria-label={`${d} BPM`}>
                    {d}
                  </button>
                ))}
                <strong id="bpm">{prefs.bpm} BPM</strong>
                {[1, 10].map((d) => (
                  <button key={d} type="button" onClick={() => setBpm(prefs.bpm + d)} aria-label={`+${d} BPM`}>
                    +{d}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting">
              <span className="setting-title">
                Volume <span className="setting-val">{Math.round(prefs.volume * 100)} %</span>
              </span>
              <SafeSlider
                id="volume"
                value={prefs.volume}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => setPref("volume", v)}
                ariaLabel="Volume"
                valueText={`${Math.round(prefs.volume * 100)} %`}
              />
            </div>

            <div className="setting">
              <span className="setting-title">Instrument</span>
              <div className="seg">
                {(
                  [
                    ["piano", "Piano"],
                    ["soft", "Doux"],
                    ["organ", "Orgue"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={prefs.timbre === id ? "on" : ""}
                    onClick={() => setPref("timbre", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="check">
                <input
                  id="intro"
                  type="checkbox"
                  checked={prefs.introChord}
                  onChange={(e) => setPref("introChord", e.target.checked)}
                />
                Accord d’appui avant chaque tonalité
              </label>
            </div>

            <div className="setting">
              <span className="setting-title">
                Synchro image / son
                <button type="button" className="chip-btn small-chip" onClick={() => openTest("image")}>
                  Tester
                </button>
              </span>
              <SafeSlider
                id="av-offset-range"
                value={prefs.avOffsetMs}
                min={-1000}
                max={1000}
                step={10}
                onChange={setAvOffset}
                ariaLabel="Synchro image / son"
                valueText={`${prefs.avOffsetMs} ms`}
              />
              <div className="range-ends small muted">
                <span>← Retarder le son</span>
                <span>Retarder l’image →</span>
              </div>
              <div className="stepper" role="group" aria-label="Réglage fin de la synchro">
                {[-100, -10].map((d) => (
                  <button key={d} type="button" onClick={() => setAvOffset(prefs.avOffsetMs + d)}>
                    {d}
                  </button>
                ))}
                <strong id="av-offset">
                  {prefs.avOffsetMs > 0 ? "+" : ""}
                  {prefs.avOffsetMs} ms
                </strong>
                {[10, 100].map((d) => (
                  <button key={d} type="button" onClick={() => setAvOffset(prefs.avOffsetMs + d)}>
                    +{d}
                  </button>
                ))}
              </div>
              <span className="setting-help">
                {prefs.avOffsetMs > 0
                  ? `Affichage retardé de ${prefs.avOffsetMs} ms.`
                  : prefs.avOffsetMs < 0
                    ? `Son retardé de ${-prefs.avOffsetMs} ms.`
                    : "Aucun décalage."}{" "}
                Les notes s’allument avant que vous les entendiez : montez (+). Vous les entendez avant : descendez (−).
              </span>
            </div>
          </section>

          <section className="panel">
            <h3 className="eyebrow">Justesse au micro</h3>

            <div className="setting">
              <button type="button" className={"chip-btn wide" + (micOn ? " on" : "")} onClick={toggleMic}>
                {micOn ? "Couper le micro" : "Activer le micro"}
              </button>
              {micOn && (
                <div className="level-row">
                  <span className="muted small">Niveau</span>
                  <div className="level" aria-label="Niveau du micro">
                    <span style={{ width: `${Math.round(level * 100)}%` }} />
                  </div>
                </div>
              )}
              {micOn && (devices.length > 1 || micLabel) && (
                <label className="field">
                  <span>Micro utilisé</span>
                  {devices.length > 1 ? (
                    <select
                      id="mic-device"
                      value={deviceId || devices.find((d) => d.label === micLabel)?.deviceId || ""}
                      onChange={(e) => {
                        setDeviceId(e.target.value);
                        startMic(e.target.value);
                      }}
                    >
                      {devices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Micro ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="small">{micLabel}</span>
                  )}
                </label>
              )}
            </div>

            <div className="setting">
              <span className="setting-title">J’écoute le piano avec</span>
              <div className="seg">
                {(
                  [
                    ["headphones", "Un casque"],
                    ["speakers", "Des haut-parleurs"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={prefs.micMode === id ? "on" : ""}
                    onClick={() => chooseMicMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="setting-help">
                {prefs.micMode === "headphones"
                  ? "Recommandé : le micro reçoit votre voix brute, sans aucun filtrage."
                  : "L’annulation d’écho retire le piano du micro, mais elle peut aussi étouffer votre voix pendant la lecture. Un casque donne de bien meilleurs résultats."}
                {micOn && echoActive !== null && <> Annulation d’écho : {echoActive ? "active" : "désactivée"}.</>}
              </span>
              {prefs.micMode === "headphones" && (
                <div className="sub-setting">
                  <label className="check">
                    <input
                      id="monitor"
                      type="checkbox"
                      checked={prefs.monitor}
                      onChange={(e) => setPref("monitor", e.target.checked)}
                    />
                    M’entendre dans le casque
                  </label>
                  {prefs.monitor && (
                    <>
                      <span className="setting-title">
                        Volume du retour <span className="setting-val">{Math.round(prefs.monitorVolume * 100)} %</span>
                      </span>
                      <SafeSlider
                        id="monitor-volume"
                        value={prefs.monitorVolume}
                        min={0}
                        max={1.5}
                        step={0.05}
                        onChange={(v) => setPref("monitorVolume", v)}
                        ariaLabel="Volume du retour"
                        valueText={`${Math.round(prefs.monitorVolume * 100)} %`}
                      />
                      <span className="setting-help">
                        En Bluetooth, le retour arrive avec du retard (effet d’écho) : un casque filaire est préférable.
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="setting">
              <span className="setting-title">
                Exigence <span className="setting-val">± {tol.good} cents</span>
              </span>
              <div className="seg">
                {STRICTNESS_LABELS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={prefs.strictness === id ? "on" : ""}
                    onClick={() => setPref("strictness", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting">
              <span className="setting-title">
                <span>
                  Retard de la voix <span className="setting-val">{prefs.latencyMs} ms</span>
                </span>
                <button type="button" className="chip-btn small-chip" onClick={() => openTest("voice")}>
                  Tester
                </button>
              </span>
              <SafeSlider
                id="latency"
                value={prefs.latencyMs}
                min={0}
                max={MAX_LATENCY_MS}
                step={10}
                onChange={(v) => setPref("latencyMs", v)}
                ariaLabel="Retard de la voix"
                valueText={`${prefs.latencyMs} ms`}
              />
              <span className="setting-help">Temps entre la note entendue et votre voix captée (réaction + micro).</span>
            </div>

            {gradedCount > 0 && (
              <div className="session">
                <div className="session-score">
                  <span className="meta-num">{sessionScore} %</span>
                  <span className="muted small">
                    {goodCount} notes justes sur {gradedCount}
                  </span>
                </div>
                {weakest.length > 0 && (
                  <p className="small">
                    À retravailler : {weakest.map((w) => `${asKey(roots[w.i])} (${w.sc} %)`).join(", ")}
                  </p>
                )}
                <div className="session-actions">
                  <button
                    type="button"
                    className="chip-btn small-chip"
                    onClick={() => setReportState({ mode: "manual", history: null })}
                  >
                    Voir le bilan
                  </button>
                  <button type="button" className="link-btn" onClick={resetScore}>
                    Remettre le score à zéro
                  </button>
                </div>
              </div>
            )}
          </section>

          <p className="shortcuts muted small">
            Raccourcis : <kbd>Espace</kbd> lecture · <kbd>←</kbd> <kbd>→</kbd> demi-ton · <kbd>&lt;</kbd>{" "}
            <kbd>&gt;</kbd> vitesse · <kbd>L</kbd> rester sur la tonalité
          </p>

          <section className="panel">
            <h3 className="eyebrow">Affichage</h3>
            <div className="setting">
              <label className="check">
                <input
                  id="keep-awake"
                  type="checkbox"
                  checked={prefs.keepAwake}
                  onChange={(e) => setPref("keepAwake", e.target.checked)}
                />
                Garder l’écran allumé pendant les séances
              </label>
              <span className="setting-help">
                {wake === "unsupported"
                  ? "Non pris en charge par ce navigateur."
                  : !prefs.keepAwake
                    ? "L’écran peut se mettre en veille : sur téléphone, le micro se coupe alors."
                    : wake === "on"
                      ? "Écran maintenu allumé en ce moment."
                      : "S’active pendant la lecture ou quand le micro écoute."}
              </span>
            </div>
            <div className="setting">
              <span className="setting-title">Notation des notes</span>
              <label className="field">
                <span>Notation</span>
                <select id="notation" value={notation} onChange={(e) => setPref("notation", e.target.value as Notation)}>
                  {NOTATIONS.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label} · {n.example}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Altérations</span>
                <select
                  id="accidental"
                  value={accidental}
                  onChange={(e) => setPref("accidental", e.target.value as Accidental)}
                >
                  <option value="auto">Selon la tonalité</option>
                  <option value="sharp">Dièses ♯</option>
                  <option value="flat">Bémols ♭</option>
                </select>
              </label>
            </div>
          </section>
        </aside>
      </main>

      {reportState && report && (
        <ReportScreen
          exerciseName={exercise.name}
          report={report}
          history={reportState.history ?? []}
          keyName={asKey}
          onDrillKey={(r) => {
            setReportState(null);
            setPrefs((p) => ({ ...p, loop: true }));
            player.stop();
            setRep(r);
            player.play(r);
          }}
          onRestart={() => {
            setReportState(null);
            resetScore();
            restart();
          }}
          onClose={() => {
            stopReplay();
            setReportState(null);
          }}
          takeUrl={takeUrl}
          takeName={takeName}
          replaying={replaying}
          onReplay={toggleReplay}
        />
      )}

      {test && (
        <LatencyTest
          kind={test}
          volume={prefs.volume}
          avOffsetMs={prefs.avOffsetMs}
          micReady={micOn}
          setVoiceListener={(fn) => (voiceListenerRef.current = fn)}
          onApply={(ms) => (test === "image" ? setAvOffset(ms) : setPref("latencyMs", Math.min(MAX_LATENCY_MS, ms)))}
          onClose={() => setTest(null)}
        />
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V22h2v-3.1a7 7 0 0 0 6-6.9z"
        fill="currentColor"
      />
    </svg>
  );
}
