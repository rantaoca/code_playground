// One disc of an animal. It hangs on two bones and knows how the skin bends under it.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec4 bones[BONES * 3];   // three rows for each bone
uniform vec3 eye, sun;           // the camera and the sun
uniform float size;              // of this animal, 1 is normal
uniform vec3 smear, smearAt;     // on the fastest pictures, the side of the head that is left behind stretches this way and this much
uniform vec3 coatFrom, coatScale;
in vec2 corner;                  // -1 to 1
in vec4 place;                   // middle, half its length
in vec4 facing;                  // outward direction, half its width
in vec4 along;                   // direction of its length, how much a piece narrows
in vec4 bend;                    // disc: how much the skin bends along and across. Piece: how flat, colour of its facing side. Then the two bones, share of the second
in vec4 paint;                   // kind, colour, how much it smears, 1 for a piece of something round
in vec4 ends;                    // the slopes of both ends of a piece
out vec3 at;                     // on the disc, in metres of the rest pose: along, across, outward
out vec3 look;                   // the way from the eye, as the disc sees it
out vec3 rest, restLook;         // this point in the rest pose, and the same way there
out vec4 deep;                   // for the depth: z and w here, and along the way
flat out vec4 oval, light;       // half sizes and bends; the sun as the disc sees it, and how much it narrows
flat out vec3 sunThere;          // the sun, seen from the rest pose
flat out vec4 cuts;
flat out ivec3 what;             // kind, colour, 1 for a round piece

void main() {
  int two = int(bend.z), a = (two & 63) * 3, b = (two >> 6) * 3;
  vec4 x = mix(bones[a], bones[b], bend.w), y = mix(bones[a + 1], bones[b + 1], bend.w), z = mix(bones[a + 2], bones[b + 2], bend.w), p = vec4(place.xyz, 1.0);
  vec3 middle = vec3(dot(x, p), dot(y, p), dot(z, p));
  // Stretching the world is the same as squeezing the way to the eye, so the skin stays closed.
  float much = length(smear) * paint.z;
  vec3 pull = much > 0.0 ? normalize(smear) : vec3(0.0), from = eye;
  if (dot(middle - smearAt, pull) < 0.0) much = 0.0;
  from -= pull * dot(eye - smearAt, pull) * much / (1.0 + much);
  vec3 n = normalize(vec3(dot(x.xyz, facing.xyz), dot(y.xyz, facing.xyz), dot(z.xyz, facing.xyz)));
  vec3 t = vec3(dot(x.xyz, along.xyz), dot(y.xyz, along.xyz), dot(z.xyz, along.xyz));
  // A bone that swells takes its discs along, and a round piece only gets longer. One that shrinks to nothing hides them.
  float grow = length(t) / size, reach = place.w, scale = size;
  if (grow < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (grow > 0.3 && grow < 1.03) grow = 1.0;
  if (paint.w > 0.0) reach *= grow; else scale *= grow;
  t = normalize(t - n * dot(t, n));
  vec3 s = cross(n, t), restSide = cross(facing.xyz, along.xyz), way = from - middle;
  bool piece = paint.w > 0.0;
  // A disc that faces away is hidden behind the others.
  if (!piece && dot(n, way) < -0.1 * place.w * scale) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (piece) {
    // Turn to the eye, just large enough to cover the piece.
    float far = length(way), wide = facing.w * (1.0 + abs(along.w)) * max(1.0, bend.x), near = 1.05 + wide * size / far;
    way /= far;
    vec3 e = t - way * dot(t, way);
    float tilt = length(e);
    e = tilt > 0.01 ? e / tilt : s;
    vec3 o = (e * corner.x * ((reach + wide * max(length(ends.xy), length(ends.zw))) * tilt + wide * sqrt(max(0.0, 1.0 - tilt * tilt))) + cross(way, e) * corner.y * wide) * near;
    at = vec3(dot(o, t), dot(o, s), dot(o, n));
  } else at = vec3(corner * vec2(place.w, facing.w) * 1.14, 0.0);
  vec3 spot = middle + (t * at.x + s * at.y + n * at.z) * scale, ray = spot - from;
  look = vec3(dot(ray, t), dot(ray, s), dot(ray, n)) / scale;
  rest = (place.xyz + along.xyz * at.x + restSide * at.y + facing.xyz * at.z - coatFrom) * coatScale;
  restLook = (along.xyz * look.x + restSide * look.y + facing.xyz * look.z) * coatScale;
  spot += pull * dot(spot - smearAt, pull) * much;
  ray += pull * dot(ray, pull) * much;
  gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
  deep = vec4(gl_Position.zw, (projectionMatrix * viewMatrix * vec4(ray, 0.0)).zw);
  oval = vec4(reach, facing.w, bend.xy);
  light = vec4(dot(sun, t), dot(sun, s), dot(sun, n), along.w);
  sunThere = normalize(vec3(x.x * sun.x + y.x * sun.y + z.x * sun.z, x.y * sun.x + y.y * sun.y + z.y * sun.z, x.z * sun.x + y.z * sun.y + z.z * sun.z));
  cuts = ends;
  what = ivec3(paint.xy, piece ? 1 : 0);
}
