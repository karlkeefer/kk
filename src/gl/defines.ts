// Compile-time constants shared between TypeScript and the shaders, injected
// as #defines so the two can't drift apart.

import { BEAT_HZ } from '../config.ts';
import { MODE_COUNT, Mode } from '../modes.ts';

/** A number as a GLSL float literal: GLSL ES 1.0 has no implicit int->float. */
export function glslFloat(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError(`not a finite number: ${n}`);
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}

/** `BranchAndMerge` -> `BRANCH_AND_MERGE` */
export function macroName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

export function shaderDefines(): string {
  const lines = [`#define MODE_COUNT ${MODE_COUNT}`, `#define BEAT_HZ ${glslFloat(BEAT_HZ)}`];
  for (const [name, index] of Object.entries(Mode)) {
    lines.push(`#define MODE_${macroName(name)} ${index}`);
  }
  return lines.join('\n') + '\n';
}
