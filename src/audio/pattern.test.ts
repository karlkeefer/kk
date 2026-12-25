import { describe, expect, it } from 'vitest';
import { BEAT_HZ } from '../config.ts';
import { BeatPattern, LOOKAHEAD, SWELL_SECONDS, type DrumHit } from './pattern.ts';

const BEAT = 1 / BEAT_HZ;

/**
 * Simulate playing for `seconds` at 60fps, with the audio clock `offset`
 * seconds ahead of the frame clock. Returns every hit scheduled.
 */
function play(seconds: number, { start = 10.01, offset = 100, latency = 0 } = {}): DrumHit[] {
  const p = new BeatPattern();
  const hits: DrumHit[] = [];
  for (let t = start; t < start + seconds; t += 1 / 60) hits.push(...p.schedule(t, t + offset, latency));
  return hits;
}

const ofKind = (hits: DrumHit[], kind: DrumHit['kind']) => hits.filter((h) => h.kind === kind);

describe('BeatPattern', () => {
  it('kicks on the shader beat grid', () => {
    const offset = 100;
    const kicks = ofKind(play(5, { offset }), 'kick');
    expect(kicks.length).toBeGreaterThanOrEqual(8);
    for (const k of kicks) {
      const beats = (k.at - offset) * BEAT_HZ;
      expect(beats).toBeCloseTo(Math.round(beats), 6);
    }
  });

  it('schedules each kick once, a beat apart', () => {
    const kicks = ofKind(play(5), 'kick');
    for (let i = 1; i < kicks.length; i++) expect(kicks[i]!.at - kicks[i - 1]!.at).toBeCloseTo(BEAT, 6);
  });

  it('schedules only a short way ahead', () => {
    const p = new BeatPattern();
    for (const h of p.schedule(10.01, 50)) {
      expect(h.at).toBeGreaterThan(50);
      expect(h.at).toBeLessThan(50 + LOOKAHEAD + BEAT);
    }
  });

  it('compensates for output latency', () => {
    const a = ofKind(play(3), 'kick');
    const b = ofKind(play(3, { latency: 0.02 }), 'kick');
    expect(b[1]!.at).toBeCloseTo(a[1]!.at - 0.02, 6);
  });

  it('swells from near silent to full volume', () => {
    const kicks = ofKind(play(5), 'kick');
    expect(kicks[0]!.volume).toBeLessThan(0.01);
    for (let i = 1; i < kicks.length; i++) expect(kicks[i]!.volume).toBeGreaterThanOrEqual(kicks[i - 1]!.volume);
    const full = kicks.filter((k) => k.at - kicks[0]!.at > SWELL_SECONDS);
    expect(full.length).toBeGreaterThan(0);
    for (const k of full) expect(k.volume).toBeCloseTo(0.11);
  });

  it('brings in off-beat hats after one bar, with a triplet roll ending each bar', () => {
    const hits = play(6);
    const first = ofKind(hits, 'kick')[0]!.at;
    const beatOf = (h: DrumHit) => (h.at - first) * BEAT_HZ;
    const hats = ofKind(hits, 'hat');
    expect(Math.min(...hats.map(beatOf))).toBeCloseTo(4.5);
    // Beat 7's off-beat is a roll of three, a sixth of a beat apart.
    const roll = hats.filter((h) => beatOf(h) > 7 && beatOf(h) < 8).map(beatOf);
    expect(roll).toHaveLength(3);
    roll.forEach((b, r) => expect(b).toBeCloseTo(7.5 + r / 6));
    // Beat 5's off-beat is a single hat.
    expect(hats.filter((h) => beatOf(h) > 5 && beatOf(h) < 6)).toHaveLength(1);
  });

  it('adds a snare on beats 2 and 4 from the third bar', () => {
    const hits = play(8);
    const first = ofKind(hits, 'kick')[0]!.at;
    const snareBeats = ofKind(hits, 'snare').map((h) => Math.round((h.at - first) * BEAT_HZ));
    expect(snareBeats.slice(0, 3)).toEqual([9, 11, 13]);
  });

  it('starts quiet again after being stopped', () => {
    const p = new BeatPattern();
    for (let t = 10; t < 15; t += 1 / 60) p.schedule(t, t);
    p.stop();
    const hits = [];
    for (let t = 20; t < 21; t += 1 / 60) hits.push(...p.schedule(t, t));
    const kicks = ofKind(hits, 'kick');
    expect(kicks[0]!.volume).toBeLessThan(0.01);
    expect(ofKind(hits, 'hat')).toHaveLength(0);
  });

  it('never schedules a hit in the past', () => {
    const p = new BeatPattern();
    // Latency larger than the look-ahead pushes the next kick into the past.
    expect(p.schedule(10.01, 50, 1)).toEqual([]);
  });
});
