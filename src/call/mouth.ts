// Turns the sound of the voice into mouth shapes, from what is playing right
// now: how loud it is, and how dark (vowels like "oh" keep their energy low).

import type { Mouth } from './face.ts';

export interface Voice {
  /** Loudness: the root mean square of the samples, 0..1. */
  level: number;
  /** The share of the voice's energy below about 700 Hz, 0..1. */
  dark: number;
}

/** Shapes last at least this long, or the mouth flickers. */
const HOLD_MS = 70;
/** Quieter than this is silence, whatever came before. */
const SILENCE = 0.006;

export class MouthTracker {
  private shape: Mouth = 'shut';
  private since = -Infinity;
  /** The loudest lately, so quiet and loud voices open the mouth alike. */
  private peak = 0.05;
  private last = 0;

  /** @param now ms */
  update(now: number, voice: Voice): Mouth {
    const dt = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    this.peak = Math.max(voice.level, 0.05, this.peak * Math.exp(-dt / 4000));
    const next = this.pick(voice);
    if (next !== this.shape && now - this.since >= HOLD_MS) {
      this.shape = next;
      this.since = now;
    }
    return this.shape;
  }

  private pick({ level, dark }: Voice): Mouth {
    const loud = level / this.peak;
    if (level < SILENCE || loud < 0.12) return 'shut';
    if (loud < 0.38) return 'small';
    return dark > 0.86 ? 'round' : 'wide';
  }
}

/**
 * Measure a moment of sound.
 * @param samples the waveform, -1..1
 * @param spectrum the same moment's energy per frequency bin, in dB
 * @param binHz the width of a bin
 */
export function measure(samples: Float32Array, spectrum: Float32Array, binHz: number): Voice {
  let sum = 0;
  for (const s of samples) sum += s * s;
  let low = 0;
  let all = 0;
  const end = Math.min(spectrum.length, Math.ceil(4000 / binHz));
  for (let i = Math.ceil(100 / binHz); i < end; i++) {
    const energy = 10 ** (spectrum[i]! / 10);
    all += energy;
    if (i * binHz < 700) low += energy;
  }
  return { level: Math.sqrt(sum / samples.length), dark: all > 0 ? low / all : 0 };
}
