// Karl, dithered onto the phone's LCD like a picture from an early camera
// phone. Head units: the chin is at y = 1, the crown at about -0.9, and the
// head is about 0.6 wide either side of x = 0.

import { Canvas, type Dots, ellipse, mirrored, type Shape, without } from './dots.ts';

/** The mouth: shut, a little open, wide open, or round. */
export const MOUTHS = ['shut', 'small', 'wide', 'round'] as const;
export type Mouth = (typeof MOUTHS)[number];

const UNIT = 2.24 / 63;

/** Half the head's width at `y`. */
function halfWidth(y: number): number {
  if (y < -0.92 || y > 1) return 0;
  if (y < 0) return 0.6 * (1 - Math.abs(y / 0.92) ** 2.6) ** (1 / 2.6);
  return 0.6 * (1 - 0.3 * y ** 1.8) * (1 - Math.max(0, (y - 0.55) / 0.45) ** 2.8) ** 0.5;
}

const head: Shape = (x, y) => Math.abs(x) < halfWidth(y);
const ears = mirrored(ellipse(0.63, 0.1, 0.1, 0.19));

// The hair: short sides, a thin rim round a high forehead, and a tuft on top.
const sides = mirrored((x, y) => {
  if (y <= -0.62 || y >= 0.06) return false;
  const inner = halfWidth(y) - 0.045 - (y > -0.4 ? 0.03 : 0);
  const outer = Math.max(halfWidth(y), 0.5) + 0.11 * (0.55 + 0.45 * Math.min(1, (y + 0.62) * 3));
  return x > inner && x < outer;
});
const rim: Shape = (x, y) =>
  y < -0.45 && Math.abs(x) > 0.3 && Math.abs(x) < halfWidth(Math.min(-0.02, y + 0.06)) + 0.05 && !head(x, y);
const tuft: Shape = (x, y) => {
  const u = Math.abs((x - 0.02) / 0.44);
  if (u > 1) return false;
  const top = -0.86 - 0.22 * (1 - u ** 2.2) * (0.72 + 0.28 * Math.sin(x * 31 + 0.6));
  return y > top && y < -0.8 + 0.13 * u * u;
};

const brows = mirrored(
  (x, y) =>
    x > 0.13 &&
    x < 0.49 &&
    Math.abs(y + 0.275 - (x < 0.34 ? 1.3 : 3.4) * (x - 0.34) ** 2) < 0.05 * (x > 0.43 ? 0.65 : 1),
);
const eyeSockets = mirrored(ellipse(0.31, 0.0, 0.15, 0.1));
const lids = mirrored((x, y) => x > 0.18 && x < 0.44 && Math.abs(y + 0.075 - 2.6 * (x - 0.31) ** 2) < 0.024);
const pupils = mirrored(ellipse(0.31, 0, 0.068, 0.075, 3));
const shutEyes = mirrored((x, y) => x > 0.18 && x < 0.44 && Math.abs(y - 0.03 + 1.8 * (x - 0.31) ** 2) < 0.024);

const bridge: Shape = (x, y) => y > 0 && y < 0.27 && Math.abs(x - (0.075 + 0.1 * Math.max(0, y - 0.02))) < UNIT * 0.55;
const noseTip: Shape = (x, y) =>
  y > 0.3 && without(ellipse(0, 0.31, 0.18, 0.1), ellipse(0, 0.31 - UNIT * 1.1, 0.18, 0.1))(x, y);
const nostrils = without(
  mirrored(ellipse(0.155, 0.31, 0.05, 0.075)),
  mirrored(ellipse(0.155 - UNIT * 0.9, 0.31, 0.05, 0.09)),
);
const smileLines = mirrored(
  (x, y) => y > 0.36 && y < 0.56 && Math.abs(x - (0.25 + 0.17 * Math.sqrt((y - 0.36) / 0.2))) < UNIT * 0.52,
);

// The mouth's lips: the upper curves up at the corners, and the lower meets
// it `w` out from the middle, where it is `deep` down.
const upperLip = (x: number) => 0.6 - 0.62 * x * x;
const lowerLip = (x: number, deep: number, w: number) => deep - (deep - upperLip(w)) * (x / w) ** 2;

const mouths: Record<Mouth, Shape> = {
  shut: (x, y) => Math.abs(x) < 0.2 && Math.abs(y - (0.67 - 1.3 * x * x)) < 0.026,
  small: (x, y) => Math.abs(x) < 0.27 && y > upperLip(x) && y < lowerLip(x, 0.79, 0.27),
  wide: (x, y) => Math.abs(x) < 0.41 && y > upperLip(x) - 0.05 && y < lowerLip(x, 0.89, 0.41),
  round: ellipse(0, 0.67, 0.14, 0.16),
};
const teeth: Shape = (x, y) =>
  Math.abs(x) < 0.35 &&
  y > upperLip(x) - 0.05 + UNIT &&
  y < Math.min(upperLip(x) + 0.12, lowerLip(x, 0.89, 0.41) - UNIT);
/** Kept free of shading, so the mouth stands out. */
const aroundMouth = ellipse(0, 0.66, 0.36, 0.2);

// Lit from the left; darker along the jaw, where the scruff is, and by the nose.
function shade(x: number, y: number): number {
  const light = Math.max(0, 1.24 * (x - 0.12));
  const jaw = y > 0.4 && Math.abs(x) > halfWidth(y) - 0.2 ? 0.2 : 0;
  const nose = ellipse(0.1, 0.3, 0.12, 0.1)(x, y) ? 0.3 : 0;
  return light + jaw + nose;
}

export function drawFace(mouth: Mouth, eyesShut = false): Dots {
  const c = new Canvas(UNIT, -0.03)
    .dither(ears, () => 0.45)
    .dither(head, shade)
    .clear(aroundMouth)
    .outline(head)
    .dither(sides, (x) => (x < 0 ? 0.8 : 1))
    .fill(rim)
    .dither(tuft, (x) => (x < -0.1 ? 0.75 : 1))
    .clear(eyeSockets)
    .fill(brows);
  if (eyesShut) c.fill(shutEyes);
  else c.fill(lids).fill(pupils);
  c.fill(bridge).fill(noseTip).fill(nostrils).fill(mouths[mouth]);
  if (mouth === 'wide') c.clear(teeth).fill(smileLines);
  return c.dots;
}
