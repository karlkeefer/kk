import { describe, expect, it } from 'vitest';
import { measure, MouthTracker } from './mouth.ts';

const FRAME_MS = 1000 / 60;

describe('MouthTracker', () => {
  it('opens with the loudness, and shuts in silence', () => {
    const m = new MouthTracker();
    expect(m.update(1000, { level: 0.2, dark: 0.5 })).toBe('wide');
    expect(m.update(1200, { level: 0.05, dark: 0.5 })).toBe('small');
    expect(m.update(1400, { level: 0, dark: 0 })).toBe('shut');
  });

  it('rounds for dark vowels', () => {
    expect(new MouthTracker().update(1000, { level: 0.2, dark: 0.95 })).toBe('round');
  });

  it('opens as wide for a quiet voice, once the loud one is a while ago', () => {
    const m = new MouthTracker();
    m.update(0, { level: 0.5, dark: 0.5 });
    let shape = m.update(100, { level: 0.08, dark: 0.5 });
    expect(shape).toBe('small');
    for (let t = 100; t < 10_000; t += FRAME_MS) shape = m.update(t, { level: 0.08, dark: 0.5 });
    expect(shape).toBe('wide');
  });

  it('holds each shape a moment, so it does not flicker', () => {
    const m = new MouthTracker();
    let changes = 0;
    let last = m.update(1000, { level: 0, dark: 0 });
    for (let i = 1; i <= 60; i++) {
      const shape = m.update(1000 + i * FRAME_MS, { level: i % 2 ? 0.2 : 0, dark: 0.5 });
      if (shape !== last) changes++;
      last = shape;
    }
    expect(changes).toBeGreaterThan(4);
    expect(changes).toBeLessThanOrEqual(15); // 1 s at 70 ms or more a shape
  });
});

describe('measure', () => {
  it('gives the loudness, and the share of the energy that is low', () => {
    const samples = Float32Array.from({ length: 1024 }, (_, i) => (i % 2 ? 0.1 : -0.1));
    const spectrum = new Float32Array(512).fill(-Infinity);
    spectrum[10] = -20; // 470 Hz
    spectrum[40] = -20; // 1875 Hz
    spectrum[400] = 0; // 18.8 kHz, past the voice
    const voice = measure(samples, spectrum, 48000 / 1024);
    expect(voice.level).toBeCloseTo(0.1);
    expect(voice.dark).toBeCloseTo(0.5);
  });

  it('is zero in silence', () => {
    const voice = measure(new Float32Array(1024), new Float32Array(512).fill(-Infinity), 47);
    expect(voice).toEqual({ level: 0, dark: 0 });
  });
});
