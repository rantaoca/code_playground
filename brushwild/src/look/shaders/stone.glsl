// Painted stone: rows of cut blocks with brush marks, joints, chips and moss, in the light worked out for each corner.
// It is solid, so its edges are sharp and nothing shows through it. src/world/stones.js makes the shapes.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
in vec3 position, normal;
in vec4 lit;                      // how bright, how far along between two sets of colours, how near the damp floor, how much of the light is a tube's
in vec2 at;                       // metres along the surface
in vec4 cell;                     // how long and high a block is, a number of its own, and what it is made of (KIND in src/world/surfaces.js). A cable has its colour first
out vec3 world, face;
out vec4 light;
out vec2 place;
flat out vec4 block;

void main() {
  world = (modelMatrix * vec4(position, 1.0)).xyz; face = normal; light = lit; place = at; block = cell;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
//--
precision highp float;
uniform sampler2D strokes;
uniform vec3 ramp[5], other[5], wood[5], linen[5], wires[5], mossDark, mossLight, mistColour;
uniform float moss, mistReach, painted;
uniform float owl;                // 0 to 1: how well you see in the dark, with the effect of some foods
uniform vec3 eye, frame[4];       // seen from outside, only what lies within the doorway shows (see paint.glsl)
uniform int through;
uniform float neon;               // 0 to 1: how bright the tube burns just now
uniform vec3 lamp[2], lampColour; // its two ends in the world, for its mirror image in dead screens
in vec3 world, face;
in vec4 light;
in vec2 place;
flat in vec4 block;
out vec4 result;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 tone(float k, float along, bool timber, bool cloth) {
  float t = clamp(k / 1.2, 0.0, 1.0) * 4.0;
  int i = min(3, int(t));
  float f = t - float(i);
  if (cloth) return mix(linen[i], linen[i + 1], f);
  if (timber) return mix(wood[i], wood[i + 1], f);
  return mix(mix(ramp[i], ramp[i + 1], f), mix(other[i], other[i + 1], f), along);
}

// The dark glass of a screen (block.x: 1, or 2 if it is cracked), and what holds it (0, or 3 for the casing of a tube).
vec3 screen(float k) {
  vec3 d = normalize(world - eye), n = normalize(face), r = reflect(d, n);
  if (block.x < 0.5 || block.x > 2.5) return (block.x > 2.5 ? vec3(0.44, 0.47, 0.53) : vec3(0.17, 0.18, 0.24)) * (0.35 + k * 1.1);
  // The painter's two slanted strokes of light, which slide as you walk by.
  vec4 rough = texture(strokes, place * 0.4 + block.z * 0.37);
  float slant = place.x + place.y * 0.7 + (rough.b - 0.5) * 0.12 + dot(d, vec3(0.9, 0.0, 0.7)) * 0.9 + block.z * 0.61, one = fract(slant * 0.55), shine = smoothstep(0.0, 0.03, one) * (1.0 - smoothstep(0.2, 0.23, one)) + 0.7 * smoothstep(0.28, 0.3, one) * (1.0 - smoothstep(0.34, 0.36, one));
  vec3 c = mix(vec3(0.05, 0.055, 0.09), vec3(0.10, 0.12, 0.18), rough.r) + shine * vec3(0.10, 0.12, 0.16) * (0.35 + k);
  if (block.x > 1.5) { // cracks run out from where something hit it
    vec2 p = place - block.y * vec2(0.34 + 0.3 * fract(block.z * 0.73), 0.3); float a = atan(p.y, p.x), l = length(p) + 0.001, n1 = 9.0, w = a / 6.2832 * n1 + 0.35 * sin(l * 17.0 + block.z) + 0.2 * sin(l * 41.0), s = abs(fract(w) - 0.5);
    float ray = 1.0 - smoothstep(0.004, 0.008, (0.5 - s) * l * 6.2832 / n1), ring = 1.0 - smoothstep(0.003, 0.007, abs(l - 0.1 - 0.05 * sin(floor(w) * 2.3))); d.xy += vec2(hash(vec2(floor(w), block.z)) - 0.5) * 0.12; r = reflect(normalize(d), n);
    c = mix(c, vec3(0.62, 0.7, 0.8) * (0.3 + k), max(ray * smoothstep(0.75, 0.2, l), ring) * 0.8);
  }
  // Where the mirrored ray passes the tube: the nearest points of two lines.
  vec3 u = lamp[1] - lamp[0], w0 = world - lamp[0]; float b = dot(r, u), e = dot(u, u), t = clamp((dot(u, w0) - b * dot(r, w0)) / max(e - b * b, 1e-4), 0.0, 1.0), along = max(0.0, dot(lamp[0] + u * t - world, r)), off = distance(world + r * along, lamp[0] + u * t);
  return c + (lampColour * exp(-off * off * 60.0) * 0.8 + lampColour * exp(-off * 3.2) * 0.22) * neon * step(0.01, along);
}

void main() {
  if (through == 1) for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < 0.0) discard;
  float far = distance(world, eye), shone = light.x * (1.0 - light.w * (1.0 - neon));
  if (block.w > 5.5) { result = vec4(block.w > 6.5 ? mix(vec3(0.40, 0.44, 0.5) * (0.3 + shone), vec3(1.0), block.x * neon) : screen(shone), 1.0); return; }
  bool timber = block.w > 0.5 && block.w < 1.5, poured = block.w > 4.5, cloth = block.w > 2.5 && !poured, wire = block.w > 3.5 && !poured;
  vec4 slow = texture(strokes, place * 0.11 + block.z * 0.37);
  // No joint is ruled: they wander a little.
  vec2 p = place + (slow.ba - 0.5) * vec2(0.10, 0.07);
  float row = floor(p.y / block.y), shift = poured ? 0.0 : mod(row, 2.0) * 0.5 + hash(vec2(row, block.z)) * 0.16;
  vec2 q = vec2(p.x / block.x + shift, p.y / block.y), one = floor(q), in1 = q - one, edge = min(in1, 1.0 - in1) * block.xy;
  float mine = cloth ? 0.5 : hash(one + block.z * 17.0), mine2 = cloth ? 0.5 : hash(one * 1.7 + 3.1 + block.z);

  // Each block is painted by itself: a few wide strokes, then fine bristles over them.
  vec2 along = cloth ? place.yx : place, s = along * (timber ? vec2(0.3, 0.9) : vec2(0.33, 0.42)) + vec2(mine, mine2) * 5.0; // on cloth the brush follows the folds
  if (!timber && mine2 > 0.8) s = s.yx;
  float broad = texture(strokes, s).r - 0.5, bristle = texture(strokes, along * vec2(0.8, 1.1) + mine * 3.0).g - 0.5;
  if (poured || (cloth && block.x < 0.5)) { broad = broad * 0.34 + (texture(strokes, place * vec2(1.9, 2.1) + 0.3).b - 0.5) * 0.22; bristle *= 0.4; } // smoother than cut stone
  float near = 1.0 - smoothstep(6.0, 22.0, far);
  float k = shone * (1.0 + broad * 0.5 + bristle * 0.24 * near + (mine - 0.5) * 0.2 + (slow.b - 0.5) * 0.34);
  k += (in1.y - 0.5) * 0.05 * min(1.0, shone * 1.6);

  // Joints: dark, with a thin light edge on the stone below. Here and there the brush left them out.
  float pixel = max(fwidth(p.x) + fwidth(p.y), 1e-4), thick = 0.012 + 0.014 * slow.a, shown = cloth ? 0.0 : smoothstep(0.32, 0.5, texture(strokes, place * 0.23 + 0.5).a) * min(1.0, thick * 2.5 / pixel);
  float gap = (1.0 - smoothstep(thick, thick + max(pixel, 0.012), edge.y)) * shown, side = (1.0 - smoothstep(thick * 0.8, thick * 0.8 + max(pixel, 0.012), edge.x)) * shown * step(0.25, mine2);
  float lip = cloth ? 0.0 : smoothstep(thick, thick + 0.012, edge.y) * (1.0 - smoothstep(thick + 0.02, thick + 0.05, edge.y)) * step(0.5, in1.y) * near * step(0.35, mine);
  k += lip * 0.12 * min(1.0, shone * 2.0);
  k *= 1.0 - 0.42 * max(gap, side);
  if (poured) {
    // Concrete keeps the marks of the boards it was poured between, a hole in each corner of a field, and what ran down from it.
    float up = 1.0 - smoothstep(0.4, 0.7, abs(normalize(face).y)), high = p.y + (slow.b - 0.5) * 0.03, board = floor(high / 0.19), seam = abs(fract(high / 0.19) - 0.5);
    vec2 q1 = in1 * block.xy, hole = vec2(min(q1.x, block.x - q1.x) - 0.36, min(q1.y, block.y - q1.y) - 0.3); float d = length(hole);
    k *= 1.0 + up * ((hash(vec2(board, block.z + one.x)) - 0.5) * 0.17 - 0.16 * smoothstep(0.47, 0.5, seam) * near);
    k *= 1.0 - up * (0.62 * (1.0 - smoothstep(0.026, 0.026 + max(pixel, 0.008), d)) + 0.2 * (1.0 - smoothstep(0.02, 0.07, abs(hole.x) + (slow.a - 0.5) * 0.05)) * smoothstep(0.0, -0.05, q1.y - block.y + 0.3) * smoothstep(0.2, 0.8, slow.r + 0.2));
  }

  k = mix(k, sqrt(max(k, 0.0)) * 0.95, owl);

  vec3 colour = tone(k, light.y, timber, cloth);
  if (wire) { // rubber, dull, with a soft shine on top and a pale tie here and there
    float tie = step(fract(place.x / 0.83 + block.z * 0.31), 0.035);
    colour = mix(wires[int(block.x + 0.5)], vec3(0.86, 0.83, 0.76), tie * 0.7) * (0.3 + k * 0.95 + bristle * 0.1) + vec3(0.16) * smoothstep(0.55, 1.0, normalize(face).y) * k;
  }
  if (!timber && !cloth && moss > 0.0) {
    // Damp gathers low on the walls, in the joints and where little light falls.
    float wet = moss * 1.7 - 0.62 + (slow.b - 0.5) * 1.5 + (slow.a - 0.5) * 0.7 + light.z * moss * 1.1 + gap * 0.14 + broad * 0.5 + bristle * 0.35 * near;
    colour = mix(colour, mix(mossDark, mossLight, clamp(k * 0.95 + bristle * 0.4, 0.0, 1.0)), smoothstep(0.3, 0.48, wet) * 0.85);
  }
  // Round things get their outline here.
  if (block.w > 1.5 && !poured) colour = mix(colour, vec3(0.13, 0.11, 0.17), (1.0 - smoothstep(0.08, 0.2, dot(normalize(face), normalize(eye - world)))) * 0.7);

  // The first time it appears, it is painted in like the land around it.
  if (painted < 1.0 && painted * 1.3 - far * 0.0025 < slow.b * 0.6 + broad * 0.3 + 0.2) discard;
  result = vec4(mix(colour, mistColour, 1.0 - exp(-far * far / (mistReach * mistReach))), 1.0);
}
