// Séquenceur : planifie les notes en avance (lookahead) sur l'horloge Web Audio
// et renvoie à l'UI des événements synchronisés sur le son.
import type { Exercise } from "../lib/exercises";
import { Synth, type Timbre } from "./synth";

const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;
const TAIL_BEATS = 1;

export interface PlayerSettings {
  exercise: Exercise;
  roots: number[];
  bpm: number;
  speed: number;
  introChord: boolean;
  loop: boolean;
  timbre: Timbre;
  volume: number;
  /**
   * Synchro image / son en ms. > 0 : l'affichage est retardé (le son arrive tard, casque Bluetooth).
   * < 0 : le son est retardé (l'image arrive tard, écran ou vidéoprojecteur lent).
   */
  avOffsetMs: number;
}

export type PlayState = "idle" | "playing" | "paused";

export interface UiEvent {
  type: "rep" | "chord" | "note" | "noteoff" | "end";
  repIndex: number;
  root: number;
  noteIndex?: number;
  midi?: number;
}

interface TimelineEvent {
  beat: number;
  dur: number;
  midis: number[];
  kind: "chord" | "note";
  noteIndex?: number;
}

function buildTimeline(ex: Exercise, root: number, introChord: boolean) {
  const events: TimelineEvent[] = [];
  let beat = 0;
  if (introChord) {
    const third = ex.mode === "major" ? 4 : 3;
    events.push({ beat: 0, dur: 1.75, midis: [root - 12, root, root + third, root + 7], kind: "chord" });
    beat = 2;
  }
  ex.notes.forEach((n, i) => {
    events.push({ beat, dur: n.d * ex.articulation, midis: [root + n.s], kind: "note", noteIndex: i });
    beat += n.d;
  });
  return { events, length: beat + TAIL_BEATS };
}

export class Player {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  /** Copie de la sortie du piano, pour l'enregistrement de la prise. */
  private tap!: MediaStreamAudioDestinationNode;
  private synth!: Synth;
  private timer: number | null = null;
  private raf = 0;
  private repIndex = 0;
  private timeline: TimelineEvent[] = [];
  private repLength = 0;
  private evIdx = 0;
  private repStartBeat = 0;
  // Ancre temps/temps musical : permet de changer de tempo en cours de route sans saut.
  private anchorTime = 0;
  private anchorBeat = 0;
  private finished = false;
  private pending: { time: number; ev: UiEvent }[] = [];

  state: PlayState = "idle";
  onUi: (ev: UiEvent) => void = () => {};
  onState: (s: PlayState) => void = () => {};

  constructor(private s: PlayerSettings) {}

