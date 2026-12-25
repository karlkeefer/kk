import { describe, expect, it } from 'vitest';
import { blank, COLS } from './dots.ts';
import { drawFace, MOUTHS } from './face.ts';
import { hasGlyphs, textWidth } from './font.ts';
import { drawScreen } from './lcd.ts';
import { respond } from './painter.ts';
import { ENDINGS } from './widget.ts';

describe('the messages', () => {
  const small = ['is around', 'Call', 'Calling', 'Allow mic', 'Volume up!', 'Can you hear me?', 'Call ended', '0:12'];
  it.each([...small, ...Object.values(ENDINGS).flat()])('"%s" fits the LCD, in letters the font has', (text) => {
    expect(hasGlyphs(text)).toBe(true);
    expect(textWidth(text)).toBeLessThanOrEqual(COLS);
  });

  it('fits the name at twice the size', () => {
    expect(textWidth('AI Karl', 2)).toBeLessThanOrEqual(COLS);
  });

  it('draws something for every screen', () => {
    const blankSum = drawScreen({ kind: 'message', title: '' }).reduce((a, b) => a + b, 0);
    expect(blankSum).toBe(0);
    for (const screen of [drawScreen({ kind: 'waiting' }), drawScreen({ kind: 'volume' })]) {
      expect(screen.reduce((a, b) => a + b, 0)).toBeGreaterThan(100);
    }
  });
});

describe('the face', () => {
  it('differs for every mouth, and with the eyes shut', () => {
    const faces = MOUTHS.flatMap((m) => [drawFace(m), drawFace(m, true)]).map((d) => d.join(''));
    expect(new Set(faces).size).toBe(MOUTHS.length * 2);
  });
});

describe('respond', () => {
  it('darkens dots faster than it clears them, then settles', () => {
    const levels = new Float32Array([0, 1]);
    const target = blank().slice(0, 2);
    target[0] = 1;
    expect(respond(levels, target, 20)).toBe(false);
    expect(levels[0]).toBeGreaterThan(1 - levels[1]!);
    let frames = 0;
    while (!respond(levels, target, 16)) frames++;
    expect([...levels]).toEqual([1, 0]);
    expect(frames).toBeLessThan(40);
  });
});
