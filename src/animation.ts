// Per-frame animation state: how strongly each effect is showing, eased
// toward what the active link asks for. Pure: no DOM, no WebGL.

import { AMBIENT_SLOT_SECONDS, AMBIENT_STRENGTH, HOVER_STRENGTH } from './config.ts';
import { MODE_COUNT, Mode } from './modes.ts';

/** Shader time wraps hourly so float precision never degrades. */
export const TIME_WRAP_SECONDS = 3600;

/** Shader time (seconds) at rAF timestamp `now` (ms). */
export function shaderTime(now: number): number {
  return (now / 1000) % TIME_WRAP_SECONDS;
}

export interface FrameInput {
  /** rAF timestamp, ms. */
  now: number;
  /** The active link's mode, or -1 for none. */
  active: number;
  /** prefers-reduced-motion. */
  reduceMotion: boolean;
  /** No hover-capable pointer (a touch device). */
  noHover: boolean;
  /** Something outside the animation (resize, new image) needs a redraw. */
  dirty: boolean;
}

export interface FrameResult {
  /** Seconds since the previous frame, capped. */
  dt: number;
  /** Whether to render this frame. */
  draw: boolean;
  /** Whether to request another frame. */
  continue: boolean;
}

/**
 * Touch devices have no hover, so while idle they slowly cycle faint
 * versions of each link's effect. Returns the mode and strength at time `t`.
 */
export function ambientTarget(t: number): { mode: number; strength: number } {
  const slot = Math.floor(t / AMBIENT_SLOT_SECONDS);
  const phase = t / AMBIENT_SLOT_SECONDS - slot;
  const mode = 1 + (slot % (MODE_COUNT - 1));
  const envelope = Math.sin(Math.min(phase / 0.85, 1) * Math.PI);
  return { mode, strength: AMBIENT_STRENGTH * envelope };
}

export class Animator {
  /** Current effect weights, one per mode; uploaded to the shader. */
  readonly weights = new Float32Array(MODE_COUNT);
  /** What each weight is easing toward. */
  readonly targets = new Float32Array(MODE_COUNT);

  private last = 0;
  private buildStart = 0;
  private wasBuilding = false;
  private oddFrame = false;

  step({ now, active, reduceMotion, noHover, dirty }: FrameInput): FrameResult {
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    this.last = now;
    const { weights, targets } = this;

    for (let i = 1; i < MODE_COUNT; i++) targets[i] = i === active ? HOVER_STRENGTH : 0;
    if (active < 0 && noHover && !reduceMotion) {
      const { mode, strength } = ambientTarget(shaderTime(now));
      targets[mode] = strength;
    }

    // Restart the wireframe build each time Branch and Merge comes on.
    const building = targets[Mode.BranchAndMerge]! > 0;
    if (building && !this.wasBuilding && weights[Mode.BranchAndMerge]! < 0.02) {
      this.buildStart = now;
    }
    this.wasBuilding = building;

    const k = 1 - Math.exp(-dt * 7);
    let strongest = 0;
    let moving = false;
    for (let i = 1; i < MODE_COUNT; i++) {
      const target = targets[i]!;
      let w = weights[i]!;
      w += (target - w) * k;
      if (Math.abs(target - w) < 1e-3) w = target;
      else moving = true;
      weights[i] = w;
      if (w > strongest) strongest = w;
    }
    // The idle drift gives way as a link's effect comes in.
    weights[Mode.Idle] = reduceMotion ? 0 : 1 - (0.7 * strongest) / HOVER_STRENGTH;

    const busy = strongest > 0;
    // Idle drift is slow, so it only needs ~30fps: skip alternate frames.
    this.oddFrame = !this.oddFrame;
    const draw = busy || moving || dirty || (!reduceMotion && !this.oddFrame);

    return {
      dt,
      draw,
      continue: !reduceMotion || busy || moving,
    };
  }

  /** Seconds since the Branch and Merge wireframe started building. */
  buildTimeAt(now: number): number {
    return (now - this.buildStart) / 1000;
  }
}

/**
 * Adaptive resolution: if frames run well under 30fps, render fewer pixels.
 */
export class AdaptiveQuality {
  /** Render-buffer scale, 0.5..1. */
  quality = 1;
  private frameAvg = 16;
  private frameCount = 0;

  /** Record a frame's duration (seconds). Returns true when quality dropped. */
  sample(dt: number): boolean {
    this.frameAvg += (dt * 1000 - this.frameAvg) * 0.05;
    if (++this.frameCount > 90 && this.frameAvg > 40 && this.quality > 0.5) {
      this.quality = Math.max(0.5, this.quality * 0.8);
      this.frameCount = 0;
      this.frameAvg = 16;
      return true;
    }
    return false;
  }
}
