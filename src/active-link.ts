// Which link's effect is showing. Pointer, touch and keyboard input all feed
// into this one place.

import { TOUCH_LINGER_MS } from './config.ts';
import type { LinkMode } from './modes.ts';

export const NONE = -1;

export class ActiveLink {
  /** The active link's mode, or NONE. */
  mode: LinkMode | typeof NONE = NONE;
  private lingerTimer: ReturnType<typeof setTimeout> | undefined;

  /** @param onChange called whenever the active link changes. */
  constructor(private readonly onChange: () => void) {}

  /** Make `mode` the active link. */
  set(mode: LinkMode): void {
    clearTimeout(this.lingerTimer);
    this.mode = mode;
    this.onChange();
  }

  /** Clear the active link: any link, or only if `mode` is the one active. */
  clear(mode?: LinkMode): void {
    if (mode === undefined || this.mode === mode) {
      this.mode = NONE;
      this.onChange();
    }
  }

  /** A finger lifted: let `mode`'s effect linger briefly, then clear it. */
  release(mode: LinkMode, delay = TOUCH_LINGER_MS): void {
    clearTimeout(this.lingerTimer);
    this.lingerTimer = setTimeout(() => this.clear(mode), delay);
  }
}
