import { describe, expect, it } from 'vitest';
import { Down, Player, RATE, toPCM } from './resample.ts';

const sine = (hz: number, rate: number, n: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (a: ArrayLike<number>) => Math.sqrt(Array.from(a).reduce((sum, s) => sum + s * s, 0) / a.length);

describe('Down', () => {
  it.each([48000, 44100])('brings %i Hz to the server rate without losing a sample', (rate) => {
    const down = new Down(rate);
    const input = sine(300, rate, rate);
    let out: number[] = [];
    for (let i = 0; i < input.length; i += 128) out = out.concat(down.push(input.subarray(i, i + 128)));
    expect(Math.abs(out.length - RATE)).toBeLessThanOrEqual(1);
    expect(rms(out)).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

describe('Player', () => {
  it('plays chunks through at the card rate, then silence', () => {
    const p = new Player(48000);
    p.push(new Int16Array([0, 8192]));
    p.push(new Int16Array([16384, 16384]));
    const out = new Float32Array(12);
    p.pull(out);
    expect([...out]).toEqual([0, 0.125, 0.25, 0.375, 0.5, 0.5, 0.5, 0.5, 0, 0, 0, 0]);
    expect(p.empty).toBe(true);
  });

  it('holds while paused and forgets when cleared', () => {
    const p = new Player(RATE);
    p.push(new Int16Array([16384, 16384]));
    p.paused = true;
    const out = new Float32Array(2);
    p.pull(out);
    expect([...out]).toEqual([0, 0]);
    expect(p.empty).toBe(false);
    p.clear();
    p.paused = false;
    p.pull(out);
    expect([...out]).toEqual([0, 0]);
  });
});

it('Player turns down and back up over a moment, without a gap', () => {
  const p = new Player(RATE);
  p.push(new Int16Array(RATE).fill(16384));
  const pull = () => {
    const out = new Float32Array(RATE / 10);
    p.pull(out);
    return out;
  };
  expect(pull().every((s) => s === 0.5)).toBe(true);
  p.down = true;
  const falling = pull();
  expect(falling.every((s, i) => s > 0 && (i === 0 || s <= falling[i - 1]!))).toBe(true);
  expect(falling[0]).toBeGreaterThan(0.49);
  expect(pull().every((s) => Math.abs(s - 0.1) < 1e-6)).toBe(true);
  p.down = false;
  expect(pull().at(-1)).toBeCloseTo(0.5);
});

it('toPCM clips what is too loud', () => {
  expect([...toPCM([0, 0.5, 1.5, -1.5])]).toEqual([0, 16384, 32767, -32768]);
});
