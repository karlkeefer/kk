// A stand-in for sb-public, for working on the phone (`npm run dev`) and for
// tests. It greets, and answers a couple of seconds of microphone audio with
// its next line, whatever was said, in a voice of buzzes shaped like vowels.

import type { CallSocket, ServerEvent } from './call.ts';
import { RATE } from './resample.ts';

const LINES = [
  "Hey, what's up?",
  "OK, so you called a phone on a website. I guess we're doing this.",
  'I build software, make short films, and some beats. What do you want to know?',
  'Hmm, good question. Maybe ask the real me about that one.',
];
const HEARD = ['Who is this?', 'What do you do?', 'What should I ask you?'];

// The first two resonances of a few vowels, in Hz.
const VOWELS: [number, number][] = [
  [750, 1250], // ah
  [420, 800], // oh
  [500, 1850], // eh
  [320, 2250], // ee
  [340, 850], // oo
];

/** About as long as saying `text`: a syllable a vowel group, a rest a comma. */
export function babble(text: string): Int16Array<ArrayBuffer> {
  const out: number[] = [];
  let phase = 0;
  text.toLowerCase().match(/[aeiouy]+|[,.?]/g)?.forEach((part, i) => {
    const rest = /[,.?]/.test(part);
    const length = Math.round(RATE * (rest ? 0.22 : 0.17));
    const [f1, f2] = VOWELS[(part.charCodeAt(0) + i) % VOWELS.length]!;
    for (let n = 0; n < length; n++) {
      const pitch = 118 + 14 * Math.sin(i);
      phase = (phase + pitch / RATE) % 1;
      const t = phase / pitch;
      const ring = Math.exp(-t * 500) * Math.sin(2 * Math.PI * f1 * t) + 0.5 * Math.exp(-t * 700) * Math.sin(2 * Math.PI * f2 * t);
      out.push(rest ? 0 : ring * 9000 * Math.sin((Math.PI * n) / length) ** 0.6);
    }
  });
  return Int16Array.from(out);
}

export class FakeSocket implements CallSocket {
  readyState: CallSocket['readyState'] = 1;
  bufferedAmount = 0;
  binaryType: BinaryType = 'blob';
  onmessage: CallSocket['onmessage'] = null;
  onclose: CallSocket['onclose'] = null;
  private reply = 0;
  private heardBytes = 0;
  private hearing = false;

  constructor(private readonly speech: (line: number, text: string) => Int16Array<ArrayBuffer> = (_, t) => babble(t)) {
    setTimeout(() => {
      this.event({ type: 'ready', seconds: 180 });
      this.answer();
    }, 300);
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    if (!(data instanceof ArrayBuffer)) return;
    this.heardBytes += data.byteLength;
    if (!this.hearing && this.heardBytes > 0) {
      this.hearing = true;
      this.event({ type: 'hearing' });
    } else if (this.hearing && this.heardBytes <= RATE * 2 * 1.2) {
      // A word every 300 ms, the last two not yet firm, as sb-public's come.
      const words = HEARD[(this.reply - 1) % HEARD.length]!.split(' ');
      const step = RATE * 2 * 0.3;
      if (Math.floor(this.heardBytes / step) > Math.floor((this.heardBytes - data.byteLength) / step)) {
        const n = Math.min(words.length, Math.floor(this.heardBytes / step));
        const firm = Math.max(0, n - 2);
        this.event({ type: 'partial', firm: words.slice(0, firm).join(' '), text: words.slice(firm, n).join(' ') });
      }
    } else if (this.hearing) {
      this.hearing = false;
      this.event({ type: 'heard', text: HEARD[(this.reply - 1) % HEARD.length]! });
      this.answer();
    }
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.call(this as unknown as WebSocket, new CloseEvent('close'));
  }

  private answer(): void {
    const line = this.reply % LINES.length;
    const text = LINES[line]!;
    const id = ++this.reply;
    const pcm = this.speech(line, text);
    this.event({ type: 'text', id, text });
    this.event({ type: 'speaking', id });
    this.post(pcm.buffer);
    this.event({ type: 'spoken', id });
    // Deaf until it has finished, and for a moment more.
    this.heardBytes = -(pcm.byteLength + RATE * 2 * 4);
  }

  private event(ev: ServerEvent): void {
    this.post(JSON.stringify(ev));
  }

  private post(data: string | ArrayBuffer): void {
    setTimeout(() => {
      if (this.readyState === 1) this.onmessage?.call(this as unknown as WebSocket, new MessageEvent('message', { data }));
    });
  }
}
