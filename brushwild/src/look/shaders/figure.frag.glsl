// Flat paint in three tones, with a clean line between light and shade.
precision highp float;
in vec2 at;
in vec3 spot;
flat in vec3 outward, light, eye;
flat in vec4 colour;
flat in vec4 start, axis, flatter, more;   // the limb: a and its radius, direction and length, squashed way and how much, radius at b, bevel, open ends
flat in vec4 deep, away;
out vec4 result;

// 1 above the limit, with a soft step one pixel wide.
float above(float value, float limit) {
  float w = clamp(fwidth(value) * 0.6, 0.0005, 0.06);
  return smoothstep(limit - w, limit + w, value);
}

void main() {
  if (dot(at, at) > 1.0) discard;
  vec3 n = outward, paint = colour.rgb, here = spot;
  if (axis.w > 0.0) {
    // The outward direction of the limb itself at this point. All its discs agree on it, so light doesn't break up.
    vec3 from = spot - start.xyz;
    float s = dot(from, axis.xyz), end = s < 0.0 ? s : max(0.0, s - axis.w), r = mix(start.w, more.x, clamp(s / axis.w, 0.0, 1.0));
    if (more.z > 0.0 && abs(end) > 0.03 * start.w) discard; // open ends are cut straight
    vec3 round = from - axis.xyz * s;
    float v = dot(round, flatter.xyz);
    n = round + flatter.xyz * v * (1.0 / (flatter.w * flatter.w) - 1.0);
    float grown = sqrt(max(1e-12, dot(round, n) + end * end));
    n += axis.xyz * (end + (start.w - more.x) / axis.w * max(0.0, r - abs(end)));
    // A flat disc stands a little off the round limb. Use the depth of the limb itself, so parts meet in clean curves.
    vec3 look = normalize(spot - eye);
    float height = (grown - r) * grown / max(length(n), 1e-6), facing = dot(look, normalize(n));
    here += look * clamp(-height / (facing < 0.0 ? min(facing, -0.2) : max(facing, 0.2)), -r, r);
    if (more.y > 0.0) {
      // A blade: flat sides, with a ground edge and a darker spine. The lines between them run straight to the point.
      vec3 across = cross(flatter.xyz, axis.xyz);
      float k = dot(round, across) / max(r, 1e-5), ground = 1.0 - above(k, -0.42), spine = above(k, 0.4);
      n = flatter.xyz * sign(dot(outward, flatter.xyz)) + across * (spine * 0.75 - ground * 0.5);
      paint = mix(mix(colour.rgb, vec3(1.0), ground * 0.85), colour.rgb * vec3(0.72, 0.78, 0.88), spine);
    }
  }
  float lit = dot(normalize(n), light), metal = step(0.5, colour.a);
  vec3 shade = paint * mix(vec3(0.66, 0.62, 0.80), vec3(0.62, 0.69, 0.80), metal), low = paint * mix(vec3(0.86, 0.80, 0.90), vec3(0.80, 0.86, 0.94), metal);
  vec3 c = mix(mix(shade, low, above(lit, 0.02)), paint, above(lit, 0.30));
  c = mix(c, mix(paint, vec3(1.0), colour.a), above(lit, 0.965));
  result = vec4(c, 1.0);
  gl_FragDepth = 0.5 + 0.5 * dot(deep, vec4(here, 1.0)) / dot(away, vec4(here, 1.0));
}
