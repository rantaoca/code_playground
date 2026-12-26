// The last step: the picture dries on paper. Runs once per pixel of the canvas.
precision highp float;
uniform sampler2D picture, grain;
uniform vec2 part, size;   // how much of the buffer is filled, and the canvas size in pixels
uniform float pixel;       // canvas pixels per CSS pixel
uniform float frame;       // how far the unpainted border reaches in, 0 to 1
uniform float veil;        // white mist over everything, 0 to 1
in vec2 uv;
out vec4 colour;

const vec3 PAPER = vec3(0.988, 0.976, 0.949);

void main() {
  vec2 at = uv * size / pixel;                                   // in CSS pixels
  vec4 tooth = texture(grain, at / 210.0), wide = texture(grain, at / 900.0);
  vec2 texel = part / (size * part), limit = part - texel;
  vec2 p = uv * part;
  vec3 c = texture(picture, min(p, limit)).rgb;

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

  // The unpainted edge, ragged like a brush that ran dry.
  vec2 border = min(at, size / pixel - at);
  float ragged = (wide.r - 0.5) * 46.0 + (tooth.a - 0.5) * 20.0 + (tooth.g - 0.5) * 13.0;
  float inside = smoothstep(-2.0, 5.0, min(border.x, border.y) + ragged * frame - 30.0 * frame + 6.0 * (1.0 - frame));
  c = mix(PAPER + dip * 0.03, c, inside);
  colour = vec4(c, 1.0);
}
