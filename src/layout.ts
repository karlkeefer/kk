// Where things land on screen. The photo is shown like the CSS fallback:
// `background-size: cover; background-position: center right`.

import {
  IMAGE_SIZE,
  MAX_DPR,
  MAX_PIXELS,
  MOON_CENTER,
  MOON_RADIUS,
  type Vec2,
} from './config.ts';

export interface SceneLayout {
  /** Moon centre, screen uv (y up). */
  moon: Vec2;
  /** Moon radius, in screen heights. */
  moonRadius: number;
  /** Envelope constellation centre, screen uv. */
  envelope: Vec2;
  /** Envelope scale, in screen heights. */
  envelopeSize: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function sceneLayout(width: number, height: number): SceneLayout {
  const screenAspect = width / height;
  const imageAspect = IMAGE_SIZE.width / IMAGE_SIZE.height;
  let moon: Vec2;
  let moonRadius: number;
  if (screenAspect > imageAspect) {
    // Wider than the photo: it fills the width and is cropped top and bottom.
    const f = imageAspect / screenAspect;
    moon = [MOON_CENTER[0], (MOON_CENTER[1] - 0.5) / f + 0.5];
    moonRadius = MOON_RADIUS / f;
  } else {
    // Taller: it fills the height and is cropped from the left.
    const g = screenAspect / imageAspect;
    moon = [(MOON_CENTER[0] - 1 + g) / g, MOON_CENTER[1]];
    moonRadius = MOON_RADIUS;
  }
  // Envelope constellation: large, in the dark sky up and to the left of the
  // moon. In portrait the text fills that area, so use the open sky between
  // the text and the moon, smaller to fit the narrow screen.
  const portrait = screenAspect < 1;
  const envelopeSize = portrait ? 0.11 : 0.2;
  const envelope: Vec2 = portrait
    ? [0.66, 0.67]
    : [clamp(moon[0] - 0.22 / screenAspect, 0.25, 0.8), Math.min(0.8, moon[1] + 0.32)];
  return { moon, moonRadius, envelope, envelopeSize };
}

/**
 * Render-buffer size for a CSS-pixel viewport: device pixels up to MAX_DPR,
 * scaled by `quality`, and capped at MAX_PIXELS in total.
 */
export function bufferSize(
  width: number,
  height: number,
  devicePixelRatio: number,
  quality: number,
): { width: number; height: number } {
  const dpr = Math.min(devicePixelRatio || 1, MAX_DPR) * quality;
  const scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (width * height)));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
