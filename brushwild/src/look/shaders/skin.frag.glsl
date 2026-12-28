// Finds where the line of sight meets the bent skin of a disc. Outline, light, depth and coat all come from that point,
// so neighbouring discs agree and the body looks smooth. Then flat paint in three tones, and the face on top.
precision highp float;
precision highp sampler3D;
uniform sampler3D coat;          // how far inside each layer of colour a point lies: 0.5 is its edge
uniform sampler3D form;          // the way the body faces, simplified, so light falls in large clean shapes
uniform vec3 colours[8];         // coat, light, mark, accent, nose, tusk, hoof, inside
uniform vec3 soft;               // how softly each layer ends
uniform vec3 coatFrom, coatScale, eyeColour, inkColour;
uniform vec4 mist;               // colour and how much of it
uniform float glint, pale, gone; // eyes catch the light just before an attack; a beaten animal loses its colour, then dissolves
uniform float bold;              // 0 to 1: the marks of the coat grow, deepen and get a bright rim
uniform vec4 eyeAt, eyeUp, eyeOut; // the right eye in the rest pose: middle and size, its up and 1 for a pupil that lies flat, the way it faces
uniform vec4 lids;               // how far open, slant, lower lid, size of the pupil
uniform vec4 brows;              // height, slant, thickness, how much the eyes spin
uniform vec4 gaze;               // where both eyes look, smile, clock
uniform vec4 mouth, nose;        // mouth from front (ahead, up) to its corner; nose middle and size
in vec3 at, look, rest, restLook;
in vec4 deep;
flat in vec4 oval, light;
flat in vec3 sunThere;
flat in vec4 cuts;
flat in ivec3 what;
out vec4 result;

float above(float value, float limit, float softness) {
  float w = clamp(fwidth(value) * 0.7, 0.0003, 0.2) + softness;
  return smoothstep(limit - w, limit + w, value);
}
// A painted line: 1 on it, 0 beside it. Never thinner than about a pixel.
float line(float far, float wide) { float w = fwidth(far); return 1.0 - smoothstep(-0.5, 0.5, (abs(far) - max(wide, w * 0.6)) / max(w, 1e-5)); }

