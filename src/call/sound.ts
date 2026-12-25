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
  /** One ring of a phone being called. */
  ring(): void;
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
  const close = () => {
    mic?.getTracks().forEach((t) => t.stop());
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
    ring: () => ring(ctx),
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

/** The tone a caller hears while the other phone rings: 440 and 480 Hz. */
function ring(ctx: AudioContext): void {
  const gain = ctx.createGain();
  const start = ctx.currentTime + 0.05;
  const end = start + RING_MS / 1000;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.09, start + 0.02);
  gain.gain.setValueAtTime(0.09, end - 0.03);
  gain.gain.linearRampToValueAtTime(0, end);
  gain.connect(ctx.destination);
  for (const hz of [440, 480]) {
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    osc.connect(gain);
    osc.start(start);
    osc.stop(end);
  }
}
