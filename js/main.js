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
    'uniform sampler2D uGlyph;',
    'uniform float uMoonR;',  // moon radius, screen heights
    'uniform float uBuild;',  // seconds since the wireframe started
    'uniform vec4 uLabU;',
    'uniform float uLabFlip;', // 1 = no room on the right: labels go left    // label widths in atlas u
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
    // one row of the label atlas, typed out over time with a block cursor
    'float label(vec2 q, vec2 a, float row, float uw, float tt, inout float bx){',
    '  if (tt <= 0.0) return 0.0;',
    '  float h = 0.22;',
    '  vec2 l = (q - a) / vec2(h * uw * 8.0, h);',
    '  vec2 pad = vec2(0.06 / (uw * 8.0), 0.12);',
    '  vec2 e = max(-l - pad, l - vec2(1.0, 1.0) - pad);',
    '  bx = max(bx, step(max(e.x, e.y), 0.0) * clamp(tt * 4.0, 0.0, 1.0));',
    '  if (l.x < 0.0 || l.y < 0.0 || l.x > 1.08 || l.y > 1.0) return 0.0;',
    '  float typed = tt * 22.0 / (uw * 512.0 / 24.0);',      // ~22 chars/sec
    '  float cur = step(abs(l.x - min(typed, 1.0) - 0.03), 0.03) * step(0.15, l.y) * step(l.y, 0.85)',
    '              * step(0.5, fract(tt * 2.5)) * step(tt, 4.0);',
    '  if (l.x > 1.0) return cur;',
    '  float gl = texture2D(uGlyph, vec2(l.x * uw, (row + 1.0 - l.y) * 0.25)).a;',
    '  return max(gl * step(l.x, typed), cur);',
    '}',
    'float star(vec2 q, vec2 c, float i, float px){',
    '  vec2 d = (q - c) * px;',                                 // buffer pixels
    '  float r2 = dot(d, d);',
    '  float tw = 0.55 + 0.45 * sin(uTime * (1.3 + i * 0.37) + i * 7.1);',
    '  float core = exp(-r2 / 2.5);',
    '  float halo = 0.12 * exp(-sqrt(r2) / 7.0);',
    '  float spike = 0.18 * (exp(-abs(d.y) * 1.2 - abs(d.x) / 9.0) + exp(-abs(d.x) * 1.2 - abs(d.y) / 9.0));',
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

    // 2 Branch and Merge: the moon gets modelled, editor style. Selection
    // brackets, then the outline, then latitude/longitude wireframe draw
    // themselves in, and little code labels type out around it.
    '  float wire = 0.0, glyph = 0.0, gbox = 0.0;',
    '  w = uW[2];',
    '  if (w > 0.001) {',
    '    float b = uBuild;',
    '    vec2 q = (s - uMoon) * A / uMoonR;',          // unit-sphere space
    '    float px = uRes.y * uMoonR;',                  // buffer px per unit
    '    float rr = length(q);',
    '    float lw = 0.0;',
    // corner brackets
    '    vec2 aq = abs(q);',
    '    float br = max(line1(aq.y, 1.3, px) * step(1.05, aq.x) * step(aq.x, 1.3),',
    '                   line1(aq.x, 1.3, px) * step(1.05, aq.y) * step(aq.y, 1.3));',
    '    lw += br * clamp(b / 0.3, 0.0, 1.0);',
    // outline, swept round
    '    float ang = atan(q.y, q.x) / 6.2832 + 0.5;',
    '    lw += line1(rr, 1.0, px) * step(ang, clamp((b - 0.25) / 0.6, 0.0, 1.0));',
    // radius dimension line
    '    lw += 0.6 * line1(q.y, 0.0, px) * step(0.0, q.x) * step(q.x, clamp((b - 0.5) / 0.4, 0.0, 1.0) * 1.35)',
    '          * step(0.5, fract(q.x * 12.0));',
    '    if (rr < 1.0) {',
    '      float z = sqrt(1.0 - rr * rr);',
    // latitudes, each drawn left to right in turn
    '      float lat = asin(clamp(q.y, -1.0, 1.0));',
    '      float st = 0.3927;',                           // pi/8
    '      float k = floor(lat / st + 0.5);',
    '      float dl = abs(lat - k * st) * cos(lat) * px;',
    '      float prog = clamp((b - 0.9 - (k + 3.0) * 0.12) / 0.45, 0.0, 1.0);',
    '      lw += 0.8 * (1.0 - smoothstep(0.5, 1.5, dl)) * step((q.x / max(cos(lat), 0.05)) * 0.5 + 0.5, prog);',
    // longitudes, slowly rotating, fade in last
    '      float lon = atan(q.x, z) + t * 0.25;',
    '      float sl = 0.5236;',                           // pi/6
    '      float dn = abs(lon - floor(lon / sl + 0.5) * sl) * z * px;',
    '      lw += 0.8 * (1.0 - smoothstep(0.5, 1.5, dn)) * smoothstep(0.0, 0.2, z) * clamp((b - 2.0) / 0.8, 0.0, 1.0);',
    '    }',
    // code labels typing out
    '    float g = 0.0, bx = 0.0;',
    '    g += label(q, vec2(-1.3, 1.42), 0.0, uLabU.x, b - 0.4, bx);',
    '    g += label(q, vec2(mix(1.45, -1.45 - 0.22 * uLabU.y * 8.0, uLabFlip), 0.06), 1.0, uLabU.y, b - 0.9, bx);',
    '    g += label(q, vec2(-1.3, -1.6), 2.0, uLabU.z, b - 1.6, bx);',
    '    g += label(q, vec2(mix(1.45, -1.45 - 0.22 * uLabU.w * 8.0, uLabFlip), -0.94), 3.0, uLabU.w, b - 2.4, bx);',
    '    wire = w * min(lw, 1.0) * 1.8;',
    '    glyph = w * g * 2.6;',
    '    gbox = w * bx * 1.8;',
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
    '    float kick = exp(-fract(t * 2.0) * 6.0);',
    '    float wave = sin(s.x * 14.0 - t * 5.0) * 0.6 + sin(s.x * 37.0 + t * 9.0) * 0.25 + sin(s.x * 83.0 - t * 13.0) * 0.15;',
    '    off.y += w * wave * 0.022 * (0.35 + kick);',
    '    off -= w * (s - 0.5) * 0.035 * kick;',
    '    add += w * vec3(0.97, 0.95, 0.0) * 0.07 * kick;',
    '  }',

    // 5 Travel Map: topographic contours (applied after sampling)
    '  float contour = uW[5];',

    // 6 Email: starlight glint. A few stars twinkle in the dark sky; five
    // of them sit on an envelope's corners and flap point, joined by lines
    // faint enough to notice only on a second look.
    '  w = uW[6];',
    '  if (w > 0.001) {',
    '    vec2 q = (s - uEnv) * A / uEnvSize;',          // envelope space
    '    float px = uRes.y * uEnvSize;',                  // buffer px per unit
    '    float sky = 0.0;',
    '    sky += star(q, vec2(-0.7,  0.45), 1.0, px);',
    '    sky += star(q, vec2( 0.7,  0.45), 2.0, px);',
    '    sky += star(q, vec2( 0.7, -0.45), 3.0, px);',
    '    sky += star(q, vec2(-0.7, -0.45), 4.0, px);',
    '    sky += star(q, vec2( 0.0, -0.02), 5.0, px) * 0.8;',
    '    sky += star(q, vec2(-1.9,  1.1), 6.0, px) * 0.6;',  // decoys
    '    sky += star(q, vec2( 1.6, -1.3), 7.0, px) * 0.5;',
    '    sky += star(q, vec2(-1.3, -1.6), 8.0, px) * 0.4;',
    '    float ln = 0.0;',
    '    ln += seg(q, vec2(-0.7, 0.45), vec2(0.7, 0.45), px);',
    '    ln += seg(q, vec2(0.7, 0.45), vec2(0.7, -0.45), px);',
    '    ln += seg(q, vec2(0.7, -0.45), vec2(-0.7, -0.45), px);',
    '    ln += seg(q, vec2(-0.7, -0.45), vec2(-0.7, 0.45), px);',
    '    ln += seg(q, vec2(-0.7, 0.45), vec2(0.0, -0.02), px);',
    '    ln += seg(q, vec2(0.7, 0.45), vec2(0.0, -0.02), px);',
    '    add += w * vec3(0.85, 0.9, 1.0) * (sky * 2.2 + min(ln, 1.0) * 0.1);',
    '  }',

    '  vec2 p = s + off;',
    '  vec3 col;',
    '  if (ca > 0.0005) {',
    '    vec2 cv = vec2(ca, ca * 0.3);',
    '    col = vec3(tex(p + cv).r, tex(p).g, tex(p - cv).b);',
    '  } else {',
    '    col = tex(p);',
    '  }',
    '  col = mix(col, vec3(0.55, 0.85, 1.0), clamp(wire, 0.0, 0.75));',
    '  col = mix(col, vec3(0.02, 0.04, 0.09), clamp(gbox, 0.0, 0.6));',
    '  col = mix(col, vec3(0.6, 0.88, 1.0), clamp(glyph, 0.0, 0.9));',
    '  if (contour > 0.001) {',
    '    float lum = dot(col, vec3(0.299, 0.587, 0.114));',
    '    float c = abs(fract(lum * 16.0 - t * 0.12) - 0.5);',
    '    float line = smoothstep(0.08, 0.0, c) * smoothstep(0.12, 0.3, lum);',
    '    col = mix(col, vec3(0.95, 0.25, 0.6), line * contour * 0.55);',
    '  }',
    '  col *= gain * (1.0 - vig);',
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
  var ENV_SIZE = 0.075;
  var MOON_R = 131 / IMG_H; // moon radius, image heights
  var LABELS = ['<Moon />', 'r: 1737.4 km', 'orbit(t) { \u2026 }', '// TODO: land'];
  var moonR = MOON_R, buildStart = 0, wasBuilding = false; // envelope scale, in screen heights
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
     'uGlyph', 'uMoonR', 'uBuild', 'uLabU', 'uLabFlip'].forEach(function (n) {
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
    makeGlyphs();
    if (image) upload();
  }

  // Code labels for the wireframe, drawn once into a 4-row alpha atlas.
  function makeGlyphs() {
    var c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    var x = c.getContext('2d');
    x.font = '40px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    x.fillStyle = '#fff';
    x.textBaseline = 'middle';
    var u = LABELS.map(function (txt, i) {
      x.fillText(txt, 0, i * 64 + 32);
      return Math.min(1, x.measureText(txt).width / 512);
    });
    var gt = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gt);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(loc.uGlyph, 1);
    gl.uniform4f(loc.uLabU, u[0], u[1], u[2], u[3]);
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
    // Envelope constellation: dark sky up and to the left of the moon.
    // In portrait the text fills that area, so use the open sky top right.
    envScreen = sa < 1 ? [0.78, 0.9] :
      [Math.min(0.85, Math.max(0.2, moonScreen[0] - 0.26 / sa)),
       Math.min(0.85, moonScreen[1] + 0.28)];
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
    gl.uniform1f(loc.uEnvSize, ENV_SIZE);
    gl.uniform1fv(loc.uW, weights);
    gl.uniform1f(loc.uMoonR, moonR);
    gl.uniform1f(loc.uLabFlip, moonScreen[0] + 2.6 * moonR / (innerWidth / innerHeight) > 0.98 ? 1 : 0);
    gl.uniform1f(loc.uBuild, (now - buildStart) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
