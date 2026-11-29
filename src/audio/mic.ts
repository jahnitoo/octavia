// Accès micro + boucle d'analyse. Traduit les erreurs navigateur en codes exploitables par l'UI.
import { detectPitch } from "./pitch";

export type MicErrorCode = "iframe" | "insecure" | "denied" | "system" | "notfound" | "busy" | "unknown";

export class MicError extends Error {
  constructor(public code: MicErrorCode, public detail = "") {
    super(code);
  }
}

export async function getMicPermission(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({ name: "microphone" as PermissionName })).state;
  } catch {
    return null;
  }
}

export async function listInputs(): Promise<MediaDeviceInfo[]> {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  } catch {
    return [];
  }
}

/** freq en Hz (null = rien de chanté), level entre 0 et 1. */
/** freq en Hz (null = rien de chanté), level entre 0 et 1, t = performance.now() de la trame. */
export type FrameHandler = (freq: number | null, level: number, t: number) => void;

export class Mic {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private raf = 0;
  private monitor: GainNode | null = null;
  private monitorLevel = 0;

  /**
   * `echoCancellation` : à false avec un casque. À true, l'annulation d'écho du navigateur
   * retire le piano du signal micro mais écrase aussi la voix pendant la lecture.
   */
  async start(onFrame: FrameHandler, deviceId?: string, echoCancellation = false): Promise<void> {
    // Contexte créé tout de suite, dans le geste utilisateur, pour éviter l'autoplay policy.
    // "interactive" : tampon le plus court possible, important pour le retour voix.
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    ctx.resume();

    const inIframe = window.self !== window.top;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.stop();
      throw new MicError(inIframe ? "iframe" : "insecure");
    }

    const device: MediaTrackConstraints = deviceId ? { deviceId: { exact: deviceId } } : {};
    // Le traitement vocal du navigateur (bruit, gain auto) fausse la détection de hauteur : tout est coupé,
    // sauf l'annulation d'écho si l'utilisateur chante sans casque.
    const processing: MediaTrackConstraints = {
      echoCancellation,
      noiseSuppression: false,
      autoGainControl: false,
    };
    try {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...device, ...processing } });
      } catch (e) {
        const err = e as DOMException;
        if (err.name !== "OverconstrainedError" && err.name !== "TypeError") throw e;
        // Repli sans contraintes de périphérique, mais en gardant les réglages de traitement
        // (sinon le navigateur réactive tout par défaut).
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? device : processing });
      }
    } catch (e) {
      this.stop();
      const err = e as DOMException;
      const detail = `${err.name}${err.message ? " : " + err.message : ""}`;
      if (inIframe && err.name === "NotAllowedError") throw new MicError("iframe", detail);
      if (err.name === "NotAllowedError" || err.name === "SecurityError") {
        throw new MicError(/system/i.test(err.message) ? "system" : "denied", detail);
      }
      if (err.name === "NotFoundError" || err.name === "OverconstrainedError") throw new MicError("notfound", detail);
      if (err.name === "NotReadableError" || err.name === "AbortError") throw new MicError("busy", detail);
      throw new MicError("unknown", detail);
    }

    await ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(this.stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    // Retour voix dans le casque (coupé par défaut).
    this.monitor = ctx.createGain();
    this.monitor.gain.value = this.monitorLevel;
    source.connect(this.monitor).connect(ctx.destination);
    const buf = new Float32Array(analyser.fftSize);
    const sampleRate = ctx.sampleRate;

    const loop = () => {
      if (ctx.state === "suspended") ctx.resume();
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
      onFrame(detectPitch(buf, sampleRate), Math.min(1, peak * 2.5), performance.now());
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  /** Ce que le navigateur a réellement appliqué (il peut ignorer la demande). */
  get echoCancellationActive(): boolean | null {
    const v = this.stream?.getAudioTracks()[0]?.getSettings().echoCancellation;
    return typeof v === "boolean" ? v : null;
  }

  /** Flux brut du micro (pour l'enregistrement de la prise). */
  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  get label(): string {
    return this.stream?.getAudioTracks()[0]?.label ?? "";
  }

  /** Volume du retour de la voix dans le casque, 0 = coupé. */
  setMonitor(level: number): void {
    this.monitorLevel = Math.max(0, Math.min(1.5, level));
    if (this.monitor && this.ctx) this.monitor.gain.setTargetAtTime(this.monitorLevel, this.ctx.currentTime, 0.03);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.stream = null;
    this.monitor = null;
  }
}
