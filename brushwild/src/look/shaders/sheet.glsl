// A sheet of leather, in your hand or on the ground, drawn among the solid figures so it gets the same ink line and depth.
// The picture says for each point how light the leather is (red), how deep a line is cut (green) and when it was cut (blue).
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
uniform float low;           // 0 raised to be read, 1 hanging low
in vec3 position, normal, low3, lowNormal;
in vec2 uv;
out vec2 at;
out vec3 facing;

void main() {
  at = uv;
  facing = mat3(modelMatrix) * mix(normal, lowNormal, low);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(mix(position, low3, low), 1.0);
}
//--
precision highp float;
uniform sampler2D picture, edge;
uniform vec3 suede, hide, hair, ink, sun;
uniform vec2 texel, size;    // one step to the side in the picture, and all of the picture in metres
uniform vec3 you;            // where you are on it, in metres from its middle, and which way you look
uniform float done, blank;   // how much has been cut, 0 to 1. blank leather shows no lines at all
uniform float reach;         // the edge picture knows distances up to this many metres
in vec2 at;
in vec3 facing;
out vec4 result;

float depth(vec2 p) { vec3 t = texture(picture, p).rgb; return t.g * step(t.b, done) * (1.0 - blank); }

void main() {
  float inside = (texture(edge, at).r - 0.5) * 2.0 * reach;
  if (inside < 0.0) discard;
  vec3 t = texture(picture, at).rgb;
  t.r = mix(0.5, t.r, 1.0 - t.g * (1.0 - step(t.b, done) * (1.0 - blank))); // a line that isn't cut yet doesn't show
  vec3 n = normalize(gl_FrontFacing ? facing : -facing);
  float light = smoothstep(0.0, 0.5, dot(n, normalize(sun)) * 0.5 + 0.5);
  if (!gl_FrontFacing) { // the hair side: dark, with short strokes
    float strand = texture(picture, vec2(at.x * 3.0, at.y * 0.4)).r + 0.35 * sin(at.x * 420.0 + 6.0 * sin(at.y * 23.0));
    result = vec4(mix(hair, hide, clamp(strand, 0.0, 1.0)) * mix(0.8, 1.05, light), 1.0); return;
  }
  float cut = depth(at), below = depth(at + texel * vec2(-0.8, 1.0));
  vec3 c = suede * mix(0.72, 1.16, t.r) * mix(0.84, 1.03, light);
  // Dark at the rim, where the hide was thin and dried.
  c = mix(hair, c, smoothstep(0.0, 0.0035, inside + (t.r - 0.5) * 0.004));
  c = mix(hide, c, smoothstep(0.001, 0.0135, inside + (t.r - 0.5) * 0.014));
  c = mix(c, vec3(1.0, 0.98, 0.93), clamp(below - cut, 0.0, 1.0) * 0.75);   // the edge of a cut catches the light
  c = mix(c, ink, cut);
  c = mix(c, vec3(1.0, 0.96, 0.82), t.g * smoothstep(done - 0.035, done, t.b) * step(t.b, done) * step(done, 0.999) * 0.7 * (1.0 - blank));
  // You: a dart that points where you look.
  vec2 p = (at - 0.5) * size - you.xy; float co = cos(you.z), si = sin(you.z);
  p = vec2(p.x * co + p.y * si, -p.x * si + p.y * co) / 0.0068;
  float dart = max(abs(p.x) * 1.5 + p.y * 0.62 - 0.86, -p.y - 0.95 + 0.62 * (1.0 - min(1.0, abs(p.x) * 1.5))), w = max(fwidth(dart), 0.02), shown = step(0.999, done) * (1.0 - blank);
  c = mix(c, vec3(1.0, 0.985, 0.94), (1.0 - smoothstep(0.42 - w, 0.42 + w, dart)) * shown);
  c = mix(c, vec3(0.09, 0.08, 0.13), (1.0 - smoothstep(-w, w, dart)) * shown);
  result = vec4(c, 1.0);
}
