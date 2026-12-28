// Crisp marks over the painting: warnings, bars, ink rings, slashes and splashes. All of them are drawn in one go.
uniform vec2 size;                    // the canvas in its own pixels
in vec2 corner;
in vec4 place, shape, more, tint;     // see src/look/marks.js
out vec2 at;                          // from the middle, in CSS pixels
flat out vec4 what, extra, colour;
flat out vec2 half_;
uniform float ratio;                  // canvas pixels per CSS pixel
void main() {
  float c = cos(shape.w), s = sin(shape.w);
  half_ = place.zw; at = corner * (place.zw + 3.0);
  vec2 p = (place.xy + vec2(at.x * c - at.y * s, at.x * s + at.y * c)) * ratio;
  what = shape; extra = more; colour = tint;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}
//--
precision highp float;
uniform float ratio;
in vec2 at;
flat in vec4 what, extra, colour;     // what: kind, progress, opacity, turn. colour.a is a seed.
flat in vec2 half_;
out vec4 result;

const vec3 INK = vec3(0.11, 0.09, 0.14), PAPER = vec3(0.99, 0.98, 0.95);
float hash(float n) { return fract(sin(n * 127.1 + colour.a * 311.7) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 269.5)) + colour.a * 91.7) * 43758.5453); }
float wave(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
// The same around a circle, without a seam. n is a whole number of bumps.
float around(float a, float n) { float x = (a / 6.2831853 + 0.5) * n, i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(hash(mod(i, n)), hash(mod(i + 1.0, n)), f); }
float wave2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
float cover(float d) { return clamp(0.5 - d * ratio, 0.0, 1.0); }   // how much of a pixel lies inside, from a distance in CSS pixels

vec4 sum = vec4(0.0);                                                // colours laid over each other, premultiplied
void lay(vec3 c, float a) { sum = vec4(c * a, a) + sum * (1.0 - a); }

void main() {
  int kind = int(what.x + 0.5);
  float t = what.y, r = length(at), angle = atan(at.y, at.x);

  if (kind == 0) {          // A closing ring: extra.x is where it starts, extra.y where it must be when the strike lands.
    float goal = extra.y, now = max(mix(extra.x, goal, t), goal * 0.8), thick = mix(3.0, 5.0, clamp(t, 0.0, 1.0)) * (0.8 + 0.4 * around(angle, 9.0));
    // The circle to meet.
    float still = abs(r - goal);
    lay(INK, cover(still - 2.4) * 0.8); lay(PAPER, cover(still - 1.1));
    float d = abs(r - now) - thick * 0.5;
    lay(INK, cover(d - 1.7)); lay(colour.rgb, cover(d));
  } else if (kind == 1) {   // A jagged burst that breaks out: it fills its circle when the strike lands.
    float n = 11.0, x = (angle / 6.2831853 + 0.5) * n, i = floor(x), f = abs(fract(x) - 0.5) * 2.0;
    float reach = 0.8 + 0.4 * hash(i), grow = mix(0.42, 1.0, clamp(t, 0.0, 1.05)), goal = extra.y * grow;
    float outer = goal * mix(reach, 0.76, pow(f, 0.8)), inner = goal * mix(0.68, 0.6, f);
    // Distances are taken along the way out, so the slope of the spikes has to be allowed for.
    float d = max((r - outer) * 0.55, inner - r);
    lay(INK, cover(d - 1.8)); lay(colour.rgb, cover(d));
  } else if (kind == 2) {   // Ink thrown out in a ring, drying as it goes.
    float now = mix(extra.x, extra.y, 1.0 - pow(1.0 - t, 3.0)), thick = mix(extra.z, 1.0, t) * (0.45 + 1.1 * around(angle, 13.0));
    float d = abs(r - now * (0.96 + 0.08 * around(angle, 5.0))) - thick * 0.5;
    float dry = step(t * 1.25 - 0.25, wave2(vec2(angle * 9.0, (r - now) * 0.45)));
    lay(colour.rgb, cover(d) * dry);
  } else if (kind == 3) {   // The trail of a blade: a crescent that is drawn from one end to the other, then eaten from behind.
    float x = at.x / half_.x, bow = (1.0 - x * x) * half_.y * 1.15 - half_.y * 0.55, y = at.y + bow;
    float head = mix(-1.0, 1.05, clamp(t * 2.6, 0.0, 1.0)), tail = mix(-1.05, 1.0, clamp(t * 1.9 - 0.75, 0.0, 1.0));
    float body = smoothstep(tail, mix(tail, head, 0.75), x) * step(x, head) * sqrt(max(0.0, 1.0 - x * x));
    float d = abs(y) - extra.x * body * (0.86 + 0.28 * wave(x * 5.0));
    float streak = smoothstep(0.1, 0.5, wave2(vec2(x * 4.0, at.y * 0.35)) + smoothstep(tail, tail + 0.7, x) - 0.35);
    if (body > 0.01) { lay(INK, cover(d - 1.6) * streak * 0.9); lay(colour.rgb, cover(d) * streak); }
  } else if (kind == 4) {   // A stroke of paint that flies: thick in front, thin behind. extra.x says how much of an ink edge it has. 1 as extra.y makes it a clean drop of water.
    float x = at.x / half_.x, body = sqrt(max(0.0, 1.0 - x * x)) * mix(0.12, 1.0, smoothstep(-1.0, 0.55, x)) * (0.8 + 0.4 * wave(x * 2.5 + 5.0));
    float d = max(abs(at.y + sin(x * 2.0) * half_.y * 0.25) - half_.y * body, abs(at.x) - half_.x);
    if (extra.y > 0.5) d = (length(vec2(x, at.y / half_.y * mix(1.9, 1.0, smoothstep(-1.0, 0.2, x)))) - 1.0) * half_.y;
    lay(INK, cover(d - extra.x) * step(0.01, extra.x)); lay(colour.rgb, cover(d));
  } else if (kind == 5) {   // A bar made of one brush stroke. extra: what is left, what was just lost, how thick, and 1 for the balance.
    float x = at.x + half_.x, reach = half_.x * 2.0, thick = extra.z, ends = min(thick * 1.1, 16.0);
    float edge = thick * 0.5 * (0.84 + 0.3 * wave(x / 17.0) - 0.14 * wave(x / 5.0 + 40.0) * step(0.0, at.y));
    float hair = (wave(at.y * 0.9 + 60.0) - 0.5) * ends;             // the ends are ragged like bristles
    float body = max(abs(at.y) - edge, max(-x + 1.5 + hair * 0.5, x - reach + 2.0 - hair));
    lay(PAPER, cover(body - 3.4) * 0.92);
    lay(mix(PAPER, INK, 0.16), cover(body));
    float left = extra.x * reach, lost = extra.y * reach, cut = (wave(at.y * 1.3 + 20.0) - 0.5) * min(thick, 10.0);
    lay(mix(PAPER, INK, 0.42), cover(max(body, x - lost + cut)) * step(0.004, extra.y));
    float dry = 1.0 - 0.5 * smoothstep(0.62, 0.95, wave2(vec2(x / 26.0, at.y * 0.8))) * smoothstep(0.35, 1.0, x / max(1.0, left));
    lay(mix(colour.rgb, INK, 0.0), cover(max(body, x - left + cut)) * dry * step(0.004, extra.x));
    if (extra.w > 0.5) lay(INK, cover(abs(body + 0.2) - 0.65));
  } else if (kind == 6) {   // A four-pointed star.
    vec2 q = abs(at) / half_.x;
    float d = (pow(pow(q.x, 0.55) + pow(q.y, 0.55), 1.8) - 0.92) * half_.x * 0.42;
    lay(INK, cover(d - 1.5)); lay(colour.rgb, cover(d));
  } else if (kind == 7) {   // A brush stroke at the edge of the screen that points outwards.
    vec2 q = at / half_;
    float width = (1.0 - q.x) * 0.5 * (0.9 + 0.2 * wave(at.x * 0.12)), notch = -0.62 + 0.4 * (1.0 - abs(q.y) * 1.2);
    float d = max((abs(q.y) - width) * half_.y * 0.75, (notch - q.x) * half_.x * 0.8);
    lay(INK, cover(d - 1.8)); lay(colour.rgb, cover(d));
  } else {                  // A small cloud of breath: a few round lobes along its way, which part and shrink.
    float d = 1e4, apart = 0.8 + 0.45 * t;
    for (int i = 0; i < 5; i++) {
      float f = float(i), along = (f / 4.0 - 0.45) * 1.05 * apart, big = (0.5 - 0.1 * abs(f - 1.4)) * (0.8 + 0.35 * hash(f)) * (1.0 - smoothstep(0.45 + 0.08 * (4.0 - f), 1.15, t));
      d = min(d, length(at - vec2(along * half_.x, (hash(f + 9.0) - 0.5) * 0.7 * half_.y)) - big * half_.y * 1.25);
    }
    lay(INK, cover(d - 1.1) * 0.55); lay(colour.rgb, cover(d) * 0.94);
  }
  if (sum.a * what.z < 0.004) discard;
  result = vec4(sum.rgb / max(sum.a, 1e-4), sum.a * what.z);
}
