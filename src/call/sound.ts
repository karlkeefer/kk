// The microphone and speaker for a call, through one worklet (worklet.ts).

import { measure, type Voice } from './mouth.ts';
import type { FromWorklet, ToWorklet } from './worklet.ts';
import worklet from './worklet.ts?worker&url';

export interface SoundEvents {
  mic(pcm: ArrayBuffer): void;
  /** Everything given to play has been played. */
  drained(): void;
  /** The microphone was taken away: unplugged, or its permission ended. */
  lost(): void;
}

export interface CallSound {
  /** Add speech (PCM16 at 24 kHz) after what's still to play. */
  play(pcm: ArrayBuffer): void;
  /** Drop the speech not yet played. */
  clear(): void;
  /** Hold the speech, or go on with it. */
  pause(on: boolean): void;
  /** Turn the speech down, or back up. */
  down(on: boolean): void;
  /** One ring of a phone being called. */
  ring(): void;
  /** Give the microphone back, and close after the tone of a busy line. */
  busy(): void;
  /** The speech playing at this moment. */
  voice(): Voice;
  /** Start the sound again where the browser stopped it in the background. */
  wake(): void;
  close(): void;
}

/**
 * Ask for the microphone and start both. Call it from a click: browsers let a
 * page make sound only then.
 */
export async function openSound(on: SoundEvents): Promise<CallSound> {
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (!media) throw new Error('this browser gives the page no microphone');
  const ctx = new AudioContext();
  let mic: MediaStream | undefined;
  const release = () => mic?.getTracks().forEach((t) => t.stop());
  const close = () => {
    release();
    if (ctx.state !== 'closed') void ctx.close();
  };
  let node: AudioWorkletNode;
  try {
    void ctx.resume();
    // The microphone is asked for last, so nothing failing leaves it on.
    await ctx.audioWorklet.addModule(worklet);
    node = new AudioWorkletNode(ctx, 'call-audio', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    mic = await media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    ctx.createMediaStreamSource(mic).connect(node);
  } catch (err) {
    close();
    throw err;
  }

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.3;
  node.connect(analyser).connect(ctx.destination);
  const samples = new Float32Array(analyser.fftSize);
  const spectrum = new Float32Array(analyser.frequencyBinCount);

  let given = 0;
  let stopRing = () => {};
  node.port.onmessage = (ev: MessageEvent<FromWorklet>) => {
    if ('mic' in ev.data) on.mic(ev.data.mic);
    else if (ev.data.drained === given) on.drained(); // else more is on its way there
  };
  for (const t of mic.getTracks()) t.addEventListener('ended', () => on.lost());
  const tell = (m: ToWorklet, move: Transferable[] = []) => node.port.postMessage(m, move);

  return {
    play: (pcm) => {
      given++;
      tell({ play: pcm }, [pcm]);
    },
    clear: () => tell({ clear: true }),
    pause: (paused) => tell({ paused }),
    down: (down) => tell({ down }),
    ring: () => {
      stopRing = tone(ctx, [440, 480], [0]);
    },
    busy: () => {
      release();
      node.disconnect();
      stopRing();
      tone(ctx, [480, 620], [0, 1, 2], 0.5);
      setTimeout(close, BUSY_MS);
    },
    voice: () => {
      analyser.getFloatTimeDomainData(samples);
      analyser.getFloatFrequencyData(spectrum);
      return measure(samples, spectrum, ctx.sampleRate / analyser.fftSize);
    },
    wake: () => void ctx.resume(),
    close,
  };
}

export const RING_MS = 1300;

/** How long a busy line sounds: three beeps. */
export const BUSY_MS = 2700;

/**
 * A phone network's tone: two pitches together, for `length` seconds from each
 * of `starts`. Returns how to stop it early.
 */
function tone(ctx: AudioContext, pitches: number[], starts: number[], length = RING_MS / 1000): () => void {
  const gain = ctx.createGain();
  const first = ctx.currentTime + 0.05;
  gain.gain.setValueAtTime(0, 0);
  for (const start of starts) {
    const from = first + start;
    const to = from + length;
    gain.gain.setValueAtTime(0, from);
    gain.gain.linearRampToValueAtTime(0.09, from + 0.02);
    gain.gain.setValueAtTime(0.09, to - 0.03);
    gain.gain.linearRampToValueAtTime(0, to);
  }
  gain.connect(ctx.destination);
  for (const hz of pitches) {
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    osc.connect(gain);
    osc.start(first);
    osc.stop(first + starts.at(-1)! + length);
  }
  return () => gain.disconnect();
}
