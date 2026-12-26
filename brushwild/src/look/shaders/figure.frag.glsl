// Flat paint in three tones, with a clean line between light and shade.
precision highp float;
uniform vec3 sun, inkColour;
uniform float ink;
in vec2 at;
in vec3 facingWorld, side, colour;
in float curve, dark, shine;
out vec4 result;

void main() {
  if (dot(at, at) > 1.0) discard;
  if (ink > 0.0) { result = vec4(inkColour, 1.0); return; }
  // The disc stands for a round piece of limb, so light falls on it as if it were curved. This keeps the shade line smooth.
  vec3 n = normalize(facingWorld + side * at.y * curve);
  float light = dot(n, sun) - dark;
  float metal = step(0.5, shine);
  vec3 shade = colour * mix(vec3(0.66, 0.62, 0.80), vec3(0.62, 0.69, 0.80), metal), low = colour * mix(vec3(0.86, 0.80, 0.90), vec3(0.80, 0.86, 0.94), metal);
  vec3 c = light > 0.30 ? colour : light > 0.02 ? low : shade;
  if (light > 0.965) c = mix(colour, vec3(1.0), shine);
  result = vec4(c, 1.0);
}
