// The moon background. Each link drives its own distortion of the photo;
// with no link active a gentle breathing drift runs.
//
// The renderer prepends #defines for MODE_COUNT, the MODE_* indices into uW,
// and BEAT_HZ, so they always match the TypeScript (src/modes.ts, src/config.ts).

#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex;
uniform vec2 uRes;  // render buffer size, px
uniform vec2 uImg;  // image size, px
uniform vec2 uMoon;  // moon centre, screen uv
uniform float uTime;  // seconds
uniform float uMoonR;  // moon radius, screen heights
uniform float uBuild;  // seconds since the wireframe started
uniform vec2 uEnv;  // envelope centre, screen uv
uniform float uEnvSize;
uniform float uW[MODE_COUNT];  // effect weights, one per mode
varying vec2 vUv;

// background-size: cover; background-position: center right
vec2 coverUv(vec2 s){
  float sa = uRes.x / uRes.y, ia = uImg.x / uImg.y;
  vec2 uv = s;
  if (sa > ia) { float f = ia / sa; uv.y = 0.5 + (s.y - 0.5) * f; }
  else { float f = sa / ia; uv.x = 1.0 - f + s.x * f; }
  uv = 1.0 - abs(1.0 - mod(uv, 2.0));  // mirror instead of smearing edges
  return vec2(uv.x, 1.0 - uv.y);
}
vec3 tex(vec2 s){ return texture2D(uTex, coverUv(s)).rgb; }
float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float line1(float v, float c, float px){ return 1.0 - smoothstep(0.5, 1.5, abs(v - c) * px); }
// unit disc -> (latitude, longitude) on a sphere with a tilted axis
vec2 sphLL(vec2 q){
  float z = sqrt(max(1.0 - dot(q, q), 0.0));
  vec3 p = vec3(q, z);
  float cr = 0.951, sr = -0.309;  // roll -18 deg
  p.xy = vec2(cr * p.x - sr * p.y, sr * p.x + cr * p.y);
  float cp = 0.940, sp = -0.342;  // pitch 20 deg, north pole toward us
  p.yz = vec2(cp * p.y - sp * p.z, sp * p.y + cp * p.z);
  return vec2(asin(clamp(p.y, -1.0, 1.0)), atan(p.x, p.z));
}
float star(vec2 q, vec2 c, float i, float px){
  vec2 d = (q - c) * px * (900.0 / uRes.y);  // ~css pixels at 900 tall
  float r2 = dot(d, d);
  // twinkle: each star swells on its own 3.5-7 s cycle, with a light
  // shimmer on top so it scintillates rather than blinks
  float tw = 0.62 + 0.3 * sin(uTime * (0.9 + 0.9 * fract(i * 0.618)) + i * 7.1)
           + 0.08 * sin(uTime * (2.6 + fract(i * 0.381)) + i * 3.3);
  float core = exp(-r2 / 5.0);
  float halo = 0.14 * exp(-sqrt(r2) / 10.0);
  float spike = 0.2 * (exp(-abs(d.y) * 0.9 - abs(d.x) / 14.0) + exp(-abs(d.x) * 0.9 - abs(d.y) / 14.0));
  return (core + halo + spike * tw) * tw;
}
float seg(vec2 q, vec2 a, vec2 b, float px){
  vec2 pa = q - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float d = length(pa - ba * h) * px;
  return 1.0 - smoothstep(0.4, 1.4, d);
}
void main(){
  vec2 s = vUv;
  vec2 A = vec2(uRes.x / uRes.y, 1.0);
  float t = uTime;
  vec2 off = vec2(0.0);
  vec3 add = vec3(0.0);
  float grain = 0.0, gain = 1.0, vig = 0.0;
  float w;

  // Idle: slow liquid drift
  w = uW[MODE_IDLE];
  if (w > 0.001) {
    vec2 q = s * A;
    off += w * 0.0045 * vec2(
      sin(q.y * 3.1 + t * 0.35) + sin(q.x * 1.7 + q.y * 2.3 - t * 0.21),
      cos(q.x * 2.6 + t * 0.28) + sin(q.y * 1.9 + q.x * 1.3 + t * 0.17));
  }

  // HealthLearn: heartbeat from the moon, lub-dub pulse + shockwave
  w = uW[MODE_HEALTH_LEARN];
  if (w > 0.001) {
    float ph = fract(t * 1.05);
    float b1 = (ph - 0.03) * 20.0, b2 = (ph - 0.24) * 20.0;
    float b = exp(-b1 * b1) + 0.7 * exp(-b2 * b2);
    vec2 d = (s - uMoon) * A; float r = length(d);
    off -= w * b * 0.018 * (s - uMoon) * exp(-r * 1.2);
    float rr = (r - ph * 1.8) * 9.0;
    float ring = exp(-rr * rr) * (1.0 - ph);
    off -= w * ring * 0.01 * (d / (r + 1e-4)) / A;
    add += w * vec3(0.16, 0.01, 0.03) * (b * 0.45 + ring * 0.35) * exp(-r * 0.9);
  }

  // Branch and Merge: the moon gets modelled, CAD style. Selection
  // brackets, then the outline, then a tilted lat/long wireframe draws
  // itself in. Lines are semi-transparent dark strokes over the image.
  float wire = 0.0, field = 0.0;
  w = uW[MODE_BRANCH_AND_MERGE];
  if (w > 0.001) {
    float b = uBuild;
    vec2 q = (s - uMoon) * A / uMoonR;  // unit-disc space
    float px = uRes.y * uMoonR;  // buffer px per unit
    float rr = length(q);
    float lw = 0.0;
    // Reticle locks on: the brackets close in from wide and blink twice as
    // they lock (done by ~0.6 s, before any moon lines start), then drift
    // back out as the effect fades on release.
    float lk = 1.0 - clamp(b / 0.35, 0.0, 1.0);
    float bs = 1.0 + 0.18 * lk * lk * lk + 0.12 * (1.0 - clamp(w / 0.3, 0.0, 1.0));
    float bl = step(0.4, b) * step(b, 0.46) + step(0.52, b) * step(b, 0.58);
    vec2 aq = abs(q) / bs;
    float bpx = px * bs;
    float br = max(line1(aq.y, 1.3, bpx) * step(1.05, aq.x) * step(aq.x, 1.3),
                   line1(aq.x, 1.3, bpx) * step(1.05, aq.y) * step(aq.y, 1.3));
    lw += br * clamp(b / 0.12, 0.0, 1.0) * (1.0 - 0.75 * bl);
    float ang = atan(q.y, q.x) / 6.2832 + 0.5;
    lw += line1(rr, 1.0, px) * step(ang, clamp((b - 0.65) / 0.6, 0.0, 1.0));
    if (rr < 0.995) {
      vec2 e = vec2(1.0 / px, 0.0);
      vec2 g0 = sphLL(q), gx = sphLL(q + e.xy), gy = sphLL(q + e.yx);
      // parameter change per buffer pixel, for constant-width lines
      vec2 dx = gx - g0, dy = gy - g0;
      dx.y -= 6.2832 * floor(dx.y / 6.2832 + 0.5);
      dy.y -= 6.2832 * floor(dy.y / 6.2832 + 0.5);
      vec2 gr = sqrt(dx * dx + dy * dy) + 1e-5;
      float st = 0.3927;  // pi/8 between lines
      vec2 dd = abs(g0 - floor(g0 / st + 0.5) * st) / gr;  // px to nearest line
      float edge = smoothstep(0.995, 0.9, rr);
      // each line starts a beat after the one before: parallels north to
      // south, then meridians in one sweep from the left limb to the right
      vec2 li = floor(g0 / st + 0.5);  // index of the nearest line
      float latP = clamp((b - 1.3 - 0.1 * (3.0 - li.x)) / 0.7, 0.0, 1.0);
      float lonP = clamp((b - 1.9 - 0.07 * clamp(li.y + 5.0, 0.0, 10.0)) / 0.7, 0.0, 1.0);
      lw += 0.85 * edge * (1.0 - smoothstep(0.5, 1.5, dd.x)) * step(g0.y / 6.2832 + 0.5, latP)
            * step(abs(g0.x), 1.4);
      lw += 0.85 * edge * (1.0 - smoothstep(0.5, 1.5, dd.y)) * step(0.5 - g0.x / 3.1416, lonP)
            * step(abs(g0.x), 1.19);  // meridians stop at the polar ring
    }
    // A very faint rain of dot-matrix glyphs over the whole image: columns
    // fall at their own speeds, each glyph flips now and then.
    float cpx = 16.0 * uRes.y / 900.0;  // cell, ~16 css px
    vec2 gc = floor(gl_FragCoord.xy / cpx);
    vec2 gf = fract(gl_FragCoord.xy / cpx);
    float hc = hash2(vec2(gc.x, 3.7));
    float rain = fract((gc.y + t * (3.0 + 5.0 * hc)) / (18.0 + 14.0 * hc) + hc);
    rain = pow(1.0 - rain, 5.0);  // bright head, fading trail above
    vec2 gd = floor(gf * vec2(5.0, 7.0)) - 1.0;  // 3x5 dots inside a margin
    float inG = step(0.0, gd.x) * step(gd.x, 2.0) * step(0.0, gd.y) * step(gd.y, 4.0);
    float gid = floor(t * (0.5 + 2.0 * hash2(gc + 9.1)) + hash2(gc) * 10.0);
    float gon = step(0.45, hash2(gc * 1.7 + gd * 0.37 + fract(gid * 0.137) * 50.0));
    add += w * vec3(0.35, 1.0, 0.55) * 0.09 * rain * inG * gon;
    wire = w * min(lw, 1.0) * 1.5;
  }

  // Crazysauce: projector gate. Frame weave with the odd slip, lamp
  // flicker + vignette, rare scratches, grain. Kept faint: it is full screen.
  w = uW[MODE_CRAZYSAUCE];
  if (w > 0.001) {
    float fr = floor(t * 24.0);  // film frame index
    float wv = floor(t * 12.0);
    off += w * vec2(0.0015 * (hash(wv) - 0.5), 0.005 * (hash(wv + 3.1) - 0.5));
    float slip = step(0.94, hash(floor(t * 2.5) + 11.0));
    off.y += w * slip * 0.012;
    gain *= 1.0 + w * 0.12 * (hash(fr + 5.0) - 0.5);
    vec2 vd = (s - 0.5) * vec2(A.x * 0.8, 1.0);
    vig += w * 0.55 * smoothstep(0.35, 1.0, length(vd));
    add += w * vec3(0.035, 0.018, 0.0);
    float sx = hash(floor(t * 3.0) + 17.0);
    float on = step(0.55, hash(floor(t * 3.0) + 29.0));
    float line = 1.0 - smoothstep(0.5, 1.5, abs(s.x - sx) * uRes.x);
    add += w * 0.18 * on * line * (0.6 + 0.4 * hash(floor(s.y * 40.0) + fr));
    grain += w * 0.14;
  }

  // Keef Le Beef: waveform warp + bass-kick zoom, on the beat the audio plays
  w = uW[MODE_KEEF_LE_BEEF];
  if (w > 0.001) {
    float kick = exp(-fract(t * BEAT_HZ) * 6.0);
    float wave = sin(s.x * 14.0 - t * 5.0) * 0.6 + sin(s.x * 37.0 + t * 9.0) * 0.25 + sin(s.x * 83.0 - t * 13.0) * 0.15;
    off.y += w * wave * 0.011 * (0.35 + kick);
    off -= w * (s - 0.5) * 0.017 * kick;
    add += w * vec3(0.97, 0.95, 0.0) * 0.035 * kick;
  }

  // Travel Map: topographic contours (applied after sampling)
  float contour = uW[MODE_TRAVEL_MAP];

  // Email: starlight glint. A few stars twinkle in the dark sky; five
  // of them sit on the corners of an envelope and flap point, joined by lines
  // faint enough to notice only on a second look.
  w = uW[MODE_EMAIL];
  {
    vec2 q = (s - uEnv) * A / uEnvSize;  // envelope space
    q = vec2(0.978 * q.x + 0.208 * q.y, -0.208 * q.x + 0.978 * q.y);  // tilt ~12 deg
    float px = uRes.y * uEnvSize;  // buffer px per unit
    float sky = 0.0;
    sky += star(q, vec2(-0.7,  0.45), 1.0, px);
    sky += star(q, vec2( 0.7,  0.45), 2.0, px);
    sky += star(q, vec2( 0.7, -0.45), 3.0, px);
    sky += star(q, vec2(-0.7, -0.45), 4.0, px);
    sky += star(q, vec2( 0.0, -0.02), 5.0, px) * 0.8;
    sky += star(q, vec2(-1.3,  0.8), 6.0, px) * 0.6;  // decoys
    sky += star(q, vec2( 1.2, -0.9), 7.0, px) * 0.5;
    sky += star(q, vec2(-0.9, -1.1), 8.0, px) * 0.4;
    float ln = 0.0;
    ln += seg(q, vec2(-0.7, 0.45), vec2(0.7, 0.45), px);
    ln += seg(q, vec2(0.7, 0.45), vec2(0.7, -0.45), px);
    ln += seg(q, vec2(0.7, -0.45), vec2(-0.7, -0.45), px);
    ln += seg(q, vec2(-0.7, -0.45), vec2(-0.7, 0.45), px);
    ln += seg(q, vec2(-0.7, 0.45), vec2(0.0, -0.02), px);
    ln += seg(q, vec2(0.7, 0.45), vec2(0.0, -0.02), px);
    // at rest these are just more faint field stars; when open they
    // brighten and the faint envelope lines join them
    add += vec3(0.85, 0.9, 1.0) * (sky * (0.08 + 2.2 * w) + w * min(ln, 1.0) * 0.1);
  }
  // A sparse field of faint stars across the rest of the sky. Always
  // there, barely; it brightens with the constellation when Email opens.
  {
    vec2 qs = s * A / 0.12;
    vec2 cell = floor(qs);
    float h = hash2(cell);
    if (h > 0.86) {
      vec2 sp = cell + 0.2 + 0.6 * vec2(hash2(cell + 1.3), hash2(cell + 7.7));
      field = (0.08 + 0.7 * uW[MODE_EMAIL]) * (0.3 + 0.9 * hash2(cell + 4.1)) * star(qs, sp, h * 40.0, uRes.y * 0.12);
    }
  }

  vec2 p = s + off;
  vec3 col = tex(p);
  col = mix(col, vec3(0.02, 0.03, 0.07), clamp(wire, 0.0, 0.6));
  if (contour > 0.001) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float c = abs(fract(lum * 16.0 - t * 0.12) - 0.5);
    float line = smoothstep(0.08, 0.0, c) * smoothstep(0.12, 0.3, lum);
    col = mix(col, vec3(0.95, 0.25, 0.6), line * contour * 0.55);
  }
  col *= gain * (1.0 - vig);
  col += vec3(0.85, 0.9, 1.0) * field * (1.0 - smoothstep(0.12, 0.3, dot(col, vec3(0.299, 0.587, 0.114))));
  col += add;
  if (grain > 0.001) col += grain * (hash2(gl_FragCoord.xy + fract(floor(t * 24.0) * 0.618) * 100.0) - 0.5);
  gl_FragColor = vec4(col, 1.0);
}
