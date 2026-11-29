// Capture horodatée de la voix et fenêtres d'évaluation décalées de la latence.
//
// Pourquoi : la note part du moteur audio à l'instant T, mais l'oreille l'entend à T + latence de sortie
// (casque Bluetooth : 150 à 300 ms), le chanteur réagit, puis le micro ajoute sa propre latence.
// On évalue donc chaque note sur [début + latence, fin + latence] au lieu de [début, fin].

export interface PitchSample {
  /** performance.now() de la trame micro. */
  t: number;
  /** Hauteur MIDI fractionnaire. */
  midi: number;
}

export interface NoteWindow {
  rep: number;
  idx: number;
  target: number;
  start: number;
  end: number | null;
  createdAt: number;
  /** Durée prévue (ms) tant que la fin n'est pas connue : sert à placer la voix dans le piano-roll. */
  expectedMs: number;
}

/** Latence max réglable dans l'UI. */
export const MAX_LATENCY_MS = 2000;
const KEEP_MS = 8000;
const STALE_WINDOW_MS = 15000;

export class CaptureTimeline {
  private samples: PitchSample[] = [];
  private windows: NoteWindow[] = [];

  push(t: number, midi: number): void {
    this.samples.push({ t, midi });
    const limit = t - KEEP_MS;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop].t < limit) drop++;
    if (drop) this.samples.splice(0, drop);
  }

  /** La note vient de partir du moteur : sa fenêtre s'ouvrira dans `latencyMs`. */
  open(rep: number, idx: number, target: number, now: number, latencyMs: number, expectedMs: number): void {
    this.windows = this.windows.filter((w) => now - w.createdAt < STALE_WINDOW_MS);
    this.windows.push({ rep, idx, target, start: now + latencyMs, end: null, createdAt: now, expectedMs });
  }

  /** Fin de la note côté moteur. Renvoie la fenêtre fermée, à évaluer une fois `end` passé. */
  close(rep: number, idx: number, now: number, latencyMs: number): NoteWindow | null {
    for (let i = this.windows.length - 1; i >= 0; i--) {
      const w = this.windows[i];
      if (w.rep === rep && w.idx === idx && w.end === null) {
        w.end = now + latencyMs;
        return w;
      }
    }
    return null;
  }

  /** Retire la fenêtre et renvoie les hauteurs captées, ou null si elle a été annulée (saut, arrêt). */
  collect(w: NoteWindow): number[] | null {
    if (!this.windows.includes(w)) return null;
    this.windows = this.windows.filter((x) => x !== w);
    const end = w.end ?? Infinity;
    return this.samples.filter((s) => s.t >= w.start && s.t <= end).map((s) => s.midi);
  }

  /** Fenêtre active à l'instant `t` et avancement dans la note (0 à 1), latence incluse. */
  windowAt(t: number): { w: NoteWindow; progress: number } | null {
    for (let i = this.windows.length - 1; i >= 0; i--) {
      const w = this.windows[i];
      const end = w.end ?? w.start + w.expectedMs;
      if (t >= w.start && t <= end) return { w, progress: (t - w.start) / Math.max(1, end - w.start) };
    }
    return null;
  }

  /** Note attendue à l'instant `now`, latence incluse (pour l'accordeur). */
  targetAt(now: number): number | null {
    for (let i = this.windows.length - 1; i >= 0; i--) {
      const w = this.windows[i];
      if (now >= w.start && now <= (w.end ?? Infinity)) return w.target;
    }
    return null;
  }

  clearWindows(): void {
    this.windows = [];
  }

  clear(): void {
    this.windows = [];
    this.samples = [];
  }
}
