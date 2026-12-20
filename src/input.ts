// Turn link interactions into active-link changes. Mouse and pen hover
// trigger a link's effect; touch devices (no hover) trigger it on press and
// let it linger a moment after release; keyboard focus triggers it too.

import type { ActiveLink } from './active-link.ts';
import { linkMode } from './modes.ts';

/** Was this focus from the keyboard (as opposed to a click)? */
function focusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true; // browsers without :focus-visible
  }
}

/** Wire every `[data-fx]` link under `root` to `active`. */
export function bindLinks(root: ParentNode, active: ActiveLink): void {
  for (const link of root.querySelectorAll<HTMLElement>('a[data-fx]')) {
    const mode = linkMode(link.dataset['fx']);
    if (mode === undefined) continue;

    link.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') active.set(mode);
    });
    link.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') active.clear(mode);
    });
    link.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') active.set(mode);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerType === 'touch') active.release(mode);
    };
    link.addEventListener('pointerup', release);
    link.addEventListener('pointercancel', release);
    link.addEventListener('focus', () => {
      if (focusVisible(link)) active.set(mode);
    });
    link.addEventListener('blur', () => active.clear(mode));
  }
}
