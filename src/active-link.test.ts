import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveLink, NONE } from './active-link.ts';
import { TOUCH_LINGER_MS } from './config.ts';
import { Mode } from './modes.ts';

describe('ActiveLink', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('tracks the active link and reports every change', () => {
    const onChange = vi.fn();
    const a = new ActiveLink(onChange);
    expect(a.mode).toBe(NONE);
    a.set(Mode.Crazysauce);
    expect(a.mode).toBe(Mode.Crazysauce);
    a.clear();
    expect(a.mode).toBe(NONE);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('ignores a stale clear for a link that is no longer active', () => {
    const a = new ActiveLink(() => {});
    a.set(Mode.HealthLearn);
    a.set(Mode.Email); // moved straight to another link
    a.clear(Mode.HealthLearn);
    expect(a.mode).toBe(Mode.Email);
  });

  it('lets a touch linger before clearing', () => {
    const a = new ActiveLink(() => {});
    a.set(Mode.TravelMap);
    a.release(Mode.TravelMap);
    vi.advanceTimersByTime(TOUCH_LINGER_MS - 1);
    expect(a.mode).toBe(Mode.TravelMap);
    vi.advanceTimersByTime(1);
    expect(a.mode).toBe(NONE);
  });

  it('cancels a pending linger when another link is pressed', () => {
    const a = new ActiveLink(() => {});
    a.set(Mode.TravelMap);
    a.release(Mode.TravelMap);
    a.set(Mode.TravelMap);
    vi.advanceTimersByTime(TOUCH_LINGER_MS * 2);
    expect(a.mode).toBe(Mode.TravelMap);
  });
});
