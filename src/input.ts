// The page's links are an accordion (index.html), and the open one's effect
// shows on the moon.

import type { ActiveLink } from './active-link.ts';
import { linkMode } from './modes.ts';

/** Wire every `[data-fx]` item under `root` to `active`. */
export function bindLinks(root: ParentNode, active: ActiveLink): void {
  for (const item of root.querySelectorAll<HTMLDetailsElement>('details[data-fx]')) {
    const mode = linkMode(item.dataset['fx']);
    if (mode === undefined) continue;
    item.addEventListener('toggle', () => (item.open ? active.set(mode) : active.clear(mode)));
    if (item.open) active.set(mode); // the browser may bring the page back as it was left
  }
}
