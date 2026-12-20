// Plays Keef Le Beef's beat while that link is active.
//
// Browsers only allow sound after a click or key press, so the audio context
// is unlocked on the first one; hovering before that stays silent.

import { BeatPattern } from './pattern.ts';
import { DrumSynth } from './synth.ts';

type AudioContextCtor = new () => AudioContext;

export interface BeatPlayerEnv {
  /** The AudioContext constructor, if the browser has one. */
  AudioContext: AudioContextCtor | undefined;
  /** Whether the visitor has already clicked or pressed a key on the page. */
  hasBeenActive: () => boolean;
}

export function browserBeatEnv(): BeatPlayerEnv {
  const g = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return {
    AudioContext: g.AudioContext ?? g.webkitAudioContext,
    hasBeenActive: () => navigator.userActivation?.hasBeenActive ?? false,
  };
}

export class BeatPlayer {
  private ctx: AudioContext | null = null;
  private synth: DrumSynth | null = null;
  private readonly pattern = new BeatPattern();

  constructor(private readonly env: BeatPlayerEnv) {}

  /** Listen for the first click or key press, which lets audio start. */
  listen(target: EventTarget): void {
    const unlock = () => this.unlock();
    target.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    target.addEventListener('keydown', unlock, true);
  }

  /** Create or resume the audio context. Only works after a user gesture. */
  unlock(): void {
    const AC = this.env.AudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC();
      this.synth = new DrumSynth(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /**
   * Call every frame. Schedules the next few hits while `playing`, and resets
   * so the next hover starts quietly when not.
   * @param now rAF timestamp, ms
   */
  update(now: number, playing: boolean): void {
    // A visitor who already clicked or tapped the page can be heard from hover.
    if (playing && !this.ctx && this.env.hasBeenActive()) this.unlock();
    const { ctx, synth } = this;
    if (!playing || !ctx || !synth || ctx.state !== 'running') {
      this.pattern.stop();
      return;
    }
    const latency = ctx.outputLatency || ctx.baseLatency || 0;
    for (const hit of this.pattern.schedule(now / 1000, ctx.currentTime, latency)) synth.play(hit);
  }
}
