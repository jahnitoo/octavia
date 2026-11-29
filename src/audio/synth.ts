// Petit synthé additif Web Audio : piano, son doux, orgue.
import { midiToFreq } from "../lib/notes";

export type Timbre = "piano" | "soft" | "organ";

type Partial = [OscillatorType, number, number]; // forme, multiple de fréquence, amplitude

const PARTIALS: Record<Timbre, Partial[]> = {
  piano: [["triangle", 1, 0.75], ["sine", 2, 0.22], ["sine", 3, 0.08], ["sine", 0.5, 0.06]],
  soft: [["sine", 1, 0.9], ["sine", 2, 0.1]],
  organ: [["sine", 1, 0.5], ["sine", 2, 0.3], ["sine", 4, 0.15], ["square", 1, 0.04]],
};

interface ActiveVoice {
  gain: GainNode;
  oscs: OscillatorNode[];
}

export class Synth {
  private voices = new Set<ActiveVoice>();
  timbre: Timbre = "piano";

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  play(midi: number, time: number, duration: number, velocity = 0.5): void {
    const { ctx } = this;
    const freq = midiToFreq(midi);
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = Math.min(9000, freq * (this.timbre === "soft" ? 3 : 7));
    filter.Q.value = 0.4;
    filter.connect(gain);
    gain.connect(this.out);

    const oscs = PARTIALS[this.timbre].map(([type, mult, amp]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g).connect(filter);
      return osc;
    });

    // Les aigus sont un peu atténués pour ne pas agresser.
    const peak = velocity * Math.min(1, 1.25 - (midi - 48) / 80);
    const env = gain.gain;
    const end = time + Math.max(0.05, duration);
    env.setValueAtTime(0, time);
    if (this.timbre === "piano") {
      env.linearRampToValueAtTime(peak, time + 0.006);
      env.setTargetAtTime(peak * 0.25, time + 0.01, 0.35 + 30 / freq);
    } else {
      env.linearRampToValueAtTime(peak * 0.8, time + 0.04);
    }
    env.setTargetAtTime(0, end, this.timbre === "piano" ? 0.09 : 0.05);

    for (const osc of oscs) {
      osc.start(time);
      osc.stop(end + 0.6);
    }
    const voice: ActiveVoice = { gain, oscs };
    this.voices.add(voice);
    oscs[0].onended = () => {
      gain.disconnect();
      this.voices.delete(voice);
    };
  }

  silence(): void {
    const t = this.ctx.currentTime;
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0, t, 0.015);
      for (const osc of v.oscs) {
        try {
          osc.stop(t + 0.08);
        } catch {
          /* déjà arrêté */
        }
      }
    }
  }
}
