// One small disc of a solid figure: flat, hard-edged, and stuck to a bone.
precision highp float;
precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix;
uniform mat4 bones[BONES];
uniform sampler2D limbs;
uniform vec3 sun;
in vec2 corner;         // -1 to 1
in vec4 place;          // position on the bone, size along
in vec4 facing;         // outward direction on the bone, bone number
in vec4 along;          // direction along the limb, size across
in vec4 tint;           // colour, limb number (-1 for a loose disc)
out vec2 at;
out vec3 spot;          // this point on the bone
flat out vec3 outward, light, eye;
flat out vec4 colour;    // and how much it shines
flat out vec4 start, axis, flatter, more, deep, away;

void main() {
  mat4 bone = bones[int(facing.w)];
  vec3 n = normalize(facing.xyz), a = normalize(along.xyz);
  spot = place.xyz + a * corner.x * place.w + cross(n, a) * corner.y * along.w;
  mat4 whole = projectionMatrix * viewMatrix * bone;
  gl_Position = whole * vec4(spot, 1.0);
  // For the depth of any point on the bone, and the camera as the bone sees it.
  deep = vec4(whole[0].z, whole[1].z, whole[2].z, whole[3].z);
  away = vec4(whole[0].w, whole[1].w, whole[2].w, whole[3].w);
  eye = (-viewMatrix[3].xyz * mat3(viewMatrix) - bone[3].xyz) * mat3(bone) / dot(bone[0].xyz, bone[0].xyz);
  at = corner;
  outward = n;
  light = normalize(sun * mat3(bone)); // the sun as the bone sees it
  int limb = int(tint.a);
  start = vec4(0.0); axis = vec4(0.0); flatter = vec4(0.0); more = vec4(0.0);
  if (limb >= 0) {
    start = texelFetch(limbs, ivec2(0, limb), 0); axis = texelFetch(limbs, ivec2(1, limb), 0);
    flatter = texelFetch(limbs, ivec2(2, limb), 0); more = texelFetch(limbs, ivec2(3, limb), 0);
  }
  // Pale and grey things, such as steel, shine. Skin and cloth hardly do.
  float low = min(tint.r, min(tint.g, tint.b)), high = max(tint.r, max(tint.g, tint.b));
  colour = vec4(tint.rgb, high - low < 0.1 && high > 0.8 ? 0.9 : 0.16);
}
