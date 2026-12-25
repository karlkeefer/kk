// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ActiveLink, NONE } from './active-link.ts';
import { bindLinks } from './input.ts';
import { LINK_MODES, Mode, linkMode } from './modes.ts';
import INDEX_HTML from '../index.html?raw';

const parse = () => new DOMParser().parseFromString(INDEX_HTML, 'text/html');

describe('linkMode', () => {
  it('maps known effects and rejects others', () => {
    expect(linkMode('keef-le-beef')).toBe(Mode.KeefLeBeef);
    expect(linkMode('nope')).toBeUndefined();
    expect(linkMode(undefined)).toBeUndefined();
    expect(linkMode('toString')).toBeUndefined();
  });
});

describe('index.html', () => {
  const items = [...parse().querySelectorAll('.center details')] as HTMLDetailsElement[];

  it('gives each item its own effect, in page order', () => {
    expect(items.map((d) => linkMode(d.dataset['fx']))).toEqual([
      Mode.HealthLearn,
      Mode.BranchAndMerge,
      Mode.Crazysauce,
      Mode.KeefLeBeef,
      Mode.TravelMap,
      Mode.Email,
    ]);
    expect(Object.keys(LINK_MODES)).toHaveLength(items.length);
  });

  it('puts one link in each, and lets one be open at a time', () => {
    for (const d of items) {
      expect(d.querySelectorAll('a[href]')).toHaveLength(1);
      expect(d.getAttribute('name')).toBe('links');
    }
  });
});

describe('bindLinks', () => {
  function page(open?: string) {
    const doc = parse();
    const item = (fx: string) => doc.querySelector<HTMLDetailsElement>(`[data-fx="${fx}"]`)!;
    if (open) item(open).open = true;
    const active = new ActiveLink(() => {});
    bindLinks(doc, active);
    const toggle = (fx: string, to: boolean) => {
      item(fx).open = to;
      item(fx).dispatchEvent(new Event('toggle'));
    };
    return { active, toggle };
  }

  it('shows the open item, until it closes', () => {
    const { active, toggle } = page();
    toggle('crazysauce', true);
    expect(active.mode).toBe(Mode.Crazysauce);
    toggle('crazysauce', false);
    expect(active.mode).toBe(NONE);
  });

  it('moves straight to the next item opened', () => {
    const { active, toggle } = page();
    toggle('crazysauce', true);
    toggle('email', true);
    toggle('crazysauce', false); // the browser closes the other
    expect(active.mode).toBe(Mode.Email);
  });

  it('shows an item that is open already', () => {
    expect(page('travel-map').active.mode).toBe(Mode.TravelMap);
  });
});
