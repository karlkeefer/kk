// A call with AI Karl. The server (sb's cmd/sb-public) hears, answers and
// speaks; this sends it the microphone and plays what comes back.
//
// Binary frames are audio both ways, PCM16 mono at 24 kHz; text frames are
// the JSON events below. The server speaks first.

import { type CallSound, RING_MS, type SoundEvents } from './sound.ts';

/** Why the server hangs up. */
export type Bye = 'busy' | 'off' | 'limit' | 'time' | 'idle' | 'error';
/** Why a call is over: the server's reasons, and the page's own. */
export type EndReason = Bye | 'hung-up' | 'dropped' | 'no-mic';

export type ServerEvent =
  /** The call is on, for at most `seconds`. The greeting follows, as reply 1. */
  | { type: 'ready'; seconds: number }
  /** The visitor started to speak. */
  | { type: 'hearing' }
  /** What they're saying, so far, while they say it: `firm` is unlikely to change, `text` after it may. */
  | { type: 'partial'; firm?: string; text: string }
  /** What they said: empty for a noise. With words, the reply being said has stopped. */
  | { type: 'heard'; text: string; error?: boolean }
  /** The audio that follows is this reply's. Ids only go up. It cuts in on one without its `spoken`. */
  | { type: 'speaking'; id: number }
  /** More of a reply's words. */
  | { type: 'text'; id: number; text: string }
  /** All of a reply's audio is sent. */
  | { type: 'spoken'; id: number; error?: boolean }
  | { type: 'bye'; reason: Bye };

/** The parts of a WebSocket a call uses. */
export type CallSocket = Pick<
  WebSocket,
  'readyState' | 'bufferedAmount' | 'binaryType' | 'send' | 'close' | 'onmessage' | 'onclose'
>;

export interface CallHost {
  /** Ask for the microphone and start the sound. */
  open(on: SoundEvents): Promise<CallSound>;
  connect(): CallSocket;
  /** The microphone is allowed and the phone rings. */
  ringing(): void;
  /** Karl picked up. */
  answered(): void;
  /** What the visitor is saying so far, until it's heard; both empty clears it. */
  partial(firm: string, rest: string): void;
  /** Words to show, from Karl or the visitor. */
  words(who: 'karl' | 'visitor', text: string): void;
  /** Karl finished what he was saying. */
  said(): void;
  /** Karl was talked over: the rest of what he was saying won't be said. */
  interrupted(): void;
  /** Nothing was heard for a while after the greeting: maybe they can't hear. */
  silence(): void;
  ended(reason: EndReason): void;
}

/** Microphone audio waiting on a slow link past this (1.5 s) is dropped. */
const BACKED_UP = 72000;
export const SILENCE_MS = 8000;
/** Speech is only turned down at first when something is heard, as it may be a noise: a cough, or his own voice in the room. */
export const HOLD_MS = 3000;