// One large drawn eye. p runs from -1 to 1 inside it: x towards the nose, y up.
void drawEye(vec2 p, float side, float shine, inout vec3 c) {
  float open = lids.x, x = p.x, y = p.y, bow = sqrt(max(0.0, 1.0 - x * x)), arch = pow(max(0.0, 1.0 - x * x), 0.42);
  // The lids. A slant brings the inner end down for anger, or up for worry.
  float top = min(0.98 * bow, arch * (0.98 * open + 0.02) - lids.y * (x + 0.35) * step(0.0, open - 0.1)), low = -0.94 * bow * min(1.0, open * 3.0) + lids.z * (0.5 + 0.75 * bow);
  if (open < 0.1) { top = low = mix(-0.2, 0.35, step(0.5, lids.z)) + (lids.z > 0.5 ? -0.55 : 0.4) * x * x - (lids.z > 0.5 ? 0.0 : 0.1); }
  float inside = min(top - y, y - low), w = max(fwidth(y), fwidth(x)) * 0.7, span = 1.0 - abs(x);
  if (inside > -w && span > -w && open >= 0.1) {
    vec3 e = vec3(0.985, 0.98, 0.965) * mix(vec3(0.72, 0.72, 0.86), vec3(1.0), smoothstep(-w, w, top - y - 0.17)); // the lid's shadow on the white
    vec2 q = p - vec2(gaze.x * side * 0.24 + 0.06, gaze.y * 0.2 - 0.02);
    float r = length(q * vec2(1.12, 0.9)), iris = 0.66, edge = max(w, 0.015);
    vec3 tone = mix(eyeColour, eyeColour * 0.52, smoothstep(-0.04, 0.04, q.y - 0.1));
    tone = mix(tone, min(eyeColour * 1.25 + 0.16, vec3(1.0)), smoothstep(-edge, edge, 0.3 - length((q + vec2(0.0, 0.36)) * vec2(0.85, 1.25))));
    if (brows.w > 0.5) { // stunned: a slow spiral
      float a = atan(q.y, q.x), s = fract((r * 2.6 - a / 6.2832 * side) - gaze.w * 0.9 * side);
      tone = mix(vec3(0.97), inkColour, smoothstep(-0.09, 0.09, abs(s - 0.5) - 0.27));
      e = mix(e, tone, 1.0 - smoothstep(0.86 - edge, 0.86 + edge, r));
    } else {
      e = mix(e, inkColour, 1.0 - smoothstep(iris - edge, iris + edge, r));
      e = mix(e, tone, 1.0 - smoothstep(iris - 0.1 - edge, iris - 0.1 + edge, r));
      e = mix(e, inkColour * 0.6, 1.0 - smoothstep(-edge, edge, length(q * mix(vec2(1.5, 0.92), vec2(0.72, 1.75), eyeUp.w)) - lids.w * 0.5));
      e = mix(e, vec3(1.0), 1.0 - smoothstep(-edge, edge, length((q - vec2(0.2 * side, 0.27)) * vec2(1.0, 0.85)) - 0.17));
      e = mix(e, vec3(1.0), 1.0 - smoothstep(-edge, edge, length(q + vec2(0.24 * side, 0.3)) - 0.085));
    }
    c = mix(c, e, smoothstep(-w, w, inside) * smoothstep(-w, w, span));
  }
  // Lashes: a heavy line above that ends in a wing, a light one below.
  float wing = smoothstep(0.55, -1.15, x), heavy = (0.11 + 0.15 * wing) * smoothstep(1.12, 0.75, abs(x + 0.06)), up = y - top - 0.02 - 0.12 * smoothstep(-0.7, -1.2, x);
  c = mix(c, inkColour, smoothstep(-w, w, heavy - abs(up - heavy * 0.4)) * smoothstep(-w, w, 1.16 - abs(x + 0.05)));
  if (open >= 0.1) c = mix(c, inkColour, smoothstep(-w, w, 0.045 * smoothstep(1.05, 0.4, abs(x)) + w * 0.3 - abs(y - low)) * smoothstep(-w, w, 0.99 - abs(x)));
  // Brows.
  float b = y - brows.x - brows.y * -(x - 0.1) + 0.22 * x * x, thick = brows.z * smoothstep(1.25, 0.2, abs(x + 0.05));
  c = mix(c, mix(colours[3], inkColour, 0.45), smoothstep(-w, w, thick - abs(b)) * smoothstep(-w, w, 1.15 - abs(x + 0.05)) * step(0.01, brows.z));
  if (glint > 0.0) { // a star of light
    vec2 q = abs(p - vec2(-0.25, 0.4)) / (0.2 + 1.3 * glint);
    float star = pow(q.x, 0.5) + pow(q.y, 0.5);
    c = mix(c, vec3(1.0), smoothstep(0.05, -0.05, star - 0.95));
  }
}

