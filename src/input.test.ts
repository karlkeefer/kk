// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveLink, NONE } from './active-link.ts';
import { TOUCH_LINGER_MS } from './config.ts';
import { bindLinks } from './input.ts';
import { LINK_MODES, Mode, linkMode } from './modes.ts';
import INDEX_HTML from '../index.html?raw';


function pointer(type: string, pointerType: 'mouse' | 'touch' | 'pen'): Event {
  // jsdom's PointerEvent support varies; a plain Event with pointerType is
  // all the handlers read.
  return Object.assign(new Event(type), { pointerType });
}

function page() {
  document.documentElement.innerHTML = new DOMParser()
    .parseFromString(INDEX_HTML, 'text/html')
    .documentElement.innerHTML;
  const active = new ActiveLink(() => {});
  bindLinks(document, active);
  const link = (fx: string) => document.querySelector<HTMLElement>(`a[data-fx="${fx}"]`)!;
  return { active, link };
}

describe('linkMode', () => {
  it('maps known effects and rejects others', () => {
    expect(linkMode('keef-le-beef')).toBe(Mode.KeefLeBeef);
    expect(linkMode('nope')).toBeUndefined();
    expect(linkMode(undefined)).toBeUndefined();
    expect(linkMode('toString')).toBeUndefined();
  });
});

describe('index.html', () => {
  it('gives each link its own effect, in page order', () => {
    const doc = new DOMParser().parseFromString(INDEX_HTML, 'text/html');
    const links = [...doc.querySelectorAll<HTMLElement>('.center a')];
    expect(links.map((a) => linkMode(a.dataset['fx']))).toEqual([
      Mode.HealthLearn,
      Mode.BranchAndMerge,
      Mode.Crazysauce,
      Mode.KeefLeBeef,
      Mode.TravelMap,
      Mode.Email,
    ]);
    expect(links).toHaveLength(Object.keys(LINK_MODES).length);
  });
});

describe('bindLinks', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('activates on mouse hover and clears on leave', () => {
    const { active, link } = page();
    link('crazysauce').dispatchEvent(pointer('pointerenter', 'mouse'));
    expect(active.mode).toBe(Mode.Crazysauce);
    link('crazysauce').dispatchEvent(pointer('pointerleave', 'mouse'));
    expect(active.mode).toBe(NONE);
  });

  it('ignores touch hover, activating on press and lingering after release', () => {
    const { active, link } = page();
    const a = link('email');
    a.dispatchEvent(pointer('pointerenter', 'touch'));
    expect(active.mode).toBe(NONE);
    a.dispatchEvent(pointer('pointerdown', 'touch'));
    expect(active.mode).toBe(Mode.Email);
    a.dispatchEvent(pointer('pointerleave', 'touch'));
    a.dispatchEvent(pointer('pointerup', 'touch'));
    expect(active.mode).toBe(Mode.Email);
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(active.mode).toBe(NONE);
  });

  it('handles a cancelled touch like a release', () => {
    const { active, link } = page();
    link('travel-map').dispatchEvent(pointer('pointerdown', 'touch'));
    link('travel-map').dispatchEvent(pointer('pointercancel', 'touch'));
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(active.mode).toBe(NONE);
  });

  it('ignores a mouse press (hover already handled it)', () => {
    const { active, link } = page();
    link('health-learn').dispatchEvent(pointer('pointerdown', 'mouse'));
    expect(active.mode).toBe(NONE);
  });

  it('activates on keyboard focus and clears on blur', () => {
    const { active, link } = page();
    const a = link('branch-and-merge');
    a.focus();
    expect(active.mode).toBe(Mode.BranchAndMerge);
    a.blur();
    expect(active.mode).toBe(NONE);
  });

  it('ignores focus from a click', () => {
    const { active, link } = page();
    const a = link('keef-le-beef');
    vi.spyOn(a, 'matches').mockImplementation((sel) => sel !== ':focus-visible');
    a.focus();
    expect(active.mode).toBe(NONE);
  });
});
