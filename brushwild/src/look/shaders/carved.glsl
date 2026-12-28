// Flat things with fine lines on them: writing and pictures in stone, slabs, and the map on leather. The picture says for
// each point how light the material is (red), how deep a line is cut (green), and when it was cut, from 0 to 1 (blue).
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
in vec3 position, light;
in vec2 uv;
in float face;         // 1 on the front, less on the edges
out vec2 at;
out vec3 lit, world;
out float front;

void main() {
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  at = uv; lit = light; front = face;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
//--
precision highp float;
uniform sampler2D picture;
uniform vec3 deep, edge, glow;    // colour in a line, on its lit side, and light that a line gives off
uniform vec2 texel;
uniform vec3 eye, frame[4];       // seen from outside, only what lies within the doorway shows (see paint.glsl)
uniform int through;
uniform float owl;                // 0 to 1: how well you see in the dark
uniform float done, shine;        // how much has been cut, 0 to 1, and how strong it glows
uniform float dim;                // less than 1 while the light in the room flickers
in vec2 at;
in vec3 lit, world;
in float front;
out vec4 result;

float depth(vec2 p) { vec3 t = texture(picture, p).rgb; return t.g * step(t.b, done); }

void main() {
  if (through == 1) for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < 0.0) discard;
  vec3 t = texture(picture, at).rgb;
  float cut = front > 0.99 ? depth(at) : 0.0, below = front > 0.99 ? depth(at + texel * vec2(-1.0, 1.0)) : 0.0;
  vec3 bright = mix(lit, sqrt(lit) * 0.95, owl) * dim, c = bright * mix(0.55, 1.3, t.r) * mix(0.62, 1.0, front);
  c = mix(c, c * edge, clamp(below - cut, 0.0, 1.0));      // the edge that catches the light
  c = mix(c, bright * deep, cut);
  c += glow * cut * shine;
  // What is just being cut is bright for a moment.
  if (front > 0.99) c += vec3(1.0, 0.95, 0.8) * t.g * smoothstep(done - 0.05, done, t.b) * step(t.b, done) * step(0.002, t.b) * step(done, 0.999) * 0.8;
  result = vec4(min(c, vec3(1.0)), 1.0);
}