void main() {
  float t, off = 0.0;
  vec3 n;
  int paintWith = what.y;
  if (what.z == 1) {
    // A slice of a cone, squashed towards its facing side.
    float grow = oval.y * light.w / oval.x, r = oval.y + grow * at.x, rd = grow * look.x;
    vec2 o = vec2(at.y, at.z / oval.z), d = vec2(look.y, look.z / oval.z);
    float A = dot(d, d) - rd * rd, B = dot(o, d) - r * rd, C = dot(o, o) - r * r, D = B * B - A * C;
    if (D < 0.0) discard;
    float q = -(B + (B < 0.0 ? -1.0 : 1.0) * sqrt(D)), t1 = q / A, t2 = C / q;
    t = min(t1, t2);
    if (r + rd * t < 0.0) t = max(t1, t2);
    float x = at.x + look.x * t, here = r + rd * t;
    // Points end where they get thinner than a pixel, or the tips of bristles break up into dots.
    vec3 on = at + look * t;
    if (x < dot(on.yz, cuts.xy) - oval.x * 1.02 || x > dot(on.yz, cuts.zw) + oval.x * 1.02 || here < 0.35 * length(fwidth(at))) discard;
    vec2 side = o + d * t;
    n = normalize(vec3(-here * grow, side.x, side.y / oval.z));
    if (oval.w >= 0.0 && n.z > 0.0) paintWith = int(oval.w);
  } else {
    // The skin under the disc is a shallow bowl, z = -(a x^2 + b y^2) / 2. Meet it with the line of sight.
    float a = oval.z, b = oval.w, A = a * look.x * look.x + b * look.y * look.y, B = look.z + a * at.x * look.x + b * at.y * look.y, C = 0.5 * (a * at.x * at.x + b * at.y * at.y), D = B * B - 2.0 * A * C;
    if (D < 0.0 || B >= 0.0) discard;
    t = -2.0 * C / (B - sqrt(D));
    vec2 hit = at.xy + look.xy * t, inside = hit / oval.xy;
    off = dot(inside, inside);
    if (off > 1.0) discard;
    n = normalize(vec3(a * hit.x, b * hit.y, 1.0));
  }
  vec3 q = rest + restLook * t, c;
  if (gone > 0.0) { // washed away in patches
    vec3 w = q / coatScale + coatFrom;
    float patches = 0.5 + 0.25 * sin(w.x * 21.0 + 2.0 * sin(w.y * 17.0)) + 0.25 * sin(w.z * 19.0 + w.y * 13.0 + 2.0 * sin(w.x * 23.0));
    if (patches < gone * 1.02) discard;
  }
  float lit = dot(n, light.xyz);
  if (what.x < 2 || (what.x == 4 && paintWith == what.y)) {
    if (what.x < 2 || what.z == 1) lit = dot(normalize(texture(form, q).rgb - 0.502), sunThere); // a tuft lies in the same light as the skin around it
    vec3 layers = texture(coat, q).rgb;
    c = mix(colours[0], colours[1], above(layers.x, 0.5, soft.x));
    if (bold > 0.0) c = mix(c, mix(colours[1], vec3(1.0), 0.4), above(layers.y, 0.5 - 0.19 * bold, soft.y));
    c = mix(c, mix(colours[2], colours[2] * vec3(0.5, 0.42, 0.6), bold), above(layers.y, 0.5 - 0.11 * bold, soft.y));
    c = mix(c, colours[3], above(layers.z, 0.5, soft.z));
  } else c = colours[paintWith];

  vec3 shade = c * vec3(0.64, 0.61, 0.80), low = c * vec3(0.85, 0.80, 0.91);
  float shine = paintWith == 5 ? 0.9 : 0.0;
  vec3 paint = mix(mix(shade, low, above(lit, 0.0, 0.0)), c, above(lit, 0.32, 0.0));
  paint = mix(paint, mix(c, vec3(1.0), shine), above(lit, 0.955, 0.0));

  if (what.x == 1 || what.x == 3) {
    vec3 p = q / coatScale + coatFrom, m = vec3(abs(p.x), p.yz);
    float side = sign(p.x);
    if (what.x == 1) {
      vec3 o = m - eyeAt.xyz;
      if (dot(o, o) < eyeAt.w * eyeAt.w * 5.0 && dot(o, eyeOut.xyz) > -eyeAt.w) drawEye(vec2(dot(o, cross(eyeUp.xyz, eyeOut.xyz)), dot(o, eyeUp.xyz)) / eyeAt.w, side, lit, paint);
      // The mouth runs back from the nose and turns up or down at its corner.
      float s = (m.z - mouth.x) / (mouth.z - mouth.x);
      if (s > -0.05 && s < 1.08) {
        float corner = smoothstep(0.45, 1.0, s), y = mix(mouth.y, mouth.w, s) - 0.012 * sin(s * 3.1416) + gaze.z * 0.05 * corner * corner;
        paint = mix(paint, inkColour, line(m.y - y, 0.0036 * smoothstep(1.06, 0.7, s)) * step(s, 1.0) * step(nose.w < 0.9 ? 0.02 : 0.0, m.x)); // hidden under a nose, all the way round without one
      }
    } else {
      // Nostrils, and a small wet gleam above them.
      vec2 o = (vec2(m.x, p.y) - nose.xy - vec2(nose.w * 0.4, 0.0)) / nose.w;
      float hole = length((o + vec2(0.0, 0.02)) * vec2(1.0, 0.62) * mat2(0.94, 0.34, -0.34, 0.94)) - 0.21;
      paint = mix(paint, mix(c, inkColour, 0.86), 1.0 - above(hole, 0.0, 0.0));
      vec2 g = (p.xy - nose.xy) / nose.w - vec2(0.3, 0.5);
      paint = mix(paint, mix(c, vec3(1.0), 0.75), 1.0 - above(length(mat2(0.9, -0.45, 0.45, 0.9) * g * vec2(1.0, 2.1)) - 0.17, 0.0, 0.0));
    }
  }
  paint = mix(paint, vec3(0.96, 0.95, 0.92), pale);
  result = vec4(mix(paint, mist.rgb, mist.a), 1.0);
  // The rim of a disc lies a hair deeper than its middle. So where discs overlap, the one that knows the spot best wins.
  t += off * 0.05 * min(oval.x, oval.y) / max(-look.z, 0.2 * length(look));
  gl_FragDepth = clamp(0.5 + 0.5 * (deep.x + deep.z * t) / (deep.y + deep.w * t), 0.0, 1.0);
}
