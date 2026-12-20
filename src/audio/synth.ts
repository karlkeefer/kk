// Synthesized drum voices for Keef Le Beef's beat, built from Web Audio
// oscillators and filtered noise: no samples to download.

import type { DrumHit } from './pattern.ts';

export class DrumSynth {
  private noise: AudioBuffer | null = null;

  constructor(private readonly ctx: BaseAudioContext) {}

  play(hit: DrumHit): void {
    switch (hit.kind) {
      case 'kick':
        return this.kick(hit.at, hit.volume);
      case 'hat':
        return this.hat(hit.at, hit.volume);
      case 'snare':
        return this.snare(hit.at, hit.volume);
    }
  }

  /**
   * A deep sine body, plus an overtone and a soft click so laptop and phone
   * speakers (which can't play much below ~100 Hz) still carry the beat.
   */
  kick(at: number, vol: number): void {
    this.voice(at, 'sine', 110, 45, vol, 0.4);
    this.voice(at, 'triangle', 220, 90, vol * 0.45, 0.2);
    this.voice(at, 'sine', 1400, 300, vol * 0.12, 0.03);
  }

  hat(at: number, vol: number): void {
    this.hiss(at, 'highpass', 7500, 0.7, vol, 0.05);
  }

  snare(at: number, vol: number): void {
    this.hiss(at, 'bandpass', 1800, 0.8, vol, 0.16);
    this.voice(at, 'triangle', 200, 150, vol * 0.5, 0.1);
  }

  /** One voice: a pitch-dropping oscillator with a fast attack, decaying out. */
  private voice(at: number, type: OscillatorType, f0: number, f1: number, vol: number, len: number): void {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, at);
    osc.frequency.exponentialRampToValueAtTime(f1, at + len * 0.4);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + len + 0.05);
  }

  /** Filtered white noise with a fast attack: the body of hats and snares. */
  private hiss(at: number, type: BiquadFilterType, freq: number, q: number, vol: number, len: number): void {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = this.noiseBuffer();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    // Start at a random point in the buffer so repeated hits don't sound identical.
    src.start(at, Math.random() * 0.5);
    src.stop(at + len + 0.05);
  }

  /** One second of white noise, made once. */
  private noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const { sampleRate } = this.ctx;
      this.noise = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }
}
