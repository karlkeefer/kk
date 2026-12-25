// The phone's LCD as a grid of on/off dots, and the shapes drawn on it.

export const COLS = 80;
export const ROWS = 63;

/** One screenful: 1 is a dark dot. Rows run left to right, top to bottom. */
export type Dots = Uint8Array;

export const blank = (): Dots => new Uint8Array(COLS * ROWS);

/** A shape: whether a point is in it. */
export type Shape = (x: number, y: number) => boolean;
/** How dark a point is, 0..1. */
export type Shade = (x: number, y: number) => number;

// Ordered (Bayer) dithering: a dot is dark if its shade beats its threshold.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Draws shapes given in their own units onto the LCD's dots. */
export class Canvas {
  readonly dots = blank();

  /**
   * @param unit the size of a dot in the shapes' units
   * @param centreY the y shown at the middle row; x = 0 is the middle column
   */
  constructor(
    readonly unit: number,
    private readonly centreY: number,
  ) {}

  private each(shape: Shape, dot: (x: number, y: number, col: number, row: number) => boolean): this {
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const x = (col + 0.5 - COLS / 2) * this.unit;
        const y = (row + 0.5 - ROWS / 2) * this.unit + this.centreY;
        if (shape(x, y)) this.dots[row * COLS + col] = dot(x, y, col, row) ? 1 : 0;
      }
    }
    return this;
  }

  fill(shape: Shape): this {
    return this.each(shape, () => true);
  }

  clear(shape: Shape): this {
    return this.each(shape, () => false);
  }

  /** The dots of `shape` that touch its outside. */
  outline(shape: Shape): this {
    const u = this.unit;
    return this.fill(
      (x, y) => shape(x, y) && !(shape(x - u, y) && shape(x + u, y) && shape(x, y - u) && shape(x, y + u)),
    );
  }

  dither(shape: Shape, shade: Shade): this {
    return this.each(shape, (x, y, col, row) => shade(x, y) > (BAYER[(row % 4) * 4 + (col % 4)]! + 0.5) / 16);
  }
}

export const ellipse =
  (cx: number, cy: number, rx: number, ry: number, power = 2): Shape =>
  (x, y) =>
    Math.abs((x - cx) / rx) ** power + Math.abs((y - cy) / ry) ** power < 1;

/** The shape and its mirror image across x = 0. */
export const mirrored =
  (shape: Shape): Shape =>
  (x, y) =>
    shape(Math.abs(x), y);

export const without =
  (shape: Shape, hole: Shape): Shape =>
  (x, y) =>
    shape(x, y) && !hole(x, y);
