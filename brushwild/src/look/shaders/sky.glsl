// The sky as a wet wash: cream at the horizon, blue overhead, and clouds left as bare paper.
precision highp float;
uniform sampler2D grain;
uniform mat4 turn;
uniform vec2 lens;
uniform vec3 mistColour, zenith, middle, warm, sun;
uniform float clock;
in vec2 uv;
out vec4 colour;

float puffs(float round, float high) {
  // Whole numbers of repeats around the horizon, so there is no seam.
  return textureLod(grain, vec2(round * 2.0, high * 0.62 + 0.13), 0.0).r * 0.46
    + textureLod(grain, vec2(round * 5.0, high * 1.7 + 0.4), 0.0).r * 0.3
    + textureLod(grain, vec2(round * 7.0, high * 2.4 + 0.7), 0.0).a * 0.17
    + textureLod(grain, vec2(round * 9.0, high * 3.1), 0.0).g * 0.07;
}

void main() {
  vec3 dir = normalize(mat3(turn) * vec3((uv * 2.0 - 1.0) * lens, -1.0));
  float round = atan(dir.x, dir.z) / 6.2831853 + 0.5, high = asin(clamp(dir.y, -1.0, 1.0));
  float bloom = textureLod(grain, vec2(round * 3.0, high * 0.9), 0.0).r - 0.5;
  float run = textureLod(grain, vec2(round * 6.0 + 0.2, high * 0.35), 0.0).a - 0.5;

  // Three washes that ran into each other.
  float h = high + bloom * 0.16 + run * 0.05;
  vec3 c = mix(warm, middle, smoothstep(0.03, 0.34, h));
  c = mix(c, zenith, smoothstep(0.26, 1.15, h));
  c *= 1.0 - 0.05 * smoothstep(0.03, 0.0, abs(bloom + 0.08)) * smoothstep(0.2, 0.5, high); // where a wash dried

  // Clouds: crisp on the sunlit top, melting away below.
  float drift = round + clock * 0.00002;
  float n = puffs(drift, high), above = puffs(drift, high + 0.045);
  float limit = 0.515 + 0.16 * smoothstep(0.12, 0.95, high) + 0.05 * smoothstep(0.1, 0.0, high);
  float top = smoothstep(-0.01, 0.03, n - above);
  float body = smoothstep(limit, limit + mix(0.1, 0.022, top), n);
  float lit = clamp(0.62 + (n - above) * 9.0 - (n - limit) * 1.4, 0.0, 1.0);
  vec3 cloud = mix(mix(middle, vec3(0.80, 0.81, 0.90), 0.72), vec3(1.0, 0.992, 0.965), smoothstep(0.25, 0.7, lit));
  c = mix(c, cloud, body * 0.94);

  c = mix(mistColour, c, smoothstep(0.0, 0.11, high));
  colour = vec4(c, 1.0);
}
