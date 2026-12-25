import { describe, expect, it } from 'vitest';
import { MAX_LINES, Transcript } from './words.ts';

const text = (t: Transcript) => t.lines.map((l) => l.text.trim());

describe('Transcript', () => {
  it("shows what's being said after the lines so far, until it's heard", () => {
    const t = new Transcript();
    t.add('visitor', 'Hi');
    t.partial('', 'what');
    t.partial('what do', 'you');
    const draft = t.shown().at(-1);
    expect(draft).toMatchObject({ who: 'visitor', text: 'what do', rest: ' you' });
    t.partial('what do you', 'do now');
    expect(t.shown().at(-1)).toBe(draft); // the same line, changed
    expect(t.shown().map((l) => (l.text + (l.rest ?? '')).trim())).toEqual(['Hi', 'what do you do now']);
    t.add('visitor', 'What do you do now?');
    expect(t.shown().map((l) => l.text.trim())).toEqual(['Hi', 'What do you do now?']);
    t.partial('', '');
    expect(t.shown()).toHaveLength(2);
  });

  it('breaks what is being said into lines, firm words first', () => {
    const t = new Transcript();
    t.partial('one two three four five six seven', 'eight nine');
    const shown = t.shown();
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.every((l) => (l.text + (l.rest ?? '')).length <= 32)).toBe(true);
    expect(shown.at(-1)?.rest).toContain('nine');
  });

  it("shows Karl's words at the pace of speech, whole words at a time", () => {
    const t = new Transcript();
    t.add('karl', "Hey, what's up?");
    expect(t.lines).toEqual([]);
    expect(t.tick(0.1, true)).toBe(false);
    expect(t.tick(0.2, true)).toBe(true);
    expect(text(t)).toEqual(['Hey,']);
    t.tick(2, true);
    expect(text(t)).toEqual(["Hey, what's up?"]);
  });

  it('waits while he is not talking', () => {
    const t = new Transcript();
    t.add('karl', 'Hello there');
    expect(t.tick(5, false)).toBe(false);
    expect(t.lines).toEqual([]);
  });

  it('puts the space between sentences that arrive one by one', () => {
    const t = new Transcript();
    t.add('karl', 'Oh nice.');
    t.add('karl', 'I like it.');
    t.tick(1, true); // caught up with what has arrived
    t.add('karl', ' Do you? ');
    t.add('karl', '');
    t.tick(1, true);
    expect(text(t)).toEqual(['Oh nice. I like it. Do you?']);
  });

  it('breaks lines between words and keeps the last few', () => {
    const t = new Transcript();
    t.add('karl', 'one two three four five six seven '.repeat(12));
    t.tick(60, true);
    expect(t.lines).toHaveLength(MAX_LINES);
    for (const line of text(t)) {
      expect(line.length).toBeLessThanOrEqual(32);
      expect(line).toMatch(/^((one|two|three|four|five|six|seven)( |$))+$/);
    }
  });

  it('shows what the visitor said at once, on its own line', () => {
    const t = new Transcript();
    t.add('karl', 'Hi.');
    t.tick(1, true);
    t.add('visitor', 'Who is this?');
    t.add('karl', 'Karl.');
    t.tick(1, true);
    expect(t.lines.map((l) => [l.who, l.text.trim()])).toEqual([
      ['karl', 'Hi.'],
      ['visitor', 'Who is this?'],
      ['karl', 'Karl.'],
    ]);
  });

  it('drops the words he was talked over before saying', () => {
    const t = new Transcript();
    t.add('karl', 'Well, it is a long story');
    t.tick(0.3, true);
    t.interrupt();
    t.tick(5, true);
    expect(text(t)).toEqual(['Well,']);
  });

  it('shows the rest once he has said it all', () => {
    const t = new Transcript();
    t.add('karl', 'Quick as anything');
    t.tick(0.3, true);
    t.finish();
    expect(text(t)).toEqual(['Quick as anything']);
  });
});
