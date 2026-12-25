import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Call, type CallHost, type CallSocket, HOLD_MS, type ServerEvent, SILENCE_MS } from './call.ts';
import { type CallSound, RING_MS, type SoundEvents } from './sound.ts';

function setup(open?: CallHost['open']) {
  let on!: SoundEvents;
  const sound = {
    play: vi.fn(),
    clear: vi.fn(),
    pause: vi.fn(),
    down: vi.fn(),
    ring: vi.fn(),
    busy: vi.fn(),
    voice: vi.fn(() => ({ level: 0.1, dark: 0.5 })),
    wake: vi.fn(),
    close: vi.fn(),
  } satisfies CallSound;
  const socket = {
    readyState: 1 as CallSocket['readyState'],
    bufferedAmount: 0,
    binaryType: 'blob' as BinaryType,
    send: vi.fn(),
    close: vi.fn(),
    onmessage: null as CallSocket['onmessage'],
    onclose: null as CallSocket['onclose'],
  };
  const host = {
    open: vi.fn(
      open ??
        ((events: SoundEvents) => {
          on = events;
          return Promise.resolve<CallSound>(sound);
        }),
    ),
    connect: vi.fn(() => socket),
    ringing: vi.fn(),
    answered: vi.fn(),
    partial: vi.fn(),
    words: vi.fn(),
    said: vi.fn(),
    interrupted: vi.fn(),
    silence: vi.fn(),
    ended: vi.fn(),
  } satisfies CallHost;
  const call = new Call(host);
  const receive = (data: string | ArrayBuffer) =>
    socket.onmessage?.call(null as unknown as WebSocket, { data } as MessageEvent);
  return {
    call,
    host,
    sound,
    socket,
    mic: (pcm: ArrayBuffer) => on.mic(pcm),
    drained: () => on.drained(),
    lost: () => on.lost(),
    event: (ev: ServerEvent) => receive(JSON.stringify(ev)),
    audio: () => receive(new ArrayBuffer(4)),
    drop: () => socket.onclose?.call(null as unknown as WebSocket, {} as CloseEvent),
  };
}

/** A call that Karl has picked up. */
async function answered() {
  const t = setup();
  await t.call.start();
  t.event({ type: 'ready', seconds: 180 });
  vi.advanceTimersByTime(RING_MS + 250);
  expect(t.host.answered).toHaveBeenCalledOnce();
  return t;
}

