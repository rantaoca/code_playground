// A crisp four-pointed star of light, always the same size on screen.
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 centre;
uniform vec2 size;
in vec3 position;
out vec2 at;
void main() {
  at = position.xy;
  vec4 p = projectionMatrix * viewMatrix * vec4(centre, 1.0);
  p.xy += position.xy * size * 2.0;
  gl_Position = p;
}
//--
precision highp float;
uniform float turn;
in vec2 at;
out vec4 result;
void main() {
  vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
  float d = pow(abs(p.x), 0.5) + pow(abs(p.y), 0.5), edge = fwidth(d);
  float star = 1.0 - smoothstep(0.96 - edge, 0.96, d);
  float glow = 0.4 * pow(max(0.0, 1.0 - length(at) * 1.1), 2.0);
  result = vec4(vec3(1.0, 0.99, 0.94), max(star, glow));
}
