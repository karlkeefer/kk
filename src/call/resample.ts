// The call's sound at the sound card's rate and at the server's (24 kHz), both
// ways. The page converts it itself, inside one audio graph at the card's own
// rate, because Firefox cancels the page's own sound out of the microphone
// only then. No browser API here, so the worklet and the tests share it.

export const RATE = 24000;

/**
 * Turns the microphone's samples into the server's, each the average of those
 * it covers, which also takes out most of what's too high for the rate.
 */
export class Down {
  private sum = 0;
  private have = 0;
  private readonly step: number;

  constructor(from: number, to = RATE) {
    this.step = from / to;
  }

  push(input: Float32Array): number[] {
    const out: number[] = [];
    for (const s of input) {
      let left = 1;
      while (this.have + left >= this.step) {
        const take = this.step - this.have;
        out.push((this.sum + s * take) / this.step);
        left -= take;
        this.sum = this.have = 0;
      }
      this.sum += s * left;
      this.have += left;
    }
    return out;
  }
}

/** How loud speech is while turned down, and how long the change takes. */
const DOWN = 0.2;
const FADE_SECONDS = 0.06;

/** Holds speech until it's played, and draws it out at the card's rate. */
export class Player {
  paused = false;
  /** Quieter, while the visitor may be speaking. */
  down = false;
  private gain = 1;
  private readonly fade: number;
  private chunks: Int16Array[] = [];
  private at = 0; // in the first chunk, in samples, with a fraction
  private readonly step: number;

  constructor(to: number, from = RATE) {
    this.step = from / to;
    this.fade = (1 - DOWN) / (FADE_SECONDS * to);
  }

  push(pcm: Int16Array): void {
    if (pcm.length) this.chunks.push(pcm);
  }

  clear(): void {
    this.chunks = [];
    this.at = 0;
  }

  get empty(): boolean {
    return this.chunks.length === 0;
  }

  /** Fill `out` with what's next, and silence once there's no more. */
  pull(out: Float32Array): void {
    out.fill(0);
    if (this.paused) return;
    for (let i = 0; i < out.length; i++) {
      const chunk = this.chunks[0];
      if (!chunk) break;
      this.gain = this.down ? Math.max(DOWN, this.gain - this.fade) : Math.min(1, this.gain + this.fade);
      const n = Math.floor(this.at);
      const a = chunk[n]!;
      const b = chunk[n + 1] ?? this.chunks[1]?.[0] ?? a;
      out[i] = (this.gain * (a + (b - a) * (this.at - n))) / 32768;
      this.at += this.step;
      for (let c = this.chunks[0]; c && this.at >= c.length; c = this.chunks[0]) {
        this.at -= c.length;
        this.chunks.shift();
      }
    }
    if (this.empty) this.at = 0;
    // Nothing is playing for it to fade.
    if (this.empty) this.gain = this.down ? DOWN : 1;
  }
}

/** 16-bit samples of floating ones. */
export function toPCM(samples: number[]): Int16Array<ArrayBuffer> {
  return Int16Array.from(samples, (s) => Math.max(-32768, Math.min(32767, Math.round(s * 32768))));
}