export class Call {
  private sound: CallSound | null = null;
  private socket: CallSocket | null = null;
  private over = false;
  private ready = false;
  private rung = false;
  private answered = false;
  /** Things being said that haven't come back as words yet. */
  private hearing = 0;
  private hold: ReturnType<typeof setTimeout> | undefined;
  private held = false;
  private heardAny = false;
  /** Replies: whose audio is arriving, the newest seen, and the last stopped. */
  private speaking = 0;
  private newest = 0;
  private stopped = 0;
  private playing = false;
  /** All of the newest reply's audio has arrived. */
  private sent = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private readonly host: CallHost) {}

  /** Call it from a click: browsers let a page make sound only then. */
  async start(): Promise<void> {
    let sound: CallSound;
    try {
      sound = await this.host.open({
        mic: (pcm) => this.sendMic(pcm),
        drained: () => {
          this.playing = false;
          if (this.sent) this.host.said();
        },
        lost: () => this.end('no-mic'),
      });
    } catch (err) {
      console.warn('No microphone for the call.', err);
      return this.end('no-mic');
    }
    // Hung up while the browser asked for the microphone.
    if (this.over) return sound.close();
    this.sound = sound;
    sound.pause(true); // the greeting waits for the ring
    sound.ring();
    this.host.ringing();
    this.after(RING_MS + 250, () => {
      this.rung = true;
      this.pickUp();
    });
    const socket = this.host.connect();
    socket.binaryType = 'arraybuffer';
    socket.onmessage = (ev: MessageEvent<string | ArrayBuffer>) => this.message(ev.data);
    socket.onclose = () => this.end('dropped');
    this.socket = socket;
  }

  end(reason: EndReason = 'hung-up'): void {
    if (this.over) return;
    this.over = true;
    this.timers.forEach(clearTimeout);
    clearTimeout(this.hold);
    this.socket?.close();
    if (reason === 'busy' || reason === 'limit') this.sound?.busy();
    else this.sound?.close();
    this.host.ended(reason);
  }

  /** Cut the busy tone short. */
  hush(): void {
    if (this.over) this.sound?.close();
  }

  /** What's playing now, for the mouth; null while nothing is. */
  voice(): ReturnType<CallSound['voice']> | null {
    return this.playing && this.answered && !this.held ? (this.sound?.voice() ?? null) : null;
  }

  wake(): void {
    this.sound?.wake();
  }

  private after(ms: number, run: () => void): void {
    this.timers.add(setTimeout(run, ms));
  }

  private pickUp(): void {
    if (this.answered || !this.ready || !this.rung) return;
    this.answered = true;
    this.sound?.pause(false);
    this.host.answered();
    this.after(SILENCE_MS, () => {
      if (!this.heardAny && !this.hearing) this.host.silence();
    });
  }

  private sendMic(pcm: ArrayBuffer): void {
    const s = this.socket;
    if (this.answered && s?.readyState === 1 && s.bufferedAmount < BACKED_UP) s.send(pcm);
  }

  /** Hold what's playing, or go on with it. */
  private keep(held: boolean): void {
    this.held = held;
    this.sound?.pause(held);
  }

  /** Drop the reply being said, and the rest of it. */
  private stop(): void {
    this.stopped = this.newest;
    this.playing = false;
    this.sound?.clear();
    this.host.interrupted();
  }

  private message(data: string | ArrayBuffer): void {
    if (this.over) return;
    if (typeof data !== 'string') {
      // Audio of a reply stopped since it was sent is dropped.
      if (this.speaking <= this.stopped) return;
      this.playing = true;
      this.sound?.play(data);
      return;
    }
    const ev = JSON.parse(data) as ServerEvent;
    switch (ev.type) {
      case 'ready':
        this.ready = true;
        return this.pickUp();
      case 'hearing':
        // Until it's known whether that was words or a noise.
        if (this.hearing++) return;
        this.sound?.down(true);
        this.hold = setTimeout(() => this.keep(true), HOLD_MS);
        return;
      case 'partial':
        if (this.hearing) this.host.partial(ev.firm ?? '', ev.text);
        return;
      case 'heard':
        this.hearing = Math.max(0, this.hearing - 1);
        this.host.partial('', ''); // the words, or a noise after all
        if (ev.text) {
          this.heardAny = true;
          this.stop();
          this.host.words('visitor', ev.text);
        }
        if (this.hearing) return;
        clearTimeout(this.hold);
        this.sound?.down(false);
        this.keep(false);
        return;
      case 'speaking':
        // A goodbye cuts in on the reply before it, which then never ends.
        if (!this.sent && this.newest > this.stopped && ev.id > this.newest) this.stop();
        this.speaking = ev.id;
        this.sent = false;
        this.newest = Math.max(this.newest, ev.id);
        return;
      case 'text':
        this.newest = Math.max(this.newest, ev.id);
        if (ev.id > this.stopped) this.host.words('karl', ev.text);
        return;
      case 'spoken':
        if (ev.id !== this.newest || ev.id <= this.stopped) return;
        this.sent = true;
        if (!this.playing) this.host.said();
        return;
      case 'bye':
        return this.end(ev.reason);
    }
  }
}
