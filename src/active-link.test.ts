import { describe, expect, it, vi } from 'vitest';
import { ActiveLink, NONE } from './active-link.ts';
import { Mode } from './modes.ts';

describe('ActiveLink', () => {
  it('tracks the active link and reports every change', () => {
    const onChange = vi.fn();
    const a = new ActiveLink(onChange);
    expect(a.mode).toBe(NONE);
    a.set(Mode.Crazysauce);
    expect(a.mode).toBe(Mode.Crazysauce);
    a.clear(Mode.Crazysauce);
    expect(a.mode).toBe(NONE);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('ignores a stale clear for a link that is no longer active', () => {
    const a = new ActiveLink(() => {});
    a.set(Mode.HealthLearn);
    a.set(Mode.Email); // another was opened, which closes this one
    a.clear(Mode.HealthLearn);
    expect(a.mode).toBe(Mode.Email);
  });
});
