// The phone at the bottom of the page. It waits at the edge; a click slides
// it up and calls AI Karl, and once he picks up it zooms, with his face on
// the LCD and what's said behind it.

import { Call, type CallSocket, type EndReason } from './call.ts';
import type { Dots } from './dots.ts';
import { drawFace, type Mouth, MOUTHS } from './face.ts';
import { drawScreen, type Screen } from './lcd.ts';
import { MouthTracker } from './mouth.ts';
import { LcdPainter } from './painter.ts';
import { PHONE_SVG } from './phone.ts';
import { openSound } from './sound.ts';
import { Transcript, WordsView } from './words.ts';

/** Where the phone is: style.css has a place and size for each. */
type Place = 'hidden' | 'waiting' | 'calling' | 'live';

/** What the LCD says once a call is over; hanging up says how long it was. */
export const ENDINGS: Record<Exclude<EndReason, 'hung-up'>, [title: string, line: string]> = {
  busy: ['Line is busy', 'Try again soon'],
  off: ['Not around', 'Try another day'],
  limit: ['Enough for today', 'Call tomorrow'],
  time: ['Time is up', 'Nice talking'],
  idle: ['Still there?', 'Call me back'],
  error: ['Call dropped', 'Tap to retry'],
  dropped: ['Call dropped', 'Tap to retry'],
  'no-mic': ['I need your mic', 'Tap to retry'],
};
const ENDING_MS = 3200;
const NUDGE_MS = 2600;
const BLINK_MS = 130;

const button = (className: string, label: string, onClick: () => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
};

const clock = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class PhoneWidget {
  private readonly lcd = new LcdPainter();
  private readonly words = new WordsView();
  private readonly status = document.createElement('p');
  private readonly startButton = button('call-start', 'Call AI Karl', () => this.start());
  private readonly endButton = button('call-end', 'End the call', () => this.call?.end());
  private readonly faces: Record<Mouth, Dots>;
  private readonly blinks: Record<Mouth, Dots>;

  private call: Call | null = null;
  /** The call before, which may still sound busy. */
  private last: Call | null = null;
  private transcript = new Transcript();
  private mouth = new MouthTracker();
  private raf = 0;
  private lastFrame = 0;
  private answeredAt = 0;
  private nextBlink = 0;
  /** The LCD shows a message, not the face, until then. */
  private nudgeUntil = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private wakeLock: WakeLockSentinel | null = null;

  constructor(private readonly connect: () => CallSocket) {
    const draw = (shut: boolean) =>
      Object.fromEntries(MOUTHS.map((m) => [m, drawFace(m, shut)])) as Record<Mouth, Dots>;
    this.faces = draw(false);
    this.blinks = draw(true);
  }

  mount(parent: HTMLElement): void {
    const phone = document.createElement('div');
    phone.className = 'call-phone';
    phone.innerHTML = PHONE_SVG;
    this.lcd.canvas.className = 'call-lcd';
    this.lcd.canvas.setAttribute('aria-hidden', 'true');
    this.status.className = 'call-status';
    this.status.setAttribute('role', 'status');
    this.endButton.hidden = true;
    phone.append(this.lcd.canvas, this.startButton, this.endButton);
    const shade = document.createElement('div');
    shade.className = 'call-shade';
    parent.append(shade, this.words.el, phone, this.status);

    this.screen({ kind: 'waiting' });
    this.place('hidden');
    phone.getBoundingClientRect(); // so it slides in from below
    this.place('waiting');

    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.call?.end();
    });
    addEventListener('pagehide', () => this.call?.end());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.call) return;
      this.call.wake();
      void this.stayOn();
    });
  }

  private place(place: Place): void {
    document.documentElement.dataset['call'] = place;
  }

  private screen(screen: Screen): void {
    this.lcd.show(drawScreen(screen));
  }

  private start(): void {
    if (this.call) return;
    clearTimeout(this.settle);
    this.last?.hush();
    this.transcript = new Transcript();
    this.mouth = new MouthTracker();
    this.words.show([]);
    this.answeredAt = this.nudgeUntil = 0;
    this.place('calling');
    this.screen({ kind: 'calling', hint: 'Allow mic' });
    this.status.textContent = 'Calling AI Karl. Allow the microphone to talk.';
    this.startButton.hidden = true;
    this.endButton.hidden = false;
    this.endButton.focus({ preventScroll: true });
    this.call = new Call({
      open: openSound,
      connect: this.connect,
      ringing: () => this.screen({ kind: 'volume' }),
      answered: () => this.answered(),
      partial: (firm, rest) => {
        this.transcript.partial(firm, rest);
        this.words.show(this.transcript.shown());
      },
      words: (who, text) => {
        this.transcript.add(who, text);
        if (who === 'visitor') this.words.show(this.transcript.shown());
      },
      said: () => {
        this.transcript.finish();
        this.words.show(this.transcript.shown());
      },
      interrupted: () => this.transcript.interrupt(),
      silence: () => {
        this.nudgeUntil = performance.now() + NUDGE_MS;
        this.screen({ kind: 'volume' });
      },
      ended: (reason) => this.ended(reason),
    });
    void this.call.start();
    void this.stayOn();
  }

  private answered(): void {
    this.answeredAt = this.lastFrame = performance.now();
    this.nextBlink = this.answeredAt + 1500;
    this.status.textContent = 'AI Karl picked up.';
    this.place('live');
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  /** The face, moved by the voice as it plays, and the words with it. */
  private frame(now: number): void {
    if (!this.call) return;
    this.raf = requestAnimationFrame((next) => this.frame(next));
    const voice = this.call.voice();
    const seconds = Math.min(0.25, Math.max(0, now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (this.transcript.tick(seconds, voice !== null)) this.words.show(this.transcript.shown());

    const mouth = this.mouth.update(now, voice ?? { level: 0, dark: 0 });
    if (now > this.nextBlink + BLINK_MS) this.nextBlink = now + 1800 + Math.random() * 3500;
    if (now < this.nudgeUntil) return;
    this.lcd.show((now >= this.nextBlink ? this.blinks : this.faces)[mouth]);
  }

  private ended(reason: EndReason): void {
    this.last = this.call;
    this.call = null;
    cancelAnimationFrame(this.raf);
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
    const [title, line] =
      reason === 'hung-up'
        ? ['Call ended', this.answeredAt ? clock(performance.now() - this.answeredAt) : '']
        : ENDINGS[reason];
    this.screen({ kind: 'message', title, line });
    this.status.textContent = `${title}. ${line}`;
    this.place('calling');
    this.words.show([]);
    const focused = document.activeElement === this.endButton;
    this.endButton.hidden = true;
    this.startButton.hidden = false;
    if (focused) this.startButton.focus({ preventScroll: true });
    this.settle = setTimeout(() => {
      this.screen({ kind: 'waiting' });
      this.place('waiting');
    }, ENDING_MS);
  }

  /** Keep the screen on, where the browser can: phones mute a page when it goes off. */
  private async stayOn(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.call) this.wakeLock = lock ?? null;
      else void lock?.release();
    } catch {
      // The call works without it.
    }
  }
}
