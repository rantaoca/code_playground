// Runs once per splat before each sort: works out where splat `index` is and how it looks right now.
// Everything here depends only on fixed data, the camera's position and the time, so nothing can re-scatter.
uniform highp usampler2D strokes;   // every splat in memory, 16 bytes each
uniform highp usampler2D blocks;    // what to draw: 64 splats per entry
uniform highp sampler2D copies;     // where each patch or plant stands, 4 texels each
uniform vec3 eye;
uniform vec3 mistColour;
uniform float detail, clock, wind, mistReach, painted, farPlants;
uniform vec4 shades[8];              // animals: where they stand, and the way they face divided by half their length
uniform int shadeCount;
uniform vec4 shook;                  // the palm you can hit: where it stands, and how far its top is off its place
uniform vec4 lane;                   // a fight: where the animal stands, how much room it needs, and 0 to 1 how much this applies

uniform vec3 frame[4];               // the doorway of the temple as you see it: four planes through your eyes
uniform vec4 hollow;                 // the passage behind the doorway: its way out (x, z), how far out it ends, and its top. 0 in w: it isn't open
uniform vec4 trunks[3];              // thick trunks close by: where (x, z), the radius nothing shows through, and how high up
uniform float owl;                   // 0 to 1: how well you see in the dark, inside the temple
uniform vec3 skyWarm, skyMiddle, skyZenith; // the colours of the sky, for still water
uniform int through;                 // 0: no doorway in sight, 1: you look in from outside, 2: you look out from inside, 3: you stand in it

// Splats are drawn from far to near. This moves one splat back in that order: washes go under the strokes on top of them.
float sortBias = 0.0;
vec4 biasedDepth(float metric) { return floatToVec4(metric + sortBias); }
#define floatToVec4(metric) biasedDepth(metric)

