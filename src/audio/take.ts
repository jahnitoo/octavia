// Prise audio de l'exercice en cours : voix + piano mélangés, en mémoire uniquement.
// Une seule prise à la fois, effacée dès qu'une nouvelle lecture démarre.

function pickMime(): string | undefined {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
}

export function takeExtension(mime: string): string {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export class TakeRecorder {
  private ctx: AudioContext | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopTimer: number | null = null;
  private url: string | null = null;
  mime = "audio/webm";

  /** Appelé avec l'URL de la prise prête, ou null quand elle est effacée. */
  onChange: (url: string | null) => void = () => {};

  static supported(): boolean {
    return typeof MediaRecorder !== "undefined";
  }

  /**
   * Démarre une nouvelle prise (efface la précédente).
   * `pianoDelayMs` recale le piano sur la voix, qui arrive en retard (latence casque + réaction + micro).
   */
  start(voice: MediaStream, piano: MediaStream | null, pianoDelayMs: number): void {
    this.clear();
    if (!TakeRecorder.supported()) return;
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    const dest = ctx.createMediaStreamDestination();

    ctx.createMediaStreamSource(voice).connect(dest);
    if (piano) {
      const delay = ctx.createDelay(3);
      delay.delayTime.value = Math.max(0, Math.min(2.9, pianoDelayMs / 1000));
      const gain = ctx.createGain();
      gain.gain.value = 0.6; // le piano accompagne, la voix reste devant
      ctx.createMediaStreamSource(piano).connect(delay).connect(gain).connect(dest);
    }

    const mime = pickMime();
    const rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
    this.mime = rec.mimeType || mime || "audio/webm";
    this.chunks = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    rec.onstop = () => {
      if (this.rec !== rec) return; // prise effacée entre-temps
      const blob = new Blob(this.chunks, { type: this.mime });
      this.url = URL.createObjectURL(blob);
      this.rec = null;
      this.ctx?.close().catch(() => {});
      this.ctx = null;
      this.onChange(this.url);
    };
    this.rec = rec;
    rec.start(250);
  }

  /** Arrête la prise après `tailMs` (la voix des dernières notes arrive en retard). */
  stop(tailMs = 0): void {
    if (!this.rec || this.rec.state === "inactive" || this.stopTimer !== null) return;
    const rec = this.rec;
    this.stopTimer = window.setTimeout(() => {
      this.stopTimer = null;
      if (rec.state !== "inactive") rec.stop();
    }, tailMs);
  }

  get recording(): boolean {
    return !!this.rec && this.rec.state === "recording";
  }

  /** Efface tout : prise en cours et prise terminée. */
  clear(): void {
    if (this.stopTimer !== null) clearTimeout(this.stopTimer);
    this.stopTimer = null;
    const rec = this.rec;
    this.rec = null;
    if (rec && rec.state !== "inactive") rec.stop();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.chunks = [];
    if (this.url) URL.revokeObjectURL(this.url);
    const had = this.url !== null;
    this.url = null;
    if (had) this.onChange(null);
  }
}
