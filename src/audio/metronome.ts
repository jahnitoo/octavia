// Métronome de test : clics planifiés sur l'horloge audio, chaque clic renvoyé avec son heure en performance.now().
//
// L'heure renvoyée est celle où le moteur audio traite le clic, la même référence que l'affichage des notes
// pendant un exercice. L'écart entre ce moment et le tap mesure donc ce que la synchro doit compenser.

const LOOKAHEAD_S = 0.15;
const TICK_MS = 25;

export class Metronome {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private next = 0;
  private beat = 0;

  constructor(
    private bpm: number,
    private volume: number,
    private onClick: (perfTime: number, beat: number) => void,
  ) {}

  async start(): Promise<void> {
    const Ctor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: "interactive" });
    this.ctx = ctx;
    await ctx.resume();
    this.next = ctx.currentTime + 0.3;
    this.beat = 0;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const interval = 60 / this.bpm;
    while (this.next < ctx.currentTime + LOOKAHEAD_S) {
      this.click(this.next, this.beat % 4 === 0);
      // Conversion horloge audio -> performance.now(), au moment de la planification.
      const perf = performance.now() + (this.next - ctx.currentTime) * 1000;
      this.onClick(perf, this.beat);
      this.next += interval;
      this.beat++;
    }
  }

  private click(time: number, accent: boolean): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 2000 : 1400;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.35 * this.volume, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
