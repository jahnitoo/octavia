// Détection de hauteur par autocorrélation (variante ACF2+) avec interpolation parabolique.

const SILENCE_RMS = 0.012;
const CLIP_THRESHOLD = 0.2;
const MAX_FREQ = 1400; // Hz
const MIN_FREQ = 70; // Hz

/** Renvoie la fréquence fondamentale en Hz, ou null si silence / signal non périodique. */
export function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  const size = buf.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / size);
  if (rms < SILENCE_RMS) return null;

  // Rogne début et fin jusqu'au premier passage proche de zéro.
  let start = 0;
  let end = size - 1;
  for (let i = 0; i < size / 2; i++) {
    if (Math.abs(buf[i]) < CLIP_THRESHOLD) {
      start = i;
      break;
    }
  }
  for (let i = 1; i < size / 2; i++) {
    if (Math.abs(buf[size - i]) < CLIP_THRESHOLD) {
      end = size - i;
      break;
    }
  }
  const x = buf.slice(start, end);
  const n = x.length;

  const minLag = Math.floor(sampleRate / MAX_FREQ);
  const maxLag = Math.min(n - 1, Math.floor(sampleRate / MIN_FREQ));
  const acf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
    acf[lag] = sum;
  }

  // Sortir de la première descente, puis chercher le pic principal.
  let d = minLag;
  while (d < maxLag && acf[d] > acf[d + 1]) d++;
  let best = -1;
  let bestLag = -1;
  for (let lag = d; lag <= maxLag; lag++) {
    if (acf[lag] > best) {
      best = acf[lag];
      bestLag = lag;
    }
  }
  if (bestLag <= 0 || best < acf[0] * 0.3) return null;

  const a = acf[bestLag - 1] ?? 0;
  const b = acf[bestLag];
  const c = acf[bestLag + 1] ?? 0;
  const curvature = a - 2 * b + c;
  const shift = curvature !== 0 ? (a - c) / (2 * curvature) : 0;
  return sampleRate / (bestLag + shift);
}
