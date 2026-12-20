import { describe, expect, it } from 'vitest';
import { AdaptiveQuality, Animator, TIME_WRAP_SECONDS, ambientTarget, shaderTime, type FrameInput } from './animation.ts';
import { AMBIENT_SLOT_SECONDS, AMBIENT_STRENGTH, HOVER_STRENGTH } from './config.ts';
import { MODE_COUNT, Mode } from './modes.ts';

const FRAME_MS = 1000 / 60;
const base: Omit<FrameInput, 'now'> = { active: -1, reduceMotion: false, noHover: false, dirty: false };

/** Run `frames` frames at 60fps from `start` ms; returns the last result. */
function run(a: Animator, frames: number, input: Partial<FrameInput> = {}, start = 1000) {
  let result;
  for (let i = 0; i < frames; i++) result = a.step({ ...base, ...input, now: start + i * FRAME_MS });
  return result!;
}

describe('shaderTime', () => {
  it('is seconds, wrapping hourly', () => {
    expect(shaderTime(1500)).toBe(1.5);
    expect(shaderTime(TIME_WRAP_SECONDS * 1000 + 250)).toBeCloseTo(0.25);
  });
});

describe('ambientTarget', () => {
  it('cycles through every link mode in order, one per slot', () => {
    const modes = Array.from({ length: MODE_COUNT }, (_, i) => ambientTarget((i + 0.5) * AMBIENT_SLOT_SECONDS).mode);
    expect(modes).toEqual([1, 2, 3, 4, 5, 6, 1]);
  });

  it('fades each effect in and out within its slot', () => {
    expect(ambientTarget(0).strength).toBeCloseTo(0);
    expect(ambientTarget(AMBIENT_SLOT_SECONDS * 0.425).strength).toBeCloseTo(AMBIENT_STRENGTH);
    // Quiet for the last part of the slot, between effects.
    expect(ambientTarget(AMBIENT_SLOT_SECONDS * 0.9).strength).toBeCloseTo(0);
  });
});

describe('Animator', () => {
  it('starts with the idle drift only', () => {
    const a = new Animator();
    run(a, 1);
    expect(a.weights[Mode.Idle]).toBe(1);
    for (let i = 1; i < MODE_COUNT; i++) expect(a.weights[i]).toBe(0);
  });

  it('eases the active link toward hover strength, and the idle drift down', () => {
    const a = new Animator();
    run(a, 5, { active: Mode.Crazysauce });
    const partway = a.weights[Mode.Crazysauce]!;
    expect(partway).toBeGreaterThan(0);
    expect(partway).toBeLessThan(HOVER_STRENGTH);
    run(a, 120, { active: Mode.Crazysauce }, 2000);
    expect(a.weights[Mode.Crazysauce]).toBeCloseTo(HOVER_STRENGTH, 6);
    expect(a.weights[Mode.Idle]).toBeCloseTo(0.3);
  });

  it('eases back to idle when the link is released', () => {
    const a = new Animator();
    run(a, 120, { active: Mode.Email });
    const r = run(a, 120, {}, 5000);
    expect(a.weights[Mode.Email]).toBe(0);
    expect(a.weights[Mode.Idle]).toBe(1);
    expect(r.continue).toBe(true); // idle drift keeps animating
  });

  it('runs the ambient cycle on touch devices only while idle', () => {
    const touch = new Animator();
    run(touch, 200, { noHover: true });
    expect(Array.from(touch.targets).some((t) => t > 0)).toBe(true);

    const mouse = new Animator();
    run(mouse, 200);
    expect(Array.from(mouse.targets).every((t) => t === 0)).toBe(true);

    const pressed = new Animator();
    run(pressed, 200, { noHover: true, active: Mode.TravelMap });
    expect(Array.from(pressed.targets)).toEqual(
      Array.from({ length: MODE_COUNT }, (_, i) => (i === Mode.TravelMap ? Math.fround(HOVER_STRENGTH) : 0)),
    );
  });

  describe('with reduced motion', () => {
    it('drops the idle drift and the ambient cycle', () => {
      const a = new Animator();
      run(a, 10, { reduceMotion: true, noHover: true });
      expect(a.weights[Mode.Idle]).toBe(0);
      expect(Array.from(a.targets).every((t) => t === 0)).toBe(true);
    });

    it('stops the loop once nothing is moving', () => {
      const a = new Animator();
      const r = run(a, 3, { reduceMotion: true });
      expect(r.continue).toBe(false);
      expect(r.draw).toBe(false);
    });

    it('still animates a hovered link', () => {
      const a = new Animator();
      const r = run(a, 200, { reduceMotion: true, active: Mode.HealthLearn });
      expect(r.continue).toBe(true);
      expect(r.draw).toBe(true);
    });

    it('draws when dirty even if nothing moves', () => {
      const a = new Animator();
      run(a, 3, { reduceMotion: true });
      expect(run(a, 1, { reduceMotion: true, dirty: true }, 5000).draw).toBe(true);
    });
  });

  it('draws every other frame while only the idle drift runs', () => {
    const a = new Animator();
    const draws = Array.from({ length: 6 }, (_, i) => a.step({ ...base, now: 1000 + i * FRAME_MS }).draw);
    expect(draws).toEqual([false, true, false, true, false, true]);
  });

  it('caps dt so a long pause does not jump the animation', () => {
    const a = new Animator();
    expect(a.step({ ...base, now: 1000 }).dt).toBeCloseTo(1 / 60);
    expect(a.step({ ...base, now: 60_000 }).dt).toBe(0.1);
  });

  it('restarts the wireframe build each time Branch and Merge comes on', () => {
    const a = new Animator();
    run(a, 60, { active: Mode.BranchAndMerge }, 1000);
    expect(a.buildTimeAt(2000)).toBeCloseTo(1);
    // Off long enough to fade out, then on again: the build starts over.
    run(a, 120, {}, 2000);
    run(a, 1, { active: Mode.BranchAndMerge }, 5000);
    expect(a.buildTimeAt(5500)).toBeCloseTo(0.5);
  });

  it('keeps building through a brief flicker off and on', () => {
    const a = new Animator();
    run(a, 60, { active: Mode.BranchAndMerge }, 1000);
    run(a, 2, {}, 2000);
    run(a, 1, { active: Mode.BranchAndMerge }, 2040);
    expect(a.buildTimeAt(3000)).toBeCloseTo(2);
  });
});

describe('AdaptiveQuality', () => {
  it('keeps full quality at 60fps', () => {
    const q = new AdaptiveQuality();
    for (let i = 0; i < 500; i++) expect(q.sample(1 / 60)).toBe(false);
    expect(q.quality).toBe(1);
  });

  it('steps quality down when frames are slow, but not below half', () => {
    const q = new AdaptiveQuality();
    const drops: number[] = [];
    for (let i = 0; i < 2000; i++) if (q.sample(0.1)) drops.push(q.quality);
    expect(drops[0]).toBeCloseTo(0.8);
    expect(drops.at(-1)).toBe(0.5);
    expect(q.quality).toBe(0.5);
  });

  it('waits for a run of slow frames before reacting', () => {
    const q = new AdaptiveQuality();
    for (let i = 0; i < 90; i++) expect(q.sample(0.1)).toBe(false);
  });
});
