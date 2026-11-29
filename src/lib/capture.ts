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
  open(rep: number, idx: number, target: number, now: number, latencyMs: number): void {
    this.windows = this.windows.filter((w) => now - w.createdAt < STALE_WINDOW_MS);
    this.windows.push({ rep, idx, target, start: now + latencyMs, end: null, createdAt: now });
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

  /** Note attendue à l'instant `now`, latence incluse (pour l'accordeur). */
  targetAt(now: number): number | null {
    for (let i = this.windows.length - 1; i >= 0; i--) {
      const w = this.windows[i];
      if (now >= w.start && now <= (w.end ?? Infinity)) return w.target;
    }
    return null;
  }

  samplesSince(t: number): PitchSample[] {
    return this.samples.filter((s) => s.t >= t);
  }

  clearWindows(): void {
    this.windows = [];
  }

  clear(): void {
    this.windows = [];
    this.samples = [];
  }
}

/**
 * Mesure de latence : instant où la voix se cale sur la note jouée à `playedAt`.
 * Critère : 3 trames consécutives à moins de 1,5 demi-ton de la note (octave libre).
 */
export function detectOnset(samples: PitchSample[], note: number, playedAt: number, maxMs = MAX_LATENCY_MS + 500): number | null {
  const near = (m: number) => {
    const d = (((m - note) % 12) + 18) % 12 - 6; // écart ramené dans [-6, 6[
    return Math.abs(d) <= 1.5;
  };
  for (let i = 0; i + 2 < samples.length; i++) {
    const s = samples[i];
    if (s.t < playedAt) continue;
    if (s.t > playedAt + maxMs) break;
    if (near(s.midi) && near(samples[i + 1].midi) && near(samples[i + 2].midi)) return s.t - playedAt;
  }
  return null;
}

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}
