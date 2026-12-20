// Moon background rendered through a WebGL fragment shader.
// Each link drives its own distortion of the image; with no link active a
// gentle "breathing" drift runs. On touch devices (no hover) the link effects
// fire on press, and a faint ambient cycle through them runs while idle.
(function () {
  'use strict';

  var IMG_SRC = 'img/moon.jpg';
  var IMG_W = 1920, IMG_H = 1280;
  var MOON = [0.824, 0.379]; // moon centre in image uv (y up)
  var MODES = 7;             // 0 = idle, 1..6 = links in page order
  var MAX_PIXELS = 2.0e6;    // render-buffer cap, keeps 4K/5K screens cheap
  var MAX_DPR = 1.5;
  // Overall effect strength (0..1). Every effect scales linearly with these.
  var HOVER_STRENGTH = 0.3;    // link hovered / pressed / focused
  var AMBIENT_STRENGTH = 0.1;  // idle cycle on touch devices

  var cover = document.querySelector('.bgcover');
  function reveal() { if (cover) cover.classList.add('loaded'); }

  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  var noHover = matchMedia('(hover: none)');

  var VERT = [
    'attribute vec2 aPos;',
    'varying vec2 vUv;',
    'void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform sampler2D uTex;',
    'uniform vec2 uRes;',
    'uniform vec2 uImg;',
    'uniform vec2 uPtr;',   // effect origin, screen uv (y up)
    'uniform vec2 uMoon;',  // moon centre, screen uv
    'uniform float uTime;',
    'uniform float uMoonR;',  // moon radius, screen heights
    'uniform float uBuild;',  // seconds since the wireframe started
    'uniform vec2 uEnv;',     // envelope centre, screen uv
    'uniform float uEnvSize;',
    'uniform float uW[7];',
    'varying vec2 vUv;',

    // background-size: cover; background-position: center right
    'vec2 coverUv(vec2 s){',
    '  float sa = uRes.x / uRes.y, ia = uImg.x / uImg.y;',
    '  vec2 uv = s;',
    '  if (sa > ia) { float f = ia / sa; uv.y = 0.5 + (s.y - 0.5) * f; }',
    '  else { float f = sa / ia; uv.x = 1.0 - f + s.x * f; }',
    '  uv = 1.0 - abs(1.0 - mod(uv, 2.0));', // mirror instead of smearing edges
    '  return vec2(uv.x, 1.0 - uv.y);',
    '}',
    'vec3 tex(vec2 s){ return texture2D(uTex, coverUv(s)).rgb; }',
    'float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }',
    'float hash2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',

    'float line1(float v, float c, float px){ return 1.0 - smoothstep(0.5, 1.5, abs(v - c) * px); }',
    // unit disc -> (latitude, longitude) on a sphere with a tilted axis
    'vec2 sphLL(vec2 q){',
    '  float z = sqrt(max(1.0 - dot(q, q), 0.0));',
    '  vec3 p = vec3(q, z);',
    '  float cr = 0.951, sr = -0.309;',                   // roll -18 deg
    '  p.xy = vec2(cr * p.x - sr * p.y, sr * p.x + cr * p.y);',
    '  float cp = 0.940, sp = -0.342;',                   // pitch 20 deg, north pole toward us
    '  p.yz = vec2(cp * p.y - sp * p.z, sp * p.y + cp * p.z);',
    '  return vec2(asin(clamp(p.y, -1.0, 1.0)), atan(p.x, p.z));',
    '}',
    'float star(vec2 q, vec2 c, float i, float px){',
    '  vec2 d = (q - c) * px * (900.0 / uRes.y);',             // ~css pixels at 900 tall
    '  float r2 = dot(d, d);',
    // twinkle: each star swells on its own 3.5-7 s cycle, with a light
    // shimmer on top so it scintillates rather than blinks
    '  float tw = 0.62 + 0.3 * sin(uTime * (0.9 + 0.9 * fract(i * 0.618)) + i * 7.1)',
    '           + 0.08 * sin(uTime * (2.6 + fract(i * 0.381)) + i * 3.3);',
    '  float core = exp(-r2 / 5.0);',
    '  float halo = 0.14 * exp(-sqrt(r2) / 10.0);',
    '  float spike = 0.2 * (exp(-abs(d.y) * 0.9 - abs(d.x) / 14.0) + exp(-abs(d.x) * 0.9 - abs(d.y) / 14.0));',
    '  return (core + halo + spike * tw) * tw;',
    '}',
    'float seg(vec2 q, vec2 a, vec2 b, float px){',
    '  vec2 pa = q - a, ba = b - a;',
    '  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);',
    '  float d = length(pa - ba * h) * px;',
    '  return 1.0 - smoothstep(0.4, 1.4, d);',
    '}',
    'void main(){',
    '  vec2 s = vUv;',
    '  vec2 A = vec2(uRes.x / uRes.y, 1.0);',
    '  float t = uTime;',
    '  vec2 off = vec2(0.0);',
    '  vec3 add = vec3(0.0);',
    '  float ca = 0.0, grain = 0.0, gain = 1.0, vig = 0.0;',
    '  float w;',

    // 0 idle: slow liquid drift
    '  w = uW[0];',
    '  if (w > 0.001) {',
    '    vec2 q = s * A;',
    '    off += w * 0.0045 * vec2(',
    '      sin(q.y * 3.1 + t * 0.35) + sin(q.x * 1.7 + q.y * 2.3 - t * 0.21),',
    '      cos(q.x * 2.6 + t * 0.28) + sin(q.y * 1.9 + q.x * 1.3 + t * 0.17));',
    '  }',

    // 1 HealthLearn: heartbeat from the moon, lub-dub pulse + shockwave
    '  w = uW[1];',
    '  if (w > 0.001) {',
    '    float ph = fract(t * 1.05);',
    '    float b1 = (ph - 0.03) * 20.0, b2 = (ph - 0.24) * 20.0;',
    '    float b = exp(-b1 * b1) + 0.7 * exp(-b2 * b2);',
    '    vec2 d = (s - uMoon) * A; float r = length(d);',
    '    off -= w * b * 0.018 * (s - uMoon) * exp(-r * 1.2);',
    '    float rr = (r - ph * 1.8) * 9.0;',
    '    float ring = exp(-rr * rr) * (1.0 - ph);',
    '    off -= w * ring * 0.01 * (d / (r + 1e-4)) / A;',
    '    add += w * vec3(0.16, 0.01, 0.03) * (b * 0.45 + ring * 0.35) * exp(-r * 0.9);',
    '  }',

    // 2 Branch and Merge: the moon gets modelled, CAD style. Selection
    // brackets, then the outline, then a tilted lat/long wireframe draws
    // itself in. Lines are semi-transparent dark strokes over the image.
    '  float wire = 0.0, field = 0.0;',
    '  w = uW[2];',
    '  if (w > 0.001) {',
    '    float b = uBuild;',
    '    vec2 q = (s - uMoon) * A / uMoonR;',          // unit-disc space
    '    float px = uRes.y * uMoonR;',                  // buffer px per unit
    '    float rr = length(q);',
    '    float lw = 0.0;',
    // Reticle locks on: the brackets close in from wide and blink twice as
    // they lock (done by ~0.6 s, before any moon lines start), then drift
    // back out as the effect fades on release.
    '    float lk = 1.0 - clamp(b / 0.35, 0.0, 1.0);',
    '    float bs = 1.0 + 0.18 * lk * lk * lk + 0.12 * (1.0 - clamp(w / 0.3, 0.0, 1.0));',
    '    float bl = step(0.4, b) * step(b, 0.46) + step(0.52, b) * step(b, 0.58);',
    '    vec2 aq = abs(q) / bs;',
    '    float bpx = px * bs;',
    '    float br = max(line1(aq.y, 1.3, bpx) * step(1.05, aq.x) * step(aq.x, 1.3),',
    '                   line1(aq.x, 1.3, bpx) * step(1.05, aq.y) * step(aq.y, 1.3));',
    '    lw += br * clamp(b / 0.12, 0.0, 1.0) * (1.0 - 0.75 * bl);',
    '    float ang = atan(q.y, q.x) / 6.2832 + 0.5;',
    '    lw += line1(rr, 1.0, px) * step(ang, clamp((b - 0.65) / 0.6, 0.0, 1.0));',
    '    if (rr < 0.995) {',
    '      vec2 e = vec2(1.0 / px, 0.0);',
    '      vec2 g0 = sphLL(q), gx = sphLL(q + e.xy), gy = sphLL(q + e.yx);',
    // parameter change per buffer pixel, for constant-width lines
    '      vec2 dx = gx - g0, dy = gy - g0;',
    '      dx.y -= 6.2832 * floor(dx.y / 6.2832 + 0.5);',
    '      dy.y -= 6.2832 * floor(dy.y / 6.2832 + 0.5);',
    '      vec2 gr = sqrt(dx * dx + dy * dy) + 1e-5;',
    '      float st = 0.3927;',                           // pi/8 between lines
    '      vec2 dd = abs(g0 - floor(g0 / st + 0.5) * st) / gr;',   // px to nearest line
    '      float edge = smoothstep(0.995, 0.9, rr);',
    // each line starts a beat after the one before: parallels north to
    // south, then meridians in one sweep from the left limb to the right
    '      vec2 li = floor(g0 / st + 0.5);',              // nearest line's index
    '      float latP = clamp((b - 1.3 - 0.1 * (3.0 - li.x)) / 0.7, 0.0, 1.0);',
    '      float lonP = clamp((b - 1.9 - 0.07 * clamp(li.y + 5.0, 0.0, 10.0)) / 0.7, 0.0, 1.0);',
    '      lw += 0.85 * edge * (1.0 - smoothstep(0.5, 1.5, dd.x)) * step(g0.y / 6.2832 + 0.5, latP)',
    '            * step(abs(g0.x), 1.4);',
    '      lw += 0.85 * edge * (1.0 - smoothstep(0.5, 1.5, dd.y)) * step(0.5 - g0.x / 3.1416, lonP)',
    '            * step(abs(g0.x), 1.19);',                // meridians stop at the polar ring
    '    }',
    // A very faint rain of dot-matrix glyphs over the whole image: columns
    // fall at their own speeds, each glyph flips now and then.
    '    float cpx = 16.0 * uRes.y / 900.0;',              // cell, ~16 css px
    '    vec2 gc = floor(gl_FragCoord.xy / cpx);',
    '    vec2 gf = fract(gl_FragCoord.xy / cpx);',
    '    float hc = hash2(vec2(gc.x, 3.7));',
    '    float rain = fract((gc.y + t * (3.0 + 5.0 * hc)) / (18.0 + 14.0 * hc) + hc);',
    '    rain = pow(1.0 - rain, 5.0);',                    // bright head, fading trail above
    '    vec2 gd = floor(gf * vec2(5.0, 7.0)) - 1.0;',      // 3x5 dots inside a margin
    '    float inG = step(0.0, gd.x) * step(gd.x, 2.0) * step(0.0, gd.y) * step(gd.y, 4.0);',
    '    float gid = floor(t * (0.5 + 2.0 * hash2(gc + 9.1)) + hash2(gc) * 10.0);',
    '    float gon = step(0.45, hash2(gc * 1.7 + gd * 0.37 + fract(gid * 0.137) * 50.0));',
    '    add += w * vec3(0.35, 1.0, 0.55) * 0.09 * rain * inG * gon;',
    '    wire = w * min(lw, 1.0) * 1.5;',
    '  }',

    // 3 Crazysauce: projector gate. Frame weave with the odd slip, lamp
    // flicker + vignette, rare scratches, grain. Kept faint: it is full screen.
    '  w = uW[3];',
    '  if (w > 0.001) {',
    '    float fr = floor(t * 24.0);',                       // film frame index
    '    float wv = floor(t * 12.0);',
    '    off += w * vec2(0.0015 * (hash(wv) - 0.5), 0.005 * (hash(wv + 3.1) - 0.5));',
    '    float slip = step(0.94, hash(floor(t * 2.5) + 11.0));',
    '    off.y += w * slip * 0.012;',
    '    gain *= 1.0 + w * 0.12 * (hash(fr + 5.0) - 0.5);',
    '    vec2 vd = (s - 0.5) * vec2(A.x * 0.8, 1.0);',
    '    vig += w * 0.55 * smoothstep(0.35, 1.0, length(vd));',
    '    add += w * vec3(0.035, 0.018, 0.0);',
    '    float sx = hash(floor(t * 3.0) + 17.0);',
    '    float on = step(0.55, hash(floor(t * 3.0) + 29.0));',
    '    float line = 1.0 - smoothstep(0.5, 1.5, abs(s.x - sx) * uRes.x);',
    '    add += w * 0.18 * on * line * (0.6 + 0.4 * hash(floor(s.y * 40.0) + fr));',
    '    grain += w * 0.14;',
    '  }',

    // 4 Keef Le Beef: waveform warp + bass-kick zoom
    '  w = uW[4];',
    '  if (w > 0.001) {',
    '    float kick = exp(-fract(t * 1.8) * 6.0);',          // 108 bpm, matches BEAT_HZ
    '    float wave = sin(s.x * 14.0 - t * 5.0) * 0.6 + sin(s.x * 37.0 + t * 9.0) * 0.25 + sin(s.x * 83.0 - t * 13.0) * 0.15;',
    '    off.y += w * wave * 0.011 * (0.35 + kick);',
    '    off -= w * (s - 0.5) * 0.017 * kick;',
    '    add += w * vec3(0.97, 0.95, 0.0) * 0.035 * kick;',
    '  }',

    // 5 Travel Map: topographic contours (applied after sampling)
    '  float contour = uW[5];',

    // 6 Email: starlight glint. A few stars twinkle in the dark sky; five
    // of them sit on an envelope's corners and flap point, joined by lines
    // faint enough to notice only on a second look.
    '  w = uW[6];',
    '  {',
    '    vec2 q = (s - uEnv) * A / uEnvSize;',          // envelope space
    '    q = vec2(0.978 * q.x + 0.208 * q.y, -0.208 * q.x + 0.978 * q.y);',  // tilt ~12 deg
    '    float px = uRes.y * uEnvSize;',                  // buffer px per unit
    '    float sky = 0.0;',
    '    sky += star(q, vec2(-0.7,  0.45), 1.0, px);',
    '    sky += star(q, vec2( 0.7,  0.45), 2.0, px);',
    '    sky += star(q, vec2( 0.7, -0.45), 3.0, px);',
    '    sky += star(q, vec2(-0.7, -0.45), 4.0, px);',
    '    sky += star(q, vec2( 0.0, -0.02), 5.0, px) * 0.8;',
    '    sky += star(q, vec2(-1.3,  0.8), 6.0, px) * 0.6;',  // decoys
    '    sky += star(q, vec2( 1.2, -0.9), 7.0, px) * 0.5;',
    '    sky += star(q, vec2(-0.9, -1.1), 8.0, px) * 0.4;',
    '    float ln = 0.0;',
    '    ln += seg(q, vec2(-0.7, 0.45), vec2(0.7, 0.45), px);',
    '    ln += seg(q, vec2(0.7, 0.45), vec2(0.7, -0.45), px);',
    '    ln += seg(q, vec2(0.7, -0.45), vec2(-0.7, -0.45), px);',
    '    ln += seg(q, vec2(-0.7, -0.45), vec2(-0.7, 0.45), px);',
    '    ln += seg(q, vec2(-0.7, 0.45), vec2(0.0, -0.02), px);',
    '    ln += seg(q, vec2(0.7, 0.45), vec2(0.0, -0.02), px);',
    // at rest these are just more faint field stars; on hover they
    // brighten and the faint envelope lines join them
    '    add += vec3(0.85, 0.9, 1.0) * (sky * (0.08 + 2.2 * w) + w * min(ln, 1.0) * 0.1);',
    '  }',
    // A sparse field of faint stars across the rest of the sky. Always
    // there, barely; it brightens with the constellation on Email hover.
    '  {',
    '    vec2 qs = s * A / 0.12;',
    '    vec2 cell = floor(qs);',
    '    float h = hash2(cell);',
    '    if (h > 0.86) {',
    '      vec2 sp = cell + 0.2 + 0.6 * vec2(hash2(cell + 1.3), hash2(cell + 7.7));',
    '      field = (0.08 + 0.7 * uW[6]) * (0.3 + 0.9 * hash2(cell + 4.1)) * star(qs, sp, h * 40.0, uRes.y * 0.12);',
    '    }',
    '  }',

    '  vec2 p = s + off;',
    '  vec3 col;',
    '  if (ca > 0.0005) {',
    '    vec2 cv = vec2(ca, ca * 0.3);',
    '    col = vec3(tex(p + cv).r, tex(p).g, tex(p - cv).b);',
    '  } else {',
    '    col = tex(p);',
    '  }',
    '  col = mix(col, vec3(0.02, 0.03, 0.07), clamp(wire, 0.0, 0.6));',
    '  if (contour > 0.001) {',
    '    float lum = dot(col, vec3(0.299, 0.587, 0.114));',
    '    float c = abs(fract(lum * 16.0 - t * 0.12) - 0.5);',
    '    float line = smoothstep(0.08, 0.0, c) * smoothstep(0.12, 0.3, lum);',
    '    col = mix(col, vec3(0.95, 0.25, 0.6), line * contour * 0.55);',
    '  }',
    '  col *= gain * (1.0 - vig);',
    '  col += vec3(0.85, 0.9, 1.0) * field * (1.0 - smoothstep(0.12, 0.3, dot(col, vec3(0.299, 0.587, 0.114))));',
    '  col += add;',
    '  if (grain > 0.001) col += grain * (hash2(gl_FragCoord.xy + fract(floor(t * 24.0) * 0.618) * 100.0) - 0.5);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var canvas = document.createElement('canvas');
  canvas.className = 'fx';
  canvas.setAttribute('aria-hidden', 'true');

  var gl, prog, tex, loc = {}, image = null;
  var weights = new Float32Array(MODES);
  var targets = new Float32Array(MODES);
  var ptr = [MOON[0], 0.5], ptrTarget = [MOON[0], 0.5];
  var moonScreen = [0.8, 0.4], envScreen = [0.65, 0.65];
  var envSize = 0.2;       // envelope scale, in screen heights
  var MOON_R = 131 / IMG_H; // moon radius, image heights
  var moonR = MOON_R, buildStart = 0, wasBuilding = false; // moon radius, in screen heights
  var quality = 1, frameAvg = 16, frameCount = 0, oddFrame = false;
  var active = -1, touchTimer = 0, last = 0, raf = 0, dirty = true;

  function makeGL() {
    var opts = { antialias: false, depth: false, stencil: false, alpha: false,
                 premultipliedAlpha: false, powerPreference: 'low-power' };
    return canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  }

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  function setup() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    ['uTex', 'uRes', 'uImg', 'uPtr', 'uMoon', 'uTime', 'uW', 'uEnv', 'uEnvSize',
     'uMoonR', 'uBuild'].forEach(function (n) {
      loc[n] = gl.getUniformLocation(prog, n);
    });

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform2f(loc.uImg, IMG_W, IMG_H);
    if (image) upload();
  }

  function upload() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  }

  function resize() {
    var w = innerWidth, h = innerHeight;
    var dpr = Math.min(devicePixelRatio || 1, MAX_DPR) * quality;
    var scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (w * h)));
    var bw = Math.max(1, Math.round(w * scale)), bh = Math.max(1, Math.round(h * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw; canvas.height = bh;
    }
    if (gl) {
      gl.viewport(0, 0, bw, bh);
      gl.uniform2f(loc.uRes, bw, bh);
    }
    // Where the moon lands on screen under cover / center-right positioning.
    var sa = w / h, ia = IMG_W / IMG_H;
    if (sa > ia) {
      var f = ia / sa;
      moonScreen = [MOON[0], (MOON[1] - 0.5) / f + 0.5];
      moonR = MOON_R / f;
    } else {
      var g = sa / ia;
      moonScreen = [(MOON[0] - 1 + g) / g, MOON[1]];
      moonR = MOON_R;
    }
    // Envelope constellation: large, in the dark sky up and to the left of
    // the moon. In portrait the text fills that area, so use the open sky
    // between the text and the moon, smaller to fit the narrow screen.
    envSize = sa < 1 ? 0.11 : 0.2;
    envScreen = sa < 1 ? [0.66, 0.67] :
      [Math.min(0.8, Math.max(0.25, moonScreen[0] - 0.22 / sa)),
       Math.min(0.8, moonScreen[1] + 0.32)];
    if (active < 0) ptrTarget = moonScreen.slice();
    // Resizing clears the canvas: redraw now so it never flashes black.
    if (gl && image && !gl.isContextLost()) draw(performance.now());
    dirty = true;
    kick();
  }

  function toUv(x, y) { return [x / innerWidth, 1 - y / innerHeight]; }

  function ambientTargets(t) {
    // Phones: slowly cycle faint versions of each link's effect.
    var slot = Math.floor(t / 6), phase = (t / 6) - slot;
    var mode = 1 + (slot % (MODES - 1));
    var env = Math.sin(Math.min(phase / 0.85, 1) * Math.PI);
    targets[mode] = AMBIENT_STRENGTH * env;
  }

  function draw(now) {
    var t = (now / 1000) % 3600;
    gl.uniform1f(loc.uTime, t);
    gl.uniform2f(loc.uPtr, ptr[0], ptr[1]);
    gl.uniform2f(loc.uMoon, moonScreen[0], moonScreen[1]);
    gl.uniform2f(loc.uEnv, envScreen[0], envScreen[1]);
    gl.uniform1f(loc.uEnvSize, envSize);
    gl.uniform1fv(loc.uW, weights);
    gl.uniform1f(loc.uMoonR, moonR);
    gl.uniform1f(loc.uBuild, (now - buildStart) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Keef Le Beef: a quiet synthesized beat on the shader's pulse.
  // Browsers only allow sound after a click or key press, so the audio
  // context is unlocked on the first one; hovering before that stays silent.
  var BEAT_HZ = 1.8;       // 108 bpm; the shader's kick uses the same rate
  var audio = null, nextKick = 0, kickStart = 0, firstKick = 0, noise = null;
  function unlockAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audio) audio = new AC();
    if (audio.state === 'suspended') audio.resume();
  }
  addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  addEventListener('keydown', unlockAudio, true);

  // One voice: a pitch-dropping oscillator with a fast attack, decaying out.
  function voice(at, type, f0, f1, vol, len) {
    var o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + len * 0.4);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g);
    g.connect(audio.destination);
    o.start(at);
    o.stop(at + len + 0.05);
  }

  // A deep sine body, plus an overtone and a soft click so laptop and phone
  // speakers (which can't play much below ~100 Hz) still carry the beat.
  function thump(at, vol) {
    voice(at, 'sine', 110, 45, vol, 0.4);
    voice(at, 'triangle', 220, 90, vol * 0.45, 0.2);
    voice(at, 'sine', 1400, 300, vol * 0.12, 0.03);
  }

  // Filtered white noise with a fast attack: the body of hats and snares.
  function hiss(at, type, freq, q, vol, len) {
    if (!noise) {
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      var d = noise.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = noise;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f);
    f.connect(g);
    g.connect(audio.destination);
    src.start(at, Math.random() * 0.5);
    src.stop(at + len + 0.05);
  }

  function hat(at, vol) { hiss(at, 'highpass', 7500, 0.7, vol, 0.05); }

  function snare(at, vol) {
    hiss(at, 'bandpass', 1800, 0.8, vol, 0.16);
    voice(at, 'triangle', 200, 150, vol * 0.5, 0.1);
  }

  // The shader kicks when t * BEAT_HZ crosses a whole number; t is rAF time in
  // seconds, so schedule thumps a little ahead on that same grid.
  function scheduleKicks(now) {
    // A visitor who already clicked or tapped the page can be heard from hover.
    if (active === 4 && !audio && navigator.userActivation && navigator.userActivation.hasBeenActive) unlockAudio();
    if (active !== 4 || !audio || audio.state !== 'running') { nextKick = 0; return; }
    var sec = now / 1000;
    var lat = audio.outputLatency || audio.baseLatency || 0;
    var beat = 1 / BEAT_HZ;
    var k = nextKick > sec ? nextKick : Math.ceil(sec * BEAT_HZ) * beat;
    if (!nextKick) { kickStart = sec; firstKick = k; }   // a new hover begins
    for (; k < sec + 0.15; k += beat) {
      // Each hover starts near silent and swells to full over ~2.5 s, so the
      // sound never startles anyone.
      var sw = Math.min(1, (k - kickStart) / 2.5);
      var vol = 0.11 * Math.max(0.01, sw * sw);
      var at = audio.currentTime + (k - sec) - lat;
      if (at <= audio.currentTime) continue;
      thump(at, vol);
      // Boots-n-cats: off-beat hats join after one bar, then a snare
      // on beats 2 and 4 from the third bar; each enters clearly audible and
      // settles to full over a couple of beats.
      var n = Math.round((k - firstKick) * BEAT_HZ);    // beat count since hover
      if (n >= 4) {
        var hv = 0.065 * Math.min(1, 0.6 + (n - 4) * 0.2);
        // last off-beat of each bar is a quick triplet roll of three hats
        if (n % 4 === 3) for (var r = 0; r < 3; r++) hat(at + beat / 2 + r * beat / 6, hv * (0.75 + 0.125 * r));
        else hat(at + beat / 2, hv);
      }
      if (n >= 8 && n % 2) snare(at, 0.095 * Math.min(1, 0.7 + (n - 9) * 0.15));
    }
    nextKick = k;
  }

  function frame(now) {
    raf = 0;
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
    last = now;
    var t = (now / 1000) % 3600;
    var still = reduceMotion.matches;

    for (var i = 1; i < MODES; i++) targets[i] = i === active ? HOVER_STRENGTH : 0;
    if (active < 0 && noHover.matches && !still) ambientTargets(t);
    // Restart the wireframe build each time Branch and Merge comes on.
    var building = targets[2] > 0;
    if (building && !wasBuilding && weights[2] < 0.02) buildStart = now;
    wasBuilding = building;

    var k = 1 - Math.exp(-dt * 7);
    var maxOther = 0, moving = false;
    for (i = 1; i < MODES; i++) {
      weights[i] += (targets[i] - weights[i]) * k;
      if (Math.abs(targets[i] - weights[i]) < 1e-3) weights[i] = targets[i];
      else moving = true;
      if (weights[i] > maxOther) maxOther = weights[i];
    }
    weights[0] = still ? 0 : 1 - 0.7 * maxOther / HOVER_STRENGTH;
    scheduleKicks(now);

    var kp = 1 - Math.exp(-dt * 9);
    ptr[0] += (ptrTarget[0] - ptr[0]) * kp;
    ptr[1] += (ptrTarget[1] - ptr[1]) * kp;
    if (Math.abs(ptrTarget[0] - ptr[0]) + Math.abs(ptrTarget[1] - ptr[1]) > 1e-4) moving = true;

    var busy = maxOther > 0;
    // Idle drift is slow, so it only needs ~30fps; skip alternate frames.
    oddFrame = !oddFrame;
    if (busy || moving || dirty || (!still && !oddFrame)) {
      dirty = false;
      draw(now);
    }

    // Adaptive resolution: if we're well under 30fps, render fewer pixels.
    frameAvg += (dt * 1000 - frameAvg) * 0.05;
    if (++frameCount > 90 && frameAvg > 40 && quality > 0.5) {
      quality = Math.max(0.5, quality * 0.8);
      frameCount = 0; frameAvg = 16;
      resize();
    }

    if (!still || busy || moving) kick();
  }

  function kick() {
    if (!raf && gl && image && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function setActive(i, x, y) {
    clearTimeout(touchTimer);
    active = i;
    if (x != null) ptrTarget = toUv(x, y);
    kick();
  }

  function clearActive(i) {
    if (i == null || active === i) {
      active = -1;
      ptrTarget = moonScreen.slice();
      kick();
    }
  }

  function bindLinks() {
    var links = document.querySelectorAll('.center a');
    Array.prototype.forEach.call(links, function (a, n) {
      var mode = Math.min(n + 1, MODES - 1);
      a.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'touch') setActive(mode, e.clientX, e.clientY);
      });
      a.addEventListener('pointerleave', function (e) {
        if (e.pointerType !== 'touch') clearActive(mode);
      });
      a.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch') setActive(mode, e.clientX, e.clientY);
      });
      var release = function (e) {
        if (e.pointerType !== 'touch') return;
        clearTimeout(touchTimer);
        touchTimer = setTimeout(function () { clearActive(mode); }, 1200);
      };
      a.addEventListener('pointerup', release);
      a.addEventListener('pointercancel', release);
      a.addEventListener('focus', function () {
        var kb = true;
        try { kb = a.matches(':focus-visible'); } catch (err) {}
        if (!kb) return;
        var r = a.getBoundingClientRect();
        setActive(mode, r.left + r.width / 2, r.top + r.height / 2);
      });
      a.addEventListener('blur', function () { clearActive(mode); });
    });
    addEventListener('pointermove', function (e) {
      if (active >= 0 && e.pointerType !== 'touch') ptrTarget = toUv(e.clientX, e.clientY);
    }, { passive: true });
  }

  function start() {
    gl = makeGL();
    if (!gl) { reveal(); return; } // CSS background stays as the fallback
    try { setup(); } catch (err) { reveal(); return; }

    document.body.insertBefore(canvas, document.body.firstChild);
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    });
    canvas.addEventListener('webglcontextrestored', function () {
      try { setup(); resize(); } catch (err) { canvas.remove(); }
    });

    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', kick);
    if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', kick);
    bindLinks();
    resize();

    var img = new Image();
    img.onload = function () {
      image = img;
      upload();
      dirty = true;
      canvas.classList.add('ready');
      reveal();
      kick();
    };
    img.onerror = reveal;
    img.src = IMG_SRC;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
