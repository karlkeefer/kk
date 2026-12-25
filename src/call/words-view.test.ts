// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { MAX_LINES, Transcript, WordsView } from './words.ts';

const drawn = (v: WordsView) => [...v.el.children].map((p) => p.textContent?.trim());

it('puts back the lines what was being said pushed out, in their place', () => {
  const t = new Transcript();
  const v = new WordsView();
  for (let i = 0; i < MAX_LINES; i++) t.add('visitor', `line${i}`);
  v.show(t.shown());
  t.partial('', 'um');
  v.show(t.shown());
  expect(drawn(v)).toEqual(['line1', 'line2', 'line3', 'line4', 'line5', 'um']);
  t.partial('', ''); // only a noise
  v.show(t.shown());
  expect(drawn(v)).toEqual(['line0', 'line1', 'line2', 'line3', 'line4', 'line5']);
});

it('shows words that turn firm as firm', () => {
  const t = new Transcript();
  const v = new WordsView();
  t.partial('what', 'do');
  v.show(t.shown());
  expect(v.el.querySelector('.rest')?.textContent).toBe(' do');
  t.partial('what do', '');
  v.show(t.shown());
  expect(v.el.querySelector('.rest')).toBeNull();
  expect(drawn(v)).toEqual(['what do']);
});
