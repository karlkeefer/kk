import { describe, expect, it } from 'vitest';
import { MAX_DPR, MAX_PIXELS, MOON_CENTER, MOON_RADIUS } from './config.ts';
import { bufferSize, sceneLayout } from './layout.ts';

describe('sceneLayout', () => {
  it('matches the photo exactly at its own aspect ratio', () => {
    const l = sceneLayout(1920, 1280);
    expect(l.moon[0]).toBeCloseTo(MOON_CENTER[0]);
    expect(l.moon[1]).toBeCloseTo(MOON_CENTER[1]);
    expect(l.moonRadius).toBeCloseTo(MOON_RADIUS);
  });

  it('crops top and bottom on wide screens, which enlarges the moon', () => {
    const l = sceneLayout(2560, 1080); // 2.37:1, wider than the 1.5:1 photo
    const f = 1.5 / (2560 / 1080);
    expect(l.moon[0]).toBeCloseTo(MOON_CENTER[0]);
    expect(l.moon[1]).toBeCloseTo((MOON_CENTER[1] - 0.5) / f + 0.5);
    expect(l.moonRadius).toBeCloseTo(MOON_RADIUS / f);
    expect(l.moonRadius).toBeGreaterThan(MOON_RADIUS);
  });

  it('crops from the left on narrow screens, keeping the right edge', () => {
    const l = sceneLayout(390, 844); // phone, portrait
    const g = 390 / 844 / 1.5;
    expect(l.moon[0]).toBeCloseTo((MOON_CENTER[0] - 1 + g) / g);
    expect(l.moon[1]).toBeCloseTo(MOON_CENTER[1]);
    expect(l.moonRadius).toBeCloseTo(MOON_RADIUS);
    // The moon stays on screen even on a narrow phone.
    expect(l.moon[0]).toBeGreaterThan(0);
    expect(l.moon[0]).toBeLessThan(1);
  });

  it('puts a smaller envelope in the open sky on portrait screens', () => {
    expect(sceneLayout(390, 844)).toMatchObject({ envelope: [0.66, 0.67], envelopeSize: 0.11 });
  });

  it('puts the envelope up and left of the moon on landscape screens', () => {
    for (const [w, h] of [
      [1280, 800],
      [1920, 1080],
      [3440, 1440],
      [1000, 999],
    ] as const) {
      const l = sceneLayout(w, h);
      expect(l.envelopeSize).toBe(0.2);
      expect(l.envelope[0]).toBeLessThan(l.moon[0]);
      expect(l.envelope[1]).toBeGreaterThan(l.moon[1]);
      for (const v of l.envelope) {
        expect(v).toBeGreaterThanOrEqual(0.25);
        expect(v).toBeLessThanOrEqual(0.8);
      }
    }
  });
});

describe('bufferSize', () => {
  it('uses device pixels up to MAX_DPR', () => {
    expect(bufferSize(800, 600, 1, 1)).toEqual({ width: 800, height: 600 });
    expect(bufferSize(800, 600, 3, 1)).toEqual({ width: 800 * MAX_DPR, height: 600 * MAX_DPR });
  });

  it('treats a missing devicePixelRatio as 1', () => {
    expect(bufferSize(800, 600, 0, 1)).toEqual({ width: 800, height: 600 });
  });

  it('scales by quality', () => {
    expect(bufferSize(800, 600, 1, 0.5)).toEqual({ width: 400, height: 300 });
  });

  it('caps the total pixel count on big screens', () => {
    const { width, height } = bufferSize(5120, 2880, 2, 1);
    expect(width * height).toBeLessThanOrEqual(MAX_PIXELS * 1.001);
    expect(width / height).toBeCloseTo(5120 / 2880, 2);
  });

  it('never returns an empty buffer', () => {
    expect(bufferSize(1, 1, 1, 0.1)).toEqual({ width: 1, height: 1 });
  });
});
