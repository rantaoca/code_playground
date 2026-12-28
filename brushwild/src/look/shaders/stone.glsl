// Painted stone: rows of cut blocks with brush marks, joints, chips and moss, in the light worked out for each corner.
// It is solid, so its edges are sharp and nothing shows through it. src/world/stones.js makes the shapes.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
in vec3 position, normal, lit;    // lit: how bright, how far along between two sets of colours, how near the damp floor
in vec2 at;                       // metres along the surface
in vec4 cell;                     // how long and high a block is, a number of its own, and 0 stone, 1 wood, 2 round stone, 3 cloth, 4 cable. A cable has its colour first
out vec3 world, face, light;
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
in vec3 world, face, light;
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

void main() {
  if (through == 1) for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < 0.0) discard;
  float far = distance(world, eye);
  bool timber = block.w > 0.5 && block.w < 1.5, cloth = block.w > 2.5, wire = block.w > 3.5;
  vec4 slow = texture(strokes, place * 0.11 + block.z * 0.37);
  // No joint is ruled: they wander a little.
  vec2 p = place + (slow.ba - 0.5) * vec2(0.10, 0.07);
  float row = floor(p.y / block.y), shift = mod(row, 2.0) * 0.5 + hash(vec2(row, block.z)) * 0.16;
  vec2 q = vec2(p.x / block.x + shift, p.y / block.y), one = floor(q), in1 = q - one, edge = min(in1, 1.0 - in1) * block.xy;
  float mine = cloth ? 0.5 : hash(one + block.z * 17.0), mine2 = cloth ? 0.5 : hash(one * 1.7 + 3.1 + block.z);

  // Each block is painted by itself: a few wide strokes, then fine bristles over them.
  vec2 along = cloth ? place.yx : place, s = along * (timber ? vec2(0.3, 0.9) : vec2(0.33, 0.42)) + vec2(mine, mine2) * 5.0; // on cloth the brush follows the folds
  if (!timber && mine2 > 0.8) s = s.yx;
  float broad = texture(strokes, s).r - 0.5, bristle = texture(strokes, along * vec2(0.8, 1.1) + mine * 3.0).g - 0.5;
  float near = 1.0 - smoothstep(6.0, 22.0, far);
  float k = light.x * (1.0 + broad * 0.5 + bristle * 0.24 * near + (mine - 0.5) * 0.2 + (slow.b - 0.5) * 0.34);
  k += (in1.y - 0.5) * 0.05 * min(1.0, light.x * 1.6);

  // Joints: dark, with a thin light edge on the stone below. Here and there the brush left them out.
  float pixel = max(fwidth(p.x) + fwidth(p.y), 1e-4), thick = 0.012 + 0.014 * slow.a, shown = cloth ? 0.0 : smoothstep(0.32, 0.5, texture(strokes, place * 0.23 + 0.5).a) * min(1.0, thick * 2.5 / pixel);
  float gap = (1.0 - smoothstep(thick, thick + max(pixel, 0.012), edge.y)) * shown, side = (1.0 - smoothstep(thick * 0.8, thick * 0.8 + max(pixel, 0.012), edge.x)) * shown * step(0.25, mine2);
  float lip = cloth ? 0.0 : smoothstep(thick, thick + 0.012, edge.y) * (1.0 - smoothstep(thick + 0.02, thick + 0.05, edge.y)) * step(0.5, in1.y) * near * step(0.35, mine);
  k += lip * 0.12 * min(1.0, light.x * 2.0);
  k *= 1.0 - 0.42 * max(gap, side);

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
  if (block.w > 1.5) colour = mix(colour, vec3(0.13, 0.11, 0.17), (1.0 - smoothstep(0.08, 0.2, dot(normalize(face), normalize(eye - world)))) * 0.7);

  // The first time it appears, it is painted in like the land around it.
  if (painted < 1.0 && painted * 1.3 - far * 0.0025 < slow.b * 0.6 + broad * 0.3 + 0.2) discard;
  result = vec4(mix(colour, mistColour, 1.0 - exp(-far * far / (mistReach * mistReach))), 1.0);
}
