import { describe, expect, it } from 'vitest';
import { BEAT_HZ } from '../config.ts';
import { MODE_COUNT, Mode } from '../modes.ts';
import { glslFloat, macroName, shaderDefines } from './defines.ts';
import { FRAGMENT_SOURCE, UNIFORMS, VERTEX_SOURCE } from './renderer.ts';

const declaredUniforms = (src: string) => [...src.matchAll(/^\s*uniform\s+\w+\s+(\w+)/gm)].map((m) => m[1]);

describe('glslFloat', () => {
  it('always yields a float literal', () => {
    expect(glslFloat(2)).toBe('2.0');
    expect(glslFloat(1.8)).toBe('1.8');
    expect(glslFloat(-3)).toBe('-3.0');
    expect(glslFloat(1e-7)).toBe('1e-7');
  });

  it('rejects values GLSL cannot represent', () => {
    expect(() => glslFloat(NaN)).toThrow(RangeError);
    expect(() => glslFloat(Infinity)).toThrow(RangeError);
  });
});

describe('macroName', () => {
  it('converts PascalCase to SCREAMING_SNAKE', () => {
    expect(macroName('BranchAndMerge')).toBe('BRANCH_AND_MERGE');
    expect(macroName('Idle')).toBe('IDLE');
  });
});

describe('shaderDefines', () => {
  it('defines every mode, the mode count and the tempo', () => {
    const defs = shaderDefines();
    expect(defs).toContain(`#define MODE_COUNT ${MODE_COUNT}\n`);
    expect(defs).toContain(`#define BEAT_HZ ${BEAT_HZ}\n`);
    expect(defs).toContain(`#define MODE_KEEF_LE_BEEF ${Mode.KeefLeBeef}\n`);
  });
});

describe('shader sources', () => {
  it('declare exactly the uniforms the renderer sets', () => {
    const declared = [...declaredUniforms(VERTEX_SOURCE), ...declaredUniforms(FRAGMENT_SOURCE)];
    expect(new Set(declared)).toEqual(new Set(UNIFORMS));
  });

  it('only use mode macros that are defined', () => {
    const defined = new Set([...shaderDefines().matchAll(/#define (\w+)/g)].map((m) => m[1]));
    const used = new Set(FRAGMENT_SOURCE.match(/\bMODE_\w+/g));
    for (const name of used) expect(defined).toContain(name);
    // Every link effect is drawn.
    for (const name of Object.keys(Mode)) expect(used).toContain(`MODE_${macroName(name)}`);
  });

  it('each have a main function', () => {
    for (const src of [VERTEX_SOURCE, FRAGMENT_SOURCE]) expect(src).toMatch(/^void main\(\)\s*\{/m);
  });

  it('pass uv from the vertex to the fragment shader', () => {
    expect(VERTEX_SOURCE).toMatch(/^attribute vec2 aPos;/m);
    for (const src of [VERTEX_SOURCE, FRAGMENT_SOURCE]) expect(src).toMatch(/^varying vec2 vUv;/m);
  });

  it('use only the GLSL ES 1.0 character set, even in comments', () => {
    // WebGL rejects quotes, backslashes and non-ASCII anywhere in the source.
    for (const src of [VERTEX_SOURCE, FRAGMENT_SOURCE]) {
      const bad = src.split('\n').flatMap((line, i) =>
        /[^A-Za-z0-9_ \t.+\-/*%<>[\](){}^|&~=!:;,?#]/.test(line) ? [`${i + 1}: ${line}`] : [],
      );
      expect(bad).toEqual([]);
    }
  });

  it('index the weights only through mode macros', () => {
    expect(FRAGMENT_SOURCE).not.toMatch(/uW\[\d/);
  });

  it('put the defines before any code', () => {
    expect(FRAGMENT_SOURCE.indexOf('#define MODE_COUNT')).toBe(0);
    expect(FRAGMENT_SOURCE).not.toMatch(/#version/);
  });
});