void paint(int index, out Gsplat splat) {
  splat.flags = 0u;
  splat.index = index;
  int entry = index >> 6, within = index & 63;
  uvec2 block = texelFetch(blocks, ivec2(entry & 255, entry >> 8), 0).xy;
  int copy = int(block.y & 0xffffu), local = int(block.y >> 16) * 64 + within;
  ivec2 at = ivec2((copy & 255) * 4, copy >> 8);
  vec4 place = texelFetch(copies, at, 0);                  // position, size
  vec4 turn = texelFetch(copies, at + ivec2(1, 0), 0);     // cosine and sine of the turn, reach, inner reach
  vec4 tint = texelFetch(copies, at + ivec2(2, 0), 0);     // colour, sort bias
  vec4 more = texelFetch(copies, at + ivec2(3, 0), 0);     // splats, splats per stroke, movement, kind
  int count = int(more.x), each = int(more.y);
  if (local >= count) return;

  int source = int(block.x) + within;
  uvec4 packed = texelFetch(strokes, ivec2(source & 2047, source >> 11), 0);
  unpackSplatEncoding(packed, splat.center, splat.scales, splat.quaternion, splat.rgba, vec4(0.0, 1.0, LN_SCALE_MIN, LN_SCALE_MAX));
  float alpha = splat.rgba.a * 2.0, tall = max(0.0, splat.center.y) * place.w;

  // Turn around the vertical axis, grow, and stand in place.
  vec3 c = splat.center * place.w;
  c = vec3(turn.x * c.x + turn.y * c.z, c.y, turn.x * c.z - turn.y * c.x);
  vec3 world = c + place.xyz;
  vec2 halfTurn = vec2(sqrt(max(0.0, 0.5 + 0.5 * turn.x)), sqrt(max(0.0, 0.5 - 0.5 * turn.x)) * (turn.y < 0.0 ? -1.0 : 1.0));
  splat.quaternion = quatQuat(vec4(0.0, halfTurn.y, 0.0, halfTurn.x), splat.quaternion);
  splat.scales *= place.w;

  int kind = int(more.w); bool skin = kind == 8, twin = kind == 10; // skin: made to be seen at arm's length. twin: its image in still water
  if (kind == 7 || kind == 8) { // On a closed body, such as a trunk or a rock: what faces away from you is hidden anyway.
    vec3 out_ = quatVec(splat.quaternion, vec3(0.0, 0.0, 1.0)), to = eye - world;
    if (dot(out_, to) < (skin ? 0.03 : -0.3) * length(to)) return;
    kind = 4;
  }
  if (kind == 1 || (skin && more.z > 0.0)) { // Plants: lean with the breeze, more the higher up they are.
    float gust = sin(clock * 0.9 + world.x * 0.11 + world.z * 0.07) * 0.6 + sin(clock * 2.1 + world.x * 0.6 - world.z * 0.4) * 0.4;
    float reachUp = more.z * tall * wind;
    world.xz += vec2(0.9, 0.45) * gust * reachUp;
    world.y -= abs(gust) * reachUp * 0.12;
    if (abs(shook.z) + abs(shook.w) > 0.0 && distance(place.xz, shook.xy) < 0.05) { float up = tall / 8.0; world.xz += shook.zw * up * up; }
  } else if (kind == 2) {     // Open water: a slow swell.
    world.y += (sin(clock * 0.55 + world.x * 0.09 + world.z * 0.05) + sin(clock * 0.8 - world.x * 0.04 + world.z * 0.13)) * 0.045 * wind;
  } else if (kind == 3) {     // Foam: washes up the beach and slides back.
    float wash = sin(clock * 0.5 + (world.x + world.z) * 0.045);
    world.xz += tint.xy * wash * 0.75 * wind;
    alpha *= 0.72 + 0.28 * wash;
    tint.rgb = vec3(1.0);
  } else if (kind == 6) {     // Waterfalls, steam, ash: every stroke travels its way and begins again, faint at both ends.
    float t = fract(float(local / each) * 0.618034 + clock * more.z * wind);
    world += tint.xyz * (t - 0.5);
    alpha *= smoothstep(0.0, 0.25, t) * smoothstep(0.0, 0.25, 1.0 - t);
    tint.rgb = vec3(1.0);
  } else if (twin) {          // Upside down below the water, whose height is in more.z. What faces up is hidden from below.
    if (dot(quatVec(splat.quaternion, vec3(0.0, 0.0, 1.0)), vec3(eye.x, 2.0 * more.z - eye.y, eye.z) - world) < 0.0 || world.y < more.z + 0.05) return;
    world.y = 2.0 * more.z - world.y;
    splat.quaternion.xz = -splat.quaternion.xz;
  } else if (kind == 11) {    // Rings, bubbles and mud: grow from tint.z to their full size, and fade. tint.x says when it began, tint.y how long it lasts.
    float t = (clock - tint.x) / tint.y, now; if (t <= 0.0 || t >= 1.0) return;
    now = mix(tint.z, 1.0, 1.0 - (1.0 - t) * (1.0 - t));
    world.xz = place.xz + c.xz * now; splat.scales *= vec3(mix(now, 1.0, 0.35)); alpha *= smoothstep(0.0, 0.12, t) * (1.0 - t * t);
    tint.rgb = vec3(1.0);
  }

  // Under an animal the ground lies in its shadow, and tall grass gives way.
  float shade = 0.0;
  if (kind <= 1) for (int i = 0; i < shadeCount; i++) {
    vec2 d = world.xz - shades[i].xy, l = shades[i].zw;
    float along = dot(d, l), across = (d.x * l.y - d.y * l.x) * 2.1, e = along * along + across * across;
    if (e > 2.2) continue;
    shade = max(shade, 1.0 - smoothstep(0.25, 1.35, e));
    if (kind == 1) {
      float push = tall * (1.0 - smoothstep(0.3, 2.2, e));
      world.xz += d / (length(d) + 0.05) * push * 0.42;
      world.y -= push * 0.22;
    }
  }

  // In a fight nothing may stand between you: low plants there lie down, and whatever still sticks up thins out.
  float thin = 1.0;
  if (lane.w > 0.0 && (kind == 1 || kind == 4)) {
    vec2 way = lane.xy - eye.xz, d = world.xz - eye.xz;
    float t = clamp(dot(d, way) / max(dot(way, way), 0.01), 0.0, 1.0), room = mix(0.8, lane.z, t);
    float open = lane.w * (1.0 - smoothstep(room * 0.7, room * 1.55, length(d - way * t)));
    if (kind == 1) {
      float down = min(tall, 1.3) * 0.8 * open;
      world.y -= down;
      splat.scales *= 1.0 - 0.45 * open * smoothstep(0.1, 0.5, tall);
      thin = 1.0 - open * 0.92 * smoothstep(0.32, 0.6, tall - down);
    } else thin = 1.0 - open * 0.8 * smoothstep(0.45, 0.8, tall);
  }

  // The outside of the temple is cut open where the passage runs. From inside, none of it is in sight.
  if (hollow.w > 0.0 && kind != 5) {
    float ahead = dot(world.xz, hollow.xy), across = abs(world.x * hollow.y - world.z * hollow.x);
    if (ahead < hollow.z - 0.12) {
      if (through >= 2 || (across < 1.95 && world.y < hollow.w && ahead > 0.0)) return;
      // Nor may a wide stroke further back reach into the doorway. The porch is solid and hides what is beside it.
      if (through == 1 && ahead > 0.0) { float wide = max(splat.scales.x, max(splat.scales.y, splat.scales.z)) * 2.0; bool seen = true; for (int i = 0; i < 4; i++) seen = seen && dot(world - eye, frame[i]) > -wide; if (seen) return; }
    }
  }

  // Through the doorway you see only what lies within its frame, so nothing shows through the walls beside it.
  if ((through == 1 && kind == 5) || (through == 2 && kind != 5)) {
    float wide = max(splat.scales.x, max(splat.scales.y, splat.scales.z)) * (kind == 5 ? 0.6 : 2.5) + 0.05;
    for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < -wide) return;
  }

  // What lies wholly behind a thick trunk that you stand close to isn't drawn. It would cost as much as the trunk itself.
  if (lane.w < 0.01 && painted >= 1.0) for (int i = 0; i < 3; i++) if (trunks[i].z > 0.0) {
    vec2 to = trunks[i].xy - eye.xz, d = world.xz - eye.xz; float near = length(to), flatly = length(d), wide = 2.0 * max(splat.scales.x, max(splat.scales.y, splat.scales.z));
    if (flatly > near + trunks[i].z && dot(to, d) > 0.0 && abs(to.x * d.y - to.y * d.x) / near + wide < flatly * trunks[i].z / near && (world.y + wide - eye.y) * near < (trunks[i].w - eye.y) * flatly) return;
  }

  float far = distance(world, eye), reach = turn.z * detail, inner = turn.w * detail;
  if (kind == 1 && turn.z < 200.0) reach *= farPlants;
  // Strokes join one by one as you come closer: first in the list, first to appear.
  float rank = float(local / each * each) / float(count);
  float grown = clamp((reach - far) / (0.32 * reach) * 1.3 - rank, 0.0, 0.3) / 0.3;
  grown *= grown * (3.0 - 2.0 * grown);
  // Plants and sea in the distance are always there, but at low quality they use fewer strokes, each a little larger.
  if (turn.z > 9000.0 && kind != 0 && kind != 9 && detail < 0.8) {
    float keep = mix(1.0, max(detail * 1.25, 0.3), smoothstep(25.0, 80.0, far)), order = fract(float(local / each) * 0.618034);
    grown *= smoothstep(0.0, 0.12, keep * 1.12 - order);
    splat.scales *= inversesqrt(max(keep, 0.4));
  }
  if (inner > 0.0) grown *= smoothstep(inner * 0.45, inner, far);
  // The first time land appears, it is painted in from near to far.
  grown *= smoothstep(0.0, 1.0, painted * 1.3 - far * 0.0025 - rank * 0.25);
  // Things right in front of your eyes thin out, so they never cover the view.
  if (kind == 1) grown *= distance(place.xz, shook.xy) < 0.05 ? 1.0 : smoothstep(mix(0.45, 0.9, lane.w), mix(1.9, 2.8, lane.w), far);
  if (skin) grown *= smoothstep(0.4, 0.8, far); else if (kind == 4 || kind == 6) grown *= smoothstep(0.35, 1.5, far + max(0.0, eye.y - 0.35 - world.y) * 1.4); // what lies lower doesn't
  grown *= thin;
  alpha *= grown;
  if (alpha < 0.012) return;

  float clear = mix(mistReach, max(mistReach, 380.0), smoothstep(18.0, 40.0, world.y)); // it lies low, so the temple's top stands above it
  float mist = kind == 5 ? 0.0 : 1.0 - exp(-far * far / (clear * clear));
  vec3 colour = clamp(splat.rgba.rgb * tint.rgb, 0.0, 1.0);
  colour *= mix(vec3(1.0), vec3(0.56, 0.58, 0.76), shade);
  if (kind == 5) colour = mix(colour, sqrt(colour) * 0.95, owl);
  if (kind == 9) { // Still water shows the sky, more of it the flatter you look at it. Its strokes lie across your view.
    float down = clamp((eye.y - world.y) / far, 0.0, 1.0), high = asin(down), way = atan(world.x - eye.x, world.z - eye.z) * 0.5;
    splat.quaternion = quatQuat(vec4(0.0, sin(way), 0.0, cos(way)), vec4(-0.70710678, 0.0, 0.0, 0.70710678));
    colour = mix(colour, mix(mix(skyWarm, skyMiddle, smoothstep(0.03, 0.34, high)), skyZenith, smoothstep(0.26, 1.15, high)), 0.25 + 0.68 * pow(1.0 - down, 4.0));
  }
  splat.rgba = vec4(mix(colour, mistColour, mist), alpha);
  sortBias = tint.a;
  // The image of a tree is seen on the water, so it is drawn right after the water there: under the banks, over the washes.
  if (twin) { float down = eye.y - more.z; if (down < 0.05) return; sortBias = far * down / (eye.y - world.y) - far + 0.6; splat.rgba.rgb = mix(splat.rgba.rgb, skyMiddle, 0.34); splat.rgba.a *= 0.3 + 0.62 * pow(1.0 - clamp((eye.y - world.y) / far, 0.0, 1.0), 2.0); }
  // A splat has one depth, that of its middle. So land in front of an animal would rise over its feet. Land goes back
  // along the line of sight by its own size, and grows to match, which looks the same but lies behind what stands on it.
  if (kind == 0) {
    float back = min(max(splat.scales.x, splat.scales.z) * 2.0 + 0.1, 6.0), grow = (far + back) / far;
    world = eye + (world - eye) * grow;
    splat.scales *= grow;
    sortBias -= back;
  }
  // What is loose inside the temple lies on solid stone. It comes forward by its own size and shrinks to match, so the stone
  // never cuts through it.
  if (kind == 5) {
    float ahead = min(max(splat.scales.x, max(splat.scales.y, splat.scales.z)) + 0.04, min(0.5, far * 0.4)), less = (far - ahead) / far;
    world = eye + (world - eye) * less;
    splat.scales *= less;
  }
  splat.center = world;
  splat.flags = GSPLAT_FLAG_ACTIVE;
}
