// Light along a line: in the letter of a totem, and around the machine when it runs. It fades to both sides.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix, modelMatrix;
in vec3 position;
in vec2 way;               // how far along, 0 to 1, and across, -1 to 1
out vec2 at;
void main() { at = way; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
//--
precision highp float;
uniform float done, shine, wide;   // how far the light has run, how strong it is, and how wide its core is
in vec2 at;
out vec4 result;
void main() {
  float off = abs(at.y), lit = 1.0 - smoothstep(done - 0.02, done + 0.02, at.x), tip = done < 0.999 ? exp(-pow((at.x - done) * 26.0, 2.0)) : 0.0;
  float core = 1.0 - smoothstep(wide * 0.55, wide, off), halo = pow(max(0.0, 1.0 - off), 2.2) * 0.5;
  vec3 c = mix(vec3(1.0, 0.8, 0.42), vec3(1.0, 0.98, 0.88), core);
  result = vec4(c, clamp(max(core * 0.95, halo) * max(lit, tip) * shine, 0.0, 1.0));
}
