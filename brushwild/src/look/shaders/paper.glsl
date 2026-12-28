// The last step: the picture dries on paper. Runs once per pixel of the canvas.
precision highp float;
uniform sampler2D picture, grain;
uniform vec2 part, size;   // how much of the buffer is filled, and the canvas size in pixels
uniform float pixel;       // canvas pixels per CSS pixel
uniform float frame;       // how far the unpainted border reaches in, 0 to 1
uniform float veil;        // white mist over everything, 0 to 1
uniform float dry;         // how parched you are, 0 to 1
in vec2 uv;
out vec4 colour;

const vec3 PAPER = vec3(0.988, 0.976, 0.949);

// Softens stair-steps along hard edges, such as the ink lines of solid figures: a small blur along the edge, never across it.
vec3 smoothEdges(vec2 p, vec2 texel, vec2 limit) {
  const vec3 L = vec3(0.3, 0.55, 0.15);
  vec3 here = texture(picture, min(p, limit)).rgb;
  float nw = dot(texture(picture, max(p + texel * vec2(-1.0, 1.0), vec2(0.0))).rgb, L), ne = dot(texture(picture, min(p + texel, limit)).rgb, L);
  float sw = dot(texture(picture, max(p - texel, vec2(0.0))).rgb, L), se = dot(texture(picture, min(p + texel * vec2(1.0, -1.0), limit)).rgb, L), m = dot(here, L);
  float low = min(m, min(min(nw, ne), min(sw, se))), high = max(m, max(max(nw, ne), max(sw, se)));
  if (high - low < 0.08) return here;
  vec2 along = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  along /= min(abs(along.x), abs(along.y)) + max((nw + ne + sw + se) * 0.03, 0.008);
  along = clamp(along, -6.0, 6.0) * texel;
  vec3 near = 0.5 * (texture(picture, clamp(p - along * 0.1667, vec2(0.0), limit)).rgb + texture(picture, clamp(p + along * 0.1667, vec2(0.0), limit)).rgb);
  vec3 wide = near * 0.5 + 0.25 * (texture(picture, clamp(p - along * 0.5, vec2(0.0), limit)).rgb + texture(picture, clamp(p + along * 0.5, vec2(0.0), limit)).rgb);
  float light = dot(wide, L);
  return light < low || light > high ? near : wide;
}

// How far a point is from the nearest crack in dry earth: the border between two cells. Below 0.03 is inside one.
vec2 cell(vec2 i) { return fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453); }
float cracks(vec2 p) {
  vec2 i = floor(p), f = p - i;
  float one = 9.0, two = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); float d = length(g + cell(i + g) * 0.86 - f); if (d < one) { two = one; one = d; } else two = min(two, d); }
  return two - one;
}

void main() {
  vec2 at = uv * size / pixel;                                   // in CSS pixels
  vec4 tooth = texture(grain, at / 210.0), wide = texture(grain, at / 900.0);
  vec2 texel = 1.0 / size, limit = part - texel;
  vec2 p = uv * part;
  vec3 c = smoothEdges(p, texel, limit);

  // Pigment gathers where a wash ends: darken what is already darker than its surroundings.
  vec2 s = texel * 1.7 * pixel;
  vec3 round = texture(picture, min(p + vec2(s.x, s.y * 0.4), limit)).rgb + texture(picture, max(p - vec2(s.x, s.y * 0.4), vec2(0.0))).rgb
    + texture(picture, min(p + vec2(-s.x * 0.4, s.y), limit)).rgb + texture(picture, max(p - vec2(-s.x * 0.4, s.y), vec2(0.0))).rgb;
  float edge = dot(round * 0.25 - c, vec3(0.3, 0.55, 0.15));
  c -= clamp(edge, -0.05, 0.12) * vec3(0.95, 0.85, 0.7);

  // Paint settles in the dips of the paper, so darker washes look grainy and light ones stay clean.
  float light = dot(c, vec3(0.3, 0.55, 0.15));
  float dip = (tooth.g - 0.5) + (tooth.b - 0.5) * 0.6;
  c += dip * mix(0.11, 0.028, smoothstep(0.25, 0.95, light));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.1);
  c *= mix(vec3(1.0), PAPER, 0.6);

  c = mix(c, PAPER + dip * 0.05, smoothstep(0.35, 1.0, veil + (wide.r - 0.5) * 0.35 * veil));

  vec2 border = min(at, size / pixel - at);
  // Thirst: from the edges inwards the colours bleach, and the paper cracks like dry earth.
  if (dry > 0.0) {
    float far = min(border.x, border.y) / (30.0 + 95.0 * dry) + (wide.g - 0.5) * 0.7, parched = 1.0 - smoothstep(0.35, 1.0, far);
    c = mix(c, vec3(0.93, 0.8, 0.64) * (0.32 + 0.75 * dot(c, vec3(0.3, 0.55, 0.15))), parched * 0.8 * smoothstep(0.0, 0.25, dry));
    float thin = 0.05 * smoothstep(0.45, 1.0, parched) * dry;
    c = mix(c, vec3(0.42, 0.28, 0.23), (1.0 - smoothstep(thin * 0.6, thin + 0.015, cracks(at / 46.0 + (tooth.rg - 0.5) * 0.22))) * step(0.004, thin) * 0.75);
  }

  // The unpainted edge, ragged like a brush that ran dry.
  float ragged = (wide.r - 0.5) * 46.0 + (tooth.a - 0.5) * 20.0 + (tooth.g - 0.5) * 13.0;
  float inside = smoothstep(-2.0, 5.0, min(border.x, border.y) + ragged * frame - 30.0 * frame + 6.0 * (1.0 - frame));
  c = mix(PAPER + dip * 0.03, c, inside);
  colour = vec4(c, 1.0);
}
