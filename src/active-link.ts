// Which link's effect is showing.

import type { LinkMode } from './modes.ts';

export const NONE = -1;

export class ActiveLink {
  /** The active link's mode, or NONE. */
  mode: LinkMode | typeof NONE = NONE;

  /** @param onChange called whenever the active link changes. */
  constructor(private readonly onChange: () => void) {}

  /** Make `mode` the active link. */
  set(mode: LinkMode): void {
    this.mode = mode;
    this.onChange();
  }

  /** Clear the active link, if it's still `mode`. */
  clear(mode: LinkMode): void {
    if (this.mode !== mode) return;
    this.mode = NONE;
    this.onChange();
  }
}
