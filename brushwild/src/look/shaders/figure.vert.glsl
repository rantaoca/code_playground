// One small disc of a solid figure: flat, hard-edged, and stuck to a bone.
// The same discs are drawn twice: first pushed outwards in ink, showing only at the edges, then in colour on top.
uniform mat4 viewMatrix, projectionMatrix;
uniform mat4 bones[BONES];
uniform float ink;      // outline thickness as a share of the distance, 0 for the coloured discs
in vec2 corner;         // -1 to 1
in vec4 place;          // position on the bone, radius
in vec4 facing;         // outward direction on the bone, bone number
in vec4 along;          // long axis of the limb, and how round it is across (1 / its radius)
in vec4 tint;           // colour, and a fixed darkening
out vec2 at;
out vec3 facingWorld, side, colour;
out float curve, dark, shine;

void main() {
  mat4 bone = bones[int(facing.w)];
  mat3 turn = mat3(bone);
  float size = length(turn[0]);
  vec3 n = normalize(turn * facing.xyz), a = normalize(turn * along.xyz), s = normalize(cross(n, a));
  a = cross(s, n);
  vec4 centre = viewMatrix * (bone * vec4(place.xyz, 1.0));
  float radius = place.w * size, thick = ink * -centre.z;
  vec3 world = (bone * vec4(place.xyz, 1.0)).xyz + (a * corner.x + s * corner.y) * (radius + thick) + n * thick * 0.75;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  at = corner;
  facingWorld = n; side = s;
  curve = along.w * radius / size;
  // Pale and grey things, such as steel, shine. Skin and cloth hardly do.
  float low = min(tint.r, min(tint.g, tint.b)), high = max(tint.r, max(tint.g, tint.b));
  shine = high - low < 0.1 && high > 0.8 ? 0.9 : 0.16;
  colour = tint.rgb; dark = tint.a;
}