describe('Call', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('rings through before the greeting plays, however soon that comes', async () => {
    const t = setup();
    await t.call.start();
    expect(t.host.ringing).toHaveBeenCalledOnce();
    t.event({ type: 'ready', seconds: 180 });
    t.event({ type: 'speaking', id: 1 });
    t.audio();
    expect(t.sound.play).toHaveBeenCalledOnce();
    expect(t.sound.pause.mock.lastCall).toEqual([true]);
    expect(t.call.voice()).toBeNull();
    vi.advanceTimersByTime(RING_MS + 250);
    expect(t.host.answered).toHaveBeenCalledOnce();
    expect(t.sound.pause.mock.lastCall).toEqual([false]);
    expect(t.call.voice()).not.toBeNull();
  });

  it('keeps ringing until the server is ready', async () => {
    const t = setup();
    await t.call.start();
    vi.advanceTimersByTime(20_000);
    expect(t.host.answered).not.toHaveBeenCalled();
    t.event({ type: 'ready', seconds: 180 });
    expect(t.host.answered).toHaveBeenCalledOnce();
  });

  it('sends the microphone only once answered, and drops it on a backed-up link', async () => {
    const t = setup();
    await t.call.start();
    t.mic(new ArrayBuffer(2));
    expect(t.socket.send).not.toHaveBeenCalled();
    t.event({ type: 'ready', seconds: 180 });
    vi.advanceTimersByTime(RING_MS + 250);
    t.mic(new ArrayBuffer(2));
    expect(t.socket.send).toHaveBeenCalledOnce();
    t.socket.bufferedAmount = 1e6;
    t.mic(new ArrayBuffer(2));
    expect(t.socket.send).toHaveBeenCalledOnce();
  });

  it('stops a reply that is talked over, and drops the rest of its audio', async () => {
    const t = await answered();
    t.event({ type: 'speaking', id: 1 });
    t.audio();
    t.event({ type: 'hearing' });
    expect(t.sound.down.mock.lastCall).toEqual([true]);
    expect(t.call.voice()).not.toBeNull();
    vi.advanceTimersByTime(HOLD_MS);
    expect(t.sound.pause.mock.lastCall).toEqual([true]);
    expect(t.call.voice()).toBeNull();
    t.event({ type: 'heard', text: 'Wait' });
    expect(t.sound.clear).toHaveBeenCalledOnce();
    expect(t.host.interrupted).toHaveBeenCalledOnce();
    expect(t.host.words).toHaveBeenCalledWith('visitor', 'Wait');
    t.audio(); // still reply 1's
    t.event({ type: 'text', id: 1, text: 'and so' });
    expect(t.sound.play).toHaveBeenCalledOnce();
    expect(t.host.words).toHaveBeenCalledOnce();
    t.event({ type: 'speaking', id: 2 });
    t.audio();
    expect(t.sound.play).toHaveBeenCalledTimes(2);
  });

  it("keeps a reply's words if they come before its sound", async () => {
    const t = await answered();
    t.event({ type: 'text', id: 1, text: 'Hey' });
    t.event({ type: 'speaking', id: 1 });
    expect(t.host.interrupted).not.toHaveBeenCalled();
  });

  it('stays down until everything said has come back as words', async () => {
    const t = await answered();
    t.event({ type: 'hearing' });
    t.event({ type: 'hearing' });
    t.event({ type: 'heard', text: '' });
    expect(t.sound.down.mock.lastCall).toEqual([true]);
    t.event({ type: 'heard', text: '' });
    expect(t.sound.down.mock.lastCall).toEqual([false]);
  });

  it('lets a goodbye cut in on a reply, but not on one that was all sent', async () => {
    const t = await answered();
    t.event({ type: 'speaking', id: 1 });
    t.audio();
    t.event({ type: 'spoken', id: 1 });
    t.event({ type: 'speaking', id: 2 });
    expect(t.sound.clear).not.toHaveBeenCalled();
    t.audio();
    t.event({ type: 'speaking', id: 3 });
    expect(t.sound.clear).toHaveBeenCalledOnce();
    expect(t.host.interrupted).toHaveBeenCalledOnce();
    t.event({ type: 'text', id: 3, text: "I've gotta run." });
    expect(t.host.words).toHaveBeenLastCalledWith('karl', "I've gotta run.");
    t.audio();
    expect(t.sound.play).toHaveBeenCalledTimes(3);
  });

  it("shows what's being said until it's heard", async () => {
    const t = await answered();
    t.event({ type: 'partial', text: 'stray' });
    expect(t.host.partial).not.toHaveBeenCalled(); // nothing being heard
    t.event({ type: 'hearing' });
    t.event({ type: 'partial', firm: 'what do', text: 'you' });
    expect(t.host.partial).toHaveBeenLastCalledWith('what do', 'you');
    t.event({ type: 'heard', text: 'What do you do?' });
    expect(t.host.partial).toHaveBeenLastCalledWith('', '');
    expect(t.host.words).toHaveBeenLastCalledWith('visitor', 'What do you do?');
  });

  it('goes on after a noise that was no words', async () => {
    const t = await answered();
    t.event({ type: 'speaking', id: 1 });
    t.audio();
    t.event({ type: 'hearing' });
    t.event({ type: 'heard', text: '' });
    expect(t.sound.clear).not.toHaveBeenCalled();
    expect(t.sound.down.mock.calls).toEqual([[true], [false]]);
    vi.advanceTimersByTime(HOLD_MS);
    expect(t.sound.pause.mock.lastCall).toEqual([false]); // it was never held
  });

  it('says a reply is said once all its audio has arrived and played', async () => {
    const t = await answered();
    t.event({ type: 'speaking', id: 1 });
    t.audio();
    t.drained(); // a gap: more is coming
    expect(t.host.said).not.toHaveBeenCalled();
    t.audio();
    t.event({ type: 'spoken', id: 1 });
    expect(t.host.said).not.toHaveBeenCalled();
    t.drained();
    expect(t.host.said).toHaveBeenCalledOnce();
  });

  it('asks if they can hear when nothing is heard for a while', async () => {
    const t = await answered();
    vi.advanceTimersByTime(SILENCE_MS);
    expect(t.host.silence).toHaveBeenCalledOnce();

    const talked = await answered();
    talked.event({ type: 'heard', text: 'Hi' });
    vi.advanceTimersByTime(SILENCE_MS);
    expect(talked.host.silence).not.toHaveBeenCalled();
  });

  it("ends once, with the server's reason, and lets go of the microphone", async () => {
    const t = await answered();
    t.event({ type: 'bye', reason: 'time' });
    t.drop();
    expect(t.host.ended).toHaveBeenCalledOnce();
    expect(t.host.ended).toHaveBeenCalledWith('time');
    expect(t.sound.close).toHaveBeenCalledOnce();
    expect(t.socket.close).toHaveBeenCalledOnce();
  });

  it.each(['busy', 'limit'] as const)('sounds busy when the server says %s, until hushed', async (reason) => {
    const t = setup();
    await t.call.start();
    t.event({ type: 'bye', reason });
    expect(t.host.ended).toHaveBeenCalledWith(reason);
    expect(t.sound.busy).toHaveBeenCalledOnce();
    expect(t.sound.close).not.toHaveBeenCalled();
    t.call.hush();
    expect(t.sound.close).toHaveBeenCalledOnce();
  });

  it('ends when the link drops or the microphone goes', async () => {
    const a = await answered();
    a.drop();
    expect(a.host.ended).toHaveBeenCalledWith('dropped');
    const b = await answered();
    b.lost();
    expect(b.host.ended).toHaveBeenCalledWith('no-mic');
  });

  it('never calls the server without a microphone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup(() => Promise.reject(new Error('denied')));
    await t.call.start();
    expect(t.host.connect).not.toHaveBeenCalled();
    expect(t.host.ended).toHaveBeenCalledWith('no-mic');
  });

  it('lets go of a microphone allowed after hanging up', async () => {
    const t = setup();
    const starting = t.call.start();
    t.call.end();
    await starting;
    expect(t.sound.close).toHaveBeenCalledOnce();
    expect(t.host.connect).not.toHaveBeenCalled();
  });
});
