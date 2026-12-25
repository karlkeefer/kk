// What the phone's LCD shows, apart from the face (face.ts).

import { blank, COLS, type Dots } from './dots.ts';
import { drawText, textWidth } from './font.ts';

export type Screen =
  | { kind: 'waiting' }
  | { kind: 'calling'; hint: string }
  | { kind: 'volume' }
  | { kind: 'message'; title: string; line?: string };

const centred = (dots: Dots, text: string, y: number, scale = 1) =>
  drawText(dots, text, Math.round((COLS - textWidth(text, scale)) / 2), y, scale);

function box(dots: Dots, x: number, y: number, w: number, h: number, solid: boolean): void {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      if (solid || i === x || j === y || i === x + w - 1 || j === y + h - 1) dots[j * COLS + i] = 1;
    }
  }
}

/** Signal on the left and battery on the right, as on the real thing. */
function meters(dots: Dots): void {
  for (let i = 0; i < 4; i++) {
    const y = 48 - i * 6;
    box(dots, 2, y, 2 + i, 4, true);
    box(dots, COLS - 4 - i, y, 2 + i, 4, i < 3);
  }
}

export function drawScreen(screen: Screen): Dots {
  const dots = blank();
  switch (screen.kind) {
    case 'waiting':
      meters(dots);
      centred(dots, 'AI Karl', 9, 2);
      centred(dots, 'is around', 28);
      centred(dots, 'Call', 51);
      break;
    case 'calling':
      meters(dots);
      centred(dots, 'Calling', 5);
      centred(dots, 'AI Karl', 18, 2);
      centred(dots, screen.hint, 51);
      break;
    case 'volume':
      centred(dots, 'Volume up!', 5);
      for (let i = 0; i < 7; i++) box(dots, 13 + i * 8, 41 - i * 4, 6, 4 + i * 4, i < 3);
      centred(dots, 'Can you hear me?', 51);
      break;
    case 'message':
      centred(dots, screen.title, 20);
      if (screen.line) centred(dots, screen.line, 51);
      break;
  }
  return dots;
}
