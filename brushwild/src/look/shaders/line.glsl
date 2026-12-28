// Ink lines along the edges of painted stone, as if drawn by hand: a little uneven, never thinner than the outline of a hand.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
uniform vec3 eye;
uniform float pixel;              // the size of a pixel one metre away
in vec3 position, other;          // this end and the other one
in vec3 side;                     // which side of the line (doubled at its far end, which looks back), how strong, how wide in metres
out float across, strong;
out vec3 world;

void main() {
  vec3 from = (modelMatrix * vec4(position, 1.0)).xyz, end = (modelMatrix * vec4(other, 1.0)).xyz, to = eye - from, back = eye - end;
  float wave = sin(dot(position, vec3(3.1, 4.7, 2.3))) * 0.5 + sin(dot(position, vec3(7.9, 3.3, 8.7))) * 0.5;
  world = from;
  vec4 a = projectionMatrix * viewMatrix * vec4(from + to * min(0.02, 0.03 / length(to)), 1.0), b = projectionMatrix * viewMatrix * vec4(end + back * min(0.02, 0.03 / length(back)), 1.0);
  const float NEAR = 0.06;
  if (a.w < NEAR && b.w > NEAR) a = mix(a, b, (NEAR - a.w) / (b.w - a.w));
  if (b.w < NEAR && a.w > NEAR) b = mix(b, a, (NEAR - b.w) / (a.w - b.w));
  vec2 lens = vec2(projectionMatrix[0][0], projectionMatrix[1][1]), way = (b.xy / b.w - a.xy / a.w) / lens;
  way = length(way) > 1e-6 ? normalize(way) : vec2(1.0, 0.0);
  float thick = clamp(side.z / max(a.w, NEAR), pixel * 0.9, pixel * 4.5) * (1.0 + 0.45 * wave), soft = pixel;
  across = sign(side.x);
  a.xy += (vec2(-way.y, way.x) * across * (abs(side.x) > 1.5 ? -1.0 : 1.0) * (thick * 0.5 + soft) - way * thick * 0.4) * lens * a.w;   // and a little further, so bends close
  across *= 1.0 + 2.0 * soft / thick;
  strong = side.y * (0.82 + 0.18 * wave) * clamp(side.z / max(a.w, NEAR) / (pixel * 0.6), 0.25, 1.0);
  gl_Position = a;
}
//--
precision highp float;
uniform vec3 eye, frame[4], ink, mistColour;
uniform float mistReach, painted;
uniform int through;
in float across, strong;
in vec3 world;
out vec4 result;

void main() {
  if (through == 1) for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < 0.0) discard;
  float w = fwidth(across), far = distance(world, eye);
  result = vec4(mix(ink, mistColour, 1.0 - exp(-far * far / (mistReach * mistReach))), strong * smoothstep(0.7, 1.0, painted) * (1.0 - smoothstep(1.0 - w, 1.0 + w, abs(across))));
}
