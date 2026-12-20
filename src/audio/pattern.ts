// Keef Le Beef's beat, as data: which drum hits to play, when, and how loud.
// Pure, so the pattern can be tested without Web Audio.

import { BEAT_HZ } from '../config.ts';

export type DrumKind = 'kick' | 'hat' | 'snare';

export interface DrumHit {
  kind: DrumKind;
  /** When to play, on the audio clock (seconds). */
  at: number;
  /** Peak gain. */
  volume: number;
}

/** How far ahead of the frame clock to schedule hits, seconds. */
export const LOOKAHEAD = 0.15;
/** Each hover swells from near silent to full over this many seconds. */
export const SWELL_SECONDS = 2.5;

const BEAT = 1 / BEAT_HZ;

/**
 * Schedules the beat in short look-ahead windows. The shader's kick pulses
 * when `t * BEAT_HZ` crosses a whole number, where t is rAF time in seconds,
 * so kicks are scheduled on that same grid to stay in sync with the picture.
 */
export class BeatPattern {
  /** Frame-clock time (s) of the next kick not yet scheduled; 0 = stopped. */
  private nextKick = 0;
  /** Frame-clock time this hover began. */
  private start = 0;
  /** Frame-clock time of this hover's first kick. */
  private firstKick = 0;

  /** Stop; the next `schedule` starts a fresh hover from silence. */
  stop(): void {
    this.nextKick = 0;
  }

  /**
   * Hits due in the next LOOKAHEAD seconds.
   * @param frameTime rAF time, seconds
   * @param audioTime the audio context's currentTime, seconds
   * @param latency the audio output latency, seconds
   */
  schedule(frameTime: number, audioTime: number, latency = 0): DrumHit[] {
    const hits: DrumHit[] = [];
    let k = this.nextKick > frameTime ? this.nextKick : Math.ceil(frameTime * BEAT_HZ) * BEAT;
    if (!this.nextKick) {
      // A new hover begins.
      this.start = frameTime;
      this.firstKick = k;
    }
    for (; k < frameTime + LOOKAHEAD; k += BEAT) {
      const at = audioTime + (k - frameTime) - latency;
      if (at <= audioTime) continue;
      // Each hover starts near silent and swells to full, so the sound never
      // startles anyone.
      const swell = Math.min(1, (k - this.start) / SWELL_SECONDS);
      hits.push({ kind: 'kick', at, volume: 0.11 * Math.max(0.01, swell * swell) });

      // Boots-n-cats: off-beat hats join after one bar, then a snare on beats
      // 2 and 4 from the third bar. Each enters clearly audible and settles
      // to full over a couple of beats.
      const n = Math.round((k - this.firstKick) * BEAT_HZ); // beats since hover
      if (n >= 4) {
        const hat = 0.065 * Math.min(1, 0.6 + (n - 4) * 0.2);
        if (n % 4 === 3) {
          // The last off-beat of each bar is a quick triplet roll.
          for (let r = 0; r < 3; r++) {
            hits.push({ kind: 'hat', at: at + BEAT / 2 + (r * BEAT) / 6, volume: hat * (0.75 + 0.125 * r) });
          }
        } else {
          hits.push({ kind: 'hat', at: at + BEAT / 2, volume: hat });
        }
      }
      if (n >= 8 && n % 2) {
        hits.push({ kind: 'snare', at, volume: 0.095 * Math.min(1, 0.7 + (n - 9) * 0.15) });
      }
    }
    this.nextKick = k;
    return hits;
  }
}
