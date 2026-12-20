import { describe, expect, it } from 'vitest';
import { BeatPlayer, type BeatPlayerEnv } from './beat.ts';

/** Just enough of an AudioContext to count the voices started. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: AudioContextState = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  baseLatency = 0;
  outputLatency = 0;
  destination = {};
  started = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  private node() {
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    return {
      frequency: param(),
      gain: param(),
      Q: param(),
      connect() {},
      start: () => this.started++,
      stop() {},
    };
  }
  createOscillator() {
    return this.node();
  }
  createGain() {
    return this.node();
  }
  createBiquadFilter() {
    return this.node();
  }
  createBufferSource() {
    return this.node();
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
}

function setup(hasBeenActive = false) {
  FakeAudioContext.instances = [];
  const env: BeatPlayerEnv = {
    AudioContext: FakeAudioContext as unknown as BeatPlayerEnv['AudioContext'],
    hasBeenActive: () => hasBeenActive,
  };
  return new BeatPlayer(env);
}

/** Run `frames` frames at 60fps; returns the context, if one was made. */
function hover(player: BeatPlayer, frames: number, playing = true) {
  for (let i = 0; i < frames; i++) {
    const ctx = FakeAudioContext.instances[0];
    if (ctx) ctx.currentTime = 100 + i / 60;
    player.update(10_000 + (i * 1000) / 60, playing);
  }
  return FakeAudioContext.instances[0];
}

describe('BeatPlayer', () => {
  it('stays silent until the visitor has interacted with the page', () => {
    const player = setup(false);
    expect(hover(player, 120)).toBeUndefined();
  });

  it('plays from hover once the visitor has clicked somewhere', async () => {
    const player = setup(true);
    hover(player, 1); // creates and resumes the context
    await Promise.resolve();
    const ctx = hover(player, 120)!;
    expect(ctx.state).toBe('running');
    expect(ctx.started).toBeGreaterThan(0);
  });

  it('unlocks on the first pointerdown or keydown', () => {
    const player = setup(false);
    const target = new EventTarget();
    player.listen(target);
    target.dispatchEvent(new Event('keydown'));
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0]!.state).toBe('running');
    target.dispatchEvent(new Event('pointerdown'));
    expect(FakeAudioContext.instances).toHaveLength(1);
  });

  it('plays nothing while not hovering', () => {
    const player = setup(true);
    player.unlock();
    expect(hover(player, 120, false)!.started).toBe(0);
  });

  it('does nothing without Web Audio', () => {
    const player = new BeatPlayer({ AudioContext: undefined, hasBeenActive: () => true });
    expect(() => {
      player.unlock();
      player.update(1000, true);
    }).not.toThrow();
  });

  it('waits for the context to be running', () => {
    const player = setup(true);
    player.unlock();
    const ctx = FakeAudioContext.instances[0]!;
    ctx.state = 'suspended';
    expect(hover(player, 60)!.started).toBe(0);
  });
});
