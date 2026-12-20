// Draws the moon shader over a full-screen canvas with WebGL 1.

import { IMAGE_SIZE } from '../config.ts';
import type { SceneLayout } from '../layout.ts';
import { shaderDefines } from './defines.ts';
import FRAGMENT_SHADER from './shaders/moon.frag?raw';
import VERTEX_SHADER from './shaders/fullscreen.vert?raw';

export const UNIFORMS = [
  'uTex',
  'uRes',
  'uImg',
  'uMoon',
  'uTime',
  'uW',
  'uEnv',
  'uEnvSize',
  'uMoonR',
  'uBuild',
] as const;
type UniformName = (typeof UNIFORMS)[number];

export const VERTEX_SOURCE = VERTEX_SHADER;
export const FRAGMENT_SOURCE = shaderDefines() + FRAGMENT_SHADER;

export interface FrameUniforms {
  /** Shader time, seconds. */
  time: number;
  /** Seconds since the Branch and Merge wireframe started building. */
  buildTime: number;
  /** Effect weights, one per mode. */
  weights: Float32Array;
  layout: SceneLayout;
}

const CONTEXT_OPTIONS: WebGLContextAttributes = {
  antialias: false,
  depth: false,
  stencil: false,
  alpha: false,
  premultipliedAlpha: false,
  powerPreference: 'low-power',
};

export class Renderer {
  private texture: WebGLTexture | null = null;
  private loc = {} as Record<UniformName, WebGLUniformLocation | null>;
  private image: TexImageSource | null = null;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGLRenderingContext,
  ) {}

  /** A renderer for `canvas`, or null when WebGL is unavailable. */
  static create(canvas: HTMLCanvasElement): Renderer | null {
    const gl =
      canvas.getContext('webgl', CONTEXT_OPTIONS) ??
      (canvas.getContext('experimental-webgl', CONTEXT_OPTIONS) as WebGLRenderingContext | null);
    return gl ? new Renderer(canvas, gl) : null;
  }

  get hasImage(): boolean {
    return this.image !== null;
  }

  get contextLost(): boolean {
    return this.gl.isContextLost();
  }

  /**
   * Compile the shaders and create GL resources. Throws if the shaders fail
   * to compile or link. Call again after the context is restored.
   */
  init(): void {
    const { gl } = this;
    const program = gl.createProgram();
    gl.attachShader(program, this.compile(gl.VERTEX_SHADER, VERTEX_SOURCE));
    gl.attachShader(program, this.compile(gl.FRAGMENT_SHADER, FRAGMENT_SOURCE));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'shader link failed');
    }
    gl.useProgram(program);

    // One triangle that covers the whole viewport.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    for (const name of UNIFORMS) this.loc[name] = gl.getUniformLocation(program, name);

    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.loc.uTex, 0);
    gl.uniform2f(this.loc.uImg, IMAGE_SIZE.width, IMAGE_SIZE.height);
    if (this.image) this.upload();
  }

  /** Use `image` as the background photo. */
  setImage(image: TexImageSource): void {
    this.image = image;
    this.upload();
  }

  /** Resize the render buffer, in device pixels. */
  resize(width: number, height: number): void {
    const { canvas, gl } = this;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(this.loc.uRes, width, height);
  }

  draw({ time, buildTime, weights, layout }: FrameUniforms): void {
    const { gl, loc } = this;
    gl.uniform1f(loc.uTime, time);
    gl.uniform2f(loc.uMoon, layout.moon[0], layout.moon[1]);
    gl.uniform2f(loc.uEnv, layout.envelope[0], layout.envelope[1]);
    gl.uniform1f(loc.uEnvSize, layout.envelopeSize);
    gl.uniform1fv(loc.uW, weights);
    gl.uniform1f(loc.uMoonR, layout.moonRadius);
    gl.uniform1f(loc.uBuild, buildTime);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private upload(): void {
    const { gl } = this;
    if (!this.image || !this.texture) return;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, this.image);
  }

  private compile(type: GLenum, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('could not create shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader compile failed');
    }
    return shader;
  }
}
