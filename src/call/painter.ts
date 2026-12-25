// Paints the LCD the way a passive-matrix one looks. Its dots are slow, so a
// change ghosts; dark dots float over a reflective backing and drop a shadow
// on it; dots that are off still show faintly; busy columns drag a little on
// the rest of the column; and the plastic over it all catches some light.

import { blank, COLS, type Dots, ROWS } from './dots.ts';

/** Canvas pixels per dot. */
const DOT = 8;
const W = COLS * DOT;
const H = ROWS * DOT;
const INK = [24, 36, 16] as const;

/** How long a dot takes to get most of the way, in ms: dark sooner than clear. */
const DARKEN_MS = 38;
const CLEAR_MS = 85;

/** Move each dot's darkness toward its target. Returns whether all are there. */
export function respond(levels: Float32Array, target: Dots, ms: number): boolean {
  const darken = 1 - Math.exp(-ms / DARKEN_MS);
  const clear = 1 - Math.exp(-ms / CLEAR_MS);
  let settled = true;
  for (let i = 0; i < levels.length; i++) {
    const goal = target[i]!;
    const gap = goal - levels[i]!;
    if (Math.abs(gap) < 0.01) {
      levels[i] = goal;
      continue;
    }
    levels[i]! += gap * (gap > 0 ? darken : clear);
    settled = false;
  }
  return settled;
}

type Ctx = CanvasRenderingContext2D;

function layer(width: number, height: number): Ctx | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

function paint(ctx: Ctx, stops: [number, string][], x0: number, y0: number, x1: number, y1: number): void {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, colour] of stops) gradient.addColorStop(at, colour);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
}

/** The backing, with every dot faintly there. */
function drawBacking(ctx: Ctx): void {
  paint(ctx, [[0, '#bdd672'], [0.55, '#a9c65b'], [1, '#8fae43']], 0, 0, W, H);
  ctx.fillStyle = 'rgb(40 60 20 / 0.055)';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) ctx.fillRect(x * DOT, y * DOT, DOT - 1, DOT - 1);
}

/** The light on the plastic, and the shade its frame throws at the edges. */
function drawGlass(ctx: Ctx): void {
  paint(ctx, [[0, 'rgb(255 255 255 / 0.2)'], [0.3, 'rgb(255 255 255 / 0.05)'], [0.31, 'rgb(255 255 255 / 0)']], 0, 0, W * 0.8, H);
  paint(ctx, [[0, 'rgb(10 20 0 / 0.34)'], [0.06, 'rgb(10 20 0 / 0)']], 0, 0, 0, H);
  paint(ctx, [[0, 'rgb(10 20 0 / 0.2)'], [0.035, 'rgb(10 20 0 / 0)']], 0, 0, W, 0);
}

export class LcdPainter {
  readonly canvas: HTMLCanvasElement;
  private readonly out: Ctx | null;
  private readonly backing = layer(W, H);
  private readonly glass = layer(W, H);
  /** The dots' darkness, one pixel a dot, and the same drawn full size. */
  private readonly small = layer(COLS, ROWS);
  private readonly ink = layer(W, H);
  /** How dark each column is as a whole. */
  private readonly drag = layer(COLS, 1);

  private readonly levels = new Float32Array(COLS * ROWS);
  private target: Dots = blank();
  private raf = 0;
  private last = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.out = this.canvas.getContext('2d');
    if (this.backing) drawBacking(this.backing);
    if (this.glass) drawGlass(this.glass);
  }

  /** Change to these dots, at the speed an LCD does. */
  show(dots: Dots): void {
    if (dots === this.target) return;
    this.target = dots;
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  private frame(now: number): void {
    const settled = respond(this.levels, this.target, Math.min(100, Math.max(1, now - this.last)));
    this.last = now;
    this.draw();
    this.raf = settled ? 0 : requestAnimationFrame((next) => this.frame(next));
  }

  private draw(): void {
    const { out, backing, glass, small, ink, drag, levels } = this;
    if (!out || !backing || !glass || !small || !ink || !drag) return;
    const dots = small.createImageData(COLS, ROWS);
    const columns = drag.createImageData(COLS, 1);
    for (let x = 0; x < COLS; x++) {
      let sum = 0;
      for (let y = 0; y < ROWS; y++) {
        const level = levels[y * COLS + x]!;
        sum += level;
        dots.data.set([...INK, level * 255], (y * COLS + x) * 4);
      }
      columns.data.set([...INK, (sum / ROWS) * 255], x * 4);
    }
    small.putImageData(dots, 0, 0);
    drag.putImageData(columns, 0, 0);

    ink.imageSmoothingEnabled = false;
    ink.clearRect(0, 0, W, H);
    ink.drawImage(small.canvas, 0, 0, W, H);
    for (let x = 1; x <= COLS; x++) ink.clearRect(x * DOT - 1, 0, 1, H);
    for (let y = 1; y <= ROWS; y++) ink.clearRect(0, y * DOT - 1, W, 1);

    out.globalAlpha = 1;
    out.drawImage(backing.canvas, 0, 0);
    out.globalAlpha = 0.13;
    out.drawImage(drag.canvas, 0, 0, W, H);
    out.globalAlpha = 0.2;
    out.drawImage(ink.canvas, 3, 5);
    out.globalAlpha = 0.93;
    out.drawImage(ink.canvas, 0, 0);
    out.globalAlpha = 1;
    out.drawImage(glass.canvas, 0, 0);
  }
}
