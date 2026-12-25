// The call's sound, on the browser's audio thread: the microphone out to the
// page in small PCM16 frames, and speech from the page to the speaker, in the
// one node (see resample.ts).

import { Down, Player, RATE, toPCM } from './resample.ts';

// What the audio thread has that TypeScript's DOM types leave out.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

/** What the page tells it. */
export type ToWorklet = { play: ArrayBuffer } | { clear: true } | { paused: boolean } | { down: boolean };
/** What it tells the page: microphone audio, or that all the speech it was given, in so many pieces, is played. */
export type FromWorklet = { mic: ArrayBuffer } | { drained: number };

/** How much microphone audio goes in a frame: 40 ms. */
const FRAME = (RATE * 40) / 1000;

class CallAudio extends AudioWorkletProcessor {
  private readonly down = new Down(sampleRate);
  private readonly player = new Player(sampleRate);
  private readonly mic: number[] = [];
  private given = 0;

  constructor() {
    super();
    this.port.onmessage = (ev: MessageEvent<ToWorklet>) => {
      const m = ev.data;
      if ('play' in m) {
        this.given++;
        this.player.push(new Int16Array(m.play));
      } else if ('clear' in m) this.player.clear();
      else if ('down' in m) this.player.down = m.down;
      else this.player.paused = m.paused;
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const heard = inputs[0]?.[0];
    if (heard) this.mic.push(...this.down.push(heard));
    if (this.mic.length >= FRAME) {
      const pcm = toPCM(this.mic.splice(0, FRAME)).buffer;
      this.port.postMessage({ mic: pcm } satisfies FromWorklet, [pcm]);
    }
    const out = outputs[0]?.[0];
    if (out) {
      const had = !this.player.empty;
      this.player.pull(out);
      if (had && this.player.empty) this.port.postMessage({ drained: this.given } satisfies FromWorklet);
    }
    return true;
  }
}

registerProcessor('call-audio', CallAudio);
