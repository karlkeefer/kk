// Puts the phone on the page if there's someone to call.

import { PhoneWidget } from './widget.ts';

/** Where sb-public is, such as https://name.ts.net:10000. Unset: no phone. */
const CALL_URL = import.meta.env['VITE_CALL_URL'] as string | undefined;

export async function addPhone(): Promise<void> {
  if (import.meta.env.DEV && !CALL_URL) {
    const { FakeSocket } = await import('./fake.ts');
    return new PhoneWidget(() => new FakeSocket()).mount(document.body);
  }
  if (!CALL_URL || !('AudioWorkletNode' in window)) return;
  try {
    const res = await fetch(`${CALL_URL}/status`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const { state } = (await res.json()) as { state: 'open' | 'busy' | 'off' };
    if (!res.ok || state === 'off') return;
  } catch {
    return; // the Mac is off or asleep: nobody to call
  }
  new PhoneWidget(() => new WebSocket(`${CALL_URL.replace(/^http/, 'ws')}/call`)).mount(document.body);
}
