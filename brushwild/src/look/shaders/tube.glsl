// The glow around a tube of light: a strip along it that always faces you.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 lamp[2], eye;        // the two ends of the tube
in vec3 position;                 // x: from one end to the other, 0 to 1. y: across, -1 to 1
out vec2 at;                      // metres along the tube and away from it
out float size;
const float WIDE = 1.15;
void main() {
  vec3 way = lamp[1] - lamp[0], side = cross(way, eye - lamp[0]);
  size = length(way); way /= size; at = vec2(mix(-WIDE, size + WIDE, position.x), position.y * WIDE);
  gl_Position = projectionMatrix * viewMatrix * vec4(lamp[0] + way * at.x + normalize(side) * at.y, 1.0);
}
//--
precision highp float;
uniform vec3 lampColour;
uniform float neon;
in vec2 at;
in float size;
out vec4 result;
void main() {
  float off = length(vec2(at.x - clamp(at.x, 0.0, size), at.y)), edge = 1.0 - smoothstep(0.75, 1.15, off);
  result = vec4(mix(lampColour, vec3(1.0), exp(-off * 26.0)), neon * edge * (0.55 * exp(-off * 11.0) + 0.2 * exp(-off * 2.6)));
}
