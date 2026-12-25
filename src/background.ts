// The animated moon background: owns the render loop and ties together
// input, animation, audio and the WebGL renderer.

import { ActiveLink } from './active-link.ts';
import { AdaptiveQuality, Animator, shaderTime } from './animation.ts';
import { BeatPlayer, browserBeatEnv } from './audio/beat.ts';
import { IMAGE_SRC } from './config.ts';
import type { Renderer } from './gl/renderer.ts';
import { bindLinks } from './input.ts';
import { bufferSize, sceneLayout, type SceneLayout } from './layout.ts';
import { Mode } from './modes.ts';

/** On the phone (src/call), where the beat would play over the voice. */
const inCall = () => ['calling', 'live'].includes(document.documentElement.dataset['call'] ?? '');

export class Background {
  private readonly animator = new Animator();
  private readonly quality = new AdaptiveQuality();
  private readonly active = new ActiveLink(() => this.kick());
  private readonly beat = new BeatPlayer(browserBeatEnv());
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly noHover = matchMedia('(hover: none)');
  private layout: SceneLayout = sceneLayout(innerWidth, innerHeight);
  private raf = 0;
  /** Needs a redraw even if nothing is animating. */
  private dirty = true;

  constructor(private readonly renderer: Renderer) {}

  /**
   * Put the canvas on the page and start loading the photo. `onReady` runs
   * once the photo is showing, or if it fails to load (the CSS background is
   * the fallback).
   */
  start(onReady: () => void): void {
    const { canvas } = this.renderer;
    document.body.insertBefore(canvas, document.body.firstChild);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // allows the context to be restored
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        this.renderer.init();
        this.resize();
      } catch {
        canvas.remove();
      }
    });

    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.kick());
    this.reduceMotion.addEventListener?.('change', () => this.kick());
    this.beat.listen(window);
    bindLinks(document, this.active);
    this.resize();

    const img = new Image();
    img.onload = () => {
      this.renderer.setImage(img);
      this.dirty = true;
      canvas.classList.add('ready');
      onReady();
      this.kick();
    };
    img.onerror = () => onReady();
    img.src = IMAGE_SRC;
  }

  private resize(): void {
    const { width, height } = bufferSize(innerWidth, innerHeight, devicePixelRatio, this.quality.quality);
    this.renderer.resize(width, height);
    this.layout = sceneLayout(innerWidth, innerHeight);
    // Resizing clears the canvas: redraw now so it never flashes black.
    if (this.renderer.hasImage && !this.renderer.contextLost) this.render(performance.now());
    this.dirty = true;
    this.kick();
  }

  /** Request a frame, unless one is pending or there's nothing to show. */
  private kick(): void {
    if (!this.raf && this.renderer.hasImage && !document.hidden) {
      this.raf = requestAnimationFrame((now) => this.frame(now));
    }
  }

  private frame(now: number): void {
    this.raf = 0;
    const active = this.active.mode;
    const step = this.animator.step({
      now,
      active,
      reduceMotion: this.reduceMotion.matches,
      noHover: this.noHover.matches,
      dirty: this.dirty,
    });
    this.beat.update(now, active === Mode.KeefLeBeef && !inCall());
    if (step.draw) {
      this.dirty = false;
      this.render(now);
    }
    if (this.quality.sample(step.dt)) this.resize();
    if (step.continue) this.kick();
  }

  private render(now: number): void {
    this.renderer.draw({
      time: shaderTime(now),
      buildTime: this.animator.buildTimeAt(now),
      weights: this.animator.weights,
      layout: this.layout,
    });
  }
}
