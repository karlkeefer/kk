// Moon background rendered through a WebGL fragment shader. Each link drives
// its own distortion of the photo; with no link active a gentle "breathing"
// drift runs. On touch devices (no hover) the link effects fire on press, and
// a faint ambient cycle through them runs while idle. Without WebGL the plain
// CSS background shows instead.

import { Background } from './background.ts';
import { addPhone } from './call/index.ts';
import { Renderer } from './gl/renderer.ts';

/** Fade out the cover that hides the page until the background is ready. */
function reveal(): void {
  document.querySelector('.bgcover')?.classList.add('loaded');
}

function start(): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx';
  canvas.setAttribute('aria-hidden', 'true');

  const renderer = Renderer.create(canvas);
  if (!renderer) return reveal();
  try {
    renderer.init();
  } catch (err) {
    console.warn('Moon shader unavailable; using the plain background.', err);
    return reveal();
  }
  try {
    new Background(renderer).start(reveal);
  } catch (err) {
    console.warn('Moon background failed to start; using the plain background.', err);
    reveal();
  }
}

function startAll(): void {
  start();
  void addPhone();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAll);
else startAll();
