// Puts the solid figures into the world with an ink line around them, drawn from their finished shape.
// A line lies on whatever is behind: around the outline, and where one part passes in front of another.
precision highp float;
precision highp sampler2D;
uniform sampler2D figures, depth;
uniform vec2 part, texel;    // the used part of the buffer, and the size of one pixel
uniform vec2 planes;         // near and far
uniform float wide, pixel;   // thickness in pixels, and the size of a pixel 1 m away, in metres
uniform vec3 inkColour, mistColour;
uniform float mistReach;
uniform vec3 dim;            // the light where you are: white under the open sky
in vec2 uv;
out vec4 result;

float metres(float d) { return planes.x * planes.y / (planes.y - d * (planes.y - planes.x)); }
// Far away a black line would swallow a small animal, so there it turns into a dark shade of the animal's own colour.
vec3 line(float far, vec2 own) {
  vec3 c = far < 12.0 ? inkColour : mix(inkColour, texture(figures, own).rgb * vec3(0.5, 0.47, 0.6), smoothstep(12.0, 45.0, far) * 0.85);
  return mix(c, mistColour, 1.0 - exp(-far * far / (mistReach * mistReach)));
}

void main() {
  vec2 p = uv * part, limit = part - texel;
  float here = texture(depth, p).r, nearest = 1.0, most = 0.0, fold = 0.0, empty = 0.0;
  float away = metres(here);
  vec2 own = p;
  for (int i = 0; i < 6; i++) {
    float w = float(i) * 0.5236;
    vec2 o = vec2(cos(w), sin(w)) * wide * texel;
    float a = texture(depth, clamp(p + o, vec2(0.0), limit)).r, b = texture(depth, clamp(p - o, vec2(0.0), limit)).r;
    if (min(a, b) < nearest) { nearest = min(a, b); own = clamp(a < b ? p + o : p - o, vec2(0.0), limit); }
    // How far this point lies behind the line between two neighbours. A round or slanted surface gives 0 or less.
    // Two directions have to agree, so a single stray pixel never turns black.
    if (max(a, b) < 1.0) { float f = 2.0 * away - metres(a) - metres(b); fold = max(fold, min(most, f)); most = max(most, f); }
    empty += step(1.0, texture(depth, clamp(p + o / wide, vec2(0.0), limit)).r) + step(1.0, texture(depth, clamp(p - o / wide, vec2(0.0), limit)).r);
  }
  if (here >= 1.0) {
    if (nearest >= 1.0) discard;
    result = vec4(line(metres(nearest), own), 1.0);
    gl_FragDepth = nearest;
    return;
  }
  // Lines inside the shape fade in with the size of the fold. Along the outline, ink bleeds a little into the last pixel, which hides the stairs.
  // Further than your own hands, small steps between the discs of a skin don't count.
  float crease = smoothstep(4.0, 7.0, fold / max(wide * pixel * away, 0.0032 * smoothstep(0.9, 2.0, away))), bleed = smoothstep(1.0, 7.0, empty) * 0.75;
  result = vec4(mix(texture(figures, p).rgb * dim, line(away, p), max(crease, bleed)), 1.0);
  gl_FragDepth = here;
}