  private ensureCtx(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: "interactive" });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = this.s.volume;
    this.master.connect(comp).connect(ctx.destination);
    this.tap = ctx.createMediaStreamDestination();
    comp.connect(this.tap);
    this.synth = new Synth(ctx, this.master);
    this.synth.timbre = this.s.timbre;
    this.ctx = ctx;
    return ctx;
  }

  /** Flux audio du piano (créé au besoin). */
  get outputStream(): MediaStream {
    this.ensureCtx();
    return this.tap.stream;
  }

  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  /** Décalage appliqué aux événements d'affichage, en secondes. */
  private get uiShift(): number {
    return Math.max(0, this.s.avOffsetMs) / 1000;
  }

  /** Décalage appliqué au son, en secondes. */
  private get audioShift(): number {
    return Math.max(0, -this.s.avOffsetMs) / 1000;
  }

  private get spb(): number {
    return 60 / (this.s.bpm * this.s.speed);
  }

  private beatToTime(beat: number): number {
    return this.anchorTime + (beat - this.anchorBeat) * this.spb;
  }

  private timeToBeat(time: number): number {
    return this.anchorBeat + (time - this.anchorTime) / this.spb;
  }

  update(patch: Partial<PlayerSettings>): void {
    const tempoChanged =
      (patch.bpm !== undefined && patch.bpm !== this.s.bpm) ||
      (patch.speed !== undefined && patch.speed !== this.s.speed);
    if (tempoChanged && this.ctx && this.state !== "idle") {
      // Ré-ancre avec l'ancien tempo avant de basculer sur le nouveau.
      const now = this.ctx.currentTime;
      const t = Math.max(now, this.anchorTime);
      this.anchorBeat = this.timeToBeat(t);
      this.anchorTime = t;
    }
    const exerciseChanged = patch.exercise !== undefined && patch.exercise !== this.s.exercise;
    const rootsChanged = patch.roots !== undefined && patch.roots.join() !== this.s.roots.join();
    this.s = { ...this.s, ...patch };
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.s.volume, this.ctx.currentTime, 0.02);
      this.synth.timbre = this.s.timbre;
    }
    if ((exerciseChanged || rootsChanged) && this.state !== "idle") {
      this.jump(Math.min(this.repIndex, this.s.roots.length - 1));
    }
  }

  async play(repIndex: number = this.state === "idle" ? 0 : this.repIndex): Promise<void> {
    const ctx = this.ensureCtx();
    if (this.state === "paused" && repIndex === this.repIndex) {
      await ctx.resume();
      this.setState("playing");
      return;
    }
    await ctx.resume();
    this.setState("playing");
    this.jump(repIndex);
  }

  async pause(): Promise<void> {
    if (!this.ctx || this.state !== "playing") return;
    await this.ctx.suspend();
    this.setState("paused");
  }

  stop(): void {
    this.clearTimer();
    this.synth?.silence();
    this.pending = [];
    this.repIndex = 0;
    this.setState("idle");
  }

  jump(repIndex: number): void {
    const clamped = Math.max(0, Math.min(repIndex, this.s.roots.length - 1));
    if (!this.ctx) {
      this.repIndex = clamped;
      return;
    }
    this.clearTimer();
    this.synth.silence();
    this.pending = [];
    this.finished = false;
    this.repIndex = clamped;
    this.anchorTime = this.ctx.currentTime + 0.06;
    this.anchorBeat = 0;
    this.repStartBeat = 0;
    this.loadRep();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.dispatch);
  }

  get currentRep(): number {
    return this.repIndex;
  }

  private loadRep(): void {
    const root = this.s.roots[this.repIndex];
    const { events, length } = buildTimeline(this.s.exercise, root, this.s.introChord);
    this.timeline = events;
    this.repLength = length;
    this.evIdx = 0;
    this.queue(this.beatToTime(this.repStartBeat) + this.uiShift, { type: "rep", repIndex: this.repIndex, root });
  }

  private tick(): void {
    const horizon = this.ctx!.currentTime + LOOKAHEAD_S;
    while (!this.finished) {
      if (this.evIdx >= this.timeline.length) {
        const nextStart = this.repStartBeat + this.repLength;
        const t = this.beatToTime(nextStart);
        if (t > horizon) break;
        this.repStartBeat = nextStart;
        if (!this.s.loop) this.repIndex++;
        if (this.repIndex >= this.s.roots.length) {
          this.finished = true;
          this.repIndex = this.s.roots.length - 1;
          this.queue(t + this.uiShift + this.audioShift, { type: "end", repIndex: this.repIndex, root: this.s.roots[this.repIndex] });
          break;
        }
        this.loadRep();
        continue;
      }
      const ev = this.timeline[this.evIdx];
      const t = this.beatToTime(this.repStartBeat + ev.beat);
      if (t > horizon) break;
      const dur = ev.dur * this.spb;
      const velocity = ev.kind === "chord" ? 0.22 : 0.5;
      for (const m of ev.midis) this.synth.play(m, t + this.audioShift, dur, velocity);
      const root = this.s.roots[this.repIndex];
      const ui = t + this.uiShift;
      this.queue(ui, { type: ev.kind, repIndex: this.repIndex, root, noteIndex: ev.noteIndex, midi: ev.midis[0] });
      if (ev.kind === "note") {
        this.queue(ui + dur, { type: "noteoff", repIndex: this.repIndex, root, noteIndex: ev.noteIndex });
      }
      this.evIdx++;
    }
  }

  private queue(time: number, ev: UiEvent): void {
    this.pending.push({ time, ev });
    this.pending.sort((a, b) => a.time - b.time);
  }

  /** Boucle rAF : délivre à l'UI les événements dont l'heure audio est passée. */
  private dispatch = (): void => {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    while (this.pending.length && this.pending[0].time <= now) {
      const { ev } = this.pending.shift()!;
      this.onUi(ev);
      if (ev.type === "end") {
        this.clearTimer();
        this.setState("idle");
        return;
      }
    }
    if (this.state !== "idle") this.raf = requestAnimationFrame(this.dispatch);
  };

  private clearTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    cancelAnimationFrame(this.raf);
  }

  private setState(s: PlayState): void {
    this.state = s;
    this.onState(s);
  }

  // Le clavier a son propre contexte audio : il reste jouable quand l'exercice est en pause
  // (le contexte de l'exercice est alors suspendu).
  private keysCtx: AudioContext | null = null;
  private keysSynth!: Synth;
  private keysGain!: GainNode;

  private ensureKeys(): AudioContext {
    if (this.keysCtx) return this.keysCtx;
    const Ctor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: "interactive" });
    this.keysGain = ctx.createGain();
    this.keysGain.gain.value = this.s.volume;
    this.keysGain.connect(ctx.destination);
    this.keysSynth = new Synth(ctx, this.keysGain);
    this.keysCtx = ctx;
    return ctx;
  }

  /** Note de référence brève (calibrage, clavier au clavier d'ordi). */
  preview(midi: number): void {
    const ctx = this.ensureKeys();
    ctx.resume();
    this.keysSynth.timbre = this.s.timbre;
    this.keysGain.gain.value = this.s.volume;
    this.keysSynth.play(midi, ctx.currentTime + 0.01, 0.6, 0.5);
  }

  /** Touche maintenue : sonne jusqu'au relâchement. N'avance jamais l'exercice. */
  holdKey(midi: number): () => void {
    const ctx = this.ensureKeys();
    ctx.resume();
    this.keysSynth.timbre = this.s.timbre;
    this.keysGain.gain.value = this.s.volume;
    return this.keysSynth.hold(midi, 0.5);
  }

  destroy(): void {
    this.clearTimer();
    this.ctx?.close();
    this.keysCtx?.close();
  }
}
