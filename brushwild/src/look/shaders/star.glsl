// Crisp four-pointed stars of light, always the same size on screen. All of them are drawn in one go.
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position;
in vec4 centre;       // where in the world, and how large on the screen
in vec2 look;         // how far it is turned, and how bright it is
out vec2 at;
flat out vec2 how;
void main() {
  at = position.xy; how = look;
  vec4 p = projectionMatrix * viewMatrix * vec4(centre.xyz, 1.0);
  p.xy += position.xy * centre.w * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * 2.0;
  gl_Position = p;
}
//--
precision highp float;
in vec2 at;
flat in vec2 how;
out vec4 result;
void main() {
  float c = cos(how.x), s = sin(how.x);
  vec2 p = mat2(c, s, -s, c) * at;
  float d = pow(abs(p.x), 0.5) + pow(abs(p.y), 0.5), edge = fwidth(d);
  float star = 1.0 - smoothstep(0.96 - edge, 0.96, d);
  float glow = 0.4 * pow(max(0.0, 1.0 - length(at) * 1.1), 2.0);
  result = vec4(vec3(1.0, 0.99, 0.94), max(star, glow) * how.y);
}
